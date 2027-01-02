use agentide::{Core, Desktop, store};
use anyhow::Result;
use serde_json::{Value, json};
use std::{
    fs,
    path::{Path, PathBuf},
    sync::Arc,
};

struct Fixture(PathBuf);
impl Desktop for Fixture {
    fn markdown(&self) -> Vec<PathBuf> {
        vec![self.0.clone(), self.0.clone()]
    }
}

#[test]
fn recorded_reference_corpus() -> Result<()> {
    let dir = tempfile::tempdir()?;
    let root = dir.path().to_str().unwrap();
    let project = dir.path().join("Projekt Ö");
    fs::create_dir(&project)?;
    let file = dir.path().join("review.md");
    fs::write(
        &file,
        "---\nname: Test på svenska\nversion: 1\nlicense: MIT\n---\nCheck with npm and [script](test.py).",
    )?;
    let core = Core::with_desktop(dir.path().join("profile"), Arc::new(Fixture(file)));
    core.store.add_project(project.to_str().unwrap())?;
    let cases: Vec<Value> =
        serde_json::from_str(&include_str!("reference.json").replace("$ROOT", root))?;
    assert_eq!(cases.len(), 32);
    let mut differences = Vec::new();
    for case in &cases {
        let method = case["method"].as_str().unwrap();
        let result = core
            .dispatch(method, case["args"].as_array().unwrap())
            .unwrap_or_else(|e| json!({"error":e.to_string()}));
        if result != case["result"] {
            differences.push(format!("{method} expected {} got {result}", case["result"]));
        }
    }
    assert!(
        differences.is_empty(),
        "{} differences in {} cases\n{}",
        differences.len(),
        cases.len(),
        differences.join("\n")
    );
    Ok(())
}

#[test]
fn every_bridge_method_has_a_route() {
    let pattern = regex::Regex::new("'([a-zA-Z]+)'").unwrap();
    let names = |src: &str| {
        pattern
            .captures_iter(
                src.split_once(" = [")
                    .unwrap()
                    .1
                    .split_once("];")
                    .unwrap()
                    .0,
            )
            .map(|c| c[1].to_owned())
            .collect::<Vec<_>>()
    };
    let bridge = names(include_str!("../../renderer/tauri.js"));
    let unique = bridge.iter().collect::<std::collections::HashSet<_>>();
    assert_eq!(
        unique.len(),
        bridge.len(),
        "a method is listed twice in desktop/renderer/tauri.js"
    );
    let routes = include_str!("../src/lib.rs");
    for method in &bridge {
        assert!(
            routes.contains(&format!("\"{method}\"")),
            "`{method}` is in the bridge but has no route. Add one in desktop/src-tauri/src/lib.rs, or remove it from `methods` in desktop/renderer/tauri.js."
        );
    }

    // Everything the window and the pages call has to be in the bridge. Also finds call(x ? 'a' : 'b').
    let calls =
        regex::Regex::new(r"\bcall(?:<[^(]*>)?\(\s*(?:\w+ \? '([a-zA-Z]+)' : )?'([a-zA-Z]+)'")
            .unwrap();
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
    let mut folders = vec![
        root.join("desktop/renderer"),
        root.join("factory-overview/src"),
    ];
    let mut found = 0;
    let mut missing = vec![];
    while let Some(folder) = folders.pop() {
        for entry in fs::read_dir(folder).unwrap() {
            let path = entry.unwrap().path();
            let file = path.strip_prefix(&root).unwrap().display().to_string();
            if path.is_dir() {
                // The built pages are a copy of factory-overview/src.
                if file != "desktop/renderer/factory-overview" {
                    folders.push(path);
                }
                continue;
            }
            if file.contains(".test.") || ![".js", ".ts", ".tsx"].iter().any(|e| file.ends_with(e))
            {
                continue;
            }
            for call in calls.captures_iter(&fs::read_to_string(&path).unwrap()) {
                for method in call.iter().skip(1).flatten().map(|m| m.as_str()) {
                    found += 1;
                    if !unique.contains(&method.to_owned()) {
                        missing.push(format!("`{method}` is called in {file}"));
                    }
                }
            }
        }
    }
    assert!(found > 0, "found no calls, so this test checks nothing");
    assert!(
        missing.is_empty(),
        "Not in the bridge: {}. Fix the name, or add it to `methods` in desktop/renderer/tauri.js and as a route in desktop/src-tauri/src/lib.rs.",
        missing.join(", ")
    );
}

#[test]
fn profiles_survive_restart_and_corrupt_files_are_never_replaced() -> Result<()> {
    let tmp = tempfile::tempdir()?;
    let p = tmp.path().to_str().unwrap();
    let profile = tmp.path().join("profile");
    let core = Core::new(profile.clone());
    assert!(core.dispatch("listChats", &[json!(p)]).is_err());
    core.store.add_project(p)?;
    let mut chat = core
        .store
        .create_chat(p, &json!({"agent":"codex","stepId":"plan"}))?;
    let id = chat["id"].as_str().unwrap().to_string();
    chat.as_object_mut().unwrap().remove("beadId");
    chat["beanId"] = json!("sample-1234");
    chat["sessionId"] = json!("old");
    chat["future"] = json!([1]);
    core.store.save_chat(p, &mut chat)?;
    core.store.rename_chat(p, &id, "Behåll")?;
    core.store.save_running_chat(p, &mut chat)?;
    drop(core);
    let core = Core::new(profile.clone());
    let saved = core.store.get_chat(p, &id)?.unwrap();
    assert_eq!(saved["beadId"], "sample-1234");
    assert_eq!(saved["sessionId"], "old");
    assert_eq!(saved["title"], "Behåll");
    assert_eq!(saved["future"], json!([1]));
    let file = profile.join("ide.json");
    fs::write(&file, b"{")?;
    assert!(
        core.store
            .save_settings(&json!({"permissionMode":"auto"}))
            .is_err()
    );
    assert_eq!(fs::read(&file)?, b"{");
    Ok(())
}
#[test]
fn reviews_do_not_survive_external_changes_and_handoffs_stay_private() -> Result<()> {
    let tmp = tempfile::tempdir()?;
    let p = tmp.path().to_str().unwrap();
    let core = Core::new(tmp.path().join("profile"));
    core.store.add_project(p)?;
    let names =
        |action: &str, payload: Value| core.dispatch("lake", &[json!(p), json!(action), payload]);
    let name = core.dispatch(
        "saveMemory",
        &[json!(p), json!("Decision"), json!("Login uses tokens")],
    )?;
    let item = &names("list", Value::Null)?["items"][0];
    let request =
        json!({"name":name,"version":item["version"],"owner":"Tester","status":"approved"});
    assert_eq!(core.recall(p, &Value::Null, "login"), "");
    names("review", request.clone())?;
    assert!(
        core.recall(p, &Value::Null, "login")
            .contains("Login uses tokens")
    );
    assert!(names("review", request).is_err());
    let folder = core.dispatch("integrations", &[json!(p)])?["folder"]
        .as_str()
        .unwrap()
        .to_string();
    fs::write(
        PathBuf::from(folder).join(name.as_str().unwrap()),
        "Login now changed",
    )?;
    assert_eq!(core.recall(p, &Value::Null, "login"), "");
    core.dispatch(
        "saveMemory",
        &[json!(p), json!("Handoff"), json!("private")],
    )?;
    let data = names("list", Value::Null)?;
    let handoff = data["items"]
        .as_array()
        .unwrap()
        .iter()
        .find(|r| r["status"] == "handoff")
        .unwrap();
    assert!(names("review",json!({"name":handoff["name"],"version":handoff["version"],"owner":"Tester","status":"approved"})).is_err());
    Ok(())
}

#[test]
fn evaluation_requires_repeated_holdout_and_development_improvements() -> Result<()> {
    let dir = tempfile::tempdir()?;
    let p = dir.path().to_str().unwrap();
    let core = Core::new(dir.path().join("profile"));
    core.store.add_project(p)?;
    let call = |action: &str, v: Value| core.dispatch("lake", &[json!(p), json!(action), v]);
    let setup = json!({"skill":"tdd","model":"test","budget":200,"minPass":80,"maxCost":100});
    let result = call("experiment", setup)?;
    let mut pair = json!({"task":"a","baseline":"0","created":result["experiments"][0]["created"],"holdout":false,
       "without":{"passed":false,"tokens":100,"repairs":0,"missed":1,"alarms":0,"seconds":5},
       "with":{"passed":true,"tokens":99,"repairs":0,"missed":0,"alarms":0,"seconds":4}});
    for _ in 0..2 {
        assert_eq!(
            call("pair", pair.clone())?["experiments"][0]["candidate"],
            false
        );
    }
    pair["holdout"] = json!(true);
    assert!(call("pair", pair.clone()).is_err());
    pair["task"] = json!("b");
    assert_eq!(
        call("pair", pair.clone())?["experiments"][0]["candidate"],
        false
    );
    assert_eq!(call("pair", pair)?["experiments"][0]["candidate"], true);
    Ok(())
}

#[test]
fn skill_review_replacement_and_rollback_preserve_user_instructions() -> Result<()> {
    let tmp = tempfile::tempdir()?;
    let p = tmp.path().to_str().unwrap();
    let file = tmp.path().join("draft.md");
    let core = Core::with_desktop(tmp.path().join("profile"), Arc::new(Fixture(file.clone())));
    core.store.add_project(p)?;
    let rules = tmp.path().join("AGENTS.md");
    fs::write(&rules, "# My rules\n")?;
    let call = |m: &str, v: Value| core.dispatch(m, &[json!(p), json!("codex"), v]);
    let approve = || -> Result<Value> {
        let review = call("skillReviews", Value::Null)?;
        let d = &review["drafts"][0];
        let req = json!({"action":"approve","id":d["id"],"hash":d["hash"],"previous":d["previous"],"station":"project","consent":true});
        call("reviewSkill", req)?;
        Ok(d.clone())
    };
    for text in ["one", "two"] {
        fs::write(&file, format!("# Granska\n\n{text}"))?;
        call("uploadSkills", Value::Null)?;
        approve()?;
    }
    let target = tmp.path().join(".agents/skills/granska.md");
    assert!(fs::read_to_string(&target)?.ends_with("two"));
    call(
        "reviewSkill",
        json!({"action":"restore","id":"granska","hash":store::digest("# Granska\n\ntwo")}),
    )?;
    approve()?;
    assert!(fs::read_to_string(&target)?.ends_with("one"));
    assert_eq!(fs::read_to_string(&rules)?.matches("granska.md").count(), 1);
    fs::write(&target, "unexpected")?;
    assert!(
        core.system_prompt(p, &json!({"agent":"codex"}), false)
            .is_err()
    );
    core.dispatch(
        "setSkillEnabled",
        &[json!(p), json!("codex"), json!("granska"), json!(false)],
    )?;
    assert_eq!(fs::read_to_string(&rules)?, "# My rules\n");
    Ok(())
}

#[test]
fn starter_skills_wait_for_review_and_stay_at_their_station() -> Result<()> {
    let tmp = tempfile::tempdir()?;
    let p = tmp.path().to_str().unwrap();
    let core = Core::new(tmp.path().join("profile"));
    core.store.add_project(p)?;
    let call = |m: &str, v: Value| core.dispatch(m, &[json!(p), json!("codex"), v]);
    let prompt = |station: Value, risk: &str| {
        let chat = json!({"agent":"codex","stepId":station,"factory":{"risk":risk}});
        core.system_prompt(p, &chat, false)
    };
    let states = |rows: &Value| {
        rows.as_array()
            .unwrap()
            .iter()
            .map(|r| r["state"].as_str().unwrap().to_owned())
            .collect::<Vec<_>>()
    };
    let list = call("starterSkills", Value::Null)?;
    assert_eq!(states(&list), [""; 10]);
    assert!(call("starterSkills", json!("missing")).is_err());
    for row in list.as_array().unwrap() {
        for _ in 0..2 {
            call("starterSkills", row["id"].clone())?;
        }
    }
    assert_eq!(states(&call("starterSkills", Value::Null)?), ["draft"; 10]);
    assert!(!prompt(json!("build"), "high")?.contains("Skills for this step"));
    let review = call("skillReviews", Value::Null)?;
    assert_eq!(review["drafts"].as_array().unwrap().len(), 10);
    for d in review["drafts"].as_array().unwrap() {
        assert!(d["license"].as_str().unwrap().contains("Copyright"), "{d}");
        assert_eq!(d["conflict"], false);
        call(
            "reviewSkill",
            json!({"action":"approve","id":d["id"],"hash":d["hash"],"previous":d["previous"],"station":d["station"],"consent":true}),
        )?;
    }
    let stations = [
        ("triage", vec!["Grill me"]),
        (
            "build",
            vec!["Ponytail", "Root cause", "TDD", "Frontend design"],
        ),
        ("review", vec!["Blast radius"]),
        (
            "",
            vec!["Caveman", "Verification guide", "Eval interview", "Unslop"],
        ),
    ];
    for (station, expected) in &stations {
        let station = if station.is_empty() {
            Value::Null
        } else {
            json!(station)
        };
        let text = prompt(station, "high")?;
        for name in stations.iter().flat_map(|(_, names)| names) {
            assert_eq!(
                text.contains(&format!("- {name} [")),
                expected.contains(name),
                "{text}"
            );
        }
        assert_eq!(text.matches("To find code,").count(), 1);
    }
    assert!(!prompt(json!("review"), "low")?.contains("Blast radius"));
    assert!(!tmp.path().join("AGENTS.md").exists());
    assert_eq!(states(&call("starterSkills", Value::Null)?), ["active"; 10]);
    Ok(())
}
#[test]
fn real_bd_import_and_board_moves_in_a_disposable_project() -> Result<()> {
    if agentide::chat::binary("bd").is_none() {
        return Ok(());
    }
    let tmp = tempfile::tempdir()?;
    let project = tmp.path().join("Projekt Ö");
    fs::create_dir_all(project.join(".beans"))?;
    let p = project.to_str().unwrap();
    let core = Core::new(tmp.path().join("profile"));
    core.store.add_project(p)?;
    fs::write(project.join(".beans.yml"), "beans:\n  prefix: sample-\n")?;
    let file = project.join(".beans/sample-1234--example.md");
    let raw =
        "---\r\n# sample-1234\r\ntitle: Test\r\nstatus: draft\r\ntags: [ui]\r\n---\r\n\r\nBody\r\n";
    fs::write(&file, raw)?;
    for n in [1, 0] {
        assert_eq!(core.dispatch("initBeads", &[json!(p)])?["imported"], n);
    }
    let mut task = core.dispatch("listBeads", &[json!(p)])?[0].clone();
    assert_eq!(task["column"], "intake");
    for to in ["triage", "working", "review", "ready", "review", "working"] {
        task = core.dispatch(
            "moveBead",
            &[
                json!(p),
                task["id"].clone(),
                task["column"].clone(),
                json!(to),
            ],
        )?;
        assert_eq!(task["column"], to);
        assert_eq!(task["body"].as_str().unwrap().trim(), "Body");
    }
    assert!(
        core.dispatch(
            "moveBead",
            &[
                json!(p),
                json!("sample-1234"),
                json!("ready"),
                json!("triage")
            ]
        )
        .is_err()
    );
    assert_eq!(fs::read_to_string(file)?, raw);
    Ok(())
}

#[test]
fn code_graph_is_built_updated_and_kept_out_of_git() -> Result<()> {
    if agentide::chat::binary("graphify").is_none() {
        return Ok(());
    }
    let tmp = tempfile::tempdir()?;
    let project = tmp.path().join("Projekt Ö");
    fs::create_dir(&project)?;
    let p = project.to_str().unwrap();
    let core = Core::new(tmp.path().join("profile"));
    core.store.add_project(p)?;
    let state =
        || -> Result<Value> { Ok(core.dispatch("integrations", &[json!(p)])?["graph"].clone()) };
    let graph = project.join("graphify-out/graph.json");
    // Without code there is nothing to map, and no folder is left behind.
    assert!(core.dispatch("buildGraph", &[json!(p)]).is_err());
    assert!(!project.join("graphify-out").exists());
    assert_eq!(state()?, "available");
    // Once the project has been opened, the first code in it gets a graph without asking.
    fs::write(project.join("base.py"), "def first():\n    pass\n")?;
    core.refresh_graph(p);
    assert_eq!(state()?, "ready");
    assert!(fs::read_to_string(&graph)?.contains("first"));
    assert_eq!(
        fs::read_to_string(project.join("graphify-out/.gitignore"))?,
        "*\n"
    );
    fs::write(
        project.join("user.py"),
        "from base import first\n\ndef second():\n    first()\n",
    )?;
    core.refresh_graph(p);
    assert!(fs::read_to_string(&graph)?.contains("second"));
    // The page reads edits made outside AgentIde, and marks files that are not committed.
    for args in [
        &["init", "-q"][..],
        &["add", "user.py"],
        &[
            "-c",
            "user.name=t",
            "-c",
            "user.email=t@t",
            "commit",
            "-qm",
            "t",
        ],
    ] {
        assert!(
            std::process::Command::new("git")
                .args(args)
                .current_dir(&project)
                .status()?
                .success()
        );
    }
    fs::write(
        project.join("third.py"),
        "from base import first\n\ndef third():\n    first()\n",
    )?;
    let old = core.dispatch("codeGraph", &[json!(p), json!(false)])?;
    assert_eq!(old["files"].as_array().unwrap().len(), 2);
    let new = core.dispatch("codeGraph", &[json!(p), json!(true)])?;
    assert_eq!(new["state"], "ready");
    assert_eq!(new["note"], "");
    assert_eq!(
        new["files"],
        json!([{"path":"base.py","changed":true},{"path":"third.py","changed":true},{"path":"user.py","changed":false}])
    );
    let links: Vec<_> = new["links"]
        .as_array()
        .unwrap()
        .iter()
        .map(|l| (l[0].clone(), l[1].clone()))
        .collect();
    assert_eq!(links, [(json!(1), json!(0)), (json!(2), json!(0))]);
    let text = core.system_prompt(p, &json!({"agent":"codex"}), false)?;
    assert!(text.contains("graphify affected"));
    Ok(())
}

#[test]
fn rtk_hooks_are_idempotent_and_isolated() -> Result<()> {
    if agentide::chat::binary("rtk").is_none() {
        return Ok(());
    }
    let temp = tempfile::tempdir()?;
    let p = temp.path().to_str().unwrap();
    let core = Core::new(temp.path().join("profile"));
    core.store.add_project(p)?;
    let dir = temp.path().join(".codex");
    let file = dir.join("hooks.json");
    fs::create_dir(&dir)?;
    fs::write(&file, r#"{"existing":true}"#)?;
    for _ in 0..2 {
        core.dispatch("installHook", &[json!(p), json!("codex")])?;
    }
    let v = store::read_json(&file)?.unwrap();
    assert_eq!(v["existing"], true);
    assert_eq!(v["hooks"]["PreToolUse"].as_array().unwrap().len(), 1);
    assert_eq!(
        v["hooks"]["PreToolUse"][0]["hooks"][0]["command"],
        "rtk hook codex"
    );
    assert_eq!(
        core.dispatch("integrations", &[json!(p)])?["hooks"]["codex"],
        "Configured"
    );
    Ok(())
}

#[cfg(unix)]
#[test]
fn linked_skill_destinations_and_memory_folders_are_denied() -> Result<()> {
    use std::os::unix::fs::symlink;
    let tmp = tempfile::tempdir()?;
    let p = tmp.path().to_str().unwrap();
    let outside = tempfile::tempdir()?;
    let core = Core::new(tmp.path().join("profile"));
    core.store.add_project(p)?;
    fs::create_dir(core.store.dir.join("skills"))?;
    fs::write(core.store.dir.join("skills/review.md"), "# Review")?;
    symlink(outside.path(), tmp.path().join(".agents"))?;
    assert!(
        core.dispatch(
            "setSkillEnabled",
            &[json!(p), json!("codex"), json!("review"), json!(true)]
        )
        .is_err()
    );
    let vault = core.store.dir.join("AgentIde Memory");
    fs::create_dir(&vault)?;
    symlink(outside.path(), vault.join("AgentIde"))?;
    assert!(
        core.dispatch("saveMemory", &[json!(p), json!("Lesson"), json!("private")])
            .is_err()
    );
    assert_eq!(fs::read_dir(outside.path())?.count(), 0);
    Ok(())
}
