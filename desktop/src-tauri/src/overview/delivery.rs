//! Factory data formerly hard-coded in `factory-overview/src/data/delivery.ts` (dataset key `delivery`).
//! The tables live in `data/delivery.json` inside this crate.
use serde_json::Value;
use std::sync::OnceLock;

pub fn data() -> Value {
    static DATA: OnceLock<Value> = OnceLock::new();
    DATA.get_or_init(|| {
        serde_json::from_str(include_str!("data/delivery.json")).expect("valid delivery.json")
    })
    .clone()
}
