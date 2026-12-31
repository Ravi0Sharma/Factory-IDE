//! Writes the factory overview dataset as JSON to stdout (used by `factory-overview` for dev and tests).
fn main() {
    println!(
        "{}",
        serde_json::to_string(agentide::overview::dataset()).expect("dataset serializes")
    );
}
