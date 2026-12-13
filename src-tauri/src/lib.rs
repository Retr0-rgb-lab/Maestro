mod win32_orchestrator;

use maestro_core::ClickThroughArbiter;
use std::sync::Mutex;
use std::time::Instant;
use win32_orchestrator::NativeWindowInfo;

struct AppState {
    arbiter: Mutex<ClickThroughArbiter>,
    started_at: Instant,
}

impl Default for AppState {
    fn default() -> Self {
        Self {
            arbiter: Mutex::new(ClickThroughArbiter::default()),
            started_at: Instant::now(),
        }
    }
}

#[tauri::command]
fn list_windows() -> Result<Vec<NativeWindowInfo>, String> {
    win32_orchestrator::list_windows()
}

#[tauri::command]
fn promote_window(hwnd: isize) -> Result<bool, String> {
    win32_orchestrator::promote_window(hwnd)
}

#[tauri::command]
fn set_click_through(
    window: tauri::WebviewWindow,
    state: tauri::State<'_, AppState>,
    ignore: bool,
) -> Result<(), String> {
    let now_ms = state.started_at.elapsed().as_millis() as u64;
    let should_apply = {
        let mut arbiter = state
            .arbiter
            .lock()
            .map_err(|_| "ClickThroughArbiter mutex poisoned".to_string())?;
        arbiter.should_emit(ignore, now_ms)
    };

    if should_apply {
        window
            .set_ignore_cursor_events(ignore)
            .map_err(|e| format!("Failed to update ignore cursor events: {e}"))?;
    }

    Ok(())
}

#[tauri::command]
fn inject_legacy_pointer(action: String, x_norm: f64, y_norm: f64) -> Result<(), String> {
    win32_orchestrator::inject_legacy_pointer(&action, x_norm, y_norm)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(AppState::default())
        .invoke_handler(tauri::generate_handler![
            list_windows,
            promote_window,
            set_click_through,
            inject_legacy_pointer
        ])
        .run(tauri::generate_context!())
        .expect("error while running Maestro Tauri application");
}
