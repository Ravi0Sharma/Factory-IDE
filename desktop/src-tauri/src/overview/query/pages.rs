//! The smaller page queries: the Inbox lists and pill counts, a scorer's daily numbers and judge runs, compute usage
//! and the settings search, where an external link lands, and the definition file tree.
use anyhow::{Result, bail};
use serde::Deserialize;
use serde_json::{Map, Value, json};

use super::runs::{collate, run, top_level};

const HIDDEN_BY_DEFAULT: [&str; 3] = ["RUN_SCORER", "BENCHMARK_TRIAL", "SELF_IMPROVEMENT"];
const FILTERS: [&str; 5] = ["waiting", "active", "complete", "blocked", "failed"];

fn ds(key: &str) -> &'static Value {
    &super::super::dataset()[key]
}

fn list<'a>(v: &'a Value) -> impl Iterator<Item = &'a Value> + 'a {
    v.as_array().into_iter().flatten()
}

fn text<'a>(v: &'a Value, key: &str) -> &'a str {
    v[key].as_str().unwrap_or_default()
}

// ---------- Inbox ----------

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InboxArgs {
    filter: String,
    #[serde(default)]
    search: String,
}

fn main_runs() -> impl Iterator<Item = &'static Value> {
    top_level()
        .iter()
        .copied()
        .filter(|r| !HIDDEN_BY_DEFAULT.contains(&text(r, "source")))
}

fn stage_label(stage: &str) -> &'static str {
    ds("runLogs")["stageLabel"][stage]
        .as_str()
        .unwrap_or_default()
}

fn entry(run: &Value, reason: String, kind: &str) -> Value {
    json!({ "id": run["run_id"], "run": run, "reason": reason, "kind": kind, "at": run["updated_at"] })
}

/// The entries behind one Inbox filter pill. `waiting` is the signed-in user's notifications.
fn entries(filter: &str) -> Result<Vec<Value>> {
    let mine = |r: &Value| r["creator"] == "maya";
    let state = |r: &Value, s: &str| r["state"] == s;
    Ok(match filter {
        "waiting" => list(&ds("inbox")["inboxItems"])
            .map(|item| {
                let run = main_runs().find(|r| r["run_id"] == item["run_id"]);
                json!({
                    "id": item["notification_uid"], "run": run, "reason": item["description"],
                    "kind": item["kind"], "item": item, "at": item["created_at"],
                })
            })
            .collect(),
        "active" => main_runs()
            .filter(|r| mine(r) && state(r, "INPROGRESS"))
            .map(|r| {
                entry(
                    r,
                    format!("Running in {}", stage_label(text(r, "stage"))),
                    "active",
                )
            })
            .collect(),
        "blocked" => main_runs()
            .filter(|r| mine(r) && state(r, "BLOCKED"))
            .map(|r| {
                entry(
                    r,
                    format!("Waiting for an answer in {}", stage_label(text(r, "stage"))),
                    "blocked",
                )
            })
            .collect(),
        "failed" => main_runs()
            .filter(|r| state(r, "FAILED"))
            .map(|r| {
                let reason = r["failure"]["reason"]
                    .as_str()
                    .unwrap_or("The run stopped with an error");
                entry(r, reason.into(), "failed")
            })
            .collect(),
        // Runs I started, plus automated Foreman runs, which report to the factory admin.
        "complete" => main_runs()
            .filter(|r| (mine(r) || r["creator"] == "foreman") && state(r, "SUCCEEDED"))
            .map(|r| {
                let reason = match r["artifacts"]["prs"].get(0) {
                    Some(pr) => format!("Pull request #{} {}", pr["number"], text(pr, "status")),
                    None => "Answered".into(),
                };
                entry(r, reason, "complete")
            })
            .collect(),
        _ => bail!("Unknown inbox filter {filter}."),
    })
}

/// One filter's entries whose run title or reason contains the search text.
pub fn inbox(a: &InboxArgs) -> Result<Value> {
    let s = a.search.trim().to_lowercase();
    let found = |e: &Value| {
        s.is_empty()
            || text(&e["run"], "title").to_lowercase().contains(&s)
            || text(e, "reason").to_lowercase().contains(&s)
    };
    Ok(entries(&a.filter)?.into_iter().filter(found).collect())
}

/// The count on each filter pill; above 50 shows as "50+".
pub fn inbox_counts() -> Result<Value> {
    let mut counts = Map::new();
    for f in FILTERS {
        let n = entries(f)?.len();
        counts.insert(
            f.into(),
            json!(if n > 50 {
                "50+".to_string()
            } else {
                n.to_string()
            }),
        );
    }
    Ok(counts.into())
}

// ---------- Scorers ----------

#[derive(Deserialize)]
pub struct ScorerArgs {
    id: String,
    /// The last day to show (YYYY-MM-DD).
    today: String,
    #[serde(default = "thirty")]
    days: usize,
}

fn thirty() -> usize {
    30
}

/// The sub-run a judge scored: the target run's sub-run by the judge's worker, or the target run itself.
fn scored_sub_run(judge: &Value) -> Value {
    let Some(target) = judge["metadata"]["source_ref"].as_str().and_then(run) else {
        return Value::Null;
    };
    list(&target["children"])
        .filter_map(|c| c.as_str().and_then(run))
        .find(|c| c["executor"] == judge["executor"])
        .unwrap_or(target)
        .clone()
}

/// Daily pass rate and cost for the last `days` days up to `today` (null on days without scored runs), and the
/// scorer's judge runs, newest first, with the sub-run each one scored.
pub fn scorer(a: &ScorerArgs) -> Result<Value> {
    let id = a.id.as_str();
    let Some(s) = list(&ds("scorers")["scorers"]).find(|s| s["id"] == id) else {
        bail!("There is no scorer called {id}.");
    };
    let evals = list(&ds("metrics")["scorerEvaluations"][id])
        .filter_map(Value::as_f64)
        .fold(0.0, |a, b| a + b);
    let per_eval = s["totalCost"].as_f64().unwrap_or(0.0) / evals;
    let days: Vec<&Value> = list(&ds("metrics")["days"])
        .filter(|d| text(d, "day") <= a.today.as_str())
        .collect();
    let daily: Vec<Value> = days[days.len().saturating_sub(a.days)..]
        .iter()
        .map(|d| {
            let e = &d["evals"][id];
            let n = e["n"].as_f64().unwrap_or(0.0);
            let scored = n != 0.0;
            json!({
                "date": d["day"],
                "passRate": scored.then(|| e["pass"].as_f64().unwrap_or(0.0) / n),
                "cost": scored.then_some(n * per_eval),
            })
        })
        .collect();
    let suffix = format!(" · {id}");
    let mut judges: Vec<&Value> = list(&ds("runs")["allRuns"])
        .filter(|r| r["source"] == "RUN_SCORER" && text(r, "title").ends_with(&suffix))
        .collect();
    judges.sort_by(|x, y| text(y, "created_at").cmp(text(x, "created_at")));
    let judges: Vec<Value> = judges
        .into_iter()
        .map(|j| json!({ "judge": j, "sub": scored_sub_run(j) }))
        .collect();
    Ok(json!({ "daily": daily, "judges": judges }))
}

// ---------- Settings ----------

#[derive(Deserialize, Default)]
#[serde(default)]
pub struct ComputeArgs {
    runner: Option<String>,
    worker: Option<String>,
}

/// The active sandboxes on a runner and worker (all when unset) and the vCPU and memory they use.
pub fn compute(a: &ComputeArgs) -> Value {
    let matches =
        |s: &Value, key: &str, want: &Option<String>| want.as_deref().is_none_or(|w| s[key] == w);
    let sandboxes: Vec<&Value> = list(&ds("b-settings")["activeSandboxes"])
        .filter(|s| matches(s, "runner", &a.runner) && matches(s, "worker", &a.worker))
        .collect();
    let total = |key: &str| {
        sandboxes
            .iter()
            .map(|s| s[key].as_f64().unwrap_or(0.0))
            .fold(0.0, |a, b| a + b)
    };
    json!({ "list": sandboxes, "vcpu": total("vcpu"), "memoryGb": total("memoryGb") })
}

/// Team compute (Settings → Compute): share of the team quota in use, plus the prewarmed reserve.
pub fn team_compute() -> Value {
    let used = compute(&ComputeArgs::default());
    let settings = ds("b-settings");
    let quota = &settings["computeQuota"];
    let warm = |large: f64, small: f64| {
        list(&settings["prewarmPools"])
            .map(|p| {
                p["warm"].as_f64().unwrap_or(0.0)
                    * if p["runner"] == "cloud-linux-large" {
                        large
                    } else {
                        small
                    }
            })
            .fold(0.0, |a, b| a + b)
    };
    let part = |used: &Value, total: &Value, warm: f64| {
        let (u, t) = (used.as_f64().unwrap_or(0.0), total.as_f64().unwrap_or(0.0));
        json!({ "used": u, "warm": warm, "total": t, "share": u / t })
    };
    json!({
        "cpu": part(&used["vcpu"], &quota["vcpu"], warm(8.0, 4.0)),
        "memory": part(&used["memoryGb"], &quota["memoryGb"], warm(32.0, 16.0)),
        "agents": used["list"].as_array().map_or(0, Vec::len),
    })
}

#[derive(Deserialize)]
pub struct SectionArgs {
    /// `factory` (factory settings) or `settings` (personal and team settings).
    list: String,
    #[serde(default)]
    query: String,
}

/// Sections whose label or keywords contain every word of the query.
pub fn sections(a: &SectionArgs) -> Result<Value> {
    let key = match a.list.as_str() {
        "factory" => "factorySections",
        "settings" => "settingsSections",
        other => bail!("Unknown settings list {other}."),
    };
    let query = a.query.to_lowercase();
    let words: Vec<&str> = query.split_whitespace().collect();
    Ok(list(&ds("b-settings")[key])
        .filter(|s| {
            let hay = format!("{} {}", text(s, "label"), text(s, "keywords")).to_lowercase();
            words.iter().all(|w| hay.contains(w))
        })
        .cloned()
        .collect())
}

// ---------- External links ----------

#[derive(Deserialize, Default)]
#[serde(default)]
pub struct DestinationArgs {
    id: Option<String>,
}

fn first_runs(pred: impl Fn(&Value) -> bool) -> Vec<&'static Value> {
    top_level()
        .iter()
        .copied()
        .filter(|r| pred(r))
        .take(5)
        .collect()
}

fn has_pr(run: &Value, pred: impl Fn(&Value) -> bool) -> bool {
    list(&run["artifacts"]["prs"]).any(pred)
}

/// What an external link (`pr-1207`, `linear-AIDE-12`, `slack-eng`, `repo-agentide/web`, none for the admin
/// panel) points at.
pub fn destination(a: &DestinationArgs) -> Value {
    let Some(id) = a.id.as_deref().filter(|id| !id.is_empty()) else {
        return json!({ "kind": "admin" });
    };
    if let Some(n) = id
        .strip_prefix("pr-")
        .filter(|n| !n.is_empty() && n.bytes().all(|b| b.is_ascii_digit()))
    {
        let n: u64 = n.parse().unwrap_or(u64::MAX);
        let is = |p: &Value| p["number"].as_u64() == Some(n);
        if let Some(run) = top_level().iter().find(|r| has_pr(r, is)) {
            let pr = list(&run["artifacts"]["prs"]).find(|p| is(p));
            return json!({ "kind": "pr", "run": run, "pr": pr });
        }
    }
    if let Some(key) = id.strip_prefix("linear-").filter(|k| !k.is_empty()) {
        let run = top_level()
            .iter()
            .find(|r| r["metadata"]["source_ref"] == key);
        return json!({ "kind": "linear", "key": key, "run": run });
    }
    if let Some(channel) = id.strip_prefix("slack-").filter(|c| !c.is_empty()) {
        let source = format!("#{channel}");
        let runs = first_runs(|r| r["metadata"]["source_ref"] == source.as_str());
        return json!({ "kind": "slack", "channel": channel, "runs": runs });
    }
    if let Some(rest) = id.strip_prefix("repo-").filter(|r| !r.is_empty()) {
        let name = rest.strip_prefix("agentide/").unwrap_or(rest);
        let full = format!("agentide/{name}");
        let repo =
            list(&ds("factory")["factory"]["repositories"]).find(|r| r["name"] == full.as_str());
        let runs = first_runs(|r| has_pr(r, |p| p["repo"] == full.as_str()));
        return json!({ "kind": "repo", "name": name, "repo": repo, "runs": runs });
    }
    json!({ "kind": "unknown", "id": id })
}

// ---------- Definition files ----------

#[derive(Deserialize, Default)]
#[serde(default)]
pub struct TreeArgs {
    /// File paths; all definition files when unset.
    paths: Option<Vec<String>>,
}

#[derive(Default)]
struct Node {
    name: String,
    path: String,
    children: Option<Vec<Node>>,
}

impl Node {
    fn into_json(mut self) -> Value {
        let Some(mut children) = self.children.take() else {
            return json!({ "name": self.name, "path": self.path });
        };
        sort(&mut children);
        let children: Vec<Value> = children.into_iter().map(Node::into_json).collect();
        json!({ "name": self.name, "path": self.path, "children": children })
    }
}

/// Folders first, then by name.
fn sort(nodes: &mut [Node]) {
    nodes.sort_by(|a, b| {
        b.children
            .is_some()
            .cmp(&a.children.is_some())
            .then_with(|| collate(&a.name, &b.name))
    });
}

/// A folder tree of file paths.
pub fn tree(a: &TreeArgs) -> Value {
    let paths: Vec<String> = a.paths.clone().unwrap_or_else(|| {
        list(&ds("definitionFiles")["definitionFiles"])
            .map(|f| text(f, "path").to_string())
            .collect()
    });
    let mut root: Vec<Node> = vec![];
    for p in &paths {
        let parts: Vec<&str> = p.split('/').collect();
        let mut level = &mut root;
        for (i, part) in parts.iter().enumerate() {
            let leaf = i == parts.len() - 1;
            let at = match level
                .iter()
                .position(|c| c.name == *part && c.children.is_none() == leaf)
            {
                Some(at) => at,
                None => {
                    level.push(Node {
                        name: part.to_string(),
                        path: parts[..=i].join("/"),
                        children: (!leaf).then(Vec::new),
                    });
                    level.len() - 1
                }
            };
            match &mut level[at].children {
                Some(children) => level = children,
                None => break,
            }
        }
    }
    sort(&mut root);
    root.into_iter().map(Node::into_json).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn inbox_pill_counts_match_the_spec() {
        let counts = inbox_counts().unwrap();
        let got: Vec<&str> = FILTERS
            .iter()
            .map(|f| counts[*f].as_str().unwrap())
            .collect();
        assert_eq!(got, ["7", "1", "50+", "1", "4"]);
        let found = inbox(&InboxArgs {
            filter: "waiting".into(),
            search: "klarna".into(),
        })
        .unwrap();
        assert_eq!(found.as_array().unwrap().len(), 1);
    }

    #[test]
    fn team_compute_uses_24_of_64_vcpu() {
        let c = team_compute();
        assert_eq!(
            (c["cpu"]["used"].as_f64(), c["cpu"]["total"].as_f64()),
            (Some(24.0), Some(64.0))
        );
        assert_eq!(
            (c["memory"]["used"].as_f64(), c["memory"]["total"].as_f64()),
            (Some(96.0), Some(256.0))
        );
        let large = compute(&ComputeArgs {
            runner: Some("cloud-linux-large".into()),
            worker: None,
        });
        assert_eq!(large["vcpu"].as_f64(), Some(8.0));
    }

    #[test]
    fn settings_search_needs_every_word() {
        let ids = |q: &str| {
            let found = sections(&SectionArgs {
                list: "factory".into(),
                query: q.into(),
            })
            .unwrap();
            found
                .as_array()
                .unwrap()
                .iter()
                .map(|s| s["id"].as_str().unwrap().to_string())
                .collect::<Vec<_>>()
        };
        assert_eq!(ids("slack"), ["integrations"]);
        assert_eq!(ids("harness model"), ["worker-defaults", "scorer-defaults"]);
        assert_eq!(ids("  ").len(), 8);
    }

    #[test]
    fn destinations_resolve_by_prefix() {
        assert_eq!(destination(&DestinationArgs::default())["kind"], "admin");
        assert_eq!(
            destination(&DestinationArgs {
                id: Some("nope".into())
            })["kind"],
            "unknown"
        );
        let pr = top_level()
            .iter()
            .find_map(|r| r["artifacts"]["prs"].get(0))
            .unwrap();
        let d = destination(&DestinationArgs {
            id: Some(format!("pr-{}", pr["number"])),
        });
        assert_eq!(d["kind"], "pr");
        assert_eq!(d["pr"]["number"], pr["number"]);
    }

    #[test]
    fn tree_puts_folders_first() {
        let t = tree(&TreeArgs {
            paths: Some(vec!["b.md".into(), "a/x.md".into(), "a/y/z.md".into()]),
        });
        assert_eq!(t[0]["name"], "a");
        assert_eq!(t[0]["children"][0]["name"], "y");
        assert_eq!(t[0]["children"][1]["path"], "a/x.md");
        assert_eq!(t[1]["name"], "b.md");
        assert!(t[1].get("children").is_none());
    }
}
