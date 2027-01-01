use super::*;

// Most roles one run gets without anyone asking, the reviewer included.
const AUTOMATIC: usize = 2;
pub const IDS: [&str; 3] = ["reviewer", "security", "tests"];

pub fn name(id: &str) -> &'static str {
    match id {
        "security" => "Security",
        "tests" => "Tests",
        _ => "Reviewer",
    }
}
pub fn instructions(id: &str) -> &'static str {
    match id {
        "security" => {
            "You check security and nothing else. Look for leaked secrets, missing permission checks, unsafe input, wider access than the task needs, and new dependencies or scripts that should not be trusted. Ask for changes only for a weakness this change adds or exposes, and say how it could be used."
        }
        "tests" => {
            "You check tests and nothing else. Find behavior this change adds or alters that no test would catch if it broke. Ask for changes only when a test is missing for something that matters and the contract allows editing a file it could go in. Name the file, the case and the expected result, so Build can write it."
        }
        _ => {
            "Assess the contract against the edits and checks. Try to prove the change wrong before a person sees it: look for unmet criteria, broken callers, missing cases and checks that pass without testing the change."
        }
    }
}

// Names that usually mean sign-in, secrets, permissions or money. "author" is not "auth".
fn sensitive(path: &str) -> bool {
    re(
        r"(?i)auth([^o]|o[^r]|ori[sz]|$)|(^|[/_.-])(login|sign-?in)|passw|secret|credential|crypt|permission|payment|billing|checkout|sandbox|capabilit|(^|[/_.-])(sessions?|tokens?|acl|csp)([/_.*-]|$)|(^|/)\.env",
        path,
    )
}
fn supply(path: &str) -> bool {
    re(
        r"(?i)(^|/)(package(-lock)?\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml|\.npmrc|Cargo\.(toml|lock)|pyproject\.toml|requirements[^/]*\.txt|go\.(mod|sum)|Dockerfile)$|(^|/)\.github/workflows/",
        path,
    )
}
fn security(paths: &[Value], delta: &Value) -> Option<String> {
    let first = |test: fn(&str) -> bool| paths.iter().map(s).find(|path| test(path));
    if let Some(path) = first(sensitive) {
        return Some(format!(
            "{path} looks like sign-in, secrets or permissions."
        ));
    }
    if let Some(path) = first(supply) {
        return Some(format!("{path} decides dependencies or what runs."));
    }
    arr(&delta["permissionChanges"])
        .iter()
        .chain(arr(&delta["linkChanges"]))
        .next()
        .map(|path| format!("{} changed file permissions or links.", s(path)))
}
// Only when the whole graph was read, since a link it missed could be the test.
fn untested(root: &Path, files: &Value, changes: &[Value], graph: &Value) -> Option<String> {
    if graph["partial"] != false {
        return None;
    }
    let tested = |path: &str| {
        arr(&graph["edges"])
            .iter()
            .any(|edge| edge["to"] == path && graph::is_test(s(&edge["from"])))
    };
    let inline = |path: &str| {
        path.ends_with(".rs")
            && fs::read_to_string(root.join(path)).is_ok_and(|text| text.contains("#[cfg(test)]"))
    };
    changes
        .iter()
        .map(s)
        .find(|path| {
            files.get(path).is_some()
                && graph::is_source(path)
                && !graph::is_test(path)
                && !re(r"\.d\.ts$|\.config\.\w+$|(^|/)build\.rs$", path)
                && !tested(path)
                && !inline(path)
        })
        .map(|path| format!("No test imports {path}."))
}

// From the paths a contract allows, before anything has changed.
pub fn for_scope(scope: &Value) -> Value {
    json!(
        security(arr(scope), &Value::Null)
            .map(|why| json!({"id":"security","why":why}))
            .into_iter()
            .collect::<Vec<_>>()
    )
}

// Decides who reviews a built change. High risk adds the suggested roles by itself. Otherwise they wait for a yes.
pub fn choose(
    root: &Path,
    c: &Value,
    contract: &Value,
    after: &Value,
    delta: &Value,
    graph: &Value,
    assessment: &mut Value,
) {
    let changes = arr(&delta["changes"]);
    let mut suggested = vec![];
    if let Some(why) = security(changes, delta) {
        suggested.push(json!({"id":"security","why":why}));
    }
    if let Some(why) = untested(root, &after["files"], changes, graph) {
        suggested.push(json!({"id":"tests","why":why}));
    }
    let mut chosen = vec![];
    if assessment["requiresReview"] == true {
        chosen.push(json!({"id":"reviewer","why":"The rules ask for a review."}));
    }
    for id in IDS {
        if arr(&contract["roles"]).contains(&json!(id)) && !chosen.iter().any(|r| r["id"] == id) {
            chosen.push(json!({"id":id,"why":"Chosen in the contract."}));
        }
    }
    suggested.retain(|role| !chosen.iter().any(|r| r["id"] == role["id"]));
    if assessment["risk"] == "high" && c["review"] != "never" {
        while chosen.len() < AUTOMATIC && !suggested.is_empty() {
            chosen.push(suggested.remove(0));
        }
    }
    assessment["requiresReview"] = json!(!chosen.is_empty());
    assessment["roles"] = json!(chosen);
    assessment["suggested"] = json!(suggested);
}

// The roles a review needs. Runs from before roles existed have one reviewer.
pub fn required(assessment: &Value) -> Vec<&str> {
    match assessment["roles"].as_array() {
        Some(roles) => roles.iter().map(|role| s(&role["id"])).collect(),
        None if assessment["requiresReview"] == true => vec!["reviewer"],
        None => vec![],
    }
}
// What each role said in one review.
pub fn verdicts(review: &Value) -> Vec<Value> {
    match review["roles"].as_array() {
        Some(roles) => roles.clone(),
        None if review["ok"].is_boolean() => {
            vec![json!({"id":"reviewer","ok":review["ok"],"feedback":review["feedback"]})]
        }
        None => vec![],
    }
}
