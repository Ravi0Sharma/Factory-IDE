//! A run's chat log and timeline at a given time. The dataset ships every log as it was at CLOCK_START; a live run's
//! open ends (the running stage, the run itself) follow `now`, and score blocks get the scored run itself.
use anyhow::{Context, Result};
use serde::Deserialize;
use serde_json::{Value, json};

use super::js_round;
use super::runs::run;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Args {
    run_id: String,
    /// Factory time in ms.
    now: i64,
}

fn ms(run: &Value, key: &str) -> i64 {
    run[key]
        .as_str()
        .and_then(|t| chrono::DateTime::parse_from_rfc3339(t).ok())
        .map_or(0, |t| t.timestamp_millis())
}

fn running(run: &Value) -> bool {
    run["state"] == "INPROGRESS"
}

fn worked<'a>(log: &'a mut Value, id: &str) -> Option<&'a mut Value> {
    log["blocks"]
        .as_array_mut()?
        .iter_mut()
        .find(|b| b["type"] == "worked" && b["id"] == id)
}

fn set_ends(list: &mut Value, end: i64) {
    for item in list.as_array_mut().into_iter().flatten() {
        item["end"] = json!(end);
    }
}

fn extend_live(log: &mut Value, run: &Value, kids: &[&Value], now: i64) {
    if !run["root_run_id"].is_null() {
        if !running(run) {
            return;
        }
        let start = ms(run, "created_at");
        let end = now.max(start + 60_000);
        log["timeline"]["end"] = json!(end);
        set_ends(&mut log["timeline"]["bars"], end);
        set_ends(&mut log["timeline"]["stages"], end);
        if let Some(block) = worked(log, "worked") {
            block["seconds"] = json!(js_round((end - start) as f64 / 1000.0 * 0.85) as i64);
        }
        return;
    }
    let updated = ms(run, "updated_at");
    let end = if running(run) {
        now.max(updated)
    } else {
        updated
    };
    log["timeline"]["end"] = json!(end);
    for (i, child) in kids.iter().enumerate() {
        if running(child) {
            let bar_id = format!("b{i}");
            if let Some(bar) = log["timeline"]["bars"]
                .as_array_mut()
                .and_then(|bars| bars.iter_mut().find(|b| b["id"] == bar_id.as_str()))
            {
                bar["end"] = json!(end);
            }
            if let Some(stage) = log["timeline"]["stages"].get_mut(i) {
                stage["end"] = json!(end);
            }
        } else if i == kids.len() - 1 {
            let seconds = (js_round((end - ms(child, "updated_at")) as f64 / 1000.0) as i64).max(4);
            if let Some(block) = worked(log, &format!("worked-{i}")) {
                block["seconds"] = json!(seconds);
            }
        }
    }
}

/// Score blocks ship the scored run's id; answer with the run itself.
fn resolve_targets(log: &mut Value) {
    for block in log["blocks"].as_array_mut().into_iter().flatten() {
        if block["type"] != "score" {
            continue;
        }
        let target = block["target"].as_str().and_then(run).cloned();
        let obj = block.as_object_mut().expect("block is an object");
        match target {
            Some(r) => obj.insert("target".into(), r),
            None => obj.remove("target"),
        };
    }
}

pub fn build(a: &Args) -> Result<Value> {
    let r = run(&a.run_id).with_context(|| format!("Run {} not found.", a.run_id))?;
    let kids: Vec<&Value> = r["children"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|id| id.as_str().and_then(run))
        .collect();
    let mut log = super::super::dataset()["runLogs"]["logs"][&a.run_id].clone();
    if log.is_null() {
        anyhow::bail!("Run {} has no log.", a.run_id);
    }
    if running(r) || kids.iter().any(|k| running(k)) {
        extend_live(&mut log, r, &kids, a.now);
    }
    resolve_targets(&mut log);
    // The stage that is still going, for the "Running" row.
    log["active"] = kids
        .iter()
        .find(|k| running(k))
        .map_or(Value::Null, |k| (*k).clone());
    Ok(log)
}

#[cfg(test)]
mod tests {
    use super::*;

    const CLOCK_START: i64 = crate::overview::rng::CLOCK_START_MS;

    fn run_by_title(title: &str) -> &'static Value {
        super::super::runs::top_level()
            .iter()
            .find(|r| r["title"] == title)
            .copied()
            .unwrap()
    }

    #[test]
    fn finished_logs_match_the_dataset() {
        let r = run_by_title("Redact search queries from storefront API logs");
        let id = r["run_id"].as_str().unwrap();
        let log = build(&Args {
            run_id: id.into(),
            now: CLOCK_START + 3_600_000,
        })
        .unwrap();
        let shipped = &crate::overview::dataset()["runLogs"]["logs"][id];
        assert_eq!(log["blocks"], shipped["blocks"]);
        assert_eq!(log["timeline"], shipped["timeline"]);
        assert!(log["active"].is_null());
    }

    #[test]
    fn live_runs_follow_now() {
        let live = super::super::runs::top_level()
            .iter()
            .find(|r| running(r))
            .copied()
            .unwrap();
        let id = live["run_id"].as_str().unwrap();
        let later = CLOCK_START + 7_200_000;
        let log = build(&Args {
            run_id: id.into(),
            now: later,
        })
        .unwrap();
        assert_eq!(log["timeline"]["end"], json!(later));
        assert_eq!(log["active"]["state"], "INPROGRESS");
    }

    #[test]
    fn score_blocks_carry_the_scored_run() {
        let judge = super::super::runs::top_level()
            .iter()
            .find(|r| r["source"] == "RUN_SCORER")
            .copied()
            .unwrap();
        let log = build(&Args {
            run_id: judge["run_id"].as_str().unwrap().into(),
            now: CLOCK_START,
        })
        .unwrap();
        let score = log["blocks"]
            .as_array()
            .unwrap()
            .iter()
            .find(|b| b["type"] == "score")
            .unwrap();
        assert!(score["target"]["run_id"].is_string());
    }
}
