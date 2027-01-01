#![cfg(unix)]
use agentide::{Core, Desktop};
use anyhow::Result;
use serde_json::{Value, json};
use std::{fs, os::unix::fs::PermissionsExt, process::Command, sync::Arc};

struct LocalApproval;
impl Desktop for LocalApproval {
    fn confirm(&self, message: &str, detail: &str) -> bool {
        message == "Approve Factory checks locally?" && detail.contains("test = node -v")
    }
}

#[test]
fn factory_runs_plan_build_and_verify_then_invalidates_stale_evidence() -> Result<()> {
    if std::env::var_os("AGENTIDE_FACTORY_CHILD").is_none() {
        let sandbox = tempfile::tempdir()?;
        let cli = sandbox.path().join("codex");
        fs::write(
            &cli,
            r#"#!/bin/sh
set -eu
request=$(/bin/cat)
case "$*" in *"--sandbox read-only"*) ;; *) exit 5;; esac
echo '{"type":"thread.started","thread_id":"fixture"}'
case "$request" in
  *"Implement the approved plan."*)
    printf '%s\n' '{"type":"item.completed","item":{"type":"agent_message","text":"\u0060\u0060\u0060json\n{\"edits\":[{\"path\":\"renderer/style.css\",\"before\":\"blue\",\"after\":\"green\"}]}\n\u0060\u0060\u0060"}}' ;;
  *"A person said no: Use red"*)
    printf '%s\n' '{"type":"item.completed","item":{"type":"agent_message","text":"\u0060\u0060\u0060json\n{\"edits\":[{\"path\":\"renderer/style.css\",\"before\":\"green\",\"after\":\"red\"}]}\n\u0060\u0060\u0060"}}' ;;
  *) echo '{"type":"item.completed","item":{"type":"agent_message","text":"Plan: edit the theme."}}' ;;
esac
echo '{"type":"turn.completed"}'
"#,
        )?;
        fs::set_permissions(&cli, fs::Permissions::from_mode(0o700))?;
        let paths = std::env::join_paths(std::iter::once(sandbox.path().to_owned()).chain(
            std::env::split_paths(&std::env::var_os("PATH").unwrap_or_default()),
        ))?;
        let status = Command::new(std::env::current_exe()?)
            .args([
                "--exact",
                "factory_runs_plan_build_and_verify_then_invalidates_stale_evidence",
                "--nocapture",
            ])
            .env("AGENTIDE_FACTORY_CHILD", &cli)
            .env("PATH", paths)
            .status()?;
        assert!(status.success());
        return Ok(());
    }
    assert_eq!(
        agentide::chat::binary("codex").unwrap(),
        std::path::PathBuf::from(std::env::var_os("AGENTIDE_FACTORY_CHILD").unwrap())
    );
    let tmp = tempfile::tempdir()?;
    let dir = tmp.path().join("Demo");
    fs::create_dir_all(dir.join("renderer"))?;
    let css = dir.join("renderer/style.css");
    fs::write(&css, "blue")?;
    fs::write(
        dir.join("package.json"),
        r#"{"scripts":{"test":"node -v","smoke":"node -v"}}"#,
    )?;
    let p = dir.to_str().unwrap();
    let core = Core::with_desktop(tmp.path().join("profile"), Arc::new(LocalApproval));
    core.store.add_project(p)?;
    let config = core.dispatch("getFactory", &[json!(p)])?["config"].clone();
    assert!(!dir.join(".agentide").exists());
    let activated = core.dispatch("activateFactory", &[json!(p), config])?;
    assert_eq!(activated["active"], true);
    let chat = core.dispatch("createChat", &[json!(p), json!({"agent":"codex"})])?;
    let id = &chat["id"];
    let contract = json!({"goal":"Update theme","scope":["renderer/**"],"protected":[],"done_when":[{"check":"unit"}]});
    core.dispatch(
        "factoryAction",
        &[json!(p), id.clone(), json!("contract"), contract],
    )?;
    let report = || -> Result<Value> { core.dispatch("factoryReport", &[json!(p), id.clone()]) };
    let verified = report()?;
    assert_eq!(verified["decision"]["ready"], true, "{verified}");
    assert_eq!(fs::read_to_string(&css)?, "green");
    fs::write(&css, "red")?;
    assert_eq!(report()?["decision"]["ready"], false);

    // A person says no, Build gets the reason, and the new change needs a new yes.
    fs::write(&css, "blue")?;
    let chat = core.dispatch("createChat", &[json!(p), json!({"agent":"codex"})])?;
    let id = &chat["id"];
    let act = |action: &str, data: Value| {
        core.dispatch(
            "factoryAction",
            &[json!(p), id.clone(), json!(action), data],
        )
    };
    let report = || -> Result<Value> { core.dispatch("factoryReport", &[json!(p), id.clone()]) };
    act(
        "contract",
        json!({"goal":"Update theme","scope":["renderer/**"],"protected":[],"done_when":["Looks right",{"check":"unit"}]}),
    )?;
    let first = report()?;
    assert_eq!(first["next"], "human", "{first}");
    let version = &first["run"]["version"];
    assert!(act("reject", json!({"version":"stale","feedback":"Use red"})).is_err());
    assert!(act("reject", json!({"version":version,"feedback":""})).is_err());
    assert_eq!(fs::read_to_string(&css)?, "green");
    act("reject", json!({"version":version,"feedback":"Use red"}))?;
    assert_eq!(fs::read_to_string(&css)?, "red");
    let second = report()?;
    assert_eq!(second["next"], "human", "{second}");
    assert!(act("human", json!({"version":version})).is_err());
    act("human", json!({"version":second["run"]["version"]}))?;
    assert_eq!(report()?["decision"]["ready"], true);
    Ok(())
}
