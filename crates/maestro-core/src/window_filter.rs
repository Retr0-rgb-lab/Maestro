use std::cmp::Ordering;

/// Known Windows desktop/shell host window titles that must never appear as spatial cards.
const EXCLUDED_TITLES: &[&str] = &[
    "program manager",
    "windows input experience",
    "maestro",
];

/// Candidate native window collected from OS window enumeration.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WindowCandidate {
    pub hwnd: isize,
    pub title: String,
    pub process_name: String,
    pub cloaked: bool,
    pub visible: bool,
    pub tool_window: bool,
    pub minimized: bool,
    pub width: i32,
    pub height: i32,
}

/// Returns `true` if the window represents a real user application eligible for 3D card capture.
///
/// Filters out:
/// - DWM-cloaked ghost/suspended UWP windows (`DWMWA_CLOAKED`)
/// - Non-visible windows
/// - Extended tool windows (`WS_EX_TOOLWINDOW`)
/// - Zero-size helper windows (when not minimized)
/// - Untitled windows and known shell hosts (`Program Manager`, `Windows Input Experience`, `Maestro`)
pub fn should_include_window(candidate: &WindowCandidate) -> bool {
    if candidate.cloaked || !candidate.visible || candidate.tool_window {
        return false;
    }

    if !candidate.minimized && (candidate.width <= 0 || candidate.height <= 0) {
        return false;
    }

    let trimmed_title = candidate.title.trim();
    if trimmed_title.is_empty() {
        return false;
    }

    let title_lower = trimmed_title.to_ascii_lowercase();
    if EXCLUDED_TITLES.iter().any(|&host| title_lower == host) {
        return false;
    }

    let proc_lower = candidate.process_name.trim().to_ascii_lowercase();
    if proc_lower == "maestro" || proc_lower == "maestro.exe" {
        return false;
    }

    true
}

/// Filters eligible windows and sorts them deterministically:
/// active (non-minimized) windows first, then case-insensitive title, then `hwnd`.
pub fn filter_and_sort_windows(candidates: &[WindowCandidate]) -> Vec<WindowCandidate> {
    let mut filtered: Vec<WindowCandidate> = candidates
        .iter()
        .filter(|candidate| should_include_window(candidate))
        .cloned()
        .collect();

    filtered.sort_by(|a, b| {
        a.minimized
            .cmp(&b.minimized)
            .then_with(|| {
                a.title
                    .to_ascii_lowercase()
                    .cmp(&b.title.to_ascii_lowercase())
            })
            .then_with(|| a.title.cmp(&b.title))
            .then_with(|| {
                if a.hwnd < b.hwnd {
                    Ordering::Less
                } else if a.hwnd > b.hwnd {
                    Ordering::Greater
                } else {
                    Ordering::Equal
                }
            })
    });

    filtered
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_window(hwnd: isize, title: &str, process_name: &str) -> WindowCandidate {
        WindowCandidate {
            hwnd,
            title: title.to_string(),
            process_name: process_name.to_string(),
            cloaked: false,
            visible: true,
            tool_window: false,
            minimized: false,
            width: 1280,
            height: 720,
        }
    }

    #[test]
    fn includes_standard_visible_application_window() {
        let vscode = sample_window(101, "Maestro - Visual Studio Code", "Code.exe");
        assert!(should_include_window(&vscode));
    }

    #[test]
    fn excludes_cloaked_invisible_tool_and_zero_size_windows() {
        let mut cloaked = sample_window(1, "Settings", "SystemSettings.exe");
        cloaked.cloaked = true;
        assert!(!should_include_window(&cloaked));

        let mut hidden = sample_window(2, "Background", "app.exe");
        hidden.visible = false;
        assert!(!should_include_window(&hidden));

        let mut tool = sample_window(3, "Floating Palette", "app.exe");
        tool.tool_window = true;
        assert!(!should_include_window(&tool));

        let mut zero_w = sample_window(4, "Helper", "helper.exe");
        zero_w.width = 0;
        assert!(!should_include_window(&zero_w));

        let mut zero_h = sample_window(5, "Helper", "helper.exe");
        zero_h.height = -10;
        assert!(!should_include_window(&zero_h));
    }

    #[test]
    fn preserves_minimized_real_windows_for_snapshot_cards() {
        let mut minimized = sample_window(10, "Terminal", "WindowsTerminal.exe");
        minimized.minimized = true;
        minimized.width = 0;
        minimized.height = 0;
        assert!(should_include_window(&minimized));
    }

    #[test]
    fn excludes_known_shell_hosts_and_empty_titles() {
        assert!(!should_include_window(&sample_window(
            1,
            "Program Manager",
            "explorer.exe"
        )));
        assert!(!should_include_window(&sample_window(
            2,
            "Windows Input Experience",
            "TextInputHost.exe"
        )));
        assert!(!should_include_window(&sample_window(
            3,
            "Maestro",
            "maestro.exe"
        )));
        assert!(!should_include_window(&sample_window(
            4,
            "Custom Overlay",
            "Maestro.exe"
        )));
        assert!(!should_include_window(&sample_window(
            5,
            "   ",
            "ghost.exe"
        )));

        // Regular File Explorer windows must still be included
        assert!(should_include_window(&sample_window(
            6,
            "Projects - File Explorer",
            "explorer.exe"
        )));
    }

    #[test]
    fn filter_and_sort_orders_active_before_minimized_then_by_title() {
        let mut min_alpha = sample_window(20, "Alpha Notes", "notes.exe");
        min_alpha.minimized = true;

        let active_zeta = sample_window(30, "Zeta Browser", "chrome.exe");
        let active_beta = sample_window(10, "beta Terminal", "wt.exe");
        let mut cloaked = sample_window(40, "Cloaked Calc", "calc.exe");
        cloaked.cloaked = true;

        let result = filter_and_sort_windows(&[min_alpha, active_zeta, cloaked, active_beta]);
        let titles: Vec<&str> = result.iter().map(|w| w.title.as_str()).collect();
        assert_eq!(titles, vec!["beta Terminal", "Zeta Browser", "Alpha Notes"]);
    }
}
