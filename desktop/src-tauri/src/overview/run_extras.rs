//! Small run-page tables, formerly in `factory-overview/src/data/a-runExtras.ts` (dataset key `a-runExtras`):
//! scorers for the Score run dialog, benchmark suites for Add to benchmark, and the score each scorer run gave.
//! `scores` is keyed by judge run id; the factory overview resolves `scorer` (an id) against `scorerList`.
use super::rng::hash_of;
use super::runs::{self, Run};
use serde::Serialize;
use serde_json::{Map, Value, json};

#[derive(Serialize, Clone, Copy, Debug)]
pub struct ScorerLite {
    pub id: &'static str,
    pub name: &'static str,
    pub agent: &'static str,
    pub pass: &'static str,
    pub fail: &'static str,
    pub description: &'static str,
}

pub const SCORERS: [ScorerLite; 3] = [
    ScorerLite {
        id: "pr-quality",
        name: "pr-quality",
        agent: "implementer",
        pass: "pass",
        fail: "fail",
        description: "A focused pull request that comes with tests.",
    },
    ScorerLite {
        id: "tests-run",
        name: "tests-run",
        agent: "implementer",
        pass: "tests_run",
        fail: "tests_skipped",
        description: "The test command and its result are visible in the run.",
    },
    ScorerLite {
        id: "triage-clarity",
        name: "triage-clarity",
        agent: "triage",
        pass: "clear",
        fail: "unclear",
        description: "The triage names how to reproduce and which files are involved.",
    },
];

fn suites() -> Value {
    json!([
        { "id": "payments-reliability", "name": "Payments reliability", "agent": "implementer", "description": "Idempotent charges, refund rate limits and retry documentation for the payments API.", "created_at": "2026-09-02T10:00:00Z", "tasks": 3 },
        { "id": "checkout-regressions", "name": "Checkout regressions", "agent": "implementer", "description": "Coupon removal, cart rounding and offline order history in the storefront.", "created_at": "2026-08-11T10:00:00Z", "tasks": 3 },
    ])
}

fn pass_reasons(id: &str) -> &'static [&'static str] {
    match id {
        "pr-quality" => &[
            "The pull request changes one concern and adds a test that fails without the fix.",
            "The diff is small, the description explains the change and the new test covers the edge case.",
        ],
        "tests-run" => &[
            "The run shows the test command and a passing result before the pull request was opened.",
            "Both the targeted tests and the full suite ran, and the output is in the log.",
        ],
        _ => &[
            "The triage lists the steps to reproduce, the files involved and the owning team.",
            "Reproduction steps and the two affected files are stated clearly.",
        ],
    }
}

fn fail_reasons(id: &str) -> &'static [&'static str] {
    match id {
        "pr-quality" => &["The pull request mixes a refactor with the fix and has no new test."],
        "tests-run" => {
            &["The log only shows a type check; no tests were run before opening the pull request."]
        }
        _ => &["The triage names a file but gives no way to reproduce the problem."],
    }
}

pub struct Score {
    pub scorer: ScorerLite,
    pub pass: bool,
    pub classification: &'static str,
    pub rationale: &'static str,
}

/// Scorer runs carry the scored main run in `metadata.source_ref` and the scored agent as executor.
pub fn score_of(judge: &Run) -> Option<Score> {
    if judge.source != "RUN_SCORER" {
        return None;
    }
    let name = judge.title.rsplit(" · ").next().unwrap_or("");
    let scorer = *SCORERS.iter().find(|s| s.name == name)?;
    let h = hash_of(&judge.run_id);
    let pass = h % 100 < 81;
    let reasons = if pass {
        pass_reasons(scorer.id)
    } else {
        fail_reasons(scorer.id)
    };
    Some(Score {
        scorer,
        pass,
        classification: if pass { scorer.pass } else { scorer.fail },
        rationale: reasons[h as usize % reasons.len()],
    })
}

pub fn data() -> Value {
    let mut scores = Map::new();
    for run in runs::all() {
        if let Some(s) = score_of(run) {
            scores.insert(run.run_id.clone(), json!({ "scorer": s.scorer.id, "pass": s.pass, "classification": s.classification, "rationale": s.rationale }));
        }
    }
    json!({ "scorerList": SCORERS, "suiteList": suites(), "scores": scores })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_scorer_run_has_a_score() {
        let judges: Vec<_> = runs::all()
            .iter()
            .filter(|r| r.source == "RUN_SCORER")
            .collect();
        assert_eq!(judges.len(), 60);
        assert!(judges.iter().all(|j| score_of(j).is_some()));
    }
}
