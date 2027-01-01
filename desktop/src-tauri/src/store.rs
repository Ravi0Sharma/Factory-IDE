use crate::{agent, chat};
use anyhow::{Context, Result, bail, ensure};
use parking_lot::Mutex;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::{
    fs,
    io::{ErrorKind, Write},
    path::{Path, PathBuf},
};
use uuid::Uuid;

pub struct Store {
    pub dir: PathBuf,
    writes: Mutex<()>,
}
pub fn now() -> String {
    chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true)
}
pub fn digest(text: &str) -> String {
    format!("{:x}", Sha256::digest(text))
}
fn key(p: &str) -> String {
    format!("{:x}", sha1::Sha1::digest(p))
}
pub fn valid_id(s: &str) -> bool {
    (1..=64).contains(&s.len())
        && s.bytes()
            .all(|c| c.is_ascii_alphanumeric() || b"_-".contains(&c))
}
pub fn cut(s: &str, n: usize) -> String {
    s.chars().take(n).collect()
}
pub fn title_from(text: &str) -> String {
    let line = text.split_whitespace().collect::<Vec<_>>().join(" ");
    if line.is_empty() {
        "New chat".into()
    } else if line.chars().count() > 60 {
        format!("{}…", cut(&line, 60).trim_end())
    } else {
        line
    }
}
pub fn read_json(file: &Path) -> Result<Option<Value>> {
    match fs::read(file) {
        Ok(b) => {
            Ok(Some(serde_json::from_slice(&b).with_context(|| {
                format!("Invalid JSON in {}", file.display())
            })?))
        }
        Err(e) if e.kind() == ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e.into()),
    }
}
pub fn atomic_write(file: &Path, data: &[u8]) -> Result<()> {
    let dir = file.parent().context("Missing parent folder.")?;
    fs::create_dir_all(dir)?;
    let mut tmp = tempfile::NamedTempFile::new_in(dir)?;
    tmp.write_all(data)?;
    tmp.as_file().sync_all()?;
    tmp.persist(file)?;
    Ok(())
}
pub fn write_json(file: &Path, v: &Value) -> Result<()> {
    let mut data = serde_json::to_vec_pretty(v)?;
    data.push(b'\n');
    atomic_write(file, &data)
}
fn defaults() -> Result<Vec<Value>> {
    Ok(serde_json::from_str(include_str!("steps.json"))?)
}
fn normalize_step(mut step: Value) -> Value {
    let name = cut(step["name"].as_str().unwrap_or_default(), 80);
    step["name"] = json!(if name.trim().is_empty() {
        "Untitled step"
    } else {
        name.trim()
    });
    step["prompt"] = json!(cut(step["prompt"].as_str().unwrap_or_default(), 20000));
    if agent(&step["agent"]).is_err() {
        step["agent"] = Value::Null;
    }
    let mut ids = Vec::new();
    for id in crate::array(&step["skills"])
        .iter()
        .filter_map(Value::as_str)
    {
        if id.chars().count() <= 120 && !ids.contains(&id) {
            ids.push(id);
        }
    }
    step["skills"] = json!(ids);
    step
}
const MODES: [&str; 6] = [
    "acceptEdits",
    "auto",
    "bypassPermissions",
    "manual",
    "dontAsk",
    "plan",
];
fn settings(data: &Value) -> Value {
    let raw = &data["settings"];
    let mut out = json!({"lastProject":raw["lastProject"].as_str(),"defaultAgent":agent(&raw["defaultAgent"]).unwrap_or("claude"),
        "permissionMode":raw["permissionMode"].as_str().filter(|s|MODES.contains(s)).unwrap_or("acceptEdits"),"agentOptions":{}});
    for id in crate::AGENTS {
        let opt = &raw["agentOptions"][id];
        out["agentOptions"][id] = json!({"model":opt["model"].as_str().filter(|s|chat::valid_model(s)).unwrap_or(""),
            "effort":opt["effort"].as_str().filter(|s|chat::valid_effort(id,s)).unwrap_or("")});
    }
    out
}
impl Store {
    pub fn new(dir: PathBuf) -> Self {
        Self {
            dir,
            writes: Mutex::new(()),
        }
    }
    fn ide(&self) -> Result<Value> {
        let mut v = read_json(&self.dir.join("ide.json"))?.unwrap_or(json!({}));
        ensure!(v.is_object(), "Invalid profile.");
        if v.get("projects").is_none() {
            v["projects"] = json!([]);
        }
        if v.get("settings").is_none() {
            v["settings"] = json!({});
        }
        ensure!(
            v["projects"].is_array() && v["settings"].is_object(),
            "Invalid profile."
        );
        Ok(v)
    }
    fn edit<T>(&self, f: impl FnOnce(&mut Value) -> Result<T>) -> Result<T> {
        let _guard = self.writes.lock();
        let mut data = self.ide()?;
        let result = f(&mut data)?;
        write_json(&self.dir.join("ide.json"), &data)?;
        Ok(result)
    }
    pub fn list_projects(&self) -> Result<Vec<Value>> {
        let mut rows = self.ide()?["projects"]
            .take()
            .as_array()
            .cloned()
            .unwrap_or_default();
        rows.retain(|v| v["path"].is_string());
        rows.sort_by(|a, b| b["lastOpened"].as_str().cmp(&a["lastOpened"].as_str()));
        Ok(rows)
    }
    pub fn has_project(&self, p: &str) -> bool {
        self.list_projects()
            .is_ok_and(|rows| rows.iter().any(|r| r["path"] == p))
    }
    pub fn add_project(&self, p: &str) -> Result<Value> {
        ensure!(
            Path::new(p).is_absolute() && Path::new(p).is_dir(),
            "Project folder not found."
        );
        self.edit(|v| {
            let rows = v["projects"]
                .as_array_mut()
                .context("Invalid project list.")?;
            let mut item = rows
                .iter()
                .find(|r| r["path"] == p)
                .cloned()
                .unwrap_or(json!({}));
            rows.retain(|r| r["path"] != p);
            item["path"] = json!(p);
            item["name"] = json!(
                Path::new(p)
                    .file_name()
                    .and_then(|s| s.to_str())
                    .unwrap_or(p)
            );
            item["lastOpened"] = json!(now());
            rows.insert(0, item.clone());
            v["settings"]["lastProject"] = json!(p);
            Ok(item)
        })
    }
    pub fn update_project(&self, p: &str, patch: Value) -> Result<()> {
        self.edit(|v| {
            let row = v["projects"]
                .as_array_mut()
                .and_then(|r| r.iter_mut().find(|i| i["path"] == p))
                .context("Project is no longer open.")?;
            if patch.is_null() {
                row["lastOpened"] = json!(now());
                v["settings"]["lastProject"] = json!(p);
            } else {
                for k in ["vault", "autoMemory"] {
                    if let Some(val) = patch.get(k) {
                        row[k] = val.clone();
                    }
                }
            }
            Ok(())
        })
    }
    pub fn remove_project(&self, p: &str) -> Result<()> {
        self.edit(|v| {
            v["projects"]
                .as_array_mut()
                .context("Invalid project list.")?
                .retain(|r| r["path"] != p);
            if v["settings"]["lastProject"] == p {
                v["settings"]["lastProject"] = Value::Null;
            }
            Ok(())
        })
    }
    pub fn get_settings(&self) -> Result<Value> {
        Ok(settings(&self.ide()?))
    }
    pub fn save_settings(&self, patch: &Value) -> Result<Value> {
        self.edit(|v| {
            if let Some(last) = patch.get("lastProject") {
                ensure!(
                    last.is_null()
                        || crate::array(&v["projects"])
                            .iter()
                            .any(|r| &r["path"] == last),
                    "This project is not in the list."
                );
                v["settings"]["lastProject"] = last.clone();
            }
            let raw = &mut v["settings"];
            if let Some(a) = patch.get("defaultAgent") {
                raw["defaultAgent"] = json!(agent(a)?);
            }
            if let Some(m) = patch.get("permissionMode") {
                ensure!(
                    m.as_str().is_some_and(|s| MODES.contains(&s)),
                    "Unknown permission mode."
                );
                raw["permissionMode"] = m.clone();
            }
            if let Some(opts) = patch.get("agentOptions") {
                ensure!(
                    raw["agentOptions"].is_null() || raw["agentOptions"].is_object(),
                    "Invalid model settings."
                );
                for (id, change) in opts.as_object().context("Invalid model settings.")? {
                    ensure!(crate::AGENTS.contains(&id.as_str()), "Unknown agent.");
                    ensure!(change.is_object(), "Invalid model settings.");
                    let current = &mut raw["agentOptions"][id];
                    ensure!(
                        current.is_object() || current.is_null(),
                        "Invalid model settings."
                    );
                    if let Some(m) = change.get("model") {
                        let s = m.as_str().context("Invalid model name.")?.trim();
                        ensure!(s.is_empty() || chat::valid_model(s), "Invalid model name.");
                        current["model"] = json!(s);
                    }
                    if let Some(e) = change.get("effort") {
                        ensure!(
                            e == "" || e.as_str().is_some_and(|s| chat::valid_effort(id, s)),
                            "This agent does not support that effort level."
                        );
                        current["effort"] = e.clone();
                    }
                }
            }
            Ok(settings(v))
        })
    }
    fn steps_file(&self, p: &str) -> PathBuf {
        self.dir.join("steps").join(format!("{}.json", key(p)))
    }
    pub fn list_steps(&self, p: &str) -> Result<Vec<Value>> {
        let Some(mut rows) = read_json(&self.steps_file(p))? else {
            return defaults();
        };
        let mut result = Vec::new();
        let builtins = defaults()?;
        for entry in rows.as_array_mut().context("Invalid step list.")?.drain(..) {
            let Some(id) = entry["id"].as_str().filter(|id| valid_id(id)) else {
                continue;
            };
            let old = match id {
                "triage" => "d32ecf24f8396c860e50d3350544a141fe2aeaf81f530f862768479a309d7e16",
                "plan" => "8053f469b23ab3c43cf646eb6b79ea951b34b0c25a9154f0c30d8005a7cd8130",
                "build" => "109551102a84343b6906d97f2acaedd67873568a3b4755b93593069de8a8c783",
                "review" => "7989c15d7b90153da2d680d5917e561ee81c326dd6c6488b8b1ed69390530a78",
                _ => "",
            };
            let mut step = normalize_step(entry);
            if !old.is_empty()
                && digest(step["prompt"].as_str().unwrap_or("")) == old
                && let Some(s) = builtins.iter().find(|b| b["id"] == step["id"])
            {
                step["prompt"] = s["prompt"].clone();
            }
            result.push(step);
        }
        Ok(result)
    }
    pub fn save_step(&self, p: &str, step: &Value) -> Result<Value> {
        let _guard = self.writes.lock();
        ensure!(step.is_object(), "Invalid step.");
        ensure!(
            step["id"].is_null() || step["id"].as_str().is_some_and(valid_id),
            "Invalid step id."
        );
        ensure!(
            step["name"]
                .as_str()
                .is_some_and(|n| !cut(n, 80).trim().is_empty()),
            "The step needs a name."
        );
        let mut rows = self.list_steps(p)?;
        let mut next = normalize_step(step.clone());
        if next["id"].is_null() {
            next["id"] = json!(Uuid::new_v4().to_string());
        }
        if let Some(row) = rows.iter_mut().find(|r| r["id"] == next["id"]) {
            row.as_object_mut()
                .context("Invalid step.")?
                .extend(next.as_object().context("Invalid step.")?.clone());
        } else {
            rows.push(next.clone());
        }
        write_json(&self.steps_file(p), &json!(rows))?;
        Ok(next)
    }
    pub fn delete_step(&self, p: &str, id: &str) -> Result<()> {
        let _guard = self.writes.lock();
        let mut rows = self.list_steps(p)?;
        rows.retain(|r| r["id"] != id);
        write_json(&self.steps_file(p), &json!(rows))
    }
    fn chat_dir(&self, p: &str) -> PathBuf {
        self.dir.join("chats").join(key(p))
    }
    pub fn chat_file(&self, p: &str, id: &str) -> Result<PathBuf> {
        ensure!(valid_id(id), "Invalid chat id.");
        Ok(self.chat_dir(p).join(format!("{id}.json")))
    }
    pub fn chats(&self, p: &str) -> Result<Vec<Value>> {
        let mut result = Vec::new();
        let dir = self.chat_dir(p);
        if !dir.try_exists()? {
            return Ok(result);
        }
        for entry in fs::read_dir(dir)? {
            let path = entry?.path();
            if path.extension().is_none_or(|s| s != "json") {
                continue;
            }
            let Some(id) = path
                .file_stem()
                .and_then(|s| s.to_str())
                .filter(|s| valid_id(s))
            else {
                continue;
            };
            result.extend(self.get_chat(p, id)?);
        }
        result.sort_by(|a, b| b["updatedAt"].as_str().cmp(&a["updatedAt"].as_str()));
        Ok(result)
    }
    pub fn list_chats(&self, p: &str) -> Result<Vec<Value>> {
        let summarize = |chat: Value| {
            let mut summary = json!({});
            for k in [
                "id",
                "title",
                "agent",
                "stepId",
                "beadId",
                "createdAt",
                "updatedAt",
            ] {
                summary[k] = chat[k].clone();
            }
            if chat["buildRequested"] == true {
                summary["buildRequested"] = json!(true);
            }
            if chat["costUsd"].is_number() {
                summary["costUsd"] = chat["costUsd"].clone();
            }
            summary
        };
        Ok(self.chats(p)?.into_iter().map(summarize).collect())
    }
    fn seen_file(&self, p: &str) -> PathBuf {
        self.dir.join("seen").join(format!("{}.json", key(p)))
    }
    // The last message read in each chat. Kept apart from the chats, which a running agent rewrites.
    pub fn seen(&self, p: &str) -> Result<Value> {
        let _guard = self.writes.lock();
        self.seen_locked(p)
    }
    fn seen_locked(&self, p: &str) -> Result<Value> {
        if let Some(seen) = read_json(&self.seen_file(p))? {
            return Ok(seen);
        }
        // Everything said before the inbox existed counts as read.
        let seen = json!({"since":now(),"chats":{}});
        write_json(&self.seen_file(p), &seen)?;
        Ok(seen)
    }
    pub fn mark_seen(&self, p: &str, id: &str, message: &Value, closed: bool) -> Result<()> {
        let _guard = self.writes.lock();
        let mut seen = self.seen_locked(p)?;
        ensure!(seen["chats"].is_object(), "Invalid read state.");
        let old = &seen["chats"][id];
        let closed = closed || (old["message"] == *message && old["closed"] == true);
        seen["chats"][id] = json!({"message":message,"closed":closed});
        write_json(&self.seen_file(p), &seen)
    }
    pub fn get_chat(&self, p: &str, id: &str) -> Result<Option<Value>> {
        let Some(mut v) = read_json(&self.chat_file(p, id)?)? else {
            return Ok(None);
        };
        ensure!(v["id"] == id, "Invalid chat file.");
        if v["beadId"].as_str().unwrap_or("").is_empty() && v["beanId"].is_string() {
            v["beadId"] = v["beanId"].clone();
        }
        if !v["messages"].is_array() {
            v["messages"] = json!([]);
        }
        Ok(Some(v))
    }
    pub fn create_chat(&self, p: &str, opts: &Value) -> Result<Value> {
        let mut step = Value::Null;
        if !opts["stepId"].is_null() && opts["stepId"] != "" {
            step = self
                .list_steps(p)?
                .into_iter()
                .find(|s| s["id"] == opts["stepId"])
                .context("Step not found.")?;
        }
        let settings = self.get_settings()?;
        let a = [&opts["agent"], &step["agent"], &settings["defaultAgent"]]
            .into_iter()
            .find(|v| !v.is_null() && *v != "")
            .context("Unknown agent.")?;
        let title = cut(opts["title"].as_str().unwrap_or(""), 200);
        let explicit = title.trim();
        let id = Uuid::new_v4().to_string();
        let date = now();
        let chat = json!({"id":id,"title":if explicit.is_empty(){step["name"].as_str().unwrap_or("New chat")}else{explicit},
            "autoTitle":explicit.is_empty(),"agent":agent(a)?,"stepId":step["id"],
            "beadId":opts["beadId"].as_str().filter(|s|!s.is_empty()).map(|s|cut(s,120)),
            "sessionId":null,"messages":[],"createdAt":date,"updatedAt":date});
        write_json(&self.chat_file(p, &id)?, &chat)?;
        Ok(chat)
    }
    fn persist_chat(&self, p: &str, chat: &mut Value) -> Result<()> {
        let id = chat["id"].as_str().context("Invalid chat id.")?;
        let file = self.chat_file(p, id)?;
        let Some(old) = read_json(&file)? else {
            bail!("Chat not found.")
        };
        ensure!(old["id"] == id, "Invalid chat file.");
        chat["updatedAt"] = json!(now());
        write_json(&file, chat)
    }
    pub fn save_chat(&self, p: &str, chat: &mut Value) -> Result<()> {
        let _guard = self.writes.lock();
        self.persist_chat(p, chat)
    }
    pub fn rename_chat(&self, p: &str, id: &str, title: &str) -> Result<()> {
        let _guard = self.writes.lock();
        let mut chat = self.get_chat(p, id)?.context("Chat not found.")?;
        let title = cut(title, 200);
        ensure!(!title.trim().is_empty(), "The title cannot be empty.");
        chat["title"] = json!(title.trim());
        chat["autoTitle"] = json!(false);
        self.persist_chat(p, &mut chat)
    }
    pub fn delete_chat(&self, p: &str, id: &str) -> Result<()> {
        let _guard = self.writes.lock();
        match fs::remove_file(self.chat_file(p, id)?) {
            Err(e) if e.kind() != ErrorKind::NotFound => Err(e.into()),
            _ => Ok(()),
        }
    }
}
impl Store {
    pub fn save_running_chat(&self, p: &str, chat: &mut Value) -> Result<()> {
        let _guard = self.writes.lock();
        let latest = self
            .get_chat(p, chat["id"].as_str().context("Invalid chat id.")?)?
            .context("Chat not found.")?;
        if latest["autoTitle"] != true {
            chat["title"] = latest["title"].clone();
            chat["autoTitle"] = json!(false);
        }
        self.persist_chat(p, chat)
    }
}
