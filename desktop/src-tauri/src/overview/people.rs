//! Factory data formerly hard-coded in `factory-overview/src/data/people.ts` (dataset key `people`).
//! The tables live in `data/people.json` inside this crate.
use serde_json::Value;
use std::sync::OnceLock;

pub fn data() -> Value {
    static DATA: OnceLock<Value> = OnceLock::new();
    DATA.get_or_init(|| {
        serde_json::from_str(include_str!("data/people.json")).expect("valid people.json")
    })
    .clone()
}
