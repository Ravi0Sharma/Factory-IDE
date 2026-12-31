//! Self-improvement, formerly in `factory-overview/src/data/improvements.ts` (dataset key `improvements`). Spec:
//! Exempeldata → Förbättringsförslag. Suggestions the factory made from failed scores, plus three analyses that
//! found nothing to change. Each suggestion is a branch with a small diff to review; `diffLines` holds those
//! diffs (keyed by suggestion id) against the factory definition files.
use serde_json::{Map, Value, json};

const SI: &str = "self-improvement/";

fn improvements() -> Value {
    let target = |kind: &str, id: &str, label: &str| json!({ "kind": kind, "id": id, "label": label, "agent": id });
    let triage = target("stage", "triage", "triage");
    let implementer = target("agent", "implementer", "Implementer");
    json!([
        {
            "id": "si-8", "title": "List tested devices before dismissing a crash", "status": "Open",
            "target": triage,
            "problem": "Triage closed three Android crash reports as “cannot reproduce” after trying a single emulator.",
            "solution": "Ask Triage to list every device and OS version it tried before calling a crash unreproducible, and to try at least two.",
            "branch": format!("{SI}triage-list-tested-devices"), "stage": "Delivery › Triage", "failedTasks": 3, "scorer": "pr-quality", "createdAt": "2026-10-29T09:00:00Z", "cost": 0.94,
            "diff": {
                "file": "agents/triage/agent.md", "after": "4. Ask at most one question, and only if the answer changes what gets built.",
                "added": ["", "## Crashes you cannot reproduce", "", "- Try at least two devices or emulators with different OS versions.", "- List every device and version you tried before calling a crash unreproducible."],
            },
        },
        {
            "id": "si-7", "title": "Use small fixtures for reconciliation tests", "status": "Open",
            "target": implementer,
            "problem": "Implementer runs timed out three times loading the full ledger fixture for payout reconciliation tests.",
            "solution": "Point Implementer at the small reconciliation fixtures and keep the full ledger for the nightly suite.",
            "branch": format!("{SI}implementer-small-fixtures"), "stage": "Delivery › Implement", "failedTasks": 4, "scorer": "tests-run", "createdAt": "2026-10-27T09:00:00Z", "cost": 0.88,
            "diff": {
                "file": "agents/implementer/agent.md", "after": "5. Write the pull request description for a reviewer who has not seen the thread.",
                "added": ["", "## Payments tests", "", "- Use the fixtures in `testdata/reconciliation/small` for reconciliation tests.", "- Leave the full ledger fixture to the nightly suite; it takes eight minutes to load."],
            },
        },
        {
            "id": "si-6", "title": "Require a test for every UI state fix", "status": "Approved",
            "target": implementer,
            "problem": "UI state fixes such as disabled buttons were merged without a test and came back within two weeks.",
            "solution": "Make Implementer add an end-to-end or component test for every fix that changes UI state.",
            "branch": format!("{SI}implementer-ui-state-tests"), "stage": "Delivery › Implement", "failedTasks": 5, "scorer": "pr-quality", "createdAt": "2026-10-20T09:00:00Z", "cost": 0.97,
            "diff": {
                "file": "agents/implementer/agent.md", "after": "2. Write or update a test that fails without your change.",
                "added": ["   - For fixes that change UI state (enabled, hidden, loading), add a component or", "     end-to-end test that checks the state before and after.", "   - Name the test after the bug so it is easy to find later.", "   - Screenshots alone do not count as a test.", "   - Run the new test on its own once before the full suite."],
            },
        },
        {
            "id": "si-4", "title": "Check secrets before running tests", "status": "Approved",
            "target": implementer,
            "problem": "Test runs failed late because NPM_READ_TOKEN was missing in the sandbox, wasting about ten minutes each.",
            "solution": "Have Implementer check the required secrets are present before installing dependencies or running tests.",
            "branch": format!("{SI}implementer-check-secrets"), "stage": "Delivery › Implement", "failedTasks": 3, "scorer": "tests-run", "createdAt": "2026-09-30T09:00:00Z", "cost": 0.79,
            "diff": {
                "file": "agents/implementer/agent.md", "after": "3. Run the fast test profile first, then the full suite for the affected package.",
                "added": ["   Before installing anything, check that the secrets you need are set:", "   - `NPM_READ_TOKEN` for the storefront and mobile packages.", "   - `PAYMENTS_SANDBOX_KEY` for payments integration tests.", "   If one is missing, stop and report it instead of retrying.", ""],
            },
        },
        {
            "id": "si-2", "title": "Run the fast test profile before the full suite", "status": "Approved",
            "target": implementer,
            "problem": "Implementer ran the 25-minute full suite on every attempt, so simple failures took half an hour to surface.",
            "solution": "Start with the fast test profile and only run the full suite once it passes.",
            "branch": format!("{SI}implementer-fast-profile-first"), "stage": "Delivery › Implement", "failedTasks": 6, "scorer": "tests-run", "createdAt": "2026-09-12T09:00:00Z", "cost": 0.92,
            "diff": {
                "file": "agents/implementer/agent.md", "after": "2. Write or update a test that fails without your change.",
                "added": ["   Start with the fast profile:", "   - Storefront: `pnpm test --profile fast`", "   - Payments API: `go test -short ./...`", "   Only run the full suite once the fast profile passes.", ""],
            },
        },
        { "id": "si-9", "title": "Weekly analysis: no change needed", "status": "No Change", "target": implementer, "problem": "Failures this week were spread across unrelated tasks.", "solution": "No pattern reached the threshold of 3 failures per target.", "branch": "", "stage": "–", "failedTasks": 2, "scorer": "pr-quality", "createdAt": "2026-10-31T09:00:00Z", "cost": 0.71 },
        { "id": "si-5", "title": "Weekly analysis: no change needed", "status": "No Change", "target": triage, "problem": "Only one failed score since the last analysis.", "solution": "Nothing to change yet.", "branch": "", "stage": "–", "failedTasks": 1, "scorer": "pr-quality", "createdAt": "2026-10-08T09:00:00Z", "cost": 0.62 },
        { "id": "si-3", "title": "Weekly analysis: no change needed", "status": "No Change", "target": implementer, "problem": "The failures were caused by a flaky upstream service, not by the worker.", "solution": "Nothing to change in the factory.", "branch": "", "stage": "–", "failedTasks": 2, "scorer": "tests-run", "createdAt": "2026-09-27T09:00:00Z", "cost": 0.72 },
    ])
}

fn file_content(path: &str) -> String {
    let files = super::definition::data();
    files["definitionFiles"]
        .as_array()
        .and_then(|list| list.iter().find(|f| f["path"] == path))
        .and_then(|f| f["content"].as_str())
        .unwrap_or_default()
        .to_string()
}

/// The original file with the added lines inserted after the line matching `after`.
fn diff_lines(diff: &Value) -> Value {
    let content = file_content(diff["file"].as_str().unwrap_or_default());
    let original: Vec<&str> = content
        .strip_suffix('\n')
        .unwrap_or(&content)
        .split('\n')
        .collect();
    let after = diff["after"].as_str().unwrap_or_default().trim();
    let insert_after = original
        .iter()
        .position(|l| l.trim() == after)
        .unwrap_or(original.len() - 1);
    let mut out = Vec::new();
    let mut n = 0;
    for (idx, text) in original.iter().enumerate() {
        n += 1;
        out.push(json!({ "kind": "context", "oldNo": idx + 1, "newNo": n, "text": text }));
        if idx == insert_after {
            for a in diff["added"].as_array().into_iter().flatten() {
                n += 1;
                out.push(json!({ "kind": "add", "oldNo": null, "newNo": n, "text": a }));
            }
        }
    }
    Value::Array(out)
}

pub fn data() -> Value {
    let list = improvements();
    let mut diffs = Map::new();
    for i in list.as_array().into_iter().flatten() {
        if let (Some(id), Some(diff)) = (i["id"].as_str(), i.get("diff")) {
            diffs.insert(id.to_string(), diff_lines(diff));
        }
    }
    json!({ "improvements": list, "diffLines": diffs })
}
