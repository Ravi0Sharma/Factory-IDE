use serde_json::{Value, json};
use std::{env, fs, path::PathBuf, process::Command};

pub const IDS: [&str; 3] = ["claude", "codex", "gemini"];

pub fn label(id: &str) -> &str {
    match id {
        "claude" => "Claude Code",
        "codex" => "Codex",
        "gemini" => "Gemini CLI",
        _ => id,
    }
}

fn efforts(id: &str) -> &'static [&'static str] {
    match id {
        "claude" => &["low", "medium", "high", "xhigh", "max"],
        "codex" => &["low", "medium", "high", "xhigh", "max", "ultra"],
        _ => &[],
    }
}

pub fn valid_model(model: &str) -> bool {
    model.len() <= 100
        && model
            .as_bytes()
            .first()
            .is_some_and(u8::is_ascii_alphanumeric)
        && model
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || b"._:/@[]-".contains(&c))
}

fn home() -> PathBuf {
    env::var_os(if cfg!(windows) { "USERPROFILE" } else { "HOME" })
        .map(PathBuf::from)
        .unwrap_or_default()
}

fn paths() -> Vec<PathBuf> {
    let mut paths: Vec<_> = env::split_paths(&env::var_os("PATH").unwrap_or_default())
        .filter(|p| !p.as_os_str().is_empty())
        .collect();
    if cfg!(windows) {
        return paths;
    }
    let home = home();
    paths.push(home.join(".local/bin"));
    paths.extend(["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin"].map(PathBuf::from));
    paths.extend([".npm-global/bin", ".bun/bin", ".cargo/bin", "go/bin"].map(|p| home.join(p)));
    if cfg!(target_os = "macos") {
        paths.push("/Applications/Codex.app/Contents/Resources".into());
        let arch = if cfg!(target_arch = "aarch64") {
            "arm64"
        } else {
            "x64"
        };
        let bin = format!("bin/macos-{}", env::consts::ARCH);
        let suffix = format!("-darwin-{arch}");
        let mut versions: Vec<_> = fs::read_dir(home.join(".vscode/extensions"))
            .into_iter()
            .flatten()
            .flatten()
            .filter_map(|e| {
                let name = e.file_name();
                let version = name
                    .to_str()?
                    .strip_prefix("openai.chatgpt-")?
                    .strip_suffix(&suffix)?;
                let key: Vec<_> = version
                    .split('.')
                    .map(|s| s.parse::<u64>().unwrap_or_default())
                    .collect();
                Some((key, e.path().join(&bin)))
            })
            .collect();
        versions.sort_unstable_by(|a, b| b.cmp(a));
        if let Some((_, path)) = versions
            .into_iter()
            .find(|(_, p)| p.join("codex").is_file())
        {
            paths.push(path);
        }
    }
    let mut seen = std::collections::HashSet::new();
    paths.retain(|p| seen.insert(p.clone()));
    paths
}

pub fn binary(name: &str) -> Option<PathBuf> {
    let extensions: &[&str] = if cfg!(windows) {
        &[".exe", ".cmd", ".bat", ""]
    } else {
        &[""]
    };
    paths()
        .into_iter()
        .flat_map(|p| {
            extensions
                .iter()
                .map(move |ext| p.join(format!("{name}{ext}")))
        })
        .find(|p| {
            let Ok(metadata) = p.metadata() else {
                return false;
            };
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                if metadata.permissions().mode() & 0o111 == 0 {
                    return false;
                }
            }
            metadata.is_file()
        })
}

pub fn command(name: &str) -> Command {
    with_path(binary(name).unwrap_or_else(|| name.into()))
}

pub(super) fn with_path(program: PathBuf) -> Command {
    let mut command = Command::new(program);
    if let Ok(path) = env::join_paths(paths()) {
        command.env("PATH", path);
    }
    command
}

pub fn list_agents() -> Value {
    let cached = fs::read(home().join(".codex/models_cache.json"))
        .ok()
        .and_then(|bytes| serde_json::from_slice::<Value>(&bytes).ok())
        .unwrap_or_default();
    let codex: Vec<_> = cached
        .as_array()
        .or_else(|| cached["models"].as_array())
        .into_iter()
        .flatten()
        .filter(|m| m["visibility"] != "hide")
        .filter_map(|m| {
            m["slug"]
                .as_str()
                .filter(|s| !s.is_empty())
                .or_else(|| m["id"].as_str())
        })
        .filter(|s| valid_model(s))
        .collect();
    Value::Array(
        IDS.into_iter()
            .zip(["CLAUDE.md", "AGENTS.md", "GEMINI.md"])
            .map(|(id, file)| {
                let path = binary(id);
                let models = match id {
                    "claude" => &["fable", "opus", "sonnet", "haiku"][..],
                    "codex" => &codex,
                    _ => &[],
                };
                json!({"id":id, "label":label(id), "available":path.is_some(), "path":path,
            "instructionFile":file, "efforts":efforts(id), "models":models})
            })
            .collect(),
    )
}

pub fn arguments(
    agent: &str,
    body: &str,
    instructions: &str,
    session: &str,
    setup: bool,
    permission: &str,
    options: &Value,
) -> (Vec<String>, String) {
    let model = super::string(&options["model"]);
    let effort = super::string(&options["effort"]);
    let mut chosen = Vec::new();
    if valid_model(model) {
        chosen.extend([
            if agent == "codex" { "-m" } else { "--model" }.into(),
            model.into(),
        ]);
    }
    if efforts(agent).contains(&effort) {
        if agent == "codex" {
            chosen.extend(["-c".into(), format!("model_reasoning_effort=\"{effort}\"")]);
        } else {
            chosen.extend(["--effort".into(), effort.into()]);
        }
    }
    let mut args = Vec::new();
    let mut extend = |items: &[&str]| args.extend(items.iter().map(|item| (*item).to_owned()));
    match agent {
        "claude" => extend(&[
            "-p",
            "--output-format",
            "stream-json",
            "--verbose",
            "--permission-mode",
            permission,
            "--permission-prompts",
            "none",
        ]),
        "codex" => {
            let sandbox = if permission == "plan" {
                "read-only"
            } else {
                "workspace-write"
            };
            extend(&[
                "-a",
                "never",
                "exec",
                "--json",
                "--sandbox",
                sandbox,
                "--skip-git-repo-check",
            ]);
            if !session.is_empty() {
                extend(&["resume"]);
            }
        }
        _ => {
            extend(&["--output-format", "stream-json"]);
            match permission {
                "bypassPermissions" => extend(&["--yolo"]),
                "plan" => extend(&["--approval-mode", "plan"]),
                "acceptEdits" | "auto" => extend(&["--approval-mode", "auto_edit"]),
                _ => {}
            }
        }
    }
    args.extend(chosen);
    if !session.is_empty() {
        if agent != "codex" {
            args.push("--resume".into());
        }
        args.push(session.into());
    }
    if agent == "codex" {
        args.push("-".into());
    }
    if agent == "claude" && !instructions.is_empty() {
        args.extend(["--append-system-prompt".into(), instructions.into()]);
    }
    let stdin = if agent != "claude" && !instructions.is_empty() && (session.is_empty() || setup) {
        format!("<instruktioner>\n{instructions}\n</instruktioner>\n\n{body}")
    } else {
        body.into()
    };
    (args, stdin)
}

pub fn valid_effort(agent: &str, effort: &str) -> bool {
    efforts(agent).contains(&effort)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn matches_recorded_javascript_arguments_and_stdin() {
        let cases = include_str!("command-parity.jsonl");
        assert_eq!(cases.lines().count(), 45);
        for case in cases.lines() {
            let case: Value = serde_json::from_str(case).unwrap();
            let input = &case["input"];
            let (args, stdin) = arguments(
                super::super::string(&case["agent"]),
                super::super::string(&input["text"]),
                super::super::string(&input["systemPrompt"]),
                super::super::string(&input["sessionId"]),
                input["contextChanged"] == true,
                super::super::string(&input["permissionMode"]),
                input,
            );
            assert_eq!(
                json!({"args":args,"stdin":stdin}),
                case["expected"],
                "{case}"
            );
        }
    }

    #[test]
    fn resumed_codex_sets_model_and_effort_after_resume() {
        let options = json!({"model":"gpt-6.3-astra","effort":"high"});
        let (args, stdin) = arguments("codex", "--request", "Steg", "tid", false, "plan", &options);
        assert_eq!(
            &args[args.len() - 7..],
            [
                "resume",
                "-m",
                "gpt-6.3-astra",
                "-c",
                "model_reasoning_effort=\"high\"",
                "tid",
                "-"
            ]
        );
        assert!(args.contains(&"read-only".into()));
        assert_eq!(stdin, "--request");
        let (_, updated) = arguments("codex", "mer", "Ny skill", "tid", true, "plan", &options);
        assert_eq!(
            updated,
            "<instruktioner>\nNy skill\n</instruktioner>\n\nmer"
        );
    }

    #[test]
    fn cli_modes_validation_and_stdin() {
        let (args, stdin) = arguments(
            "claude",
            "--not-a-flag",
            "Be kind",
            "abc",
            false,
            "plan",
            &json!({}),
        );
        assert_eq!(
            args,
            [
                "-p",
                "--output-format",
                "stream-json",
                "--verbose",
                "--permission-mode",
                "plan",
                "--permission-prompts",
                "none",
                "--resume",
                "abc",
                "--append-system-prompt",
                "Be kind"
            ]
        );
        assert_eq!(stdin, "--not-a-flag");
        for (mode, flags) in [
            ("acceptEdits", vec!["--approval-mode", "auto_edit"]),
            ("auto", vec!["--approval-mode", "auto_edit"]),
            ("plan", vec!["--approval-mode", "plan"]),
            ("bypassPermissions", vec!["--yolo"]),
        ] {
            let (args, _) = arguments(
                "gemini",
                "x",
                "",
                "",
                false,
                mode,
                &json!({"model":"gemini-pro","effort":"high"}),
            );
            assert_eq!(&args[2..args.len() - 2], flags);
            assert_eq!(&args[args.len() - 2..], ["--model", "gemini-pro"]);
        }
        for bad in [
            "",
            "-x",
            "--model",
            "a b",
            "a;b",
            "a\nb",
            "a=b",
            &"x".repeat(101),
        ] {
            assert!(!valid_model(bad));
        }
        for good in [
            "opus",
            "claude-opus-5-5",
            "gpt-6.3-astra",
            "opus[1m]",
            "models/gemini-pro",
        ] {
            assert!(valid_model(good));
        }
    }
}
