//! Scorers, formerly hard-coded in `factory-overview/src/data/scorers.ts` (dataset key `scorers`). Spec: Exempeldata →
//! Bedömare. AI judges that grade finished runs. All have pass threshold 1 and the judge model GPT-5.6 Luna; the UI
//! shows the model field empty (quirk kept). Daily figures and judge-run lists are computed by the factory overview.
use serde_json::{Value, json};

pub fn data() -> Value {
    let judge = "GPT-5.6 Luna (extra high reasoning)";
    json!({
        "scorers": [
            {
                "id": "pr-quality", "name": "pr-quality", "description": "Is the pull request focused and does it come with a test?", "agent": "implementer",
                "labels": [
                    { "value": "pass", "description": "A focused pull request with a test that covers the change.", "score": 1 },
                    { "value": "fail", "description": "The pull request mixes concerns or has no test for the change.", "score": 0 },
                ],
                "sampleRate": 1, "totalCost": 13.86, "selfImprovement": true, "passThreshold": 1, "judgeModel": judge,
            },
            {
                "id": "tests-run", "name": "tests-run", "description": "Did the worker actually run the tests?", "agent": "implementer",
                "labels": [
                    { "value": "tests_run", "description": "The test command and its result are visible in the run.", "score": 1 },
                    { "value": "tests_skipped", "description": "No test command, or the result is missing.", "score": 0 },
                ],
                "sampleRate": 1, "totalCost": 13.75, "selfImprovement": true, "passThreshold": 1, "judgeModel": judge,
            },
            {
                "id": "triage-clarity", "name": "triage-clarity", "description": "Does the triage say how to reproduce the problem and where it lives?", "agent": "triage",
                "labels": [
                    { "value": "clear", "description": "Reproduction steps and the files involved are stated.", "score": 1 },
                    { "value": "unclear", "description": "Reproduction or files are missing.", "score": 0 },
                ],
                "sampleRate": 0.5, "totalCost": 7.81, "selfImprovement": false, "passThreshold": 1, "judgeModel": judge,
            },
        ],
    })
}
