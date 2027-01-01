mod assistant;
mod attachments;
mod beads;
pub mod chat;
mod evals;
pub mod factory;
mod integrations;
mod memory;
pub mod profile;
mod skills;
pub mod store;

use anyhow::{Context, Result, bail, ensure};
use parking_lot::Mutex;
use serde_json::{Value, json};
use std::{
    collections::HashMap,
    path::{Path, PathBuf},
    sync::Arc,
    time::Duration,
};
use store::Store;

const AGENTS: [&str; 3] = ["claude", "codex", "gemini"];
fn agent(value: &Value) -> Result<&str> {
    value
        .as_str()
        .filter(|s| AGENTS.contains(s))
        .context("Unknown agent.")
}
fn array(v: &Value) -> &[Value] {
    v.as_array().map(Vec::as_slice).unwrap_or_default()
}
fn arg(args: &[Value], n: usize) -> &Value {
    args.get(n).unwrap_or(&Value::Null)
}
fn string(args: &[Value], n: usize) -> Result<&str> {
    arg(args, n).as_str().context("Expected text.")
}
fn ok() -> Value {
    json!({"ok":true})
}

pub trait Desktop: Send + Sync {
    fn emit(&self, _event: Value) {}
    fn confirm(&self, _message: &str, _detail: &str) -> bool {
        false
    }
    fn folder(&self, _title: &str) -> Option<PathBuf> {
        None
    }
    fn markdown(&self) -> Vec<PathBuf> {
        vec![]
    }
    fn open(&self, _folder: &Path) -> Result<()> {
        bail!("Cannot open folder.")
    }
}
struct Headless;
impl Desktop for Headless {}

pub struct Core {
    pub store: Store,
    pub chat: chat::Runner,
    pub factory: factory::Factory,
    desktop: Arc<dyn Desktop>,
    library: Mutex<()>,
    lake: Mutex<()>,
    /// Open projects whose code graph is kept up to date, with the reason if the first build was given up.
    graphs: Mutex<HashMap<String, Option<String>>>,
}
impl Core {
    pub fn new(dir: PathBuf) -> Arc<Self> {
        Self::with_desktop(dir, Arc::new(Headless))
    }
    pub fn with_desktop(dir: PathBuf, desktop: Arc<dyn Desktop>) -> Arc<Self> {
        Arc::new(Self {
            store: Store::new(dir),
            chat: Default::default(),
            factory: Default::default(),
            desktop,
            library: Mutex::new(()),
            lake: Mutex::new(()),
            graphs: Default::default(),
        })
    }
    pub fn emit(&self, event: Value) {
        self.desktop.emit(event);
    }
    pub fn confirm(&self, message: &str, detail: &str) -> bool {
        self.desktop.confirm(message, detail)
    }
    pub fn recall(&self, p: &str, chat: &Value, text: &str) -> String {
        if assistant::is(self, p) {
            return String::new(); // notes belong to a project
        }
        memory::recall(&self.store, p, chat, text).unwrap_or_else(|e| memory::unavailable(&e))
    }
    /// Brings the code graph up to date. A project that has no graph and was never opened in the window is left alone.
    pub fn refresh_graph(&self, p: &str) {
        // Agents are told to confirm the graph in the source, so a slow or failed update must not stop the work.
        if let Some(mut graphs) = self.graphs.try_lock_for(Duration::from_secs(10))
            && (integrations::graph(p) == "ready" || graphs.get(p) == Some(&None))
        {
            let _ = Self::build_graph(&mut graphs, p);
        }
    }
    fn build_graph(graphs: &mut HashMap<String, Option<String>>, p: &str) -> Result<()> {
        let result = integrations::build_graph(p);
        // A first build that takes too long would take as long next time, so only the user starts it again.
        let gave_up = result
            .as_ref()
            .err()
            .map(|e| e.to_string())
            .filter(|e| e.contains("timed out") && integrations::graph(p) != "ready");
        graphs.insert(p.into(), gave_up);
        result
    }
    /// What the Dependencies page shows. `update` reads changed code first, which is quick when nothing changed.
    fn code_graph(self: &Arc<Self>, p: &str, update: bool) -> Result<Value> {
        let mut note = String::new();
        if update && chat::binary("graphify").is_some() {
            let mut graphs = self.graphs.lock();
            if let Some(Some(reason)) = graphs.get(p) {
                note = reason.clone();
            } else if let Err(e) = Self::build_graph(&mut graphs, p) {
                note = e.to_string();
            }
        }
        let state = integrations::graph(p);
        let mut result = if ["ready", "built"].contains(&state) {
            integrations::code_graph(p)?
        } else {
            json!({"files":[],"links":[]})
        };
        result["state"] = json!(state);
        result["note"] = json!(note);
        Ok(result)
    }
    pub fn capture(&self, p: &str, chat: &Value) -> Result<()> {
        memory::capture(&self.store, p, chat)
    }
    pub fn learn(&self, p: &str, run: &Value) -> Result<Option<String>> {
        let _lake = self.lake.lock();
        memory::learn(&self.store, p, run)
    }
    pub fn guards(&self, p: &str) -> Vec<Value> {
        let _lake = self.lake.lock();
        memory::guards(&self.store, p).unwrap_or_default()
    }
    pub fn guard(&self, p: &str, id: &str, yes: bool) -> Result<Value> {
        let _lake = self.lake.lock();
        memory::answer_guard(&self.store, p, id, yes)
    }
    pub fn system_prompt(self: &Arc<Self>, p: &str, chat: &Value, lean: bool) -> Result<String> {
        if assistant::is(self, p) {
            return Ok(assistant::prompt());
        }
        let ready = beads::status(p)?["initialized"] == true;
        let instructions = factory::prompt(self, p, chat)?;
        let managed = !instructions.is_empty();
        let mut parts = vec![if managed {
            instructions
        } else if ready {
            beads::NOTE.into()
        } else {
            "Beads is unavailable. Skip issue tracking until the user enables it.".into()
        }];
        parts.push("Each message runs as one non-interactive turn and the process exits when you give your final reply. Run subagents, agents and shell commands in the foreground (run_in_background: false) and wait for them before replying; background work is stopped when the turn ends. If the user attaches images, their paths are listed in the message; read those files to view them.".into());
        if chat::binary("rtk").is_some() {
            parts.push("Use rtk for compact shell output, e.g. rtk git status and rtk git diff. Avoid double prefixes. Use raw output when necessary.".into());
        }
        if !managed || chat["factory"].is_null() {
            parts.push(chat::REPLY_NOTE.into());
        }
        // A run's copy has neither the code graph nor the tasks.
        let station = chat["station"] == true;
        parts.push(integrations::lookup(if station { "" } else { p }).into());
        let step = self
            .store
            .list_steps(p)?
            .into_iter()
            .find(|s| s["id"] == chat["stepId"])
            .unwrap_or_default();
        if !managed && step.is_object() {
            parts.push(format!(
                "# Step: {}\n\n{}",
                step["name"].as_str().unwrap_or(""),
                step["prompt"].as_str().unwrap_or("").trim()
            ));
        }
        if !lean {
            let _guard = self.library.lock();
            let prompt = skills::prompt(&self.store, p, chat, &step)?;
            if !prompt.is_empty() {
                parts.push(prompt);
            }
        }
        if let Some(id) = chat["beadId"]
            .as_str()
            .filter(|s| !s.is_empty() && !station)
        {
            ensure!(ready, "Enable Beads before continuing a linked chat.");
            beads::check_id(id)?;
            parts.push(format!(
                "Read the linked task first with bd show {id} --json."
            ));
            if !managed
                && step["id"] == "triage"
                && self.store.get_settings()?["permissionMode"] != "plan"
            {
                parts.push(chat::TRIAGE_NOTE.into());
            }
        }
        Ok(parts.join("\n\n"))
    }

    // Only the native folder picker can register a path. Everything after
    // this match is project scoped, including future command additions.
    pub fn dispatch(self: &Arc<Self>, method: &str, args: &[Value]) -> Result<Value> {
        match method {
            "chooseFolder" => {
                let Some(folder) = self.desktop.folder("Choose project folder") else {
                    return Ok(Value::Null);
                };
                let row = self
                    .store
                    .add_project(folder.to_str().context("Unsupported folder name.")?)?;
                return Ok(json!({"path":row["path"],"name":row["name"]}));
            }
            "listProjects" => return Ok(json!(self.store.list_projects()?)),
            "getSettings" => return self.store.get_settings(),
            "saveSettings" => return self.store.save_settings(arg(args, 0)),
            "assistant" => return assistant::open(self),
            "listAgents" => return Ok(chat::list_agents()),
            "stopChat" => return chat::dispatch(self, "", method, args),
            _ => {}
        }
        let p = string(args, 0)?;
        if assistant::is(self, p) {
            ensure!(assistant::METHODS.contains(&method), "Request denied.");
        } else {
            ensure!(
                self.store.has_project(p),
                "This project is not in the list. Open the folder again."
            );
        }
        let args = &args[1..];
        let first = arg(args, 0);
        let id = || string(args, 0);
        let running = |mut chat: Value| {
            chat["running"] = json!(self.chat.is_running(chat["id"].as_str().unwrap_or("")));
            chat
        };
        match method {
            "removeProject" => self.store.remove_project(p)?,
            "listChats" => {
                if !assistant::is(self, p) {
                    self.store.update_project(p, Value::Null)?;
                }
                return Ok(Value::Array(
                    self.store.list_chats(p)?.into_iter().map(running).collect(),
                ));
            }
            "createChat" => return Ok(running(self.store.create_chat(p, first)?)),
            "getChat" => {
                return Ok(running(
                    self.store.get_chat(p, id()?)?.context("Chat not found.")?,
                ));
            }
            "renameChat" => self.store.rename_chat(p, id()?, string(args, 1)?)?,
            "deleteChat" => {
                let chat = self.store.get_chat(p, id()?)?;
                if let Some(chat) = &chat {
                    ensure!(
                        !factory::busy(self, p, chat),
                        "Stop Factory before deleting a chat."
                    );
                }
                self.chat.stop(id()?);
                self.store.delete_chat(p, id()?)?;
                if let Some(chat) = &chat {
                    factory::forget(self, p, chat);
                }
            }
            "sendMessage" | "handoffChat" | "decideBuild" => {
                // Runs work in their own copies, so only their own chats have to wait.
                let chat = self.store.get_chat(p, id()?)?.unwrap_or_default();
                let working = factory::busy(self, p, &chat);
                if method == "sendMessage" {
                    ensure!(!working, "Wait for the active Factory station.");
                    if factory::current(self, p) && chat["stepId"] == "build" {
                        bail!("Use Task contract to approve and start Build.");
                    }
                } else if method == "handoffChat" {
                    ensure!(!working, "Wait for a safe handoff between stations.");
                } else {
                    ensure!(
                        arg(args, 1) != true || !factory::current(self, p),
                        "Approve a Factory task contract first."
                    );
                }
                return chat::dispatch(self, p, method, args);
            }
            "decideTask" if assistant::is(self, p) => return assistant::decide(self, p, args),
            "listReplies" | "readReply" => return chat::dispatch(self, p, method, args),
            "listSteps" => return Ok(json!(self.store.list_steps(p)?)),
            "saveStep" => return self.store.save_step(p, first),
            "deleteStep" => self.store.delete_step(p, id()?)?,
            "getFactory" | "simulateFactory" | "saveFactory" | "activateFactory"
            | "factoryReport" | "factoryAction" | "factoryQueue" | "factoryStop" | "listBeads"
            | "listRuns" | "suggestRoles" | "runProof" | "answerGuard" => {
                return factory::dispatch(self, p, method, args);
            }
            "beadsStatus" => return beads::status(p),
            "initBeads" => {
                let _guard = self.library.lock();
                return beads::init(p);
            }
            "createBead" => {
                ensure!(
                    first["status"] != "completed" || !factory::current(self, p),
                    "Complete Factory verification first."
                );
                return beads::create(p, first);
            }
            "updateBead" => {
                let status = arg(args, 1)["status"].as_str().context("Invalid status.")?;
                if status == "completed" {
                    factory::assert_ready(self, p, id()?)?;
                }
                return beads::update(p, id()?, status);
            }
            "moveBead" => {
                let mut from = string(args, 1)?;
                let to = string(args, 2)?;
                if to == "ready" {
                    factory::assert_ready(self, p, id()?)?;
                }
                if from == "review"
                    && factory::current(self, p)
                    && beads::find(p, id()?)?["column"] == "ready"
                {
                    from = "ready";
                }
                return beads::move_bead(p, id()?, from, to);
            }
            "listSkills" | "setSkillEnabled" | "uploadSkills" | "deleteSkill" | "skillReviews"
            | "starterSkills" | "reviewSkill" => {
                let a = agent(first)?;
                let files = if method == "uploadSkills" {
                    self.desktop.markdown()
                } else {
                    vec![]
                };
                let _guard = self.library.lock();
                return skills::dispatch(&self.store, p, a, method, &args[1..], files);
            }
            "lake" => {
                let _guard = self.lake.lock();
                return memory::lake(
                    &self.store,
                    p,
                    first.as_str().unwrap_or("list"),
                    arg(args, 1),
                );
            }
            "saveMemory" => {
                let chat = arg(args, 2)
                    .as_str()
                    .filter(|s| !s.is_empty())
                    .map(|id| self.store.get_chat(p, id))
                    .transpose()?
                    .flatten()
                    .unwrap_or_default();
                return Ok(json!(memory::save(
                    &self.store,
                    p,
                    id()?,
                    string(args, 1)?,
                    &chat
                )?));
            }
            "autoMemory" => self.store.update_project(
                p,
                json!({"autoMemory":first.as_bool().context("Expected a boolean.")?}),
            )?,
            "openMemory" => self
                .desktop
                .open(&memory::location(&self.store, p, true)?.folder)?,
            "chooseVault" => {
                if first == true {
                    self.store.update_project(p, json!({"vault":null}))?;
                } else if let Some(dir) = self.desktop.folder("Choose Obsidian vault") {
                    self.store
                        .update_project(p, json!({"vault":dir.canonicalize()?}))?;
                }
            }
            "saveAttachment" => {
                return attachments::save(p, first.as_str().unwrap_or_default(), string(args, 1)?);
            }
            "integrations" => return integrations::get(&self.store, p),
            "codeGraph" => return self.code_graph(p, first == true),
            "buildGraph" => {
                let mut graphs = self.graphs.lock();
                graphs.insert(p.into(), None);
                Self::build_graph(&mut graphs, p)?;
            }
            "installHook" => {
                let _guard = self.library.lock();
                integrations::install(p, agent(first)?)?;
            }
            _ => bail!("Request denied."),
        }
        Ok(ok())
    }
}
