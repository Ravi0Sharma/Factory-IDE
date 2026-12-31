//! Factory data formerly hard-coded in `factory-overview/src/data/factory.ts` (dataset key `factory`).
//! The tables live in `data/factory.json` inside this crate.
use serde_json::Value;
use std::sync::OnceLock;

pub fn data() -> Value {
    static DATA: OnceLock<Value> = OnceLock::new();
    DATA.get_or_init(|| {
        serde_json::from_str(include_str!("data/factory.json")).expect("valid factory.json")
    })
    .clone()
}
