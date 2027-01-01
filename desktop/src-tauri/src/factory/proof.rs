use super::*;

// Pictures and text an agent or a check leaves in $AGENTIDE_PROOF, kept so that a person can open them before deciding.
const FILES: usize = 12;
const BYTES: u64 = 5 * 1024 * 1024;

fn kind(name: &str) -> Option<&'static str> {
    Some(
        match name.rsplit_once('.')?.1.to_ascii_lowercase().as_str() {
            "png" => "image/png",
            "jpg" | "jpeg" => "image/jpeg",
            "gif" => "image/gif",
            "webp" => "image/webp",
            "txt" | "log" | "md" | "json" | "csv" => "text/plain",
            _ => return None,
        },
    )
}
fn folder(core: &Core, project: &str, id: &str) -> Result<PathBuf> {
    Ok(dir(core, project)?.join("proof").join(id))
}
fn bytes(path: &Path) -> Result<Vec<u8>> {
    use std::io::Read;
    let stat = fs::symlink_metadata(path)?;
    ensure!(stat.is_file() && stat.len() <= BYTES, "Unsupported proof.");
    let mut data = vec![];
    read_nofollow(path)?
        .take(BYTES + 1)
        .read_to_end(&mut data)?;
    ensure!(data.len() as u64 <= BYTES, "Unsupported proof.");
    Ok(data)
}
/// Saves what was left in a folder. `from` says who made it: build, a review role or a check.
pub fn keep(core: &Core, project: &str, id: &str, from: &str, source: &Path) -> Vec<Value> {
    let mut names = fs::read_dir(source)
        .into_iter()
        .flatten()
        .filter_map(|entry| entry.ok()?.file_name().into_string().ok())
        .filter(|name| !name.starts_with('.') && kind(name).is_some())
        .collect::<Vec<_>>();
    names.sort();
    names
        .into_iter()
        .take(FILES)
        .filter_map(|name| {
            let data = bytes(&source.join(&name)).ok()?;
            let data = if kind(&name) == Some("text/plain") {
                clean(&String::from_utf8_lossy(&data)).into_bytes()
            } else {
                data
            };
            let (_, end) = name.rsplit_once('.')?;
            let file = format!("{}.{}", uuid::Uuid::new_v4(), end.to_ascii_lowercase());
            let folder = folder(core, project, id).ok()?;
            fs::create_dir_all(&folder).ok()?;
            fs::write(folder.join(&file), data).ok()?;
            let title = crate::store::cut(&name, 80);
            Some(json!({"file":file,"name":title,"from":from,"image":kind(&name) != Some("text/plain")}))
        })
        .collect()
}
/// Everything saved for the change as it is now.
pub fn list(r: &Value) -> Vec<Value> {
    arr(&r["proof"])
        .iter()
        .chain(arr(&r["results"]).iter().flat_map(|res| arr(&res["proof"])))
        .cloned()
        .collect()
}
pub fn open(core: &Core, project: &str, t: &Value, file: &str) -> Result<Value> {
    use base64::{Engine, engine::general_purpose::STANDARD};
    let item = list(&t["run"])
        .into_iter()
        .find(|item| item["file"] == file)
        .context("This proof is no longer there.")?;
    let data = bytes(&folder(core, project, &key(t)?)?.join(s(&item["file"])))?;
    Ok(if item["image"] == true {
        json!({"image":format!("data:{};base64,{}", kind(file).unwrap_or_default(), STANDARD.encode(data))})
    } else {
        json!({"text":String::from_utf8_lossy(&data)})
    })
}
