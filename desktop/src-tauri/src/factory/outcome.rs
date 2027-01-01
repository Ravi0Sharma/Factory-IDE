use super::*;
use std::collections::BTreeSet;
use std::time::{Duration, Instant};
use unicode_normalization::UnicodeNormalization;

const DAY: u64 = 86_400_000;
const WEEK: u64 = 7 * DAY;
const COMMITS: usize = 1000;
const BYTES: usize = 4 * 1024 * 1024;

// A failed Build is also a risk event with ok:false, but only a person's no has feedback.
pub fn rejections(r: &Value) -> Vec<&str> {
    arr(&r["history"])
        .iter()
        .filter(|e| ["risk", "human"].contains(&s(&e["station"])) && e["ok"] == false)
        .filter_map(|e| e["feedback"].as_str())
        .collect()
}
pub fn reopened(r: &Value) -> u64 {
    let mut ready = false;
    let mut count = 0;
    for event in arr(&r["history"]) {
        match s(&event["station"]) {
            "ready" => ready = true,
            "plan" | "build" if ready => {
                ready = false;
                count += 1;
            }
            _ => {}
        }
    }
    count
}

// macOS can store å as two characters on disk and one in Git.
fn paths<'a>(names: impl Iterator<Item = &'a Value>) -> BTreeSet<String> {
    names
        .filter_map(|name| Some(name.as_str()?.nfc().collect()))
        .collect()
}
// Git has whole seconds.
fn second(ms: u64) -> u64 {
    ms / 1000 * 1000
}

pub struct Run {
    id: String,
    files: BTreeSet<String>,
    edited: BTreeSet<String>,
    started: u64,
    ready: Vec<u64>,
    reopened: u64,
}
impl Run {
    pub fn new(id: &str, t: &Value) -> Option<Self> {
        let r = &t["run"];
        let times = |station: &str| {
            arr(&r["history"])
                .iter()
                .filter(|event| event["station"] == station)
                .filter_map(|event| event["at"].as_u64())
                .collect::<Vec<_>>()
        };
        let ready = times("ready");
        let first = *ready.first()?;
        let files = paths(arr(&r["changes"]).iter());
        if files.is_empty() {
            return None;
        }
        // Changes can include what others did meanwhile. The edits are what this run wrote.
        let edits = paths(arr(&t["edits"]).iter().map(|edit| &edit["file"]));
        let edited = if edits.is_empty() {
            files.clone()
        } else {
            files.intersection(&edits).cloned().collect()
        };
        Some(Self {
            id: id.into(),
            files,
            edited,
            started: times("build").first().map_or(first, |at| first.min(*at)),
            ready,
            reopened: reopened(r),
        })
    }
}

struct Commit {
    sha: String,
    authored: u64,
    committed: u64,
    reverts: Vec<String>,
}
// Oldest first.
#[derive(Default)]
pub struct Log {
    commits: Vec<Commit>,
    files: HashMap<String, Vec<usize>>,
    truncated: bool,
}
impl Log {
    fn new(newest: Vec<(Commit, Vec<String>)>, truncated: bool) -> Self {
        let mut log = Self {
            truncated,
            ..Self::default()
        };
        for (i, (commit, files)) in newest.into_iter().rev().enumerate() {
            log.commits.push(commit);
            for file in files {
                log.files.entry(file.nfc().collect()).or_default().push(i);
            }
        }
        log
    }
    fn parse(bytes: &[u8], truncated: bool) -> Self {
        let text = String::from_utf8_lossy(bytes);
        let mut parts = text.split('\0');
        let mut commits: Vec<(Commit, Vec<String>)> = vec![];
        while let Some(part) = parts.next() {
            if let Some(sha) = part.strip_prefix('\u{1}') {
                let mut time = || {
                    parts
                        .next()
                        .and_then(|at| at.parse::<u64>().ok())
                        .unwrap_or(0)
                        * 1000
                };
                let (authored, committed) = (time(), time());
                let reverts = regex(r"This reverts commit ([0-9a-f]{7,64})")
                    .captures_iter(parts.next().unwrap_or(""))
                    .map(|c| c[1].to_owned())
                    .collect();
                commits.push((
                    Commit {
                        sha: sha.into(),
                        authored,
                        committed,
                        reverts,
                    },
                    vec![],
                ));
            } else if let Some((_, files)) = commits.last_mut() {
                let file = part.strip_prefix('\n').unwrap_or(part);
                if !file.is_empty() {
                    files.push(file.into());
                }
            }
        }
        if truncated {
            commits.pop();
        }
        let truncated = truncated || commits.len() >= COMMITS;
        Self::new(commits, truncated)
    }
    fn covers(&self, run: &Run) -> bool {
        !self.truncated
            || self
                .commits
                .first()
                .is_some_and(|c| c.committed <= run.started)
    }
    fn touches<'a>(&self, run: &'a Run) -> BTreeMap<usize, Vec<&'a str>> {
        let mut touches: BTreeMap<usize, Vec<&str>> = BTreeMap::new();
        for file in &run.files {
            for i in self.files.get(file).into_iter().flatten() {
                touches.entry(*i).or_default().push(file);
            }
        }
        touches
    }
}

struct Landing<'a> {
    commit: usize,
    at: u64,
    // The first commit of each file. Anything after that changed it again.
    files: HashSet<(usize, &'a str)>,
}
// Files can be split over commits, so the change has landed when at least half of them are in.
// Author time survives amend and rebase.
fn landing<'a>(run: &'a Run, log: &Log) -> Option<Landing<'a>> {
    let ready = second(run.ready[0]);
    let touches = log.touches(run);
    let mut seen = HashSet::new();
    let mut files = HashSet::new();
    let mut commit = None;
    for (i, names) in &touches {
        if log.commits[*i].authored < ready || !log.commits[*i].reverts.is_empty() {
            continue;
        }
        files.extend(
            names
                .iter()
                .filter(|name| seen.insert(**name))
                .map(|name| (*i, *name)),
        );
        if commit.is_none() && seen.len() * 2 >= run.files.len() {
            commit = Some(*i);
        }
    }
    if let Some(commit) = commit {
        return Some(Landing {
            commit,
            at: log.commits[commit].authored,
            files,
        });
    }
    // Committed while waiting for a yes, or amended into an older commit. That needs every file.
    let started = second(run.started);
    let (i, names) = touches.iter().rev().find(|(i, names)| {
        let c = &log.commits[**i];
        names.len() == run.files.len()
            && c.authored.max(c.committed) >= started
            && c.reverts.is_empty()
    })?;
    let c = &log.commits[*i];
    Some(Landing {
        commit: *i,
        at: if c.authored >= started {
            c.authored
        } else {
            c.committed
        },
        files: names.iter().map(|name| (*i, *name)).collect(),
    })
}

fn ago(then: u64, now: u64) -> String {
    match now.saturating_sub(then) / DAY {
        0 => "today".into(),
        1 => "1 day ago".into(),
        days => format!("{days} days ago"),
    }
}

// What happened to each run after it first reached Ready. Without a log only the runs count.
pub fn classify(runs: &[Run], log: Option<&Log>, now: u64) -> HashMap<String, Value> {
    let landings = runs
        .iter()
        .map(|run| landing(run, log.filter(|log| log.covers(run))?))
        .collect::<Vec<_>>();
    // A commit that lands a run is that run, not one more change.
    let landed = runs
        .iter()
        .zip(&landings)
        .flat_map(|(run, landing)| {
            landing
                .iter()
                .flat_map(|landing| &landing.files)
                .filter(|(_, file)| run.edited.contains(*file))
        })
        .collect::<HashSet<_>>();
    runs.iter()
        .zip(&landings)
        .map(|(run, landing)| {
            let ready = run.ready[0];
            let base = landing.as_ref().map_or(ready, |l| l.at.max(ready));
            let end = base + WEEK;
            let mut again = HashSet::new();
            let mut reverted = None;
            if let (Some(log), Some(landing)) = (log, landing) {
                let sha = &log.commits[landing.commit].sha;
                reverted = log
                    .commits
                    .iter()
                    .find(|c| c.reverts.iter().any(|id| sha.starts_with(id.as_str())));
                for (i, files) in log.touches(run).range(landing.commit + 1..) {
                    if (second(base)..=end).contains(&log.commits[*i].authored) {
                        again.extend(files.iter().copied().filter(|file| {
                            let change = (*i, *file);
                            !landing.files.contains(&change) && !landed.contains(&change)
                        }));
                    }
                }
            }
            for other in runs {
                if other.id != run.id && other.ready.iter().any(|at| *at > ready && *at <= end) {
                    again.extend(run.files.intersection(&other.edited).map(String::as_str));
                }
            }
            let total = run.files.len();
            let (state, reason) = if run.reopened > 0 {
                ("reworked", "Reopened after Ready.".into())
            } else if let Some(commit) = reverted {
                (
                    "reworked",
                    format!("Reverted in {}.", crate::store::cut(&commit.sha, 7)),
                )
            } else if again.len() * 2 >= total {
                (
                    "reworked",
                    if total == 1 {
                        "The file changed again within 7 days.".into()
                    } else {
                        format!("{} of {total} files changed again within 7 days.", again.len())
                    },
                )
            } else if landing.is_none() && log.is_some_and(|log| log.covers(run)) {
                (
                    "pending",
                    format!("Ready {}. Not committed yet.", ago(ready, now)),
                )
            } else if now >= end {
                ("held", "No rework within 7 days.".into())
            } else if landing.is_some() {
                ("pending", format!("Committed {}.", ago(base, now)))
            } else {
                ("pending", format!("Ready {}.", ago(ready, now)))
            };
            let commit = landing
                .as_ref()
                .zip(log)
                .map(|(landing, log)| &log.commits[landing.commit].sha);
            (
                run.id.clone(),
                json!({"state":state,"reason":reason,"commit":commit,"committedAt":landing.as_ref().map(|l|l.at)}),
            )
        })
        .collect()
}

pub struct Cached {
    head: String,
    since: u64,
    log: Option<Arc<Log>>,
    retry: Option<Instant>,
}
fn fetch(root: &Path, since: u64, cached: Option<(String, u64, Arc<Log>)>) -> Result<Cached> {
    let (ok, head) = inventory::git(
        root,
        &["rev-parse", "--verify", "HEAD"],
        Duration::from_secs(2),
        1024,
    )?;
    ensure!(ok, "No commits.");
    let head = String::from_utf8_lossy(&head).trim().to_owned();
    if let Some((old, from, log)) = cached
        && old == head
        && from <= since
    {
        return Ok(Cached {
            head,
            since: from,
            log: Some(log),
            retry: None,
        });
    }
    let from = chrono::DateTime::from_timestamp_millis(since as i64).context("Invalid time.")?;
    let (ok, bytes) = inventory::git(
        root,
        &[
            "-c",
            "log.showSignature=false",
            "-c",
            "log.follow=false",
            "log",
            &format!("--since={}", from.format("%Y-%m-%dT%H:%M:%SZ")),
            &format!("--max-count={COMMITS}"),
            "--no-merges",
            "--no-renames",
            "--no-ext-diff",
            "--no-textconv",
            "--no-color",
            "--encoding=UTF-8",
            "--relative",
            "--name-only",
            "-z",
            "--format=%x01%H%x00%at%x00%ct%x00%B%x00",
            &head,
            "--",
            ".",
        ],
        Duration::from_secs(5),
        BYTES,
    )?;
    let truncated = bytes.len() > BYTES;
    ensure!(ok || truncated, "Unable to read Git history.");
    Ok(Cached {
        head,
        since,
        log: Some(Arc::new(Log::parse(&bytes, truncated))),
        retry: None,
    })
}
// Read once per HEAD. The page asks every ten seconds, so a slow Git gets a pause as well.
fn history(core: &Core, project: &str, since: u64) -> Option<Arc<Log>> {
    let root = Path::new(project).canonicalize().ok()?;
    if !root.ancestors().any(|dir| dir.join(".git").exists()) {
        return None;
    }
    let cached = {
        let logs = core.factory.logs.lock();
        let cached = logs.get(&root);
        if cached
            .and_then(|c| c.retry)
            .is_some_and(|at| Instant::now() < at)
        {
            return None;
        }
        cached.and_then(|c| Some((c.head.clone(), c.since, c.log.clone()?)))
    };
    let start = Instant::now();
    let fetched = fetch(&root, since, cached).unwrap_or_else(|_| Cached {
        head: String::new(),
        since,
        log: None,
        retry: (start.elapsed() >= Duration::from_secs(1))
            .then(|| Instant::now() + Duration::from_secs(300)),
    });
    let log = fetched.log.clone();
    core.factory.logs.lock().insert(root, fetched);
    log
}
pub fn outcomes(core: &Core, project: &str, runs: &[Run]) -> HashMap<String, Value> {
    let Some(since) = runs.iter().map(|run| run.started).min() else {
        return HashMap::new();
    };
    classify(runs, history(core, project, since).as_deref(), now())
}

#[cfg(test)]
mod tests {
    use super::*;

    const T: u64 = 1_800_000_000_000;

    fn run(id: &str, files: &[&str], ready: u64) -> Run {
        let t = json!({"run":{"changes":files,"history":[{"at":ready - DAY / 24,"station":"build"},{"at":ready,"station":"ready"}]}});
        Run::new(id, &t).unwrap()
    }
    fn commit(sha: &str, at: u64, files: &[&str]) -> (Commit, Vec<String>) {
        (
            Commit {
                sha: sha.repeat(40),
                authored: at,
                committed: at,
                reverts: vec![],
            },
            files.iter().map(|f| f.to_string()).collect(),
        )
    }
    fn log(mut commits: Vec<(Commit, Vec<String>)>) -> Log {
        commits.reverse();
        Log::new(commits, false)
    }
    fn expect(found: &HashMap<String, Value>, id: &str, state: &str, reason: &str, sha: &str) {
        let o = &found[id];
        assert_eq!((s(&o["state"]), s(&o["reason"])), (state, reason), "{o}");
        assert_eq!(s(&o["commit"]), sha.repeat(40), "{o}");
        assert_eq!(o["commit"].is_null(), o["committedAt"].is_null(), "{o}");
    }

    #[test]
    fn rejections_and_reopenings_are_counted_once() {
        let r = json!({"history":[
            {"station":"plan"},{"station":"build"},
            {"station":"risk","ok":false,"changes":[]},
            {"station":"risk","ok":false,"feedback":"Smaller"},
            {"station":"human","ok":false,"feedback":"Use red"},
            {"station":"human","ok":true},
            {"station":"review","ok":false,"feedback":"Broken"},
            {"station":"ready"},{"station":"ready"},{"station":"paused"},
            {"station":"plan"},{"station":"build"},{"station":"verify"},{"station":"ready"},
            {"station":"build"}
        ]});
        assert_eq!(rejections(&r), ["Smaller", "Use red"]);
        assert_eq!(reopened(&r), 2);
        let t = json!({"run":{"changes":["a"],"history":[{"at":T,"station":"ready"},{"at":T + 1,"station":"plan"}]}});
        let found = classify(&[Run::new("a", &t).unwrap()], None, T + 30 * DAY);
        expect(&found, "a", "reworked", "Reopened after Ready.", "");
        assert!(Run::new("a", &json!({"run":{"changes":["a"]}})).is_none());
        let none = json!({"run":{"changes":[],"history":[{"at":T,"station":"ready"}]}});
        assert!(Run::new("a", &none).is_none());
    }

    #[test]
    fn the_landing_commit_has_at_least_half_of_the_files() {
        let files = ["a", "b", "c", "d"];
        let runs = [run("a", &files, T)];
        let other = commit("1", T + 1000, &["x", "y"]);
        let found = classify(&runs, Some(&log(vec![other])), T + 2 * DAY);
        let waiting = "Ready 2 days ago. Not committed yet.";
        expect(&found, "a", "pending", waiting, "");

        // Split over commits: one file is not enough, and the last one is not a later change.
        let split = log(vec![
            commit("0", T - DAY, &files),
            commit("1", T + 1000, &["a"]),
            commit("2", T + 2000, &["b", "x"]),
            commit("3", T + 3000, &["c", "d"]),
        ]);
        let found = classify(&runs, Some(&split), T + DAY / 2);
        expect(&found, "a", "pending", "Committed today.", "2");
        assert_eq!(found["a"]["committedAt"], T + 2000);

        // Several runs in one commit land together.
        let both = [run("a", &files, T), run("b", &["e"], T + 10)];
        let one = log(vec![commit("1", T + 1000, &["a", "b", "c", "d", "e"])]);
        let found = classify(&both, Some(&one), T + 1000 + WEEK);
        for id in ["a", "b"] {
            expect(&found, id, "held", "No rework within 7 days.", "1");
        }

        // Committed while waiting for approval, or amended into an older commit.
        let early = log(vec![commit("1", T - 1000, &files)]);
        expect(
            &classify(&runs, Some(&early), T + DAY),
            "a",
            "pending",
            "Committed 1 day ago.",
            "1",
        );
        let mut amended = commit("1", T - 9 * DAY, &files);
        amended.0.committed = T + 5000;
        let found = classify(&runs, Some(&log(vec![amended])), T + DAY);
        assert_eq!(found["a"]["committedAt"], T + 5000);
        let old = log(vec![commit("1", T - 9 * DAY, &files)]);
        expect(
            &classify(&runs, Some(&old), T),
            "a",
            "pending",
            "Ready today. Not committed yet.",
            "",
        );
    }

    #[test]
    fn half_of_the_files_changed_again_is_rework() {
        let files = ["a", "b", "c", "d"];
        let runs = [run("a", &files, T)];
        let later = |commits: Vec<(Commit, Vec<String>)>| {
            let mut all = vec![commit("1", T + 1000, &files)];
            all.extend(commits);
            classify(&runs, Some(&log(all)), T + 2 * WEEK)
        };
        let held = "No rework within 7 days.";
        expect(
            &later(vec![commit("2", T + DAY, &["a", "x"])]),
            "a",
            "held",
            held,
            "1",
        );
        expect(
            &later(vec![commit("2", T + 8 * DAY, &files)]),
            "a",
            "held",
            held,
            "1",
        );
        let twice = vec![
            commit("2", T + DAY, &["a"]),
            commit("3", T + 2 * DAY, &["a"]),
        ];
        expect(&later(twice), "a", "held", held, "1");
        let more = vec![
            commit("2", T + DAY, &["a"]),
            commit("3", T + 2 * DAY, &["b", "c"]),
        ];
        let reason = "3 of 4 files changed again within 7 days.";
        expect(&later(more), "a", "reworked", reason, "1");
        let mut revert = commit("2", T + 12 * DAY, &["a"]);
        revert.0.reverts = vec!["1".repeat(40)];
        let reason = "Reverted in 2222222.";
        expect(&later(vec![revert]), "a", "reworked", reason, "1");
    }

    #[test]
    fn another_runs_commit_is_not_counted_as_one_more_change() {
        // The run that was ready first is committed last. Its commit says nothing about the other one.
        let runs = [run("old", &["a", "x"], T), run("new", &["a"], T + DAY)];
        let commits = log(vec![
            commit("1", T + DAY + 1000, &["a"]),
            commit("2", T + DAY + 2000, &["x"]),
        ]);
        let found = classify(&runs, Some(&commits), T + 30 * DAY);
        let reason = "1 of 2 files changed again within 7 days.";
        expect(&found, "old", "reworked", reason, "1");
        let held = "No rework within 7 days.";
        expect(&found, "new", "held", held, "1");

        // Two files of four: the later run and its commit touch the same one.
        let runs = [
            run("a", &["a", "b", "c"], T),
            run("b", &["a", "y"], T + DAY),
        ];
        let commits = log(vec![
            commit("1", T + 1000, &["a", "b", "c"]),
            commit("2", T + DAY + 1000, &["a", "y"]),
        ]);
        let found = classify(&runs, Some(&commits), T + 30 * DAY);
        expect(&found, "a", "held", held, "1");
        // Without Git the later run still counts, and time alone decides the rest.
        let runs = [run("a", &["a", "b"], T), run("b", &["a"], T + DAY)];
        let found = classify(&runs, None, T + DAY + WEEK);
        expect(&found, "a", "reworked", reason, "");
        expect(&found, "b", "held", held, "");
        let found = classify(&runs[1..], None, T + 2 * DAY);
        expect(&found, "b", "pending", "Ready 1 day ago.", "");
        // A run that came after seven days is new work.
        let runs = [run("a", &["a"], T), run("b", &["a"], T + 8 * DAY)];
        expect(&classify(&runs, None, T + 9 * DAY), "a", "held", held, "");
    }

    #[test]
    fn a_later_run_counts_for_what_it_wrote_and_a_cut_log_for_what_it_covers() {
        let t = json!({"edits":[{"file":"y"}],"run":{"changes":["a","y"],"history":[{"at":T + DAY,"station":"ready"}]}});
        let runs = [run("a", &["a"], T), Run::new("b", &t).unwrap()];
        let found = classify(&runs, None, T + 30 * DAY);
        expect(&found, "a", "held", "No rework within 7 days.", "");
        let mut cut = log(vec![commit("1", T + 20 * DAY, &["a"])]);
        cut.truncated = true;
        let found = classify(&runs, Some(&cut), T + 30 * DAY);
        expect(&found, "a", "held", "No rework within 7 days.", "");
    }

    #[test]
    fn git_history_is_read_per_folder_and_kept_until_head_moves() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path().join("repo");
        let project = root.join("sub dir");
        fs::create_dir_all(&project).unwrap();
        let p = project.to_str().unwrap();
        let core = Core::new(dir.path().join("profile"));
        let ready = now();
        let names = ["å ä ö.txt", "b.txt"];
        let runs = || [run("a", &names, ready)];
        let outcome = || outcomes(&core, p, &runs())["a"].clone();
        assert_eq!(outcome()["reason"], "Ready today.");
        let git = |args: &[&str]| {
            let out = crate::chat::command("git")
                .current_dir(&root)
                .args([
                    "-c",
                    "user.name=T",
                    "-c",
                    "user.email=t@example.com",
                    "-c",
                    "commit.gpgsign=false",
                ])
                .args(args)
                .output()
                .unwrap();
            assert!(
                out.status.success(),
                "{}",
                String::from_utf8_lossy(&out.stderr)
            );
            String::from_utf8(out.stdout).unwrap().trim().to_owned()
        };
        git(&["init", "-q"]);
        // A repository without commits has nothing to read.
        assert_eq!(outcome()["reason"], "Ready today.");
        fs::write(root.join("b.txt"), "outside").unwrap();
        fs::write(project.join("kept"), "").unwrap();
        git(&["add", "."]);
        git(&["commit", "-qm", "Another folder"]);
        assert_eq!(outcome()["reason"], "Ready today. Not committed yet.");
        for name in names {
            fs::write(project.join(name), "text").unwrap();
        }
        git(&["add", "."]);
        git(&["commit", "-qm", "The change\n\nWith a body"]);
        let sha = git(&["rev-parse", "HEAD"]);
        let found = outcome();
        assert_eq!(found["commit"], sha, "{found}");
        assert_eq!(found["reason"], "Committed today.");
        let first = history(&core, p, ready).unwrap();
        assert!(Arc::ptr_eq(&first, &history(&core, p, ready + 1).unwrap()));
        git(&["commit", "-q", "--amend", "-m", "Better words"]);
        let sha = git(&["rev-parse", "HEAD"]);
        assert_eq!(outcome()["commit"], sha);
        git(&["revert", "--no-edit", "HEAD"]);
        let revert = git(&["rev-parse", "--short=7", "HEAD"]);
        let found = outcome();
        assert_eq!(found["commit"], sha);
        assert_eq!(found["reason"], format!("Reverted in {}.", &revert[..7]));
        // A broken repository never fails the list.
        fs::write(root.join(".git/HEAD"), "broken").unwrap();
        assert_eq!(outcome()["reason"], "Ready today.");
    }
}
