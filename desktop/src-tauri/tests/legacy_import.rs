#![cfg(feature = "desktop")]
use agentide::Core;
use anyhow::Result;
use serde_json::{Value, json};
use sha1::Digest;
use std::{fs, process::Command};

#[test]
fn legacy_profile_import_preserves_chat_identity_and_history() -> Result<()> {
    let temp = tempfile::tempdir()?;
    let old = temp.path().join("old");
    let new = temp.path().join("new");
    let project = temp.path().join("Öppen mapp");
    fs::create_dir(&project)?;
    let p = project.to_str().unwrap();
    let id = "1b11939f-35d3-4b87-a14d-cdcfb7529a86";
    let chats = old
        .join("chats")
        .join(format!("{:x}", sha1::Sha1::digest(p)));
    fs::create_dir_all(&chats)?;
    let ide = json!({
        "projects": [{"path": p, "name": "Öppen mapp", "lastOpened": "2026-01-01T00:00:00.000Z"}],
        "settings": {"lastProject": p, "defaultAgent": "claude", "permissionMode": "acceptEdits"}
    });
    fs::write(old.join("ide.json"), serde_json::to_vec_pretty(&ide)?)?;
    let chat = json!({
        "id": id, "title": "Väntar", "autoTitle": false, "agent": "codex", "stepId": null,
        "sessionId": "old-session", "messages": [{"role": "user", "text": "Färg?"}],
        "createdAt": "2026-01-01T00:00:00.000Z", "updatedAt": "2026-01-01T00:00:00.000Z",
        "beanId": "sample-1234", "contextHash": "old-context", "future": {"x": 1}
    });
    let file = chats.join(format!("{id}.json"));
    fs::write(&file, serde_json::to_vec_pretty(&chat)?)?;
    let original = fs::read(&file)?;
    let import = Command::new(env!("CARGO_BIN_EXE_agentide"))
        .env("AGENTIDE_USER_DATA", &new)
        .arg("--import-profile")
        .arg(&old)
        .status()?;
    assert!(import.success());
    let core = Core::new(new);
    core.store.rename_chat(p, id, "Nytt namn")?;
    let copy: Value = core.store.get_chat(p, id)?.unwrap();
    assert_eq!(copy["title"], "Nytt namn");
    assert_eq!(copy["beadId"], "sample-1234");
    for key in [
        "id",
        "agent",
        "messages",
        "sessionId",
        "contextHash",
        "future",
    ] {
        assert_eq!(copy[key], chat[key], "{key}");
    }
    assert_eq!(fs::read(&file)?, original);
    Ok(())
}
