//! Writes the factory overview dataset as JSON to stdout (used by `factory-overview` for dev and tests).
//!
//! With `--serve` it answers factory overview queries instead: one JSON request per stdin line,
//! `{"id":1,"method":"runs.filter","args":{…}}`, and one JSON reply per stdout line, `{"id":1,"ok":…}` or
//! `{"id":1,"error":"…"}`. The Vite dev server and the tests use it, so the browser runs the same Rust code as AgentIde.
use serde_json::{Value, json};
use std::io::{BufRead, Write};

fn main() {
    if std::env::args().nth(1).as_deref() == Some("--serve") {
        return serve();
    }
    println!(
        "{}",
        serde_json::to_string(agentide::overview::dataset()).expect("dataset serializes")
    );
}

fn serve() {
    let stdout = std::io::stdout();
    for line in std::io::stdin().lock().lines() {
        let Ok(line) = line else { break };
        if line.trim().is_empty() {
            continue;
        }
        let reply = match serde_json::from_str::<Value>(&line) {
            Ok(request) => {
                let method = request["method"].as_str().unwrap_or_default();
                match agentide::overview::dispatch(method, &request["args"]) {
                    Ok(value) => json!({ "id": request["id"], "ok": value }),
                    Err(error) => json!({ "id": request["id"], "error": error.to_string() }),
                }
            }
            Err(error) => json!({ "id": null, "error": format!("Invalid request: {error}") }),
        };
        let mut out = stdout.lock();
        if writeln!(out, "{reply}").and_then(|_| out.flush()).is_err() {
            break;
        }
    }
}
