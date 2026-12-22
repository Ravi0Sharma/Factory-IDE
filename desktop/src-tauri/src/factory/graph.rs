use super::*;
fn normalize(path: &str) -> String {
    let mut parts = vec![];
    for p in path.split('/') {
        match p {
            "" | "." => {}
            ".." if parts.last().is_some_and(|p| *p != "..") => {
                parts.pop();
            }
            _ => parts.push(p),
        }
    }
    parts.join("/")
}
pub fn neighbors(project: &Path, snapshot: &Value, changes: &Value) -> Value {
    let ext = [".js", ".cjs", ".mjs", ".ts", ".jsx", ".tsx"];
    let changed = arr(changes)
        .iter()
        .filter_map(Value::as_str)
        .collect::<HashSet<_>>();
    let mut edges = vec![];
    let mut tests = vec![];
    let mut scanned = 0;
    let mut partial = false;
    if let (Ok(root), Some(files)) = (project.canonicalize(), snapshot["files"].as_object()) {
        for (file, hash) in files {
            if !ext.iter().any(|x| file.ends_with(x))
                || s(hash).starts_with("link:")
                || re(r"(^|/)(dist|build|coverage)/", file)
            {
                continue;
            }
            if scanned >= 500 || edges.len() >= 50 {
                partial = true;
                break;
            }
            let source = root.join(file);
            if source.canonicalize().ok().as_ref() != Some(&source)
                || !source.metadata().is_ok_and(|m| m.len() <= 512 * 1024)
            {
                partial = true;
                continue;
            }
            let Ok(text) = fs::read(&source) else {
                partial = true;
                continue;
            };
            scanned += 1;
            for m in regex(r#"\b(?:require\s*\(|import\s*\(?|from)\s*['"](\.{1,2}/[^'"\n]+)['"]"#)
                .captures_iter(&String::from_utf8_lossy(&text))
            {
                let base = normalize(&format!(
                    "{}/{}",
                    file.rsplit_once('/').map_or("", |(dir, _)| dir),
                    &m[1]
                ));
                let keys = std::iter::once(base.clone()).chain(
                    ext.iter()
                        .flat_map(|x| [format!("{base}{x}"), format!("{base}/index{x}")]),
                );
                let Some(target) = keys
                    .into_iter()
                    .find(|k| files.contains_key(k) || changed.contains(k.as_str()))
                else {
                    continue;
                };
                if !changed.contains(file.as_str()) && !changed.contains(target.as_str()) {
                    continue;
                }
                edges.push(json!({"from":file,"to":target}));
                if re(r"(^|/)(__tests__|tests?)/|\.(test|spec)\.", file) && !tests.contains(&file) {
                    tests.push(file);
                }
                if edges.len() >= 50 {
                    partial = true;
                    break;
                }
            }
        }
    } else {
        partial = true;
    }
    json!({"version":snapshot["version"],"scanned":scanned,"partial":partial,"edges":edges,"tests":tests})
}
