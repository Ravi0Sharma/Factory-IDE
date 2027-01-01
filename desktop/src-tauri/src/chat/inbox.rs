use super::{string, values};
use crate::{Core, store};
use anyhow::{Context, Result};
use serde_json::{Value, json};
use std::sync::Arc;

pub const NOTE: &str = concat!(
    "The user reads your final reply on its own, between other work. Put the result first and keep it short.\n",
    "If you cannot continue without a choice from the user, end the reply with one question and 2 to 4 short options, your recommendation first:\n",
    "[[ask]]\nA question that makes sense without the rest of the reply\n- First option\n- Second option\n[[/ask]]\n",
    "If you need something only the user can do by hand, end with [[todo]], what to do, and [[/todo]] instead, each marker on its own line.\n",
    "Use at most one block. Do not ask about what you can find out or decide yourself."
);
const MAX_OPTIONS: usize = 9; // one digit key each
const MAX_TEXT: usize = 8000;

// The question as it reads in the chat, without markers.
fn body(ask: &Value) -> String {
    let mut text = string(&ask["question"]).to_owned();
    for (i, option) in values(&ask["options"]).iter().enumerate() {
        text += if i == 0 { "\n\n- " } else { "\n- " };
        text += string(option);
    }
    text
}

// A reply that ends with a question block, split into the text before it and the question.
fn parse(text: &str) -> Option<(&str, Value)> {
    let text = text.trim();
    let (kind, rest) = ["ask", "todo"].into_iter().find_map(|kind| {
        let rest = text.strip_suffix(&format!("\n[[/{kind}]]"))?;
        Some((kind, rest))
    })?;
    let open = format!("[[{kind}]]\n");
    let at = rest.rfind(&open)?;
    if at > 0 && !rest[..at].ends_with('\n') {
        return None;
    }
    let (mut question, mut options) = (vec![], vec![]);
    for line in rest[at + open.len()..].lines().map(str::trim) {
        match line.strip_prefix("- ").filter(|_| kind == "ask") {
            Some(option) if options.len() < MAX_OPTIONS => options.push(option.trim()),
            _ => question.push(line),
        }
    }
    let question = question.join("\n").trim().to_owned();
    (!question.is_empty()).then(|| {
        (
            rest[..at].trim_end(),
            json!({"kind":kind,"question":question,"options":options}),
        )
    })
}

// Factory stations report through their run, so their replies never wait for anyone here.
fn station(chat: &Value) -> bool {
    values(&chat["messages"])
        .iter()
        .rev()
        .find(|m| m["role"] == "user")
        .is_some_and(|m| m["station"] == true)
}

pub fn complete(chat: &mut Value) {
    if station(chat) {
        return;
    }
    let Some(last) = chat["messages"].as_array_mut().and_then(|m| m.last_mut()) else {
        return;
    };
    if last["role"] != "assistant" {
        return;
    }
    let Some((rest, ask)) = parse(string(&last["text"])) else {
        return;
    };
    let text = [rest, &body(&ask)]
        .into_iter()
        .filter(|part| !part.is_empty())
        .collect::<Vec<_>>()
        .join("\n\n");
    last["text"] = json!(text);
    last["ask"] = ask;
}

fn reply(chat: &Value, seen: &Value) -> Option<Value> {
    let last = values(&chat["messages"]).last()?;
    let role = string(&last["role"]);
    if !["assistant", "error"].contains(&role)
        || string(&last["ts"]) <= string(&seen["since"])
        || chat["buildRequested"] == true
        || station(chat)
    {
        return None;
    }
    let ask = &last["ask"];
    let mark = &seen["chats"][string(&chat["id"])];
    if mark["message"] == last["id"] && (ask.is_null() || mark["closed"] == true) {
        return None;
    }
    let text = string(&last["text"]);
    let text = text.strip_suffix(&body(ask)).unwrap_or(text).trim();
    Some(json!({
        "chatId":chat["id"],
        "messageId":last["id"],
        "title":chat["title"],
        "agent":chat["agent"],
        "beadId":chat["beadId"],
        "at":chrono::DateTime::parse_from_rfc3339(string(&last["ts"])).map_or(0, |at| at.timestamp_millis()),
        "kind":ask["kind"].as_str().unwrap_or(if role == "error" { "error" } else { "reply" }),
        "question":ask["question"],
        "options":values(&ask["options"]),
        "text":store::cut(text, MAX_TEXT),
    }))
}

// What agents have said that the user has not read, and the questions they have not answered.
pub fn list(core: &Arc<Core>, project: &str) -> Result<Value> {
    let seen = core.store.seen(project)?;
    let replies = core
        .store
        .chats(project)?
        .iter()
        .filter(|chat| !core.chat.is_running(string(&chat["id"])))
        .filter_map(|chat| reply(chat, &seen))
        .collect::<Vec<_>>();
    Ok(json!({"replies":replies}))
}

// Opening a chat reads its reply. A question stays until it is answered or `closed`.
pub fn read(
    core: &Arc<Core>,
    project: &str,
    id: &str,
    message: &Value,
    closed: bool,
) -> Result<Value> {
    core.store
        .get_chat(project, id)?
        .context("Chat not found.")?;
    core.store.mark_seen(project, id, message, closed)?;
    Ok(json!({"ok":true}))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn question_blocks_become_questions_and_everything_else_stays_text() {
        let (rest, ask) =
            parse("Two ways work.\n\n[[ask]]\nWhich color?\n- Blue\n- Green\n[[/ask]]\n").unwrap();
        assert_eq!(rest, "Two ways work.");
        assert_eq!(
            ask,
            json!({"kind":"ask","question":"Which color?","options":["Blue","Green"]})
        );
        let (rest, ask) = parse("[[todo]]\nCreate a token:\n- read only\n[[/todo]]").unwrap();
        assert_eq!(rest, "");
        assert_eq!(ask["question"], "Create a token:\n- read only");
        assert_eq!(ask["options"], json!([]));
        for text in [
            "Done.",
            "Write [[ask]] and [[/ask]]",
            "[[ask]]\n- Only\n- Options\n[[/ask]]",
            "[[ask]]\nWhich?\n[[/ask]]\nMore text",
            "Inline [[ask]]\nWhich?\n[[/ask]]",
            "[[ask]]\nWhich?\n[[/todo]]",
        ] {
            assert!(parse(text).is_none(), "{text}");
        }
    }

    #[test]
    fn replies_wait_until_read_and_questions_until_answered() {
        let dir = tempfile::tempdir().unwrap();
        let core = Core::new(dir.path().join("profile"));
        let folder = dir.path().join("project");
        std::fs::create_dir(&folder).unwrap();
        let project = core.store.add_project(folder.to_str().unwrap()).unwrap()["path"].clone();
        let p = string(&project);
        let mut chat = core
            .store
            .create_chat(p, &json!({"agent":"codex"}))
            .unwrap();
        let id = string(&chat["id"]).to_owned();
        let call = |method: &str, args: Value| {
            let args = [vec![project.clone()], values(&args).to_vec()].concat();
            core.dispatch(method, &args).unwrap()
        };
        let waiting = || values(&call("listReplies", json!([]))["replies"]).to_vec();
        let mut say = |role: &str, text: &str, extra: Value| {
            std::thread::sleep(std::time::Duration::from_millis(3));
            let mut m = super::super::message(role, text);
            m.as_object_mut()
                .unwrap()
                .extend(extra.as_object().cloned().unwrap_or_default());
            chat["messages"].as_array_mut().unwrap().push(m.clone());
            complete(&mut chat);
            core.store.save_chat(p, &mut chat).unwrap();
            m["id"].clone()
        };
        say("user", "Hi", json!({}));
        say("assistant", "Old news", json!({}));
        assert!(waiting().is_empty(), "history is not unread");

        let first = say("assistant", "Done", json!({}));
        assert_eq!(waiting()[0]["kind"], "reply");
        assert_eq!(waiting()[0]["text"], "Done");
        let order = call("listChats", json!([]));
        call("readReply", json!([id, first, false]));
        assert!(waiting().is_empty());
        assert_eq!(
            call("listChats", json!([]))[0]["updatedAt"],
            order[0]["updatedAt"]
        );

        let text = "Two ways.\n[[ask]]\nWhich?\n- A\n- B\n[[/ask]]";
        let second = say("assistant", text, json!({}));
        let saved = core.store.get_chat(p, &id).unwrap().unwrap();
        assert_eq!(
            values(&saved["messages"]).last().unwrap()["text"],
            "Two ways.\n\nWhich?\n\n- A\n- B"
        );
        call("readReply", json!([id, second, false]));
        let question = waiting()[0].clone();
        assert_eq!(
            [&question["kind"], &question["text"], &question["question"]],
            ["ask", "Two ways.", "Which?"]
        );
        assert_eq!(question["options"], json!(["A", "B"]));
        call("readReply", json!([id, second, true]));
        call("readReply", json!([id, second, false]));
        assert!(waiting().is_empty(), "a closed question stays closed");

        say("error", "Not logged in", json!({}));
        assert_eq!(waiting()[0]["kind"], "error");
        say("user", "Plan the approved task.", json!({"station":true}));
        say("assistant", text, json!({}));
        let saved = core.store.get_chat(p, &id).unwrap().unwrap();
        assert_eq!(values(&saved["messages"]).last().unwrap()["text"], text);
        assert!(waiting().is_empty(), "stations report through their run");
        assert!(
            core.dispatch(
                "readReply",
                &[project.clone(), json!("gone"), json!("x"), json!(true)]
            )
            .is_err()
        );
    }
}
