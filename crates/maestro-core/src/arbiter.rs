/// Default throttle window (in milliseconds) for `setIgnoreCursorEvents` updates.
pub const DEFAULT_THROTTLE_MS: u64 = 65;

/// Minimum allowed throttle window (in milliseconds) to prevent DWM composition tree thrashing.
pub const MIN_THROTTLE_MS: u64 = 50;

/// Maximum allowed throttle window (in milliseconds) to keep interactive wake pills responsive.
pub const MAX_THROTTLE_MS: u64 = 100;

/// Spatial shell UI scene modes matching `UISceneState` in `src/core/types.ts`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum UiMode {
    SleepDormant,
    PassThroughFocus,
    StageShell,
    CardDragStage,
    OrbitOverview,
    RadialCommand,
    WidgetDial,
    LegacyPointerOverlay,
}

/// Determines whether the transparent overlay window should ignore cursor events (`true` = pass-through
/// to underlying Windows apps, `false` = capture cursor events inside Maestro).
pub fn decide_click_through(ui_mode: UiMode, hovering_interactive_ui: bool) -> bool {
    match ui_mode {
        UiMode::SleepDormant | UiMode::PassThroughFocus | UiMode::LegacyPointerOverlay => {
            !hovering_interactive_ui
        }
        UiMode::StageShell
        | UiMode::CardDragStage
        | UiMode::OrbitOverview
        | UiMode::RadialCommand
        | UiMode::WidgetDial => false,
    }
}

/// Enforces 50-100ms throttling and state deduplication for Win32 `setIgnoreCursorEvents`
/// transitions so DWM composition trees do not rebuild on every `mousemove`.
#[derive(Debug, Clone)]
pub struct ClickThroughArbiter {
    throttle_ms: u64,
    last_emitted: Option<bool>,
    last_emit_ms: Option<u64>,
}

impl Default for ClickThroughArbiter {
    fn default() -> Self {
        Self::new(DEFAULT_THROTTLE_MS)
    }
}

impl ClickThroughArbiter {
    /// Creates a new arbiter, clamping `throttle_ms` to the safe `[50, 100]` ms band.
    pub fn new(throttle_ms: u64) -> Self {
        Self {
            throttle_ms: throttle_ms.clamp(MIN_THROTTLE_MS, MAX_THROTTLE_MS),
            last_emitted: None,
            last_emit_ms: None,
        }
    }

    /// Returns the configured throttle interval in milliseconds.
    pub fn throttle_ms(&self) -> u64 {
        self.throttle_ms
    }

    /// Returns the last emitted click-through state, if any.
    pub fn current_state(&self) -> Option<bool> {
        self.last_emitted
    }

    /// Clears recorded state so the next decision emits immediately.
    pub fn reset(&mut self) {
        self.last_emitted = None;
        self.last_emit_ms = None;
    }

    /// Returns `true` if `desired` differs from the last emitted value AND enough time
    /// (`>= throttle_ms`) has elapsed since the previous emission.
    pub fn should_emit(&mut self, desired: bool, now_ms: u64) -> bool {
        if self.last_emitted == Some(desired) {
            return false;
        }

        if let Some(prev_ms) = self.last_emit_ms {
            if now_ms.saturating_sub(prev_ms) < self.throttle_ms {
                return false;
            }
        }

        self.last_emitted = Some(desired);
        self.last_emit_ms = Some(now_ms);
        true
    }

    /// Convenience helper combining `decide_click_through` and `should_emit`.
    pub fn evaluate(
        &mut self,
        ui_mode: UiMode,
        hovering_interactive_ui: bool,
        now_ms: u64,
    ) -> Option<bool> {
        let desired = decide_click_through(ui_mode, hovering_interactive_ui);
        if self.should_emit(desired, now_ms) {
            Some(desired)
        } else {
            None
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn default_throttle_is_65ms_and_clamps_to_50_100_band() {
        let default_arbiter = ClickThroughArbiter::default();
        assert_eq!(default_arbiter.throttle_ms(), 65);

        let too_low = ClickThroughArbiter::new(10);
        assert_eq!(too_low.throttle_ms(), 50);

        let too_high = ClickThroughArbiter::new(250);
        assert_eq!(too_high.throttle_ms(), 100);

        let exact = ClickThroughArbiter::new(80);
        assert_eq!(exact.throttle_ms(), 80);
    }

    #[test]
    fn decide_click_through_matches_scene_modes() {
        assert!(decide_click_through(UiMode::PassThroughFocus, false));
        assert!(!decide_click_through(UiMode::PassThroughFocus, true));

        assert!(decide_click_through(UiMode::SleepDormant, false));
        assert!(!decide_click_through(UiMode::SleepDormant, true));

        assert!(decide_click_through(UiMode::LegacyPointerOverlay, false));
        assert!(!decide_click_through(UiMode::LegacyPointerOverlay, true));

        for active_mode in [
            UiMode::StageShell,
            UiMode::CardDragStage,
            UiMode::OrbitOverview,
            UiMode::RadialCommand,
            UiMode::WidgetDial,
        ] {
            assert!(!decide_click_through(active_mode, false));
            assert!(!decide_click_through(active_mode, true));
        }
    }

    #[test]
    fn deduplicates_identical_states_even_after_throttle_window() {
        let mut arbiter = ClickThroughArbiter::default();
        assert!(arbiter.should_emit(true, 0));
        assert_eq!(arbiter.current_state(), Some(true));

        assert!(!arbiter.should_emit(true, 10));
        assert!(!arbiter.should_emit(true, 1000));
        assert_eq!(arbiter.current_state(), Some(true));
    }

    #[test]
    fn enforces_throttle_window_and_allows_transition_after_expiry() {
        let mut arbiter = ClickThroughArbiter::new(65);
        assert!(arbiter.should_emit(true, 100));

        // Rapid flip inside 65ms window is suppressed and does not overwrite last_emitted
        assert!(!arbiter.should_emit(false, 120));
        assert!(!arbiter.should_emit(false, 164));
        assert_eq!(arbiter.current_state(), Some(true));

        // Exactly at 65ms boundary, the transition is permitted
        assert!(arbiter.should_emit(false, 165));
        assert_eq!(arbiter.current_state(), Some(false));

        // Subsequent flip is again throttled for 65ms from 165ms
        assert!(!arbiter.should_emit(true, 229));
        assert!(arbiter.should_emit(true, 230));
    }

    #[test]
    fn evaluate_combines_mode_decision_and_throttling() {
        let mut arbiter = ClickThroughArbiter::new(50);

        assert_eq!(
            arbiter.evaluate(UiMode::PassThroughFocus, false, 0),
            Some(true)
        );
        // Same effective outcome -> deduplicated (does not refresh last_emit_ms)
        assert_eq!(arbiter.evaluate(UiMode::SleepDormant, false, 15), None);
        // Hovering interactive HUD pill inside 50ms throttle window from t=0 -> suppressed
        assert_eq!(
            arbiter.evaluate(UiMode::PassThroughFocus, true, 30),
            None
        );
        // After 50ms from t=0 -> emits false to capture click on pill
        assert_eq!(
            arbiter.evaluate(UiMode::PassThroughFocus, true, 50),
            Some(false)
        );
    }

    #[test]
    fn reset_clears_previous_state_and_timestamp() {
        let mut arbiter = ClickThroughArbiter::new(100);
        assert!(arbiter.should_emit(false, 500));
        arbiter.reset();
        assert_eq!(arbiter.current_state(), None);
        assert!(arbiter.should_emit(false, 501));
    }
}
