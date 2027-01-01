//! Benchmark results for the suite and results pages: scores per configuration and task, the summary, missing
//! trials, the heatmaps, the cost breakdown, sorting and the link from a trial to its run.
use anyhow::{Context, Result};
use serde::Deserialize;
use serde_json::{Map, Value, json};
use std::cmp::Ordering;

use super::js_round;
use super::runs::{collate, top_level};

const SCORERS: [&str; 2] = ["correctness", "pr-quality"];

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RunArgs {
    suite_id: String,
    run_id: String,
    /// Only tasks with one of these tags (all tasks when empty).
    #[serde(default)]
    tags: Vec<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SortArgs {
    #[serde(flatten)]
    run: RunArgs,
    /// `name`, `completed` or an axis id; unknown keys sort by Overall.
    key: String,
    /// `asc` or `desc` (default).
    #[serde(default)]
    dir: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SuiteArgs {
    suite_id: String,
}

fn list<'a>(v: &'a Value) -> impl Iterator<Item = &'a Value> + 'a {
    v.as_array().into_iter().flatten()
}

fn data() -> &'static Value {
    &super::super::dataset()["benchmarks"]
}

fn suite(id: &str) -> Result<&'static Value> {
    list(&data()["suites"])
        .find(|s| s["id"] == id)
        .with_context(|| format!("There is no benchmark called “{id}”."))
}

fn suite_run(a: &RunArgs) -> Result<(&'static Value, &'static Value)> {
    let s = suite(&a.suite_id)?;
    let r = list(&s["runs"])
        .find(|r| r["id"] == a.run_id.as_str())
        .context("This benchmark run does not exist.")?;
    Ok((s, r))
}

fn config(id: &str) -> Value {
    list(&data()["configs"])
        .find(|c| c["id"] == id)
        .cloned()
        .unwrap_or(Value::Null)
}

fn num(v: &Value, key: &str) -> f64 {
    v[key].as_f64().unwrap_or(0.0)
}

fn completed(t: &Value) -> bool {
    t["completed"] == true
}

fn mean(l: &[f64]) -> Option<f64> {
    (!l.is_empty()).then(|| l.iter().fold(0.0, |a, b| a + b) / l.len() as f64)
}

fn mean_of(trials: &[&Value], get: impl Fn(&Value) -> f64) -> f64 {
    mean(&trials.iter().map(|t| get(t)).collect::<Vec<_>>()).unwrap_or(0.0)
}

/// Mean score per scorer over trials that have one, and Overall as the mean of those.
fn scores(done: &[&Value]) -> (Map<String, Value>, Option<f64>) {
    let mut scorer = Map::new();
    let mut vals = vec![];
    for key in SCORERS {
        let m = mean(
            &done
                .iter()
                .filter_map(|t| t["scores"][key].as_f64())
                .collect::<Vec<_>>(),
        );
        vals.extend(m);
        scorer.insert(key.into(), json!(m));
    }
    (scorer, mean(&vals))
}

fn tasks_with_tags<'a>(suite: &'a Value, tags: &[String]) -> Vec<&'a Value> {
    list(&suite["tasks"])
        .filter(|t| {
            tags.is_empty() || list(&t["tags"]).any(|x| tags.iter().any(|tag| x == tag.as_str()))
        })
        .collect()
}

fn ids<'a>(tasks: &[&'a Value]) -> Vec<&'a str> {
    tasks.iter().filter_map(|t| t["id"].as_str()).collect()
}

/// One result per configuration of the run, over the given tasks (all when `None`).
fn config_results(run: &Value, tasks: Option<&[&str]>) -> Vec<Value> {
    list(&run["configIds"])
        .filter_map(Value::as_str)
        .map(|id| {
            let trials: Vec<&Value> = list(&run["trials"])
                .filter(|t| t["configId"] == id)
                .filter(|t| tasks.is_none_or(|ts| ts.iter().any(|x| t["taskId"] == *x)))
                .collect();
            let done: Vec<&Value> = trials.iter().copied().filter(|t| completed(t)).collect();
            let (scorer, overall) = scores(&done);
            json!({
                "config": config(id),
                "trials": trials,
                "completed": done.len(),
                "missing": trials.len() - done.len(),
                "scorer": scorer,
                "overall": overall,
                "avgCost": mean_of(&done, |t| num(t, "cost")),
                "avgTime": mean_of(&done, |t| num(t, "timeS")),
                "totalCost": done.iter().fold(0.0, |a, t| a + num(t, "cost")),
                "inputTokens": mean_of(&done, |t| num(t, "inputTokens")),
                "cacheRead": mean_of(&done, |t| num(t, "cacheRead")),
                "cacheWrite": mean_of(&done, |t| num(t, "cacheWrite")),
                "avgTurns": mean_of(&done, |t| t["turns"]["implementer"].as_f64().unwrap_or(0.0)),
            })
        })
        .collect()
}

fn task_results(run: &Value, config_id: &str, tasks: &[&Value]) -> Vec<Value> {
    tasks
        .iter()
        .map(|task| {
            let trials: Vec<&Value> =
                list(&run["trials"]).filter(|t| t["configId"] == config_id && t["taskId"] == task["id"]).collect();
            let done: Vec<&Value> = trials.iter().copied().filter(|t| completed(t)).collect();
            let (scorer, overall) = scores(&done);
            json!({ "task": task, "trials": trials, "scorer": scorer, "overall": overall, "completed": done.len() })
        })
        .collect()
}

/// Mean score per task and configuration for the heatmap. `partial` when only some trials have a score.
fn heat_cell(run: &Value, task_id: &str, config_id: &str, key: &str) -> Value {
    let trials: Vec<&Value> = list(&run["trials"])
        .filter(|t| t["taskId"] == task_id && t["configId"] == config_id)
        .collect();
    let scored: Vec<f64> = trials
        .iter()
        .filter_map(|t| t["scores"][key].as_f64())
        .collect();
    json!({ "value": mean(&scored), "partial": !scored.is_empty() && scored.len() < trials.len() })
}

fn cmp(a: f64, b: f64) -> Ordering {
    a.partial_cmp(&b).unwrap_or(Ordering::Equal)
}

/// The best configuration overall, the most points per dollar and the cheapest, over scored configurations.
fn summary(run: &Value) -> Value {
    let results: Vec<Value> = config_results(run, None)
        .into_iter()
        .filter(|r| !r["overall"].is_null())
        .collect();
    let first = |mut l: Vec<&Value>, by: &dyn Fn(&Value, &Value) -> Ordering| {
        l.sort_by(|a, b| by(a, b));
        l.first().map_or(Value::Null, |r| (*r).clone())
    };
    let all = || results.iter().collect::<Vec<_>>();
    let ratio = |r: &Value| num(r, "overall") / num(r, "avgCost");
    json!({
        "winner": first(all(), &|a, b| cmp(num(b, "overall"), num(a, "overall")).then(cmp(num(a, "avgCost"), num(b, "avgCost")))),
        "efficient": first(all(), &|a, b| cmp(ratio(b), ratio(a))),
        "cheapest": first(all(), &|a, b| cmp(num(a, "avgCost"), num(b, "avgCost"))),
        "completed": list(&run["trials"]).filter(|t| completed(t)).count(),
        "total": list(&run["trials"]).count(),
    })
}

fn status(run: &Value) -> Value {
    let total = list(&run["trials"]).count();
    let done = list(&run["trials"]).filter(|t| completed(t)).count();
    if done == total {
        json!({ "label": "Completed", "complete": true })
    } else {
        json!({ "label": format!("{done} of {total} completed"), "complete": false })
    }
}

/// Split a total cost into inference, compute and platform. The parts always add up to the total in cents.
fn cost_breakdown(total: f64) -> Value {
    let cents = js_round(total * 100.0);
    let inference = js_round(cents * 0.86);
    let compute = js_round(cents * 0.11);
    json!({ "inference": inference / 100.0, "compute": compute / 100.0, "platform": (cents - inference - compute) / 100.0 })
}

fn tag_counts(suite: &Value) -> Map<String, Value> {
    let mut counts = Map::new();
    for tag in list(&suite["tasks"])
        .flat_map(|t| list(&t["tags"]))
        .filter_map(Value::as_str)
    {
        let n = counts.get(tag).and_then(Value::as_u64).unwrap_or(0);
        counts.insert(tag.into(), json!(n + 1));
    }
    counts
}

/// Each trial links to one of the hidden BENCHMARK_TRIAL runs of the same suite, chosen deterministically.
fn trial_run_id(suite: &Value, trial_id: &str) -> Value {
    let name = suite["name"].as_str().unwrap_or_default();
    let pool: Vec<&Value> = top_level()
        .iter()
        .copied()
        .filter(|r| {
            r["source"] == "BENCHMARK_TRIAL"
                && r["title"].as_str().is_some_and(|t| t.starts_with(name))
        })
        .collect();
    if pool.is_empty() {
        return Value::Null;
    }
    let h = trial_id
        .encode_utf16()
        .fold(0u32, |h, c| h.wrapping_mul(31).wrapping_add(c as u32));
    pool[h as usize % pool.len()]["run_id"].clone()
}

/// Everything the results page shows for a run and a tag selection.
pub fn run(a: &RunArgs) -> Result<Value> {
    let (suite, run) = suite_run(a)?;
    let tasks = tasks_with_tags(suite, &a.tags);
    let results = config_results(run, Some(&ids(&tasks)));
    let mut task_rows = Map::new();
    let mut heat = Map::new();
    for key in SCORERS {
        let mut by_task = Map::new();
        for task in &tasks {
            let task_id = task["id"].as_str().unwrap_or_default();
            let cells: Map<String, Value> = list(&run["configIds"])
                .filter_map(Value::as_str)
                .map(|c| (c.to_string(), heat_cell(run, task_id, c, key)))
                .collect();
            by_task.insert(task_id.into(), cells.into());
        }
        heat.insert(key.into(), by_task.into());
    }
    for c in list(&run["configIds"]).filter_map(Value::as_str) {
        task_rows.insert(c.into(), task_results(run, c, &tasks).into());
    }
    let missing: Vec<Value> = config_results(run, None)
        .into_iter()
        .filter(|r| r["missing"].as_u64() > Some(0))
        .map(|r| {
            json!({ "config": r["config"], "completed": r["completed"], "missing": r["missing"], "total": list(&r["trials"]).count() })
        })
        .collect();
    let trial_runs: Map<String, Value> = list(&run["trials"])
        .filter_map(|t| t["id"].as_str())
        .map(|id| (id.to_string(), trial_run_id(suite, id)))
        .collect();
    Ok(json!({
        "tasks": tasks,
        "results": results,
        "summary": summary(run),
        "status": status(run),
        "cost": cost_breakdown(num(run, "cost")),
        "tagCounts": tag_counts(suite),
        "missing": missing,
        "taskResults": task_rows,
        "heat": heat,
        "trialRuns": trial_runs,
    }))
}

/// Configuration ids of a run's results, sorted by a column. Ties go by name.
pub fn sort(a: &SortArgs) -> Result<Value> {
    let (suite, run) = suite_run(&a.run)?;
    let tasks = tasks_with_tags(suite, &a.run.tags);
    let mut results = config_results(run, Some(&ids(&tasks)));
    let key = a.key.as_str();
    let name = |r: &Value| r["config"]["name"].as_str().unwrap_or_default().to_string();
    let value = |r: &Value| {
        let v = match key {
            "completed" => &r["completed"],
            "correctness" | "pr-quality" => &r["scorer"][key],
            "overall" | "avgCost" | "avgTime" | "inputTokens" | "cacheRead" | "cacheWrite" => {
                &r[key]
            }
            _ => &r["overall"],
        };
        v.as_f64().unwrap_or(f64::NEG_INFINITY)
    };
    let desc = a.dir.as_deref() != Some("asc");
    results.sort_by(|x, y| {
        let c = if key == "name" {
            collate(&name(x), &name(y))
        } else {
            cmp(value(x), value(y))
        };
        (if desc { c.reverse() } else { c }).then_with(|| collate(&name(x), &name(y)))
    });
    Ok(results.iter().map(|r| r["config"]["id"].clone()).collect())
}

/// Status of every run of a suite ("Completed" or "32 of 36 completed"), by run id.
pub fn statuses(a: &SuiteArgs) -> Result<Value> {
    let s = suite(&a.suite_id)?;
    Ok(list(&s["runs"])
        .filter_map(|r| Some((r["id"].as_str()?.to_string(), status(r))))
        .collect::<Map<_, _>>()
        .into())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn args(tags: &[&str]) -> RunArgs {
        RunArgs {
            suite_id: "checkout-regressions".into(),
            run_id: "cr-15".into(),
            tags: tags.iter().map(|t| t.to_string()).collect(),
        }
    }

    fn round(v: &Value) -> Option<f64> {
        v.as_f64().map(|x| js_round(x * 100.0) / 100.0)
    }

    #[test]
    fn matches_the_spec_scores_per_configuration() {
        let view = run(&args(&[])).unwrap();
        let scores: Vec<(String, [Option<f64>; 3])> = list(&view["results"])
            .map(|r| {
                let id = r["config"]["id"].as_str().unwrap().to_string();
                (
                    id,
                    [
                        round(&r["scorer"]["correctness"]),
                        round(&r["scorer"]["pr-quality"]),
                        round(&r["overall"]),
                    ],
                )
            })
            .collect();
        assert_eq!(
            scores[0],
            ("opus-5.5".into(), [Some(1.0), Some(0.83), Some(0.92)])
        );
        assert_eq!(
            scores[5],
            (
                "codex-gpt-6.2-sol".into(),
                [Some(0.5), Some(0.5), Some(0.5)]
            )
        );
        assert_eq!(view["summary"]["winner"]["config"]["id"], "opus-5.5");
        assert_eq!(
            (
                view["summary"]["completed"].as_u64(),
                view["summary"]["total"].as_u64()
            ),
            (Some(32), Some(36))
        );
        assert_eq!(view["status"]["label"], "32 of 36 completed");
    }

    #[test]
    fn lists_missing_trials_and_splits_cost_exactly() {
        let view = run(&args(&[])).unwrap();
        let missing: Vec<_> = list(&view["missing"])
            .map(|m| (m["config"]["id"].clone(), m["missing"].clone()))
            .collect();
        assert_eq!(
            missing,
            [
                (json!("claude-sonnet-5.5"), json!(1)),
                (json!("gemini-4-hydrogen"), json!(1)),
                (json!("codex-gpt-6.2-sol"), json!(2))
            ]
        );
        let c = &view["cost"];
        assert_eq!(
            js_round((num(c, "inference") + num(c, "compute") + num(c, "platform")) * 100.0),
            8472.0
        );
    }

    #[test]
    fn tags_filter_tasks_and_results() {
        let view = run(&args(&["offline"])).unwrap();
        assert_eq!(view["tasks"].as_array().unwrap().len(), 1);
        let codex = list(&view["results"])
            .find(|r| r["config"]["id"] == "codex-gpt-6.2-sol")
            .unwrap();
        assert!(codex["overall"].is_null());
    }

    #[test]
    fn sorts_by_any_column_in_both_directions() {
        let first = |key: &str, dir: &str| {
            sort(&SortArgs {
                run: args(&[]),
                key: key.into(),
                dir: Some(dir.into()),
            })
            .unwrap()[0]
                .clone()
        };
        assert_eq!(first("overall", "desc"), "opus-5.5");
        assert_eq!(first("overall", "asc"), "codex-gpt-6.2-sol");
        assert_eq!(first("name", "asc"), "claude-sonnet-5.5");
    }
}
