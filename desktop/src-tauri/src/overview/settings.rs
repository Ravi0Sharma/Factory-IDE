//! Factory data formerly hard-coded in `factory-overview/src/data/b-settings.ts` (dataset key `b-settings`).
//! The tables live in `data/b-settings.json` inside this crate.
use serde_json::Value;
use std::sync::OnceLock;

pub fn data() -> Value {
    static DATA: OnceLock<Value> = OnceLock::new();
    DATA.get_or_init(|| {
        serde_json::from_str(include_str!("data/b-settings.json")).expect("valid b-settings.json")
    })
    .clone()
}
