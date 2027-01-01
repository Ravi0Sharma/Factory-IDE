//! Run lists: the Runs page filters and sorting, and the sidebar's pinned and recent runs.
use anyhow::Result;
use serde::Deserialize;
use serde_json::{Value, json};
use std::cmp::Ordering;
use std::collections::HashMap;
use std::sync::OnceLock;

/// Sources that only show with "Background runs" or an explicit source filter.
const HIDDEN_BY_DEFAULT: [&str; 3] = ["RUN_SCORER", "BENCHMARK_TRIAL", "SELF_IMPROVEMENT"];

#[derive(Deserialize, Default)]
#[serde(default, rename_all = "camelCase")]
pub struct Filters {
    /// Run states; `ARCHIVED` asks for archived runs only.
    states: Option<Vec<String>>,
    /// When set, only these sources.
    sources: Option<Vec<String>>,
    /// Sources to hide; defaults to the background sources.
    hidden_sources: Option<Vec<String>>,
    creators: Option<Vec<String>>,
    /// A run matches when its executor or one of its sub-runs' executors is selected.
    workers: Option<Vec<String>>,
    search: Option<String>,
    /// Creation time window in ms since the epoch (a local day, computed by the UI), end exclusive.
    created_from: Option<i64>,
    created_to: Option<i64>,
    /// Only background sources.
    background: bool,
    include_archived: bool,
    /// `updated` (default), `created`, `title` or `worker`.
    sort: Option<String>,
    /// `asc` or `desc`; defaults to ascending for title and worker, descending otherwise.
    dir: Option<String>,
}

struct Index {
    by_id: HashMap<&'static str, &'static Value>,
    top_level: Vec<&'static Value>,
}

fn index() -> &'static Index {
    static INDEX: OnceLock<Index> = OnceLock::new();
    INDEX.get_or_init(|| {
        let data = &super::super::dataset()["runs"];
        let by_id: HashMap<_, _> = data["allRuns"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|r| Some((r["run_id"].as_str()?, r)))
            .collect();
        let top_level = data["topLevelRunIds"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|id| by_id.get(id.as_str()?).copied())
            .collect();
        Index { by_id, top_level }
    })
}

/// A run (top-level or sub-run) by id.
pub fn run(id: &str) -> Option<&'static Value> {
    index().by_id.get(id).copied()
}

/// Top-level runs, newest updated first.
pub fn top_level() -> &'static [&'static Value] {
    &index().top_level
}

fn str_of<'a>(run: &'a Value, key: &str) -> &'a str {
    run[key].as_str().unwrap_or_default()
}

fn flag(run: &Value, key: &str) -> bool {
    run["preferences"][key].as_bool().unwrap_or(false)
}

fn has(list: &Option<Vec<String>>, value: &str) -> bool {
    list.as_ref().is_some_and(|l| l.iter().any(|v| v == value))
}

fn set(list: &Option<Vec<String>>) -> bool {
    list.as_ref().is_some_and(|l| !l.is_empty())
}

/// The executors of a run and of its sub-runs.
fn workers(run: &Value) -> impl Iterator<Item = &str> {
    let index = index();
    std::iter::once(str_of(run, "executor")).chain(
        run["children"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|id| index.by_id.get(id.as_str()?))
            .map(|child| str_of(child, "executor")),
    )
}

fn created_ms(run: &Value) -> Option<i64> {
    chrono::DateTime::parse_from_rfc3339(str_of(run, "created_at"))
        .ok()
        .map(|t| t.timestamp_millis())
}

fn matches(run: &Value, f: &Filters) -> bool {
    let source = str_of(run, "source");
    let background = HIDDEN_BY_DEFAULT.contains(&source);
    if f.background {
        if !background {
            return false;
        }
    } else {
        let hidden = match &f.hidden_sources {
            Some(list) => list.iter().any(|s| s == source),
            None => background,
        };
        if hidden {
            return false;
        }
    }
    if set(&f.sources) && !has(&f.sources, source) {
        return false;
    }
    let archived = flag(run, "archived");
    if has(&f.states, "ARCHIVED") {
        if !archived {
            return false;
        }
    } else if archived && !f.include_archived {
        return false;
    }
    let states: Vec<&String> = f
        .states
        .iter()
        .flatten()
        .filter(|s| *s != "ARCHIVED")
        .collect();
    if !states.is_empty() && !states.iter().any(|s| *s == str_of(run, "state")) {
        return false;
    }
    if set(&f.creators) && !has(&f.creators, str_of(run, "creator")) {
        return false;
    }
    if set(&f.workers) && !workers(run).any(|w| has(&f.workers, w)) {
        return false;
    }
    if let Some(q) = f.search.as_deref().filter(|q| !q.is_empty())
        && !str_of(run, "title")
            .to_lowercase()
            .contains(&q.to_lowercase())
    {
        return false;
    }
    match (f.created_from, f.created_to) {
        (Some(from), Some(to)) => created_ms(run).is_some_and(|t| t >= from && t < to),
        _ => true,
    }
}

/// Orders text like the browser's `localeCompare` for run titles: case-insensitive, with spaces and
/// punctuation before digits and digits before letters.
pub(super) fn collate(a: &str, b: &str) -> Ordering {
    fn key(c: char) -> (u8, char) {
        let c = c.to_lowercase().next().unwrap_or(c);
        let class = if c.is_alphabetic() {
            2
        } else if c.is_numeric() {
            1
        } else {
            0
        };
        (class, c)
    }
    a.chars().map(key).cmp(b.chars().map(key))
}

pub fn filter(f: &Filters) -> Result<Value> {
    let mut list: Vec<&Value> = index()
        .top_level
        .iter()
        .copied()
        .filter(|r| matches(r, f))
        .collect();
    let sort = f.sort.as_deref().unwrap_or("updated");
    let text = |r: &Value| -> String {
        match sort {
            "created" => str_of(r, "created_at").to_owned(),
            "title" => str_of(r, "title").to_lowercase(),
            "worker" => str_of(r, "executor").to_owned(),
            _ => str_of(r, "updated_at").to_owned(),
        }
    };
    list.sort_by(|a, b| collate(&text(a), &text(b)));
    let default_dir = if matches!(sort, "title" | "worker") {
        "asc"
    } else {
        "desc"
    };
    if f.dir.as_deref().unwrap_or(default_dir) == "desc" {
        list.reverse();
    }
    Ok(json!(list))
}

/// The pinned runs (three) for the sidebar.
pub fn pinned() -> Value {
    json!(
        index()
            .top_level
            .iter()
            .filter(|r| flag(r, "pinned"))
            .collect::<Vec<_>>()
    )
}

/// The sidebar's Recents filter menu. Labels are the menu items.
#[derive(Deserialize, Default)]
#[serde(default, rename_all = "camelCase")]
pub struct Recents {
    unread_only: bool,
    /// `updated` (default) or `created`, newest first.
    order: Option<String>,
    /// Needs attention, Running, Complete, Failed, Blocked, Cancelled.
    status: Vec<String>,
    /// PR draft, PR open, PR merged, PR closed, No PR.
    pr: Vec<String>,
    /// Slack, Linear, GitHub, Web.
    source: Vec<String>,
}

const STATUS_LABELS: [(&str, &str); 6] = [
    ("Needs attention", "BLOCKED"),
    ("Running", "INPROGRESS"),
    ("Complete", "SUCCEEDED"),
    ("Failed", "FAILED"),
    ("Blocked", "BLOCKED"),
    ("Cancelled", "CANCELLED"),
];

fn recent_matches(run: &Value, f: &Recents) -> bool {
    if f.unread_only && !flag(run, "unread") {
        return false;
    }
    if !f.status.is_empty() {
        let selected = |label: &str| f.status.iter().any(|s| s == label);
        let attention =
            selected("Needs attention") && run["needs_human"].as_bool().unwrap_or(false);
        let state = str_of(run, "state");
        let by_state = STATUS_LABELS
            .iter()
            .any(|(label, s)| selected(label) && *s == state);
        if !attention && !by_state {
            return false;
        }
    }
    if !f.pr.is_empty() {
        let label = match run["artifacts"]["prs"][0]["status"].as_str() {
            Some(status) => format!("PR {status}"),
            None => "No PR".into(),
        };
        if !f.pr.contains(&label) {
            return false;
        }
    }
    if !f.source.is_empty() {
        let label = match str_of(run, "source") {
            "SLACK" => "Slack",
            "LINEAR" => "Linear",
            "GITHUB_WEBHOOK" => "GitHub",
            "WEB_APP" => "Web",
            _ => return false,
        };
        if !f.source.iter().any(|s| s == label) {
            return false;
        }
    }
    true
}

/// About 40 recent runs for the sidebar (not pinned, archived or background, newest updated first),
/// narrowed by the Recents filter menu.
pub fn recent(f: &Recents) -> Value {
    let mut list: Vec<&Value> = index()
        .top_level
        .iter()
        .copied()
        .filter(|r| {
            !flag(r, "pinned")
                && !flag(r, "archived")
                && !HIDDEN_BY_DEFAULT.contains(&str_of(r, "source"))
        })
        .take(40)
        .filter(|r| recent_matches(r, f))
        .collect();
    if f.order.as_deref() == Some("created") {
        list.sort_by(|a, b| str_of(b, "created_at").cmp(str_of(a, "created_at")));
    }
    json!(list)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn run(f: Filters) -> Vec<Value> {
        filter(&f).unwrap().as_array().unwrap().clone()
    }
    fn strings(list: &[&str]) -> Option<Vec<String>> {
        Some(list.iter().map(|s| s.to_string()).collect())
    }

    #[test]
    fn hides_background_sources_by_default() {
        assert_eq!(run(Filters::default()).len(), 300);
        assert_eq!(
            run(Filters {
                hidden_sources: Some(vec![]),
                ..Default::default()
            })
            .len(),
            396
        );
        let bg = run(Filters {
            background: true,
            ..Default::default()
        });
        assert_eq!(bg.len(), 96);
        assert!(
            bg.iter()
                .all(|r| HIDDEN_BY_DEFAULT.contains(&str_of(r, "source")))
        );
    }

    #[test]
    fn filters_states_creators_and_archived() {
        let running = run(Filters {
            states: strings(&["INPROGRESS"]),
            ..Default::default()
        });
        assert_eq!(
            running
                .iter()
                .map(|r| str_of(r, "state"))
                .collect::<Vec<_>>(),
            ["INPROGRESS", "INPROGRESS"]
        );
        let maya = run(Filters {
            creators: strings(&["maya"]),
            ..Default::default()
        });
        assert!(!maya.is_empty() && maya.iter().all(|r| str_of(r, "creator") == "maya"));
        assert!(
            run(Filters {
                states: strings(&["ARCHIVED"]),
                ..Default::default()
            })
            .is_empty()
        );
    }

    #[test]
    fn searches_sorts_and_matches_workers_through_sub_runs() {
        let found = run(Filters {
            search: Some("klarna".into()),
            ..Default::default()
        });
        assert_eq!(
            found.iter().map(|r| str_of(r, "title")).collect::<Vec<_>>(),
            ["Add Klarna as a payment method"]
        );
        let sorted = run(Filters {
            sort: Some("title".into()),
            ..Default::default()
        });
        assert_ne!(
            collate(str_of(&sorted[0], "title"), str_of(&sorted[1], "title")),
            Ordering::Greater
        );
        let planner = run(Filters {
            workers: strings(&["planner"]),
            ..Default::default()
        });
        assert!(!planner.is_empty() && planner.iter().all(|r| workers(r).any(|w| w == "planner")));
    }

    #[test]
    fn sidebar_lists() {
        assert_eq!(pinned().as_array().unwrap().len(), 3);
        let all = recent(&Recents::default());
        let all = all.as_array().unwrap();
        assert_eq!(all.len(), 40);
        assert!(
            all.iter()
                .all(|r| !flag(r, "pinned") && !flag(r, "archived"))
        );
        let slack = recent(&Recents {
            source: vec!["Slack".into()],
            ..Default::default()
        });
        let slack = slack.as_array().unwrap();
        assert!(
            !slack.is_empty()
                && slack.len() < 40
                && slack.iter().all(|r| str_of(r, "source") == "SLACK")
        );
        let created = recent(&Recents {
            order: Some("created".into()),
            ..Default::default()
        });
        let created = created.as_array().unwrap();
        assert!(
            created
                .windows(2)
                .all(|w| str_of(&w[0], "created_at") >= str_of(&w[1], "created_at"))
        );
    }

    #[test]
    fn collates_punctuation_before_digits_before_letters() {
        assert_eq!(collate("a b", "ab"), Ordering::Less);
        assert_eq!(collate("1x", "ax"), Ordering::Less);
        assert_eq!(collate("Add", "add"), Ordering::Equal);
    }
}
