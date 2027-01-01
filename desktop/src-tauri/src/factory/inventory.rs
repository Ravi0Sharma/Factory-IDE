use super::*;
use std::io::Read;
#[cfg(unix)]
use std::os::unix::fs::MetadataExt;
pub fn digest(bytes: impl AsRef<[u8]>) -> String {
    use sha2::{Digest, Sha256};
    format!("{:x}", Sha256::digest(bytes))
}
fn json_digest(v: &Value) -> String {
    digest(v.to_string())
}
fn sorted(v: &Value) -> Value {
    match v {
        Value::Array(a) => Value::Array(a.iter().map(sorted).collect()),
        Value::Object(o) => Value::Object(
            o.iter()
                .collect::<BTreeMap<_, _>>()
                .into_iter()
                .map(|(k, v)| (k.clone(), sorted(v)))
                .collect(),
        ),
        _ => v.clone(),
    }
}
fn hash(path: &Path, reference: &fs::Metadata) -> Result<String> {
    use sha2::{Digest, Sha256};
    let mut file = read_nofollow(path)?;
    let before = file.metadata()?;
    ensure!(same_file(reference, &before), "File replaced");
    let mut hash = Sha256::new();
    std::io::copy(&mut file, &mut hash)?;
    let after = file.metadata()?;
    ensure!(same_file(reference, &after), "File changed during scan");
    #[cfg(unix)]
    ensure!(
        after.ctime() == reference.ctime() && after.ctime_nsec() == reference.ctime_nsec(),
        "File changed during scan"
    );
    Ok(format!("{:x}", hash.finalize()))
}
pub fn fingerprint(project: &Path, c: &Value) -> Result<String> {
    let root = project.canonicalize()?;
    let cwd = c["cwd"].as_str().unwrap_or(".");
    ensure!(
        [".", "desktop"].contains(&cwd),
        "Invalid Factory working directory."
    );
    let mut inputs = vec![];
    for dir in [Some("."), (cwd != ".").then_some(cwd), Some(".agentide")]
        .into_iter()
        .flatten()
    {
        let path = if dir == "." {
            root.clone()
        } else {
            root.join(dir)
        };
        let stat = optional(&path)?;
        if stat.is_none() && dir == ".agentide" {
            continue;
        }
        ensure!(
            stat.is_some_and(|m| m.is_dir()) && path.canonicalize()? == path,
            "Unsafe or missing directory: {dir}"
        );
        let names = if dir == ".agentide" {
            &["factory.json"][..]
        } else {
            &[
                "package.json",
                "package-lock.json",
                "npm-shrinkwrap.json",
                ".npmrc",
            ]
        };
        for name in names {
            let file = path.join(name);
            if let Some(stat) = optional(&file)? {
                ensure!(stat.is_file(), "Expected regular file: {name}");
                inputs.push(json!([dir, name, hash(&file, &stat)?]));
            }
        }
    }
    Ok(json_digest(&json!([sorted(c), inputs])))
}
fn file_mode(stat: &fs::Metadata) -> u32 {
    #[cfg(unix)]
    {
        stat.mode() & 0o7777
    }
    #[cfg(not(unix))]
    {
        if stat.permissions().readonly() {
            0o444
        } else {
            0o666
        }
    }
}
// Bounded in time and size. More than the limit means that there was more to read.
pub fn git(
    root: &Path,
    args: &[&str],
    timeout: std::time::Duration,
    limit: usize,
) -> Result<(bool, Vec<u8>)> {
    git_with(root, args, vec![], timeout, limit)
}
pub fn git_with(
    root: &Path,
    args: &[&str],
    input: Vec<u8>,
    timeout: std::time::Duration,
    limit: usize,
) -> Result<(bool, Vec<u8>)> {
    use std::io::Write;
    use std::process::Stdio;
    let mut command = crate::chat::command("git");
    for (name, _) in std::env::vars_os() {
        if name.to_string_lossy().starts_with("GIT_") {
            command.env_remove(name);
        }
    }
    let mut child = command
        .args([
            "--no-optional-locks",
            "--no-pager",
            "-c",
            "core.fsmonitor=false",
        ])
        .args(args)
        .env("GIT_TERMINAL_PROMPT", "0")
        .env("GIT_NO_LAZY_FETCH", "1")
        .current_dir(root)
        .stdin(if input.is_empty() {
            Stdio::null()
        } else {
            Stdio::piped()
        })
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()?;
    if let Some(mut stdin) = child.stdin.take() {
        std::thread::spawn(move || {
            let _ = stdin.write_all(&input);
        });
    }
    let stdout = child.stdout.take().context("Missing Git output")?;
    let reader = std::thread::spawn(move || {
        let mut bytes = Vec::new();
        stdout
            .take(limit as u64 + 1)
            .read_to_end(&mut bytes)
            .map(|_| bytes)
    });
    let start = std::time::Instant::now();
    let status = loop {
        if let Some(status) = child.try_wait()? {
            break status;
        }
        if start.elapsed() >= timeout {
            let _ = child.kill();
            let _ = child.wait();
            bail!("Git timed out");
        }
        std::thread::sleep(std::time::Duration::from_millis(5));
    };
    let bytes = reader
        .join()
        .map_err(|_| anyhow::anyhow!("Git output reader failed"))??;
    Ok((status.success(), bytes))
}
/// Which of these Git is told to ignore, such as build output. Tracked files never are. Without Git, none.
pub fn ignored(root: &Path, names: &[String]) -> HashSet<String> {
    const LIMIT: usize = 64 * 1024 * 1024;
    if names.is_empty() {
        return HashSet::new();
    }
    git_with(
        root,
        &["check-ignore", "-z", "--stdin"],
        names.join("\0").into_bytes(),
        std::time::Duration::from_secs(20),
        LIMIT,
    )
    .map(|(_, bytes)| {
        String::from_utf8_lossy(&bytes)
            .split('\0')
            .filter(|name| !name.is_empty())
            .map(String::from)
            .collect()
    })
    .unwrap_or_default()
}
fn index(root: &Path) -> Result<BTreeMap<String, String>> {
    const LIMIT: usize = 32 * 1024 * 1024;
    let (ok, bytes) = git(
        root,
        &["ls-files", "--stage", "-z", "--", "."],
        std::time::Duration::from_secs(15),
        LIMIT,
    )?;
    ensure!(ok && bytes.len() <= LIMIT, "Unable to read Git index");
    let mut index = BTreeMap::new();
    for line in std::str::from_utf8(&bytes)?
        .split('\0')
        .filter(|l| !l.is_empty())
    {
        let (value, path) = line
            .split_once('\t')
            .context("Unreadable or unmerged Git index")?;
        ensure!(
            value.ends_with(" 0") && !path.contains('\u{fffd}'),
            "Unreadable or unmerged Git index"
        );
        index.insert(path.into(), value.into());
    }
    Ok(index)
}
pub(super) fn generated_targets(root: &Path) -> Vec<PathBuf> {
    ["desktop/src-tauri", "src-tauri"]
        .into_iter()
        .filter_map(|directory| {
            let path = root.join(directory);
            let config = path.join("tauri.conf.json");
            if path.canonicalize().ok().as_ref() != Some(&path) {
                return None;
            }
            let metadata = fs::symlink_metadata(&config).ok()?;
            if !metadata.is_file() || metadata.len() > 256 * 1024 {
                return None;
            }
            let data = read(&config).ok()?;
            (data["identifier"] == "dev.agentide.desktop").then(|| path.join("target"))
        })
        .collect()
}

struct Scan {
    files: BTreeMap<String, String>,
    reasons: Vec<String>,
    generated: Vec<PathBuf>,
}
impl Scan {
    fn fail(&mut self, path: &str, error: impl std::fmt::Display) {
        if self.reasons.len() < 12 {
            self.reasons.push(format!("{path}: {error}"));
        }
    }
    fn walk(&mut self, dir: &Path, prefix: &str) -> Result<()> {
        ensure!(
            dir.canonicalize()? == dir,
            "Directory changed during inventory"
        );
        let mut entries = fs::read_dir(dir)?.collect::<std::io::Result<Vec<_>>>()?;
        entries.sort_by_key(fs::DirEntry::file_name);
        for entry in entries {
            let name = entry.file_name();
            let name = name.to_string_lossy();
            let file = format!("{prefix}{name}");
            if name.eq_ignore_ascii_case(".git") {
                if !prefix.is_empty() {
                    self.fail(&file, "Nested Git repository");
                }
                continue;
            }
            let result = (|| -> Result<()> {
                ensure!(
                    !name.contains('\\') && !name.chars().any(|c| c < ' ' || c == '\u{fffd}'),
                    "Ambiguous filename"
                );
                let path = entry.path();
                let stat = fs::symlink_metadata(&path)?;
                if stat.is_dir() {
                    if name != "node_modules"
                        && name != ".beads"
                        && name != crate::integrations::GRAPH
                        && !self.generated.contains(&path)
                    {
                        self.walk(&path, &format!("{file}/"))?;
                    }
                } else if stat.is_symlink() {
                    self.files.insert(
                        file.clone(),
                        format!(
                            "link:{}",
                            json_digest(&json!(fs::read_link(path)?.to_string_lossy()))
                        ),
                    );
                } else if stat.is_file() {
                    self.files.insert(
                        file.clone(),
                        format!("{}:{}", file_mode(&stat), hash(&path, &stat)?),
                    );
                } else {
                    bail!("Unsupported file type");
                }
                Ok(())
            })();
            if let Err(e) = result {
                self.fail(&file, e);
            }
        }
        Ok(())
    }
}
pub fn scan(project: &Path) -> Value {
    let mut state = Scan {
        files: BTreeMap::new(),
        reasons: vec![],
        generated: vec![],
    };
    let mut git = false;
    let mut indexed = BTreeMap::new();
    let result = (|| -> Result<()> {
        let root = project.canonicalize()?;
        state.generated = generated_targets(&root);
        for dir in root.ancestors() {
            if optional(&dir.join(".git"))?.is_some() {
                git = true;
                break;
            }
        }
        if git {
            match index(&root) {
                Ok(i) => indexed = i,
                Err(e) => state.fail("Git index", e),
            }
        }
        state.walk(&root, "")?;
        Ok(())
    })();
    if let Err(e) = result {
        state.fail("Project", e);
    }
    let files = json!(state.files);
    let files_version = json_digest(&files);
    let index = json!(indexed);
    let version = json_digest(&json!([git, index, files_version]));
    json!({"files":files,"filesVersion":files_version,"git":git,"index":index,"reasons":state.reasons,"incomplete":!state.reasons.is_empty(),"version":version})
}
pub fn compare(before: &Value, after: &Value) -> Value {
    let mut reasons = arr(&before["reasons"]).to_vec();
    reasons.extend(arr(&after["reasons"]).iter().cloned());
    if !before["files"].is_object() || !after["files"].is_object() {
        reasons.push(json!("Missing inventory."));
    }
    if before["git"] != after["git"] {
        reasons.push(json!("Repository state changed."));
    }
    let mut changes = std::collections::BTreeSet::new();
    let mut permissions = vec![];
    let mut links = vec![];
    for (key, separator) in [("files", ':'), ("index", ' ')] {
        let mut seen = HashSet::new();
        for path in [&before[key], &after[key]]
            .into_iter()
            .flat_map(|v| v.as_object().into_iter().flat_map(|v| v.keys()))
        {
            if !seen.insert(path) {
                continue;
            }
            let (old, new) = (s(&before[key][path]), s(&after[key][path]));
            if old == new {
                continue;
            }
            changes.insert(path);
            let (previous, mode) = (
                old.split(separator).next().unwrap_or(""),
                new.split(separator).next().unwrap_or(""),
            );
            if ["link", "120000"]
                .iter()
                .any(|t| *t == mode || *t == previous)
                && !links.contains(&path)
            {
                links.push(path);
            }
            if !old.is_empty()
                && !new.is_empty()
                && mode != previous
                && !permissions.contains(&path)
            {
                permissions.push(path);
            }
        }
    }
    json!({"changes":changes,"incomplete":before["incomplete"]==true||after["incomplete"]==true||!reasons.is_empty(),"reasons":reasons,"version":after["version"],"permissionChanges":permissions,"linkChanges":links})
}
