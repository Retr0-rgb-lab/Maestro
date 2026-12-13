pub mod arbiter;
pub mod capture_protocol;
pub mod window_filter;

pub use arbiter::{
    decide_click_through, ClickThroughArbiter, UiMode, DEFAULT_THROTTLE_MS, MAX_THROTTLE_MS,
    MIN_THROTTLE_MS,
};
pub use capture_protocol::{
    compute_default_downscale_size, compute_downscale_size, SharedFrameHeader,
    DEFAULT_MAX_CAPTURE_HEIGHT, DEFAULT_MAX_CAPTURE_WIDTH, FLAG_MINIMIZED,
    SHARED_FRAME_HEADER_SIZE, SHARED_FRAME_MAGIC,
};
pub use window_filter::{filter_and_sort_windows, should_include_window, WindowCandidate};
