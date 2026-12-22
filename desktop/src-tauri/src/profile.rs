//! Offline profile import. Only application data is copied, never browser
//! caches or the projects, vaults and CLI installations named by a profile.
use crate::{
    memory,
    store::{Store, digest, read_json},
};
use anyhow::{Context, Result, ensure};
use std::{fs, io::Write, path::Path};

const DATA: [&str; 7] = [
    "ide.json",
    "steps",
    "chats",
    "factory",
    "skills",
    "lake",
    "AgentIde Memory",
];

fn copy(source: &Path, out: &Path) -> Result<()> {
    let meta = source.symlink_metadata()?;
    ensure!(
        !meta.is_symlink(),
        "Linked profile entry: {}",
        source.display()
    );
    if meta.is_dir() {
        fs::create_dir(out)?;
        for entry in fs::read_dir(source)? {
            let entry = entry?;
            copy(&entry.path(), &out.join(entry.file_name()))?;
        }
    } else {
        ensure!(
            meta.is_file(),
            "Unexpected profile entry: {}",
            source.display()
        );
        let bytes = fs::read(source)?;
        if source.extension().is_some_and(|ext| ext == "json") {
            serde_json::from_slice::<serde_json::Value>(&bytes)
                .with_context(|| format!("Invalid JSON in {}", source.display()))?;
        }
        let mut options = fs::OpenOptions::new();
        options.create_new(true).write(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            options.mode(0o600);
        }
        let mut file = options.open(out)?;
        file.write_all(&bytes)?;
        file.sync_all()?;
        ensure!(
            fs::read(out)? == bytes && fs::read(source)? == bytes,
            "Profile changed during import."
        );
    }
    Ok(())
}

pub fn import(source: &Path, destination: &Path) -> Result<()> {
    ensure!(
        source.is_dir() && !source.is_symlink(),
        "Select an existing profile folder."
    );
    ensure!(
        !source.join("SingletonLock").is_symlink() && !source.join("SingletonLock").exists(),
        "Close Electron before import."
    );
    ensure!(
        !destination.try_exists()? && !destination.is_symlink(),
        "Import requires a new profile folder."
    );
    let parent = destination.parent().context("Missing profile parent.")?;
    fs::create_dir_all(parent)?;
    ensure!(
        !parent.canonicalize()?.starts_with(source.canonicalize()?),
        "Destination is inside the source profile."
    );
    let stage = tempfile::Builder::new()
        .prefix(".agentide-import-")
        .tempdir_in(parent)?;
    for key in DATA {
        let file = source.join(key);
        if file.try_exists()? || file.is_symlink() {
            copy(&file, &stage.path().join(key))?;
        }
    }
    let ide = read_json(&stage.path().join("ide.json"))?.context("Missing ide.json.")?;
    ensure!(ide["projects"].is_array(), "Invalid project list.");
    let old = Store::new(source.to_owned());
    let lake = stage.path().join("lake");
    for entry in old.list_projects()? {
        if entry["vault"].as_str().is_some_and(|s| !s.is_empty()) {
            continue;
        }
        let project = entry["path"].as_str().context("Invalid project path.")?;
        let folder = memory::location(&old, project, false)?.folder;
        let new_folder = destination.join(folder.strip_prefix(source)?);
        let registry = |path: &Path| lake.join(format!("{}.json", digest(&path.to_string_lossy())));
        let before = registry(&folder);
        let after = registry(&new_folder);
        if before.try_exists()? && before != after {
            ensure!(!after.try_exists()?, "Conflicting review registries.");
            fs::rename(before, after)?;
        }
    }
    ensure!(
        !destination.try_exists()? && !destination.is_symlink(),
        "Destination already exists."
    );
    fs::rename(stage.path(), destination)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::Core;
    use serde_json::json;
    #[test]
    fn import_is_copy_only_and_remaps_default_vault_approvals() -> Result<()> {
        let root = tempfile::tempdir()?;
        let from = root.path().join("profile");
        let to = root.path().join("copy");
        let p = root.path().to_str().unwrap();
        let core = Core::new(from.clone());
        core.store.add_project(p)?;
        let name = core.dispatch(
            "saveMemory",
            &[json!(p), json!("Decision"), json!("Green button")],
        )?;
        let data = core.dispatch("lake", &[json!(p)])?;
        core.dispatch("lake",&[json!(p),json!("review"),json!({"name":name,"version":data["items"][0]["version"],"owner":"Reviewer","status":"approved"})])?;
        let original = fs::read(from.join("ide.json"))?;
        import(&from, &to)?;
        assert!(import(&from, &to).is_err());
        let new = Core::new(to);
        assert!(new.recall(p, &json!({}), "button").contains("Green button"));
        new.store.remove_project(p)?;
        assert_eq!(fs::read(from.join("ide.json"))?, original);
        fs::write(from.join("ide.json"), "{")?;
        let bad = root.path().join("bad");
        assert!(import(&from, &bad).is_err());
        assert!(!bad.exists());
        Ok(())
    }
}
