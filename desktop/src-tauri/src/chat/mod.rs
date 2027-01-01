mod agents;
mod board;
mod context;
mod inbox;
mod parser;
mod process;

pub use agents::{binary, command, list_agents, valid_effort, valid_model};
pub use board::{TRIAGE_NOTE, start_build, with_task};
pub use context::lean;
pub use inbox::NOTE as REPLY_NOTE;

use crate::{Core, assistant, factory, store};
use anyhow::{Result, bail};
use parking_lot::{Condvar, Mutex};
use serde_json::{Value, json};
use std::{
    collections::{HashMap, HashSet},
    path::PathBuf,
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
        mpsc,
    },
    time::Duration,
};

#[derive(Default)]
pub struct Runner {
    runs: Mutex<HashMap<String, Arc<AtomicBool>>>,
    decisions: Mutex<HashSet<String>>,
    idle: Condvar,
    shutting_down: AtomicBool,
}

impl Runner {
    pub fn is_running(&self, id: &str) -> bool {
        self.runs.lock().contains_key(id)
    }

    pub fn stop(&self, id: &str) {
        if let Some(flag) = self.runs.lock().get(id) {
            flag.store(true, Ordering::Relaxed);
        }
    }

    pub fn stop_all(&self) {
        for flag in self.runs.lock().values() {
            flag.store(true, Ordering::Relaxed);
        }
    }

    pub fn shutdown(&self) {
        let mut runs = self.runs.lock();
        self.shutting_down.store(true, Ordering::Relaxed);
        for flag in runs.values() {
            flag.store(true, Ordering::Relaxed);
        }
        let deadline = std::time::Instant::now() + Duration::from_secs(5);
        while !runs.is_empty() && !self.idle.wait_until(&mut runs, deadline).timed_out() {}
    }

    fn decision(&self, id: &str) -> Result<Decision<'_>> {
        if !self.decisions.lock().insert(id.into()) {
            bail!("Build decision already in progress.");
        }
        Ok(Decision {
            decisions: &self.decisions,
            id: id.into(),
        })
    }
}

struct Decision<'a> {
    decisions: &'a Mutex<HashSet<String>>,
    id: String,
}

impl Drop for Decision<'_> {
    fn drop(&mut self) {
        self.decisions.lock().remove(&self.id);
    }
}

pub struct Reservation {
    core: Arc<Core>,
    id: String,
    stop: Arc<AtomicBool>,
}

impl Drop for Reservation {
    fn drop(&mut self) {
        self.core.chat.runs.lock().remove(&self.id);
        self.core.chat.idle.notify_all();
    }
}

const BUSY: &str = "The agent is already working in this chat. Wait or stop it first.";

fn string(value: &Value) -> &str {
    value.as_str().unwrap_or_default()
}
fn values(value: &Value) -> &[Value] {
    value.as_array().map_or(&[], Vec::as_slice)
}

fn message(role: &str, text: &str) -> Value {
    json!({"id":uuid::Uuid::new_v4().to_string(),"role":role,"text":text,"ts":store::now()})
}

fn permission(core: &Arc<Core>, project: &str) -> Result<String> {
    if assistant::is(core, project) || factory::current(core, project) {
        return Ok("plan".into());
    }
    Ok(core.store.get_settings()?["permissionMode"]
        .as_str()
        .unwrap_or("acceptEdits")
        .into())
}

fn handoff(core: &Arc<Core>, project: &str, id: &str, summary: Option<&Value>) -> Result<Value> {
    let runs = core.chat.runs.lock();
    if runs.contains_key(id) {
        bail!("Wait for a safe handoff after this turn.");
    }
    let Some(mut chat) = core
        .store
        .get_chat(project, id)?
        .filter(|chat| !values(&chat["messages"]).is_empty())
    else {
        bail!("No conversation to hand off.");
    };
    if let Some(summary) = summary {
        let text = string(summary).trim();
        if text.is_empty() {
            bail!("Enter the current requirements.");
        }
        chat["context"]["compact"] =
            json!({"text": text, "offset":values(&chat["messages"]).len()});
    }
    let mode = permission(core, project)?;
    let sources = chat["context"]
        .get("sources")
        .cloned()
        .unwrap_or_else(|| json!([]));
    let snapshot = context::handoff(&chat, &sources, &mode, chat["context"].get("status"));
    chat["context"]["handoff"] = snapshot;
    chat["context"]["manual"] = json!(true);
    core.store.save_running_chat(project, &mut chat)?;
    if !core
        .store
        .get_chat(project, id)?
        .is_some_and(|c| c["context"]["manual"] == true)
    {
        bail!("Could not validate handoff.");
    }
    Ok(json!({"ok":true}))
}

/// Takes the chat's only turn until the reservation is dropped.
pub fn reserve(core: &Arc<Core>, id: &str) -> Result<Reservation, &'static str> {
    let stop = Arc::new(AtomicBool::new(false));
    let mut runs = core.chat.runs.lock();
    if core.chat.shutting_down.load(Ordering::Relaxed) {
        return Err("The run was cancelled.");
    }
    if runs.contains_key(id) {
        return Err(BUSY);
    }
    runs.insert(id.into(), stop.clone());
    Ok(Reservation {
        core: core.clone(),
        id: id.into(),
        stop,
    })
}

type Start = (Value, Option<mpsc::Receiver<Value>>);

/// Where a factory station works: a copy of the project, which it may change or only read, and a folder for everything else.
pub struct Place {
    pub dir: PathBuf,
    pub write: bool,
    pub scratch: PathBuf,
}

fn send(
    core: &Arc<Core>,
    project: &str,
    id: &str,
    text: &str,
    place: Option<&Place>,
) -> Result<Start> {
    let station = place.is_some();
    let error = |text: &str| Ok((json!({"error":text}), None));
    if core.chat.is_running(id) {
        return error(BUSY);
    }
    let body = text.trim();
    if body.is_empty() {
        return error("The message is empty.");
    }
    if body.encode_utf16().count() > 200_000 {
        return error("The message is too long.");
    }
    let reservation = match reserve(core, id) {
        Ok(reservation) => reservation,
        Err(reason) => return error(reason),
    };
    let Some(mut chat) = core.store.get_chat(project, id)? else {
        return error("Chat not found.");
    };
    let agent = string(&chat["agent"]).to_owned();
    let Some(binary) = agents::IDS
        .contains(&agent.as_str())
        .then(|| binary(&agent))
        .flatten()
    else {
        return error(&format!("{} is not installed.", agents::label(&agent)));
    };
    if assistant::is(core, project) {
        assistant::refresh(core)?;
    }
    // An agent finds its sessions by folder, so one from another folder cannot go on here.
    let dir = place.map_or_else(|| project.into(), |place| place.dir.clone());
    if chat["sessionDir"].as_str().unwrap_or(project) != dir.to_string_lossy() {
        chat["sessionId"] = Value::Null;
    }
    chat["sessionDir"] = json!(dir);
    let lean = context::lean(&chat);
    let mut about = chat.clone();
    about["station"] = json!(station);
    let instructions = core.system_prompt(project, &about, lean)?;
    let memory = if lean {
        String::new()
    } else {
        // A station message is standard text. The goal and scope say what the turn is about.
        core.recall(project, &chat, if station { "" } else { body })
    };
    let options = core.store.get_settings()?["agentOptions"][&agent].clone();
    let mode = match place {
        Some(place) if place.write => "acceptEdits".into(),
        Some(_) => "plan".into(),
        None => permission(core, project)?,
    };
    let turn = context::prepare(
        &chat,
        body,
        project,
        &mode,
        instructions,
        &memory,
        &options["model"],
    )?;
    let prepared = if factory::current(core, project) {
        None
    } else {
        board::prepare(core, project, &mut chat, body)?
    };
    if reservation.stop.load(Ordering::Relaxed) || core.store.get_chat(project, id)?.is_none() {
        return error("The run was cancelled.");
    }
    if !station && mode != permission(core, project)? {
        bail!("Permissions changed. Try again.");
    }
    let first = !values(&chat["messages"])
        .iter()
        .any(|m| m["role"] == "user");
    let mut user = message("user", body);
    if station {
        user["station"] = json!(true);
    }
    chat["messages"].as_array_mut().unwrap().push(user.clone());
    if first && chat["autoTitle"] == true {
        chat["title"] = json!(store::title_from(body));
    }
    if turn.fresh && !first {
        chat["context"] = turn.previous.clone();
        chat["context"]["handoff"] = turn.snapshot.clone();
        chat["context"]["manual"] = json!(true);
        core.store.save_running_chat(project, &mut chat)?;
        if !core.store.get_chat(project, id)?.is_some_and(|saved| {
            !saved["context"]["handoff"].is_null()
                && values(&saved["messages"])
                    .last()
                    .is_some_and(|m| m["id"] == user["id"])
        }) {
            bail!("Cannot validate handoff.");
        }
    }
    if turn.fresh {
        chat["sessionId"] = Value::Null;
    }
    chat["context"] = turn.context.clone();
    chat["context"]["handoff"] = turn.snapshot.clone();
    chat["context"]["inProgress"] = json!(true);
    core.store.save_running_chat(project, &mut chat)?;
    let (argv, stdin) = agents::arguments(
        &agent,
        &turn.text,
        &turn.instructions,
        string(&chat["sessionId"]),
        turn.setup,
        &mode,
        &options,
    );
    let mut command = agents::with_path(binary);
    if let Some(place) = place {
        command = factory::confine(command, &agent, place)?;
    }
    command.args(argv).current_dir(&dir);
    if station && agent == "claude" {
        // Nobody is there to answer a question, and the person's own connections are not for this.
        command.arg("--strict-mcp-config");
        if mode != "plan" {
            command.arg("--allowedTools=Bash,Edit,Write,NotebookEdit");
        }
    }
    if assistant::is(core, project) {
        command.args(assistant::arguments(core, &agent)?);
    }
    let project = project.to_owned();
    let (done, receiver) = mpsc::channel();
    {
        // Files may have changed outside AgentIde since the last turn. The agent does not wait for this.
        let (core, project) = (reservation.core.clone(), project.clone());
        std::thread::spawn(move || core.refresh_graph(&project));
    }
    std::thread::spawn(move || {
        let outcome = process::run(&reservation, &project, chat, turn, prepared, command, stdin);
        let core = reservation.core.clone();
        drop(reservation);
        core.emit(outcome.clone());
        let _ = done.send(outcome);
        // A station works in a copy, and the graph is updated when its change is put in the project.
        if !station && mode != "plan" {
            core.refresh_graph(&project);
        }
    });
    Ok((json!({"ok":true}), Some(receiver)))
}

pub fn station(
    core: &Arc<Core>,
    project: &str,
    id: &str,
    text: &str,
    place: &Place,
    cancel: &AtomicBool,
) -> Result<Value> {
    if cancel.load(Ordering::Relaxed) || core.chat.is_running(id) {
        bail!("Station cannot start.");
    }
    let (result, receiver) = send(core, project, id, text, Some(place))?;
    let Some(receiver) = receiver else {
        return Ok(result);
    };
    loop {
        if cancel.load(Ordering::Relaxed) {
            core.chat.stop(id);
        }
        match receiver.recv_timeout(Duration::from_millis(50)) {
            Ok(event) => return Ok(event),
            Err(mpsc::RecvTimeoutError::Timeout) => {}
            Err(mpsc::RecvTimeoutError::Disconnected) => {
                bail!("The agent run ended without a completion event.")
            }
        }
    }
}

pub fn dispatch(core: &Arc<Core>, project: &str, method: &str, args: &[Value]) -> Result<Value> {
    let id = args.first().map_or("", string);
    match method {
        "sendMessage" => {
            send(core, project, id, args.get(1).map_or("", string), None).map(|(result, _)| result)
        }
        "stopChat" => {
            core.chat.stop(id);
            Ok(json!({"ok":true}))
        }
        "handoffChat" => handoff(core, project, id, args.get(1)),
        "decideBuild" => board::decide(core, project, id, args.get(1) == Some(&Value::Bool(true))),
        "listReplies" => inbox::list(core, project),
        "readReply" => inbox::read(
            core,
            project,
            id,
            args.get(1).unwrap_or(&Value::Null),
            args.get(2) == Some(&Value::Bool(true)),
        ),
        _ => bail!("Unknown chat method."),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn oversized_handoff_shrinks_instead_of_blocking_the_chat() {
        let dir = tempfile::tempdir().unwrap();
        let core = Core::new(dir.path().join("profile"));
        let project = dir.path().join("project");
        std::fs::create_dir(&project).unwrap();
        let registered = core.store.add_project(project.to_str().unwrap()).unwrap();
        let project = string(&registered["path"]);
        let mut chat = core
            .store
            .create_chat(project, &json!({"agent":"codex"}))
            .unwrap();
        let id = string(&chat["id"]).to_owned();
        chat["sessionId"] = json!("existing");
        chat["messages"] = json!(
            (0..40)
                .map(|n| message("user", &format!("Requirement {n}: {}", "a".repeat(800))))
                .collect::<Vec<_>>()
        );
        core.store.save_chat(project, &mut chat).unwrap();
        handoff(&core, project, &id, None).unwrap();
        let saved = core.store.get_chat(project, &id).unwrap().unwrap();
        let snapshot = &saved["context"]["handoff"];
        assert!(context::tokens(&snapshot.to_string()) <= context::HANDOFF_BUDGET);
        let requirements = snapshot["requirements"].as_array().unwrap();
        assert!(
            string(&requirements.last().unwrap()[1]).starts_with("Requirement 39"),
            "the newest requirement must survive"
        );
        assert_eq!(saved["context"]["manual"], true);
        handoff(&core, project, &id, Some(&json!("Current requirement"))).unwrap();
        let saved = core.store.get_chat(project, &id).unwrap().unwrap();
        assert_eq!(
            saved["context"]["handoff"]["requirements"][0][1],
            "Current requirement"
        );
    }
}
