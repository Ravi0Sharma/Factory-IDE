use super::{string, values};
use anyhow::Result;
use regex::Regex;
use serde_json::{Map, Value, json};
use sha2::{Digest, Sha256};
use std::{path::Path, sync::LazyLock};

static KEY: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?is)-----BEGIN [^-]+PRIVATE KEY-----.*?-----END [^-]+PRIVATE KEY-----").unwrap()
});
static SECRET: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?i)((?:password|secret|token|api[_-]?key)\s*[=:]\s*|bearer\s+)\S+").unwrap()
});
static TOKEN: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"\b(?:sk-|ghp_|github_pat_)[a-zA-Z0-9_-]{12,}").unwrap());
static FILE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"[\w.-]+(?:/[\w.-]+)+").unwrap());
static SKILL: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"\.agents/skills/[\w.-]+\.md").unwrap());
static FIELD: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^([\p{L}_-]{2,30})\s*[:=]\s*[^\r\n]+$").unwrap());

fn clean(text: &str) -> String {
    let text = KEY.replace_all(text, "[private key]");
    let text = SECRET.replace_all(&text, "${1}[redacted]");
    TOKEN.replace_all(&text, "[redacted]").into_owned()
}

fn sanitize(v: &mut Value) {
    match v {
        Value::String(s) => *s = clean(s),
        Value::Array(a) => a.iter_mut().for_each(sanitize),
        Value::Object(o) => o.values_mut().for_each(sanitize),
        _ => {}
    }
}

fn role(chat: &Value) -> &str {
    chat["stepId"]
        .as_str()
        .filter(|s| !s.is_empty())
        .unwrap_or("chat")
}

pub fn tokens(text: &str) -> u64 {
    text.len().div_ceil(3) as u64
}

fn count(value: &Value) -> Option<u64> {
    value.as_u64().filter(|n| *n <= 9_007_199_254_740_991)
}

#[derive(Default)]
pub struct Stats {
    capacity: Option<u64>,
    used: Option<u64>,
    cost: Option<u64>,
    pub version: Option<String>,
}

pub fn observe(event: &Value, stats: &mut Stats) {
    let info = event.get("info").unwrap_or(&event["msg"]["info"]);
    let window = &event["context_window"];
    let model_capacity = event["modelUsage"]
        .as_object()
        .filter(|m| m.len() == 1)
        .and_then(|m| m.values().next())
        .map_or(&Value::Null, |v| &v["contextWindow"]);
    let number = |choices: &[&Value]| {
        choices
            .iter()
            .copied()
            .find(|v| !v.is_null())
            .and_then(count)
    };
    if let Some(cap) = number(&[
        &window["context_window_size"],
        &event["model_context_window"],
        &info["model_context_window"],
        model_capacity,
    ])
    .filter(|n| *n > 0)
    {
        stats.capacity = Some(cap);
    }
    if let Some(used) = number(&[
        &window["used_tokens"],
        &event["context_used_tokens"],
        &info["last_token_usage"]["total_tokens"],
    ]) {
        stats.used = Some(used);
    }
    if let Some(version) = event["claude_code_version"].as_str() {
        stats.version = Some(version.into());
    }
    if matches!(string(&event["type"]), "turn.completed" | "result") {
        let usage = event.get("usage").unwrap_or(&event["stats"]);
        // What is read again from the cache costs a fraction, and an agent reads all of it at every step. Codex and Gemini count it as input.
        let cached = count(&usage["cached_input_tokens"])
            .or_else(|| count(&usage["cached"]))
            .unwrap_or_default();
        if let Some(cost) = count(&usage["total_tokens"]).or_else(|| {
            Some(
                count(&usage["input_tokens"])?
                    + count(&usage["output_tokens"])?
                    + count(&usage["cache_creation_input_tokens"]).unwrap_or_default(),
            )
        }) {
            stats.cost = Some(cost.saturating_sub(cached));
        }
    }
}

fn policy(context: &Value, expected: u64, changed: bool, large: bool) -> Value {
    let used = count(&context["used"]);
    let known = count(&context["capacity"])
        .filter(|n| *n > 0)
        .zip(used.or_else(|| count(&context["estimate"])))
        .filter(|(cap, used)| used <= cap);
    let kind = if known.is_none() {
        "unknown"
    } else if used.is_some() {
        "measured"
    } else {
        "estimated"
    };
    let percent = known.map(|(cap, used)| used as f64 * 100.0 / cap as f64);
    let reason = if context["manual"] == true {
        "Manual handoff"
    } else if changed {
        "New role or agent"
    } else if known.is_some_and(|(cap, used)| (used + expected) * 2 >= cap) {
        "50% window threshold"
    } else if known.is_none() && context["milestone"] == true {
        "Completed milestone"
    } else if known.is_none() && large {
        "Large step"
    } else {
        ""
    };
    json!({"kind":kind, "percent":percent,"prepare":!reason.is_empty() || percent.is_some_and(|n| n >= 40.0), "reason":reason})
}

// Leaves skills and notes out only while a filling session goes on. A new session has to be told everything again.
pub fn lean(chat: &Value) -> bool {
    let c = &chat["context"];
    c["prepare"] == true
        && string(&c["reason"]).is_empty()
        && c["manual"] != true
        && c["inProgress"] != true
        && c["agent"] == chat["agent"]
        && string(&c["role"]) == role(chat)
        && !string(&chat["sessionId"]).is_empty()
}

fn add_source(root: &Path, sources: &mut Vec<Value>, name: &str, why: &str) -> bool {
    if sources.iter().any(|s| s["name"] == name) {
        return true;
    }
    if sources.len() >= 5
        || name
            .split('/')
            .any(|p| matches!(p, "" | "." | "..") || p.contains(['\0', '\\', ':']))
    {
        return false;
    }
    let file = root.join(name);
    if file.canonicalize().is_ok_and(|p| p == file) && file.is_file() {
        sources.push(json!({"name":name,"why":why}));
        return true;
    }
    false
}

fn context_map(project: &str, chat: &Value, body: &str) -> Result<Vec<Value>> {
    let root = Path::new(project).canonicalize()?;
    let mut sources = Vec::new();
    let mut add = |name, why| add_source(&root, &mut sources, name, why);
    let station = role(chat);
    if station == "plan" {
        for name in ["ARCHITECTURE.md", "docs/architecture.md"] {
            add(name, "Architecture for planning");
        }
    }
    if station == "review" {
        add(
            ".agentide/graph.json",
            "Check affected callers and graph freshness",
        );
    }
    if matches!(station, "verify" | "review") {
        add("TESTING.md", "Verification guide");
    }
    if matches!(station, "build" | "plan") {
        let files = values(&chat["factory"]["changes"])
            .iter()
            .chain(values(&chat["factory"]["scope"]))
            .map(string)
            .chain(FILE.find_iter(body).map(|m| m.as_str()));
        for file in files.take(20) {
            let Some((parent, _)) = file.rsplit_once('/') else {
                continue;
            };
            let mut parts: Vec<_> = parent.split('/').collect();
            if parts.len() > 12 {
                continue;
            }
            while !parts.is_empty() {
                if add_source(
                    &root,
                    &mut sources,
                    &format!("{}/RULES.md", parts.join("/")),
                    &format!("Local rules for {file}"),
                ) {
                    break;
                }
                parts.pop();
            }
        }
        add_source(&root, &mut sources, "RULES.md", "Project rules");
    }
    Ok(sources)
}

fn requirements(chat: &Value) -> Vec<Value> {
    let compact = &chat["context"]["compact"];
    let mut entries = Map::new();
    if !compact.is_null() {
        entries.insert("summary".into(), json!(["user summary", compact["text"]]));
    }
    for msg in values(&chat["messages"])
        .iter()
        .skip(compact["offset"].as_u64().unwrap_or_default() as usize)
    {
        if msg["role"] != "user" || msg["station"] == true {
            continue;
        }
        let text = clean(string(&msg["text"]));
        let text = text.trim();
        let field = FIELD.captures(text).map(|m| m[1].to_lowercase());
        let id = string(&msg["id"]);
        let key = field
            .as_deref()
            .filter(|s| {
                matches!(
                    *s,
                    "priority"
                        | "prioritet"
                        | "language"
                        | "språk"
                        | "theme"
                        | "tema"
                        | "deadline"
                        | "model"
                        | "modell"
                )
            })
            .unwrap_or(id);
        entries.shift_remove(key);
        entries.insert(
            key.into(),
            json!([id.chars().take(8).collect::<String>(), text]),
        );
    }
    entries.into_values().collect()
}

pub fn handoff(chat: &Value, sources: &Value, permission: &str, status: Option<&Value>) -> Value {
    let mut snapshot = json!({
        "task": chat["beadId"].as_str().filter(|s| !s.is_empty()).unwrap_or_else(|| string(&chat["id"])),
        "role": role(chat), "agent":chat["agent"], "permission":permission, "requirements":requirements(chat)
    });
    for (out, input) in [
        ("goal", "goal"),
        ("scope", "scope"),
        ("protected", "protected"),
        ("criteria", "done_when"),
        ("attempts", "attempts"),
        ("tokens", "tokens"),
        ("limits", "limits"),
        ("risk", "risk"),
        ("baseline", "baseline"),
        ("changes", "changes"),
        ("results", "results"),
        ("next", "next"),
    ] {
        if let Some(v) = chat["factory"].get(input) {
            snapshot[out] = v.clone();
        }
    }
    if let Some(status) = status {
        snapshot["status"] = status.clone();
    }
    snapshot["sources"] = sources.clone();
    sanitize(&mut snapshot);
    fit(&mut snapshot);
    snapshot
}

pub const HANDOFF_BUDGET: u64 = 800;

fn fits(snapshot: &Value) -> bool {
    tokens(&snapshot.to_string()) <= HANDOFF_BUDGET
}

fn shorten(text: &str, limit: usize) -> String {
    if text.chars().count() <= limit {
        return text.into();
    }
    let mut short: String = text.chars().take(limit.saturating_sub(1)).collect();
    short.push('…');
    short
}

/// Shrinks a handoff until it fits the budget instead of failing the turn.
/// Optional context goes first, then older requirements are shortened and
/// finally dropped. The newest requirement always survives, possibly shortened.
fn fit(snapshot: &mut Value) {
    for key in ["status", "sources", "changes"] {
        if fits(snapshot) {
            return;
        }
        snapshot.as_object_mut().unwrap().shift_remove(key);
    }
    for limit in [600, 300, 160, 80] {
        if fits(snapshot) {
            return;
        }
        if let Some(list) = snapshot["requirements"].as_array_mut() {
            let newest = list.len().saturating_sub(1);
            for (index, entry) in list.iter_mut().enumerate() {
                let limit = if index == newest { limit * 2 } else { limit };
                if let Some(text) = entry.get(1).and_then(Value::as_str) {
                    entry[1] = json!(shorten(text, limit));
                }
            }
        }
    }
    while !fits(snapshot) {
        let Some(list) = snapshot["requirements"].as_array_mut() else {
            break;
        };
        if list.len() <= 1 {
            break;
        }
        list.remove(0);
    }
    for key in [
        "results",
        "next",
        "baseline",
        "limits",
        "protected",
        "scope",
        "criteria",
        "goal",
    ] {
        if fits(snapshot) {
            return;
        }
        snapshot.as_object_mut().unwrap().shift_remove(key);
    }
    let mut limit = 400;
    while !fits(snapshot) && limit > 20 {
        if let Some(entry) = snapshot["requirements"].get_mut(0)
            && let Some(text) = entry.get(1).and_then(Value::as_str)
        {
            entry[1] = json!(shorten(text, limit));
        }
        limit /= 2;
    }
}

pub struct Turn {
    pub instructions: String,
    pub text: String,
    pub hash: String,
    pub setup: bool,
    pub fresh: bool,
    pub snapshot: Value,
    pub previous: Value,
    pub context: Value,
}

pub fn prepare(
    chat: &Value,
    body: &str,
    project: &str,
    permission: &str,
    mut instructions: String,
    memory: &str,
    model: &Value,
) -> Result<Turn> {
    let previous = chat["context"].clone();
    let station = role(chat);
    let changed = !string(&previous["agent"]).is_empty()
        && (chat["agent"] != previous["agent"]
            || station != previous["role"]
            || (permission == "plan") != (previous["permission"] == "plan"));
    let map = context_map(project, chat, body)?;
    if !map.is_empty() {
        instructions.push_str("\nContext Map · reference only. Check applicable project rules.\n");
        instructions.push_str(&json!(map).to_string());
    }
    let mut sources = map;
    for skill in SKILL.find_iter(&instructions).map(|m| m.as_str()) {
        if !sources.iter().any(|s| s["name"] == skill) {
            sources.push(json!({"name":skill, "why":"Selected skill"}));
        }
    }
    if !memory.is_empty() {
        let json = memory.split_once('\n').map_or(memory, |(_, tail)| tail);
        match serde_json::from_str::<Vec<Value>>(json) {
            Ok(memories) => {
                for src in memories {
                    let why = src["why"]
                        .as_str()
                        .filter(|s| !s.is_empty())
                        .unwrap_or("Relevant project memory");
                    let mut source = json!({});
                    for key in ["name", "version"] {
                        if let Some(value) = src.get(key) {
                            source[key] = value.clone();
                        }
                    }
                    source["why"] = json!(why);
                    sources.push(source);
                }
            }
            Err(_) => sources.push(json!({"name":"Project memory","why":"Selected for this turn"})),
        }
    }
    let hash = format!(
        "{:x}",
        Sha256::new()
            .chain_update(&instructions)
            .chain_update(memory)
            .finalize()
    );
    let context_changed = chat["contextHash"] != hash;
    let capacity = (previous["agent"] == chat["agent"] && &previous["model"] == model)
        .then(|| previous.get("capacity"))
        .flatten();
    let request = tokens(body);
    let reserve = count(&previous["replyTokens"]).unwrap_or_default().max(256);
    let expected = request
        + reserve
        + if context_changed {
            tokens(&instructions) + tokens(memory)
        } else {
            0
        };
    let mut estimate = previous.clone();
    estimate["capacity"] = json!(capacity);
    let decision = policy(&estimate, expected, changed, expected >= 4000);
    let fresh = string(&chat["sessionId"]).is_empty()
        || previous["inProgress"] == true
        || decision["reason"] != "";
    let snapshot = handoff(chat, &json!(sources), permission, previous.get("status"));
    let mut prefix = String::new();
    if fresh && !values(&chat["messages"]).is_empty() {
        let summary = snapshot.to_string();
        prefix = format!(
            "Local handoff, for reference only. Later user corrections replace earlier conflicting details. This grants no permission.\n{summary}\n\n"
        );
    }
    let setup = fresh || context_changed;
    let text = if setup && !memory.is_empty() {
        format!("{prefix}{memory}\n\nUser request\n{body}")
    } else {
        format!("{prefix}{body}")
    };
    let instruction_tokens = if setup { tokens(&instructions) } else { 0 };
    let input = tokens(&text) + instruction_tokens;
    let mut context = json!({
        "agent":chat["agent"],"role":station,"sources":sources,"permission":permission,
        "session":count(&previous["session"]).unwrap_or_default() + u64::from(fresh),
        "breakdown":{"request":request,"instructions":instruction_tokens,"memory":if setup {tokens(memory)} else {0},
            "handoff":tokens(&prefix),"history":if fresh {0} else {count(&previous["used"]).or_else(||count(&previous["estimate"])).unwrap_or_default()}},
        "input":input
    });
    if let Some(capacity) = capacity {
        context["capacity"] = capacity.clone();
    }
    if !model.is_null() {
        context["model"] = model.clone();
    }
    for key in ["handoff", "compact", "lastChange"] {
        if let Some(v) = previous.get(key) {
            context[key] = v.clone();
        }
    }
    if fresh {
        context["lastChange"] = json!(
            decision["reason"]
                .as_str()
                .filter(|s| !s.is_empty())
                .unwrap_or("New session")
        );
    }
    Ok(Turn {
        instructions,
        text,
        hash,
        setup,
        fresh,
        snapshot,
        previous,
        context,
    })
}

pub fn complete(chat: &mut Value, turn: Turn, stats: Stats, offset: usize, ok: bool) {
    let mut c = turn.context;
    let messages = &values(&chat["messages"])[offset..];
    let reply = tokens(
        &messages
            .iter()
            .map(|m| string(&m["text"]))
            .collect::<Vec<_>>()
            .join("\n"),
    );
    let input = count(&c["input"]).unwrap_or_default();
    c["replyTokens"] = json!(reply);
    c["measuredCost"] = json!(stats.cost.is_some());
    c["turnTokens"] = json!(stats.cost.unwrap_or(input + reply));
    if let Some(capacity) = stats.capacity {
        c["capacity"] = json!(capacity);
    }
    if let Some(used) = stats.used {
        c["used"] = json!(used);
    }
    c["estimate"] = json!(count(&c["breakdown"]["history"]).unwrap_or_default() + input + reply);
    c["milestone"] = json!(
        ok && (matches!(role(chat), "plan" | "build" | "triage" | "review")
            || messages
                .iter()
                .any(|m| m["role"] == "assistant" && string(&m["text"]).contains("[[milestone]]")))
    );
    if ok {
        let status = clean(
            messages
                .iter()
                .rev()
                .find(|m| m["role"] == "assistant")
                .map_or("", |m| string(&m["text"])),
        );
        let status = json!(
            status
                .split("```")
                .next()
                .unwrap_or_default()
                .trim()
                .chars()
                .take(480)
                .collect::<String>()
        );
        c["handoff"] = handoff(chat, &c["sources"], string(&c["permission"]), Some(&status));
        c["status"] = status;
    } else {
        for key in ["status", "handoff"] {
            if let Some(v) = turn.previous.get(key) {
                c[key] = v.clone();
            } else {
                c.as_object_mut().unwrap().shift_remove(key);
            }
        }
    }
    let decision = policy(&c, 0, false, false);
    c.as_object_mut()
        .unwrap()
        .extend(decision.as_object().unwrap().clone());
    if !ok {
        c["manual"] = json!(true);
    }
    chat["context"] = c;
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_a_filling_session_that_goes_on_is_lean() {
        let chat = json!({"agent":"codex","stepId":"build","sessionId":"s",
            "context":{"prepare":true,"reason":"","agent":"codex","role":"build"}});
        assert!(lean(&chat));
        for (path, value) in [
            ("/context/prepare", json!(false)),
            ("/context/reason", json!("Completed milestone")),
            ("/context/role", json!("plan")),
            ("/agent", json!("claude")),
            ("/sessionId", Value::Null),
        ] {
            let mut other = chat.clone();
            *other.pointer_mut(path).unwrap() = value;
            assert!(!lean(&other), "{path}");
        }
    }

    #[test]
    fn matches_recorded_javascript_context_preparation() {
        let project = tempfile::tempdir().unwrap();
        let cases = include_str!("context-parity.jsonl");
        assert_eq!(cases.lines().count(), 16);
        for case in cases.lines() {
            let case: Value = serde_json::from_str(case).unwrap();
            let input = &case["input"];
            let actual = prepare(
                &input["chat"],
                string(&input["body"]),
                project.path().to_str().unwrap(),
                string(&input["permission"]),
                string(&input["instructions"]).to_owned(),
                string(&input["memory"]),
                &input["model"],
            );
            let actual = match actual {
                Ok(turn) => json!({
                    "instructions":turn.instructions,"text":turn.text,"hash":turn.hash,
                    "sendSetup":turn.setup,"fresh":turn.fresh,"snapshot":turn.snapshot,"context":turn.context
                }),
                Err(error) => json!({"error":error.to_string()}),
            };
            assert_eq!(
                actual, case["expected"],
                "variant: {}",
                input["chat"]["context"]
            );
        }
    }

    #[test]
    fn forecast_separates_occupancy_from_turn_cost() {
        let mut stats = Stats::default();
        observe(
            &json!({"type":"turn.completed","usage":{"total_tokens":30000}}),
            &mut stats,
        );
        assert_eq!(stats.cost, Some(30000));
        assert_eq!(stats.used, None);
        assert_eq!(policy(&json!({}), 0, false, false)["kind"], "unknown");
        assert_eq!(
            policy(&json!({"milestone":true}), 0, false, false)["reason"],
            "Completed milestone"
        );
        observe(
            &json!({"context_window":{"context_window_size":10000,"used_tokens":4000}}),
            &mut stats,
        );
        let c = json!({"capacity":stats.capacity,"used":stats.used});
        assert_eq!(policy(&c, 0, false, false)["prepare"], true);
        assert_eq!(policy(&c, 999, false, false)["reason"], "");
        assert_eq!(
            policy(&c, 1000, false, false)["reason"],
            "50% window threshold"
        );
        assert_eq!(
            policy(
                &json!({"capacity":10000,"estimate":3600}),
                1800,
                false,
                false
            )["kind"],
            "estimated"
        );
    }

    #[test]
    fn context_map_and_handoff_preserve_latest_requirements() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        std::fs::create_dir(root.join("src")).unwrap();
        std::fs::write(root.join("src/RULES.md"), "Local rules").unwrap();
        let chat = json!({"id":"c","agent":"codex","stepId":"build","factory":{"scope":["src/**"],"attempts":2,"risk":"high","goal":"Use theme","done_when":["Verify theme"]},"messages":[
            {"id":"m1","role":"user","text":"Do not log token=12345678"},
            {"role":"tool","text":"irrelevant"},
            {"id":"m2","role":"user","text":"Priority: low"},
            {"id":"m3","role":"user","text":"Priority: high"}
        ]});
        let map = context_map(root.to_str().unwrap(), &chat, "").unwrap();
        assert_eq!(
            map,
            vec![json!({"name":"src/RULES.md","why":"Local rules for src/**"})]
        );
        let result = handoff(&chat, &json!([]), "plan", Some(&json!("Done")));
        assert_eq!(result["attempts"], 2);
        assert_eq!(result["criteria"], json!(["Verify theme"]));
        assert_eq!(
            result["requirements"],
            json!([
                ["m1", "Do not log token=[redacted]"],
                ["m3", "Priority: high"]
            ])
        );
    }

    #[test]
    fn resume_manual_handoff_and_failed_turn_keep_last_good_snapshot() {
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().to_str().unwrap();
        let mut chat = json!({"id":"c","agent":"codex","messages":[]});
        for (index, user) in [
            "Keep theme",
            "Priority: low",
            "Priority: high",
            "Continue",
            "Review",
        ]
        .into_iter()
        .enumerate()
        {
            if index == 2 || index == 3 {
                chat["context"]["manual"] = json!(true);
            }
            if index == 4 {
                chat["stepId"] = json!("review");
            }
            let turn =
                prepare(&chat, user, p, "plan", "Read only".into(), "", &Value::Null).unwrap();
            assert_eq!(turn.fresh, index != 1);
            if index >= 3 {
                assert!(turn.text.contains("Keep theme"));
                assert!(turn.text.contains("Priority: high"));
                assert!(!turn.text.contains("Priority: low"));
            }
            chat["messages"]
                .as_array_mut()
                .unwrap()
                .push(json!({"id":index.to_string(),"role":"user","text":user}));
            let offset = values(&chat["messages"]).len();
            chat["messages"]
                .as_array_mut()
                .unwrap()
                .push(json!({"role":"assistant","text":"Done."}));
            chat["sessionId"] = json!("thread");
            chat["contextHash"] = json!(turn.hash);
            complete(
                &mut chat,
                turn,
                Stats {
                    capacity: Some(20000),
                    used: Some(1000),
                    ..Default::default()
                },
                offset,
                true,
            );
        }
        let prior = chat["context"]["handoff"].clone();
        assert_eq!(chat["context"]["session"], 4);
        let turn = prepare(
            &chat,
            "New request",
            p,
            "plan",
            "Read only".into(),
            "",
            &Value::Null,
        )
        .unwrap();
        let offset = values(&chat["messages"]).len();
        complete(&mut chat, turn, Stats::default(), offset, false);
        assert_eq!(chat["context"]["handoff"], prior);
    }
}
