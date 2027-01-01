mod config;
mod edits;
mod graph;
mod inventory;
mod learning;
mod outcome;
mod policy;
mod roles;
mod run;
mod runs;
#[cfg(unix)]
mod verify;

#[cfg(not(unix))]
mod verify {
    use super::*;
    pub fn adapter() -> bool {
        false
    }
    pub fn checks(
        _: &Core,
        _: &Path,
        _: &Value,
        _: &Value,
        _: &Path,
        _: &Cancellation,
    ) -> Result<Vec<Value>> {
        bail!("Factory verification requires the Unix process adapter.")
    }
}

use crate::Core;
use anyhow::{Context, Result, bail, ensure};
use parking_lot::Mutex;
use serde_json::{Map, Value, json};
use std::collections::{BTreeMap, HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{
    Arc,
    atomic::{AtomicBool, Ordering},
};

fn s(v: &Value) -> &str {
    v.as_str().unwrap_or("")
}
fn n(v: &Value) -> u64 {
    v.as_u64().unwrap_or(0)
}
fn arr(v: &Value) -> &[Value] {
    v.as_array().map_or(&[], Vec::as_slice)
}
fn truth(v: &Value) -> bool {
    match v {
        Value::Null => false,
        Value::Bool(b) => *b,
        Value::String(s) => !s.is_empty(),
        Value::Number(n) => n.as_f64() != Some(0.0),
        _ => true,
    }
}
fn join(v: &Value, separator: &str) -> String {
    arr(v).iter().map(s).collect::<Vec<_>>().join(separator)
}
fn push(v: &mut Value, item: Value) {
    if !v.is_array() {
        *v = json!([]);
    }
    v.as_array_mut().unwrap().push(item);
}
fn now() -> u64 {
    chrono::Utc::now().timestamp_millis().max(0) as u64
}
// Shared, since a cloned Regex starts with an empty matching cache.
fn regex(pattern: &'static str) -> Arc<regex::Regex> {
    static CACHE: std::sync::LazyLock<Mutex<HashMap<&'static str, Arc<regex::Regex>>>> =
        std::sync::LazyLock::new(Default::default);
    CACHE
        .lock()
        .entry(pattern)
        .or_insert_with(|| Arc::new(regex::Regex::new(pattern).expect("constant regex")))
        .clone()
}
fn re(pattern: &'static str, text: &str) -> bool {
    regex(pattern).is_match(text)
}
fn clean(text: &str) -> String {
    let text = regex(r"\x1b\[[\d;]*m").replace_all(text, "");
    let text =
        regex(r"(?is)-----BEGIN [^-]+PRIVATE KEY-----.*?(?:-----END [^-]+PRIVATE KEY-----|$)")
            .replace_all(&text, "[private key]");
    let text = regex(r"(?i)((?:password|secret|token|api[_-]?key)\s*[=:]\s*|bearer\s+)\S+")
        .replace_all(&text, "${1}[redacted]");
    regex(r"\b(?:sk-|ghp_|github_pat_)[a-zA-Z0-9_-]{12,}")
        .replace_all(&text, "[redacted]")
        .into_owned()
}
fn optional(path: &Path) -> Result<Option<fs::Metadata>> {
    match path.symlink_metadata() {
        Ok(m) => Ok(Some(m)),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e.into()),
    }
}
fn read_nofollow(path: &Path) -> Result<fs::File> {
    let mut options = fs::OpenOptions::new();
    options.read(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.custom_flags(libc::O_NOFOLLOW);
    }
    #[cfg(windows)]
    {
        use std::os::windows::fs::OpenOptionsExt;
        const FILE_FLAG_OPEN_REPARSE_POINT: u32 = 0x0020_0000;
        options.custom_flags(FILE_FLAG_OPEN_REPARSE_POINT);
    }
    Ok(options.open(path)?)
}
fn same_file(before: &fs::Metadata, after: &fs::Metadata) -> bool {
    if !after.is_file() || before.len() != after.len() {
        return false;
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::MetadataExt;
        before.ino() == after.ino() && before.dev() == after.dev()
    }
    #[cfg(not(unix))]
    {
        before.created().ok() == after.created().ok()
            && before.modified().ok() == after.modified().ok()
    }
}
fn read(path: &Path) -> Result<Value> {
    match fs::read(path) {
        Ok(bytes) => Ok(serde_json::from_slice(&bytes)?),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(Value::Null),
        Err(e) => Err(e.into()),
    }
}
fn write(path: &Path, v: &Value) -> Result<()> {
    crate::store::write_json(path, v)
}
fn plan(core: &Core) -> Result<bool> {
    Ok(core.store.get_settings()?["permissionMode"] == "plan")
}
#[derive(Default)]
struct Cancellation {
    flag: AtomicBool,
    task: Mutex<String>,
    #[cfg(unix)]
    process: Mutex<Option<u32>>,
}
impl Cancellation {
    fn stop(&self) {
        self.flag.store(true, Ordering::Release);
        #[cfg(unix)]
        if let Some(pid) = *self.process.lock() {
            unsafe {
                libc::kill(-(pid as i32), libc::SIGKILL);
            }
        }
    }
}

#[cfg(unix)]
struct ProcessRegistration<'a>(&'a Cancellation);
#[cfg(unix)]
impl Drop for ProcessRegistration<'_> {
    fn drop(&mut self) {
        *self.0.process.lock() = None;
    }
}

fn stopped(cancel: &Cancellation) -> bool {
    cancel.flag.load(Ordering::Acquire)
}
#[derive(Default)]
pub struct Factory {
    running: Mutex<HashMap<PathBuf, Arc<Cancellation>>>,
    queues: Mutex<HashMap<String, Value>>,
    logs: Mutex<HashMap<PathBuf, outcome::Cached>>,
}
struct Operation<'a> {
    factory: &'a Factory,
    root: PathBuf,
    cancel: Arc<Cancellation>,
}
impl Drop for Operation<'_> {
    fn drop(&mut self) {
        self.factory.running.lock().remove(&self.root);
    }
}
impl Factory {
    fn acquire(&self, project: &str) -> Result<Operation<'_>> {
        let root = Path::new(project).canonicalize()?;
        let mut running = self.running.lock();
        ensure!(
            !running.contains_key(&root),
            "Another Factory operation is in progress in this workspace."
        );
        let cancel = Arc::new(Cancellation::default());
        running.insert(root.clone(), cancel.clone());
        Ok(Operation {
            factory: self,
            root,
            cancel,
        })
    }
}
fn dir(core: &Core, project: &str) -> Result<PathBuf> {
    let root = Path::new(project).canonicalize()?;
    Ok(core
        .store
        .dir
        .join("factory")
        .join(inventory::digest(root.to_string_lossy().as_bytes())))
}
fn approval(core: &Core, project: &str) -> Result<Value> {
    read(&dir(core, project)?.join("approval.json"))
}
pub fn current(core: &Arc<Core>, project: &str) -> bool {
    approval(core, project).map_or(true, |v| !v.is_null())
}
pub fn busy(core: &Arc<Core>, project: &str) -> bool {
    Path::new(project)
        .canonicalize()
        .is_ok_and(|root| core.factory.running.lock().contains_key(&root))
}
fn quiet(core: &Arc<Core>, project: &str) -> Result<()> {
    ensure!(
        !busy(core, project),
        "Another Factory operation is in progress in this workspace."
    );
    Ok(())
}
fn key(chat: &Value) -> Result<String> {
    let bead = s(&chat["beadId"]);
    if !bead.is_empty() {
        ensure!(
            re(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$", bead),
            "Invalid Beads ID."
        );
        return Ok(format!("bead-{bead}"));
    }
    let id = s(&chat["id"]);
    ensure!(
        re(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$", id),
        "Invalid chat ID."
    );
    Ok(format!("chat-{id}"))
}
fn task_path(core: &Core, project: &str, chat: &Value) -> Result<PathBuf> {
    Ok(dir(core, project)?.join(format!("{}.json", key(chat)?)))
}
fn task(core: &Core, project: &str, chat: &Value) -> Result<Value> {
    read(&task_path(core, project, chat)?)
}
fn save(core: &Core, project: &str, task: &Value) -> Result<()> {
    write(&task_path(core, project, task)?, task)
}
fn get(core: &Core, project: &str) -> Result<Value> {
    let root = Path::new(project);
    let c = config::load(root)?;
    let approved = approval(core, project)?;
    let active =
        !approved.is_null() && inventory::fingerprint(root, &c)? == s(&approved["fingerprint"]);
    Ok(json!({"config":c,"templates":config::templates(root),"active":active}))
}
fn simulate(c: &Value, paths: &Value) -> Result<Value> {
    config::validate(c)?;
    ensure!(
        paths.is_array() && arr(paths).len() <= 10000 && arr(paths).iter().all(Value::is_string),
        "Expected file names."
    );
    let mut assessed = policy::assess(c, arr(paths), &Value::Null, None);
    assessed["route"] = json!(config::route(
        c,
        s(&assessed["risk"]),
        assessed["requiresReview"] == true
    )?);
    Ok(assessed)
}
fn configure(core: &Arc<Core>, project: &str, c: &Value, activate: bool) -> Result<Value> {
    let _operation = core.factory.acquire(project)?;
    ensure!(!plan(core)?, "Leave Plan mode before saving Factory rules.");
    let root = Path::new(project);
    config::save(root, c)?;
    if activate {
        let fingerprint = inventory::fingerprint(root, c)?;
        let manifest = read(&root.join(s(&c["cwd"])).join("package.json"))?;
        let detail = c["checks"]
            .as_object()
            .unwrap()
            .iter()
            .map(|(id, argv)| {
                let name = arr(argv).last().map_or("", s);
                let scripts = [format!("pre{name}"), name.to_owned(), format!("post{name}")]
                    .iter()
                    .filter_map(|k| {
                        let script = s(&manifest["scripts"][k]);
                        (!script.is_empty()).then(|| format!("{k} = {script}"))
                    })
                    .collect::<Vec<_>>()
                    .join("\n");
                format!("{id} · {}\n{scripts}", join(argv, " "))
            })
            .collect::<Vec<_>>()
            .join("\n\n");
        ensure!(core.confirm(&format!("Approve {} checks locally?",s(&c["mode"])),&format!("{project} · {}\n\n{detail}\n\nOnly approve trusted code. Checks run in a temporary copy with your OS permissions and network access.",s(&c["cwd"]))),"Rules saved. Command approval cancelled.");
        ensure!(
            !plan(core)? && fingerprint == inventory::fingerprint(root, c)?,
            "Rules or scripts changed. Review again."
        );
        write(
            &dir(core, project)?.join("approval.json"),
            &json!({"fingerprint":fingerprint,"config":c,"approvedAt":now()}),
        )?;
    }
    get(core, project)
}
fn live(core: &Core, project: &str, approved: &Value) -> Result<Value> {
    let project = Path::new(project);
    let snapshot = inventory::scan(project);
    let fingerprint = inventory::fingerprint(project, &approved["config"])?;
    ensure!(
        snapshot["incomplete"] == false,
        "Incomplete file inventory. {}",
        join(&snapshot["reasons"], " ")
    );
    ensure!(
        fingerprint == s(&approved["fingerprint"]),
        "Factory rules or npm scripts changed. Review and activate again."
    );
    Ok(
        json!({"version":snapshot["version"],"fingerprint":fingerprint,"snapshot":snapshot,"plan":plan(core)?}),
    )
}
fn gate(t: &Value, state: &Value) -> Value {
    if t.is_null() {
        return json!({"ready":false,"reason":"Approve a task contract and run Build first."});
    }
    if truth(&t["pending"]) {
        return json!({"ready":false,"reason":format!("Pending {}. Inspect the workspace and resume.",s(&t["pending"]))});
    }
    if truth(&t["block"]) {
        return json!({"ready":false,"reason":t["block"]});
    }
    run::gate(&t["run"], state)
}
pub fn assert_ready(core: &Arc<Core>, project: &str, id: &str) -> Result<()> {
    let approved = approval(core, project)?;
    if approved.is_null() {
        return Ok(());
    }
    quiet(core, project)?;
    let g = gate(
        &task(core, project, &json!({"beadId":id}))?,
        &live(core, project, &approved)?,
    );
    ensure!(
        g["ready"] == true,
        "{}",
        g["reason"]
            .as_str()
            .unwrap_or("Factory verification is required.")
    );
    Ok(())
}
fn list(core: &Core, project: &str) -> Result<Value> {
    let mut rows = crate::beads::list(project)?;
    let approved = approval(core, project)?;
    if approved.is_null() {
        return Ok(json!(rows));
    }
    let state = if rows.iter().any(|r| r["column"] == "ready") {
        live(core, project, &approved)
    } else {
        Ok(Value::Null)
    };
    for row in &mut rows {
        let t = task(core, project, &json!({"beadId":row["id"]}))?;
        if !t.is_null() {
            let value = |k: &str, v: &Value| {
                if truth(&t[k]) {
                    s(&t[k]).to_owned()
                } else {
                    s(v).to_owned()
                }
            };
            row["factory"] = json!(
                [
                    value("pending", &t["run"]["station"]),
                    s(&t["run"]["assessment"]["risk"]).into(),
                    value("block", &t["run"]["reason"])
                ]
                .into_iter()
                .filter(|v| !v.is_empty())
                .collect::<Vec<_>>()
                .join(" · ")
            );
        }
        if row["column"] != "ready" {
            continue;
        }
        let g = match &state {
            Ok(state) => gate(&t, state),
            Err(e) => json!({"reason":e.to_string()}),
        };
        if g["ready"] != true {
            row["column"] = json!("review");
            row["status"] = json!("in-progress");
            row["factory"] = json!(format!("Closed outside verification · {}", s(&g["reason"])));
            row["diverged"] = json!(true);
        }
    }
    Ok(json!(rows))
}
fn lookup(core: &Core, project: &str, id: &str) -> Result<Value> {
    core.store.get_chat(project, id)?.context("Chat not found.")
}
fn inspect(core: &Arc<Core>, project: &str, id: &str) -> Result<Value> {
    let approved = approval(core, project)?;
    if approved.is_null() {
        return Ok(Value::Null);
    }
    let t = if id.is_empty() {
        Value::Null
    } else {
        task(core, project, &lookup(core, project, id)?)?
    };
    let c = &approved["config"];
    let mut report = json!({"mode":c["mode"],"busy":busy(core,project),"defaults":c["taskBudget"]});
    if let Some(q) = core.factory.queues.lock().get(project) {
        report["queue"] = q["active"].clone();
    }
    if t.is_null() {
        return Ok(report);
    }
    report["decision"] = match live(core, project, &approved) {
        Ok(state) => gate(&t, &state),
        Err(e) => json!({"reason":e.to_string(),"ready":false}),
    };
    for k in ["run", "pending", "next", "edits", "queued"] {
        if let Some(v) = t.get(k) {
            report[k] = v.clone();
        }
    }
    report["chatId"] = t["id"].clone();
    Ok(report)
}
pub fn prompt(core: &Arc<Core>, project: &str, chat: &Value) -> Result<String> {
    if approval(core, project)?.is_null() {
        return Ok(String::new());
    }
    let t = task(core, project, chat)?;
    let base = "Factory manages the board. Stay read-only. Never change task status, write files or execute project scripts.";
    if t.is_null() {
        return Ok(format!(
            "{base} Clarify the task and suggest scope and acceptance criteria for a contract."
        ));
    }
    let r = &t["run"];
    let policy = match s(&t["pending"]) {
        "build" => edits::INSTRUCTIONS,
        "review" => &format!(
            "{} Report only problems you can point to. End with [[approved]] or [[changes-needed]] on a separate line.",
            roles::instructions(s(&r["reviewing"]))
        ),
        _ => "Propose a short implementation plan with testable milestones.",
    };
    let mut parts = vec![
        base.into(),
        policy.into(),
        format!("Approved task contract: {}", r["contract"]),
    ];
    if truth(&t["plan"]) {
        parts.push(format!("Plan: {}", s(&t["plan"])));
    }
    if ["plan", "build"].contains(&s(&t["pending"])) && truth(&t["earlier"]) {
        parts.push(s(&t["earlier"]).into());
    }
    if truth(&r["feedback"]) {
        parts.push(format!("Previous failure: {}", s(&r["feedback"])));
    }
    if t["pending"] == "review" {
        let mut summary = json!({"changes":r["changes"]});
        if r["graph"]["edges"].is_array() {
            summary["callers"] =
                json!(arr(&r["graph"]["edges"]).iter().take(8).collect::<Vec<_>>());
        }
        if !arr(&r["graph"]["tests"]).is_empty() {
            summary["tests"] = json!(arr(&r["graph"]["tests"]).iter().take(8).collect::<Vec<_>>());
        }
        if r["graph"]["partial"] == true {
            summary["callersIncomplete"] = json!(true);
        }
        summary["results"] = json!(
            arr(&r["results"])
                .iter()
                .map(|v| json!([v["id"], v["status"], v["summary"]]))
                .collect::<Vec<_>>()
        );
        parts.push(summary.to_string());
    }
    Ok(parts.join("\n"))
}
fn contract(
    core: &Core,
    project: &str,
    chat: &Value,
    input: &Value,
    approved: &Value,
) -> Result<()> {
    let goal = s(&input["goal"]);
    let c = &approved["config"];
    let valid_path = |p: &Value| {
        let p = s(p);
        !p.trim().is_empty() && !p.contains("..") && !p.starts_with('/')
    };
    ensure!(
        !goal.trim().is_empty()
            && goal.encode_utf16().count() <= 4000
            && !arr(&input["scope"]).is_empty()
            && input["protected"].is_array()
            && arr(&input["scope"])
                .iter()
                .chain(arr(&input["protected"]))
                .all(valid_path)
            && !arr(&input["done_when"]).is_empty()
            && arr(&input["done_when"]).iter().all(|criterion| {
                if let Some(text) = criterion.as_str() {
                    !text.trim().is_empty()
                } else {
                    c["checks"].get(s(&criterion["check"])).is_some()
                }
            })
            && arr(&input["roles"])
                .iter()
                .all(|role| roles::IDS.contains(&s(role))),
        "Specify goal, allowed project paths and evidence for each acceptance criterion."
    );
    let mut t = task(core, project, chat)?;
    if t.is_null() {
        t = json!({"id":chat["id"],"edits":[]});
        if let Some(bead) = chat.get("beadId") {
            t["beadId"] = bead.clone();
        }
    }
    if t["run"].is_null() {
        t["run"] = run::new(input, c)?;
    } else {
        run::renew(&mut t["run"], input, c)?;
    }
    t["id"] = chat["id"].clone();
    t["approval"] = approved["fingerprint"].clone();
    for k in ["pending", "block", "plan", "earlier"] {
        t[k] = Value::Null;
    }
    t["queued"] = json!(c["mode"] == "Autonomous");
    t["next"] = json!(if config::route(c, "low", false)?.contains(&"plan") {
        "plan"
    } else {
        "build"
    });
    save(core, project, &t)
}
fn node<'a>(c: &'a Value, stage: &str) -> &'a Value {
    arr(&c["workflow"]["nodes"])
        .iter()
        .find(|node| node["id"] == stage)
        .unwrap_or(&Value::Null)
}
fn changed(core: &Core, id: &str) {
    core.emit(json!({"type":"factory","chatId":id}));
}
fn agent_turn(
    core: &Arc<Core>,
    project: &str,
    t: &mut Value,
    c: &Value,
    stage: &str,
    cancel: &Cancellation,
) -> Result<String> {
    let id = s(&t["id"]).to_owned();
    let mut chat = lookup(core, project, &id)?;
    let node = node(c, stage);
    if t["agent"].is_null() {
        t["agent"] = chat["agent"].clone();
    }
    let agent = node["agent"].as_str().unwrap_or(s(&t["agent"]));
    ensure!(
        c["mode"] != "Autonomous" || agent == "codex",
        "Queue paused. This CLI has no enforced read-only adapter."
    );
    // Every role starts fresh, so it does not lean on what Build or another role concluded.
    if chat["agent"] != agent || chat["stepId"] != stage || stage == "review" {
        chat["sessionId"] = Value::Null;
    }
    chat["agent"] = json!(agent);
    chat["stepId"] = json!(stage);
    let r = &t["run"];
    let mut details = json!({"station":stage,"skills":arr(&node["skills"]),"goal":r["contract"]["goal"],"scope":r["contract"]["scope"],"protected":r["contract"]["protected"],"done_when":r["contract"]["done_when"],"limits":r["limits"],"lines":arr(&r["assessment"]["lines"]),"attempts":r["attempts"],"tokens":r["tokens"],"next":t["next"],"changes":r["changes"],"results":arr(&r["results"]).iter().map(|v|json!([v["id"],v["status"]])).collect::<Vec<_>>()});
    if let Some(v) = t["baseline"].get("version") {
        details["baseline"] = v.clone();
    }
    if let Some(v) = r["assessment"].get("risk") {
        details["risk"] = v.clone();
    }
    chat["factory"] = details;
    core.store.save_chat(project, &mut chat)?;
    let start = arr(&chat["messages"]).len();
    let skills = learning::skills(core, project, &chat).unwrap_or_default();
    let text = match stage {
        "review" => &format!(
            "Review the verified change independently. Role: {}.",
            roles::name(s(&r["reviewing"]))
        ),
        "plan" => "Plan the approved task.",
        _ if truth(&r["feedback"]) => "Repair the reported failure.",
        _ => "Implement the approved plan.",
    };
    let result = crate::chat::station(core, project, &id, text, &cancel.flag)?;
    let saved = lookup(core, project, &id)?;
    let messages = arr(&saved["messages"]).get(start..).unwrap_or_default();
    // Without a new message nothing was sent, and the context is from an earlier turn.
    if !messages.is_empty() {
        learning::used(&mut t["used"], arr(&saved["context"]["sources"]), &skills);
    }
    let tokens = if truth(&saved["context"]["turnTokens"]) {
        n(&saved["context"]["turnTokens"])
    } else {
        (prompt(core, project, &saved)?.encode_utf16().count()
            + messages
                .iter()
                .map(|m| s(&m["text"]).encode_utf16().count())
                .sum::<usize>())
        .div_ceil(3) as u64
    };
    let spent = if stage == "review" {
        "reviewTokens"
    } else {
        "tokens"
    };
    t["run"][spent] = json!(n(&t["run"][spent]) + tokens);
    if let Some(q) = core.factory.queues.lock().get_mut(project)
        && q["active"] == true
    {
        q["tokens"] = json!(n(&q["tokens"]) + tokens);
    }
    let reply = messages.iter().rev().find(|m| m["role"] == "assistant");
    ensure!(
        result["ok"] == true && reply.is_some() && !stopped(cancel),
        "{}",
        result["error"]
            .as_str()
            .unwrap_or("Agent stopped or failed.")
    );
    Ok(s(&reply.unwrap()["text"]).to_owned())
}
fn build(
    core: &Arc<Core>,
    project: &str,
    t: &mut Value,
    approved: &Value,
    before: &Value,
    cancel: &Cancellation,
) -> Result<()> {
    let c = &approved["config"];
    if t["baseline"].is_null() {
        t["baseline"] = before["snapshot"].clone();
    }
    let agent = node(c, "build")["agent"]
        .as_str()
        .or(t["agent"].as_str())
        .map(str::to_owned);
    let enforced = if let Some(agent) = agent {
        agent == "codex"
    } else {
        lookup(core, project, s(&t["id"]))?["agent"] == "codex"
    };
    run::begin_build(&mut t["run"], c, plan(core)?, enforced)?;
    save(core, project, t)?;
    let result = (|| -> Result<()> {
        let reply = agent_turn(core, project, t, c, "build", cancel)?;
        t["fix"] = json!(learning::prose(&reply));
        let state = live(core, project, approved)?;
        ensure!(
            state["version"] == before["version"] && !stopped(cancel) && !plan(core)?,
            "Workspace or permission changed during Build."
        );
        ensure!(run::budget(&t["run"]).is_empty(), "Task budget exhausted.");
        let mut contract = t["run"]["contract"].clone();
        contract["protected"] = json!(
            arr(&contract["protected"])
                .iter()
                .chain(arr(&c["protected"]))
                .collect::<Vec<_>>()
        );
        let edits = edits::apply(Path::new(project), &contract, &reply)?;
        for edit in edits {
            push(&mut t["edits"], edit);
        }
        core.refresh_graph(project);
        Ok(())
    })();
    let after = inventory::scan(Path::new(project));
    let delta = inventory::compare(&t["baseline"], &after);
    let contract = &t["run"]["contract"];
    let mut assessment = policy::assess(c, arr(&delta["changes"]), &delta, Some(contract));
    let graph = graph::neighbors(Path::new(project), &after, &delta["changes"]);
    roles::choose(
        Path::new(project),
        c,
        contract,
        &after,
        &delta,
        &graph,
        &mut assessment,
    );
    t["run"]["graph"] = graph;
    run::finish_build(
        &mut t["run"],
        result.is_ok(),
        &delta["changes"],
        &after["version"],
        &approved["fingerprint"],
        assessment,
    );
    result
}
fn cost(core: &Core, project: &str, id: &str) -> Result<Option<f64>> {
    Ok(lookup(core, project, id)?["costUsd"].as_f64())
}
fn review(
    core: &Arc<Core>,
    project: &str,
    t: &mut Value,
    approved: &Value,
    before: &Value,
    cancel: &Cancellation,
) -> Result<()> {
    let id = s(&t["id"]).to_owned();
    let missing = run::unreviewed(&t["run"])
        .into_iter()
        .map(str::to_owned)
        .collect::<Vec<_>>();
    let mut said = vec![];
    for role in missing {
        t["run"]["reviewing"] = json!(role);
        save(core, project, t)?;
        changed(core, &id);
        let (tokens, usd) = (n(&t["run"]["reviewTokens"]), cost(core, project, &id)?);
        let reply = agent_turn(core, project, t, &approved["config"], "review", cancel)?;
        let after = live(core, project, approved)?;
        ensure!(
            before["version"] == after["version"],
            "Read-only station changed the workspace. Review changes."
        );
        let mut verdict = json!({"id":role,"reply":reply,"tokens":n(&t["run"]["reviewTokens"]).saturating_sub(tokens)});
        if let Some(now) = cost(core, project, &id)? {
            verdict["costUsd"] = json!((now - usd.unwrap_or(0.0)).max(0.0));
        }
        said.push(verdict);
    }
    t["run"]["reviewing"] = Value::Null;
    run::review(&mut t["run"], &live(core, project, approved)?, &said)
}
fn stage(
    core: &Arc<Core>,
    project: &str,
    t: &mut Value,
    approved: &Value,
    station: &str,
    state: &Value,
    cancel: &Cancellation,
) -> Result<()> {
    let c = &approved["config"];
    ensure!(
        state["plan"] != true && !plan(core)?,
        "Leave Plan mode before running Factory."
    );
    ensure!(!stopped(cancel), "Factory stopped.");
    ensure!(
        t["approval"] == approved["fingerprint"],
        "Review your contract against the new rules before continuing."
    );
    if let Some(id) = t["beadId"].as_str().filter(|s| !s.is_empty()) {
        let bead = crate::beads::find(project, id)?;
        let column = s(&bead["column"]);
        ensure!(
            arr(&bead["blockedBy"]).is_empty() && !truth(&bead["archived"]) && !column.is_empty(),
            "Resolve task dependencies or restore the task first."
        );
        if station == "build" && column != "working" {
            crate::beads::move_bead(project, id, column, "working")?;
        }
        if station == "review" && column == "working" {
            crate::beads::move_bead(project, id, column, "review")?;
        }
    }
    // Once per contract, so that the instructions stay the same between turns.
    if ["plan", "build"].contains(&station) && t["earlier"].is_null() {
        t["earlier"] = json!(learning::earlier(core, project, t).unwrap_or_default());
    }
    t["pending"] = json!(station);
    t["block"] = json!("");
    run::start_clock(&mut t["run"]);
    save(core, project, t)?;
    changed(core, s(&t["id"]));
    let outcome = (|| -> Result<()> {
        match station {
            "build" => build(core, project, t, approved, state, cancel)?,
            "review" => review(core, project, t, approved, state, cancel)?,
            "plan" => {
                let reply = agent_turn(core, project, t, c, station, cancel)?;
                let after = live(core, project, approved)?;
                ensure!(
                    state["version"] == after["version"],
                    "Read-only station changed the workspace. Review changes."
                );
                t["plan"] = json!(reply.chars().take(3000).collect::<String>());
            }
            "risk" => run::accept_risk(&mut t["run"]),
            "verify" => {
                let log = dir(core, project)?.join("logs").join(key(t)?);
                run::verify(
                    core,
                    Path::new(project),
                    &mut t["run"],
                    c,
                    &log,
                    cancel,
                    state,
                )?;
            }
            "human" => run::approve(&mut t["run"], state)?,
            _ => bail!("Unknown Factory station."),
        }
        t["next"] = run::gate(&t["run"], &live(core, project, approved)?)["next"].clone();
        Ok(())
    })();
    if let Err(e) = &outcome {
        t["block"] = json!(e.to_string());
    }
    t["pending"] = Value::Null;
    run::stop_clock(&mut t["run"]);
    save(core, project, t)?;
    outcome
}
fn advance(
    core: &Arc<Core>,
    project: &str,
    t: &mut Value,
    approved: &Value,
    cancel: &Cancellation,
    mut action: &str,
    version: &Value,
) -> Result<()> {
    let assisted = approved["config"]["mode"] == "Assisted";
    loop {
        let state = live(core, project, approved)?;
        let next = s(&t["next"]).to_owned();
        ensure!(!plan(core)? && !stopped(cancel), "Factory paused.");
        if next == "ready" {
            let g = gate(t, &state);
            ensure!(g["ready"] == true, "{}", s(&g["reason"]));
            if let Some(id) = t["beadId"].as_str().filter(|s| !s.is_empty()) {
                let row = crate::beads::find(project, id)?;
                if arr(&row["blockedBy"]).is_empty() && row["column"] != "ready" {
                    crate::beads::move_bead(project, id, s(&row["column"]), "ready")?;
                }
            }
            break;
        }
        if next.is_empty()
            || next == "paused"
            || (next == "human" && action != "human")
            || (assisted && action.is_empty())
        {
            break;
        }
        ensure!(
            next != "human" || &state["version"] == version,
            "The reviewed change has expired."
        );
        ensure!(
            ["plan", "build"].contains(&next.as_str())
                || run::gate(&t["run"], &state)["next"] == next,
            "Review the latest Factory report first."
        );
        ensure!(run::budget(&t["run"]).is_empty(), "Task budget exhausted.");
        {
            if let Some(q) = core.factory.queues.lock().get_mut(project)
                && q["active"] == true
                && (n(&q["tokens"]) >= n(&q["maxTokens"])
                    || now() >= n(&q["startedAt"]) + n(&q["maxMinutes"]) * 60000)
            {
                q["paused"] = json!(true);
                bail!("Queue budget exhausted.");
            }
        }
        stage(core, project, t, approved, &next, &state, cancel)?;
        action = "";
        if t["next"] == next
            || core
                .factory
                .queues
                .lock()
                .get(project)
                .is_some_and(|q| q["paused"] == true)
        {
            break;
        }
    }
    Ok(())
}
fn execute(
    core: &Arc<Core>,
    project: &str,
    chat: &Value,
    action: &str,
    data: &Value,
) -> Result<Value> {
    let approved = approval(core, project)?;
    ensure!(!approved.is_null(), "Activate Factory first.");
    let result = (|| -> Result<Value> {
        let operation = core.factory.acquire(project)?;
        *operation.cancel.task.lock() = key(chat)?;
        ensure!(!plan(core)?, "Leave Plan mode before starting Factory.");
        live(core, project, &approved)?;
        if action == "contract" {
            let mut previous = task(core, project, chat)?;
            if truth(&previous["pending"]) {
                previous["run"]["busy"] = Value::Null;
                previous["run"]["buildOK"] = json!(false);
                previous["run"]["activeSince"] = Value::Null;
                previous["pending"] = Value::Null;
                save(core, project, &previous)?;
            }
            contract(core, project, chat, data, &approved)?;
            if approved["config"]["mode"] != "Factory" {
                return Ok(json!({"ok":true}));
            }
        }
        let mut t = task(core, project, chat)?;
        ensure!(
            !t.is_null() && t["id"] == chat["id"] && !truth(&t["pending"]),
            "Open the task chat and review its contract."
        );
        let ask = action == "role" && t["next"] == "human";
        let reject = action == "reject" && ["risk", "human"].contains(&s(&t["next"]));
        if action != "contract" {
            ensure!(
                (reject || ask || t["next"] == action) && !truth(&t["block"]),
                "{}",
                t["block"]
                    .as_str()
                    .filter(|s| !s.is_empty())
                    .unwrap_or("Refresh the Factory report.")
            );
        }
        if reject || ask {
            let state = live(core, project, &approved)?;
            ensure!(
                state["version"] == data["version"],
                "The reviewed change has expired."
            );
            if ask {
                run::add_role(&mut t["run"], &state, s(&data["role"]))?;
                t["next"] = json!("review");
            } else {
                run::reject(&mut t["run"], &state, s(&data["feedback"]))?;
                t["next"] = json!("build");
            }
        }
        t["queued"] = json!(false);
        save(core, project, &t)?;
        let result = advance(
            core,
            project,
            &mut t,
            &approved,
            &operation.cancel,
            match action {
                "reject" => "build",
                "role" => "review",
                _ => action,
            },
            &data["version"],
        );
        learning::learn(core, project, &mut t, &approved["config"], |run| {
            core.learn(project, run)
        });
        result?;
        Ok(json!({"ok":true}))
    })();
    changed(core, s(&chat["id"]));
    result
}
fn queue(core: &Arc<Core>, project: &str, enable: bool) -> Result<Value> {
    if !enable {
        if let Some(q) = core.factory.queues.lock().get_mut(project) {
            q["active"] = json!(false);
            q["paused"] = json!(true);
        }
        return Ok(json!({"ok":true}));
    }
    quiet(core, project)?;
    let approved = approval(core, project)?;
    ensure!(
        verify::adapter(),
        "Queue paused. Unattended checks require the macOS sandbox adapter."
    );
    ensure!(
        approved["config"]["mode"] == "Autonomous" && !plan(core)?,
        "Activate Autonomous and leave Plan mode."
    );
    {
        let mut queues = core.factory.queues.lock();
        ensure!(
            !queues.get(project).is_some_and(|q| q["active"] == true),
            "Another Factory operation is in progress in this workspace."
        );
        let budget = &approved["config"]["taskBudget"];
        queues.insert(project.into(),json!({"mode":"Autonomous","active":true,"tokens":0,"startedAt":now(),"maxTokens":budget["maxTokens"],"maxMinutes":budget["maxMinutes"]}));
    }
    let result = (|| -> Result<Value> {
        loop {
            let q = core
                .factory
                .queues
                .lock()
                .get(project)
                .cloned()
                .unwrap_or_default();
            if q["active"] != true || q["paused"] == true || plan(core)? {
                break;
            }
            let mut tasks = vec![];
            for chat in core.store.list_chats(project)? {
                let t = task(core, project, &chat)?;
                if t["queued"] == true && t["id"] == chat["id"] {
                    tasks.push(chat);
                }
            }
            let rows = if tasks.iter().any(|t| truth(&t["beadId"])) {
                crate::beads::list(project)?
            } else {
                vec![]
            };
            let candidates = tasks
                .into_iter()
                .map(|chat| {
                    let bead = truth(&chat["beadId"]);
                    let mut row = rows
                        .iter()
                        .find(|b| b["id"] == chat["beadId"])
                        .cloned()
                        .unwrap_or_else(|| json!({}));
                    row["approved"] = json!(!bead || truth(&row["column"]));
                    row["chat"] = chat;
                    row
                })
                .collect::<Vec<_>>();
            let Some(candidate) = run::next_task(&q, &candidates) else {
                break;
            };
            let chat = &candidate["chat"];
            execute(core, project, chat, "plan", &Value::Null)?;
            let t = task(core, project, chat)?;
            if arr(&t["run"]["results"])
                .iter()
                .any(|r| ["environment", "timeout", "missing"].contains(&s(&r["status"])))
                && let Some(q) = core.factory.queues.lock().get_mut(project)
            {
                q["paused"] = json!(true);
            }
        }
        Ok(json!({"ok":true}))
    })();
    if let Some(q) = core.factory.queues.lock().get_mut(project) {
        q["active"] = json!(false);
    }
    result
}
pub fn dispatch(core: &Arc<Core>, project: &str, method: &str, args: &[Value]) -> Result<Value> {
    let arg = |i| args.get(i).unwrap_or(&Value::Null);
    match method {
        "getFactory" => get(core, project),
        "simulateFactory" => simulate(arg(0), arg(1)),
        "saveFactory" | "activateFactory" => {
            configure(core, project, arg(0), method == "activateFactory")
        }
        "factoryReport" => inspect(core, project, s(arg(0))),
        "factoryAction" => execute(
            core,
            project,
            &lookup(core, project, s(arg(0)))?,
            s(arg(1)),
            arg(2),
        ),
        "factoryQueue" => queue(core, project, truth(arg(0))),
        "factoryStop" => {
            if let Some(op) = core
                .factory
                .running
                .lock()
                .get(&Path::new(project).canonicalize()?)
            {
                op.stop();
            }
            Ok(json!({"ok":true}))
        }
        "listBeads" => list(core, project),
        "listRuns" => runs::list(core, project),
        "suggestRoles" => Ok(roles::for_scope(arg(0))),
        _ => bail!("Unknown Factory method: {method}"),
    }
}

pub fn stop_all(core: &Arc<Core>) {
    for q in core.factory.queues.lock().values_mut() {
        q["active"] = json!(false);
        q["paused"] = json!(true);
    }
    for op in core.factory.running.lock().values() {
        op.stop();
    }
}

#[cfg(all(test, unix))]
mod tests;
