mod config;
mod edits;
mod graph;
mod inventory;
mod learning;
mod outcome;
mod policy;
mod proof;
mod roles;
mod run;
mod runs;
#[cfg(unix)]
mod verify;
mod workspace;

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
        _: &mut dyn FnMut(&str, &Path) -> Vec<Value>,
    ) -> Result<Vec<Value>> {
        bail!("Factory verification requires the Unix process adapter.")
    }
    pub fn clone(_: &Path, _: &Path, _: &[&str], _: &Cancellation) -> Result<()> {
        bail!("Factory runs require the Unix process adapter.")
    }
    pub fn sandbox(
        _: &std::ffi::OsStr,
        _: &[PathBuf],
        _: bool,
        _: &str,
    ) -> Result<std::process::Command> {
        bail!("Factory runs require the macOS sandbox adapter.")
    }
    pub fn rust(_: &Path, _: &Path) -> Vec<(&'static str, PathBuf)> {
        vec![]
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
struct Running {
    root: PathBuf,
    // The task, or nothing for work on the rules, which needs the project to itself.
    task: String,
    cancel: Arc<Cancellation>,
}
#[derive(Default)]
pub struct Factory {
    running: Mutex<Vec<Running>>,
    files: Mutex<HashMap<PathBuf, Arc<Mutex<()>>>>,
    queues: Mutex<HashMap<String, Value>>,
    logs: Mutex<HashMap<PathBuf, outcome::Cached>>,
}
struct Operation<'a> {
    factory: &'a Factory,
    cancel: Arc<Cancellation>,
}
impl Drop for Operation<'_> {
    fn drop(&mut self) {
        self.factory
            .running
            .lock()
            .retain(|op| !Arc::ptr_eq(&op.cancel, &self.cancel));
    }
}
impl Factory {
    fn acquire(&self, project: &str, task: &str) -> Result<Operation<'_>> {
        let root = Path::new(project).canonicalize()?;
        let mut running = self.running.lock();
        let here = running
            .iter()
            .filter(|op| op.root == root)
            .collect::<Vec<_>>();
        ensure!(
            here.iter()
                .all(|op| !op.task.is_empty() && !task.is_empty() && op.task != task),
            "Another Factory operation is in progress in this workspace."
        );
        ensure!(
            here.len() < workspace::LIMIT,
            "{} runs are already working in this project. Wait for one of them.",
            workspace::LIMIT
        );
        let cancel = Arc::new(Cancellation::default());
        running.push(Running {
            root,
            task: task.into(),
            cancel: cancel.clone(),
        });
        Ok(Operation {
            factory: self,
            cancel,
        })
    }
    /// Held while the project's own files are copied or written by a run.
    fn files(&self, project: &str) -> Result<Arc<Mutex<()>>> {
        let root = Path::new(project).canonicalize()?;
        Ok(self.files.lock().entry(root).or_default().clone())
    }
    /// The tasks being worked on in a project. Empty text stands for work on the rules.
    fn working(&self, project: &str) -> Vec<String> {
        let Ok(root) = Path::new(project).canonicalize() else {
            return vec![];
        };
        self.running
            .lock()
            .iter()
            .filter(|op| op.root == root)
            .map(|op| op.task.clone())
            .collect()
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
/// Whether the run a chat belongs to is being worked on.
pub fn busy(core: &Arc<Core>, project: &str, chat: &Value) -> bool {
    key(chat).is_ok_and(|key| core.factory.working(project).contains(&key))
}
// No more work can start until something is done.
fn full(working: &[String]) -> bool {
    working.len() >= workspace::LIMIT || working.iter().any(String::is_empty)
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
    let mut assessed = policy::assess(c, arr(paths), &json!({"copy":true}), None);
    assessed["route"] = json!(config::route(
        c,
        s(&assessed["risk"]),
        assessed["requiresReview"] == true
    )?);
    Ok(assessed)
}
fn configure(core: &Arc<Core>, project: &str, c: &Value, activate: bool) -> Result<Value> {
    let _operation = core.factory.acquire(project, "")?;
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
        ensure!(core.confirm(&format!("Approve {} checks locally?",s(&c["mode"])),&format!("{project} · {}\n\n{detail}\n\nOnly approve trusted code. {}",s(&c["cwd"]),if verify::adapter() {"Agents and checks work in copies of the project. They can use the network, but only write in the copy."} else {"Checks run in a temporary copy with your OS permissions and network access."})),"Rules saved. Command approval cancelled.");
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
    live_at(core, project, Path::new(project), approved)
}
fn live_run(core: &Core, project: &str, t: &Value, approved: &Value) -> Result<Value> {
    live_at(core, project, &workspace::root(t, project), approved)
}
// The rules always come from the project. A run that changes them in its copy is high risk, and they apply once it is in.
fn live_at(core: &Core, project: &str, root: &Path, approved: &Value) -> Result<Value> {
    let snapshot = inventory::scan(root);
    let fingerprint = inventory::fingerprint(Path::new(project), &approved["config"])?;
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
// For lists: nobody else writes in a run's copy, so its files are not read again each time.
fn known(core: &Core, project: &str, t: &Value, approved: &Value) -> Result<Value> {
    let fingerprint = inventory::fingerprint(Path::new(project), &approved["config"])?;
    ensure!(
        fingerprint == s(&approved["fingerprint"]),
        "Factory rules or npm scripts changed. Review and activate again."
    );
    Ok(json!({"version":t["run"]["version"],"fingerprint":fingerprint,"plan":plan(core)?}))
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
    let chat = json!({"beadId":id});
    ensure!(
        !busy(core, project, &chat),
        "Another Factory operation is in progress in this workspace."
    );
    let t = task(core, project, &chat)?;
    let g = gate(&t, &live_run(core, project, &t, &approved)?);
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
    let mut state = None;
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
        let own = truth(&t["run"]["copy"]).then(|| known(core, project, &t, &approved));
        let g = match own
            .as_ref()
            .unwrap_or_else(|| state.get_or_insert_with(|| live(core, project, &approved)))
        {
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
    let working = core.factory.working(project);
    let own = if t.is_null() { String::new() } else { key(&t)? };
    let mut report = json!({"mode":c["mode"],"busy":working.contains(&own)||full(&working),"running":working.contains(&own),"defaults":c["taskBudget"],"checks":c["checks"].as_object().map(|c|c.keys().collect::<Vec<_>>())});
    if let Some(q) = core.factory.queues.lock().get(project) {
        report["queue"] = q["active"].clone();
    }
    if t.is_null() {
        return Ok(report);
    }
    report["decision"] = match live_run(core, project, &t, &approved) {
        Ok(state) => gate(&t, &state),
        Err(e) => json!({"reason":e.to_string(),"ready":false}),
    };
    report["proof"] = json!(proof::list(&t["run"]));
    for k in [
        "run", "pending", "next", "edits", "queued", "landed", "putBack",
    ] {
        if let Some(v) = t.get(k) {
            report[k] = v.clone();
        }
    }
    report["chatId"] = t["id"].clone();
    Ok(report)
}
const BUILD: &str = concat!(
    "You work in your own copy of the project. Edit the files there directly, run the checks, and start the product to see that the change works. You cannot write anywhere else.\n",
    "Change only files the contract allows. Anything else is put back. Make the smallest change that meets the goal.\n",
    "Follow TESTING.md if there is one. Save what proves the change, such as pictures of the result, in the folder $AGENTIDE_PROOF (png, jpg, txt, md or json). Passing tests alone prove little.\n",
    "If the same step fails twice, stop and describe what blocks you.\n",
    "End with what you changed, how you proved it and one weakness in your solution."
);
const REVIEW: &str = concat!(
    "You did not build this. You work in a throwaway copy, so run the product and the checks yourself and try to break it: empty data, wrong input, a double click, two things at once. Follow TESTING.md if there is one. ",
    "Measure for yourself and never repeat a number from the builder. Save pictures and output in the folder $AGENTIDE_PROOF. ",
    "Every problem needs the command you ran, what happened and what should have happened. No remarks on style or possible future risks. Finding nothing is a valid answer. List what you did not check."
);
/// Whether an agent can be given real tools, because something keeps it inside its own copy.
fn tools(agent: &str) -> bool {
    agent == "codex" || verify::adapter()
}
/// Keeps an agent's process inside its copy. Codex brings its own sandbox, and sandboxes cannot be nested.
pub fn confine(
    command: std::process::Command,
    agent: &str,
    place: &crate::chat::Place,
) -> Result<std::process::Command> {
    let mut confined = if agent == "codex" || !verify::adapter() {
        command
    } else {
        let mut folders = vec![place.scratch.clone()];
        if place.write {
            folders.push(place.dir.clone());
        }
        // Only where the agent keeps its sessions. Settings, hooks and skills would also apply outside this run.
        let own = match agent {
            "gemini" => &[".gemini/tmp"][..],
            _ => &[
                ".claude/projects",
                ".claude/session-env",
                ".claude/shell-snapshots",
            ],
        };
        let rules = own
            .iter()
            .map(|dir| {
                format!(r#" (allow file-write* (subpath (string-append (param "HOME") "/{dir}")))"#)
            })
            .collect::<String>();
        let mut outer = verify::sandbox(command.get_program(), &folders, true, &rules)?;
        for (name, value) in command.get_envs() {
            if let Some(value) = value {
                outer.env(name, value);
            }
        }
        outer
    };
    for name in ["TMPDIR", "CLAUDE_CODE_TMPDIR"] {
        confined.env(name, &place.scratch);
    }
    confined
        .env("AGENTIDE_PROOF", place.scratch.join("proof"))
        .env("npm_config_cache", place.scratch.join("npm"))
        .envs(verify::rust(&place.dir, &place.scratch));
    Ok(confined)
}
pub fn prompt(core: &Arc<Core>, project: &str, chat: &Value) -> Result<String> {
    if approval(core, project)?.is_null() {
        return Ok(String::new());
    }
    let t = task(core, project, chat)?;
    let working = ["build", "review"].contains(&s(&t["pending"])) && tools(s(&chat["agent"]));
    let base = if working {
        "Factory manages the board. Never change task status, commit or push."
    } else {
        "Factory manages the board. Stay read-only. Never change task status, write files or execute project scripts."
    };
    if t.is_null() {
        return Ok(format!(
            "{base} Clarify the task and suggest scope and acceptance criteria for a contract."
        ));
    }
    let r = &t["run"];
    let policy = match s(&t["pending"]) {
        "build" if working => BUILD,
        "build" => edits::INSTRUCTIONS,
        "review" => &format!(
            "{} {} End with [[approved]] or [[changes-needed]] on a separate line.",
            roles::instructions(s(&r["reviewing"])),
            if working {
                REVIEW
            } else {
                "Report only problems you can point to."
            }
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
        if truth(&r["contract"]["measure"]) {
            summary["measureBefore"] = r["before"].clone();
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
                .all(|role| roles::IDS.contains(&s(role)))
            && (input["measure"].is_null()
                || (c["checks"].get(s(&input["measure"]["check"])).is_some()
                    && ["atMost", "atLeast"].contains(&s(&input["measure"]["goal"]))
                    && input["measure"]["value"].is_number())),
        "Specify goal, allowed project paths and evidence for each acceptance criterion."
    );
    let mut t = task(core, project, chat)?;
    if t.is_null() {
        t = json!({"id":chat["id"],"edits":[]});
        if let Some(bead) = chat.get("beadId") {
            t["beadId"] = bead.clone();
        }
    }
    if truth(&t["landed"]) {
        // The change is in the project, so the next one starts from a new copy.
        for k in ["landed", "copy", "baseline", "edits", "putBack"] {
            t[k] = Value::Null;
        }
        t["run"]["landed"] = Value::Null;
        t["run"]["before"] = Value::Null;
    }
    if t["run"].is_null() {
        t["run"] = run::new(input, c)?;
    } else {
        run::renew(&mut t["run"], input, c)?;
    }
    t["id"] = chat["id"].clone();
    t["approval"] = approved["fingerprint"].clone();
    for k in ["pending", "block", "plan", "earlier", "yes"] {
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
    dir: &Path,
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
        c["mode"] != "Autonomous" || tools(agent),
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
    let scratch = tempfile::Builder::new().prefix("agentide-run-").tempdir()?;
    let place = crate::chat::Place {
        dir: dir.into(),
        write: stage != "plan" && tools(agent),
        scratch: scratch.path().canonicalize()?,
    };
    let proof = place.scratch.join("proof");
    fs::create_dir(&proof)?;
    let result = crate::chat::station(core, project, &id, text, &place, &cancel.flag)?;
    let from = if stage == "review" {
        s(&t["run"]["reviewing"]).to_owned()
    } else {
        stage.to_owned()
    };
    for item in proof::keep(core, project, &key(t)?, &from, &proof) {
        push(&mut t["run"]["proof"], item);
    }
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
    let work = workspace::root(t, project);
    let agent = match node(c, "build")["agent"].as_str().or(t["agent"].as_str()) {
        Some(agent) => agent.to_owned(),
        None => s(&lookup(core, project, s(&t["id"]))?["agent"]).to_owned(),
    };
    run::begin_build(&mut t["run"], c, plan(core)?, tools(&agent))?;
    t["run"]["proof"] = json!([]);
    for k in ["yes", "putBack"] {
        t[k] = Value::Null;
    }
    save(core, project, t)?;
    let mut contract = t["run"]["contract"].clone();
    contract["protected"] = json!(
        arr(&contract["protected"])
            .iter()
            .chain(arr(&c["protected"]))
            .collect::<Vec<_>>()
    );
    let result = (|| -> Result<()> {
        if truth(&contract["measure"]) && t["run"]["before"].is_null() {
            t["run"]["before"] = before_build(core, project, t, c, &work, before, cancel)?;
            save(core, project, t)?;
        }
        let reply = agent_turn(core, project, t, c, "build", &work, cancel)?;
        t["fix"] = json!(learning::prose(&reply));
        live(core, project, approved)?;
        ensure!(
            !stopped(cancel) && !plan(core)?,
            "Workspace or permission changed during Build."
        );
        if !tools(&agent) {
            edits::apply(&work, &contract, &reply)?;
        }
        Ok(())
    })();
    let outside = workspace::tidy(project, t, &contract)?;
    if !outside.is_empty() {
        t["putBack"] = json!(outside);
    }
    assess(project, t, approved, result.is_ok());
    result
}
// What a contract wants to improve, measured the same way before and after.
fn before_build(
    core: &Core,
    project: &str,
    t: &Value,
    c: &Value,
    work: &Path,
    state: &Value,
    cancel: &Cancellation,
) -> Result<Value> {
    let check = s(&t["run"]["contract"]["measure"]["check"]);
    let mut r = t["run"].clone();
    r["assessment"] = json!({"checks":[check]});
    r["version"] = state["version"].clone();
    r["fingerprint"] = state["fingerprint"].clone();
    let log = dir(core, project)?.join("logs").join(key(t)?);
    let results = verify::checks(core, work, &r, c, &log, cancel, &mut |_, _| vec![])?;
    let value = results[0]["measure"].clone();
    ensure!(
        value.is_number(),
        "{check} did not print a line such as \"agentide-measure 0.8\", so there is nothing to compare with. {}",
        s(&results[0]["summary"])
    );
    Ok(value)
}
// Looks at what the run has changed so far, and decides risk, checks and who reviews.
fn assess(project: &str, t: &mut Value, approved: &Value, ok: bool) {
    let c = &approved["config"];
    let work = workspace::root(t, project);
    let after = inventory::scan(&work);
    let mut delta = inventory::compare(&t["baseline"], &after);
    delta["copy"] = json!(workspace::exists(t));
    let contract = &t["run"]["contract"];
    let mut assessment = policy::assess(c, arr(&delta["changes"]), &delta, Some(contract));
    let graph = graph::neighbors(&work, &after, &delta["changes"]);
    roles::choose(&work, c, contract, &after, &delta, &graph, &mut assessment);
    t["edits"] = workspace::edits(t, &delta["changes"]);
    t["run"]["graph"] = graph;
    run::finish_build(
        &mut t["run"],
        ok,
        &delta["changes"],
        &after["version"],
        &approved["fingerprint"],
        assessment,
    );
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
        // Nothing a reviewer does in its copy is kept, so it can run and change whatever it likes.
        let throwaway = tempfile::Builder::new()
            .prefix("agentide-review-")
            .tempdir()?;
        let dir = throwaway.path().canonicalize()?.join("project");
        verify::clone(&workspace::root(t, project), &dir, &[], cancel)?;
        let reply = agent_turn(
            core,
            project,
            t,
            &approved["config"],
            "review",
            &dir,
            cancel,
        )?;
        let after = live_run(core, project, t, approved)?;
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
    let state = live_run(core, project, t, approved)?;
    run::review(&mut t["run"], &state, &said)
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
    let made;
    let mut state = state;
    if ["plan", "build"].contains(&station) && !workspace::exists(t) {
        workspace::create(core, project, t, cancel)?;
        made = live_run(core, project, t, approved)?;
        state = &made;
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
                let dir = workspace::root(t, project);
                let reply = agent_turn(core, project, t, c, station, &dir, cancel)?;
                let after = live_run(core, project, t, approved)?;
                ensure!(
                    state["version"] == after["version"],
                    "Read-only station changed the workspace. Review changes."
                );
                t["plan"] = json!(reply.chars().take(3000).collect::<String>());
            }
            "risk" => run::accept_risk(&mut t["run"]),
            "verify" => {
                let log = dir(core, project)?.join("logs").join(key(t)?);
                let (root, id) = (workspace::root(t, project), key(t)?);
                run::verify(
                    core,
                    &root,
                    &mut t["run"],
                    c,
                    &log,
                    cancel,
                    state,
                    &mut |check, found| proof::keep(core, project, &id, check, found),
                )?;
            }
            "human" => {
                run::approve(&mut t["run"], state)?;
                // The same yes puts the change in the project.
                t["yes"] = json!(true);
            }
            _ => bail!("Unknown Factory station."),
        }
        t["next"] = run::gate(&t["run"], &live_run(core, project, t, approved)?)["next"].clone();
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
// Puts an approved change in the project, or sends it back to be verified or merged when the project has moved on.
fn land(
    core: &Arc<Core>,
    project: &str,
    t: &mut Value,
    approved: &Value,
    state: &Value,
) -> Result<()> {
    let g = gate(t, state);
    ensure!(g["next"] == "land", "{}", s(&g["reason"]));
    let bead = t["beadId"].as_str().filter(|s| !s.is_empty());
    let title = bead
        .and_then(|id| crate::beads::find(project, id).ok())
        .and_then(|bead| bead["title"].as_str().map(str::to_owned))
        .unwrap_or_else(|| s(&t["run"]["contract"]["goal"]).to_owned());
    match workspace::land(core, project, t, &approved["config"], &title)? {
        workspace::Landing::Done(done) => {
            run::landed(&mut t["run"], &done);
            t["landed"] = done;
            t["copy"] = Value::Null;
            t["next"] = json!("ready");
            save(core, project, t)?;
            core.refresh_graph(project);
        }
        workspace::Landing::Moved => {
            assess(project, t, approved, true);
            t["next"] = json!("verify");
            save(core, project, t)?;
        }
        workspace::Landing::Conflict(files) => {
            assess(project, t, approved, true);
            t["yes"] = Value::Null;
            run::conflict(&mut t["run"], &files);
            t["next"] = json!("build");
            save(core, project, t)?;
        }
    }
    changed(core, s(&t["id"]));
    Ok(())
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
        let state = live_run(core, project, t, approved)?;
        let next = s(&t["next"]).to_owned();
        ensure!(!plan(core)? && !stopped(cancel), "Factory paused.");
        if next == "land" {
            if action == "land" {
                ensure!(
                    &state["version"] == version,
                    "The reviewed change has expired."
                );
                t["yes"] = json!(true);
            }
            if t["yes"] != true {
                break;
            }
            land(core, project, t, approved, &state)?;
            action = "";
            continue;
        }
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
        let operation = core.factory.acquire(project, &key(chat)?)?;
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
                if approved["config"]["autoStart"] == true {
                    resume(core, project);
                }
                return Ok(json!({"ok":true}));
            }
        }
        let mut t = task(core, project, chat)?;
        ensure!(
            !t.is_null() && t["id"] == chat["id"] && !truth(&t["pending"]),
            "Open the task chat and review its contract."
        );
        let ask = action == "role" && t["next"] == "human";
        let reject = action == "reject" && ["risk", "human", "land"].contains(&s(&t["next"]));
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
            let state = live_run(core, project, &t, &approved)?;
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
// The next task that is approved for the queue and not already started.
fn queued(
    core: &Core,
    project: &str,
    q: &Value,
    started: &HashSet<String>,
) -> Result<Option<Value>> {
    let mut tasks = vec![];
    for chat in core.store.list_chats(project)? {
        let t = task(core, project, &chat)?;
        if t["queued"] == true && t["id"] == chat["id"] && !started.contains(&key(&chat)?) {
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
    Ok(run::next_task(q, &candidates).map(|row| row["chat"].clone()))
}
// The queue as a whole may use as much as this many tasks.
const QUEUE: u64 = 5;
fn queue(core: &Arc<Core>, project: &str, enable: bool) -> Result<Value> {
    if !enable {
        if let Some(q) = core.factory.queues.lock().get_mut(project) {
            q["active"] = json!(false);
            q["paused"] = json!(true);
        }
        return Ok(json!({"ok":true}));
    }
    let approved = approval(core, project)?;
    ensure!(
        verify::adapter(),
        "Queue paused. Unattended checks require the macOS sandbox adapter."
    );
    ensure!(
        approved["config"]["mode"] == "Autonomous" && !plan(core)?,
        "Activate Autonomous and leave Plan mode."
    );
    let parallel = approved["config"]["parallel"].as_u64().unwrap_or(1) as usize;
    {
        let mut queues = core.factory.queues.lock();
        ensure!(
            !queues.get(project).is_some_and(|q| q["active"] == true),
            "Another Factory operation is in progress in this workspace."
        );
        let budget = &approved["config"]["taskBudget"];
        queues.insert(project.into(),json!({"mode":"Autonomous","active":true,"tokens":0,"startedAt":now(),"maxTokens":n(&budget["maxTokens"])*QUEUE,"maxMinutes":n(&budget["maxMinutes"])*QUEUE}));
    }
    let pause = || {
        if let Some(q) = core.factory.queues.lock().get_mut(project) {
            q["paused"] = json!(true);
        }
    };
    let result = std::thread::scope(|scope| -> Result<Value> {
        let (done, finished) = std::sync::mpsc::channel();
        let mut started = HashSet::new();
        let (mut working, mut failures) = (0, 0);
        let mut problem = None;
        loop {
            while working < parallel {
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
                // A person may have started runs of their own meanwhile. The queue then waits for its next turn.
                if full(&core.factory.working(project)) {
                    break;
                }
                let Some(chat) = queued(core, project, &q, &started)? else {
                    break;
                };
                started.insert(key(&chat)?);
                working += 1;
                let done = done.clone();
                scope.spawn(move || {
                    let result = execute(core, project, &chat, "plan", &Value::Null)
                        .and_then(|_| task(core, project, &chat));
                    let _ = done.send(result);
                });
            }
            if working == 0 {
                break;
            }
            // A task approved meanwhile should not wait for this one when there is room for both.
            let result = if working < parallel {
                match finished.recv_timeout(std::time::Duration::from_secs(2)) {
                    Err(std::sync::mpsc::RecvTimeoutError::Timeout) => continue,
                    result => result?,
                }
            } else {
                finished.recv()?
            };
            working -= 1;
            match result {
                Ok(t) => {
                    failures = 0;
                    // Something is wrong with the machine or the rules, so the next task would meet it too.
                    if arr(&t["run"]["results"])
                        .iter()
                        .any(|r| ["environment", "timeout", "missing"].contains(&s(&r["status"])))
                    {
                        pause();
                    }
                }
                Err(e) => {
                    failures += 1;
                    if failures >= 2 {
                        pause();
                    }
                    problem = Some(e);
                }
            }
        }
        problem.map_or_else(|| Ok(json!({"ok":true})), Err)
    });
    if let Some(q) = core.factory.queues.lock().get_mut(project) {
        q["active"] = json!(false);
    }
    result
}
/// Starts the queue by itself when the rules allow it and something waits. An approved contract and the start of the app are what triggers it.
pub fn resume(core: &Arc<Core>, project: &str) {
    let waits = || -> Result<bool> {
        let approved = approval(core, project)?;
        if approved["config"]["autoStart"] != true
            || approved["config"]["mode"] != "Autonomous"
            || live(core, project, &approved).is_err()
        {
            return Ok(false);
        }
        Ok(runs::tasks(core, project)?
            .values()
            .any(|t| t.as_ref().is_ok_and(|t| t["queued"] == true)))
    };
    if waits().unwrap_or(false) {
        let (core, project) = (core.clone(), project.to_owned());
        std::thread::spawn(move || {
            // An active queue takes the task by itself.
            let _ = queue(&core, &project, true);
            core.emit(json!({"type":"factory"}));
        });
    }
}
/// Called when a chat is deleted. The run it held is gone with it, unless the change is already in the project.
pub fn forget(core: &Core, project: &str, chat: &Value) {
    if let Ok(mut t) = task(core, project, chat)
        && t["id"] == chat["id"]
        && !t.is_null()
    {
        workspace::forget(core, project, &t);
        if truth(&t["copy"]) {
            t["copy"] = Value::Null;
            t["queued"] = json!(false);
            t["block"] =
                json!("The chat of this run was deleted. Approve a contract to start over.");
            for k in ["baseline", "edits"] {
                t[k] = Value::Null;
            }
            let _ = save(core, project, &t);
        }
    }
}
// Yes prepares a chat with a contract to approve. Nothing is built before that.
fn answer_guard(core: &Arc<Core>, project: &str, id: &str, yes: bool) -> Result<Value> {
    let guard = core.guard(project, id, yes)?;
    if !yes {
        return Ok(json!({"ok":true}));
    }
    let mut chat = core.store.create_chat(
        project,
        &json!({"title":format!("Guard · {}", s(&guard["title"]))}),
    )?;
    let mut done = vec![json!(
        "The guard fails on the old mistake and passes on the code as it is"
    )];
    if !approval(core, project)?["config"]["checks"]["unit"].is_null() {
        done.push(json!({"check":"unit"}));
    }
    chat["contract"] =
        json!({"goal":guard["goal"],"scope":guard["files"],"protected":[],"done_when":done});
    core.store.save_chat(project, &mut chat)?;
    Ok(json!({"chatId":chat["id"]}))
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
            let root = Path::new(project).canonicalize()?;
            let task = match s(arg(0)) {
                "" => None,
                id => Some(key(&lookup(core, project, id)?)?),
            };
            for op in core.factory.running.lock().iter() {
                if op.root == root && task.as_ref().is_none_or(|task| *task == op.task) {
                    op.cancel.stop();
                }
            }
            Ok(json!({"ok":true}))
        }
        "runProof" => {
            let t = task(core, project, &lookup(core, project, s(arg(0)))?)?;
            proof::open(core, project, &t, s(arg(1)))
        }
        "answerGuard" => answer_guard(core, project, s(arg(0)), truth(arg(1))),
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
    for op in core.factory.running.lock().iter() {
        op.cancel.stop();
    }
}

#[cfg(all(test, unix))]
mod tests;
