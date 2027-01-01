use super::*;
const JS: [&str; 6] = [".js", ".cjs", ".mjs", ".ts", ".jsx", ".tsx"];
const FILES: usize = 2000;
const EDGES: usize = 50;
pub fn is_source(path: &str) -> bool {
    JS.iter().any(|x| path.ends_with(x)) || path.ends_with(".rs") || path.ends_with(".py")
}
pub fn is_test(path: &str) -> bool {
    re(
        r"(^|/)(__tests__|tests?)(/|\.rs$)|\.(test|spec)\.|(^|/)test_[^/]*\.py$|_test\.py$",
        path,
    )
}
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
fn parent(path: &str) -> &str {
    path.rsplit_once('/').map_or("", |(dir, _)| dir)
}
fn join_path(dir: &str, rest: &str) -> String {
    normalize(&format!("{dir}/{rest}"))
}
/// Every import is a list of paths to try, best match first.
type Import = Vec<String>;
/// `@/x` and `~/x` conventionally mean the nearest src folder.
fn alias(file: &str) -> &str {
    let mut dir = parent(file);
    while !dir.is_empty() && dir != "src" && !dir.ends_with("/src") {
        dir = parent(dir);
    }
    dir
}
fn javascript(file: &str, text: &str) -> Vec<Import> {
    regex(r#"\b(?:require\s*\(|import\s*\(?|from)\s*['"]((?:\.{1,2}|@|~)/[^'"\n]+)['"]"#)
        .captures_iter(text)
        .map(|m| {
            let base = match m[1].strip_prefix(['@', '~']) {
                Some(rest) => join_path(alias(file), rest),
                None => join_path(parent(file), &m[1]),
            };
            std::iter::once(base.clone())
                .chain(
                    JS.iter()
                        .flat_map(|x| [format!("{base}{x}"), format!("{base}/index{x}")]),
                )
                .collect()
        })
        .collect()
}
fn python(file: &str, text: &str) -> Vec<Import> {
    let mut imports = vec![];
    let mut add = |module: &str, name: &str| {
        let dots = module.chars().take_while(|c| *c == '.').count();
        let path = module[dots..].replace('.', "/");
        let bases = if dots > 0 {
            vec![join_path(parent(file), &"../".repeat(dots - 1))]
        } else {
            vec![String::new(), "src".into(), parent(file).into()]
        };
        let mut tries = vec![];
        for tail in [format!("{path}/{name}"), path] {
            for base in &bases {
                let base = join_path(base, &tail);
                tries.extend([format!("{base}.py"), join_path(&base, "__init__.py")]);
            }
        }
        imports.push(tries);
    };
    for m in regex(r"(?m)^[ \t]*from[ \t]+(\.*[\w.]*)[ \t]+import[ \t]+(\([^)]*\)|[^\n#]+)")
        .captures_iter(text)
    {
        for name in m[2].trim_matches(['(', ')']).split(',') {
            add(&m[1], name.split_whitespace().next().unwrap_or(""));
        }
    }
    for m in regex(r"(?m)^[ \t]*import[ \t]+([^\n#]+)").captures_iter(text) {
        for name in m[1].split(',') {
            add(name.split_whitespace().next().unwrap_or(""), "");
        }
    }
    imports
}
/// The crate a file belongs to: its folder and the name other crates use for it.
fn package(root: &Path, file: &str) -> Option<(String, String)> {
    let mut dir = parent(file);
    loop {
        let manifest = root.join(dir).join("Cargo.toml");
        if manifest.metadata().is_ok_and(|m| m.len() <= 256 * 1024)
            && let Ok(text) = fs::read_to_string(manifest)
            && let Some(name) = regex(r#"(?m)^name\s*=\s*"([\w-]+)""#).captures(&text)
        {
            return Some((dir.into(), name[1].replace('-', "_")));
        }
        if dir.is_empty() {
            return None;
        }
        dir = parent(dir);
    }
}
fn rust(file: &str, text: &str, krate: Option<&(String, String)>) -> Vec<Import> {
    let name = file.rsplit('/').next().unwrap_or(file);
    // Children of a/b.rs live in a/b, children of a/mod.rs in a.
    let module = if ["mod.rs", "lib.rs", "main.rs"].contains(&name) {
        parent(file).to_owned()
    } else {
        file.trim_end_matches(".rs").to_owned()
    };
    let mut imports: Vec<Import> =
        regex(r"(?m)^[ \t]*(?:pub(?:\([^)]*\))?[ \t]+)?mod[ \t]+(\w+)[ \t]*;")
            .captures_iter(text)
            .map(|m| {
                let base = join_path(&module, &m[1]);
                vec![format!("{base}.rs"), format!("{base}/mod.rs")]
            })
            .collect();
    let source = krate.map(|(dir, _)| join_path(dir, "src"));
    let mut add = |first: &str, rest: &[&str]| {
        let mut dir = match (first, &source, krate) {
            ("self", ..) => module.clone(),
            ("super", ..) => parent(&module).to_owned(),
            ("crate", Some(source), _) => source.clone(),
            (other, Some(source), Some((_, name))) if name == other => source.clone(),
            _ => return,
        };
        let mut rest = rest;
        while rest.first() == Some(&"super") {
            dir = parent(&dir).to_owned();
            rest = &rest[1..];
        }
        // The tail of a path is often a function or type, so drop segments until a file matches.
        let mut tries = vec![];
        for end in (1..=rest.len()).rev() {
            let base = join_path(&dir, &rest[..end].join("/"));
            tries.extend([format!("{base}.rs"), format!("{base}/mod.rs")]);
        }
        // Nothing matched, so the name is defined in the module itself.
        tries.push(format!("{dir}.rs"));
        tries.extend(["mod.rs", "lib.rs", "main.rs"].map(|name| join_path(&dir, name)));
        imports.push(tries);
    };
    for m in regex(r"\b([a-z_]\w*)((?:::\w+)*)(?:::(?:\{([^;]*?)\}\s*;|(\*)))?").captures_iter(text)
    {
        let head = m[2]
            .split("::")
            .filter(|p| !p.is_empty())
            .collect::<Vec<_>>();
        let Some(group) = m.get(3) else {
            if !head.is_empty() || m.get(4).is_some() {
                add(&m[1], &head);
            }
            continue;
        };
        for item in regex(r"\w+(?:::\w+)*").find_iter(group.as_str()) {
            let mut path = head.clone();
            path.extend(item.as_str().split("::"));
            add(&m[1], &path);
        }
    }
    imports
}
/// Direct links to or from the changed files. Advisory: a missing link never lowers the risk.
pub fn neighbors(project: &Path, snapshot: &Value, changes: &Value) -> Value {
    let changed = arr(changes)
        .iter()
        .filter_map(Value::as_str)
        .collect::<HashSet<_>>();
    let mut edges = vec![];
    let mut tests = vec![];
    let mut scanned = 0;
    let mut partial = false;
    let mut crates = HashMap::new();
    if let (Ok(root), Some(files)) = (project.canonicalize(), snapshot["files"].as_object()) {
        'files: for (file, hash) in files {
            let javascripts = JS.iter().any(|x| file.ends_with(x));
            if !is_source(file)
                || s(hash).starts_with("link:")
                || re(r"(^|/)(dist|build|coverage|target|\.venv|venv)/", file)
            {
                continue;
            }
            if scanned >= FILES {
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
            let text = String::from_utf8_lossy(&text);
            let imports = if javascripts {
                javascript(file, &text)
            } else if file.ends_with(".py") {
                python(file, &text)
            } else {
                let krate = crates
                    .entry(parent(file).to_owned())
                    .or_insert_with(|| package(&root, file));
                rust(file, &text, krate.as_ref())
            };
            let mut seen = HashSet::new();
            for tries in imports {
                let Some(target) = tries
                    .into_iter()
                    .find(|k| files.contains_key(k) || changed.contains(k.as_str()))
                else {
                    continue;
                };
                if &target == file
                    || (!changed.contains(file.as_str()) && !changed.contains(target.as_str()))
                    || !seen.insert(target.clone())
                {
                    continue;
                }
                if edges.len() >= EDGES {
                    partial = true;
                    break 'files;
                }
                edges.push(json!({"from":file,"to":target}));
                if is_test(file) && !tests.contains(&file) {
                    tests.push(file);
                }
            }
        }
    } else {
        partial = true;
    }
    json!({"version":snapshot["version"],"scanned":scanned,"partial":partial,"edges":edges,"tests":tests})
}
