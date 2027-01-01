use crate::{
    AGENTS, arg, array,
    memory::{local_file, read_local},
    ok,
    store::{Store, atomic_write, cut, digest, read_json, valid_id, write_json},
    string,
};
use anyhow::{Context, Result, bail, ensure};
use regex::Regex;
use serde_json::{Value, json};
use std::{
    fs,
    path::{Path, PathBuf},
};
use unicode_normalization::UnicodeNormalization;

const LIMIT: u64 = 256 * 1024;
// Ways of working only. What a program can decide belongs in the factory's checks, not in a prompt.
const STARTERS: [(&str, &str, &str); 10] = [
    (
        "grill-me",
        "triage",
        include_str!("../starters/grill-me.md"),
    ),
    ("ponytail", "build", include_str!("../starters/ponytail.md")),
    (
        "root-cause",
        "build",
        include_str!("../starters/root-cause.md"),
    ),
    ("tdd", "build", include_str!("../starters/tdd.md")),
    (
        "frontend-design",
        "build",
        include_str!("../starters/frontend-design.md"),
    ),
    (
        "blast-radius",
        "review",
        include_str!("../starters/blast-radius.md"),
    ),
    ("caveman", "chat", include_str!("../starters/caveman.md")),
    (
        "verification-guide",
        "chat",
        include_str!("../starters/verification-guide.md"),
    ),
    (
        "eval-interview",
        "chat",
        include_str!("../starters/eval-interview.md"),
    ),
    ("unslop", "chat", include_str!("../starters/unslop.md")),
];
fn instructions(agent: &str) -> &'static str {
    match agent {
        "claude" => "CLAUDE.md",
        "gemini" => "GEMINI.md",
        _ => "AGENTS.md",
    }
}
fn slug(name: &str) -> String {
    let s = name
        .nfkd()
        .filter(|c| !('\u{0300}'..='\u{036f}').contains(c))
        .collect::<String>()
        .to_lowercase();
    let s = s
        .split(|c: char| !c.is_ascii_alphanumeric())
        .filter(|s| !s.is_empty())
        .collect::<Vec<_>>()
        .join("-");
    let s = cut(&s, 64);
    if s.is_empty() {
        "skill".into()
    } else {
        s.trim_end_matches('-').into()
    }
}
fn valid_slug(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 64
        && id.split('-').all(|s| {
            !s.is_empty()
                && s.bytes()
                    .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit())
        })
}
fn read(path: &Path) -> Result<String> {
    ensure!(
        !path.is_symlink(),
        "Cannot update a linked instruction file: {}",
        path.display()
    );
    if !path.try_exists()? {
        return Ok(String::new());
    }
    Ok(fs::read_to_string(path)?)
}
fn bounds(text: &str, tag: &str) -> Option<(usize, usize, usize, usize)> {
    let start = format!("<!-- agentide:{tag} -->");
    let end = format!("<!-- /agentide:{tag} -->");
    let a = text.find(&start)?;
    let b = a + start.len();
    let c = b + text[b..].find(&end)?;
    Some((a, b, c, c + end.len()))
}
pub fn block(path: &Path, tag: &str, lines: &[String]) -> Result<()> {
    let text = read(path)?;
    let area = bounds(&text, tag);
    let next = if lines.is_empty() {
        let Some((a, _, _, d)) = area else {
            return Ok(());
        };
        let before = &text[..a];
        let before = if before.ends_with("\n\n") {
            &before[..a - 1]
        } else {
            before
        };
        let after = &text[d..];
        format!(
            "{before}{}",
            after
                .strip_prefix("\r\n")
                .or_else(|| after.strip_prefix('\n'))
                .unwrap_or(after)
        )
    } else {
        let body = format!(
            "<!-- agentide:{tag} -->\n{}\n<!-- /agentide:{tag} -->",
            lines.join("\n")
        );
        if let Some((a, _, _, d)) = area {
            format!("{}{}{}", &text[..a], body, &text[d..])
        } else {
            let gap = if text.is_empty() {
                ""
            } else if text.ends_with('\n') {
                "\n"
            } else {
                "\n\n"
            };
            format!("{text}{gap}{body}\n")
        }
    };
    if next != text {
        if next.trim().is_empty() {
            fs::remove_file(path)?;
        } else {
            atomic_write(path, next.as_bytes())?;
        }
    }
    Ok(())
}
fn lines(p: &Path, a: &str) -> Result<Vec<String>> {
    let text = read(&p.join(instructions(a)))?;
    Ok(if let Some((_, b, c, _)) = bounds(&text, "skills") {
        text[b..c]
            .lines()
            .filter(|l| !l.trim().is_empty())
            .map(String::from)
            .collect()
    } else {
        vec![]
    })
}
fn enabled(p: &Path, a: &str) -> Result<Vec<String>> {
    let pattern = Regex::new(r"\x60\.agents/skills/([a-z0-9-]+)\.md\x60")?;
    Ok(lines(p, a)?
        .iter()
        .filter_map(|s| pattern.captures(s).map(|c| c[1].to_owned()))
        .collect())
}
fn target(p: &Path, id: &str) -> Result<PathBuf> {
    ensure!(valid_slug(id), "Invalid skill id: {id}");
    let folder = p.join(".agents");
    let dir = folder.join("skills");
    let file = dir.join(format!("{id}.md"));
    for part in [&folder, &dir, &file] {
        ensure!(
            !part.is_symlink(),
            "Cannot copy a skill through a symbolic link: {}",
            part.display()
        );
        if part.try_exists()? {
            let meta = fs::symlink_metadata(part)?;
            ensure!(
                if part == &file {
                    local_file(&meta, LIMIT)
                } else {
                    meta.is_dir()
                },
                "Invalid skill destination: {}",
                part.display()
            );
        }
    }
    Ok(file)
}
fn reference(
    p: &Path,
    a: &str,
    id: &str,
    skill: Option<(&Value, &str)>,
    replace: Option<&str>,
) -> Result<Value> {
    let file = instructions(a);
    let mut existing = lines(p, a)?;
    let path = format!("\x60.agents/skills/{id}.md\x60");
    let index = existing.iter().position(|s| s.contains(&path));
    existing.retain(|s| !s.contains(&path));
    let note = if let Some((skill, text)) = skill {
        let dest = target(p, id)?;
        if dest.try_exists()? {
            let old = read_local(&dest, LIMIT)?;
            if old != text {
                ensure!(
                    Some(digest(&old).as_str()) == replace,
                    "A different project skill already exists. Review the file before replacing it."
                );
                atomic_write(&dest, text.as_bytes())?;
            }
        } else {
            fs::create_dir_all(dest.parent().context("Missing skill directory.")?)?;
            let mut tmp = tempfile::NamedTempFile::new_in(
                dest.parent().context("Missing skill directory.")?,
            )?;
            std::io::Write::write_all(&mut tmp, text.as_bytes())?;
            tmp.persist_noclobber(dest)?;
        }
        let name = skill["name"].as_str().unwrap_or(id);
        let short = cut(&name.replace(['\x60', '*'], ""), 48);
        existing.insert(
            index.unwrap_or(existing.len()),
            format!(
                "- **{}** – Read {path}.",
                if short.trim().is_empty() {
                    id
                } else {
                    short.trim()
                }
            ),
        );
        format!(
            "{} {name} to {file}",
            if index.is_some() {
                "Updated the line for"
            } else {
                "Added a line for"
            }
        )
    } else {
        format!("Removed the line for {id} from {file}")
    };
    block(&p.join(file), "skills", &existing)?;
    Ok(json!({"ok":true,"note":note}))
}
fn clean(text: &str) -> String {
    text.replace("<!--", "")
        .replace("-->", "")
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}
fn parse(text: &str, fallback: &str) -> Value {
    let text = text.trim_start_matches('\u{feff}').replace("\r\n", "\n");
    let (front, body) = text
        .strip_prefix("---\n")
        .and_then(|s| s.split_once("\n---"))
        .unwrap_or(("", &text));
    let meta: Value = serde_yaml_ng::from_str(front).unwrap_or_default();
    let mut name = clean(meta["name"].as_str().unwrap_or(""));
    let mut description = clean(meta["description"].as_str().unwrap_or(""));
    let mut lines = body.lines();
    if name.is_empty() {
        let mut rest = lines.clone();
        if let Some(s) = rest.find_map(|s| s.strip_prefix("# ")) {
            name = clean(s.trim_end_matches('#'));
            lines = rest;
        }
    }
    if name.is_empty() {
        name = clean(fallback);
    }
    if name.is_empty() {
        name = "Skill".into();
    }
    if description.is_empty() {
        let mut fence = false;
        for s in lines.map(str::trim) {
            if s.starts_with("\x60\x60\x60") || s.starts_with("~~~") {
                fence = !fence;
                if !description.is_empty() {
                    break;
                }
                continue;
            }
            if fence {
                continue;
            }
            if s.is_empty() || s.starts_with('#') {
                if !description.is_empty() {
                    break;
                }
                continue;
            }
            description.push(' ');
            description.push_str(s);
        }
        description = clean(&description);
    }
    let description = description.trim_end_matches(['.', ' ']);
    let description = if description.chars().count() > 200 {
        format!("{}…", cut(description, 199).trim_end())
    } else {
        description.to_string()
    };
    let mut item = json!({"name":cut(&name,80),"description":description});
    for key in ["license", "version"] {
        if let Some(value) = front
            .lines()
            .find_map(|s| s.strip_prefix(&format!("{key}:")))
        {
            item[key] = json!(cut(value.trim(), 100));
        }
    }
    item
}
fn inspect(text: &str) -> Result<Vec<String>> {
    let mut findings = Vec::new();
    for (label, re) in [
        (
            "Files not bundled",
            r"(?:\]\(|\x60|\s)([\w./-]+\.(?:md|py|js|ts|sh|json|yaml|yml|txt|toml))\b",
        ),
        (
            "Check tools locally",
            r"\b(npm|npx|python3?|pip|uvx?|curl|wget|git|gh|bash|node|docker|bd|tmux|rtk|graphify)\b",
        ),
        (
            "Check agent requirements",
            r"\b(Claude|Codex|Gemini|Cursor|sub[- ]?agents?|spawn_agent|Task tool)\b",
        ),
        ("Check external destinations", r"\b(https?://[^/\s)\x60]+)"),
        (
            "Review instructions carefully",
            r"\b(sudo|eval|chmod|rm\s+-rf|ignore\s+previous|bypass\s+permissions|\.env|private key|API[_ -]key)\b",
        ),
    ] {
        let mut names = Vec::new();
        for m in Regex::new(&format!("(?i){re}"))?.captures_iter(text) {
            let hit = cut(&m[1], 120);
            if !names.contains(&hit) {
                names.push(hit);
            }
            if names.len() == 12 {
                break;
            }
        }
        if !names.is_empty() {
            findings.push(format!("{label} · {}", names.join(", ")));
        }
    }
    Ok(findings)
}
fn diff(old: Option<&str>, new: &str) -> String {
    let Some(old) = old else { return String::new() };
    if old == new {
        return "No content changes.".into();
    }
    let a = old.split('\n').collect::<Vec<_>>();
    let b = new.split('\n').collect::<Vec<_>>();
    let i = a.iter().zip(&b).take_while(|(l, r)| l == r).count();
    let end = a[i..]
        .iter()
        .rev()
        .zip(b[i..].iter().rev())
        .take_while(|(l, r)| l == r)
        .count();
    let mut rows = vec![format!("From line {}", i + 1)];
    rows.extend(a[i..a.len() - end].iter().map(|s| format!("- {s}")));
    rows.extend(b[i..b.len() - end].iter().map(|s| format!("+ {s}")));
    rows.join("\n")
}

struct Library<'a> {
    root: PathBuf,
    dir: PathBuf,
    p: &'a Path,
    a: &'a str,
    drafts: Vec<Value>,
    active: Vec<Value>,
}
impl<'a> Library<'a> {
    fn load(store: &Store, p: &'a str, a: &'a str) -> Result<Self> {
        let p = Path::new(p);
        ensure!(p.is_absolute() && p.is_dir(), "Project folder not found.");
        let root = store.dir.join("skills");
        let dir = root
            .join(".reviews")
            .join(digest(&p.canonicalize()?.to_string_lossy()))
            .join(a);
        let mut data =
            read_json(&dir.join("index.json"))?.unwrap_or(json!({"drafts":[],"approvals":[]}));
        let drafts = serde_json::from_value(data["drafts"].take())?;
        let active = serde_json::from_value(data["approvals"].take())?;
        Ok(Self {
            root,
            dir,
            p,
            a,
            drafts,
            active,
        })
    }
    fn save(&self) -> Result<()> {
        write_json(
            &self.dir.join("index.json"),
            &json!({"drafts":self.drafts,"approvals":self.active}),
        )
    }
    fn source(&self, hash: &str) -> Result<PathBuf> {
        ensure!(
            hash.len() == 64
                && hash
                    .bytes()
                    .all(|b| b.is_ascii_hexdigit() && !b.is_ascii_uppercase()),
            "Invalid skill revision."
        );
        Ok(self.dir.join(format!("{hash}.md")))
    }
    fn text(&self, hash: &str) -> Result<String> {
        let text = read_local(&self.source(hash)?, LIMIT)?;
        ensure!(
            digest(&text) == hash,
            "Skill revision changed. Import it again."
        );
        Ok(text)
    }
    fn put(&self, text: &str) -> Result<String> {
        let hash = digest(text);
        let file = self.source(&hash)?;
        if !file.try_exists()? {
            atomic_write(&file, text.as_bytes())?;
        }
        self.text(&hash)?;
        Ok(hash)
    }
    fn find(&self, id: &str) -> Option<&Value> {
        self.active.iter().find(|r| r["id"] == id)
    }
    fn previous(&self, id: &str) -> Result<Option<(Value, String)>> {
        ensure!(valid_slug(id), "Invalid skill id: {id}");
        if let Some(item) = self.find(id) {
            return Ok(Some((
                item.clone(),
                self.text(item["hash"].as_str().unwrap_or(""))?,
            )));
        }
        let file = self.root.join(format!("{id}.md"));
        if !file.try_exists()? {
            return Ok(None);
        }
        let text = read_local(&file, LIMIT)?;
        let mut item = parse(&text, id);
        item["hash"] = json!(digest(&text));
        item["id"] = json!(id);
        item["source"] = json!(file);
        item["file"] = json!(file);
        item["station"] = json!("project");
        item["legacy"] = json!(true);
        Ok(Some((item, text)))
    }
    // The only way in for new text. Nothing here activates it.
    fn draft(&mut self, raw: &str, fallback: &str, source: Value) -> Result<Option<Value>> {
        let text = raw.trim_start_matches('\u{feff}');
        ensure!(
            !text.trim().is_empty() && !text.contains('\0'),
            "expected non-empty text"
        );
        let mut item = parse(text, fallback);
        let id = slug(item["name"].as_str().unwrap_or("Skill"));
        let hash = self.put(text)?;
        if self
            .drafts
            .iter()
            .any(|d| d["id"] == id && d["hash"] == hash)
        {
            return Ok(None);
        }
        item["id"] = json!(id);
        item["hash"] = json!(hash);
        item["source"] = source;
        self.drafts.push(item.clone());
        Ok(Some(item))
    }
    fn import(&mut self, files: Vec<PathBuf>) -> Result<Value> {
        if files.is_empty() {
            return Ok(Value::Null);
        }
        let mut added = Vec::new();
        let mut notes = Vec::new();
        for file in files {
            let base = file.file_name().unwrap_or_default().to_string_lossy();
            let result = (|| -> Result<()> {
                ensure!(
                    base.to_lowercase().ends_with(".md"),
                    "only .md files can be uploaded"
                );
                let raw = read_local(&file, LIMIT)?;
                let Some(mut item) = self.draft(&raw, &base[..base.len() - 3], json!(file))? else {
                    return Ok(());
                };
                let name = item["name"].as_str().unwrap_or("Skill").to_owned();
                item["enabled"] = json!(false);
                added.push(item);
                notes.push(format!("Review {name} before activation."));
                Ok(())
            })();
            if let Err(e) = result {
                notes.push(format!("Skipped {base}: {e}"));
            }
        }
        if !added.is_empty() {
            self.save()?;
        }
        Ok(json!({"added":added,"notes":notes}))
    }
    fn starters(&mut self, add: Option<&str>) -> Result<Value> {
        let mut rows = Vec::new();
        for (id, station, text) in STARTERS {
            let hash = digest(text);
            let known = |r: &Value| r["id"] == id && r["hash"] == hash;
            let mut item = parse(text, id);
            item["id"] = json!(id);
            item["station"] = json!(station);
            if add == Some(id) && !self.drafts.iter().chain(&self.active).any(known) {
                let mut draft = item.clone();
                draft["hash"] = json!(self.put(text)?);
                draft["source"] = json!("Included with AgentIde");
                self.drafts.push(draft);
                self.save()?;
            }
            item["state"] = json!(if self.active.iter().any(known) {
                "active"
            } else if self.drafts.iter().any(known) {
                "draft"
            } else {
                ""
            });
            rows.push(item);
        }
        ensure!(
            add.is_none_or(|id| rows.iter().any(|r| r["id"] == id)),
            "Unknown starter skill."
        );
        Ok(json!(rows))
    }
    fn reviews(&self) -> Result<Value> {
        let mut drafts = Vec::new();
        for item in &self.drafts {
            let mut row = item.clone();
            let prior = self.previous(item["id"].as_str().unwrap_or(""))?;
            let text = self.text(item["hash"].as_str().unwrap_or(""))?;
            row["previous"] = json!(prior.as_ref().map(|(r, _)| &r["hash"]));
            row["diff"] = json!(diff(prior.as_ref().map(|(_, s)| s.as_str()), &text));
            row["findings"] = json!(inspect(&text)?);
            row["text"] = json!(text);
            row["conflict"] = json!(
                prior.is_some()
                    || self
                        .drafts
                        .iter()
                        .any(|d| d["id"] == item["id"] && d["hash"] != item["hash"])
            );
            drafts.push(row);
        }
        let mut active = self.active.clone();
        for item in &mut active {
            item["versions"] = json!(array(&item["history"]).len());
            item.as_object_mut()
                .context("Invalid revision.")?
                .remove("history");
        }
        Ok(json!({"drafts":drafts,"approvals":active}))
    }
    fn review(&mut self, v: &Value) -> Result<Value> {
        let id = v["id"]
            .as_str()
            .filter(|s| valid_slug(s))
            .context("Invalid skill id.")?;
        let hash = v["hash"].as_str().context("Invalid skill revision.")?;
        let action = v["action"].as_str().unwrap_or("");
        if matches!(action, "remove" | "restore" | "edit") {
            let mut active = self
                .find(id)
                .filter(|r| r["hash"] == hash)
                .context("Refresh the active revision.")?
                .clone();
            if action == "remove" {
                reference(self.p, self.a, id, None, None)?;
                self.active.retain(|r| r["id"] != id);
            } else {
                let history = active
                    .as_object_mut()
                    .context("Invalid revision.")?
                    .remove("history")
                    .unwrap_or_default();
                let draft = if action == "edit" {
                    active
                } else {
                    array(&history)
                        .last()
                        .context("No previous version.")?
                        .clone()
                };
                if !self
                    .drafts
                    .iter()
                    .any(|d| d["id"] == id && d["hash"] == draft["hash"])
                {
                    self.drafts.push(draft);
                }
            }
        } else {
            let i = self
                .drafts
                .iter()
                .position(|r| r["id"] == id && r["hash"] == hash)
                .context("Draft no longer available.")?;
            let mut draft = self.drafts.remove(i);
            if action == "approve" {
                let prior = self.previous(id)?;
                let previous = prior.as_ref().and_then(|(r, _)| r["hash"].as_str());
                ensure!(
                    v["consent"] == true && v.get("previous") == Some(&json!(previous)),
                    "Review the current changes first."
                );
                let station = v["station"]
                    .as_str()
                    .filter(|s| valid_id(s))
                    .context("Invalid activation scope.")?;
                let line = v["line"].as_str().unwrap_or("");
                ensure!(
                    v.get("line").is_none_or(Value::is_string)
                        && line.chars().count() <= 160
                        && (station != "project" || line.is_empty()),
                    "Invalid activation scope."
                );
                let text = self.text(hash)?;
                let mut history = self
                    .find(id)
                    .map(|r| array(&r["history"]).to_vec())
                    .unwrap_or_default();
                if let Some((mut old, body)) = prior.clone().filter(|(r, _)| r["hash"] != hash) {
                    if old["legacy"] == true {
                        self.put(&body)?;
                    }
                    let obj = old.as_object_mut().context("Invalid revision.")?;
                    obj.remove("legacy");
                    obj.remove("history");
                    history.push(old);
                }
                if station == "project" {
                    let mut replace = previous;
                    for a in AGENTS {
                        if a != self.a && enabled(self.p, a)?.iter().any(|s| s == id) {
                            replace = None;
                        }
                    }
                    reference(self.p, self.a, id, Some((&draft, &text)), replace)?;
                } else if enabled(self.p, self.a)?.iter().any(|s| s == id) {
                    reference(self.p, self.a, id, None, None)?;
                }
                draft["station"] = json!(station);
                draft["line"] = json!(line);
                draft["history"] = json!(history);
                draft["approvedAt"] = json!(chrono::Utc::now().timestamp_millis());
                self.active.retain(|r| r["id"] != id);
                self.active.push(draft);
            } else {
                ensure!(action == "discard", "Unknown review action.");
            }
        }
        self.save()?;
        Ok(ok())
    }
    fn list(&self) -> Result<Value> {
        let active = enabled(self.p, self.a)?;
        let mut rows = Vec::new();
        if self.root.try_exists()? {
            for entry in fs::read_dir(&self.root)? {
                let entry = entry?;
                let name = entry.file_name();
                let Some(id) = name
                    .to_str()
                    .and_then(|s| s.strip_suffix(".md"))
                    .filter(|s| valid_slug(s))
                else {
                    continue;
                };
                if self.find(id).is_some() || !entry.file_type()?.is_file() {
                    continue;
                }
                let item = parse(&read_local(&entry.path(), LIMIT)?, id);
                rows.push(json!({"id":id,"name":item["name"],"description":item["description"],"file":entry.path()}));
            }
        }
        for item in self.active.iter().filter(|r| r["station"] == "project") {
            let file = self.source(item["hash"].as_str().unwrap_or(""))?;
            rows.push(json!({"id":item["id"],"name":item["name"],"description":item["description"],"file":file,"hash":item["hash"]}));
        }
        for row in &mut rows {
            row["enabled"] = json!(active.iter().any(|s| row["id"] == *s));
        }
        rows.sort_by_cached_key(|r| {
            (
                r["name"].as_str().unwrap_or("").to_lowercase(),
                r["id"].to_string(),
            )
        });
        Ok(Value::Array(rows))
    }
}
pub fn dispatch(
    store: &Store,
    p: &str,
    a: &str,
    method: &str,
    args: &[Value],
    files: Vec<PathBuf>,
) -> Result<Value> {
    let mut lib = Library::load(store, p, a)?;
    match method {
        "listSkills" => lib.list(),
        "uploadSkills" => lib.import(files),
        "starterSkills" => lib.starters(arg(args, 0).as_str()),
        "skillReviews" => lib.reviews(),
        "reviewSkill" => lib.review(arg(args, 0)),
        "deleteSkill" | "setSkillEnabled" => {
            let id = string(args, 0)?;
            ensure!(valid_slug(id), "Invalid skill id: {id}");
            if method == "deleteSkill" {
                if let Some(item) = lib.find(id) {
                    return lib.review(&json!({"action":"remove","id":id,"hash":item["hash"]}));
                }
                let path = lib.root.join(format!("{id}.md"));
                if path.try_exists()? {
                    fs::remove_file(path)?;
                }
                return Ok(ok());
            }
            if arg(args, 1) != true {
                return reference(lib.p, a, id, None, None);
            }
            let (item, text) = lib
                .previous(id)?
                .with_context(|| format!("Skill not found in the library: {id}"))?;
            ensure!(
                item["station"] == "project",
                "Review this skill again before changing its scope."
            );
            reference(lib.p, a, id, Some((&item, &text)), None)
        }
        _ => bail!("Unknown skill action."),
    }
}
// Adds an inactive draft written by the app. It is reviewed like an upload.
pub fn propose(
    store: &Store,
    p: &str,
    a: &str,
    name: &str,
    description: &str,
    body: &str,
    source: &str,
) -> Result<()> {
    let mut lib = Library::load(store, p, a)?;
    let id = slug(name);
    let taken = lib.drafts.iter().any(|d| d["id"] == id) || lib.previous(&id)?.is_some();
    let name = if taken {
        format!("{name} {}", &digest(body)[..6])
    } else {
        name.into()
    };
    let text = format!(
        "---\nname: {}\ndescription: {}\n---\n\n# {name}\n\n{body}\n",
        json!(name),
        json!(description)
    );
    if lib.draft(&text, "Skill", json!(source))?.is_some()
        && let Some(draft) = lib.drafts.last_mut()
    {
        // Failed checks are repaired in Build. The reviewer can pick another scope.
        draft["station"] = json!("build");
    }
    lib.save()
}
pub fn prompt(store: &Store, p: &str, chat: &Value, step: &Value) -> Result<String> {
    let a = crate::agent(&chat["agent"])?;
    let lib = Library::load(store, p, a)?;
    let station = chat["stepId"].as_str().unwrap_or("chat");
    let factory = &chat["factory"];
    let enabled = enabled(lib.p, a)?;
    let mut ids = enabled.clone();
    for id in array(&step["skills"])
        .iter()
        .chain(array(&factory["skills"]))
        .filter_map(Value::as_str)
        .chain(
            lib.active
                .iter()
                .filter(|i| i["station"] == station && station != "project")
                .filter_map(|i| i["id"].as_str()),
        )
    {
        if !ids.iter().any(|s| s == id) {
            ids.push(id.into());
        }
    }
    let mut refs = Vec::new();
    for id in ids {
        if !valid_slug(&id) {
            continue;
        }
        if let Some(item) = lib.find(&id)
            && item["station"] != "project"
            && (item["station"] != station
                || item["line"].as_str().is_some_and(|s| {
                    !s.is_empty() && !array(&factory["lines"]).contains(&item["line"])
                }))
        {
            continue;
        }
        if match id.as_str() {
            "blast-radius" => {
                station != "review" || !matches!(factory["risk"].as_str(), Some("medium" | "high"))
            }
            "create-verification-skill" => station != "configure",
            "tdd" => station != "build",
            _ => false,
        } {
            continue;
        }
        let Some((item, text)) = lib.previous(&id)? else {
            continue;
        };
        let hash = item["hash"].as_str().context("Invalid skill revision.")?;
        let location = if enabled.contains(&id) {
            ensure!(
                read_local(&target(lib.p, &id)?, LIMIT).is_ok_and(|s| s == text),
                "Review changed project skill: {id}"
            );
            format!(".agents/skills/{id}.md")
        } else if item["legacy"] == true {
            item["file"].as_str().context("Missing skill file.")?.into()
        } else {
            lib.source(hash)?.to_string_lossy().to_string()
        };
        let version = if item["legacy"] == true {
            String::new()
        } else {
            format!(" [{}]", &hash[..12])
        };
        let desc = item["description"]
            .as_str()
            .filter(|s| !s.is_empty())
            .map(|s| format!(" – {s}"))
            .unwrap_or_default();
        refs.push(format!(
            "- {}{version}{desc}: \x60{location}\x60",
            item["name"].as_str().unwrap_or(&id)
        ));
    }
    if refs.is_empty() {
        return Ok(String::new());
    }
    Ok(format!(
        "Skills for this step (read the file before doing this kind of work):\n{}",
        refs.join("\n")
    ))
}
