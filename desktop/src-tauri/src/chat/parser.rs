use super::{string, values};
use serde_json::{Value, json};

pub enum Action {
    Session(String),
    Delta(String),
    Message(Value),
    Error(String),
    Result {
        cost: Option<f64>,
        error: Option<String>,
    },
}

fn pick<'a>(items: &[&'a Value]) -> &'a str {
    items
        .iter()
        .find_map(|v| v.as_str().filter(|s| !s.is_empty()))
        .unwrap_or_default()
}

pub fn shorten(text: &str, limit: usize) -> String {
    let line = text.split_whitespace().collect::<Vec<_>>().join(" ");
    if line.encode_utf16().count() > limit {
        format!("{}…", line.chars().take(limit - 1).collect::<String>())
    } else {
        line
    }
}

fn describe(name: &str, value: &Value) -> String {
    if value.is_null() {
        return String::new();
    }
    let input = [
        "command",
        "cmd",
        "file_path",
        "path",
        "notebook_path",
        "pattern",
        "url",
        "query",
        "description",
        "prompt",
        "skill",
    ]
    .into_iter()
    .map(|key| &value[key])
    .find(|v| !v.is_null());
    let text = if let Some(array) = input.and_then(Value::as_array) {
        array.iter().map(string).collect::<Vec<_>>().join(" ")
    } else if let Some(text) = input.and_then(Value::as_str).filter(|s| !s.is_empty()) {
        if name == "Grep" && value["path"].is_string() {
            format!("{text} i {}", string(&value["path"]))
        } else {
            text.into()
        }
    } else if let Some(todos) = value["todos"].as_array() {
        format!("{} punkter", todos.len())
    } else {
        value
            .as_str()
            .map_or_else(|| value.to_string(), str::to_owned)
    };
    shorten(&text, 200)
}

fn tool(name: &str, input: String, prefix: &str) -> Action {
    let text = if input.is_empty() && prefix == name {
        name.to_owned()
    } else {
        format!("{prefix}: {input}")
    };
    let mut message = super::message("tool", &text);
    message["tool"] = json!({"name":name, "input":input});
    Action::Message(message)
}

fn answer(text: &str) -> Action {
    Action::Message(super::message("assistant", text))
}

fn session(out: &mut Vec<Action>, id: &str) {
    if !id.is_empty() {
        out.push(Action::Session(id.into()));
    }
}

pub fn parse(agent: &str, line: &str, stats: &mut super::context::Stats) -> Vec<Action> {
    let trimmed = line.trim();
    if trimmed.is_empty() {
        return vec![];
    }
    let Ok(e) = serde_json::from_str::<Value>(trimmed) else {
        return vec![Action::Delta(format!("{line}\n"))];
    };
    if !e.is_object() {
        return vec![Action::Delta(format!("{line}\n"))];
    }
    super::context::observe(&e, stats);
    let kind = pick(&[&e["type"], &e["msg"]["type"]]);
    let mut out = Vec::new();
    match agent {
        "claude" => match kind {
            "system" if e["subtype"] == "init" => session(&mut out, string(&e["session_id"])),
            "assistant" => {
                let content = &e["message"]["content"];
                let text = string(content);
                if !text.trim().is_empty() {
                    out.push(answer(text));
                }
                for block in values(content) {
                    let text = string(&block["text"]);
                    match string(&block["type"]) {
                        "text" if !text.trim().is_empty() => out.push(answer(text)),
                        "tool_use" => {
                            let name = block["name"]
                                .as_str()
                                .filter(|n| !n.is_empty())
                                .unwrap_or("verktyg");
                            out.push(tool(name, describe(name, &block["input"]), name));
                        }
                        _ => {}
                    }
                }
            }
            "result" => {
                session(&mut out, string(&e["session_id"]));
                let subtype = e["subtype"].as_str().unwrap_or("unknown");
                let error = (e["is_error"] == true || subtype.starts_with("error")).then(|| {
                    let result = string(&e["result"]);
                    let errors = values(&e["errors"])
                        .iter()
                        .map(string)
                        .collect::<Vec<_>>()
                        .join("\n");
                    if !result.is_empty() {
                        result.to_owned()
                    } else if !errors.is_empty() {
                        errors
                    } else {
                        format!("The agent exited with an error ({subtype}).")
                    }
                });
                out.push(Action::Result {
                    cost: e["total_cost_usd"]
                        .as_f64()
                        .or_else(|| e["cost_usd"].as_f64()),
                    error,
                });
            }
            _ => {}
        },
        "codex" => match kind {
            "thread.started" => session(&mut out, string(&e["thread_id"])),
            "session_configured" => {
                session(&mut out, pick(&[&e["session_id"], &e["msg"]["session_id"]]))
            }
            "item.completed" | "item.started" => {
                let item = &e["item"];
                let text = string(&item["text"]);
                match (kind, pick(&[&item["type"], &item["item_type"]])) {
                    ("item.completed", "agent_message" | "assistant_message")
                        if !text.trim().is_empty() =>
                    {
                        out.push(answer(text))
                    }
                    ("item.started", "command_execution") => out.push(tool(
                        "Command",
                        shorten(string(&item["command"]), 200),
                        "Run",
                    )),
                    ("item.completed", "file_change") => {
                        let input = values(&item["changes"])
                            .iter()
                            .map(|c| {
                                format!(
                                    "{} {}",
                                    c["kind"].as_str().unwrap_or("update"),
                                    string(&c["path"])
                                )
                            })
                            .collect::<Vec<_>>()
                            .join(", ");
                        out.push(tool("File change", shorten(&input, 200), "Files"));
                    }
                    ("item.started", "mcp_tool_call") => {
                        let name = [&item["server"], &item["tool"]]
                            .into_iter()
                            .map(string)
                            .filter(|s| !s.is_empty())
                            .collect::<Vec<_>>()
                            .join(".");
                        let name = if name.is_empty() { "MCP" } else { &name };
                        out.push(tool(name, describe(name, &item["arguments"]), name));
                    }
                    ("item.started", "web_search") => out.push(tool(
                        "Web search",
                        shorten(string(&item["query"]), 200),
                        "Web search",
                    )),
                    ("item.completed", "error") if !string(&item["message"]).is_empty() => {
                        out.push(Action::Error(string(&item["message"]).into()))
                    }
                    _ => {}
                }
            }
            "agent_message" => {
                let text = pick(&[&e["message"], &e["msg"]["message"]]);
                if !text.is_empty() {
                    out.push(answer(text));
                }
            }
            "turn.failed" => out.push(Action::Error(
                e["error"]["message"]
                    .as_str()
                    .unwrap_or("The Codex run failed.")
                    .into(),
            )),
            "error" => {
                let text = pick(&[&e["message"], &e["error"]["message"]]);
                out.push(Action::Error(
                    if text.is_empty() {
                        "Unknown error from Codex."
                    } else {
                        text
                    }
                    .into(),
                ));
            }
            "turn.completed" => out.push(Action::Result {
                cost: None,
                error: None,
            }),
            _ => {}
        },
        _ => match kind {
            "init" => session(&mut out, string(&e["session_id"])),
            "message" if matches!(string(&e["role"]), "" | "assistant" | "model") => {
                let content = if e["content"].is_null() {
                    &e["text"]
                } else {
                    &e["content"]
                };
                let text = content.as_str().map_or_else(
                    || {
                        values(content)
                            .iter()
                            .map(|part| part.as_str().unwrap_or_else(|| string(&part["text"])))
                            .collect::<String>()
                    },
                    str::to_owned,
                );
                if !text.is_empty() {
                    out.push(if e["delta"] == true {
                        Action::Delta(text)
                    } else {
                        answer(&text)
                    });
                }
            }
            "tool_use" => {
                let name = pick(&[&e["tool_name"], &e["name"]]);
                let name = if name.is_empty() { "verktyg" } else { name };
                let source = [&e["parameters"], &e["args"], &e["input"]]
                    .into_iter()
                    .find(|v| !v.is_null())
                    .unwrap_or(&Value::Null);
                out.push(tool(name, describe(name, source), name));
            }
            "error" => {
                let text = pick(&[&e["message"], &e["error"]["message"]]);
                out.push(Action::Error(
                    if text.is_empty() {
                        "Unknown error from Gemini."
                    } else {
                        text
                    }
                    .into(),
                ));
            }
            "result" => out.push(Action::Result {
                cost: None,
                error: (e["status"] == "error").then(|| {
                    e["error"]["message"]
                        .as_str()
                        .unwrap_or("The Gemini run failed.")
                        .into()
                }),
            }),
            _ => {}
        },
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::chat::context::Stats;

    #[test]
    fn matches_recorded_javascript_stream_actions() {
        let cases = include_str!("parser-parity.jsonl");
        let matches = |case: Value| {
            let actual: Vec<_> = parse(
                string(&case["agent"]),
                string(&case["line"]),
                &mut Stats::default(),
            )
            .into_iter()
            .map(|action| match action {
                Action::Session(id) => json!({"kind":"session","id":id}),
                Action::Delta(text) => json!({"kind":"delta","text":text}),
                Action::Message(mut message) => {
                    let map = message.as_object_mut().unwrap();
                    assert!(map.shift_remove("id").unwrap().is_string());
                    assert!(map.shift_remove("ts").unwrap().is_string());
                    json!({"kind":"message","message":message})
                }
                Action::Error(text) => json!({"kind":"error","text":text}),
                Action::Result { cost, error } => {
                    let mut result = json!({"kind":"result"});
                    if let Some(cost) = cost {
                        result["costUsd"] = json!(cost);
                    }
                    if let Some(error) = error {
                        result["isError"] = json!(true);
                        result["text"] = json!(error);
                    }
                    result
                }
            })
            .collect();
            assert_eq!(
                json!(actual),
                case["expected"],
                "{}: {}",
                case["agent"],
                case["line"]
            );
        };
        assert_eq!(cases.lines().count(), 34);
        for case in cases.lines() {
            matches(serde_json::from_str(case).unwrap());
        }
    }
}
