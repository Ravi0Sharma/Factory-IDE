use super::*;
use std::io::{Read, Write};
use std::os::unix::fs::{MetadataExt, OpenOptionsExt, PermissionsExt};
use std::os::unix::process::CommandExt;
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};
pub fn adapter() -> bool {
    cfg!(target_os = "macos") && Path::new("/usr/bin/sandbox-exec").is_file()
}
/// Copies a project without its Git data, tasks and code graph. `without` names more folders to leave out.
pub fn clone(root: &Path, dest: &Path, without: &[&str], cancel: &Cancellation) -> Result<()> {
    let root = root.canonicalize()?;
    let mut links = vec![];
    let generated = inventory::generated_targets(&root);
    copy(&root, &root, dest, &mut links, &generated, without, cancel)?;
    let inside = dest.canonicalize()?;
    for link in &links {
        ensure!(
            // What a link points at may be one of the folders left out.
            !without.is_empty()
                || link
                    .canonicalize()
                    .is_ok_and(|target| target.starts_with(&inside) && target != inside),
            "Unsafe verification link: {}",
            link.strip_prefix(dest)?.display()
        );
    }
    Ok(())
}
// Shares the blocks on disk where the file system can, so a copy of a large project is quick and takes no room.
#[cfg(target_os = "macos")]
fn share(input: &fs::File, dest: &Path) -> bool {
    use std::os::{fd::AsRawFd, unix::ffi::OsStrExt};
    std::ffi::CString::new(dest.as_os_str().as_bytes()).is_ok_and(|dest| unsafe {
        libc::fclonefileat(input.as_raw_fd(), libc::AT_FDCWD, dest.as_ptr(), 0) == 0
    })
}
#[cfg(not(target_os = "macos"))]
fn share(_: &fs::File, _: &Path) -> bool {
    false
}
fn copy(
    root: &Path,
    source: &Path,
    dest: &Path,
    links: &mut Vec<PathBuf>,
    generated: &[PathBuf],
    without: &[&str],
    cancel: &Cancellation,
) -> Result<()> {
    ensure!(!stopped(cancel), "Verification cancelled.");
    if source != root
        && source.file_name().is_some_and(|p| {
            p == ".git"
                || p == ".beads"
                || p == crate::integrations::GRAPH
                || without.iter().any(|name| p == *name)
        })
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
                without,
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
        if !share(&input, dest) {
            let mut output = fs::OpenOptions::new()
                .create_new(true)
                .write(true)
                .open(dest)?;
            std::io::copy(&mut input, &mut output)?;
        }
        fs::set_permissions(dest, fs::Permissions::from_mode(stat.mode()))?;
    } else {
        bail!(
            "Unsupported verification file: {}",
            source.strip_prefix(root)?.display()
        );
    }
    Ok(())
}
// AgentIde can check itself. macOS does not allow a sandbox inside another one, but what starts in there is already held by the outer one.
#[cfg(target_os = "macos")]
pub fn nested() -> bool {
    unsafe extern "C" {
        fn sandbox_check(
            pid: libc::pid_t,
            operation: *const libc::c_char,
            kind: libc::c_int,
            ...
        ) -> libc::c_int;
    }
    std::env::var_os(INSIDE).is_some()
        && unsafe { sandbox_check(libc::getpid(), std::ptr::null(), 0) } == 1
}
#[cfg(not(target_os = "macos"))]
pub fn nested() -> bool {
    false
}
const INSIDE: &str = "AGENTIDE_SANDBOX";
/// Runs a program so that it can only write to these folders, and not read the keys a person keeps at home.
/// `extra` is for what one program needs on top, as more sandbox rules.
pub fn sandbox(
    program: &std::ffi::OsStr,
    writable: &[PathBuf],
    network: bool,
    extra: &str,
) -> Result<Command> {
    ensure!(
        adapter(),
        "Unattended checks require the macOS sandbox adapter."
    );
    if nested() {
        let mut cmd = Command::new(program);
        cmd.env(INSIDE, "1");
        return Ok(cmd);
    }
    let home = std::env::var_os("HOME").map(PathBuf::from);
    let mut cmd = Command::new("/usr/bin/sandbox-exec");
    cmd.env(INSIDE, "1");
    let mut rules = String::from(
        r#"(version 1) (allow default) (deny file-write*) (allow file-write* (literal "/dev/null") (literal "/dev/tty"))"#,
    );
    if !network {
        rules += " (deny network*)";
    }
    for (i, folder) in writable.iter().enumerate() {
        let mut value = std::ffi::OsString::from(format!("W{i}="));
        value.push(folder.canonicalize()?);
        cmd.arg("-D").arg(value);
        rules += &format!(r#" (allow file-write* (subpath (param "W{i}")))"#);
    }
    if let Some(home) = home.and_then(|home| home.canonicalize().ok()) {
        let mut value = std::ffi::OsString::from("HOME=");
        value.push(home);
        cmd.arg("-D").arg(value);
        for secret in [
            ".ssh",
            ".aws",
            ".gnupg",
            ".netrc",
            ".config/gh",
            ".git-credentials",
        ] {
            rules += &format!(
                r#" (deny file-read* (subpath (string-append (param "HOME") "/{secret}")))"#
            );
        }
        rules += extra;
    }
    cmd.arg("-p").arg(rules).arg(program);
    Ok(cmd)
}
/// Rust's tools look for downloaded packages and toolchains at home, which a check does not have.
/// It gets its own copy of the packages, so nothing it does there reaches later builds. Sign-in details stay out.
pub fn rust(project: &Path, home: &Path) -> Vec<(&'static str, PathBuf)> {
    if !has_crate(project, 3) {
        return vec![];
    }
    let Some(own) = std::env::var_os("HOME").map(PathBuf::from) else {
        return vec![];
    };
    let mut env = vec![];
    let cargo = std::env::var_os("CARGO_HOME").map_or_else(|| own.join(".cargo"), PathBuf::from);
    let dest = home.join("cargo");
    if cargo.join("registry").is_dir() && fs::create_dir_all(&dest).is_ok() {
        for name in ["registry", "git"] {
            if cargo.join(name).is_dir() && !dest.join(name).exists() {
                clone_folder(&cargo.join(name), &dest.join(name));
            }
        }
        env.push(("CARGO_HOME", dest));
    }
    let rustup = std::env::var_os("RUSTUP_HOME").map_or_else(|| own.join(".rustup"), PathBuf::from);
    if rustup.is_dir() {
        env.push(("RUSTUP_HOME", rustup));
    }
    env
}
// Copying the packages takes seconds, so only projects that build Rust get them.
fn has_crate(dir: &Path, depth: usize) -> bool {
    dir.join("Cargo.toml").is_file()
        || depth > 0
            && fs::read_dir(dir)
                .into_iter()
                .flatten()
                .flatten()
                .any(|entry| {
                    let name = entry.file_name();
                    let name = name.to_string_lossy();
                    !name.starts_with('.')
                        && !["node_modules", "target"].contains(&name.as_ref())
                        && entry.file_type().is_ok_and(|kind| kind.is_dir())
                        && has_crate(&entry.path(), depth - 1)
                })
}
// A whole folder at once, which takes no room and almost no time on APFS. Elsewhere a link, which the sandbox keeps read-only.
fn clone_folder(from: &Path, to: &Path) {
    #[cfg(target_os = "macos")]
    {
        use std::os::unix::ffi::OsStrExt;
        let text = |p: &Path| std::ffi::CString::new(p.as_os_str().as_bytes());
        if let (Ok(from), Ok(to)) = (text(from), text(to))
            && unsafe { libc::clonefile(from.as_ptr(), to.as_ptr(), 0) } == 0
        {
            return;
        }
    }
    let _ = std::os::unix::fs::symlink(from, to);
}
// A check can measure something by printing a line such as `agentide-measure 0.8`. The last one counts.
pub fn measured(text: &str) -> Option<f64> {
    regex(r"(?m)^\s*agentide-measure[:\s]+(-?\d+(?:\.\d+)?)\s*$")
        .captures_iter(text)
        .last()
        .and_then(|c| c[1].parse().ok())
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
    let scratch = home
        .parent()
        .context("Missing scratch directory")?
        .canonicalize()?;
    // A change can edit the tests and scripts that run here, so they get the same limits as the agent that wrote it.
    let mut cmd = if unattended || adapter() {
        let mut cmd = sandbox(
            "/usr/bin/env".as_ref(),
            std::slice::from_ref(&scratch),
            !unattended,
            "",
        )?;
        cmd.arg("npm");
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
    let sandboxed = unattended || adapter();
    cmd.env_clear()
        .envs(sandboxed.then_some((INSIDE, "1")))
        .env("PATH", path)
        .env("CI", "true")
        .env("npm_config_offline", "true")
        .env("npm_config_update_notifier", "false")
        .env("npm_config_userconfig", home.join(".npmrc"))
        .env("AGENTIDE_PROOF", scratch.join("proof"))
        .envs(rust(&scratch.join("project"), home));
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
    if let Some(value) = measured(out) {
        result["measure"] = json!(value);
    }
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
    keep: &mut dyn FnMut(&str, &Path) -> Vec<Value>,
) -> Result<Vec<Value>> {
    config::validate(c)?;
    // A run that works in its own copy may change scripts there. Its version covers them, and they count as high risk.
    let rules = |root: &Path| -> Result<bool> {
        Ok(r["copy"] == true || inventory::fingerprint(root, c)? == s(&r["fingerprint"]))
    };
    let tmp = tempfile::Builder::new()
        .prefix("agentide-check-")
        .tempdir()?;
    let dest = tmp.path().join("project");
    let home = tmp.path().join("home");
    fs::create_dir(&home)?;
    let check_source = || -> Result<Value> {
        let source = inventory::scan(project);
        ensure!(
            source["incomplete"] == false && source["version"] == r["version"] && rules(project)?,
            "Files or rules changed. Reassess and verify again."
        );
        Ok(source)
    };
    let source = check_source()?;
    clone(project, &dest, &[], cancel)?;
    let proof = tmp.path().join("proof");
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
                    && rules(&dest)?,
                "Verification copy differs from approved source."
            );
            let remaining = run::remaining(r);
            ensure!(remaining > 0, "Task time budget exhausted.");
            ensure!(!plan(core)?, "Plan mode prevents verification.");
            fs::create_dir(&proof)?;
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
        if proof.is_dir() {
            let kept = keep(id, &proof);
            if !kept.is_empty() {
                result["proof"] = json!(kept);
            }
            let _ = fs::remove_dir_all(&proof);
        }
        let passed = result["status"] == "passed";
        results.push(result);
        if !passed {
            break;
        }
    }
    Ok(results)
}
