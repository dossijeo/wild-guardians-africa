#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
use tauri::Manager;

fn main() {
    tauri::Builder::default()
        .on_window_event(|window, event| {
            if matches!(event, tauri::WindowEvent::Resized(_) | tauri::WindowEvent::Focused(_)) {
                if let Some(host) = window.app_handle().get_webview_window(window.label()) {
                    // WebView2 does not automatically mirror a minimized host.
                    // Update the native controller so the page receives its
                    // genuine visibilitychange and the existing hidden pause.
                    let view: &tauri::Webview = host.as_ref();
                    let hidden = window.is_minimized().unwrap_or(false)
                        || !window.is_visible().unwrap_or(true);
                    let result = if hidden { view.hide() } else { view.show() };
                    if let Err(error) = result { eprintln!("Webview visibility: {error}"); }
                }
            }
        })
        .invoke_handler(tauri::generate_handler![exit_application, desktop_exit_qa_config, desktop_exit_qa_report, desktop_smoke_report, desktop_smoke_fixture, desktop_smoke_minimize])
        .on_page_load(|webview, payload| {
            if payload.event() == tauri::webview::PageLoadEvent::Finished
                && std::env::args().any(|arg| arg == "--exit-qa-report") && webview.label() == "main" {
                let _ = webview.eval(concat!(include_str!("../menu-qa.js"), "\n", include_str!("../exit-qa.js")));
            }
            if payload.event() == tauri::webview::PageLoadEvent::Finished
                && std::env::args().any(|arg| arg == "--smoke-report")
                && webview.label() == "main"
            {
                // CI uses a software/virtualized renderer. This smoke budget
                // is independent of local performance acceptance and normal play.
                if matches!(std::env::var("WG_DESKTOP_SMOKE_CI").as_deref(), Ok("1")) {
                    let _ = webview.eval("window.__desktopSmokeWorldTimeoutMs = 420000;");
                }
                // Visual readbacks are opt-in and deliberately excluded from
                // ordinary smoke/timing runs. The app owns the capture lifecycle.
                if std::env::args().any(|arg| arg == "--smoke-visual") {
                    let _ = webview.eval("window.__desktopSmokeVisualCapture = true;");
                }
                if std::env::args().any(|arg| arg == "--smoke-menu-prefix") {
                    let _ = webview.eval("window.__desktopSmokeMenuPrefix = true;");
                    if std::env::args().any(|arg| arg == "--menu-empty") {
                        let _ = webview.eval("window.__desktopSmokeMenuLayer = 'empty';");
                    } else if std::env::args().any(|arg| arg == "--menu-texture") {
                        let _ = webview.eval("window.__desktopSmokeMenuLayer = 'texture';");
                    } else if std::env::args().any(|arg| arg == "--menu-canvas") {
                        let _ = webview.eval("window.__desktopSmokeMenuLayer = 'canvas';");
                    } else if std::env::args().any(|arg| arg == "--menu-reconfigure") {
                        let _ = webview.eval("window.__desktopSmokeMenuLayer = 'reconfigure';");
                    } else if std::env::args().any(|arg| arg == "--menu-attachment") {
                        let _ = webview.eval("window.__desktopSmokeMenuLayer = 'attachment';");
                    } else if std::env::args().any(|arg| arg == "--menu-acquire") {
                        let _ = webview.eval("window.__desktopSmokeMenuLayer = 'acquire';");
                    } else if std::env::args().any(|arg| arg == "--menu-paired") {
                        let _ = webview.eval("window.__desktopSmokeMenuLayer = 'paired';");
                    } else if std::env::args().any(|arg| arg == "--menu-detached") {
                        let _ = webview.eval("window.__desktopSmokeMenuLayer = 'detached';");
                    } else if std::env::args().any(|arg| arg == "--menu-opaque") {
                        let _ = webview.eval("window.__desktopSmokeMenuLayer = 'opaque';");
                    } else if std::env::args().any(|arg| arg == "--menu-alternate") {
                        let _ = webview.eval("window.__desktopSmokeMenuLayer = 'alternate';");
                    } else if std::env::args().any(|arg| arg == "--menu-clear") {
                        let _ = webview.eval("window.__desktopSmokeMenuLayer = 'clear';");
                    } else if std::env::args().any(|arg| arg == "--menu-background") {
                        let _ = webview.eval("window.__desktopSmokeMenuLayer = 'background';");
                    }
                }
                if std::env::args().any(|arg| arg == "--smoke-pthreads") {
                    let _ = webview.eval(include_str!("../pthread-smoke.js"));
                } else {
                    let _ = webview.eval(concat!(include_str!("../menu-qa.js"), "\n", include_str!("../smoke.js")));
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("Failed to run Wild Guardians Africa");
}

// Invoked only after the frontend has committed any active game's save.
// AppHandle.exit terminates the application, rather than merely hiding a window.
#[tauri::command]
fn exit_application(app: tauri::AppHandle) {
    app.exit(0);
}

#[tauri::command]
fn desktop_exit_qa_config() -> Result<serde_json::Value, String> {
    let args: Vec<String> = std::env::args().collect();
    if !args.iter().any(|arg| arg == "--exit-qa-report") { return Err("Exit QA is disabled".into()); }
    let stage = args.iter().position(|arg| arg == "--exit-qa-stage").and_then(|i| args.get(i+1)).ok_or("Missing exit QA stage")?;
    let path = args.iter().position(|arg| arg == "--exit-qa-fixture").and_then(|i| args.get(i+1)).ok_or("Missing exit QA fixture")?;
    let text = std::fs::read_to_string(path).map_err(|error| error.to_string())?;
    let fixture: serde_json::Value = serde_json::from_str(&text).map_err(|error| error.to_string())?;
    Ok(serde_json::json!({"stage":stage,"fixture":fixture}))
}

#[tauri::command]
fn desktop_exit_qa_report(report: serde_json::Value) -> Result<(), String> {
    let args: Vec<String> = std::env::args().collect();
    let path = args.iter().position(|arg| arg == "--exit-qa-report").and_then(|i| args.get(i+1)).ok_or("Exit QA is disabled")?;
    std::fs::write(path, serde_json::to_vec_pretty(&report).map_err(|error| error.to_string())?).map_err(|error| error.to_string())
}

#[tauri::command]
fn desktop_smoke_fixture() -> Result<Option<serde_json::Value>, String> {
    let args: Vec<String> = std::env::args().collect();
    if !args.iter().any(|arg| arg == "--smoke-report") { return Err("Smoke mode is disabled".into()); }
    let Some(index) = args.iter().position(|arg| arg == "--smoke-fixture") else { return Ok(None); };
    let path = args.get(index + 1).ok_or("Missing smoke fixture path")?;
    let text = std::fs::read_to_string(path).map_err(|error| error.to_string())?;
    serde_json::from_str(&text).map(Some).map_err(|error| error.to_string())
}

#[tauri::command]
fn desktop_smoke_minimize(app: tauri::AppHandle) -> Result<bool, String> {
    if !std::env::args().any(|arg| arg == "--smoke-report") { return Err("Smoke mode is disabled".into()); }
    let window = app.get_webview_window("main").ok_or("Main window missing")?;
    window.minimize().map_err(|error| error.to_string())?;
    let minimized = window.is_minimized().map_err(|error| error.to_string())?;
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_secs(310));
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    });
    Ok(minimized)
}

#[tauri::command]
fn desktop_smoke_report(app: tauri::AppHandle, report: serde_json::Value) -> Result<(), String> {
    let args: Vec<String> = std::env::args().collect();
    let index = args.iter().position(|arg| arg == "--smoke-report").ok_or("Smoke mode is disabled")?;
    let path = args.get(index + 1).ok_or("Missing smoke report path")?;
    std::fs::write(path, serde_json::to_vec_pretty(&report).map_err(|e| e.to_string())?)
        .map_err(|e| e.to_string())?;
    app.exit(if report["ok"].as_bool() == Some(true) { 0 } else { 1 });
    Ok(())
}
