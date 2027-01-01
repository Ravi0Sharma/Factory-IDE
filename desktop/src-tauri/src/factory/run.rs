use super::*;
fn limits(contract: &Value, c: &Value) -> Result<Value> {
    let budget = &contract["budget"];
    for (k, min) in [("max_minutes", 1), ("max_tokens", 1), ("max_retries", 0)] {
        ensure!(
            budget[k].is_null()
                || budget[k]
                    .as_u64()
                    .is_some_and(|n| (min..=9_007_199_254_740_991).contains(&n)),
            "Invalid task budget: {k}"
        );
    }
    let cap = |base: &Value, k: &str, fallback| {
        base.as_u64()
            .unwrap_or(fallback)
            .min(budget[k].as_u64().unwrap_or(u64::MAX))
    };
    Ok(
        json!({"minutes":cap(&c["taskBudget"]["maxMinutes"],"max_minutes",30),"tokens":cap(&c["taskBudget"]["maxTokens"],"max_tokens",60000),"attempts":cap(&c["maxRepairAttempts"],"max_retries",3).min(3),"repeat":c["pauseAfterSameErrorWithoutProgress"].as_u64().unwrap_or(2).min(2)}),
    )
}
pub fn new(contract: &Value, c: &Value) -> Result<Value> {
    Ok(
        json!({"contract":contract,"mode":c["mode"],"limits":limits(contract,c)?,"startedAt":now(),"attempts":0,"tokens":0,"station":"plan","reason":"","results":[],"history":[],"errors":[],"changes":[],"buildOK":false}),
    )
}
fn record(r: &mut Value, station: &str, detail: Value) {
    r["station"] = json!(station);
    let mut event = json!({"at":now(),"station":station});
    for k in ["version", "fingerprint"] {
        if let Some(v) = r.get(k) {
            event[k] = v.clone();
        }
    }
    if let Some(detail) = detail.as_object() {
        event.as_object_mut().unwrap().extend(detail.clone());
    }
    push(&mut r["history"], event);
}
fn invalidate(r: &mut Value) {
    r["results"] = json!([]);
    r["review"] = Value::Null;
    r["approval"] = Value::Null;
    r["riskPending"] = json!(false);
    r["reason"] = json!("");
    r["buildOK"] = json!(false);
}
pub fn renew(r: &mut Value, contract: &Value, c: &Value) -> Result<()> {
    ensure!(s(&r["busy"]).is_empty(), "Wait for the current station.");
    let updated = limits(contract, c)?;
    invalidate(r);
    r["contract"] = contract.clone();
    r["mode"] = c["mode"].clone();
    r["limits"] = updated;
    for k in ["assessment", "version", "fingerprint"] {
        r[k] = Value::Null;
    }
    record(r, "plan", json!({"contract":contract}));
    Ok(())
}
// Only time a station is working counts. Waiting for a person or in the queue does not.
pub fn start_clock(r: &mut Value) {
    r["activeSince"] = json!(now());
}
pub fn stop_clock(r: &mut Value) {
    r["activeMs"] = json!(active(r));
    r["activeSince"] = Value::Null;
}
pub fn active(r: &Value) -> u64 {
    let working = r["activeSince"]
        .as_u64()
        .map_or(0, |since| now().saturating_sub(since));
    n(&r["activeMs"]).saturating_add(working)
}
pub fn remaining(r: &Value) -> u64 {
    n(&r["limits"]["minutes"])
        .saturating_mul(60000)
        .saturating_sub(active(r))
}
pub fn budget(r: &Value) -> &'static str {
    if remaining(r) == 0 {
        "Task time budget exhausted."
    } else if n(&r["tokens"]) >= n(&r["limits"]["tokens"]) {
        "Task token budget exhausted."
    } else {
        ""
    }
}
// The limits are for automatic repairs. A person who sends a change back is not one of them.
fn repair(r: &Value) -> &'static str {
    if ["", "human"].contains(&s(&r["repairFrom"])) {
        return "";
    }
    let repeat = n(&r["limits"]["repeat"]) as usize;
    let errors = arr(&r["errors"]);
    if repeat > 0
        && errors.len() >= repeat
        && errors[errors.len() - repeat..]
            .windows(2)
            .all(|p| p[0]["key"] == p[1]["key"])
    {
        return "Repeated failure without progress. Inspect the error history.";
    }
    if n(&r["attempts"]) >= n(&r["limits"]["attempts"]) {
        return "Repair budget exhausted.";
    }
    if n(&r["attempts"]) >= n(&r["repairLimit"]) {
        return "The workflow allows no more automatic repairs.";
    }
    ""
}
fn transition(r: &Value, from: &str, to: &str, approved: bool, plan: bool) -> Result<()> {
    ensure!(
        !plan || ["triage", "plan"].contains(&to),
        "Leave Plan mode before continuing."
    );
    ensure!(
        r["mode"] != "Assisted" || from == to || approved,
        "Confirm transition to {to}."
    );
    ensure!(
        approved || (to != "human" && from != "human"),
        "Human approval required."
    );
    Ok(())
}
pub fn begin_build(r: &mut Value, c: &Value, plan: bool, enforced: bool) -> Result<()> {
    let mut pending = r.clone();
    pending["limits"] = limits(&r["contract"], c)?;
    for stop in [budget(&pending), repair(&pending)] {
        ensure!(stop.is_empty(), "{stop}");
    }
    policy::permission("build", plan, c["mode"] == "Autonomous", enforced)?;
    let repairing = !s(&r["repairFrom"]).is_empty();
    transition(
        r,
        if repairing {
            s(&r["repairFrom"])
        } else {
            s(&r["station"])
        },
        "build",
        true,
        plan,
    )?;
    ensure!(s(&r["busy"]).is_empty(), "A station is already running.");
    if !repairing {
        r["feedback"] = json!("");
    } else if r["repairFrom"] != "human" {
        r["attempts"] = json!(n(&r["attempts"]) + 1);
    }
    invalidate(r);
    r["repairFrom"] = Value::Null;
    r["busy"] = json!("build");
    r["mode"] = c["mode"].clone();
    r["limits"] = pending["limits"].clone();
    r["repairEdges"] = json!(
        arr(&c["workflow"]["edges"])
            .iter()
            .filter(|e| e["to"] == "build" && e["when"] == "repair")
            .collect::<Vec<_>>()
    );
    record(
        r,
        "build",
        json!({"attempts":r["attempts"],"contract":r["contract"]}),
    );
    Ok(())
}
pub fn finish_build(
    r: &mut Value,
    ok: bool,
    changes: &Value,
    version: &Value,
    fingerprint: &Value,
    assessment: Value,
) {
    invalidate(r);
    r["busy"] = Value::Null;
    r["assessment"] = assessment;
    r["version"] = version.clone();
    r["fingerprint"] = fingerprint.clone();
    r["changes"] = changes.clone();
    r["buildOK"] = json!(ok);
    r["riskPending"] = json!(r["mode"] == "Assisted");
    if !ok {
        r["reason"] = json!("Build stopped or failed. Complete a new Build before Verify.");
    }
    record(
        r,
        "risk",
        json!({"ok":ok,"changes":changes,"assessment":r["assessment"],"tokens":r["tokens"]}),
    );
}
pub fn accept_risk(r: &mut Value) {
    r["riskPending"] = json!(false);
    record(r, "risk", json!({"approved":true}));
}
fn decision(next: &str, reason: impl Into<String>) -> Value {
    json!({"ready":next=="ready","next":next,"reason":reason.into()})
}
fn current(r: &Value, state: &Value) -> bool {
    !s(&r["version"]).is_empty()
        && !s(&r["fingerprint"]).is_empty()
        && state["version"] == r["version"]
        && state["fingerprint"] == r["fingerprint"]
}
fn otherwise<'a>(v: &'a Value, default: &'a str) -> &'a str {
    v.as_str().filter(|s| !s.is_empty()).unwrap_or(default)
}
pub fn gate(r: &Value, state: &Value) -> Value {
    if r.is_null() {
        return decision("paused", "Missing Factory verification.");
    }
    if !s(&r["busy"]).is_empty() {
        return decision("paused", format!("{} is still running.", s(&r["busy"])));
    }
    let a = &r["assessment"];
    if !arr(&a["violations"]).is_empty() {
        return decision(
            "paused",
            format!(
                "Protected or outside approved scope: {}",
                join(&a["violations"], ", ")
            ),
        );
    }
    if a["uncertain"] == true {
        let reasons = join(&a["reasons"], " ");
        return decision(
            "paused",
            if reasons.is_empty() {
                "Resolve uncertain risk.".into()
            } else {
                reasons
            },
        );
    }
    if state["plan"] == true {
        return decision("paused", "Leave Plan mode before continuing.");
    }
    let exhausted = budget(r);
    if !exhausted.is_empty() && r["station"] != "ready" {
        return decision("paused", exhausted);
    }
    if r["buildOK"] != true {
        return decision("build", otherwise(&r["reason"], "Start Build."));
    }
    if !current(r, state) {
        return decision(
            "paused",
            "Files or approved rules changed. Reassess and verify again.",
        );
    }
    if arr(&a["checks"]).is_empty() {
        return decision("paused", "No required checks configured.");
    }
    if r["riskPending"] == true {
        return decision("risk", "Confirm the risk assessment.");
    }
    if !s(&r["repairFrom"]).is_empty() {
        let stop = repair(r);
        return if stop.is_empty() {
            decision("build", otherwise(&r["feedback"], "Repair in Build."))
        } else {
            decision("paused", stop)
        };
    }
    for id in arr(&a["checks"]) {
        let result = arr(&r["results"])
            .iter()
            .find(|res| res["id"] == *id)
            .unwrap_or(&Value::Null);
        if result["status"] != "passed" || result["exitCode"] != 0 || !current(r, result) {
            let reason = format!(
                "{}: {}",
                s(id),
                otherwise(&result["status"], "verification required")
            );
            return decision("verify", otherwise(&r["reason"], &reason));
        }
    }
    if a["requiresReview"] == true && !(r["review"]["ok"] == true && current(r, &r["review"])) {
        return decision("review", "Independent review required.");
    }
    let human = r["approval"]["ok"] == true && current(r, &r["approval"]);
    let mut manual = vec![];
    for criterion in arr(&r["contract"]["done_when"]) {
        let check = s(&criterion["check"]);
        if check.is_empty() {
            manual.push(
                criterion["name"]
                    .as_str()
                    .or(criterion.as_str())
                    .unwrap_or("[object Object]"),
            );
        } else if !arr(&a["checks"]).contains(&json!(otherwise(&a["checkAliases"][check], check))) {
            return decision("paused", format!("Missing check for {check}"));
        }
    }
    if !human && !manual.is_empty() {
        return decision(
            "human",
            format!("Confirm acceptance criteria: {}", manual.join(" · ")),
        );
    }
    if !human && (r["mode"] == "Assisted" || a["requiresHuman"] == true || a["risk"] == "high") {
        return decision("human", "Human approval of the verified change required.");
    }
    decision("ready", "All requirements satisfied.")
}
fn failed(r: &mut Value, from: &str, key: String, feedback: String) {
    r["repairFrom"] = json!(from);
    r["repairLimit"] = if r["repairEdges"].is_array() {
        arr(&r["repairEdges"])
            .iter()
            .find(|e| e["from"] == from)
            .map_or(json!(0), |e| e["limit"].clone())
    } else {
        r["limits"]["attempts"].clone()
    };
    let event =
        json!({"key":key,"feedback":feedback,"attempt":r["attempts"],"version":r["version"]});
    push(&mut r["errors"], event);
    r["feedback"] = json!(feedback);
}
fn update(r: &mut Value, state: &Value) {
    let g = gate(r, state);
    r["reason"] = if g["ready"] == true {
        json!("")
    } else {
        g["reason"].clone()
    };
    record(r, s(&g["next"]), json!({"reason":g["reason"]}));
}
pub fn verify(
    core: &Core,
    prj: &Path,
    r: &mut Value,
    c: &Value,
    log: &Path,
    cancel: &Cancellation,
    state: &Value,
) -> Result<()> {
    let unattended = c["mode"] == "Autonomous";
    policy::permission(
        "verify",
        state["plan"] == true,
        unattended,
        verify::adapter(),
    )?;
    let g = gate(r, state);
    ensure!(g["next"] == "verify", "{}", s(&g["reason"]));
    transition(r, "risk", "verify", true, false)?;
    r["busy"] = json!("verify");
    r["results"] = json!([]);
    r["review"] = Value::Null;
    r["approval"] = Value::Null;
    r["reason"] = json!("");
    record(r, "verify", json!({"checks":r["assessment"]["checks"]}));
    match verify::checks(core, prj, r, c, log, cancel) {
        Ok(results) => {
            if let Some(f) = results.iter().find(|item| item["status"] != "passed") {
                let id = s(&f["id"]);
                let status = s(&f["status"]);
                let summary = s(&f["summary"]);
                if status == "failed" {
                    failed(
                        r,
                        "verify",
                        format!("{id} {}", s(&f["errorKey"])),
                        format!("{id} ({})\n{summary}", join(&f["command"], " ")),
                    );
                } else {
                    r["reason"] = json!(format!("{id} {status}: {summary}"));
                }
            } else {
                r["feedback"] = json!("");
            }
            r["results"] = json!(results);
        }
        Err(e) => {
            let id = s(&r["assessment"]["checks"][0]).to_owned();
            r["reason"] = json!(e.to_string());
            r["results"] = json!([{"id":id,"version":r["version"],"fingerprint":r["fingerprint"],"command":c["checks"][&id],"status":if stopped(cancel){"aborted"}else{"environment"},"exitCode":null,"summary":e.to_string()}]);
        }
    }
    r["busy"] = Value::Null;
    record(
        r,
        "verify",
        json!({"results":r["results"],"reason":r["reason"]}),
    );
    let mut state = state.clone();
    state["plan"] = json!(plan(core)?);
    update(r, &state);
    Ok(())
}
pub fn review(r: &mut Value, state: &Value, reply: &str) -> Result<()> {
    let g = gate(r, state);
    ensure!(g["next"] == "review", "{}", s(&g["reason"]));
    transition(r, "verify", "review", true, state["plan"] == true)?;
    let feedback = reply.trim().chars().take(1000).collect::<String>();
    let ok = re(r"(?:^|\n)\[\[approved\]\]\s*$", reply);
    let review =
        json!({"ok":ok,"feedback":feedback,"version":r["version"],"fingerprint":r["fingerprint"]});
    r["review"] = review.clone();
    record(r, "review", review);
    if !ok {
        failed(
            r,
            "review",
            format!("review {feedback}"),
            if feedback.is_empty() {
                "Review requested a change.".into()
            } else {
                feedback
            },
        );
    }
    update(r, state);
    Ok(())
}
pub fn approve(r: &mut Value, state: &Value) -> Result<()> {
    let g = gate(r, state);
    ensure!(g["next"] == "human", "{}", s(&g["reason"]));
    let approval =
        json!({"ok":true,"at":now(),"version":r["version"],"fingerprint":r["fingerprint"]});
    r["approval"] = approval.clone();
    record(r, "human", approval);
    update(r, state);
    Ok(())
}
// A person's no: the change goes back to Build with what should be different.
pub fn reject(r: &mut Value, state: &Value, feedback: &str) -> Result<()> {
    let g = gate(r, state);
    let station = s(&g["next"]);
    ensure!(["risk", "human"].contains(&station), "{}", s(&g["reason"]));
    let feedback = feedback.trim().chars().take(1000).collect::<String>();
    ensure!(!feedback.is_empty(), "Say what should change.");
    record(r, station, json!({"ok":false,"feedback":feedback}));
    r["riskPending"] = json!(false);
    r["repairFrom"] = json!("human");
    r["feedback"] = json!(format!("A person said no: {feedback}"));
    update(r, state);
    Ok(())
}
pub fn next_task<'a>(q: &Value, tasks: &'a [Value]) -> Option<&'a Value> {
    if q["mode"] != "Autonomous"
        || q["active"] != true
        || ["paused", "plan", "busy", "environmentError"]
            .iter()
            .any(|k| truth(&q[*k]))
        || n(&q["tokens"]) >= n(&q["maxTokens"])
        || now() >= n(&q["startedAt"]) + n(&q["maxMinutes"]) * 60000
    {
        return None;
    }
    tasks.iter().find(|t| {
        t["approved"] == true
            && arr(&t["blockedBy"]).is_empty()
            && ["archived", "blocked", "paused", "running", "completed"]
                .iter()
                .all(|k| !truth(&t[*k]))
            && ["", "intake", "triage"].contains(&s(&t["column"]))
    })
}
