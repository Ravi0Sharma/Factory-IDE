use crate::{
    AGENTS, array, chat, memory,
    store::{Store, read_json, write_json},
};
use anyhow::{Context, Result, bail, ensure};
use serde_json::{Value, json};
use std::{
    collections::{BTreeMap, HashMap, HashSet},
    io::Read,
    path::Path,
    process::Stdio,
    thread,
    time::Duration,
};
use wait_timeout::ChildExt;

pub fn run(p: &str, name: &str, args: &[&str], seconds: u64) -> Result<String> {
    ensure!(chat::binary(name).is_some(), "Install {name} first.");
    let mut command = chat::command(name);
    for key in [
        "BEADS_DIR",
        "BEADS_DB",
        "GIT_DIR",
        "GIT_WORK_TREE",
        "GIT_INDEX_FILE",
    ] {
        command.env_remove(key);
    }
    let mut child = command
        .current_dir(p)
        .env("BD_NON_INTERACTIVE", "1")
        .args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()?;
    fn drain(pipe: impl Read + Send + 'static) -> thread::JoinHandle<std::io::Result<Vec<u8>>> {
        thread::spawn(move || {
            let mut buf = Vec::new();
            pipe.take(32 * 1024 * 1024 + 1).read_to_end(&mut buf)?;
            Ok(buf)
        })
    }
    let out = drain(child.stdout.take().context("Missing stdout.")?);
    let err = drain(child.stderr.take().context("Missing stderr.")?);
    let Some(status) = child.wait_timeout(Duration::from_secs(seconds))? else {
        let _ = child.kill();
        let _ = child.wait();
        bail!("{name} timed out.");
    };
    let stdout = out.join().ok().context("Missing command output.")??;
    let stderr = err.join().ok().context("Missing command diagnostics.")??;
    ensure!(stdout.len() <= 32 * 1024 * 1024, "Too much command output.");
    if !status.success() {
        let detail = String::from_utf8_lossy(if stderr.is_empty() { &stdout } else { &stderr });
        bail!(
            "{} {} failed. {}",
            name,
            args[0],
            crate::store::cut(detail.trim(), 600)
        );
    }
    Ok(String::from_utf8(stdout)?)
}
fn probe(p: &str) -> bool {
    run(p, "rtk", &["hook", "check", "git status"], 5).is_ok_and(|s| s.trim() == "rtk git status")
}
fn hook(p: &str, a: &str, install: bool) -> Result<&'static str> {
    let (dir, file, event, matcher) = match a {
        "claude" => (".claude", "settings.local.json", "PreToolUse", "Bash"),
        "codex" => (".codex", "hooks.json", "PreToolUse", "Bash"),
        "gemini" => (
            ".gemini",
            "settings.json",
            "BeforeTool",
            "run_shell_command",
        ),
        _ => bail!("Unknown agent."),
    };
    let folder = Path::new(p).join(dir);
    let file = folder.join(file);
    ensure!(
        !folder.is_symlink() && !file.is_symlink(),
        "Cannot modify linked hook files."
    );
    let mut settings = read_json(&file)?.unwrap_or(json!({}));
    ensure!(
        settings.is_object(),
        "Invalid settings in {}",
        file.display()
    );
    if settings["hooks"].is_null() {
        settings["hooks"] = json!({});
    }
    ensure!(
        settings["hooks"].is_object(),
        "Invalid hooks in {}",
        file.display()
    );
    let list = &mut settings["hooks"][event];
    if list.is_null() {
        *list = json!([]);
    }
    let list = list
        .as_array_mut()
        .with_context(|| format!("Invalid hook list in {}", file.display()))?;
    let command = format!("rtk hook {a}");
    if list.iter().any(|e| {
        e["matcher"] == matcher && array(&e["hooks"]).iter().any(|h| h["command"] == command)
    }) {
        return Ok("Configured");
    }
    if install {
        list.push(json!({"matcher":matcher,"hooks":[{"type":"command","command":command}]}));
        write_json(&file, &settings)?;
    }
    Ok("Available")
}
/// Graphify's own folder. Its content is derived from the code, so the factory does not count it as a change.
pub const GRAPH: &str = "graphify-out";
/// Builds or updates the graph from code only, which runs locally and without a model.
pub fn build_graph(p: &str) -> Result<()> {
    let folder = Path::new(p).join(GRAPH);
    ensure!(!folder.is_symlink(), "Expected a local graph folder.");
    if folder.join("graph.json").is_file() {
        run(p, "graphify", &["update", "."], 120)?;
        return Ok(());
    }
    ensure!(
        !std::env::home_dir().is_some_and(|home| home.starts_with(p)),
        "This folder holds your whole home folder. Open a project folder to map its code."
    );
    ensure!(
        chat::binary("graphify").is_some(),
        "Install graphify first."
    );
    let new = !folder.try_exists()?;
    if new {
        // Keeps the graph out of Git from the start, without touching the project's own ignore file.
        std::fs::create_dir(&folder)?;
        std::fs::write(folder.join(".gitignore"), "*\n")?;
    }
    let result = run(p, "graphify", &["extract", ".", "--code-only"], 300);
    if new && result.is_err() {
        std::fs::remove_dir_all(&folder)?;
    }
    result.map(|_| ())
}
/// The graph as files and the links between them, with the files that differ from the last commit marked.
pub fn code_graph(p: &str) -> Result<Value> {
    let file = Path::new(p).join(GRAPH).join("graph.json");
    ensure!(
        file.metadata()?.len() <= 256 * 1024 * 1024,
        "The code graph is too large to show."
    );
    let data: Value = serde_json::from_slice(&std::fs::read(&file)?)?;
    let mut nodes = HashMap::new();
    let mut files = BTreeMap::new();
    for node in array(&data["nodes"]) {
        let (Some(id), Some(path)) = (node["id"].as_str(), node["source_file"].as_str()) else {
            continue;
        };
        // Manifests and documents are in the graph too, but nearly every file points at them.
        let ext = path.rsplit('.').next().unwrap_or_default();
        if !["json", "toml", "yaml", "yml", "lock", "md", "txt"].contains(&ext) {
            nodes.insert(id, path);
            files.insert(path, 0);
        }
    }
    for (i, index) in files.values_mut().enumerate() {
        *index = i;
    }
    let mut links = BTreeMap::new();
    for link in array(&data["links"]) {
        let end = |key: &str| {
            link[key]
                .as_str()
                .and_then(|id| nodes.get(id))
                .map(|path| files[path])
        };
        if let (Some(from), Some(to)) = (end("source"), end("target"))
            && from != to
        {
            *links.entry((from, to)).or_insert(0) += 1;
        }
    }
    // Both fail in a folder without Git, and the first one before the first commit.
    let listed = [
        &["diff", "--name-only", "--relative", "-z", "HEAD"][..],
        &["ls-files", "--others", "--exclude-standard", "-z"],
    ]
    .map(|args| run(p, "git", args, 15).unwrap_or_default());
    let changed: HashSet<&str> = listed.iter().flat_map(|s| s.split('\0')).collect();
    Ok(json!({
        "files": files.keys().map(|path| json!({"path":path,"changed":changed.contains(path)})).collect::<Vec<_>>(),
        "links": links.iter().map(|((from, to), count)| json!([from, to, count])).collect::<Vec<_>>(),
    }))
}
/// "ready" needs both the graph file and the tool that reads it.
pub fn graph(p: &str) -> &'static str {
    let built = Path::new(p).join(GRAPH).join("graph.json").is_file();
    match (built, chat::binary("graphify").is_some()) {
        (true, true) => "ready",
        (true, false) => "built",
        (false, true) => "available",
        _ => "none",
    }
}
/// How to find code here. The text only changes when a graph appears or goes away, since new instructions are resent in full.
pub fn lookup(p: &str) -> &'static str {
    if graph(p) == "ready" {
        "To find a name or text, use your search tool or grep and read only the parts that match. To learn what depends on something, run graphify affected \"<name or file>\". For how parts connect, run graphify explain \"<name>\", graphify path \"<a>\" \"<b>\" or graphify query \"<question>\". The graph is a snapshot, so confirm its answer in the source. A missing link proves nothing."
    } else {
        "To find code, search for the name or text with your search tool or grep and read only the parts that match. Before changing a shared function, search for its callers."
    }
}
pub fn install(p: &str, a: &str) -> Result<()> {
    ensure!(probe(p), "Install or upgrade rtk first.");
    hook(p, a, true)?;
    Ok(())
}
pub fn get(store: &Store, p: &str) -> Result<Value> {
    let mut result = json!({"hooks":{},"rtk":probe(p),"graph":graph(p),"notes":[]});
    for a in AGENTS {
        result["hooks"][a] = json!(
            hook(p, a, false)
                .map(String::from)
                .unwrap_or_else(|e| e.to_string())
        );
    }
    if result["rtk"] == true {
        result["savings"]=run(p,"rtk",&["gain","--project","--format","json"],5).ok()
        .and_then(|s|serde_json::from_str::<Value>(&s).ok()).map(|v|json!({"commands":v["summary"]["total_commands"],"saved":v["summary"]["total_saved"]})).unwrap_or_default();
    }
    match memory::location(store, p, false).and_then(|loc| Ok((memory::notes(&loc.folder)?, loc))) {
        Ok((notes, loc)) => {
            result["vault"] = json!(loc.vault);
            result["folder"] = json!(loc.folder);
            result["auto"] = json!(loc.auto);
            result["notes"] = json!(notes);
        }
        Err(e) => result["memoryError"] = json!(e.to_string()),
    }
    Ok(result)
}
