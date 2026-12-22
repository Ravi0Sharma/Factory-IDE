use super::*;
use std::io::{Read, Write};
use std::os::unix::fs::{MetadataExt, OpenOptionsExt, PermissionsExt};
use std::os::unix::process::CommandExt;
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};
pub fn adapter() -> bool {
    cfg!(target_os = "macos") && Path::new("/usr/bin/sandbox-exec").is_file()
}
fn copy(
    root: &Path,
    source: &Path,
    dest: &Path,
    links: &mut Vec<PathBuf>,
    generated: &[PathBuf],
    cancel: &Cancellation,
) -> Result<()> {
    ensure!(!stopped(cancel), "Verification cancelled.");
    if source != root
        && source
            .file_name()
            .is_some_and(|p| p == ".git" || p == ".beads")
    {
        return Ok(());
    }
    let stat = fs::symlink_metadata(source)?;
    if stat.is_dir() && generated.iter().any(|dir| dir == source) {
        return Ok(());
    }
    if stat.is_symlink() {
        let link = fs::read_link(source)?;
        let target = source.canonicalize()?;
        ensure!(
            !link.is_absolute() && target.starts_with(root) && target != root,
            "Unsafe verification link: {}",
            source.strip_prefix(root)?.display()
        );
        std::os::unix::fs::symlink(link, dest)?;
        links.push(dest.to_path_buf());
    } else if stat.is_dir() {
        ensure!(
            source.canonicalize()? == source,
            "Directory changed during verification copy."
        );
        fs::create_dir(dest)?;
        for entry in fs::read_dir(source)? {
            let entry = entry?;
            copy(
                root,
                &entry.path(),
                &dest.join(entry.file_name()),
                links,
                generated,
                cancel,
            )?;
        }
    } else if stat.is_file() {
        let mut input = fs::OpenOptions::new()
            .read(true)
            .custom_flags(libc::O_NOFOLLOW)
            .open(source)?;
        let opened = input.metadata()?;
        ensure!(
            opened.is_file() && opened.ino() == stat.ino() && opened.dev() == stat.dev(),
            "File replaced during verification copy."
        );
        let mut output = fs::OpenOptions::new()
            .create_new(true)
            .write(true)
            .open(dest)?;
        std::io::copy(&mut input, &mut output)?;
        output.set_permissions(fs::Permissions::from_mode(stat.mode()))?;
    } else {
        bail!(
            "Unsupported verification file: {}",
            source.strip_prefix(root)?.display()
        );
    }
    Ok(())
}
fn clean(text: &str) -> String {
    let text = regex(r"\x1b\[[\d;]*m").replace_all(text, "");
    let text = regex(r"(?i)((?:password|secret|token|api[_-]?key)\s*[=:]\s*|bearer\s+)\S+")
        .replace_all(&text, "${1}[redacted]");
    regex(r"\b(?:sk-|ghp_|github_pat_)[a-zA-Z0-9_-]{12,}")
        .replace_all(&text, "[redacted]")
        .into_owned()
}
fn error_key(text: &str) -> String {
    let key = text
        .lines()
        .filter(|l| re(r"(?i)not ok|error|fail|expected|actual|✖|×", l))
        .collect::<Vec<_>>()
        .join("\n");
    let key = if key.is_empty() { text } else { &key };
    let key =
        regex(r"agentide-check-[\w-]+|\d+(?:\.\d+)?\s*(?:ms|seconds?|s)\b").replace_all(key, "");
    key.split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .chars()
        .take(500)
        .collect()
}
fn execute(
    argv: &Value,
    cwd: &Path,
    home: &Path,
    timeout: u64,
    log_dir: &Path,
    cancel: &Cancellation,
    unattended: bool,
) -> Result<Value> {
    let name = argv[2].as_str().unwrap_or("test");
    let manifest = read(&cwd.join("package.json"))?;
    if s(&manifest["scripts"][name]).trim().is_empty() {
        return Ok(json!({"status":"missing","summary":format!("Missing npm script: {name}")}));
    }
    if stopped(cancel) {
        return Ok(json!({"status":"aborted","summary":"Verification cancelled."}));
    }
    fs::create_dir_all(log_dir)?;
    let log_path = log_dir.join(format!("{}.log", uuid::Uuid::new_v4()));
    let mut log = fs::OpenOptions::new()
        .create_new(true)
        .write(true)
        .mode(0o600)
        .open(&log_path)?;
    let mut cmd = if unattended {
        ensure!(
            adapter(),
            "Unattended checks require the macOS sandbox adapter."
        );
        let scratch = home
            .parent()
            .context("Missing scratch directory")?
            .canonicalize()?;
        let mut cmd = Command::new("/usr/bin/sandbox-exec");
        cmd.arg("-D").arg(format!("SCRATCH={}",scratch.display())).args(["-p",r#"(version 1) (allow default) (deny network*) (deny file-write*) (allow file-write* (subpath (param "SCRATCH")) (literal "/dev/null"))"#,"/usr/bin/env","npm"]);
        cmd
    } else {
        Command::new("npm")
    };
    let path = crate::chat::command("npm")
        .get_envs()
        .find_map(|(k, v)| (k == "PATH").then(|| v.map(ToOwned::to_owned)))
        .flatten()
        .or_else(|| std::env::var_os("PATH"))
        .unwrap_or_default();
    let path = std::env::join_paths(std::env::split_paths(&path).filter(|p| p.is_absolute()))?;
    cmd.env_clear()
        .env("PATH", path)
        .env("CI", "true")
        .env("npm_config_offline", "true")
        .env("npm_config_update_notifier", "false")
        .env("npm_config_userconfig", home.join(".npmrc"));
    for k in ["HOME", "TMPDIR", "TEMP", "TMP", "USERPROFILE"] {
        cmd.env(k, home);
    }
    for k in [
        "LANG",
        "LC_ALL",
        "DISPLAY",
        "WAYLAND_DISPLAY",
        "SystemRoot",
        "ComSpec",
        "PATHEXT",
    ] {
        if let Some(v) = std::env::var_os(k) {
            cmd.env(k, v);
        }
    }
    cmd.args(arr(argv).iter().skip(1).map(s))
        .current_dir(cwd)
        .process_group(0)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    let mut process = cancel.process.lock();
    if stopped(cancel) {
        return Ok(json!({"status":"aborted","summary":"Verification cancelled."}));
    }
    let mut child = match cmd.spawn() {
        Ok(child) => child,
        Err(error) => {
            return Ok(
                json!({"status":"environment","exitCode":null,"summary":error.to_string(),"logPath":log_path}),
            );
        }
    };
    *process = Some(child.id());
    drop(process);
    let _registration = ProcessRegistration(cancel);
    let stdout = child.stdout.take().context("Missing stdout")?;
    let stderr = child.stderr.take().context("Missing stderr")?;
    let (tx, rx) = std::sync::mpsc::sync_channel::<Vec<u8>>(64);
    for mut stream in [Box::new(stdout) as Box<dyn Read + Send>, Box::new(stderr)] {
        let tx = tx.clone();
        std::thread::spawn(move || {
            let mut buf = [0; 4096];
            while let Ok(n) = stream.read(&mut buf) {
                if n == 0 || tx.send(buf[..n].to_vec()).is_err() {
                    break;
                }
            }
        });
    }
    drop(tx);
    let start = Instant::now();
    let mut tail = vec![];
    let mut status = "";
    let mut problem = None;
    let mut drained = false;
    let mut exit = None;
    while !drained || exit.is_none() {
        if status.is_empty() {
            if stopped(cancel) {
                status = "aborted";
            } else if start.elapsed() >= Duration::from_millis(timeout) {
                status = "timeout";
            }
            if !status.is_empty() {
                unsafe {
                    libc::kill(-(child.id() as i32), libc::SIGKILL);
                }
            }
        }
        match rx.recv_timeout(Duration::from_millis(10)) {
            Ok(chunk) => {
                tail.extend(&chunk);
                if tail.len() > 16000 {
                    tail.drain(..tail.len() - 16000);
                }
                if problem.is_none()
                    && let Err(e) = log.write_all(&chunk)
                {
                    problem = Some(e.to_string());
                    status = "environment";
                    unsafe {
                        libc::kill(-(child.id() as i32), libc::SIGKILL);
                    }
                }
            }
            Err(std::sync::mpsc::RecvTimeoutError::Disconnected) => {
                drained = true;
                std::thread::sleep(Duration::from_millis(10));
            }
            Err(std::sync::mpsc::RecvTimeoutError::Timeout) => {}
        }
        if exit.is_none() {
            exit = child.try_wait()?;
        }
        if exit.is_some() && !status.is_empty() {
            break;
        }
    }
    let code = exit.and_then(|e| e.code());
    let out = clean(&String::from_utf8_lossy(&tail));
    let out = out.trim();
    if status.is_empty() {
        status = match code {
            None => "aborted",
            Some(0) => "passed",
            Some(126 | 127) => "environment",
            _ if re(
                r"sandbox-exec:|Operation not permitted|command not found|: not found|ENOENT|Cannot find module|EACCES|ENOSPC",
                out,
            ) =>
            {
                "environment"
            }
            _ => "failed",
        };
    }
    let summary = problem.unwrap_or_else(|| {
        if out.is_empty() {
            status.into()
        } else {
            let mut end = out.chars().rev().take(1200).collect::<Vec<_>>();
            end.reverse();
            end.into_iter().collect()
        }
    });
    let mut result = json!({"status":status,"exitCode":code,"summary":summary,"logPath":log_path});
    if status == "failed" {
        result["errorKey"] = json!(error_key(out));
    }
    Ok(result)
}
pub fn checks(
    core: &Core,
    project: &Path,
    r: &Value,
    c: &Value,
    log: &Path,
    cancel: &Cancellation,
) -> Result<Vec<Value>> {
    config::validate(c)?;
    let tmp = tempfile::Builder::new()
        .prefix("agentide-check-")
        .tempdir()?;
    let dest = tmp.path().join("project");
    let home = tmp.path().join("home");
    fs::create_dir(&home)?;
    let check_source = || -> Result<Value> {
        let source = inventory::scan(project);
        ensure!(
            source["incomplete"] == false
                && source["version"] == r["version"]
                && inventory::fingerprint(project, c)? == s(&r["fingerprint"]),
            "Files or rules changed. Reassess and verify again."
        );
        Ok(source)
    };
    let source = check_source()?;
    let root = project.canonicalize()?;
    let mut links = vec![];
    let generated = inventory::generated_targets(&root);
    copy(&root, &root, &dest, &mut links, &generated, cancel)?;
    let copy_root = dest.canonicalize()?;
    for link in &links {
        ensure!(
            link.canonicalize()
                .is_ok_and(|target| target.starts_with(&copy_root) && target != copy_root),
            "Unsafe verification link: {}",
            link.strip_prefix(&dest)?.display()
        );
    }
    let mut results = vec![];
    for id in arr(&r["assessment"]["checks"]) {
        let id = s(id);
        let command = &c["checks"][id];
        let start = now();
        let mut result = json!({"id":id,"version":r["version"],"fingerprint":r["fingerprint"],"startedAt":start,"exitCode":null});
        if !command.is_null() {
            result["command"] = command.clone();
        }
        let attempt = (|| -> Result<()> {
            ensure!(!command.is_null(), "Missing check: {id}");
            check_source()?;
            let snapshot = inventory::scan(&dest);
            ensure!(
                snapshot["incomplete"] == false
                    && snapshot["filesVersion"] == source["filesVersion"]
                    && inventory::fingerprint(&dest, c)? == s(&r["fingerprint"]),
                "Verification copy differs from approved source."
            );
            let remaining =
                (n(&r["startedAt"]) + n(&r["limits"]["minutes"]) * 60000).saturating_sub(now());
            ensure!(remaining > 0, "Task time budget exhausted.");
            ensure!(!plan(core)?, "Plan mode prevents verification.");
            let outcome = execute(
                command,
                &dest.join(s(&c["cwd"])),
                &home,
                (n(&c["timeoutSeconds"]) * 1000).min(remaining),
                log,
                cancel,
                c["mode"] == "Autonomous",
            )?;
            result
                .as_object_mut()
                .unwrap()
                .extend(outcome.as_object().unwrap().clone());
            check_source()?;
            Ok(())
        })();
        if let Err(e) = attempt {
            result["status"] = json!(if stopped(cancel) {
                "aborted"
            } else {
                "environment"
            });
            result["summary"] = json!(e.to_string());
        }
        result["durationMs"] = json!(now().saturating_sub(start));
        let passed = result["status"] == "passed";
        results.push(result);
        if !passed {
            break;
        }
    }
    Ok(results)
}
