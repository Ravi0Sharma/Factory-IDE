//! Blueprint stage order, transition rule expressions and stage prompts, formerly in
//! `factory-overview/src/data/a-blueprint.ts` (dataset key `a-blueprint`). Coordinates and paths are in `factory`.
use serde_json::{Value, json};

/// Order used for Tab, the Navigation tree and the Overview list.
const STAGE_KEYS: [&str; 10] = [
    "start",
    "delivery",
    "delivery.start",
    "delivery.triage",
    "delivery.plan",
    "delivery.implement",
    "delivery.review",
    "delivery.end",
    "recap",
    "end",
];

/// Rule expressions shown when a condition or transition is opened (the label is the plain-language meaning).
const TRANSITION_RULES: [(&str, &str); 13] = [
    ("t1", r#"always"#),
    ("t2", r#"request.kind == "new"   # default"#),
    ("t3", r#"pull_request.review_state == "changes_requested""#),
    ("t4", r#"triage.services_touched > 1"#),
    (
        "t5",
        r#"triage.size in ["xs", "s"] and triage.confidence == "high""#,
    ),
    ("t6", r#"triage.answer_only == true"#),
    ("t7", r#"plan.approved_by != null"#),
    ("t8", r#"pull_request.state == "open"   # default"#),
    ("t9", r#"diff.paths.all(p => p.startsWith("docs/"))"#),
    ("t10", r#"review.verdict == "changes_requested""#),
    ("t11", r#"review.verdict == "approved""#),
    ("t12", r#"delivery.status in ["delivered", "blocked"]"#),
    ("t13", r#"always"#),
];

/// Stage prompts, written for this factory.
const STAGE_PROMPTS: [(&str, &str); 10] = [
    (
        "start",
        r#"# Intake

Every request enters the factory here, whether it comes from Slack, Linear or a scheduled automation.

- Read the whole thread or issue before doing anything.
- Restate the request in one sentence so the requester can correct you early.
- Hand the work to **Delivery** with the original link attached."#,
    ),
    (
        "delivery",
        r#"# Delivery

Turn one request into something shipped: a reviewed pull request, or an answer when no code is needed.

- Start in **Triage** unless a reviewer has asked for changes on an existing pull request.
- Keep the requester updated in the original thread at each stage change.
- Stop and ask when a stage reports that it is blocked."#,
    ),
    (
        "delivery.start",
        r#"# Delivery start

Decide where the work begins inside Delivery.

- New requests go to **Triage**.
- Follow-ups on a pull request with requested changes go straight to **Implement**."#,
    ),
    (
        "delivery.triage",
        r#"# Triage

Understand the problem before anyone writes code.

1. Reproduce the issue, or explain why it cannot be reproduced.
2. List the files involved and who owns them.
3. Size the change: xs, s, m or l.
4. Ask **at most one** question, and only when the answer changes what gets built.

Use the `sentry` MCP server to look up recent errors."#,
    ),
    (
        "delivery.plan",
        r#"# Plan

Write a plan of one page or less for work that touches more than one service.

- Name every service and migration involved.
- Put risky changes behind a feature flag.
- The plan needs a human approval before **Implement** starts."#,
    ),
    (
        "delivery.implement",
        r#"# Implement

Make the change and prove it works.

- Keep the diff focused on the request.
- Add or update a test that fails without the change.
- Run the fast test profile first, then the full suite.
- Open a **draft** pull request with screenshots when the UI changes."#,
    ),
    (
        "delivery.review",
        r#"# Review

Review the pull request as a careful teammate would.

- Check that the change does what the request asked, and nothing more.
- Look for missing tests, logged secrets and personal data.
- Approve, or ask for changes with concrete suggestions. Never merge."#,
    ),
    (
        "delivery.end",
        r#"# Delivery end

Collect the outcome of Delivery: the pull request link, or the written answer, and the final status."#,
    ),
    (
        "recap",
        r#"# Recap

Report back where the request came from.

- Summarise what changed and link the pull request.
- If the run was blocked, say what is needed and from whom.
- A human merges the pull request; remind them politely if it waits for more than a day."#,
    ),
    (
        "end",
        r#"# End

The run is finished. Nothing runs in this stage; it records the final state for metrics and scoring."#,
    ),
];

pub fn data() -> Value {
    let rules: serde_json::Map<String, Value> = TRANSITION_RULES
        .iter()
        .map(|(id, rule)| (id.to_string(), json!(rule)))
        .collect();
    let prompts: serde_json::Map<String, Value> = STAGE_PROMPTS
        .iter()
        .map(|(key, text)| (key.to_string(), json!(text)))
        .collect();
    json!({ "stageKeys": STAGE_KEYS, "transitionRules": rules, "stagePrompts": prompts })
}
