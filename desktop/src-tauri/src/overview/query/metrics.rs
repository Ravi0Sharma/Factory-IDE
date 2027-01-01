//! Metrics page maths: sums a date range of the daily series (with the User and Automation filters), compares it
//! with the previous period and buckets it into daily or weekly chart points.
use super::js_round;
use anyhow::{Context, Result};
use chrono::{Datelike, Duration, NaiveDate};
use serde::Deserialize;
use serde_json::{Map, Value, json};
use std::collections::BTreeMap;
use std::sync::OnceLock;

/// The factory-wide cost per merged PR, used for automations without their own figure.
const FACTORY_COST_PER_PR: f64 = 17.93;

#[derive(Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
struct Day {
    day: String,
    inference: f64,
    compute: f64,
    platform: f64,
    total: f64,
    agent_seconds: f64,
    runs: f64,
    merged: f64,
    opened: f64,
    abandoned: f64,
    cost_per_pr: f64,
    kickoff: f64,
    first_review: f64,
    review_to_merge: f64,
    cycle: f64,
    revert_rate: f64,
    touchpoints: f64,
    evals: BTreeMap<String, Evals>,
}

#[derive(Deserialize, Clone, Copy, Default)]
struct Evals {
    n: f64,
    pass: f64,
}

#[derive(Deserialize)]
struct Ranked {
    id: String,
    value: f64,
}

#[derive(Deserialize)]
struct AgentShare {
    key: String,
    share: f64,
}

struct Data {
    days: Vec<Day>,
    user_share: BTreeMap<String, f64>,
    automation_share: Map<String, Value>,
    cost_per_pr_by_user: Vec<Ranked>,
    cost_per_pr_by_automation: Vec<Ranked>,
    agent_hour_share: Vec<AgentShare>,
    scorers: Vec<String>,
}

fn data() -> &'static Data {
    static DATA: OnceLock<Data> = OnceLock::new();
    DATA.get_or_init(|| {
        let m = &super::super::dataset()["metrics"];
        fn part<T: serde::de::DeserializeOwned>(m: &Value, key: &str) -> T {
            serde_json::from_value(m[key].clone()).unwrap_or_else(|e| panic!("metrics.{key}: {e}"))
        }
        Data {
            days: part(m, "days"),
            user_share: part(m, "userShare"),
            automation_share: part(m, "automationShare"),
            cost_per_pr_by_user: part(m, "costPerPrByUser"),
            cost_per_pr_by_automation: part(m, "costPerPrByAutomation"),
            agent_hour_share: part(m, "agentHourShare"),
            scorers: m["scorerEvaluations"]
                .as_object()
                .map(|o| o.keys().cloned().collect())
                .unwrap_or_default(),
        }
    })
}

#[derive(Deserialize, Clone, Debug, PartialEq)]
pub struct Range {
    pub from: String,
    pub to: String,
}

#[derive(Deserialize, Default, Clone)]
#[serde(default)]
pub struct Filters {
    users: Vec<String>,
    automations: Vec<String>,
}

#[derive(Deserialize)]
pub struct Args {
    range: Range,
    #[serde(default)]
    filters: Filters,
    granularity: Option<String>,
}

// Sums fold from 0.0: Rust's float `sum` of nothing is -0.0, which JavaScript tells apart from 0.

fn date(day: &str) -> Result<NaiveDate> {
    NaiveDate::parse_from_str(day, "%Y-%m-%d").with_context(|| format!("Invalid day {day}."))
}

fn add_days(day: &str, n: i64) -> Result<String> {
    Ok((date(day)? + Duration::days(n))
        .format("%Y-%m-%d")
        .to_string())
}

fn days_between(from: &str, to: &str) -> Result<i64> {
    Ok((date(to)? - date(from)?).num_days() + 1)
}

pub fn previous_range(r: &Range) -> Result<Range> {
    let n = days_between(&r.from, &r.to)?;
    Ok(Range {
        from: add_days(&r.from, -n)?,
        to: add_days(&r.from, -1)?,
    })
}

fn in_range(r: &Range) -> Vec<&'static Day> {
    data()
        .days
        .iter()
        .filter(|d| d.day >= r.from && d.day <= r.to)
        .collect()
}

fn shares(f: &Filters) -> f64 {
    let d = data();
    let u = if f.users.is_empty() {
        1.0
    } else {
        f.users
            .iter()
            .map(|id| d.user_share.get(id).copied().unwrap_or(0.0))
            .fold(0.0, |a, b| a + b)
    };
    let a = if f.automations.is_empty() {
        1.0
    } else {
        f.automations
            .iter()
            .map(|id| {
                d.automation_share
                    .get(id)
                    .and_then(Value::as_f64)
                    .unwrap_or(0.0)
            })
            .fold(0.0, |a, b| a + b)
    };
    u * a
}

/// How the selected people and automations differ from the factory average in cost per merged PR.
fn cost_per_pr_factor(f: &Filters) -> f64 {
    let d = data();
    let share = |id: &str| d.user_share.get(id).copied().unwrap_or(f64::NAN);
    let overall: f64 = d
        .cost_per_pr_by_user
        .iter()
        .map(|r| r.value * share(&r.id))
        .fold(0.0, |a, b| a + b);
    let mut factor = 1.0;
    if !f.users.is_empty() {
        let selected: Vec<&Ranked> = d
            .cost_per_pr_by_user
            .iter()
            .filter(|r| f.users.contains(&r.id))
            .collect();
        let w: f64 = selected
            .iter()
            .map(|r| share(&r.id))
            .fold(0.0, |a, b| a + b);
        if w > 0.0 {
            factor *= selected
                .iter()
                .map(|r| r.value * share(&r.id))
                .fold(0.0, |a, b| a + b)
                / w
                / overall;
        }
    }
    if !f.automations.is_empty() {
        let values: Vec<f64> = f
            .automations
            .iter()
            .map(|id| {
                d.cost_per_pr_by_automation
                    .iter()
                    .find(|r| &r.id == id)
                    .map_or(FACTORY_COST_PER_PR, |r| r.value)
            })
            .collect();
        factor *= values.iter().fold(0.0, |a, b| a + b) / values.len() as f64 / FACTORY_COST_PER_PR;
    }
    factor
}

/// Weighted by merged PRs; a plain average when nothing merged; None without rows.
fn weighted(rows: &[&Day], key: fn(&Day) -> f64) -> Option<f64> {
    if rows.is_empty() {
        return None;
    }
    let w: f64 = rows.iter().map(|r| r.merged).fold(0.0, |a, b| a + b);
    if w == 0.0 {
        return Some(rows.iter().map(|r| key(r)).fold(0.0, |a, b| a + b) / rows.len() as f64);
    }
    Some(
        rows.iter()
            .map(|r| key(r) * r.merged)
            .fold(0.0, |a, b| a + b)
            / w,
    )
}

fn median(list: &mut [f64]) -> f64 {
    list.sort_by(f64::total_cmp);
    let mid = list.len() / 2;
    if list.len() % 2 == 1 {
        list[mid]
    } else {
        (list[mid - 1] + list[mid]) / 2.0
    }
}

struct Bucket {
    key: String,
    rows: Vec<&'static Day>,
}

/// Daily buckets up to 31 days, otherwise weeks starting on Monday (matching the weekly CSV).
fn buckets(range: &Range, granularity: Option<&str>) -> Result<Vec<Bucket>> {
    let weekly = match granularity {
        Some(g) => g == "week",
        None => days_between(&range.from, &range.to)? > 31,
    };
    let mut out: Vec<Bucket> = Vec::new();
    for row in in_range(range) {
        let key = if weekly {
            let dow = date(&row.day)?.weekday().num_days_from_monday() as i64;
            add_days(&row.day, -dow)?
        } else {
            row.day.clone()
        };
        match out.last_mut() {
            Some(b) if b.key == key => b.rows.push(row),
            _ => out.push(Bucket {
                key,
                rows: vec![row],
            }),
        }
    }
    Ok(out)
}

pub fn totals(range: &Range, f: &Filters) -> Result<Value> {
    let rows = in_range(range);
    let k = shares(f);
    let sum = |key: fn(&Day) -> f64| rows.iter().map(|r| key(r)).fold(0.0, |a, b| a + b) * k;
    let merged = js_round(sum(|r| r.merged));
    let total = sum(|r| r.total);
    let agent_seconds = sum(|r| r.agent_seconds);
    let has_merged = merged != 0.0;
    let when = |v: Option<f64>| if has_merged { v } else { None };
    let cost_per_pr = has_merged
        .then(|| weighted(&rows, |r| r.cost_per_pr).unwrap_or(0.0) * cost_per_pr_factor(f));
    let kickoff = when(weighted(&rows, |r| r.kickoff));
    let first_review = when(weighted(&rows, |r| r.first_review));
    let cycle = when(weighted(&rows, |r| r.cycle));
    // The end-to-end cycle is split in three steps; the last step is what remains of the weighted cycle time.
    let review_to_merge = match (cycle, kickoff, first_review) {
        (Some(c), Some(k), Some(f)) => Some(c - k - f),
        _ => None,
    };
    let mut week_cycles: Vec<f64> = buckets(range, Some("week"))?
        .iter()
        .filter(|b| b.rows.iter().any(|r| r.merged > 0.0))
        .map(|b| b.rows[0].cycle)
        .collect();
    let mut scorer = Map::new();
    let (mut evaluated, mut passed) = (0.0, 0.0);
    for s in &data().scorers {
        let get = |r: &Day| r.evals.get(s).copied().unwrap_or_default();
        let n = js_round(rows.iter().map(|r| get(r).n).fold(0.0, |a, b| a + b) * k);
        let pass = js_round(rows.iter().map(|r| get(r).pass).fold(0.0, |a, b| a + b) * k);
        evaluated += n;
        passed += pass;
        scorer.insert(
            s.clone(),
            json!({ "n": n, "pass": pass, "rate": (n != 0.0).then(|| pass / n) }),
        );
    }
    Ok(json!({
        "days": rows.len(),
        "total": total,
        "inference": sum(|r| r.inference),
        "compute": sum(|r| r.compute),
        "platform": sum(|r| r.platform),
        "agentSeconds": agent_seconds,
        "runs": js_round(sum(|r| r.runs)),
        "merged": merged,
        "opened": js_round(sum(|r| r.opened)),
        "abandoned": js_round(sum(|r| r.abandoned)),
        "costPerPr": cost_per_pr,
        "prsPer1k": cost_per_pr.filter(|c| *c != 0.0).map(|c| 1000.0 / c),
        "agentHoursPerPr": has_merged.then(|| agent_seconds / 3600.0 / merged),
        "kickoff": kickoff,
        "firstReview": first_review,
        "reviewToMerge": review_to_merge,
        "cycle": cycle,
        "medianCycle": (!week_cycles.is_empty()).then(|| median(&mut week_cycles)),
        "revertRate": when(weighted(&rows, |r| r.revert_rate)),
        "touchpoints": when(weighted(&rows, |r| r.touchpoints)),
        "evaluated": evaluated,
        "passRate": (evaluated != 0.0).then(|| passed / evaluated),
        "scorer": scorer,
    }))
}

pub fn points(range: &Range, f: &Filters, granularity: Option<&str>) -> Result<Value> {
    let d = data();
    let k = shares(f);
    let cf = cost_per_pr_factor(f);
    let list: Vec<Value> = buckets(range, granularity)?
        .iter()
        .map(|b| {
            let s = |key: fn(&Day) -> f64| b.rows.iter().map(|r| key(r)).fold(0.0, |a, b| a + b);
            let merged = s(|r| r.merged) * k;
            let hours = s(|r| r.agent_seconds) * k / 3600.0;
            let mut point = json!({
                "date": b.key,
                "total": s(|r| r.total) * k,
                "inference": s(|r| r.inference) * k,
                "compute": s(|r| r.compute) * k,
                "platform": s(|r| r.platform) * k,
                "hours": hours,
                "opened": js_round(s(|r| r.opened) * k),
                "shipped": js_round(merged),
                "abandoned": js_round(s(|r| r.abandoned) * k),
                "costPerPr": (merged != 0.0).then(|| weighted(&b.rows, |r| r.cost_per_pr).unwrap_or(0.0) * cf),
                "cycle": weighted(&b.rows, |r| r.cycle),
                "kickoff": weighted(&b.rows, |r| r.kickoff),
                "firstReview": weighted(&b.rows, |r| r.first_review),
                "reviewToMerge": weighted(&b.rows, |r| r.review_to_merge),
                "revertRate": weighted(&b.rows, |r| r.revert_rate),
                "touchpoints": weighted(&b.rows, |r| r.touchpoints),
            });
            let obj = point.as_object_mut().expect("point is an object");
            for a in &d.agent_hour_share {
                obj.insert(a.key.clone(), json!(hours * a.share));
            }
            for sc in &d.scorers {
                let get = |r: &Day| r.evals.get(sc).copied().unwrap_or_default();
                let n: f64 = b.rows.iter().map(|r| get(r).n).fold(0.0, |a, b| a + b);
                let pass: f64 = b.rows.iter().map(|r| get(r).pass).fold(0.0, |a, b| a + b);
                obj.insert(sc.clone(), json!((n != 0.0).then(|| pass / n)));
            }
            point
        })
        .collect();
    Ok(json!(list))
}

/// Spend per automation over time: the period's spend (User filter only) split by each automation's share.
fn spend_by_automation(range: &Range, f: &Filters, granularity: &str) -> Result<Value> {
    let users = Filters {
        users: f.users.clone(),
        automations: vec![],
    };
    let list = points(range, &users, Some(granularity))?;
    let rows: Vec<Value> = list
        .as_array()
        .into_iter()
        .flatten()
        .map(|p| {
            let total = p["total"].as_f64().unwrap_or(0.0);
            let mut row = Map::new();
            row.insert("date".into(), p["date"].clone());
            for (id, share) in &data().automation_share {
                row.insert(id.clone(), json!(total * share.as_f64().unwrap_or(0.0)));
            }
            Value::Object(row)
        })
        .collect();
    Ok(json!(rows))
}

/// Everything the Metrics page shows for one range and filter selection.
pub fn view(a: &Args) -> Result<Value> {
    let weekly = days_between(&a.range.from, &a.range.to)? > 31;
    Ok(json!({
        "cur": totals(&a.range, &a.filters)?,
        "prev": totals(&previous_range(&a.range)?, &a.filters)?,
        "points": points(&a.range, &a.filters, None)?,
        "daily": points(&a.range, &a.filters, Some("day"))?,
        "weeklyPts": points(&a.range, &a.filters, Some("week"))?,
        "weekly": weekly,
        "spendByAutomation": spend_by_automation(&a.range, &a.filters, if weekly { "week" } else { "day" })?,
    }))
}

pub fn query(method: &str, a: &Args) -> Result<Value> {
    Ok(match method {
        "totals" => totals(&a.range, &a.filters)?,
        "points" => points(&a.range, &a.filters, a.granularity.as_deref())?,
        "buckets" => json!(
            buckets(&a.range, a.granularity.as_deref())?
                .iter()
                .map(|b| &b.key)
                .collect::<Vec<_>>()
        ),
        "previousRange" => {
            let r = previous_range(&a.range)?;
            json!({ "from": r.from, "to": r.to })
        }
        _ => view(a)?,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn range(from: &str, to: &str) -> Range {
        Range {
            from: from.into(),
            to: to.into(),
        }
    }
    const R90: (&str, &str) = ("2026-08-03", "2026-11-01");

    #[test]
    fn previous_period_and_buckets() {
        assert_eq!(
            previous_range(&range("2026-10-01", "2026-10-10")).unwrap(),
            range("2026-09-21", "2026-09-30")
        );
        assert_eq!(buckets(&range(R90.0, R90.1), None).unwrap().len(), 13);
        assert_eq!(
            buckets(&range("2026-10-02", "2026-11-01"), None)
                .unwrap()
                .len(),
            31
        );
    }

    #[test]
    fn headline_numbers_for_last_90_days() {
        let none = Filters::default();
        let t = totals(&range(R90.0, R90.1), &none).unwrap();
        let prev = totals(&previous_range(&range(R90.0, R90.1)).unwrap(), &none).unwrap();
        let f = |v: &Value, k: &str| v[k].as_f64().unwrap();
        assert_eq!(f(&t, "total").round(), 7559.0);
        assert_eq!(f(&prev, "total").round(), 102.0);
        assert_eq!(format!("{:.2}", f(&t, "costPerPr")), "17.93");
        assert_eq!(f(&t, "merged"), 300.0);
        assert_eq!(f(&t, "opened"), 313.0);
        assert_eq!(f(&prev, "merged"), 4.0);
        assert_eq!(format!("{:.1}", f(&t, "medianCycle") / 3600.0), "1.1");
        assert_eq!(f(&t, "evaluated"), 852.0);
        assert_eq!(format!("{:.1}", f(&t, "touchpoints")), "1.4");
    }

    #[test]
    fn filters_scale_and_empty_ranges() {
        let maya = Filters {
            users: vec!["maya".into()],
            automations: vec![],
        };
        let all = totals(&range(R90.0, R90.1), &Filters::default()).unwrap();
        let one = totals(&range(R90.0, R90.1), &maya).unwrap();
        assert!(one["total"].as_f64().unwrap() < all["total"].as_f64().unwrap());
        assert_eq!(
            points(&range(R90.0, R90.1), &Filters::default(), None)
                .unwrap()
                .as_array()
                .unwrap()
                .len(),
            13
        );
        let empty = totals(&range("2026-01-01", "2026-01-31"), &Filters::default()).unwrap();
        assert_eq!(empty["total"], json!(0.0));
        assert!(empty["costPerPr"].is_null());
    }
}
