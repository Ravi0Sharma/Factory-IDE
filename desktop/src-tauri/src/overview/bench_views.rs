//! Labels for the benchmark suite and results pages, formerly in `factory-overview/src/data/b-benchmarks.ts`
//! (dataset key `b-benchmarks`). The factory overview adds each axis's value getter and formatter by id.
use serde_json::{Value, json};

pub fn data() -> Value {
    let scorers = super::benchmarks::data()["benchScorers"].clone();
    let scorer_axes = scorers
        .as_array()
        .expect("bench scorers")
        .iter()
        .map(|s| json!({ "id": s["key"], "label": s["label"] }));
    let axes: Vec<Value> = std::iter::once(json!({ "id": "overall", "label": "Overall" }))
        .chain(scorer_axes)
        .chain([
            json!({ "id": "avgCost", "label": "Average cost" }),
            json!({ "id": "avgTime", "label": "Average time" }),
            json!({ "id": "inputTokens", "label": "Input tokens" }),
            json!({ "id": "cacheRead", "label": "Cache read tokens" }),
            json!({ "id": "cacheWrite", "label": "Cache write tokens" }),
        ])
        .collect();
    json!({
        // Worker type labels, as on the suite list ("Code worker").
        "workerTypeLabel": { "FOREMAN": "Foreman", "TRIAGE": "Triage worker", "SPEC": "Spec worker", "IMPLEMENT": "Code worker", "REVIEW": "Review worker" },
        "axes": axes,
    })
}
