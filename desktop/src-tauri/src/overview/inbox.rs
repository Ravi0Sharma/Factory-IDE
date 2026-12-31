//! Inbox, formerly built in `factory-overview/src/data/inbox.ts` (dataset key `inbox`). Spec: Home → Inbox,
//! Datamodell → Inbox-post. Ships the worker questions (by run title) and the seven notifications waiting on
//! the signed-in user; the factory overview keeps the filter pills (Active, Complete, Blocked, Failed) as filters.
use super::runs::{self, Run};
use serde_json::{Value, json};
use std::sync::OnceLock;

/// Worker questions for the three blocked runs. Keyed by run title so they stay attached to the right run.
pub fn questions_by_title() -> &'static Value {
    static Q: OnceLock<Value> = OnceLock::new();
    Q.get_or_init(|| {
        json!({
            "Rotate the payments sandbox webhook secret": [{
                "id": "q1", "text": "Should the old webhook secret keep working for a while after the new one is issued?",
                "options": [
                    { "label": "Accept both secrets for 24 hours", "detail": "Gives the sandbox consumers a day to pick up the new value.", "recommended": true },
                    { "label": "Switch to the new secret immediately", "detail": "Any consumer still using the old value starts failing right away." },
                ],
            }],
            "Delivery ETA shows the wrong day near midnight": [{
                "id": "q1", "text": "Which time zone should decide the delivery day shown to shoppers?",
                "options": [
                    { "label": "The shopper's own time zone", "detail": "Matches what the shopper sees on their clock.", "recommended": true },
                    { "label": "The warehouse's time zone", "detail": "Matches the carrier cut-off times." },
                ],
            }],
            "Add Klarna as a payment method": [
                {
                    "id": "q1", "text": "Which markets should get Klarna in the first release?",
                    "options": [
                        { "label": "Sweden and Germany", "detail": "Both already have Klarna merchant accounts set up.", "recommended": true },
                        { "label": "All EU markets at once" },
                        { "label": "United States only" },
                    ],
                },
                {
                    "id": "q2", "text": "Where should Klarna appear in the payment step?",
                    "options": [
                        { "label": "Below card payments", "recommended": true },
                        { "label": "As the first option" },
                    ],
                },
            ],
        })
    })
}

/// The text of the first question a worker asked on this run, if any.
pub fn first_question(run: &Run) -> Option<&'static str> {
    questions_by_title()
        .get(&run.title)?
        .get(0)?
        .get("text")?
        .as_str()
}

pub fn stage_name(stage: &str) -> &'static str {
    match stage {
        "start" => "Start",
        "triage" => "Triage",
        "plan" => "Plan",
        "implement" => "Implement",
        "review" => "Review",
        "end" => "End",
        _ => "Recap",
    }
}

fn description_for(r: &Run) -> String {
    match r.needs_human {
        Some("question") => format!("{} has a question for you", stage_name(r.stage)),
        Some("failed") => format!("Run failed in {}", stage_name(r.stage)),
        _ => match r.pr() {
            Some(pr) => format!("Pull request #{} is ready for review", pr.number),
            None => "Ready for review".into(),
        },
    }
}

pub fn data() -> Value {
    // The 7 runs that need a human (the failed webhook run is left out, as in the original).
    let mut waiting: Vec<&Run> = runs::blueprint()
        .into_iter()
        .filter(|r| r.needs_human.is_some())
        .collect();
    waiting.sort_by(|a, b| b.updated_at.cmp(&a.updated_at));
    let items: Vec<Value> = waiting
        .iter()
        .enumerate()
        .map(|(i, r)| {
            let recipients = if r.creator == "foreman" || r.creator == "maya" { vec!["maya"] } else { vec![r.creator, "maya"] };
            json!({
                "notification_uid": format!("ntf_{:03}_{}", i + 1, &r.run_id[4..9]),
                "run_id": r.run_id,
                "title": r.title,
                "stage": r.stage,
                "kind": r.needs_human,
                "description": description_for(r),
                "recipients": recipients,
                "questions": questions_by_title().get(&r.title).cloned().unwrap_or_else(|| json!([])),
                "is_read": !r.preferences.unread,
                "created_at": r.updated_at,
            })
        })
        .collect();
    json!({ "questionsByTitle": questions_by_title(), "inboxItems": items })
}

#[cfg(test)]
mod tests {
    #[test]
    fn seven_items_wait_on_the_user() {
        assert_eq!(
            super::data()["inboxItems"].as_array().map(Vec::len),
            Some(7)
        );
    }
}
