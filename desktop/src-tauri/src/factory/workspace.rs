use super::*;
use std::time::Duration;

// A run works in its own copy of the project, next to an untouched one. Nothing reaches the project before a person says yes.
/// Most runs at the same time in one project.
pub const LIMIT: usize = 3;
const TEXT: u64 = 1 << 20;

fn folder(core: &Core, project: &str, t: &Value) -> Result<PathBuf> {
    Ok(dir(core, project)?.join("runs").join(key(t)?))
}
fn path(t: &Value, name: &str) -> Option<PathBuf> {
    Some(Path::new(t["copy"].as_str()?).join(name)).filter(|p| p.is_dir())
}
/// Where the files of a run are. Runs from before copies existed changed the project itself.
pub fn root(t: &Value, project: &str) -> PathBuf {
    path(t, "work").unwrap_or_else(|| project.into())
}
pub fn exists(t: &Value) -> bool {
    path(t, "work").is_some() && path(t, "base").is_some()
}
pub fn create(core: &Core, project: &str, t: &mut Value, cancel: &Cancellation) -> Result<()> {
    if exists(t) {
        return Ok(());
    }
    let files = core.factory.files(project)?;
    let _files = files.lock();
    let folder = folder(core, project, t)?;
    remove(&folder)?;
    fs::create_dir_all(&folder)?;
    let folder = folder.canonicalize()?;
    let made = (|| {
        verify::clone(Path::new(project), &folder.join("work"), &[], cancel)?;
        verify::clone(
            &folder.join("work"),
            &folder.join("base"),
            &["node_modules"],
            cancel,
        )
    })();
    if let Err(e) = made {
        let _ = remove(&folder);
        return Err(e.context("Could not copy the project for this run."));
    }
    t["copy"] = json!(folder);
    t["baseline"] = inventory::scan(&folder.join("work"));
    t["run"]["copy"] = json!(true);
    t["run"]["landed"] = Value::Null;
    Ok(())
}
fn remove(folder: &Path) -> Result<()> {
    match fs::remove_dir_all(folder) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e.into()),
        _ => Ok(()),
    }
}
/// Removes the copy of a run whose chat is deleted. What it had not put in the project goes with it.
pub fn forget(core: &Core, project: &str, t: &Value) {
    if let Ok(folder) = folder(core, project, t) {
        let _ = remove(&folder);
    }
}

// The file itself, or nothing. Never follows a link out of the folder.
fn inside(root: &Path, name: &str) -> Result<PathBuf> {
    ensure!(
        policy::relative(name).as_deref() == Some(name),
        "Invalid project path: {name}"
    );
    let path = root.join(name);
    let mut parent = root.to_path_buf();
    for part in Path::new(name).parent().into_iter().flat_map(Path::iter) {
        parent.push(part);
        ensure!(
            optional(&parent)?.is_none_or(|m| m.is_dir()),
            "Unsafe parent directory: {name}"
        );
    }
    Ok(path)
}
fn bytes(root: &Path, name: &str) -> Result<Option<(Vec<u8>, fs::Permissions)>> {
    use std::io::Read;
    let path = inside(root, name)?;
    let Some(stat) = optional(&path)? else {
        return Ok(None);
    };
    ensure!(
        stat.is_file(),
        "Only ordinary files can be moved between a run and the project: {name}"
    );
    let mut data = vec![];
    read_nofollow(&path)?.read_to_end(&mut data)?;
    Ok(Some((data, stat.permissions())))
}
fn put(root: &Path, name: &str, file: Option<&(Vec<u8>, fs::Permissions)>) -> Result<()> {
    use std::io::Write;
    let path = inside(root, name)?;
    let Some((data, permissions)) = file else {
        if optional(&path)?.is_some() {
            fs::remove_file(&path)?;
        }
        return Ok(());
    };
    let parent = path.parent().context("Missing parent")?;
    fs::create_dir_all(parent)?;
    let mut tmp = tempfile::NamedTempFile::new_in(parent)?;
    tmp.write_all(data)?;
    tmp.as_file().set_permissions(permissions.clone())?;
    tmp.persist(&path)?;
    Ok(())
}
fn names(delta: &Value) -> Vec<String> {
    arr(&delta["changes"])
        .iter()
        .map(|name| s(name).to_owned())
        .collect()
}
/// Puts back what an agent left behind that is not part of the change: output Git ignores, and files the contract does not allow.
/// Returns the files that were outside the contract.
pub fn tidy(project: &str, t: &Value, contract: &Value) -> Result<Vec<String>> {
    let (Some(work), Some(base)) = (path(t, "work"), path(t, "base")) else {
        return Ok(vec![]);
    };
    let changed = names(&inventory::compare(&t["baseline"], &inventory::scan(&work)));
    let ignored = inventory::ignored(Path::new(project), &changed);
    let mut outside = vec![];
    for name in changed {
        let allowed = policy::can_write(contract, &name);
        if allowed && !ignored.contains(&name) {
            continue;
        }
        let target = inside(&work, &name)?;
        if optional(&target)?.is_some_and(|m| m.is_symlink()) {
            fs::remove_file(&target)?;
        }
        // A link in the project is put back as a link.
        match fs::read_link(base.join(&name)) {
            #[cfg(unix)]
            Ok(link) => {
                if optional(&target)?.is_some() {
                    fs::remove_file(&target)?;
                }
                std::os::unix::fs::symlink(link, &target)?;
            }
            _ => put(&work, &name, bytes(&base, &name)?.as_ref())?,
        }
        if !ignored.contains(&name) {
            outside.push(name);
        }
    }
    Ok(outside)
}
/// Every changed file before and after, for the run page.
pub fn edits(t: &Value, changes: &Value) -> Value {
    let (Some(work), Some(base)) = (path(t, "work"), path(t, "base")) else {
        return t["edits"].clone();
    };
    let text = |root: &Path, name: &str| match bytes(root, name) {
        Ok(None) => Value::Null,
        Ok(Some((data, _))) if data.len() as u64 <= TEXT => {
            String::from_utf8(data).map_or_else(|_| json!("(not text)"), |text| json!(text))
        }
        _ => json!("(not shown)"),
    };
    json!(
        arr(changes)
            .iter()
            .take(100)
            .map(|name| {
                let after = text(&work, s(name));
                json!({"file":name,"original":text(&base, s(name)),"value":if after.is_null() {json!("(deleted)")} else {after}})
            })
            .collect::<Vec<_>>()
    )
}

pub enum Landing {
    Done(Value),
    /// The project had moved on. The copy has the new files and must be verified again.
    Moved,
    /// The same lines changed in both places. The copy has markers where Build has to choose.
    Conflict(Vec<String>),
}
/// Puts a verified change in the project, and commits it when Git can take it without touching other work.
pub fn land(core: &Core, project: &str, t: &mut Value, c: &Value, title: &str) -> Result<Landing> {
    let files = core.factory.files(project)?;
    let _files = files.lock();
    let folder = folder(core, project, t)?;
    let (work, base) = path(t, "work")
        .zip(path(t, "base"))
        .context("The run's copy of the project is gone. Start the contract again.")?;
    let root = Path::new(project).canonicalize()?;
    let (here, there) = (inventory::scan(&root), inventory::scan(&work));
    ensure!(
        here["incomplete"] == false && there["version"] == t["run"]["version"],
        "Files changed while the run was waiting. Verify it again."
    );
    let changes = arr(&t["run"]["changes"])
        .iter()
        .map(|name| s(name).to_owned())
        .collect::<Vec<_>>();
    let old = &t["baseline"]["files"];
    let mut moved = old
        .as_object()
        .into_iter()
        .chain(here["files"].as_object())
        .flat_map(|files| files.keys())
        .filter(|name| old[*name] != here["files"][*name])
        // Already in place, from an attempt that was interrupted.
        .filter(|name| !changes.contains(name) || here["files"][*name] != there["files"][*name])
        .cloned()
        .collect::<std::collections::BTreeSet<_>>();
    let ignored = inventory::ignored(&root, &moved.iter().cloned().collect::<Vec<_>>());
    moved.retain(|name| !ignored.contains(name));
    if !moved.is_empty() {
        let mut conflicts = vec![];
        for name in &moved {
            let theirs = bytes(&root, name)?;
            if changes.contains(name) {
                if !merge(&root, &work, &base, name, theirs.as_ref())? {
                    conflicts.push(name.clone());
                }
            } else {
                put(&work, name, theirs.as_ref())?;
            }
            put(&base, name, theirs.as_ref())?;
            if here["files"][name].is_null() {
                if let Some(files) = t["baseline"]["files"].as_object_mut() {
                    files.shift_remove(name);
                }
            } else {
                t["baseline"]["files"][name] = here["files"][name].clone();
            }
        }
        return Ok(if conflicts.is_empty() {
            Landing::Moved
        } else {
            Landing::Conflict(conflicts)
        });
    }
    // Everything is read and checked before the first file is written.
    let staged = changes
        .iter()
        .map(|name| {
            inside(&root, name)?;
            Ok((name, bytes(&work, name)?))
        })
        .collect::<Result<Vec<_>>>()?;
    let before = tracked(&here, &root, &changes, c);
    for (name, file) in &staged {
        put(&root, name, file.as_ref())?;
    }
    let done = match before {
        Ok(()) => commit(&root, &changes, title),
        Err(note) => json!({"note":note}),
    };
    let _ = remove(&folder);
    Ok(Landing::Done(done))
}
// False when a person or Build has to choose.
fn merge(
    root: &Path,
    work: &Path,
    base: &Path,
    name: &str,
    theirs: Option<&(Vec<u8>, fs::Permissions)>,
) -> Result<bool> {
    let (ours, before) = (bytes(work, name)?, bytes(base, name)?);
    let (Some((_, permissions)), Some(_), Some(_)) = (&ours, &before, theirs) else {
        return Ok(false);
    };
    let paths = [work.join(name), base.join(name), root.join(name)];
    let mut args = vec![
        "merge-file",
        "-p",
        "-L",
        "this run",
        "-L",
        "before",
        "-L",
        "the project",
    ];
    args.extend(paths.iter().filter_map(|p| p.to_str()));
    let limit = 8 * TEXT as usize;
    let (clean, merged) = inventory::git(root, &args, Duration::from_secs(20), limit)?;
    // Binary files give an error and no text.
    if merged.is_empty() || merged.len() > limit {
        return Ok(false);
    }
    put(work, name, Some(&(merged, permissions.clone())))?;
    Ok(clean)
}

fn git(root: &Path, args: &[&str], paths: &[String]) -> Option<Vec<u8>> {
    let mut all = vec!["--literal-pathspecs"];
    all.extend(args);
    if !paths.is_empty() {
        all.push("--");
        all.extend(paths.iter().map(String::as_str));
    }
    // A commit can start the project's own hooks.
    inventory::git(root, &all, Duration::from_secs(300), 1 << 20)
        .ok()
        .filter(|(ok, _)| *ok)
        .map(|(_, out)| out)
}
// Why this change should be left uncommitted, looked at before the files are written.
fn tracked(here: &Value, root: &Path, changes: &[String], c: &Value) -> Result<(), String> {
    if c["commit"] == false {
        return Err("Commits are turned off in the rules.".into());
    }
    if here["git"] != true {
        return Err("The project does not use Git.".into());
    }
    if git(root, &["symbolic-ref", "-q", "HEAD"], &[]).is_none() {
        return Err("No branch is checked out, so nothing was committed.".into());
    }
    match git(root, &["status", "--porcelain", "-z"], changes) {
        Some(out) if out.is_empty() => Ok(()),
        Some(_) => {
            Err("The same files already had uncommitted changes, so nothing was committed.".into())
        }
        None => Err("Git could not read the project, so nothing was committed.".into()),
    }
}
fn commit(root: &Path, changes: &[String], title: &str) -> Value {
    let line = clean(title.lines().find(|l| !l.trim().is_empty()).unwrap_or(""));
    let title = crate::store::cut(line.trim(), 72);
    let title = if title.is_empty() {
        "Change from a run".into()
    } else {
        title
    };
    let text = |args: &[&str]| {
        git(root, args, &[])
            .map(|out| String::from_utf8_lossy(&out).trim().to_owned())
            .filter(|out| !out.is_empty())
    };
    let done = git(root, &["add", "-A"], changes).is_some()
        && git(root, &["commit", "-q", "--only", "-m", &title], changes).is_some();
    if !done {
        git(root, &["reset", "-q"], changes);
        return json!({"note":"Git did not accept the commit. The files are in the project, uncommitted."});
    }
    json!({"commit":text(&["rev-parse", "HEAD"]),"branch":text(&["symbolic-ref", "--short", "HEAD"])})
}
