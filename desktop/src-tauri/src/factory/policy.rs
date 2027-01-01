use super::*;
use unicode_normalization::UnicodeNormalization;
pub fn relative(name: &str) -> Option<String> {
    if name.chars().any(|c| c < ' ' || c == ':') {
        return None;
    }
    let name = name.replace('\\', "/");
    name.split('/')
        .all(|p| !matches!(p, "" | "." | ".."))
        .then_some(name)
}
fn wildcard<T: PartialEq>(
    input: &[T],
    pattern: &[T],
    star: T,
    test: impl Fn(&T, &T) -> bool,
) -> bool {
    let (mut i, mut j, mut start) = (0, 0, 0);
    let mut fallback = None;
    while i < input.len() {
        if pattern.get(j) == Some(&star) {
            fallback = Some(j);
            j += 1;
            start = i;
        } else if pattern.get(j).is_some_and(|p| test(&input[i], p)) {
            i += 1;
            j += 1;
        } else if let Some(prev) = fallback {
            j = prev + 1;
            start += 1;
            i = start;
        } else {
            return false;
        }
    }
    pattern[j..].iter().all(|p| p == &star)
}
fn matches(file: &str, patterns: &Value) -> bool {
    arr(patterns)
        .iter()
        .filter_map(|p| relative(p.as_str()?))
        .any(|p| {
            wildcard(
                &file.split('/').collect::<Vec<_>>(),
                &p.split('/').collect::<Vec<_>>(),
                "**",
                |file, pat| {
                    wildcard(
                        &file.encode_utf16().collect::<Vec<_>>(),
                        &pat.encode_utf16().collect::<Vec<_>>(),
                        42,
                        |a, b| *b == 63 || a == b,
                    )
                },
            )
        })
}
pub fn can_write(contract: &Value, name: &str) -> bool {
    let Some(file) = relative(name) else {
        return false;
    };
    if !matches(&file, &contract["scope"]) {
        return false;
    }
    let paths = &contract["protected"];
    if !paths.is_null()
        && (!paths.is_array() || arr(paths).iter().any(|p| relative(s(p)).is_none()))
    {
        return false;
    }
    let folded = json!(
        arr(paths)
            .iter()
            .map(|p| s(p).nfc().collect::<String>().to_lowercase())
            .collect::<Vec<_>>()
    );
    !matches(&file.nfc().collect::<String>().to_lowercase(), &folded)
        && !file.split('/').any(|p| {
            matches!(
                p.to_ascii_lowercase().as_str(),
                ".git" | ".beads" | "node_modules" | crate::integrations::GRAPH
            ) || p.ends_with(['.', ' '])
        })
}
pub fn permission(station: &str, plan: bool, unattended: bool, enforced: bool) -> Result<()> {
    if ["build", "verify"].contains(&station) {
        ensure!(!plan, "Plan mode prevents writes and project commands.");
        ensure!(
            !unattended || enforced,
            "Unattended work requires enforced command and write restrictions."
        );
    } else {
        ensure!(
            [
                "intake",
                "triage",
                "plan",
                "blastradius",
                "blast",
                "risk",
                "review",
                "human",
                "ready"
            ]
            .contains(&station),
            "Unknown station."
        );
    }
    Ok(())
}
#[derive(Default)]
struct Assessment {
    lines: Vec<String>,
    reasons: Vec<String>,
    violations: Vec<String>,
    checks: Vec<String>,
    commands: Vec<(Value, String)>,
    aliases: Map<String, Value>,
    level: usize,
    uncertain: bool,
    review: bool,
}
fn add(list: &mut Vec<String>, item: impl Into<String>) {
    let item = item.into();
    if !list.contains(&item) {
        list.push(item);
    }
}
impl Assessment {
    fn raise(&mut self, level: usize, reason: impl Into<String>) {
        self.level = self.level.max(level);
        add(&mut self.reasons, reason);
    }
    fn unknown(&mut self, reason: impl Into<String>) {
        self.uncertain = true;
        self.raise(2, reason);
    }
    fn require(&mut self, c: &Value, ids: &[Value], cause: &str) {
        for id in ids {
            let id = s(id);
            let cmd = &c["checks"][id];
            if arr(cmd).is_empty() || arr(cmd).iter().any(|a| !a.is_string()) {
                self.unknown(format!("Missing command for required check: {id}."));
                add(&mut self.checks, id);
                continue;
            }
            if let Some((_, first)) = self.commands.iter().find(|(args, _)| args == cmd) {
                if first != id {
                    self.aliases.insert(id.into(), json!(first));
                }
            } else {
                add(&mut self.checks, id);
                self.commands.push((cmd.clone(), id.into()));
            }
            add(&mut self.reasons, format!("{cause} requires {id}."));
        }
    }
}
pub fn assess(c: &Value, changes: &[Value], options: &Value, contract: Option<&Value>) -> Value {
    let mut a = Assessment::default();
    let electron =
        s(&c["template"]).is_empty() || c["template"] == "electron" || c["cwd"] == "desktop";
    if options["incomplete"] == true {
        a.unknown("File inventory is incomplete.");
    }
    for reason in arr(&options["reasons"]) {
        a.unknown(s(reason));
    }
    for path in arr(&options["permissionChanges"]) {
        a.raise(2, format!("{}: file permissions changed.", s(path)));
    }
    for path in arr(&options["linkChanges"]) {
        a.unknown(format!("{}: inspect changed symbolic link.", s(path)));
    }
    a.require(c, arr(&c["required"]), "Project");
    if electron {
        a.require(c, &[json!("unit")], "Electron");
    }
    // A person who has to approve should never be the first to look for mistakes.
    a.review |= c["review"] != "never" && c["mode"] == "Assisted";
    if let Some(contract) = contract {
        let manual = |criterion: &Value| s(&criterion["check"]).is_empty();
        a.review |= c["review"] != "never" && arr(&contract["done_when"]).iter().any(manual);
        for criterion in arr(&contract["done_when"]) {
            if !s(&criterion["check"]).is_empty() {
                a.require(c, &[criterion["check"].clone()], "Task contract");
            }
        }
    }
    let mut files = vec![];
    for change in changes {
        let names = if change.is_string() {
            vec![change]
        } else {
            ["oldPath", "newPath", "path", "old", "new"]
                .into_iter()
                .filter_map(|k| change.get(k).filter(|v| !v.is_null()))
                .collect()
        };
        if names.is_empty() {
            a.unknown("Missing changed file path.");
        }
        for name in names {
            if let Some(path) = relative(s(name)) {
                add(&mut files, path);
            } else {
                a.unknown(format!(
                    "Invalid project-relative path: {}",
                    name.as_str()
                        .map_or_else(|| name.to_string(), str::to_owned)
                ));
            }
        }
    }
    if files.is_empty() {
        a.unknown("No changed paths to assess.");
    }
    for file in files {
        let mut matched = false;
        for line in arr(&c["lines"]) {
            if line["enabled"] == false || !matches(&file, &line["paths"]) {
                continue;
            }
            matched = true;
            let name = s(&line["name"]);
            let risk = s(&line["risk"]);
            add(&mut a.lines, name);
            if let Some(level) = ["low", "medium", "high"].iter().position(|v| *v == risk) {
                a.raise(level, format!("{file}: {name} ({risk})."));
            } else {
                a.unknown(format!("{name}: missing or invalid risk."));
            }
            a.require(c, arr(&line["required"]), name);
            a.review |= line["review"] == true;
        }
        if !matched {
            let reason = format!("{file}: no active line covers this file.");
            // In a run's own copy nothing is at stake before a person says yes, so the highest risk is enough and the work is not lost.
            if options["copy"] == true {
                a.raise(2, reason);
            } else {
                a.unknown(reason);
            }
        }
        if matches(&file, &c["protected"])
            || contract.is_some_and(|contract| !can_write(contract, &file))
        {
            let reason = format!("{file}: protected or outside approved scope.");
            add(&mut a.violations, &reason);
            a.raise(2, reason);
        }
        if re(
            r"(?i)(^|/)(\.agentide/|\.github/workflows/|\.npmrc$|package(-lock)?\.json$|npm-shrinkwrap\.json$)",
            &file,
        ) {
            a.raise(
                2,
                format!("{file}: rules, dependencies or commands changed."),
            );
        }
        if electron {
            let local = file.to_lowercase();
            let local = local.strip_prefix("desktop/").unwrap_or(&local);
            if ["main.js", "preload.js"].contains(&local)
                || re(r"^lib/factory(-[\w-]+)?\.js$", local)
            {
                a.raise(2, format!("{file}: locked Electron or Factory rule."));
            }
            if ["renderer/board.js", "lib/chat.js"].contains(&local) {
                a.raise(1, format!("{file}: at least medium for UI or chat."));
            }
            if local == "renderer/style.css" {
                add(
                    &mut a.reasons,
                    "Unit tests do not establish visual correctness.",
                );
            }
        }
        if re(
            r"(?i)(^|/)(dist|build|coverage)/|\.(zip|tar|gz|dmg|asar|safetensors|gguf|onnx|cpuprofile|heapsnapshot)$",
            &file,
        ) && !matches(&file, &c["allowedArtifacts"])
        {
            a.raise(2, format!("{file}: inspect possible generated artifact."));
        }
    }
    if a.level >= 1 {
        a.require(c, arr(&c["fromMedium"]), "Medium and high risk");
        if electron {
            a.require(c, &[json!("smoke")], "Electron at medium or high risk");
        }
    }
    a.review |= c["review"] == "always"
        || (c["review"] == "medium" && a.level >= 1)
        || (c["review"] == "high" && a.level == 2);
    json!({"risk":(["low","medium","high"][a.level]),"lines":a.lines,"reasons":a.reasons,"checks":a.checks,"violations":a.violations,"checkAliases":a.aliases,"requiresHuman":a.level==2,"requiresReview":a.review,"uncertain":a.uncertain})
}
