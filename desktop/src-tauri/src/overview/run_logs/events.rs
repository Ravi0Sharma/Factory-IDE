//! The "Worked for" events: Foreman's own steps between stages and a worker's commands, edits, reads and reasoning.
use super::{files, repo_of, stage_label};
use crate::overview::inbox::first_question;
use crate::overview::rng::{Rng, hash_of};
use crate::overview::runs::{Run, agent, strip_review_prefix};
use regex::Regex;
use serde_json::{Value, json};
use std::sync::OnceLock;

fn test_command(repo: &str) -> (&'static str, &'static str) {
    match repo {
        "payments-api" => (
            "go test ./internal/...",
            "ok  \tagentide.example/payments-api/internal/charges\t1.842s\nok  \tagentide.example/payments-api/internal/webhooks\t0.913s\nok  \tagentide.example/payments-api/internal/refunds\t0.402s",
        ),
        "mobile-app" => (
            "./gradlew :app:testDebugUnitTest",
            "> Task :app:compileDebugKotlin\n> Task :app:testDebugUnitTest\n\nCartViewModelTest > keepsStateAcrossRotation PASSED\nDeepLinkRouterTest > opensOrderFromPush PASSED\n\nBUILD SUCCESSFUL in 48s",
        ),
        _ => (
            "pnpm vitest run src/checkout src/api",
            " ✓ src/checkout/CheckoutSummary.test.tsx (6 tests) 412ms\n ✓ src/api/logger.test.ts (4 tests) 96ms\n\n Test Files  2 passed (2)\n      Tests  10 passed (10)\n   Duration  2.31s",
        ),
    }
}

pub fn storefront_tests() -> (&'static str, &'static str) {
    test_command("storefront")
}

const STOP: [&str; 16] = [
    "from", "the", "with", "when", "after", "shows", "arrive", "events", "should", "does", "work",
    "review", "about", "their", "into", "below",
];

fn keyword(title: &str) -> String {
    static WORD: OnceLock<Regex> = OnceLock::new();
    let text = strip_review_prefix(title, "").to_lowercase();
    let words: Vec<&str> = WORD
        .get_or_init(|| Regex::new(r"[a-z][a-z-]{3,}").expect("regex"))
        .find_iter(&text)
        .map(|m| m.as_str())
        .collect();
    if words.is_empty() {
        return "change".into();
    }
    words
        .iter()
        .find(|w| !STOP.contains(w))
        .unwrap_or(&words[0])
        .to_string()
}

fn camel(word: &str) -> String {
    let mut out = String::new();
    let mut chars = word.chars().peekable();
    while let Some(c) = chars.next() {
        if c == '-' && chars.peek().is_some_and(char::is_ascii_lowercase) {
            out.push(chars.next().expect("peeked").to_ascii_uppercase());
        } else {
            out.push(c);
        }
    }
    out
}

/// JS `text.slice(0, n)` over UTF-16 code units.
fn js_slice(text: &str, n: usize) -> String {
    String::from_utf16_lossy(&text.encode_utf16().take(n).collect::<Vec<_>>())
}

fn diff_for(repo: &str, path: &str, word: &str, rnd: &mut Rng) -> Value {
    let base = rnd.int(18, 140);
    let name = camel(word);
    let body: Vec<(&str, String)> = if repo == "payments-api" {
        let mut upper = name.clone();
        if let Some(first) = upper.get_mut(0..1) {
            first.make_ascii_uppercase();
        }
        vec![
            (
                "ctx",
                format!("func (h *Handler) {upper}(ctx context.Context, req *Request) error {{"),
            ),
            ("del", "\treturn h.store.Save(ctx, req)".into()),
            ("add", "\tif err := req.Validate(); err != nil {".into()),
            (
                "add",
                "\t\treturn fmt.Errorf(\"invalid request: %w\", err)".into(),
            ),
            ("add", "\t}".into()),
            (
                "add",
                "\treturn h.store.SaveOnce(ctx, req.IdempotencyKey, req)".into(),
            ),
            ("ctx", "}".into()),
        ]
    } else if path.ends_with(".kt") {
        vec![
            (
                "ctx",
                "class CartViewModel(private val state: SavedStateHandle) : ViewModel() {".into(),
            ),
            (
                "del",
                "    private var items = mutableListOf<CartItem>()".into(),
            ),
            (
                "add",
                "    private val items = state.getStateFlow(KEY_ITEMS, emptyList<CartItem>())"
                    .into(),
            ),
            ("add", String::new()),
            ("add", "    fun restore() = items.value".into()),
            ("ctx", "}".into()),
        ]
    } else if path.ends_with(".swift") {
        vec![
            ("ctx", "struct AddressFormView: View {".into()),
            ("del", "    @State private var address = Address()".into()),
            (
                "add",
                "    @SceneStorage(\"address\") private var stored = Data()".into(),
            ),
            ("add", "    @State private var address = Address()".into()),
            ("ctx", "    var body: some View {".into()),
        ]
    } else {
        vec![
            ("ctx", format!("export function {name}(input: string) {{")),
            ("del", "  return input".into()),
            ("add", "  if (!input) return input".into()),
            ("add", "  const cleaned = input.trim()".into()),
            (
                "add",
                "  return cleaned.length > 0 ? cleaned : input".into(),
            ),
            ("ctx", "}".into()),
        ]
    };
    let mut n = base;
    let lines: Vec<Value> = body
        .iter()
        .map(|(kind, text)| {
            let line = n;
            if *kind != "del" {
                n += 1;
            }
            json!({ "kind": kind, "text": text, "n": line })
        })
        .collect();
    let count = |k: &str| body.iter().filter(|(kind, _)| *kind == k).count();
    json!({ "path": path, "additions": count("add"), "deletions": count("del"), "lines": lines })
}

/// A few runs have hand-written diffs (the tour opens "Redact search queries from storefront API logs").
fn custom_edits(title: &str) -> Option<Value> {
    if title != "Redact search queries from storefront API logs" {
        return None;
    }
    Some(json!([
        {
            "path": "src/api/logger.ts", "additions": 2, "deletions": 1, "lines": [
                { "kind": "ctx", "text": "import { createLogger } from './createLogger'", "n": 1 },
                { "kind": "add", "text": "import { redactQuery } from './redact'", "n": 2 },
                { "kind": "ctx", "text": "", "n": 3 },
                { "kind": "ctx", "text": "export const apiLogger = createLogger({", "n": 4 },
                { "kind": "ctx", "text": "  name: 'storefront-api',", "n": 5 },
                { "kind": "del", "text": "  serializers: { req: (req) => ({ url: req.url, method: req.method }) },", "n": 6 },
                { "kind": "add", "text": "  serializers: { req: (req) => ({ url: redactQuery(req.url), method: req.method }) },", "n": 6 },
                { "kind": "ctx", "text": "})", "n": 7 },
            ],
        },
        {
            "path": "src/api/redact.ts", "additions": 7, "deletions": 0, "lines": [
                { "kind": "add", "text": "const SENSITIVE = ['q', 'query', 'search']", "n": 1 },
                { "kind": "add", "text": "", "n": 2 },
                { "kind": "add", "text": "export function redactQuery(url: string) {", "n": 3 },
                { "kind": "add", "text": "  const parsed = new URL(url, 'http://local')", "n": 4 },
                { "kind": "add", "text": "  for (const key of SENSITIVE) if (parsed.searchParams.has(key)) parsed.searchParams.set(key, '[redacted]')", "n": 5 },
                { "kind": "add", "text": "  return parsed.pathname + parsed.search", "n": 6 },
                { "kind": "add", "text": "}", "n": 7 },
            ],
        },
    ]))
}

pub fn foreman_events(
    run: &Run,
    child: Option<&Run>,
    next: Option<&Run>,
    last: bool,
    rnd: &mut Rng,
    idp: &str,
) -> Vec<Value> {
    let mut ev = Vec::new();
    let a = match child {
        Some(c) => agent(c.executor).0,
        None => "Foreman".to_string(),
    };
    let question = first_question(run);
    if let Some(child) = child {
        let heading = match (child.state, question) {
            ("FAILED", _) => format!("{a} could not finish"),
            ("BLOCKED", Some(_)) => format!("{a} needs an answer"),
            _ => format!("{a} finished"),
        };
        let text = match (child.state, question) {
            ("FAILED", _) => child.failure.as_ref().map_or_else(|| "The worker stopped with an error.".to_string(), |f| f.reason.clone()),
            ("BLOCKED", Some(q)) => q.to_string(),
            _ => match child.executor {
                "triage" => {
                    let size = *rnd.pick(&["S", "S", "M"]);
                    let pool = files(repo_of(run));
                    let file = pool[rnd.int(0, pool.len() as i64 - 1) as usize];
                    let owner = *rnd.pick(&["Checkout team", "Payments team", "Mobile team", "Platform team"]);
                    let next_stage = next.map_or("End", |n| stage_label(n.stage));
                    format!("Size: {size}. The change lives in {file}. Owner: {owner}. Suggested next stage: {next_stage}.")
                }
                "planner" => "The plan is written: three steps, one migration and a feature flag. It is attached to the issue for approval.".into(),
                "implementer" => {
                    let what = run.pr().map_or_else(|| "a draft pull request".to_string(), |pr| format!("#{}", pr.number));
                    format!("Opened {what} with the change and tests. All tests pass locally.")
                }
                _ => "Approved. The diff matches the request and the new test covers the reported case.".into(),
            },
        };
        ev.push(json!({ "kind": "message", "id": format!("{idp}-msg"), "from": child.executor, "heading": heading, "text": text, "seconds": rnd.int(1, 4) }));
    }
    let thought = match next {
        Some(n) => {
            let why = match n.stage {
                "implement" => "the change is small and well understood",
                "plan" => "more than one service is touched",
                _ => "a pull request is open",
            };
            format!("{a} is done, so the next step is {}. The rules on the blueprint pick it because {why}.", stage_label(n.stage))
        }
        None => "Everything the request asked for is covered. Time to report back where the request came from.".into(),
    };
    ev.push(json!({ "kind": "reasoning", "id": format!("{idp}-think"), "text": thought, "seconds": rnd.int(3, 12) }));
    if rnd.chance(0.5) || last {
        ev.push(json!({ "kind": "read", "id": format!("{idp}-read"), "path": "factory.yaml", "excerpt": "blueprint:\n  stages:\n    - name: delivery\n      worker: foreman\n      start: triage", "seconds": rnd.int(1, 3) }));
    }
    let source_ref = run.metadata.source_ref.as_deref();
    if run.source == "LINEAR" {
        let text = match next {
            Some(n) => format!(
                "Moving on to {}. {a} has finished its part.",
                stage_label(n.stage)
            ),
            None if last && run.state == "SUCCEEDED" => super::final_for(run),
            None => format!("{a} has stopped. Details are in the run."),
        };
        ev.push(json!({ "kind": "linear", "id": format!("{idp}-lin"), "issue": source_ref.unwrap_or("AIDE-482"), "text": text, "seconds": rnd.int(1, 3) }));
    }
    if run.source == "SLACK" {
        let succeeded = run.state == "SUCCEEDED";
        let (emoji, text) = match (last, succeeded) {
            (true, true) => ("🚀", "Reacted with :rocket: on the original message"),
            (true, false) => ("👍", "Reacted with :+1: on the original message"),
            _ => ("👀", "Reacted with :eyes: on the original message"),
        };
        ev.push(json!({ "kind": "slack", "id": format!("{idp}-slack"), "channel": source_ref.unwrap_or("#eng-requests"), "emoji": emoji, "text": text, "seconds": 1 }));
    }
    ev
}

pub fn worker_events(run: &Run, parent: &Run, rnd: &mut Rng) -> Vec<Value> {
    let repo = repo_of(parent);
    let word = keyword(&parent.title);
    let pool = files(repo);
    let f1 = pool[rnd.int(0, pool.len() as i64 - 1) as usize];
    let f2 = pool[(pool.iter().position(|f| *f == f1).expect("in pool") + 1) % pool.len()];
    let id = &run.run_id;
    let owner = match repo {
        "payments-api" => "payments",
        "mobile-app" => "mobile",
        _ => "checkout",
    };
    let dirs = match repo {
        "payments-api" => "internal",
        "mobile-app" => "android ios",
        _ => "src",
    };
    let thought = if run.executor == "reviewer" {
        "Read the diff first, then the test. The risk is in the error path, so check that it is covered.".to_string()
    } else {
        format!(
            "The request is about \"{word}\". Search for where it is handled before deciding how big the change is."
        )
    };
    let read_secs = rnd.int(1, 3);
    let think_secs = rnd.int(4, 14);
    let (l1, l2) = (rnd.int(10, 90), rnd.int(10, 90));
    let mut ev = vec![
        json!({ "kind": "read", "id": format!("{id}-r1"), "path": f1, "excerpt": format!("// {f1}\n// owned by {owner}\n…"), "seconds": read_secs }),
        json!({ "kind": "reasoning", "id": format!("{id}-t1"), "text": thought, "seconds": think_secs }),
        json!({ "kind": "command", "id": format!("{id}-c1"), "command": format!("rg -n \"{word}\" {dirs}"), "output": format!("{f1}:{l1}:  {word}\n{f2}:{l2}:  {word}"), "exit": 0, "seconds": rnd.int(1, 4) }),
    ];
    if run.executor == "triage" {
        let sha = format!("{:07x}", hash_of(id) % 0x0fff_ffff);
        ev.push(json!({ "kind": "command", "id": format!("{id}-c2"), "command": format!("git log --oneline -5 -- {f1}"), "output": format!("{sha} {}\n3e83bea Run the fast test profile first\n38db1a8 Initial import", js_slice(&parent.title, 48)), "exit": 0, "seconds": 2 }));
    }
    if run.executor == "implementer" {
        let edits = match custom_edits(&parent.title) {
            Some(e) => e,
            None => {
                let a = diff_for(repo, f1, &word, rnd);
                let b = diff_for(repo, f2, &word, rnd);
                json!([a, b])
            }
        };
        ev.push(json!({ "kind": "edit", "id": format!("{id}-e1"), "files": edits, "seconds": rnd.int(20, 90) }));
        let (cmd, out) = test_command(repo);
        ev.push(json!({ "kind": "command", "id": format!("{id}-c3"), "command": cmd, "output": out, "exit": i32::from(run.state == "FAILED"), "seconds": rnd.int(30, 120) }));
        if let Some(pr) = parent.pr() {
            ev.push(json!({
                "kind": "command", "id": format!("{id}-c4"),
                "command": format!("git push origin {} && open-pr --draft --title \"{}\"", pr.branch, pr.title.replace('"', "'")),
                "output": format!("Pushed {}\nOpened draft pull request #{} on {}", pr.branch, pr.number, pr.repo),
                "exit": 0, "seconds": rnd.int(3, 9),
            }));
        }
    }
    if run.executor == "reviewer" {
        let (cmd, out) = test_command(repo);
        ev.push(json!({ "kind": "command", "id": format!("{id}-c5"), "command": cmd, "output": out, "exit": 0, "seconds": rnd.int(30, 100) }));
        ev.push(json!({ "kind": "reasoning", "id": format!("{id}-t2"), "text": "Tests pass and the change is limited to what was asked. No secrets or personal data are logged.", "seconds": rnd.int(3, 9) }));
    }
    if run.executor == "planner" {
        ev.push(json!({ "kind": "read", "id": format!("{id}-r2"), "path": "skills/agentide-architecture/SKILL.md", "excerpt": "Payments changes go behind a feature flag.\nMigrations run before the code that needs them.", "seconds": 2 }));
    }
    ev
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keywords_skip_stop_words() {
        assert_eq!(
            keyword("Review PR #1200: add tests for the address form"),
            "tests"
        );
        assert_eq!(keyword("Fix it"), "change");
        assert_eq!(camel("deep-links"), "deepLinks");
    }
}
