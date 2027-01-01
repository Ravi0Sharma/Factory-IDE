//! Lets a program use the app the way a person does: `agentide --drive DIR [PROJECT]`.
//! Commands are files in DIR/in and answers files in DIR/out, which also works inside a sandbox. The profile is DIR/profile, so nothing
//! touches the user's own. desktop/scripts/drive.mjs is the command line for it.

use crate::Native;
use agentide::Desktop;
use anyhow::{Context, Result, ensure};
use parking_lot::Mutex;
use serde_json::{Value, json};
use std::{
    collections::HashMap,
    fs,
    path::{Path, PathBuf},
    sync::{Arc, mpsc},
    time::{Duration, Instant},
};
use tauri::Manager;

/// Nobody is driving any more, so the window should not stay open.
const IDLE: Duration = Duration::from_secs(900);

pub struct Driver {
    dir: PathBuf,
    pub project: PathBuf,
    // What to answer the next native dialog, and the dialogs that came up.
    answer: Mutex<bool>,
    dialogs: Mutex<Vec<String>>,
}
impl Driver {
    pub fn new(dir: &Path, project: Option<PathBuf>) -> Result<Self> {
        let dir = std::path::absolute(dir)?;
        for name in ["in", "out", "profile"] {
            fs::create_dir_all(dir.join(name))?;
        }
        let project = match project {
            Some(project) => project.canonicalize()?,
            None => {
                let demo = dir.join("Demo");
                if !demo.is_dir() {
                    fs::create_dir(&demo)?;
                    fs::write(
                        demo.join("package.json"),
                        r#"{"scripts":{"test":"node -v"}}"#,
                    )?;
                    fs::write(demo.join("base.py"), "def first():\n    pass\n")?;
                    fs::write(demo.join("user.py"), "from base import first\n\nfirst()\n")?;
                }
                demo.canonicalize()?
            }
        };
        ensure!(project.is_dir(), "The project is not a folder.");
        Ok(Self {
            dir,
            project,
            answer: Mutex::new(false),
            dialogs: Mutex::default(),
        })
    }
    pub fn profile(&self) -> PathBuf {
        self.dir.join("profile")
    }
    fn next(&self) -> Option<PathBuf> {
        let mut files = fs::read_dir(self.dir.join("in"))
            .ok()?
            .flatten()
            .map(|entry| entry.path())
            .filter(|path| path.extension().is_some_and(|end| end == "json"))
            .collect::<Vec<_>>();
        files.sort();
        files.into_iter().next()
    }
    /// Takes one command at a time until it is told to stop.
    pub fn run(&self, window: &tauri::WebviewWindow) {
        let mut last = Instant::now();
        while last.elapsed() < IDLE {
            let Some(file) = self.next() else {
                std::thread::sleep(Duration::from_millis(25));
                continue;
            };
            last = Instant::now();
            let command = fs::read(&file)
                .ok()
                .and_then(|text| serde_json::from_slice::<Value>(&text).ok())
                .unwrap_or_default();
            let _ = fs::remove_file(&file);
            let mut reply = self
                .act(window, &command)
                .unwrap_or_else(|e| json!({"error":format!("{e:#}")}));
            let dialogs = std::mem::take(&mut *self.dialogs.lock());
            if !dialogs.is_empty() {
                reply["dialogs"] = json!(dialogs);
            }
            let name = file.file_name().unwrap_or_default();
            let (made, done) = (
                self.dir.join("out").join(name).with_extension("part"),
                self.dir.join("out").join(name),
            );
            let _ = fs::write(&made, reply.to_string()).and_then(|()| fs::rename(made, done));
            if command["action"] == "stop" {
                break;
            }
        }
        window.app_handle().exit(0);
    }
    fn act(&self, window: &tauri::WebviewWindow, command: &Value) -> Result<Value> {
        match command["action"].as_str().context("Missing action.")? {
            "stop" => Ok(json!({"ok":true})),
            "dialog" => {
                *self.answer.lock() = command["yes"] == true;
                Ok(json!({"ok":true}))
            }
            "screenshot" => {
                let file = Path::new(command["file"].as_str().context("Missing file.")?);
                ensure!(file.is_absolute(), "The file needs a full path.");
                picture(window, file)?;
                Ok(json!({"ok":true,"file":file}))
            }
            // The page itself does the rest. It answers through `drive_result`.
            _ => {
                let id = uuid::Uuid::new_v4().to_string();
                let (tx, rx) = mpsc::channel();
                let answers = window.state::<Answers>();
                answers.0.lock().insert(id.clone(), tx);
                window.eval(format!("window.agentIdeDrive?.({}, {command})", json!(id)))?;
                let limit = command["timeout"].as_u64().unwrap_or(10_000).min(120_000) + 5_000;
                let reply = rx.recv_timeout(Duration::from_millis(limit));
                answers.0.lock().remove(&id);
                reply.context("The page did not answer.")
            }
        }
    }
}

#[derive(Default)]
pub struct Answers(Mutex<HashMap<String, mpsc::Sender<Value>>>);
#[tauri::command]
pub fn drive_result(state: tauri::State<'_, Answers>, id: String, result: Value) {
    if let Some(tx) = state.0.lock().remove(&id) {
        let _ = tx.send(result);
    }
}

/// Native dialogs cannot be clicked from here. They get the answer that was given beforehand, otherwise no.
pub struct Quiet(pub Native, pub Arc<Driver>);
impl Desktop for Quiet {
    fn emit(&self, v: Value) {
        self.0.emit(v);
    }
    fn confirm(&self, message: &str, detail: &str) -> bool {
        self.1.dialogs.lock().push(format!("{message}\n{detail}"));
        std::mem::take(&mut *self.1.answer.lock())
    }
    fn folder(&self, title: &str) -> Option<PathBuf> {
        self.1.dialogs.lock().push(title.into());
        None
    }
    fn markdown(&self) -> Vec<PathBuf> {
        vec![]
    }
    fn open(&self, folder: &Path) -> Result<()> {
        self.1
            .dialogs
            .lock()
            .push(format!("Open {}", folder.display()));
        Ok(())
    }
}

/// Saves what the window shows as a PNG. The page draws itself, so no permission to record the screen is needed.
#[cfg(target_os = "macos")]
pub fn picture(window: &tauri::WebviewWindow, file: &Path) -> Result<()> {
    use objc2_app_kit::{NSBitmapImageFileType, NSBitmapImageRep, NSImage};
    use objc2_foundation::{NSDictionary, NSError};
    use objc2_web_kit::WKWebView;

    fn png(image: &NSImage) -> Option<Vec<u8>> {
        let bitmap = NSBitmapImageRep::imageRepWithData(&*image.TIFFRepresentation()?)?;
        let data = unsafe {
            bitmap.representationUsingType_properties(
                NSBitmapImageFileType::PNG,
                &NSDictionary::new(),
            )
        };
        Some(data?.to_vec())
    }
    let (tx, rx) = mpsc::channel();
    window.with_webview(move |view| {
        let done = block2::RcBlock::new(move |image: *mut NSImage, _: *mut NSError| {
            let _ = tx.send(unsafe { image.as_ref() }.and_then(png));
        });
        unsafe {
            let view: &WKWebView = &*view.inner().cast();
            view.takeSnapshotWithConfiguration_completionHandler(None, &done);
        }
    })?;
    let data = rx
        .recv_timeout(Duration::from_secs(15))
        .ok()
        .flatten()
        .context("The window could not be drawn.")?;
    fs::write(file, data).with_context(|| format!("Could not write {}", file.display()))
}
#[cfg(not(target_os = "macos"))]
pub fn picture(_: &tauri::WebviewWindow, _: &Path) -> Result<()> {
    anyhow::bail!("Pictures of the window only work on macOS.")
}
