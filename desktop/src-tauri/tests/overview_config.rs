//! Checks the factory overview dataset against the numbers in `factory-overview/docs/SPEC.md`
//! (Mätserier, Benchmarks, Blueprint and the factory definition).
use serde_json::Value;

fn part(key: &str) -> &'static Value {
    &agentide::overview::dataset()[key]
}

fn list(value: &Value) -> &Vec<Value> {
    value.as_array().expect("a JSON array")
}

fn num(value: &Value) -> f64 {
    value.as_f64().expect("a JSON number")
}

/// Sum of one day field over "Last 90 days" (3 August to 1 November 2026).
fn sum_90d(field: &str) -> f64 {
    list(&part("metrics")["days"])
        .iter()
        .filter(|d| {
            d["day"].as_str().unwrap() >= "2026-08-03" && d["day"].as_str().unwrap() <= "2026-11-01"
        })
        .map(|d| num(&d[field]))
        .sum()
}

#[test]
fn metrics_series_keep_the_spec_totals() {
    let m = part("metrics");
    assert_eq!(list(&m["weekly"]["weeks"]).len(), 13);
    assert_eq!(m["weekly"]["series"].as_object().unwrap().len(), 16);
    let opened = list(&m["prsOpenedDaily"]);
    assert_eq!(opened.len(), 90);
    assert_eq!(opened.iter().map(num).sum::<f64>(), 313.0);
    assert_eq!(list(&m["days"]).len(), 98);
    assert_eq!(m["FIRST_DAY"], "2026-07-27");
    assert_eq!(m["LAST_DAY"], "2026-11-01");
    assert_eq!(m["DEFAULT_PRESET"], "90d");

    // Spend tab: $7,559 = 5,476 inference + 1,670 compute + 413 platform; 971.3 agent hours.
    assert_eq!(sum_90d("total").round(), 7559.0);
    assert!((sum_90d("total") - 7558.94).abs() < 0.005);
    assert_eq!(sum_90d("inference").round(), 5476.0);
    assert_eq!(sum_90d("compute").round(), 1670.0);
    assert_eq!(sum_90d("platform").round(), 413.0);
    assert_eq!(format!("{:.1}", sum_90d("agentSeconds") / 3600.0), "971.3");
    // Productivity tab: 313 opened, 300 merged, 12 abandoned.
    assert_eq!(sum_90d("opened"), 313.0);
    assert_eq!(sum_90d("merged"), 300.0);
    assert_eq!(sum_90d("abandoned"), 12.0);
    // Scorers tab: 852 runs evaluated.
    let evaluated: f64 = list(&m["days"])
        .iter()
        .flat_map(|d| {
            d["evals"]
                .as_object()
                .unwrap()
                .values()
                .map(|e| num(&e["n"]))
        })
        .sum();
    assert_eq!(evaluated, 852.0);
    // Leaderboards: harness spend adds up to the 90-day spend.
    let harness = &m["harnessSpend"];
    let harness_total = num(&harness["product"])
        + list(&harness["others"])
            .iter()
            .map(|r| num(&r["value"]))
            .sum::<f64>();
    assert_eq!(harness_total, 7559.0);
}

#[test]
fn benchmarks_match_the_spec() {
    let b = part("benchmarks");
    assert_eq!(list(&b["configs"]).len(), 6);
    let suites = list(&b["suites"]);
    assert_eq!(suites.len(), 2);
    assert_eq!(list(&suites[0]["runs"]).len(), 14);
    assert_eq!(list(&suites[1]["runs"]).len(), 6);
    assert_eq!(list(&suites[0]["tasks"]).len(), 3);
    assert_eq!(list(&suites[1]["tasks"]).len(), 3);

    let run = &list(&suites[0]["runs"])[0];
    assert_eq!(run["id"], "cr-15");
    assert_eq!(num(&run["cost"]), 84.72);
    let trials = list(&run["trials"]);
    assert_eq!(trials.len(), 36);
    assert_eq!(trials.iter().filter(|t| t["completed"] == true).count(), 32);
    assert_eq!(
        (trials.iter().map(|t| num(&t["cost"])).sum::<f64>() * 100.0).round(),
        8472.0
    );

    // Mean score per configuration on completed trials, rounded to two decimals.
    let mean = |config: &str, scorer: &str| {
        let scores: Vec<f64> = trials
            .iter()
            .filter(|t| t["configId"] == config && t["completed"] == true)
            .map(|t| num(&t["scores"][scorer]))
            .collect();
        (scores.iter().sum::<f64>() / scores.len() as f64 * 100.0).round() / 100.0
    };
    let expected = [
        ("opus-5.5", 1.0, 0.83),
        ("sonnet-5.5", 0.83, 0.83),
        ("claude-sonnet-5.5", 0.8, 0.6),
        ("gpt-6.2-sol", 0.67, 0.67),
        ("gemini-4-hydrogen", 0.6, 0.6),
        ("codex-gpt-6.2-sol", 0.5, 0.5),
    ];
    for (config, correctness, pr_quality) in expected {
        assert_eq!(
            mean(config, "correctness"),
            correctness,
            "{config} correctness"
        );
        assert_eq!(
            mean(config, "pr-quality"),
            pr_quality,
            "{config} pr-quality"
        );
    }
    assert_eq!(list(&part("b-benchmarks")["axes"]).len(), 8);
}

#[test]
fn blueprint_and_definition_files() {
    let f = part("factory");
    assert_eq!(list(&f["stages"]).len(), 10);
    assert_eq!(list(&f["transitions"]).len(), 13);
    let blueprint = part("a-blueprint");
    assert_eq!(list(&blueprint["stageKeys"]).len(), 10);
    assert_eq!(blueprint["transitionRules"].as_object().unwrap().len(), 13);
    assert_eq!(blueprint["stagePrompts"].as_object().unwrap().len(), 10);

    let files = list(&part("definitionFiles")["definitionFiles"]);
    assert_eq!(files.len(), 34);
    let yaml = files
        .iter()
        .find(|f| f["path"] == "factory.yaml")
        .expect("factory.yaml");
    assert!(!yaml["content"].as_str().unwrap().is_empty());
}
