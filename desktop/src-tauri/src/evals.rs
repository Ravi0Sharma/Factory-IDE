use crate::{array, store::now};
use anyhow::{Context, Result, ensure};
use serde_json::{Value, json};
use std::collections::HashMap;

fn label(v: &Value) -> Result<&str> {
    Ok(v.as_str()
        .filter(|s| s.chars().count() <= 200 && !s.trim().is_empty())
        .context("Enter all experiment labels.")?
        .trim())
}
fn count(v: &Value, min: u64, max: u64) -> Result<u64> {
    v.as_u64()
        .filter(|n| (min..=max).contains(n))
        .context("Invalid experiment count or threshold.")
}
pub fn create(v: &Value) -> Result<Value> {
    Ok(
        json!({"skill":label(&v["skill"])?,"model":label(&v["model"])?,"budget":count(&v["budget"],1,1_000_000_000)?,
        "minPass":count(&v["minPass"],0,100)?,"maxCost":count(&v["maxCost"],1,1000)?,"pairs":[],"created":now()}),
    )
}
fn observation(v: &Value, budget: u64) -> Result<Value> {
    let mut result = json!({"passed":v["passed"].as_bool().context("Record whether each variant passed.")?,"tokens":count(&v["tokens"],1,budget)?});
    for k in ["seconds", "repairs", "missed", "alarms"] {
        result[k] = json!(count(&v[k], 0, 1_000_000_000)?);
    }
    Ok(result)
}
pub fn pair(experiments: &mut [Value], v: &Value) -> Result<()> {
    let exp = experiments
        .iter_mut()
        .find(|e| e["created"] == v["created"])
        .context("Unknown experiment.")?;
    let task = label(&v["task"])?;
    let holdout = v["holdout"] == true;
    let budget = exp["budget"].as_u64().context("Missing budget.")?;
    let pairs = exp["pairs"].as_array_mut().context("Missing pairs.")?;
    ensure!(
        !pairs
            .iter()
            .any(|p| p["task"] == task && p["holdout"] != holdout),
        "Use different tasks for development and held-out evaluation."
    );
    pairs.push(
        json!({"task":task,"baseline":label(&v["baseline"])?,"holdout":holdout,"recorded":now(),
        "without":observation(&v["without"],budget)?,"with":observation(&v["with"],budget)?}),
    );
    Ok(())
}
fn compare(exp: &Value, holdout: bool) -> Value {
    let pairs = array(&exp["pairs"])
        .iter()
        .filter(|p| p["holdout"] == holdout)
        .collect::<Vec<_>>();
    if pairs.is_empty() {
        return Value::Null;
    }
    let mut sets = HashMap::new();
    for p in &pairs {
        *sets.entry((&p["task"], &p["baseline"])).or_insert(0) += 1;
    }
    let summarize = |key: &str| {
        let sum = |k: &str| pairs.iter().filter_map(|p| p[key][k].as_u64()).sum::<u64>();
        let rate = 100.0 * pairs.iter().filter(|p| p[key]["passed"] == true).count() as f64
            / pairs.len() as f64;
        json!({"passRate":rate,"misses":sum("missed"),"falseAlarms":sum("alarms"),"repairs":sum("repairs"),"seconds":sum("seconds"),"tokens":sum("tokens")})
    };
    let control = summarize("without");
    let trial = summarize("with");
    let n = |v: &Value, k: &str| v[k].as_f64().unwrap_or_default();
    let pass = n(&trial, "passRate") - n(&control, "passRate");
    let lower = |key: &str| n(&trial, key) - n(&control, key);
    let acceptable = n(&trial, "passRate") >= n(exp, "minPass")
        && pass >= 0.0
        && lower("misses") <= 0.0
        && lower("falseAlarms") <= 0.0
        && n(&trial, "tokens") * 100.0 <= n(&control, "tokens") * n(exp, "maxCost");
    let improvement = pass > 0.0
        || ["misses", "falseAlarms", "tokens"]
            .iter()
            .any(|k| lower(k) < 0.0);
    json!({"count":pairs.len(),"control":control,"trial":trial,"repeated":sets.values().all(|n|*n>=2),"acceptable":acceptable,"improvement":improvement})
}
pub fn report(exp: &Value) -> Value {
    let mut out = exp.clone();
    out["development"] = compare(exp, false);
    out["holdout"] = compare(exp, true);
    let candidate = ["development", "holdout"].iter().all(|k| {
        ["repeated", "acceptable", "improvement"]
            .iter()
            .all(|f| out[k][f] == true)
    });
    out["candidate"] = json!(candidate);
    out
}
