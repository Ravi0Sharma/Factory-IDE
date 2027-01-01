#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod drive;

use agentide::{Core, Desktop, factory};
use anyhow::{Context, Result, ensure};
use rfd::{FileDialog, MessageButtons, MessageDialog, MessageDialogResult, MessageLevel};
use serde_json::{Value, json};
use std::{
    fs,
    path::{Path, PathBuf},
    sync::Arc,
    time::Duration,
};
use tauri::{
    AppHandle, Emitter, Manager, WebviewWindowBuilder,
    menu::{Menu, MenuItem, Submenu},
    webview::NewWindowResponse,
};

struct Native(AppHandle);
impl Desktop for Native {
    fn emit(&self, v: Value) {
        let _ = self.0.emit_to("main", "ide:chat-event", v);
    }
    fn confirm(&self, message: &str, detail: &str) -> bool {
        let cancel = "Cancel".to_string();
        let approve = "Approve locally".to_string();
        MessageDialog::new()
            .set_title(message)
            .set_description(detail)
            .set_level(MessageLevel::Warning)
            .set_buttons(MessageButtons::OkCancelCustom(cancel, approve.clone()))
            .show()
            == MessageDialogResult::Custom(approve)
    }
    fn folder(&self, title: &str) -> Option<PathBuf> {
        FileDialog::new().set_title(title).pick_folder()
    }
    fn markdown(&self) -> Vec<PathBuf> {
        FileDialog::new()
            .set_title("Upload skills")
            .add_filter("Markdown", &["md"])
            .pick_files()
            .unwrap_or_default()
    }
    fn open(&self, folder: &Path) -> Result<()> {
        open::that(folder)?;
        Ok(())
    }
}

fn app_origin(url: &tauri::Url) -> bool {
    let origin = if cfg!(windows) {
        url.scheme() == "http" && url.host_str() == Some("tauri.localhost")
    } else {
        url.scheme() == "tauri" && url.host_str() == Some("localhost")
    };
    origin && url.port().is_none()
}
fn local(url: &tauri::Url) -> bool {
    app_origin(url) && matches!(url.path(), "" | "/" | "/index.html")
}
// Home, Runs, Dependencies, Metrics and Factory, built into renderer/factory-overview. AgentIde shows them in the workspace, in a
// same-origin frame, which reads project data through the main page's agentIde bridge.
const OVERVIEW_PAGE: &str = "/factory-overview/index.html";
fn overview_page(url: &tauri::Url) -> bool {
    app_origin(url) && url.path() == OVERVIEW_PAGE
}
fn navigable(url: &tauri::Url) -> bool {
    local(url) || overview_page(url)
}
#[tauri::command]
async fn ide(
    window: tauri::WebviewWindow,
    state: tauri::State<'_, Arc<Core>>,
    method: String,
    args: Vec<Value>,
) -> Result<Value, String> {
    if window.label() != "main" || !window.url().is_ok_and(|url| local(&url)) {
        return Err("Request denied.".into());
    }
    let core = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        core.dispatch(&method, &args).map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

struct Smoke(bool);
/// A picture of the window as proof, when a run asked for that.
#[tauri::command]
async fn smoke_picture(
    window: tauri::WebviewWindow,
    state: tauri::State<'_, Smoke>,
    name: String,
) -> Result<(), String> {
    let Some(folder) = std::env::var_os("AGENTIDE_PROOF").filter(|_| state.0) else {
        return Ok(());
    };
    if !name.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') {
        return Err("Invalid name.".into());
    }
    let file = Path::new(&folder).join(format!("{name}.png"));
    tauri::async_runtime::spawn_blocking(move || drive::picture(&window, &file))
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| e.to_string())
}
#[tauri::command]
fn smoke_result(app: AppHandle, state: tauri::State<'_, Smoke>, error: Option<String>) {
    if state.0 {
        if let Some(message) = error {
            eprintln!("AgentIde smoke failed: {message}");
            app.exit(1);
        } else {
            println!("AgentIde Tauri smoke passed");
            app.exit(0);
        }
    }
}
fn menu(app: &AppHandle) -> tauri::Result<Menu<tauri::Wry>> {
    let menu = Menu::default(app)?;
    let file = menu
        .items()?
        .into_iter()
        .filter_map(|i| i.as_submenu().cloned())
        .find(|s| s.text().is_ok_and(|t| t == "File"));
    let file = match file {
        Some(file) => file,
        None => {
            let file = Submenu::new(app, "File", true)?;
            menu.insert(&file, 0)?;
            file
        }
    };
    file.insert(
        &MenuItem::with_id(
            app,
            "open-folder",
            "Open Folder…",
            true,
            Some("CmdOrCtrl+O"),
        )?,
        0,
    )?;
    file.insert(
        &MenuItem::with_id(app, "new-chat", "New Chat", true, Some("CmdOrCtrl+N"))?,
        1,
    )?;
    Ok(menu)
}
fn menu_action(app: &AppHandle, event: tauri::menu::MenuEvent) {
    match event.id().as_ref() {
        "new-chat" => {
            let _ = app.emit_to("main", "ide:menu", json!({"action":"new-chat"}));
        }
        "open-folder" => {
            let app = app.clone();
            tauri::async_runtime::spawn_blocking(move || {
                match app.state::<Arc<Core>>().dispatch("chooseFolder", &[]) {
                    Ok(v) if v["path"].is_string() => {
                        let _ = app.emit_to(
                            "main",
                            "ide:menu",
                            json!({"action":"project-opened","path":v["path"]}),
                        );
                    }
                    Err(e) => {
                        MessageDialog::new()
                            .set_title("Could not open the folder")
                            .set_description(e.to_string())
                            .show();
                    }
                    _ => {}
                }
            });
        }
        _ => {}
    }
}

fn main() -> Result<()> {
    let mut args = std::env::args_os().skip(1);
    let mode = args.next();
    let smoke = mode.as_deref() == Some(std::ffi::OsStr::new("--smoke"));
    let scratch = smoke.then(tempfile::tempdir).transpose()?;
    let driver = if mode.as_deref() == Some(std::ffi::OsStr::new("--drive")) {
        let dir = args.next().context("Specify a folder for the driver.")?;
        let project = args.next().map(PathBuf::from);
        Some(Arc::new(drive::Driver::new(Path::new(&dir), project)?))
    } else {
        None
    };
    let dir = if let Some(driver) = &driver {
        driver.profile()
    } else if let Some(tmp) = &scratch {
        tmp.path().join("profile")
    } else if let Some(profile) = std::env::var_os("AGENTIDE_USER_DATA").filter(|p| !p.is_empty()) {
        std::path::absolute(profile)?
    } else {
        dirs::config_dir()
            .context("Cannot locate user profile.")?
            .join("AgentIde Rust")
    };
    if mode.as_deref() == Some(std::ffi::OsStr::new("--import-profile")) {
        let path = args
            .next()
            .context("Specify an Electron profile directory.")?;
        ensure!(args.next().is_none(), "Specify one source profile.");
        agentide::profile::import(&std::path::absolute(path)?, &dir)?;
        println!("Imported a verified copy to {}", dir.display());
        return Ok(());
    }
    fs::create_dir_all(&dir)?;
    ensure!(
        !dir.join("SingletonLock").is_symlink() && !dir.join("SingletonLock").exists(),
        "Close Electron before using this profile."
    );
    let lock = fs::File::options()
        .create(true)
        .truncate(false)
        .read(true)
        .write(true)
        .open(dir.join(".agentide.lock"))?;
    lock.try_lock()
        .context("AgentIde is already using this profile.")?;
    let app = tauri::Builder::default()
        .manage(Smoke(smoke))
        .manage(drive::Answers::default())
        .menu(menu)
        .on_menu_event(menu_action)
        .invoke_handler(tauri::generate_handler![
            ide,
            smoke_result,
            smoke_picture,
            drive::drive_result
        ])
        .setup(move |app| {
            let native = Native(app.handle().clone());
            let core = Core::with_desktop(
                dir.clone(),
                match &driver {
                    Some(driver) => Arc::new(drive::Quiet(native, driver.clone())),
                    None => Arc::new(native),
                },
            );
            if let Some(driver) = &driver {
                core.store
                    .add_project(driver.project.to_str().context("Invalid project path.")?)?;
                // Stays out of the way of whoever is using the computer.
                #[cfg(target_os = "macos")]
                app.set_activation_policy(tauri::ActivationPolicy::Accessory);
            }
            if smoke {
                let p = dir.join("Demo åäö");
                fs::create_dir(&p)?;
                fs::write(p.join("base.py"), "def first():\n    pass\n")?;
                fs::write(p.join("user.py"), "from base import first\n\nfirst()\n")?;
                core.store
                    .add_project(p.to_str().context("Invalid test path.")?)?;
                let handle = app.handle().clone();
                std::thread::spawn(move || {
                    std::thread::sleep(Duration::from_secs(60));
                    eprintln!("Tauri renderer timed out");
                    handle.exit(2);
                });
            }
            if !smoke && driver.is_none() {
                let core = core.clone();
                std::thread::spawn(move || {
                    for project in core.store.list_projects().unwrap_or_default() {
                        factory::resume(&core, project["path"].as_str().unwrap_or(""));
                    }
                });
            }
            app.manage(core);
            let config = &app.config().app.windows[0];
            let mut builder = WebviewWindowBuilder::from_config(app, config)?
                .on_navigation(navigable)
                .on_new_window(|url, _| {
                    if url.scheme() == "https" {
                        let _ = open::that_detached(url.as_str());
                    }
                    NewWindowResponse::Deny
                });
            if smoke || driver.is_some() {
                // macOS puts the page of a window behind others to sleep, and then a test never ends.
                builder = builder.background_throttling(
                    tauri::utils::config::BackgroundThrottlingPolicy::Disabled,
                );
            }
            if smoke {
                builder = builder.initialization_script(include_str!("../tests/smoke.js"));
            }
            if driver.is_some() {
                builder = builder
                    .focused(false)
                    .initialization_script(include_str!("drive.js"));
            }
            let window = builder.build()?;
            if let Some(driver) = driver.clone() {
                std::thread::spawn(move || driver.run(&window));
            }
            Ok(())
        })
        .build(tauri::generate_context!())?;
    app.run(|handle, event| {
        if let tauri::RunEvent::Exit = event {
            let core = handle.state::<Arc<Core>>();
            factory::stop_all(&core);
            core.chat.shutdown();
        }
    });
    drop(lock);
    drop(scratch);
    Ok(())
}
