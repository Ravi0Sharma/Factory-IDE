use super::{
    Reservation, board, context, inbox, message,
    parser::{self, Action},
    string, values,
};
use crate::assistant;
use serde_json::{Value, json};
use std::{
    io::{BufRead, BufReader, Read, Write},
    process::{Child, Command, Stdio},
    sync::{Arc, atomic::Ordering, mpsc},
    thread,
    time::{Duration, Instant},
};

struct Stream<'a> {
    reservation: &'a Reservation,
    project: &'a str,
    chat: Value,
    buffer: String,
    failed: bool,
    persistence_failed: bool,
    got_result: bool,
    cost: Option<f64>,
}

impl Stream<'_> {
    fn emit(&self, mut event: Value) {
        event["chatId"] = json!(self.reservation.id);
        self.reservation.core.emit(event);
    }

    fn save(&mut self) {
        let store = &self.reservation.core.store;
        let Err(error) = store.save_running_chat(self.project, &mut self.chat) else {
            return;
        };
        if self.persistence_failed
            || (self.reservation.stop.load(Ordering::Relaxed)
                && store
                    .get_chat(self.project, &self.reservation.id)
                    .is_ok_and(|chat| chat.is_none()))
        {
            return;
        }
        self.persistence_failed = true;
        self.failed = true;
        let text = format!("Could not save chat: {error}");
        self.push(message("error", &text));
        self.emit(json!({"type":"error","text":text}));
    }

    fn push(&mut self, message: Value) {
        self.chat["messages"].as_array_mut().unwrap().push(message);
    }

    fn flush(&mut self) {
        let buffered = std::mem::take(&mut self.buffer);
        if !buffered.trim().is_empty() {
            self.push(message("assistant", buffered.trim_end()));
            self.save();
        }
    }

    fn add_message(&mut self, message: Value) {
        self.flush();
        self.push(message.clone());
        self.save();
        self.emit(json!({"type":"message","message":message}));
    }

    fn error(&mut self, text: &str) {
        self.failed = true;
        self.flush();
        self.push(message("error", text));
        self.save();
        self.emit(json!({"type":"error","text":text}));
    }

    fn apply(&mut self, action: Action) {
        match action {
            Action::Session(id) => {
                if self.chat["sessionId"] != id {
                    self.chat["sessionId"] = json!(id);
                    self.save();
                }
            }
            Action::Delta(text) => {
                self.buffer.push_str(&text);
                self.emit(json!({"type":"delta","text":text}));
            }
            Action::Message(message) => self.add_message(message),
            Action::Error(text) => self.error(&text),
            Action::Result { cost, error } => {
                self.got_result = true;
                // Each result carries the running total of the process; a crash may zero it.
                if cost.is_some_and(|cost| cost > 0.0) || self.cost.is_none() {
                    self.cost = cost;
                }
                if let Some(error) = error {
                    self.error(&error);
                }
            }
        }
    }
}

// Claude Code 2.1.277 and later restores a resumed session's spend, so its total covers earlier turns too.
fn restores_cost(version: Option<&str>) -> bool {
    let parts = version
        .unwrap_or_default()
        .split('.')
        .map_while(|part| part.parse().ok())
        .collect::<Vec<u32>>();
    parts.len() >= 3 && parts.as_slice() >= [2, 1, 277].as_slice()
}

fn add_cost(chat: &mut Value, resumed: &Value, total: f64, version: Option<&str>) -> f64 {
    let seen = &chat["costSession"];
    let before = seen["total"]
        .as_f64()
        .filter(|before| {
            restores_cost(version)
                && seen["id"] == *resumed
                && resumed.is_string()
                && *before <= total
        })
        .unwrap_or_default();
    let turn = total - before;
    chat["costUsd"] = json!(chat["costUsd"].as_f64().unwrap_or_default() + turn);
    if total > 0.0 {
        chat["costSession"] = json!({"id":chat["sessionId"],"total":total});
    }
    turn
}

fn signal(child: &mut Child, force: bool) {
    #[cfg(unix)]
    {
        let pid = child.id();
        if let Ok(group) = libc::pid_t::try_from(pid) {
            // The child was created as the leader of its own process group.
            let result =
                unsafe { libc::kill(-group, if force { libc::SIGKILL } else { libc::SIGTERM }) };
            if result == 0 {
                return;
            }
        }
    }
    let _ = child.kill();
}

#[cfg(unix)]
fn group_alive(child: &Child) -> bool {
    let Ok(group) = libc::pid_t::try_from(child.id()) else {
        return false;
    };
    // A zero signal checks whether the process group still has members.
    unsafe { libc::kill(-group, 0) == 0 }
}

#[cfg(not(unix))]
fn group_alive(_: &Child) -> bool {
    false
}

enum Output {
    Line(String),
    End,
}

fn tail(
    mut source: impl Read + Send + 'static,
) -> (Arc<parking_lot::Mutex<Vec<u8>>>, thread::JoinHandle<()>) {
    let tail = Arc::new(parking_lot::Mutex::new(Vec::new()));
    let output = tail.clone();
    let worker = thread::spawn(move || {
        let mut bytes = [0; 4096];
        while let Ok(size) = source.read(&mut bytes) {
            if size == 0 {
                break;
            }
            let mut output = output.lock();
            output.extend_from_slice(&bytes[..size]);
            let trim = output.len().saturating_sub(16_000);
            output.drain(..trim);
        }
    });
    (tail, worker)
}

fn read_output(source: impl Read + Send + 'static) -> mpsc::Receiver<Output> {
    let (sender, receiver) = mpsc::sync_channel(64);
    thread::spawn(move || {
        let mut reader = BufReader::new(source);
        let mut buffer = Vec::new();
        loop {
            buffer.clear();
            match reader.read_until(b'\n', &mut buffer) {
                Ok(0) | Err(_) => break,
                Ok(_) => {
                    if buffer.last() == Some(&b'\n') {
                        buffer.pop();
                    }
                    if sender
                        .send(Output::Line(String::from_utf8_lossy(&buffer).into_owned()))
                        .is_err()
                    {
                        return;
                    }
                }
            }
        }
        let _ = sender.send(Output::End);
    });
    receiver
}

fn collect(
    stream: &mut Stream<'_>,
    child: &mut Child,
    stdin: String,
    stats: &mut context::Stats,
    agent: &str,
) -> (Option<i32>, String) {
    let mut pipe = child.stdin.take().unwrap();
    thread::spawn(move || {
        let _ = pipe.write_all(stdin.as_bytes());
    });
    let stdout = read_output(child.stdout.take().unwrap());
    let (stderr, drain) = tail(child.stderr.take().unwrap());
    let mut ended = false;
    let mut status = None;
    let mut stopping = None;
    loop {
        if stream.reservation.stop.load(Ordering::Relaxed) {
            match stopping {
                None => {
                    signal(child, false);
                    stopping = Some(Instant::now());
                }
                Some(at) if at.elapsed() >= Duration::from_secs(3) => {
                    signal(child, true);
                    if status.is_some() {
                        break;
                    }
                }
                _ => {}
            }
        }
        if status.is_none() {
            match child.try_wait() {
                Ok(result) => status = result,
                Err(error) => {
                    stream.error(&error.to_string());
                    signal(child, true);
                    break;
                }
            }
        }
        if ended
            && status.is_some()
            && drain.is_finished()
            && (stopping.is_none() || !group_alive(child))
        {
            break;
        }
        if ended {
            thread::sleep(Duration::from_millis(25));
        } else {
            match stdout.recv_timeout(Duration::from_millis(25)) {
                Ok(Output::Line(line)) => {
                    for action in parser::parse(agent, &line, stats) {
                        stream.apply(action);
                    }
                }
                Ok(Output::End) | Err(mpsc::RecvTimeoutError::Disconnected) => ended = true,
                Err(mpsc::RecvTimeoutError::Timeout) => {}
            }
        }
    }
    let code = status
        .or_else(|| child.wait().ok())
        .and_then(|status| status.code());
    if drain.is_finished() {
        let _ = drain.join();
    }
    let stderr = String::from_utf8_lossy(&stderr.lock()).into_owned();
    let stderr = stderr
        .chars()
        .rev()
        .take(4000)
        .collect::<Vec<_>>()
        .into_iter()
        .rev()
        .collect();
    (code, stderr)
}

pub fn run(
    reservation: &Reservation,
    project: &str,
    chat: Value,
    turn: context::Turn,
    prepared: Option<board::Prepared>,
    mut command: Command,
    stdin: String,
) -> Value {
    let offset = values(&chat["messages"]).len();
    let agent = string(&chat["agent"]).to_owned();
    let label = super::agents::label(&agent);
    let resumed = chat["sessionId"].clone();
    let mut stream = Stream {
        reservation,
        project,
        chat,
        buffer: String::new(),
        failed: false,
        persistence_failed: false,
        got_result: false,
        cost: None,
    };
    command
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        command.process_group(0);
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x0800_0000);
    }
    let mut stats = context::Stats::default();
    let mut code = None;
    let mut stderr = String::new();
    let mut spawn_error = None;
    if !reservation.stop.load(Ordering::Relaxed) {
        let child = command.spawn();
        stream.emit(json!({"type":"start"}));
        match child {
            Ok(mut child) => {
                (code, stderr) = collect(&mut stream, &mut child, stdin, &mut stats, &agent)
            }
            Err(error) => spawn_error = Some(error),
        }
    }
    stream.flush();
    let stopped = reservation.stop.load(Ordering::Relaxed);
    if stopped {
        stream.add_message(message("system", "The run was stopped."));
    } else if let Some(error) = spawn_error {
        stream.error(&format!("Could not start {label}: {error}"));
    } else if !(code == Some(0) || stream.failed || (stream.got_result && code.is_none())) {
        let lines: Vec<_> = stderr.trim().lines().collect();
        let detail = parser::shorten(&lines[lines.len().saturating_sub(5)..].join(" "), 600);
        let detail = if detail.is_empty() {
            ".".into()
        } else {
            format!(": {detail}")
        };
        let code = code.map_or_else(|| "null".into(), |code| code.to_string());
        stream.error(&format!("{label} exited with code {code}{detail}"));
    }
    if !stopped && !stream.failed && code == Some(0) {
        stream.chat["contextHash"] = json!(turn.hash);
        stream.save();
    }
    if !stopped && !stream.failed && code == Some(0) {
        let core = &reservation.core;
        let result = (|| {
            if assistant::is(core, project) {
                assistant::complete(core, &mut stream.chat)?;
            }
            inbox::complete(&mut stream.chat);
            if let Some(prepared) = prepared {
                board::complete(core, project, &mut stream.chat, prepared)?;
            }
            if core.store.has_project(project)
                && core.store.get_chat(project, &reservation.id)?.is_some()
                && core.store.get_settings()?["permissionMode"] != "plan"
            {
                core.capture(project, &stream.chat)?;
            }
            Ok::<_, anyhow::Error>(())
        })();
        if let Err(error) = result {
            stream.error(&error.to_string());
        }
    }
    let ok = !reservation.stop.load(Ordering::Relaxed) && !stream.failed && code == Some(0);
    let cost = stream
        .cost
        .filter(|cost| *cost >= 0.0)
        .map(|cost| add_cost(&mut stream.chat, &resumed, cost, stats.version.as_deref()));
    context::complete(&mut stream.chat, turn, stats, offset, ok);
    stream.save();
    let mut done = json!({"chatId":reservation.id,"type":"done","ok":ok && !stream.failed});
    if let Some(cost) = cost {
        done["costUsd"] = json!(cost);
    }
    done
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;
    use crate::{Core, Desktop};
    use std::{path::PathBuf, sync::atomic::AtomicBool};

    #[derive(Default)]
    struct Capture {
        events: parking_lot::Mutex<Vec<Value>>,
    }
    impl Desktop for Capture {
        fn emit(&self, event: Value) {
            self.events.lock().push(event);
        }
    }

    fn fixture() -> (
        tempfile::TempDir,
        PathBuf,
        Reservation,
        Arc<Capture>,
        Value,
        context::Turn,
    ) {
        let dir = tempfile::tempdir().unwrap();
        let project = dir.path().join("project");
        std::fs::create_dir(&project).unwrap();
        let capture = Arc::new(Capture::default());
        let core = Core::with_desktop(dir.path().join("profile"), capture.clone());
        let p = project.to_str().unwrap();
        let project = PathBuf::from(core.store.add_project(p).unwrap()["path"].as_str().unwrap());
        let p = project.to_str().unwrap();
        let mut chat = core
            .store
            .create_chat(p, &json!({"agent":"claude"}))
            .unwrap();
        let turn = context::prepare(
            &chat,
            "Hello",
            p,
            "acceptEdits",
            "Stegprompt".into(),
            "",
            &Value::Null,
        )
        .unwrap();
        chat["messages"] = json!([message("user", "Hello")]);
        core.store.save_chat(p, &mut chat).unwrap();
        let stop = Arc::new(AtomicBool::new(false));
        let id = string(&chat["id"]).to_owned();
        core.chat.runs.lock().insert(id.clone(), stop.clone());
        (
            dir,
            project,
            Reservation { core, id, stop },
            capture,
            chat,
            turn,
        )
    }

    #[test]
    fn fake_cli_streams_messages_records_stdin_and_reports_cost() {
        let (_dir, project, reservation, capture, chat, turn) = fixture();
        let mut cmd = Command::new("/bin/sh");
        cmd.current_dir(&project).args(["-c", r#"
cat > prompt
printf '%s\n' '{"type":"system","subtype":"init","session_id":"abc"}' '{"type":"assistant","message":{"content":[{"type":"tool_use","name":"Read","input":{"file_path":"/p/README.md"}},{"type":"text","text":"Klart!"}]}}'
printf '%s' '{"type":"result","subtype":"success","total_cost_usd":0.0123}'
"#]);
        let p = project.to_str().unwrap();
        let done = run(&reservation, p, chat, turn, None, cmd, "Hello".into());
        assert_eq!(done["ok"], true);
        assert_eq!(done["costUsd"], 0.0123);
        assert_eq!(
            std::fs::read_to_string(project.join("prompt")).unwrap(),
            "Hello"
        );
        let saved = reservation
            .core
            .store
            .get_chat(p, &reservation.id)
            .unwrap()
            .unwrap();
        assert_eq!(saved["sessionId"], "abc");
        assert_eq!(saved["costUsd"], 0.0123);
        assert_eq!(
            reservation.core.store.list_chats(p).unwrap()[0]["costUsd"],
            0.0123
        );
        let roles: Vec<_> = values(&saved["messages"])
            .iter()
            .map(|m| string(&m["role"]))
            .collect();
        assert_eq!(roles, ["user", "tool", "assistant"]);
        let events = capture.events.lock();
        assert_eq!(
            events
                .iter()
                .map(|e| string(&e["type"]))
                .collect::<Vec<_>>(),
            ["start", "message", "message"]
        );
    }

    #[test]
    fn a_question_at_the_end_of_a_turn_waits_in_the_inbox() {
        let (_dir, project, reservation, _capture, chat, turn) = fixture();
        let p = project.to_str().unwrap();
        let core = reservation.core.clone();
        assert_eq!(
            inbox::list(&core, p).unwrap()["replies"],
            json!([]),
            "a running chat has nothing to read"
        );
        thread::sleep(Duration::from_millis(3));
        let mut cmd = Command::new("/bin/sh");
        cmd.args(["-c", r#"
printf '%s\n' '{"type":"assistant","message":{"content":"Two ways.\n[[ask]]\nWhich?\n- A\n- B\n[[/ask]]"}}' '{"type":"result","subtype":"success"}'
"#]);
        let done = run(&reservation, p, chat, turn, None, cmd, "".into());
        assert_eq!(done["ok"], true, "{done}");
        drop(reservation);
        let reply = inbox::list(&core, p).unwrap()["replies"][0].clone();
        assert_eq!(reply["question"], "Which?");
        assert_eq!(reply["options"], json!(["A", "B"]));
        assert_eq!(reply["text"], "Two ways.");
    }

    #[test]
    fn cost_adds_up_over_turns_without_counting_a_resumed_session_twice() {
        let (_dir, project, reservation, _capture, mut chat, _) = fixture();
        let p = project.to_str().unwrap();
        let mut turn = |version: &str, session: &str, totals: &[f64], sum: f64| {
            let prepared =
                context::prepare(&chat, "Next", p, "plan", "".into(), "", &Value::Null).unwrap();
            let mut lines = vec![
                json!({"type":"system","subtype":"init","session_id":session,"claude_code_version":version}),
            ];
            lines.extend(
                totals
                    .iter()
                    .map(|t| json!({"type":"result","subtype":"success","total_cost_usd":t})),
            );
            let output = lines.iter().map(|l| format!("{l}\n")).collect::<String>();
            let mut cmd = Command::new("/bin/sh");
            cmd.args(["-c", "printf '%s' \"$1\"", "sh", &output]);
            let done = run(
                &reservation,
                p,
                chat.clone(),
                prepared,
                None,
                cmd,
                "".into(),
            );
            chat = reservation
                .core
                .store
                .get_chat(p, &reservation.id)
                .unwrap()
                .unwrap();
            let saved = chat["costUsd"].as_f64().unwrap_or(-1.0);
            assert!((saved - sum).abs() < 1e-9, "{saved} is not {sum}");
            done["costUsd"].as_f64()
        };
        // Resumed totals are per call before 2.1.277 and cover the whole session from then on.
        assert_eq!(turn("2.1.276", "a", &[1.0], 1.0), Some(1.0));
        assert_eq!(turn("2.1.276", "a", &[2.0], 3.0), Some(2.0));
        assert_eq!(turn("2.1.277", "b", &[1.0, 1.5], 4.5), Some(1.5));
        assert_eq!(turn("2.1.277", "b", &[2.0, 0.0], 5.0), Some(0.5));
        assert_eq!(turn("2.1.277", "b", &[], 5.0), None);
        assert_eq!(turn("2.2.0", "b", &[2.5], 5.5), Some(0.5));
        // A total below the last one means the session's totals were not restored.
        assert_eq!(turn("2.2.0", "b", &[0.5], 6.0), Some(0.5));
    }

    #[test]
    fn persistence_failure_emits_one_error_and_fails_the_run() {
        let (dir, project, reservation, capture, chat, turn) = fixture();
        let p = project.to_str().unwrap();
        let chats = dir.path().join("profile").join("chats");
        std::fs::rename(&chats, dir.path().join("unavailable")).unwrap();
        let mut cmd = Command::new("/bin/sh");
        cmd.args(["-c", r#"
printf '%s\n' '{"type":"system","subtype":"init","session_id":"abc"}' '{"type":"assistant","message":{"content":"Ready."}}' '{"type":"result","subtype":"success"}'
"#]);
        let done = run(&reservation, p, chat, turn, None, cmd, "".into());
        assert_eq!(done["ok"], false);
        let events = capture.events.lock();
        let errors = events
            .iter()
            .filter(|e| e["type"] == "error")
            .collect::<Vec<_>>();
        assert_eq!(errors.len(), 1);
        assert!(string(&errors[0]["text"]).starts_with("Could not save chat:"));
    }

    #[test]
    fn subprocess_stderr_and_cancellation_reach_chat_history() {
        let (_dir, project, reservation, capture, chat, turn) = fixture();
        let mut cmd = Command::new("/bin/sh");
        cmd.args(["-c", "echo 'not logged in' >&2; exit 3"]);
        let p = project.to_str().unwrap();
        let done = run(&reservation, p, chat, turn, None, cmd, "Hello".into());
        assert_eq!(done["ok"], false);
        assert!(
            capture
                .events
                .lock()
                .iter()
                .any(|e| e["text"] == "Claude Code exited with code 3: not logged in")
        );
        capture.events.lock().clear();
        let chat = reservation
            .core
            .store
            .get_chat(p, &reservation.id)
            .unwrap()
            .unwrap();
        let turn = context::prepare(
            &chat,
            "Again",
            p,
            "acceptEdits",
            "".into(),
            "",
            &Value::Null,
        )
        .unwrap();
        let mut cmd = Command::new("/bin/sh");
        cmd.args(["-c", "echo 'arbetar'; sleep 30"]);
        let stop = reservation.stop.clone();
        let observe = capture.clone();
        let killer = thread::spawn(move || {
            for _ in 0..100 {
                if observe.events.lock().iter().any(|e| e["type"] == "delta") {
                    break;
                }
                thread::sleep(Duration::from_millis(10));
            }
            stop.store(true, Ordering::Relaxed);
        });
        let done = run(&reservation, p, chat, turn, None, cmd, "Again".into());
        killer.join().unwrap();
        assert_eq!(done["ok"], false);
        let saved = reservation
            .core
            .store
            .get_chat(p, &reservation.id)
            .unwrap()
            .unwrap();
        let messages = values(&saved["messages"]);
        assert_eq!(messages[messages.len() - 2]["text"], "arbetar");
        assert_eq!(messages[messages.len() - 1]["text"], "The run was stopped.");
    }
}
