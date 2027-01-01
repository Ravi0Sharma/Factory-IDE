use super::*;
const STAGES: [&str; 8] = [
    "triage", "plan", "build", "risk", "verify", "review", "human", "ready",
];
const RISKS: [&str; 3] = ["low", "medium", "high"];
const LIMIT: u64 = 256 * 1024;
fn context() -> Value {
    json!({"prepareAtPercent":40,"handoffAtPercent":50,"handoffTargetTokens":800,"unknownUsage":"handoffAtMilestone","skillLoading":"onDemand"})
}
/// Lint, format and type check scripts the project already has. They run first, since they are fast and always give the same answer.
fn static_checks(dir: &Path) -> Vec<(String, Value)> {
    let manifest = read(&dir.join("package.json")).unwrap_or_default();
    let Some(scripts) = manifest["scripts"].as_object() else {
        return vec![];
    };
    scripts
        .iter()
        .filter(|(name, script)| {
            let script = s(script);
            re(
                r"^(lint|type-?check|check|fmt|format)(:[A-Za-z0-9_.-]+)*$",
                name,
            ) && !script.trim().is_empty()
                // A check must end by itself and leave the files alone.
                && !re(r"--(fix|write|watch)\b|\s-w\b", script)
                && (!re(r"^(fmt|format)", name) || re(r"--(check|list-different)\b", script))
        })
        .map(|(name, _)| (name.replace([':', '.'], "-"), json!(["npm", "run", name])))
        .filter(|(id, _)| id.len() <= 64)
        .take(8)
        .collect()
}
pub fn templates(root: &Path) -> Value {
    let desktop = root
        .join("desktop")
        .symlink_metadata()
        .is_ok_and(|m| m.is_dir())
        && root
            .join("desktop/main.js")
            .symlink_metadata()
            .is_ok_and(|m| m.is_file());
    let mut edges = vec![];
    for pair in STAGES[..5].windows(2) {
        edges.push(json!({"from":pair[0],"to":pair[1],"when":"pass"}));
    }
    edges.push(json!({"from":"verify","to":"review","when":"review"}));
    for from in ["verify", "review"] {
        edges.extend([
            json!({"from":from,"to":"human","when":"high"}),
            json!({"from":from,"to":"ready","when":"notHigh"}),
            json!({"from":from,"to":"build","when":"repair","limit":3}),
        ]);
    }
    edges.push(json!({"from":"human","to":"ready","when":"pass"}));
    let workflow = json!({"sessionPolicy":"hybrid","newSessionOnRoleChange":true,"newSessionOnAgentChange":true,"defaultView":"list","nodes":STAGES.map(|id|json!({"id":id})),"edges":edges});
    let profiles = [
        (
            "electron",
            vec![
                ("Style", "low", vec!["renderer/style.css"]),
                ("Interface", "medium", vec!["renderer/board.js"]),
                ("Agent runner", "medium", vec!["lib/chat.js"]),
                ("Electron", "high", vec!["main.js", "preload.js"]),
            ],
        ),
        (
            "backend",
            vec![(
                "Backend",
                "medium",
                vec!["backend/**", "shared/api/**", "server/**"],
            )],
        ),
        (
            "frontend",
            vec![(
                "Frontend",
                "medium",
                vec!["frontend/**", "src/**", "public/**"],
            )],
        ),
        (
            "database",
            vec![(
                "Database",
                "high",
                vec!["database/**", "db/**", "migrations/**"],
            )],
        ),
        (
            "infrastructure",
            vec![(
                "Infrastructure",
                "high",
                vec!["infra/**", ".github/workflows/**", "Dockerfile"],
            )],
        ),
    ];
    let mut result = Map::new();
    let root_checks = static_checks(root);
    for (name, mut lines) in profiles {
        let rules = vec![".agentide/**", "package.json", "package-lock.json"];
        lines.push(("Rules and scripts", "high", rules.clone()));
        let desktop = desktop && name == "electron";
        let cwd = if desktop { "desktop" } else { "." };
        let extra = if name == "electron" {
            "smoke"
        } else {
            "integration"
        };
        let lines = lines
            .iter()
            .map(|(name, risk, paths)| {
                let mut paths: Vec<_> = paths
                    .iter()
                    .map(|p| {
                        if desktop {
                            format!("desktop/{p}")
                        } else {
                            p.to_string()
                        }
                    })
                    .collect();
                if desktop && *name == "Rules and scripts" {
                    paths.extend(rules.iter().map(ToString::to_string));
                }
                json!({"name":name,"risk":risk,"paths":paths})
            })
            .collect::<Vec<_>>();
        let found = if desktop {
            static_checks(&root.join("desktop"))
        } else {
            root_checks.clone()
        };
        let mut checks = json!({"unit":["npm","test"],(extra):["npm","run",extra]});
        let mut required = vec![];
        for (id, command) in found {
            checks[&id] = command;
            required.push(id);
        }
        required.push("unit".into());
        result.insert(name.into(),json!({"version":1,"template":name,"cwd":cwd,"mode":"Factory","workflow":workflow,"context":context(),"unmatched":"high","checks":checks,"required":required,"lines":lines,"fromMedium":[extra],"review":"medium","highRequiresHuman":true,"maxRepairAttempts":3,"pauseAfterSameErrorWithoutProgress":2,"timeoutSeconds":300,"taskBudget":{"maxMinutes":60,"maxTokens":300000},"autoMerge":false}));
    }
    Value::Object(result)
}
fn default_config(root: &Path) -> Result<Value> {
    let choices = templates(root);
    let names = fs::read_dir(root)?
        .map(|e| Ok(e?.file_name()))
        .collect::<std::io::Result<Vec<_>>>()?;
    let has = |s: &str| names.iter().any(|name| name == s);
    if choices["electron"]["cwd"] == "desktop" || has("main.js") || has("preload.js") {
        return Ok(choices["electron"].clone());
    }
    for (profile, paths) in [
        ("backend", &["backend", "server"][..]),
        ("frontend", &["frontend", "src", "public"]),
        ("database", &["database", "db", "migrations"]),
        ("infrastructure", &["infra", "Dockerfile"]),
    ] {
        if paths.iter().any(|p| has(p)) {
            return Ok(choices[profile].clone());
        }
    }
    Ok(choices["electron"].clone())
}
pub fn route(c: &Value, risk: &str, review: bool) -> Result<Vec<&'static str>> {
    let review = review
        || c["review"] == "always"
        || (c["review"] == "medium" && risk != "low")
        || (c["review"] == "high" && risk == "high");
    let mut ids = STAGES[..5].to_vec();
    if review {
        ids.push("review");
    }
    if risk == "high" {
        ids.push("human");
    }
    ids.push("ready");
    for pair in ids.windows(2) {
        let [from, to] = [pair[0], pair[1]];
        let outcome = if from == "verify" && review {
            "review"
        } else if risk == "high" {
            "high"
        } else {
            "notHigh"
        };
        let candidates = arr(&c["workflow"]["edges"])
            .iter()
            .filter(|e| e["from"] == from && (e["when"] == "pass" || e["when"] == outcome))
            .collect::<Vec<_>>();
        ensure!(
            candidates.len() == 1,
            "Expected one {outcome} route from {from}."
        );
        ensure!(
            candidates[0]["to"] == to,
            "Invalid route from {from}. Expected {to} before Ready."
        );
    }
    Ok(ids)
}
fn bounded(v: &Value, min: u64, max: u64) -> bool {
    v.as_u64().is_some_and(|x| (min..=max).contains(&x))
}
fn label(v: &Value) -> bool {
    v.as_str().is_some_and(|s| {
        !s.trim().is_empty() && s.encode_utf16().count() <= 160 && !s.chars().any(|c| c < ' ')
    })
}
fn list(v: &Value, p: impl Fn(&Value) -> bool) -> bool {
    v.as_array()
        .is_some_and(|a| a.len() <= 256 && a.iter().all(p))
}
fn one(v: &Value, choices: &[&str]) -> bool {
    v.as_str().is_some_and(|s| choices.contains(&s))
}
pub fn validate(c: &Value) -> Result<()> {
    let w = &c["workflow"];
    ensure!(
        c["version"] == 1 && w.is_object(),
        "Expected Factory version 1."
    );
    ensure!(
        one(&c["mode"], &["Factory", "Assisted", "Autonomous"]),
        "Unknown Factory mode."
    );
    ensure!(
        one(
            &c["template"],
            &[
                "electron",
                "backend",
                "frontend",
                "database",
                "infrastructure"
            ]
        ),
        "Unknown template."
    );
    ensure!(
        one(&c["cwd"], &[".", "desktop"]),
        "Choose the project root or desktop as the working directory."
    );
    ensure!(
        one(&c["review"], &["always", "medium", "high", "never"]),
        "Invalid review policy."
    );
    ensure!(
        c["highRequiresHuman"] == true
            && c["unmatched"] == "high"
            && c["autoMerge"] == false
            && c["pauseAfterSameErrorWithoutProgress"] == 2,
        "Locked safety settings have changed."
    );
    for (source, locked) in [
        (&c["context"], context()),
        (
            w,
            json!({"sessionPolicy":"hybrid","newSessionOnRoleChange":true,"newSessionOnAgentChange":true}),
        ),
    ] {
        for (key, value) in locked.as_object().unwrap() {
            ensure!(source[key] == *value, "Locked policy changed: {key}");
        }
    }
    ensure!(
        bounded(&c["maxRepairAttempts"], 0, 3)
            && bounded(&c["taskBudget"]["maxMinutes"], 1, 1440)
            && bounded(&c["taskBudget"]["maxTokens"], 1, 10000000)
            && (c["taskBudget"]["maxReviewTokens"].is_null()
                || bounded(&c["taskBudget"]["maxReviewTokens"], 1, 10000000))
            && bounded(&c["timeoutSeconds"], 1, 86400),
        "Check the timeout, repair limit and task budget."
    );
    ensure!(
        (c["parallel"].is_null() || bounded(&c["parallel"], 1, workspace::LIMIT as u64))
            && ["autoStart", "commit"]
                .iter()
                .all(|key| c[*key].is_null() || c[*key].is_boolean()),
        "Choose 1 to 3 runs at a time, and yes or no for automatic start and commits."
    );
    let checks = c["checks"]
        .as_object()
        .filter(|c| c.len() <= 64)
        .context("Invalid checks.")?;
    for (id, args) in checks {
        ensure!(
            re(r"^[A-Za-z][A-Za-z0-9_-]{0,63}$", id)
                && ![
                    "constructor",
                    "hasOwnProperty",
                    "isPrototypeOf",
                    "propertyIsEnumerable",
                    "toLocaleString",
                    "toString",
                    "valueOf"
                ]
                .contains(&id.as_str()),
            "Invalid check name."
        );
        ensure!(
            args == &json!(["npm", "test"])
                || (arr(args).len() == 3
                    && args[0] == "npm"
                    && args[1] == "run"
                    && re(r"^[A-Za-z0-9][A-Za-z0-9_:.-]{0,99}$", s(&args[2]))),
            "Use npm test or npm run <script> for {id}."
        );
    }
    let known = |v: &Value| checks.contains_key(s(v));
    ensure!(
        list(&c["required"], known)
            && !arr(&c["required"]).is_empty()
            && list(&c["fromMedium"], known),
        "Choose at least one base check and use only defined check names."
    );
    if c["template"] == "electron" || c["cwd"] == "desktop" {
        ensure!(
            arr(&c["required"]).contains(&json!("unit"))
                && arr(&c["fromMedium"]).contains(&json!("smoke"))
                && c["checks"]["unit"] == json!(["npm", "test"])
                && c["checks"]["smoke"] == json!(["npm", "run", "smoke"]),
            "Electron requires npm test and, from Medium, npm run smoke."
        );
    }
    let lines = arr(&c["lines"]);
    ensure!((1..=256).contains(&lines.len()), "Define 1–256 lines.");
    let mut names = HashSet::new();
    for line in lines {
        let name = s(&line["name"]);
        ensure!(
            label(&line["name"]) && names.insert(name) && one(&line["risk"], &RISKS),
            "Choose unique line names and valid risk levels."
        );
        ensure!(
            list(&line["paths"], |p| label(p)
                && !s(p).contains(['\\', ':'])
                && policy::relative(s(p)).is_some())
                && !arr(&line["paths"]).is_empty(),
            "Use project-relative paths for {name}."
        );
        ensure!(
            line["required"].is_null() || list(&line["required"], known),
            "Unknown check on {name}."
        );
        for key in ["enabled", "review"] {
            ensure!(
                line.get(key).is_none_or(Value::is_boolean),
                "Invalid {key}."
            );
        }
    }
    ensure!(
        one(&w["defaultView"], &["list", "graph"]),
        "Unknown workflow view."
    );
    let nodes = arr(&w["nodes"]);
    ensure!(
        nodes.len() == STAGES.len() && STAGES.iter().all(|id| nodes.iter().any(|n| n["id"] == *id)),
        "Include every station exactly once."
    );
    for n in nodes {
        ensure!(
            n["agent"].is_null()
                || (one(&n["id"], &["triage", "plan", "build", "review"])
                    && one(&n["agent"], &["codex", "claude", "gemini"])),
            "Invalid station agent."
        );
        ensure!(
            n["skills"].is_null() || list(&n["skills"], label),
            "Invalid station skills."
        );
        for key in ["x", "y"] {
            ensure!(
                n[key].is_null() || bounded(&n[key], 0, 2000),
                "Invalid graph position."
            );
        }
    }
    let mut seen = HashSet::new();
    ensure!(
        w["edges"].is_array() && arr(&w["edges"]).len() <= 32,
        "Invalid workflow connections."
    );
    for e in arr(&w["edges"]) {
        let from = s(&e["from"]);
        let when = s(&e["when"]);
        ensure!(
            one(&e["from"], &STAGES) && one(&e["to"], &STAGES) && from != "ready",
            "Unknown connection or exit from Ready."
        );
        ensure!(
            seen.insert((from, when)),
            "Duplicate connection for {from}/{when}."
        );
        if when == "repair" {
            ensure!(
                ["verify", "review"].contains(&from)
                    && e["to"] == "build"
                    && bounded(&e["limit"], 1, 3),
                "A repair must return from Verify or Review to Build with a limit of 1–3."
            );
        } else {
            let valid = match from {
                "verify" => ["review", "high", "notHigh"].contains(&when),
                "review" => ["high", "notHigh"].contains(&when),
                _ => when == "pass",
            };
            ensure!(valid, "Invalid outcome for {from}.");
        }
    }
    let mut routes = c.clone();
    routes["review"] = json!("never");
    for risk in RISKS {
        for review in [false, true] {
            route(&routes, risk, review)?;
        }
    }
    ensure!(
        serde_json::to_vec_pretty(c)?.len() < LIMIT as usize,
        "Factory configuration exceeds 256 KiB."
    );
    Ok(())
}
fn location(root: &Path, create: bool) -> Result<Option<PathBuf>> {
    let dir = root.join(".agentide");
    if create {
        fs::create_dir_all(&dir)?;
    }
    let Some(parent) = optional(&dir)? else {
        return Ok(None);
    };
    ensure!(parent.is_dir(), ".agentide must be a local directory.");
    let file = dir.join("factory.json");
    let stat = optional(&file)?;
    ensure!(
        stat.as_ref()
            .is_none_or(|m| m.is_file() && m.len() <= LIMIT),
        "Expected a local factory.json under 256 KiB."
    );
    Ok((stat.is_some() || create).then_some(file))
}
pub fn load(root: &Path) -> Result<Value> {
    let Some(path) = location(root, false)? else {
        return default_config(root);
    };
    let data = read(&path)?;
    ensure!(
        data["version"] == 1 && data["workflow"].is_object(),
        "Expected Factory version 1."
    );
    let mut c = templates(root)["electron"].clone();
    let mut workflow = c["workflow"].as_object().unwrap().clone();
    workflow.extend(data["workflow"].as_object().unwrap().clone());
    let migrate = data["cwd"].is_null() && c["cwd"] == "desktop";
    c.as_object_mut()
        .unwrap()
        .extend(data.as_object().unwrap().clone());
    c["workflow"] = Value::Object(workflow);
    if migrate && let Some(lines) = c["lines"].as_array_mut() {
        for l in lines {
            if let Some(paths) = l["paths"].as_array_mut() {
                for p in paths {
                    let path = s(p);
                    if !path.starts_with("desktop/") && !path.starts_with(".agentide/") {
                        *p = json!(format!("desktop/{path}"));
                    }
                }
            }
        }
    }
    validate(&c)?;
    Ok(c)
}
pub fn save(root: &Path, c: &Value) -> Result<()> {
    validate(c)?;
    write(
        &location(root, true)?.context("Missing configuration path")?,
        c,
    )
}
