use super::*;

// The skills this turn will list, read the same way as the turn reads them.
pub fn skills(core: &Core, project: &str, chat: &Value) -> Result<String> {
    if crate::chat::lean(chat) {
        return Ok(String::new());
    }
    let step = core
        .store
        .list_steps(project)?
        .into_iter()
        .find(|step| step["id"] == chat["stepId"])
        .unwrap_or_default();
    let _guard = core.library.lock();
    crate::skills::prompt(&core.store, project, chat, &step)
}
pub fn used(list: &mut Value, sources: &[Value], skills: &str) {
    let notes = sources
        .iter()
        .filter(|source| source["version"].is_string())
        .map(|note| json!({"kind":"note","name":note["name"],"version":note["version"]}));
    let references = regex(r"(?ms)^- ([^\n]+?)(?: \[([0-9a-f]{12})\])?(?: – .*?)?: `([^`\n]+)`$");
    let skills = references
        .captures_iter(skills)
        // Skills in the project are in the sources too, which shows that they were sent.
        .filter(|c| {
            !c[3].starts_with(".agents/skills/") || sources.iter().any(|v| v["name"] == c[3])
        })
        .map(|c| json!({"kind":"skill","name":&c[1],"version":c.get(2).map(|v| v.as_str())}));
    for item in notes.chain(skills).collect::<Vec<_>>() {
        if arr(list).len() < 200 && !arr(list).contains(&item) {
            push(list, item);
        }
    }
}
