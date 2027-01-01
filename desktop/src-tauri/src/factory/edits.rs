use super::*;
use std::io::{Read, Write};
#[cfg(unix)]
use std::os::unix::fs::MetadataExt;

pub const INSTRUCTIONS: &str = concat!(
    "Work read-only. The app alone applies changes after checking your contract. Never write files, run tests or modify Beads.\n",
    "End with exactly one fenced JSON block containing {\"edits\":[{\"path\":\"relative/file\",\"before\":\"unique exact text\",\"after\":\"replacement text\"}]}.\n",
    "For a new file use an empty before. Return an empty edits array if already satisfied. Do not output an edits block if blocked."
);
#[cfg(unix)]
fn singly_linked(_: &fs::File, metadata: &fs::Metadata) -> bool {
    metadata.nlink() == 1
}

#[cfg(windows)]
fn singly_linked(file: &fs::File, _: &fs::Metadata) -> bool {
    use std::ffi::c_void;
    use std::os::windows::io::AsRawHandle;
    #[repr(C)]
    struct FileInformation {
        attributes: u32,
        timestamps: [u32; 6],
        volume: u32,
        file_size: [u32; 2],
        links: u32,
        file_index: [u32; 2],
    }
    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn GetFileInformationByHandle(
            handle: *mut c_void,
            information: *mut FileInformation,
        ) -> i32;
    }
    let mut information = std::mem::MaybeUninit::uninit();
    // The syscall initializes the documented structure on success.
    unsafe {
        GetFileInformationByHandle(file.as_raw_handle(), information.as_mut_ptr()) != 0
            && information.assume_init().links == 1
    }
}

#[cfg(not(any(unix, windows)))]
fn singly_linked(_: &fs::File, _: &fs::Metadata) -> bool {
    false
}

fn read_file(root: &Path, name: &str) -> Result<Option<String>> {
    ensure!(
        !name.contains(['\0', '\\', ':'])
            && name.split('/').all(|c| !matches!(
                c.to_ascii_lowercase().as_str(),
                "" | "." | ".." | ".git" | ".beads" | "node_modules" | crate::integrations::GRAPH
            )),
        "Invalid project path."
    );
    let mut parent = root.to_path_buf();
    for part in name.split('/').take(name.matches('/').count()) {
        parent.push(part);
        ensure!(
            optional(&parent)?.is_none_or(|m| m.is_dir()),
            "Unsafe parent directory: {name}"
        );
    }
    let path = root.join(name);
    let Some(stat) = optional(&path)? else {
        return Ok(None);
    };
    ensure!(
        stat.is_file() && stat.len() <= 1 << 20,
        "Expected a small local text file: {name}"
    );
    let file = read_nofollow(&path)?;
    let current = file.metadata()?;
    ensure!(
        same_file(&stat, &current) && singly_linked(&file, &current),
        "Expected a small local text file: {name}"
    );
    let mut text = String::new();
    file.take((1 << 20) + 1).read_to_string(&mut text)?;
    ensure!(
        text.len() <= 1 << 20,
        "Expected a small local text file: {name}"
    );
    Ok(Some(text))
}
pub fn apply(prj: &Path, contract: &Value, reply: &str) -> Result<Vec<Value>> {
    let proposal = regex(r"(?s)(?:^|\n)```json\s*\n(.*?)\n```\s*$")
        .captures(reply)
        .context("Build did not supply an edit proposal. Review its reply.")?;
    let input: Value = serde_json::from_str(&proposal[1])?;
    let edits = input["edits"]
        .as_array()
        .filter(|a| a.len() <= 100)
        .context("Invalid edit proposal.")?;
    let root = prj.canonicalize()?;
    let generated = inventory::generated_targets(&root);
    let mut staged: Vec<(&str, Option<String>, String)> = vec![];
    for edit in edits {
        let name = s(&edit["path"]);
        ensure!(
            policy::can_write(contract, name),
            "Contract denied edit: {}",
            edit["path"].as_str().unwrap_or("undefined")
        );
        ensure!(
            !generated.iter().any(|dir| root.join(name).starts_with(dir)),
            "Contract denied edit: {name}"
        );
        let before = edit["before"].as_str().context("Expected text edits.")?;
        let after = edit["after"].as_str().context("Expected text edits.")?;
        let (position, original) =
            if let Some(i) = staged.iter().position(|(key, _, _)| *key == name) {
                (Some(i), None)
            } else {
                (None, read_file(&root, name)?)
            };
        let source = position
            .map(|i| staged[i].2.as_str())
            .or(original.as_deref());
        let value = match source {
            None if before.is_empty() => after.to_owned(),
            Some(text)
                if !before.is_empty()
                    && text.find(before).is_some()
                    && text.find(before) == text.rfind(before) =>
            {
                text.replacen(before, after, 1)
            }
            _ => bail!("Expected a unique match in {name}"),
        };
        if let Some(i) = position {
            staged[i].2 = value;
        } else {
            staged.push((name, original, value));
        }
    }
    let mut output = vec![];
    for (name, original, value) in staged {
        ensure!(
            read_file(&root, name)? == original,
            "File changed during Build: {name}"
        );
        let path = root.join(name);
        let parent = path.parent().context("Missing edit parent")?;
        fs::create_dir_all(parent)?;
        ensure!(
            parent.canonicalize()? == parent,
            "Unsafe parent directory: {name}"
        );
        if original.is_none() {
            fs::OpenOptions::new()
                .write(true)
                .create_new(true)
                .open(&path)?
                .write_all(value.as_bytes())?;
        } else {
            let mut tmp = tempfile::NamedTempFile::new_in(parent)?;
            tmp.as_file()
                .set_permissions(fs::symlink_metadata(&path)?.permissions())?;
            tmp.write_all(value.as_bytes())?;
            tmp.persist(&path)?;
        }
        output.push(json!({"file":name,"original":original,"value":value}));
    }
    Ok(output)
}
