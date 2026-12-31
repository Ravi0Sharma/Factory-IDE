//! The factory overview's run data must match the numbers in `factory-overview/docs/SPEC.md` (Exempeldata).
use serde_json::Value;
use std::collections::{BTreeMap, HashMap};
use std::process::Command;

const HIDDEN: [&str; 3] = ["RUN_SCORER", "BENCHMARK_TRIAL", "SELF_IMPROVEMENT"];

fn runs() -> &'static Value {
    &agentide::overview::dataset()["runs"]
}

fn by_id() -> HashMap<&'static str, &'static Value> {
    runs()["allRuns"]
        .as_array()
        .unwrap()
        .iter()
        .map(|r| (r["run_id"].as_str().unwrap(), r))
        .collect()
}

fn list(key: &str) -> Vec<&'static Value> {
    let index = by_id();
    runs()[key]
        .as_array()
        .unwrap()
        .iter()
        .map(|id| index[id.as_str().unwrap()])
        .collect()
}

fn s(v: &Value, key: &str) -> String {
    v[key].as_str().unwrap_or_default().to_string()
}

fn count<'a>(
    items: impl IntoIterator<Item = &'a Value>,
    key: impl Fn(&Value) -> String,
) -> BTreeMap<String, usize> {
    let mut out = BTreeMap::new();
    for item in items {
        *out.entry(key(item)).or_default() += 1;
    }
    out
}

fn map(pairs: &[(&str, usize)]) -> BTreeMap<String, usize> {
    pairs.iter().map(|(k, v)| (k.to_string(), *v)).collect()
}

/// Like `blueprintPosition(run)` in the factory overview.
fn position(r: &Value) -> String {
    match r["state"].as_str() {
        Some("SUCCEEDED" | "CANCELLED") => "end".into(),
        _ => format!("delivery.{}", s(r, "stage")),
    }
}

#[test]
fn has_396_top_level_runs_newest_updated_first() {
    let top = list("topLevelRunIds");
    assert_eq!(top.len(), 396);
    assert!(top.iter().all(|r| r["root_run_id"].is_null()));
    assert!(
        top.windows(2)
            .all(|w| s(w[0], "updated_at") >= s(w[1], "updated_at"))
    );
    let all = runs()["allRuns"].as_array().unwrap();
    assert!(all.len() > top.len());
    assert_eq!(
        all.iter().filter(|r| r["root_run_id"].is_null()).count(),
        396
    );
}

#[test]
fn has_the_20_spec_runs_first() {
    let mut main: Vec<_> = list("topLevelRunIds")
        .into_iter()
        .filter(|r| !HIDDEN.contains(&s(r, "source").as_str()))
        .collect();
    main.sort_by_key(|r| std::cmp::Reverse(s(r, "created_at")));
    assert_eq!(
        s(main[0], "title"),
        "Investigate p95 latency spike on /v1/charges"
    );
    assert_eq!(
        s(main[19], "title"),
        "Review PR #1201: lazy-load product images"
    );
}

#[test]
fn blueprint_shows_100_runs_91_complete_4_failed_3_blocked_2_running() {
    let blueprint = list("blueprintRunIds");
    assert_eq!(blueprint.len(), 100);
    assert_eq!(
        count(blueprint.iter().copied(), |r| s(r, "state")),
        map(&[
            ("SUCCEEDED", 91),
            ("FAILED", 4),
            ("BLOCKED", 3),
            ("INPROGRESS", 2)
        ])
    );
    assert_eq!(
        count(blueprint.iter().copied(), position),
        map(&[
            ("delivery.triage", 4),
            ("delivery.plan", 1),
            ("delivery.implement", 4),
            ("end", 91)
        ])
    );
}

#[test]
fn seven_runs_need_a_human_triage_3_plan_1_implement_2_end_1() {
    let human: Vec<_> = list("blueprintRunIds")
        .into_iter()
        .filter(|r| r.get("needs_human").is_some())
        .collect();
    assert_eq!(human.len(), 7);
    assert_eq!(
        count(human.iter().copied(), position),
        map(&[
            ("delivery.triage", 3),
            ("delivery.plan", 1),
            ("delivery.implement", 2),
            ("end", 1)
        ])
    );
    let inbox = agentide::overview::dataset()["inbox"]["inboxItems"]
        .as_array()
        .unwrap();
    assert_eq!(inbox.len(), 7);
}

#[test]
fn three_pinned_runs_and_sub_runs_for_orchestration() {
    let top = list("topLevelRunIds");
    assert_eq!(
        top.iter()
            .filter(|r| r["preferences"]["pinned"] == true)
            .count(),
        3
    );
    let saved = top
        .iter()
        .find(|r| s(r, "title") == "Add saved carts for signed-in users")
        .unwrap();
    let index = by_id();
    let children = saved["children"].as_array().unwrap();
    assert!(!children.is_empty());
    for id in children {
        assert_eq!(index[id.as_str().unwrap()]["root_run_id"], saved["run_id"]);
    }
}

#[test]
fn every_run_has_a_log_and_score_targets_are_run_ids() {
    let data = agentide::overview::dataset();
    let index = by_id();
    let logs = data["runLogs"]["logs"].as_object().unwrap();
    assert_eq!(logs.len(), index.len());
    for log in logs.values() {
        for block in log["blocks"].as_array().unwrap() {
            if let Some(target) = block.get("target") {
                assert!(index.contains_key(target.as_str().unwrap()));
            }
        }
    }
}

#[test]
fn dataset_is_deterministic_across_processes() {
    let first = Command::new(env!("CARGO_BIN_EXE_overview-dataset"))
        .output()
        .unwrap();
    let second = Command::new(env!("CARGO_BIN_EXE_overview-dataset"))
        .output()
        .unwrap();
    assert!(first.status.success() && second.status.success());
    assert_eq!(first.stdout, second.stdout);
    let in_process = serde_json::to_string(agentide::overview::dataset()).unwrap();
    assert_eq!(
        String::from_utf8(first.stdout).unwrap().trim_end(),
        in_process
    );
}
