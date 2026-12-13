use maestro_core::{
    compute_default_downscale_size, filter_and_sort_windows, SharedFrameHeader, WindowCandidate,
    FLAG_MINIMIZED,
};
use serde::{Deserialize, Serialize};

/// Matches `NativeWindowInfo` in `src/core/types.ts`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct WindowRect {
    pub x: i32,
    pub y: i32,
    pub width: i32,
    pub height: i32,
}

/// Matches `NativeWindowInfo` in `src/core/types.ts`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct NativeWindowInfo {
    pub hwnd: isize,
    pub title: String,
    pub process_name: String,
    pub minimized: bool,
    pub rect: WindowRect,
}

/// Helper that pairs a captured window candidate with downscaled `480x270` shared-buffer header metadata.
pub fn build_capture_header(window: &NativeWindowInfo, timestamp_ms: u64) -> SharedFrameHeader {
    let (target_w, target_h) = compute_default_downscale_size(
        window.rect.width.max(0) as u32,
        window.rect.height.max(0) as u32,
    );
    let flags = if window.minimized { FLAG_MINIMIZED } else { 0 };
    SharedFrameHeader::new(window.hwnd as u64, target_w, target_h, timestamp_ms, flags)
}

#[cfg(target_os = "windows")]
mod platform {
    use super::*;
    use enigo::{Button, Coordinate, Direction, Enigo, Mouse, Settings};
    use std::collections::HashMap;
    use std::ffi::c_void;
    use std::path::Path;
    use windows::core::PWSTR;
    use windows::Win32::Foundation::{CloseHandle, BOOL, HWND, LPARAM, RECT, TRUE};
    use windows::Win32::Graphics::Dwm::{DwmGetWindowAttribute, DWMWA_CLOAKED};
    use windows::Win32::System::Threading::{
        OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_FORMAT,
        PROCESS_QUERY_LIMITED_INFORMATION,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        BringWindowToTop, EnumWindows, GetWindowLongW, GetWindowRect, GetWindowTextLengthW,
        GetWindowTextW, GetWindowThreadProcessId, IsIconic, IsWindow, IsWindowVisible,
        SetForegroundWindow, SetWindowPos, ShowWindow, GWL_EXSTYLE, HWND_TOP, SWP_NOMOVE,
        SWP_NOSIZE, SWP_SHOWWINDOW, SW_RESTORE, SW_SHOW, WS_EX_TOOLWINDOW,
    };

    struct CollectedWindow {
        candidate: WindowCandidate,
        x: i32,
        y: i32,
    }

    fn is_window_cloaked(hwnd: HWND) -> bool {
        let mut cloaked: u32 = 0;
        let hr = unsafe {
            DwmGetWindowAttribute(
                hwnd,
                DWMWA_CLOAKED,
                &mut cloaked as *mut u32 as *mut c_void,
                std::mem::size_of::<u32>() as u32,
            )
        };
        hr.is_ok() && cloaked != 0
    }

    fn read_window_title(hwnd: HWND) -> String {
        let len = unsafe { GetWindowTextLengthW(hwnd) };
        if len <= 0 {
            return String::new();
        }
        let mut buf = vec![0u16; (len as usize) + 1];
        let written = unsafe { GetWindowTextW(hwnd, &mut buf) };
        if written <= 0 {
            return String::new();
        }
        String::from_utf16_lossy(&buf[..written as usize])
    }

    fn read_process_name(hwnd: HWND) -> String {
        let mut pid: u32 = 0;
        unsafe {
            GetWindowThreadProcessId(hwnd, Some(&mut pid));
        }
        if pid == 0 {
            return String::new();
        }

        let Ok(handle) = (unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) })
        else {
            return String::new();
        };

        let mut buf = vec![0u16; 260];
        let mut len = buf.len() as u32;
        let ok = unsafe {
            QueryFullProcessImageNameW(
                handle,
                PROCESS_NAME_FORMAT(0),
                PWSTR(buf.as_mut_ptr()),
                &mut len,
            )
        };
        unsafe {
            let _ = CloseHandle(handle);
        }

        if ok.is_err() || len == 0 {
            return String::new();
        }

        let full_path = String::from_utf16_lossy(&buf[..len as usize]);
        Path::new(&full_path)
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or(&full_path)
            .to_string()
    }

    unsafe extern "system" fn enum_windows_proc(hwnd: HWND, lparam: LPARAM) -> BOOL {
        let collected = &mut *(lparam.0 as *mut Vec<CollectedWindow>);

        let visible = IsWindowVisible(hwnd).as_bool();
        let title = read_window_title(hwnd);
        let ex_style = GetWindowLongW(hwnd, GWL_EXSTYLE) as u32;
        let tool_window = (ex_style & WS_EX_TOOLWINDOW.0) != 0;
        let minimized = IsIconic(hwnd).as_bool();
        let cloaked = is_window_cloaked(hwnd);

        let mut rect = RECT::default();
        let (x, y, width, height) = if GetWindowRect(hwnd, &mut rect).is_ok() {
            (
                rect.left,
                rect.top,
                rect.right - rect.left,
                rect.bottom - rect.top,
            )
        } else {
            (0, 0, 0, 0)
        };

        let process_name = if visible && !cloaked && !tool_window && !title.trim().is_empty() {
            read_process_name(hwnd)
        } else {
            String::new()
        };

        collected.push(CollectedWindow {
            candidate: WindowCandidate {
                hwnd: hwnd.0 as isize,
                title,
                process_name,
                cloaked,
                visible,
                tool_window,
                minimized,
                width,
                height,
            },
            x,
            y,
        });

        TRUE
    }

    pub fn list_windows() -> Result<Vec<NativeWindowInfo>, String> {
        let mut raw: Vec<CollectedWindow> = Vec::new();
        unsafe {
            EnumWindows(
                Some(enum_windows_proc),
                LPARAM(&mut raw as *mut Vec<CollectedWindow> as isize),
            )
            .map_err(|e| format!("EnumWindows failed: {e}"))?;
        }

        let mut origins: HashMap<isize, (i32, i32)> = HashMap::with_capacity(raw.len());
        let mut candidates: Vec<WindowCandidate> = Vec::with_capacity(raw.len());
        for entry in raw {
            origins.insert(entry.candidate.hwnd, (entry.x, entry.y));
            candidates.push(entry.candidate);
        }

        let filtered = filter_and_sort_windows(&candidates);
        Ok(filtered
            .into_iter()
            .map(|c| {
                let (x, y) = origins.get(&c.hwnd).copied().unwrap_or((0, 0));
                NativeWindowInfo {
                    hwnd: c.hwnd,
                    title: c.title,
                    process_name: c.process_name,
                    minimized: c.minimized,
                    rect: WindowRect {
                        x,
                        y,
                        width: c.width,
                        height: c.height,
                    },
                }
            })
            .collect())
    }

    pub fn promote_window(hwnd: isize) -> Result<bool, String> {
        let target = HWND(hwnd as *mut c_void);
        if !unsafe { IsWindow(target).as_bool() } {
            return Ok(false);
        }

        unsafe {
            if IsIconic(target).as_bool() {
                let _ = ShowWindow(target, SW_RESTORE);
            } else {
                let _ = ShowWindow(target, SW_SHOW);
            }

            let _ = SetWindowPos(
                target,
                HWND_TOP,
                0,
                0,
                0,
                0,
                SWP_NOMOVE | SWP_NOSIZE | SWP_SHOWWINDOW,
            );
            let _ = BringWindowToTop(target);
            Ok(SetForegroundWindow(target).as_bool())
        }
    }

    pub fn inject_legacy_pointer(action: &str, x_norm: f64, y_norm: f64) -> Result<(), String> {
        let mut enigo = Enigo::new(&Settings::default())
            .map_err(|e| format!("Failed to initialize enigo: {e}"))?;
        let (width, height) = enigo
            .main_display()
            .map_err(|e| format!("Failed to query primary display size: {e}"))?;

        let x_px = (x_norm.clamp(0.0, 1.0) * (width.saturating_sub(1) as f64)).round() as i32;
        let y_px = (y_norm.clamp(0.0, 1.0) * (height.saturating_sub(1) as f64)).round() as i32;

        enigo
            .move_mouse(x_px, y_px, Coordinate::Abs)
            .map_err(|e| format!("enigo move_mouse failed: {e}"))?;

        match action {
            "move" => Ok(()),
            "left_down" => enigo
                .button(Button::Left, Direction::Press)
                .map_err(|e| format!("enigo left_down failed: {e}")),
            "left_up" => enigo
                .button(Button::Left, Direction::Release)
                .map_err(|e| format!("enigo left_up failed: {e}")),
            "right_click" => enigo
                .button(Button::Right, Direction::Click)
                .map_err(|e| format!("enigo right_click failed: {e}")),
            other => Err(format!("Unsupported legacy pointer action: {other}")),
        }
    }
}

#[cfg(not(target_os = "windows"))]
mod platform {
    use super::*;

    pub fn list_windows() -> Result<Vec<NativeWindowInfo>, String> {
        let candidates: Vec<WindowCandidate> = Vec::new();
        let filtered = filter_and_sort_windows(&candidates);
        Ok(filtered
            .into_iter()
            .map(|c| NativeWindowInfo {
                hwnd: c.hwnd,
                title: c.title,
                process_name: c.process_name,
                minimized: c.minimized,
                rect: WindowRect {
                    x: 0,
                    y: 0,
                    width: c.width,
                    height: c.height,
                },
            })
            .collect())
    }

    pub fn promote_window(_hwnd: isize) -> Result<bool, String> {
        Ok(false)
    }

    pub fn inject_legacy_pointer(action: &str, x_norm: f64, y_norm: f64) -> Result<(), String> {
        let _ = (x_norm.clamp(0.0, 1.0), y_norm.clamp(0.0, 1.0));
        match action {
            "move" | "left_down" | "left_up" | "right_click" => Ok(()),
            other => Err(format!("Unsupported legacy pointer action: {other}")),
        }
    }
}

pub use platform::{inject_legacy_pointer, list_windows, promote_window};
