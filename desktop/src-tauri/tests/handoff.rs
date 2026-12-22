#![cfg(unix)]
use agentide::{Core, Desktop};
use anyhow::Result;
use serde_json::{Value, json};
use std::{
    fs,
    os::unix::fs::PermissionsExt,
    process::Command,
    sync::{Arc, mpsc},
    time::Duration,
};

struct Events(mpsc::Sender<Value>);
impl Desktop for Events {
    fn emit(&self, v: Value) {
        self.0.send(v).unwrap();
    }
}

#[test]
fn two_handoffs_and_an_interrupted_third() -> Result<()> {
    // Only the child test process gets the fixture PATH. No parent environment mutation.
    if std::env::var_os("AGENTIDE_HANDOFF_CHILD").is_none() {
        let sandbox = tempfile::tempdir()?;
        let cli = sandbox.path().join("codex");
        fs::write(
            &cli,
            r#"#!/bin/sh
set -eu
/bin/cat > last-prompt
case "$*" in *resume*) exit 7;; esac
echo '{"type":"thread.started","thread_id":"simulated"}'
if [ -f interrupt ]; then
    echo waiting > started
    /bin/sleep 60
fi
echo '{"type":"item.completed","item":{"type":"agent_message","text":"Still pending approval."}}'
echo '{"type":"turn.completed","usage":{"input_tokens":10,"output_tokens":5}}'
"#,
        )?;
        fs::set_permissions(&cli, fs::Permissions::from_mode(0o700))?;
        let status = Command::new(std::env::current_exe()?)
            .args([
                "--exact",
                "two_handoffs_and_an_interrupted_third",
                "--nocapture",
            ])
            .env("AGENTIDE_HANDOFF_CHILD", &cli)
            .env("PATH", sandbox.path())
            .status()?;
        assert!(status.success());
        return Ok(());
    }
    let cli = std::env::var_os("AGENTIDE_HANDOFF_CHILD").unwrap();
    assert_eq!(
        agentide::chat::binary("codex").unwrap(),
        std::path::PathBuf::from(cli)
    );
    let tmp = tempfile::tempdir()?;
    let dir = tmp.path().join("project");
    fs::create_dir(&dir)?;
    let project = dir.to_str().unwrap();
    let (tx, rx) = mpsc::channel();
    let core = Core::with_desktop(tmp.path().join("profile"), Arc::new(Events(tx)));
    core.store.add_project(project)?;
    let chat = core.store.create_chat(project, &json!({"agent":"codex"}))?;
    let id = chat["id"].as_str().unwrap();
    let wait = || -> Result<Value> {
        loop {
            let event = rx.recv_timeout(Duration::from_secs(8))?;
            if event["type"] == "done" {
                return Ok(event);
            }
        }
    };
    for (i, text) in [
        "Use blue",
        "Correction: use green",
        "Keep the decision pending",
    ]
    .iter()
    .enumerate()
    {
        if i > 0 {
            core.dispatch("handoffChat", &[json!(project), json!(id)])?;
        }
        let start = core.dispatch("sendMessage", &[json!(project), json!(id), json!(text)])?;
        assert_eq!(start["ok"], true, "{start}");
        let done = wait()?;
        assert_eq!(done["ok"], true, "{done}");
        let saved = core.store.get_chat(project, id)?.unwrap();
        assert_eq!(saved["context"]["session"], i + 1);
        assert_eq!(saved["messages"].as_array().unwrap().len(), (i + 1) * 2);
    }
    let prompt = fs::read_to_string(dir.join("last-prompt"))?;
    assert!(
        prompt.contains("Correction: use green") && prompt.contains("Still pending approval."),
        "{prompt}"
    );
    core.dispatch("handoffChat", &[json!(project), json!(id)])?;
    let before = core.store.get_chat(project, id)?.unwrap();
    fs::write(dir.join("interrupt"), "")?;
    let start = core.dispatch("sendMessage", &[json!(project), json!(id), json!("Wait")])?;
    assert_eq!(start["ok"], true);
    for _ in 0..250 {
        if dir.join("started").exists() {
            break;
        }
        std::thread::sleep(Duration::from_millis(10));
    }
    assert!(dir.join("started").exists());
    core.dispatch("stopChat", &[json!(id)])?;
    assert_eq!(wait()?["ok"], false);
    let after = core.store.get_chat(project, id)?.unwrap();
    assert_eq!(after["context"]["handoff"], before["context"]["handoff"]);
    assert!(!core.chat.is_running(id));
    Ok(())
}
