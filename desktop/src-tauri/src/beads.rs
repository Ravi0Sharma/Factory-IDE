use crate::{array, chat, integrations, skills};
use anyhow::{Context, Result, bail, ensure};
use parking_lot::Mutex;
use serde_json::{Value, json};
use std::{collections::HashSet, fs, path::Path};

pub const NOTE: &str = "Track issues in Beads with bd. Use bd ready --json, bd list --all --json and bd show ID --json. Use bd create, bd update ID --status in_progress, bd dep add CHILD BLOCKER and bd close ID. Never edit .beads database files directly. Leave blocked or deferred work alone unless explicitly requested.";
const PRIORITIES: [&str; 5] = ["critical", "high", "normal", "low", "deferred"];
const MARKERS: [&str; 3] = ["agentide-intake", "agentide-review", "agentide-scrapped"];
const COLUMNS: [&str; 5] = ["intake", "triage", "working", "review", "ready"];
static DATABASE: Mutex<()> = Mutex::new(());

pub fn check_id(id: &str) -> Result<()> {
    ensure!(
        id.len() <= 120
            && id.as_bytes().first().is_some_and(u8::is_ascii_alphanumeric)
            && id
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b"._-".contains(&b)),
        "Invalid Beads ID."
    );
    Ok(())
}
pub fn status(p: &str) -> Result<Value> {
    let root = Path::new(p).join(".beads");
    ensure!(
        !root.is_symlink() && (!root.try_exists()? || root.is_dir()),
        "Expected a local .beads directory."
    );
    let cli = chat::binary("bd").is_some();
    Ok(
        json!({"cli":cli,"initialized":cli&&root.join("metadata.json").exists(),"legacy":([".beans.yml",".beans"].iter().any(|s|Path::new(p).join(s).exists()))}),
    )
}
fn run(p: &str, args: &[&str], json: bool) -> Result<Value> {
    let state = status(p)?;
    ensure!(
        state["cli"] == true,
        "Install Beads (bd) first. On macOS run brew install beads."
    );
    ensure!(
        args[0] == "init" || state["initialized"] == true,
        "Enable Beads for this project first."
    );
    let mut cmd = args.to_vec();
    if json {
        cmd.push("--json");
    }
    let out = integrations::run(p, "bd", &cmd, 60)?;
    if json {
        Ok(serde_json::from_str(&out)?)
    } else {
        Ok(Value::Null)
    }
}
fn issue(row: &Value) -> Result<Value> {
    check_id(row["id"].as_str().unwrap_or_default())?;
    let tags = array(&row["labels"]);
    let has = |s: &str| tags.iter().any(|t| t == s);
    let (status, column) = match row["status"].as_str().unwrap_or("") {
        "open" if has(MARKERS[0]) => ("draft", Some("intake")),
        "open" => ("todo", Some("triage")),
        "in_progress" => (
            "in-progress",
            Some(if has(MARKERS[1]) { "review" } else { "working" }),
        ),
        "closed" if has(MARKERS[2]) => ("scrapped", None),
        "closed" => ("completed", Some("ready")),
        s => (s, None),
    };
    let body = ["description", "acceptance_criteria", "notes"]
        .into_iter()
        .filter_map(|k| row[k].as_str().filter(|s| !s.is_empty()))
        .collect::<Vec<_>>()
        .join("\n\n");
    let blocked = array(&row["dependencies"])
        .iter()
        .filter(|d| {
            d["type"].as_str().or(d["dependency_type"].as_str()) == Some("blocks")
                && d["status"] != "closed"
        })
        .filter_map(|d| d["depends_on_id"].as_str().or(d["id"].as_str()))
        .collect::<Vec<_>>();
    Ok(
        json!({"id":row["id"],"title":row["title"],"body":body,"type":row["issue_type"],"priority":row["priority"].as_u64().and_then(|i|PRIORITIES.get(i as usize)),
        "status":status,"tags":tags,"revision":row["revision"],"updatedAt":row["updated_at"],"closedAt":row["closed_at"],"blockedBy":blocked,"archived":has("agentide-archived"),"column":column}),
    )
}
fn show(p: &str, id: &str) -> Result<Value> {
    check_id(id)?;
    let rows = run(p, &["show", id], true)?;
    issue(
        array(&rows)
            .iter()
            .find(|r| r["id"] == id)
            .context("Task no longer exists.")?,
    )
}
pub fn find(p: &str, id: &str) -> Result<Value> {
    let _guard = DATABASE.lock();
    show(p, id)
}
fn rows(p: &str) -> Result<Vec<Value>> {
    let data = run(p, &["list", "--all", "--limit", "0"], true)?;
    let rows = data.as_array().context("Invalid task list.")?;
    let closed = rows
        .iter()
        .filter(|r| r["status"] == "closed")
        .filter_map(|r| r["id"].as_str())
        .collect::<HashSet<_>>();
    rows.iter()
        .map(|r| {
            let mut v = issue(r)?;
            v["blockedBy"]
                .as_array_mut()
                .context("Invalid blockers.")?
                .retain(|id| !closed.contains(id.as_str().unwrap_or("")));
            Ok(v)
        })
        .collect()
}
pub fn list(p: &str) -> Result<Vec<Value>> {
    let _guard = DATABASE.lock();
    rows(p)
}
fn fields(status: &str, review: bool) -> Result<(&'static str, Option<&'static str>)> {
    Ok(match status {
        "draft" => ("open", Some(MARKERS[0])),
        "todo" => ("open", None),
        "in-progress" => ("in_progress", review.then_some(MARKERS[1])),
        "completed" => ("closed", None),
        "scrapped" => ("closed", Some(MARKERS[2])),
        "blocked" => ("blocked", None),
        "deferred" => ("deferred", None),
        _ => bail!("Invalid status."),
    })
}
fn insert(p: &str, v: &Value, import: bool) -> Result<Value> {
    let title = v["title"]
        .as_str()
        .unwrap_or("")
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ");
    ensure!(
        !title.is_empty() && (import || title.chars().count() <= 200),
        "Enter a title of 1–200 characters."
    );
    let kind = v["type"].as_str().unwrap_or("task");
    ensure!(
        ["task", "bug", "feature", "epic", "chore", "milestone"].contains(&kind),
        "Invalid task fields."
    );
    let priority = PRIORITIES
        .iter()
        .position(|&s| s == v["priority"].as_str().unwrap_or("normal"))
        .context("Invalid task fields.")?
        .to_string();
    let tags = array(&v["tags"]);
    let (state, label) = fields(
        v["status"].as_str().unwrap_or("todo"),
        import && tags.iter().any(|s| s == MARKERS[1]),
    )?;
    let title = format!("--title={title}");
    let mut args = vec![
        "create",
        &title,
        "--type",
        if kind == "milestone" { "epic" } else { kind },
        "--priority",
        &priority,
        "--status",
        state,
    ];
    let mut labels = Vec::new();
    if import {
        let id = v["id"].as_str().context("Invalid Beads ID.")?;
        check_id(id)?;
        args.extend(["--id", id]);
        labels.extend(
            tags.iter()
                .filter_map(Value::as_str)
                .filter(|s| !MARKERS.contains(s)),
        );
        if v["archived"] == true {
            labels.push("agentide-archived");
        }
        if kind == "milestone" {
            labels.push("milestone");
        }
    }
    labels.extend(label);
    let csv = format!(
        "--labels={}",
        labels
            .iter()
            .map(|s| format!("\"{}\"", s.replace('"', "\"\"")))
            .collect::<Vec<_>>()
            .join(",")
    );
    if !labels.is_empty() {
        args.push(&csv);
    }
    let desc = format!("--description={}", v["body"].as_str().unwrap_or(""));
    if desc != "--description=" {
        args.push(&desc);
    }
    issue(&run(p, &args, true)?)
}
pub fn create(p: &str, v: &Value) -> Result<Value> {
    let _guard = DATABASE.lock();
    insert(p, v, false)
}
fn change(p: &str, id: &str, status: &str, from: Option<&str>, review: bool) -> Result<Value> {
    let _guard = DATABASE.lock();
    let (s, label) = fields(status, review)?;
    let task = show(p, id)?;
    if let Some(col) = from {
        ensure!(
            task["column"] == col && task["archived"] != true,
            "The task changed. Refresh the board."
        );
    }
    let mut args = vec!["update", id, "--status", s];
    let revision = task["revision"].to_string();
    if !task["revision"].is_null() {
        args.extend([
            "--if-revision",
            task["revision"].as_str().unwrap_or(&revision),
        ]);
    }
    for tag in MARKERS {
        let has = array(&task["tags"]).iter().any(|t| t == tag);
        if has != (Some(tag) == label) {
            args.extend([if has { "--remove-label" } else { "--add-label" }, tag]);
        }
    }
    issue(&run(p, &args, true)?[0])
}
pub fn update(p: &str, id: &str, status: &str) -> Result<Value> {
    change(p, id, status, None, false)
}
pub fn move_bead(p: &str, id: &str, from: &str, to: &str) -> Result<Value> {
    ensure!(COLUMNS.contains(&from), "Invalid column.");
    let i = COLUMNS
        .iter()
        .position(|&s| s == to)
        .context("Invalid column.")?;
    change(
        p,
        id,
        ["draft", "todo", "in-progress", "in-progress", "completed"][i],
        Some(from),
        to == "review",
    )
}
fn beans(dir: &Path, archived: bool, result: &mut Vec<Value>) -> Result<()> {
    for entry in fs::read_dir(dir)? {
        let entry = entry?;
        let path = entry.path();
        let kind = entry.file_type()?;
        let name = entry.file_name().to_string_lossy().to_string();
        if kind.is_dir() && !name.starts_with('.') {
            beans(&path, archived || name == "archive", result)?;
        }
        if !kind.is_file() || !name.ends_with(".md") {
            continue;
        }
        let text = fs::read_to_string(&path)?.replace("\r\n", "\n");
        let (header, body) = text
            .trim_start_matches('\u{feff}')
            .strip_prefix("---\n")
            .and_then(|s| s.split_once("\n---"))
            .context("Invalid Beans file.")?;
        let mut task: Value = serde_yaml_ng::from_str(header)?;
        ensure!(task.is_object(), "Invalid Beans file.");
        let stem = name.trim_end_matches(".md");
        let sep = if stem.contains("--") {
            "--"
        } else if stem.contains('.') {
            "."
        } else {
            "-"
        };
        let id = if header.lines().next() == Some(&format!("# {stem}")) {
            stem
        } else {
            stem.split(sep).next().unwrap_or_default()
        };
        task["id"] = json!(id);
        task["archived"] = json!(archived);
        task["body"] = json!(body.trim_start_matches('\n').trim_end_matches('\n'));
        for k in ["tags", "blocking", "blocked_by"] {
            if task[k].is_string() {
                task[k] = json!([task[k]]);
            }
        }
        result.push(task);
    }
    Ok(())
}
pub fn init(p: &str) -> Result<Value> {
    let _guard = DATABASE.lock();
    let state = status(p)?;
    let root = Path::new(p);
    let config = root.join(".beans.yml");
    ensure!(!config.is_symlink(), "Invalid Beans folder.");
    let cfg: Value = if config.is_file() {
        serde_yaml_ng::from_str(&fs::read_to_string(config)?)?
    } else {
        Value::Null
    };
    let mut tasks = Vec::new();
    let dir = root.join(
        cfg["beans"]["path"]
            .as_str()
            .filter(|s| !s.trim().is_empty())
            .unwrap_or(".beans"),
    );
    if state["legacy"] == true && dir.try_exists()? {
        let local = dir.canonicalize()?;
        let base = root.canonicalize()?;
        ensure!(
            local != base && local.starts_with(base),
            "Invalid Beans folder."
        );
        beans(&local, false, &mut tasks)?;
    }
    if state["initialized"] != true {
        let prefix = root
            .file_name()
            .unwrap_or_default()
            .to_string_lossy()
            .to_ascii_lowercase()
            .chars()
            .filter(char::is_ascii_alphanumeric)
            .take(30)
            .collect::<String>();
        let prefix = cfg["beans"]["prefix"]
            .as_str()
            .unwrap_or(&prefix)
            .trim_end_matches('-');
        run(
            p,
            &[
                "init",
                "--non-interactive",
                "--stealth",
                "--skip-hooks",
                "--skip-agents",
                "--prefix",
                if prefix.is_empty() { "task" } else { prefix },
            ],
            false,
        )?;
    }
    let mut created = HashSet::new();
    if !tasks.is_empty() {
        let mut known = rows(p)?
            .iter()
            .filter_map(|r| r["id"].as_str().map(String::from))
            .collect::<HashSet<_>>();
        for task in &tasks {
            let id = task["id"].as_str().context("Missing ID.")?;
            if known.insert(id.to_owned()) {
                insert(p, task, true)?;
                created.insert(id);
            }
        }
        let mut edges = HashSet::new();
        for task in &tasks {
            let id = task["id"].as_str().context("Missing ID.")?;
            if let Some(parent) = task["parent"].as_str() {
                edges.insert((id, parent, "parent-child"));
            }
            for blocker in array(&task["blocked_by"]).iter().filter_map(Value::as_str) {
                edges.insert((id, blocker, "blocks"));
            }
            for child in array(&task["blocking"]).iter().filter_map(Value::as_str) {
                edges.insert((child, id, "blocks"));
            }
        }
        for (from, to, kind) in edges {
            if created.contains(from) && known.contains(to) {
                check_id(from)?;
                check_id(to)?;
                run(p, &["dep", "add", from, to, "--type", kind], false)?;
            }
        }
    }
    for file in ["AGENTS.md", "CLAUDE.md", "GEMINI.md"] {
        skills::block(&root.join(file), "beads", &[NOTE.to_owned()])?;
        skills::block(&root.join(file), "beans", &[])?;
    }
    Ok(json!({"imported":created.len()}))
}
