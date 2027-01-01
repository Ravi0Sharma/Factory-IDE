#![cfg(unix)]
use agentide::{Core, Desktop};
use anyhow::Result;
use serde_json::{Value, json};
use std::{fs, os::unix::fs::PermissionsExt, process::Command, sync::Arc};

struct LocalApproval(std::path::PathBuf);
impl Desktop for LocalApproval {
    fn confirm(&self, message: &str, detail: &str) -> bool {
        message == "Approve Factory checks locally?" && detail.contains("test = node -v")
    }
    fn markdown(&self) -> Vec<std::path::PathBuf> {
        vec![self.0.clone()]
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
printf '%s\n=====\n' "$request" >> "$(dirname "$0")/requests"
# Plan may only read. Everyone else gets real tools, in a folder that is not the project.
case "$request" in
  *"Plan the approved task."*) case "$*" in *"--sandbox read-only"*) ;; *) exit 5;; esac ;;
  *) case "$*" in *"--sandbox workspace-write"*) ;; *) exit 5;; esac ;;
esac
case "$PWD" in */Demo) exit 8;; esac
echo '{"type":"thread.started","thread_id":"fixture"}'
case "$request" in
  *"Implement the approved plan."*)
    printf green > renderer/style.css
    printf outside > notes.txt
    printf 'It is green.' > "$AGENTIDE_PROOF/result.txt"
    echo '{"type":"item.completed","item":{"type":"agent_message","text":"Changed the colour."}}' ;;
  *"Role: "*)
    case "$*" in *resume*) exit 6;; esac
    printf broken > renderer/style.css
    case "$request" in
      *"Role: Security."*"You check security and nothing else."*|*"You check security and nothing else."*"Role: Security."*) said='No secrets here.' ;;
      *"Role: Reviewer."*) said='Criteria met.' ;;
      *) exit 7 ;;
    esac
    printf '{"type":"item.completed","item":{"type":"agent_message","text":"%s\\n[[approved]]"}}\n' "$said" ;;
  *"A person said no: Use red"*)
    printf red > renderer/style.css
    printf 'a{}' > renderer/login.css
    echo '{"type":"item.completed","item":{"type":"agent_message","text":"Now it is red."}}' ;;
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
    let git = |args: &[&str]| -> Result<String> {
        let out = Command::new("git")
            .arg("-C")
            .arg(&dir)
            .args(args)
            .output()?;
        assert!(out.status.success(), "{args:?} {out:?}");
        Ok(String::from_utf8(out.stdout)?.trim().to_owned())
    };
    git(&["init", "-q", "-b", "main"])?;
    for (k, v) in [
        ("user.name", "Tester"),
        ("user.email", "tester@example.com"),
        ("commit.gpgsign", "false"),
    ] {
        git(&["config", k, v])?;
    }
    let p = dir.to_str().unwrap();
    let core = Core::with_desktop(
        tmp.path().join("profile"),
        Arc::new(LocalApproval(tmp.path().join("skill.md"))),
    );
    core.store.add_project(p)?;
    let mut config = core.dispatch("getFactory", &[json!(p)])?["config"].clone();
    config["lines"].as_array_mut().unwrap().push(
        json!({"name":"Sign-in style","risk":"low","paths":["renderer/login.css"],"required":[]}),
    );
    assert!(!dir.join(".agentide").exists());
    let activated = core.dispatch("activateFactory", &[json!(p), config])?;
    assert_eq!(activated["active"], true);
    git(&["add", "-A"])?;
    git(&["commit", "-q", "-m", "Start"])?;
    let chat = core.dispatch("createChat", &[json!(p), json!({"agent":"codex"})])?;
    let id = &chat["id"];
    let contract = json!({"goal":"Update theme","scope":["renderer/**"],"protected":[],"done_when":[{"check":"unit"}]});
    core.dispatch(
        "factoryAction",
        &[json!(p), id.clone(), json!("contract"), contract],
    )?;
    let report = || -> Result<Value> { core.dispatch("factoryReport", &[json!(p), id.clone()]) };
    // Checked, and waiting for a yes. Until then the project is as it was.
    let verified = report()?;
    assert_eq!(verified["next"], "land", "{verified}");
    assert_eq!(verified["edits"][0]["value"], "green");
    assert_eq!(verified["putBack"], json!(["notes.txt"]));
    assert_eq!(fs::read_to_string(&css)?, "blue");
    let proof = &verified["proof"][0];
    assert_eq!(
        (&proof["name"], &proof["from"]),
        (&json!("result.txt"), &json!("build"))
    );
    let opened = core.dispatch("runProof", &[json!(p), id.clone(), proof["file"].clone()])?;
    assert_eq!(opened["text"], "It is green.");
    let land = |id: &Value, version: &Value| {
        core.dispatch(
            "factoryAction",
            &[
                json!(p),
                id.clone(),
                json!("land"),
                json!({"version":version}),
            ],
        )
    };
    assert!(land(id, &json!("stale")).is_err());
    assert_eq!(fs::read_to_string(&css)?, "blue");
    land(id, &verified["run"]["version"])?;
    assert_eq!(fs::read_to_string(&css)?, "green");
    assert!(!dir.join("notes.txt").exists());
    assert_eq!(git(&["log", "-1", "--format=%B"])?, "Update theme");
    assert_eq!(git(&["status", "--porcelain"])?, "");
    let ready = report()?;
    assert_eq!(ready["decision"]["ready"], true, "{ready}");
    assert_eq!(ready["landed"]["commit"], git(&["rev-parse", "HEAD"])?);
    assert_eq!(ready["landed"]["branch"], "main");
    let row = |id: &Value| -> Result<Value> {
        let list = core.dispatch("listRuns", &[json!(p)])?;
        let run = list["runs"].as_array().unwrap().iter();
        Ok(run.clone().find(|r| r["chatId"] == *id).unwrap().clone())
    };
    assert_eq!(row(id)?["used"], json!([]));
    assert_eq!(row(id)?["outcome"]["reason"], "Committed today.");

    // One approved note, one skill in the project and one that only Plan gets from the library.
    core.dispatch("autoMemory", &[json!(p), json!(true)])?;
    let note = core.dispatch(
        "saveMemory",
        &[json!(p), json!("Decision"), json!("The theme is flat")],
    )?;
    let lake = |action: &str, v: Value| core.dispatch("lake", &[json!(p), json!(action), v]);
    let noted = lake("list", Value::Null)?["items"][0]["version"].clone();
    lake(
        "review",
        json!({"name":note,"version":noted,"owner":"Tester","status":"approved"}),
    )?;
    let mut hashes = vec![];
    for (name, station) in [("Colors", "project"), ("Small steps", "plan")] {
        fs::write(
            tmp.path().join("skill.md"),
            format!("---\nname: {name}\ndescription: About {name}\n---\n\nText"),
        )?;
        let call = |m: &str, v: Value| core.dispatch(m, &[json!(p), json!("codex"), v]);
        call("uploadSkills", Value::Null)?;
        let d = call("skillReviews", Value::Null)?["drafts"][0].clone();
        call(
            "reviewSkill",
            json!({"action":"approve","id":d["id"],"hash":d["hash"],"previous":d["previous"],"station":station,"consent":true}),
        )?;
        hashes.push(d["hash"].as_str().unwrap()[..12].to_owned());
    }

    // A person says no, Build gets the reason, and the new change needs a new yes.
    fs::write(&css, "blue")?;
    git(&["add", "-A"])?;
    git(&["commit", "-q", "-m", "Blue again"])?;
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
    assert_eq!(first["run"]["review"]["roles"][0]["id"], "reviewer");
    assert!(
        act(
            "role",
            json!({"version":first["run"]["version"],"role":"security"})
        )
        .is_err()
    );
    let version = &first["run"]["version"];
    assert!(act("reject", json!({"version":"stale","feedback":"Use red"})).is_err());
    assert!(act("reject", json!({"version":version,"feedback":""})).is_err());
    assert_eq!(first["edits"][0]["value"], "green");
    act("reject", json!({"version":version,"feedback":"Use red"}))?;
    let second = report()?;
    assert_eq!(second["edits"][1]["value"], "red", "{second}");
    assert_eq!(second["next"], "human", "{second}");
    assert!(act("human", json!({"version":version})).is_err());

    // The new file looks like sign-in, so Security is suggested. It looks only when asked.
    let (version, run) = (&second["run"]["version"], &second["run"]);
    assert_eq!(run["assessment"]["suggested"][0]["id"], "security", "{run}");
    assert_eq!(run["review"]["roles"].as_array().unwrap().len(), 1);
    act("role", json!({"version":version,"role":"security"}))?;
    let second = report()?;
    assert_eq!(second["next"], "human", "{second}");
    let roles = second["run"]["review"]["roles"].as_array().unwrap();
    assert_eq!(roles.len(), 2);
    assert!(
        roles[1]["feedback"]
            .as_str()
            .unwrap()
            .contains("No secrets here.")
    );
    assert!(roles[1]["tokens"].as_u64().unwrap() > 0);
    assert!(
        second["run"]["reviewTokens"].as_u64()
            > second["run"]["review"]["roles"][1]["tokens"].as_u64()
    );
    // Saying yes to the change also puts it in the project, without what the reviewers did to their copies.
    assert_eq!(fs::read_to_string(&css)?, "blue");
    act("human", json!({"version":second["run"]["version"]}))?;
    assert_eq!(report()?["decision"]["ready"], true);
    assert_eq!(fs::read_to_string(&css)?, "red");
    assert!(dir.join("renderer/login.css").is_file());
    assert_eq!(git(&["status", "--porcelain"])?, "");

    // Build and its repair start new sessions, so they hear about the skill and the note too.
    let log = std::path::PathBuf::from(std::env::var_os("AGENTIDE_FACTORY_CHILD").unwrap())
        .with_file_name("requests");
    let all = fs::read_to_string(&log)?;
    for text in ["Implement the approved plan.", "A person said no: Use red"] {
        let request = all.split("=====").filter(|r| r.contains(text)).last();
        let request = request.unwrap();
        assert!(request.contains(".agents/skills/colors.md"), "{request}");
        assert!(request.contains("The theme is flat"), "{request}");
    }

    // What the agent was given is on the run once, and the no became one lesson.
    let listed = row(id)?;
    assert_eq!(
        listed["used"],
        json!([
            {"kind":"note","name":note,"version":noted},
            {"kind":"skill","name":"Colors","version":hashes[0]},
            {"kind":"skill","name":"Small steps","version":hashes[1]},
        ])
    );
    assert_eq!(
        (&listed["rejected"], &listed["reopened"]),
        (&json!(1), &json!(0))
    );
    let lessons = || -> Result<Vec<String>> {
        let list = lake("list", Value::Null)?;
        let texts = list["items"].as_array().unwrap().iter();
        Ok(texts
            .map(|item| item["text"].as_str().unwrap().to_owned())
            .filter(|text| text.contains("type: lesson"))
            .collect())
    };
    assert_eq!(lessons()?.len(), 1);
    for text in ["Use red", "Now it is red."] {
        assert!(lessons()?[0].contains(text), "{:?}", lessons()?);
    }

    // The next run on the same file hears about it, in the same words in every station.
    let before = fs::read_to_string(&log)?;
    assert!(!before.contains("Earlier runs in this project"));
    fs::write(&css, "blue")?;
    let chat = core.dispatch("createChat", &[json!(p), json!({"agent":"codex"})])?;
    core.dispatch(
        "factoryAction",
        &[json!(p), chat["id"].clone(), json!("contract"), json!({"goal":"Update theme","scope":["renderer/**"],"protected":[],"done_when":[{"check":"unit"}]})],
    )?;
    let waiting = row(&chat["id"])?;
    assert_eq!(waiting["state"], "needs_you", "{waiting}");
    assert_eq!(waiting["ask"]["kind"], "land", "{waiting}");
    // The file had a change of the user's own, so the two are not mixed in one commit.
    let report = core.dispatch("factoryReport", &[json!(p), chat["id"].clone()])?;
    let commit = git(&["rev-parse", "HEAD"])?;
    land(&chat["id"], &report["run"]["version"])?;
    let landed = row(&chat["id"])?;
    assert_eq!(landed["state"], "ready");
    let note = landed["landed"]["note"].as_str().unwrap();
    assert!(note.contains("uncommitted changes"), "{note}");
    assert_eq!(git(&["rev-parse", "HEAD"])?, commit);
    let all = fs::read_to_string(&log)?;
    let sections = all
        .lines()
        .skip_while(|line| !line.starts_with("Earlier runs in this project"))
        .filter(|line| line.starts_with("- Goal: "))
        .collect::<Vec<_>>();
    assert_eq!(sections.len(), 2, "{sections:?}");
    assert_eq!(sections[0], sections[1]);
    let told = "Files: renderer/login.css, renderer/style.css | Sent back by a person: Use red";
    assert!(sections[0].contains(told), "{sections:?}");
    assert_eq!(lessons()?.len(), 1);
    Ok(())
}
