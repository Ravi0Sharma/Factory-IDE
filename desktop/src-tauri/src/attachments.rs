use anyhow::{Context, Result, bail, ensure};
use base64::{Engine, engine::general_purpose::STANDARD};
use serde_json::{Value, json};
use std::{fs, path::Path};

const MAX_BYTES: usize = 15 * 1024 * 1024;

fn kind(bytes: &[u8]) -> Option<&'static str> {
    if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        Some("png")
    } else if bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
        Some("jpg")
    } else if bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a") {
        Some("gif")
    } else if bytes.len() > 12 && &bytes[..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        Some("webp")
    } else {
        None
    }
}

fn stem(name: &str) -> String {
    let base = name.rsplit(['/', '\\']).next().unwrap_or_default();
    let base = base.rsplit_once('.').map_or(base, |(stem, _)| stem);
    let clean: String = base
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { '-' })
        .collect();
    let clean: Vec<_> = clean.split('-').filter(|s| !s.is_empty()).collect();
    let clean = clean.join("-").chars().take(40).collect::<String>();
    if clean.is_empty() {
        "image".into()
    } else {
        clean
    }
}

/// Stores a pasted or dropped image inside the project so every agent can
/// read it by path. The folder ignores itself so images never reach git.
pub fn save(project: &str, name: &str, data: &str) -> Result<Value> {
    let payload = data.split_once(";base64,").map_or(data, |(_, body)| body);
    let bytes = STANDARD
        .decode(payload.trim())
        .context("The image could not be read.")?;
    ensure!(!bytes.is_empty(), "The image is empty.");
    ensure!(bytes.len() <= MAX_BYTES, "Images must be under 15 MB.");
    let Some(ext) = kind(&bytes) else {
        bail!("Only PNG, JPEG, GIF and WebP images are supported.");
    };
    let root = Path::new(project).canonicalize()?;
    let dir = root.join(".agentide").join("attachments");
    fs::create_dir_all(&dir)?;
    ensure!(
        dir.canonicalize()? == dir,
        "The attachments folder must not be a link."
    );
    let ignore = dir.join(".gitignore");
    if !ignore.exists() {
        fs::write(&ignore, "*\n")?;
    }
    let id = uuid::Uuid::new_v4().simple().to_string();
    let file = format!(
        "{}-{}-{}.{ext}",
        chrono::Local::now().format("%Y%m%d-%H%M%S"),
        &id[..6],
        stem(name)
    );
    let path = dir.join(&file);
    fs::write(&path, &bytes)?;
    Ok(json!({"path": path, "name": file}))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn saves_images_inside_an_ignored_project_folder() {
        let dir = tempfile::tempdir().unwrap();
        let png = b"\x89PNG\r\n\x1a\nrest";
        let data = format!("data:image/png;base64,{}", STANDARD.encode(png));
        let saved = save(dir.path().to_str().unwrap(), "Screenshot 12.55.png", &data).unwrap();
        let path = Path::new(saved["path"].as_str().unwrap());
        assert_eq!(fs::read(path).unwrap(), png);
        assert!(
            saved["name"]
                .as_str()
                .unwrap()
                .ends_with("-Screenshot-12-55.png")
        );
        let ignore = path.parent().unwrap().join(".gitignore");
        assert_eq!(fs::read_to_string(ignore).unwrap(), "*\n");
        assert!(
            save(
                dir.path().to_str().unwrap(),
                "x.png",
                &STANDARD.encode(b"text")
            )
            .is_err()
        );
    }
}
