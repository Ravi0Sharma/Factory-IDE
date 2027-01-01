//! View-only factory overview: every piece of factory content (factory, runs, logs, metrics, benchmarks,
//! settings and the factory definition files) is generated here and served to `factory-overview/`
//! through the `overview` Tauri command. `src/bin/overview_dataset.rs` writes the same dataset as JSON
//! for the factory overview's browser dev server and tests.
//!
//! The dataset is a JSON object keyed by the factory overview's data modules (`factory`, `runs`, `metrics`, …).
use anyhow::Result;
use serde_json::{Value, json};
use std::sync::OnceLock;

mod bench_views;
mod benchmarks;
mod blueprint;
mod definition;
mod delivery;
mod destinations;
mod factory;
mod improvements;
mod inbox;
mod metrics;
mod people;
pub mod query;
pub mod rng;
mod run_extras;
mod run_logs;
mod runs;
mod scorers;
mod settings;

/// The whole factory dataset. It is deterministic, so it is built once.
pub fn dataset() -> &'static Value {
    static DATA: OnceLock<Value> = OnceLock::new();
    DATA.get_or_init(|| {
        json!({
        "people": people::data(),
        "factory": factory::data(),
        "runs": runs::data(),
        "runLogs": run_logs::data(),
        "inbox": inbox::data(),
        "a-runExtras": run_extras::data(),
        "scorers": scorers::data(),
        "improvements": improvements::data(),
        "b-destinations": destinations::data(),
        "metrics": metrics::data(),
        "benchmarks": benchmarks::data(),
        "b-benchmarks": bench_views::data(),
        "b-settings": settings::data(),
        "definitionFiles": definition::data(),
        "delivery": delivery::data(),
        "a-blueprint": blueprint::data(),
        })
    })
}

/// Requests from the factory overview: the dataset or a query about it. Read-only and project independent.
pub fn dispatch(method: &str, args: &Value) -> Result<Value> {
    match method {
        "dataset" => Ok(dataset().clone()),
        _ => query::query(method, args),
    }
}
