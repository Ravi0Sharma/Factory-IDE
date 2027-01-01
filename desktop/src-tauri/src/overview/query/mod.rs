//! Questions the factory overview asks about its data: filtering, sorting and aggregation that used to run in
//! TypeScript. Each query reads the deterministic dataset and answers with JSON, so the UI only renders.
use anyhow::{Context, Result, bail};
use serde::de::DeserializeOwned;
use serde_json::Value;

mod benchmarks;
mod metrics;
mod pages;
mod run_logs;
mod runs;

/// Answers one query. `args` is the query's JSON argument object (or null).
pub fn query(method: &str, args: &Value) -> Result<Value> {
    match method {
        "runs.filter" => runs::filter(&parse(args)?),
        "runs.pinned" => Ok(runs::pinned()),
        "runs.recent" => Ok(runs::recent(&parse(args)?)),
        "benchmarks.run" => benchmarks::run(&required(args)?),
        "benchmarks.sort" => benchmarks::sort(&required(args)?),
        "benchmarks.statuses" => benchmarks::statuses(&required(args)?),
        "inbox.entries" => pages::inbox(&required(args)?),
        "inbox.counts" => pages::inbox_counts(),
        "scorers.view" => pages::scorer(&required(args)?),
        "settings.compute" => Ok(pages::compute(&parse(args)?)),
        "settings.teamCompute" => Ok(pages::team_compute()),
        "settings.sections" => pages::sections(&required(args)?),
        "destinations.resolve" => Ok(pages::destination(&parse(args)?)),
        "definition.tree" => Ok(pages::tree(&parse(args)?)),
        "runLogs.build" => run_logs::build(&required(args)?),
        "metrics.view"
        | "metrics.totals"
        | "metrics.points"
        | "metrics.buckets"
        | "metrics.previousRange" => metrics::query(&method["metrics.".len()..], &required(args)?),
        _ => bail!("Unknown factory overview request."),
    }
}

/// JavaScript's `Math.round`: halves round up.
fn js_round(x: f64) -> f64 {
    (x + 0.5).floor()
}

fn required<T: DeserializeOwned>(args: &Value) -> Result<T> {
    serde_json::from_value(args.clone()).context("Invalid query arguments.")
}

fn parse<T: DeserializeOwned + Default>(args: &Value) -> Result<T> {
    if args.is_null() {
        return Ok(T::default());
    }
    serde_json::from_value(args.clone()).context("Invalid query arguments.")
}
