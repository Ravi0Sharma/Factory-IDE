use super::*;

const STAGES: [&str; 8] = [
    "triage", "plan", "build", "risk", "verify", "review", "human", "ready",
];

fn known(station: &Value) -> Option<&'static str> {
    STAGES.into_iter().find(|stage| station == stage)
}
fn time(date: &Value) -> Option<u64> {
    let date = chrono::DateTime::parse_from_rfc3339(date.as_str()?).ok()?;
    Some(date.timestamp_millis().max(0) as u64)
}
fn latest<'a>(dates: impl Iterator<Item = &'a Value>) -> u64 {
    dates.filter_map(time).max().unwrap_or(0)
}
// Unreadable task files stay in the list as errors.
pub fn tasks(core: &Core, project: &str) -> Result<BTreeMap<String, Result<Value>>> {
    let mut found = BTreeMap::new();
    let entries = match fs::read_dir(dir(core, project)?) {
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(found),
        entries => entries?,
    };
    for entry in entries {
        let path = entry?.path();
        let Some(id) = path
            .file_name()
            .and_then(|name| name.to_str())
            .and_then(|name| name.strip_suffix(".json"))
            .filter(|id| id.starts_with("bead-") || id.starts_with("chat-"))
        else {
            continue;
        };
        let t = read(&path).and_then(|t| {
            ensure!(t.is_null() || t.is_object(), "Expected a task.");
            Ok(t)
        });
        if !matches!(&t, Ok(Value::Null)) {
            found.insert(id.to_owned(), t);
        }
    }
    Ok(found)
}

struct Status {
    stage: &'static str,
    state: &'static str,
    reason: String,
}
fn status(stage: &'static str, state: &'static str, reason: impl Into<String>) -> Status {
    Status {
        stage,
        state,
        reason: reason.into(),
    }
}

fn settled(t: &Value, running: bool) -> bool {
    running || truth(&t["pending"]) || truth(&t["block"]) || t["queued"] == true
}

// Plan and Build start from the saved step. Every later station needs the gate's own decision.
fn stage(t: &Value, decision: &Value) -> &'static str {
    let next = known(&t["next"]).filter(|next| *next != "ready");
    known(&t["pending"])
        .or(next.filter(|next| ["plan", "build"].contains(next)))
        // The last yes puts the change in the project.
        .or((decision["next"] == "land").then_some("human"))
        .or(known(&decision["next"]))
        .or(next)
        .or_else(|| {
            arr(&t["run"]["history"])
                .iter()
                .rev()
                .filter_map(|event| known(&event["station"]))
                .find(|station| *station != "ready")
        })
        .unwrap_or("plan")
}

// When the run last finished, if nothing but a pause has happened since.
pub fn finished(t: &Value) -> Option<u64> {
    arr(&t["run"]["history"])
        .iter()
        .rev()
        .find(|event| event["station"] != "paused")
        .filter(|event| event["station"] == "ready")
        .and_then(|event| event["at"].as_u64())
}

fn managed(
    t: &Value,
    running: bool,
    approved: &Value,
    evidence: &Result<Value>,
    blocked: &str,
    reopened: bool,
) -> Status {
    let settled = settled(t, running);
    let g = match evidence {
        _ if settled => gate(t, &Value::Null),
        Ok(state) => gate(t, state),
        Err(e) => json!({"next":"paused","reason":e.to_string()}),
    };
    let stage = stage(t, if settled { &Value::Null } else { &g });
    let reason = s(&g["reason"]);
    if running {
        return status(stage, "running", "");
    }
    if truth(&t["pending"]) {
        return status(stage, "needs_you", reason);
    }
    if truth(&t["block"]) {
        return status(stage, "paused", reason);
    }
    if t["queued"] == true {
        return status(stage, "queued", run::budget(&t["run"]));
    }
    if g["ready"] == true {
        return status(stage, "ready", "");
    }
    // Later work changes the files, which must not reopen every finished run. The gate itself still asks for new evidence.
    if finished(t).is_some() && !reopened {
        return status(
            "ready",
            "ready",
            "Files or approved rules changed after this was verified.",
        );
    }
    if g["next"] == "paused" {
        return status(stage, "paused", reason);
    }
    if t["approval"] != approved["fingerprint"] {
        return status(
            stage,
            "paused",
            "Review your contract against the new rules before continuing.",
        );
    }
    if !blocked.is_empty() {
        return status(stage, "paused", blocked);
    }
    let reason = if stage == "plan" {
        "Start Plan."
    } else {
        reason
    };
    let waiting = ["risk", "human"].contains(&stage) || approved["config"]["mode"] == "Assisted";
    status(stage, if waiting { "needs_you" } else { "open" }, reason)
}

fn unmanaged(bead: &Value, chats: &[&Value], running: bool, approved: &Value) -> Status {
    let column = s(&bead["column"]);
    let stage = match column {
        "working" => "build",
        "review" => "review",
        "ready" if approved.is_null() => "ready",
        "ready" => "review",
        _ => "triage",
    };
    if running {
        return status(stage, "running", "");
    }
    if column == "triage"
        && chats
            .iter()
            .any(|c| c["buildRequested"] == true && c["stepId"] == "triage")
    {
        return status(stage, "needs_you", "Decide whether to start Build.");
    }
    if stage == "ready" {
        return status(stage, "ready", "");
    }
    let reason = if column == "ready" {
        format!(
            "Closed outside verification · {}",
            s(&gate(&Value::Null, &Value::Null)["reason"])
        )
    } else if bead["archived"] == true {
        "Task is archived.".into()
    } else if bead.is_object() && column.is_empty() {
        format!("Task is {}.", s(&bead["status"]))
    } else {
        String::new()
    };
    status(stage, "open", reason)
}

// What a run that needs someone asks, and the chat that takes the answer.
fn ask(t: &Value, stage: &str, chats: &[&Value], main: &Value, approved: &Value) -> Value {
    let (kind, chat) = if t.is_null() {
        let requested = chats
            .iter()
            .find(|c| c["buildRequested"] == true && c["stepId"] == "triage");
        let kind = if approved.is_null() {
            "build"
        } else {
            "contract"
        };
        (kind, requested.map_or(main, |chat| *chat))
    } else if truth(&t["pending"]) {
        ("interrupted", main)
    } else {
        match stage {
            "human" if t["next"] == "land" => ("land", main),
            "human" => ("change", main),
            "risk" => ("risk", main),
            _ => ("step", main),
        }
    };
    if chat.is_null() {
        return Value::Null;
    }
    json!({"kind":kind,"chatId":chat["id"]})
}

// What the contract wanted to improve: before, now and the goal.
fn measure(r: &Value) -> Value {
    let want = &r["contract"]["measure"];
    if want.is_null() {
        return Value::Null;
    }
    let alias = &r["assessment"]["checkAliases"][s(&want["check"])];
    let now = arr(&r["results"]).iter().find_map(|res| {
        res["measure"]
            .as_f64()
            .filter(|_| res["id"] == want["check"] || res["id"] == *alias)
    });
    json!({"check":want["check"],"goal":want["goal"],"value":want["value"],"before":r["before"],"now":now})
}

pub fn list(core: &Arc<Core>, project: &str) -> Result<Value> {
    let approved = approval(core, project)?;
    let before = core.factory.working(project);
    let mut tasks = tasks(core, project)?;
    let after = core.factory.working(project);
    let busy = full(&after);
    let chats = core.store.list_chats(project)?;
    let mut linked: BTreeMap<String, Vec<&Value>> = BTreeMap::new();
    for chat in &chats {
        if let Ok(id) = key(chat) {
            linked.entry(id).or_default().push(chat);
        }
    }
    let initialized = crate::beads::status(project)?["initialized"] == true;
    let beads = if initialized
        && linked
            .keys()
            .chain(tasks.keys())
            .any(|id| id.starts_with("bead-"))
    {
        crate::beads::list(project)?
    } else {
        vec![]
    };
    let beads = beads
        .iter()
        .map(|bead| (format!("bead-{}", s(&bead["id"])), bead))
        .collect::<HashMap<_, _>>();
    // Every run counts here, because a deleted chat does not undo its change.
    let finished_runs = tasks
        .iter()
        .filter_map(|(id, t)| outcome::Run::new(id, t.as_ref().ok()?))
        .collect::<Vec<_>>();
    let outcomes = outcome::outcomes(core, project, &finished_runs);
    tasks.retain(|id, _| beads.contains_key(id) || linked.contains_key(id));
    let ids = tasks
        .keys()
        .chain(
            linked
                .keys()
                .filter(|id| id.starts_with("bead-") && (!initialized || beads.contains_key(*id))),
        )
        .collect::<std::collections::BTreeSet<_>>();
    let none = vec![];
    let links = |id: &String| linked.get(id).unwrap_or(&none);
    let talking = |chat: &Value| core.chat.is_running(s(&chat["id"]));
    let working = |id: &String| {
        before.contains(id) || after.contains(id) || links(id).iter().any(|chat| talking(chat))
    };
    let evidence = if approved.is_null() {
        Err(anyhow::anyhow!("Activate Factory first."))
    } else if tasks.iter().any(|(id, t)| {
        t.as_ref()
            .is_ok_and(|t| !truth(&t["run"]["copy"]) && !settled(t, working(id)))
    }) {
        live(core, project, &approved)
    } else {
        Ok(Value::Null)
    };
    let mut runs = ids
        .into_iter()
        .map(|id| {
            let chats = links(id);
            let bead = beads.get(id).copied();
            let missing = Value::Null;
            let file = tasks.get(id);
            let t = match file {
                Some(Ok(t)) => t,
                _ => &missing,
            };
            let running = working(id);
            let blocked = match bead {
                _ if !id.starts_with("bead-") => "",
                _ if !initialized => "Enable Beads for this project first.",
                None => "Task no longer exists.",
                Some(b)
                    if !arr(&b["blockedBy"]).is_empty()
                        || truth(&b["archived"])
                        || s(&b["column"]).is_empty() =>
                {
                    "Resolve task dependencies or restore the task first."
                }
                _ => "",
            };
            let own = (truth(&t["run"]["copy"]) && !approved.is_null())
                .then(|| super::known(core, project, t, &approved));
            let evidence = own.as_ref().unwrap_or(&evidence);
            let mut view = match file {
                Some(Ok(t)) => managed(t, running, &approved, evidence, blocked, bead.is_some_and(|b| b["column"] != "ready")),
                _ => unmanaged(bead.unwrap_or(&missing), chats, running, &approved),
            };
            if let Some(Err(e)) = file {
                if view.stage == "ready" {
                    view.stage = "review";
                }
                if !running {
                    view.state = "paused";
                }
                view.reason = format!("Could not read the task file: {e}");
            }
            let r = &t["run"];
            let main = chats
                .iter()
                .find(|chat| chat["id"] == t["id"])
                .or(chats.first())
                .map_or(&missing, |chat| *chat);
            let history = arr(&r["history"]);
            let title = [&bead.unwrap_or(&missing)["title"], &main["title"], &r["contract"]["goal"]]
                .into_iter()
                .map(s)
                .find(|title| !title.is_empty())
                .unwrap_or(id);
            let costs = chats
                .iter()
                .filter_map(|chat| chat["costUsd"].as_f64())
                .collect::<Vec<_>>();
            let updated = latest(
                chats
                    .iter()
                    .map(|chat| &chat["updatedAt"])
                    .chain(bead.map(|bead| &bead["updatedAt"])),
            )
            .max(history.last().map_or(0, |event| n(&event["at"])))
            .max(n(&r["startedAt"]));
            let mut row = json!({
                "id":id,
                "chatId":main["id"],
                "beadId":id.strip_prefix("bead-"),
                "title":title,
                "goal":s(&r["contract"]["goal"]),
                "agent":main["agent"].as_str().or(t["agent"].as_str()),
                "managed":file.is_some(),
                "stage":view.stage,
                "state":view.state,
                "reason":crate::store::cut(&view.reason, 600),
                "ask":if view.state=="needs_you"{ask(t,view.stage,chats,main,&approved)}else{Value::Null},
                "risk":r["assessment"]["risk"].as_str().filter(|risk|["low","medium","high"].contains(risk)),
                "startedAt":r["startedAt"].as_u64().or_else(||chats.iter().filter_map(|chat|time(&chat["createdAt"])).min()),
                "updatedAt":updated,
                "readyAt":if file.is_some(){finished(t)}else if view.stage=="ready"{bead.and_then(|bead|time(&bead["closedAt"]))}else{None},
                "activeMs":run::active(r),
                "minuteLimit":r["limits"]["minutes"].as_u64(),
                "tokens":n(&r["tokens"]),
                "tokenLimit":r["limits"]["tokens"].as_u64(),
                "attempts":n(&r["attempts"]),
                "reviewTokens":n(&r["reviewTokens"]),
                "reviewTokenLimit":r["limits"].is_object().then(||run::review_limit(r)),
                "suggested":arr(&r["assessment"]["suggested"]),
                "reviews":history.iter().filter(|event|event["station"]=="review").flat_map(roles::verdicts).map(|v|json!({"id":v["id"],"ok":v["ok"]==true,"tokens":v["tokens"],"costUsd":v["costUsd"]})).collect::<Vec<_>>(),
                "rejected":outcome::rejections(r).len(),
                "reopened":outcome::reopened(r),
                "outcome":outcomes.get(id),
                "used":arr(&t["used"]),
                "costUsd":(!costs.is_empty()).then(||costs.iter().sum::<f64>()),
                "checks":arr(&r["results"]).iter().map(|check|json!({"id":check["id"],"status":check["status"],"durationMs":check["durationMs"]})).collect::<Vec<_>>(),
                "history":history.iter().map(|event|json!({"at":event["at"],"station":if event["station"]=="land"{json!("human")}else{event["station"].clone()}})).collect::<Vec<_>>(),
                "changes":arr(&r["changes"]).iter().filter(|path|path.is_string()).collect::<Vec<_>>(),
                "chats":chats.iter().map(|chat|json!({"id":chat["id"],"title":chat["title"],"agent":chat["agent"],"stepId":chat["stepId"],"running":talking(chat)})).collect::<Vec<_>>(),
            });
            let landed = &t["landed"];
            if !landed.is_null() {
                row["landed"] = json!({"commit":landed["commit"],"branch":landed["branch"],"note":landed["note"]});
            }
            row["measure"] = measure(r);
            row["proof"] = json!(proof::list(r).len());
            row
        })
        .collect::<Vec<_>>();
    runs.sort_by_key(|run| std::cmp::Reverse(n(&run["updatedAt"])));
    let queue = core
        .factory
        .queues
        .lock()
        .get(project)
        .is_some_and(|q| q["active"] == true);
    Ok(json!({
        "active":!approved.is_null(),
        "mode":approved["config"]["mode"],
        "busy":busy,
        "queue":queue,
        "guards":core.guards(project),
        "runs":runs,
    }))
}
