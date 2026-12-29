//! Writes the factory demo dataset as JSON to stdout (used by `factory-demo` for dev and tests).
fn main() {
    println!(
        "{}",
        serde_json::to_string(agentide::demo::dataset()).expect("dataset serializes")
    );
}
