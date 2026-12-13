/// Magic header identifier (`"MAES"` in ASCII) for shared GPU capture frames.
pub const SHARED_FRAME_MAGIC: u32 = 0x4D41_4553;

/// Bitflag indicating the captured window is currently minimized (showing last snapshot).
pub const FLAG_MINIMIZED: u32 = 1;

/// Default maximum width for wing-card downscaled shared textures.
pub const DEFAULT_MAX_CAPTURE_WIDTH: u32 = 480;

/// Default maximum height for wing-card downscaled shared textures.
pub const DEFAULT_MAX_CAPTURE_HEIGHT: u32 = 270;

/// Fixed byte length of a serialized `SharedFrameHeader` (`u32 + u64 + u32 + u32 + u64 + u32`).
pub const SHARED_FRAME_HEADER_SIZE: usize = 32;

/// Binary metadata header prepended to `CoreWebView2SharedBuffer` pixel payloads.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct SharedFrameHeader {
    pub magic: u32,
    pub hwnd: u64,
    pub width: u32,
    pub height: u32,
    pub timestamp_ms: u64,
    pub flags: u32,
}

impl SharedFrameHeader {
    /// Creates a header stamped with `SHARED_FRAME_MAGIC`.
    pub fn new(hwnd: u64, width: u32, height: u32, timestamp_ms: u64, flags: u32) -> Self {
        Self {
            magic: SHARED_FRAME_MAGIC,
            hwnd,
            width,
            height,
            timestamp_ms,
            flags,
        }
    }

    /// Returns `true` if `FLAG_MINIMIZED` is set.
    pub fn is_minimized(&self) -> bool {
        (self.flags & FLAG_MINIMIZED) != 0
    }

    /// Serializes the header to a little-endian 32-byte array.
    pub fn to_bytes(&self) -> [u8; SHARED_FRAME_HEADER_SIZE] {
        let mut buf = [0u8; SHARED_FRAME_HEADER_SIZE];
        buf[0..4].copy_from_slice(&self.magic.to_le_bytes());
        buf[4..12].copy_from_slice(&self.hwnd.to_le_bytes());
        buf[12..16].copy_from_slice(&self.width.to_le_bytes());
        buf[16..20].copy_from_slice(&self.height.to_le_bytes());
        buf[20..28].copy_from_slice(&self.timestamp_ms.to_le_bytes());
        buf[28..32].copy_from_slice(&self.flags.to_le_bytes());
        buf
    }

    /// Deserializes a header from the leading 32 little-endian bytes of `bytes`.
    pub fn from_bytes(bytes: &[u8]) -> Option<Self> {
        if bytes.len() < SHARED_FRAME_HEADER_SIZE {
            return None;
        }

        Some(Self {
            magic: u32::from_le_bytes([bytes[0], bytes[1], bytes[2], bytes[3]]),
            hwnd: u64::from_le_bytes([
                bytes[4], bytes[5], bytes[6], bytes[7], bytes[8], bytes[9], bytes[10], bytes[11],
            ]),
            width: u32::from_le_bytes([bytes[12], bytes[13], bytes[14], bytes[15]]),
            height: u32::from_le_bytes([bytes[16], bytes[17], bytes[18], bytes[19]]),
            timestamp_ms: u64::from_le_bytes([
                bytes[20], bytes[21], bytes[22], bytes[23], bytes[24], bytes[25], bytes[26],
                bytes[27],
            ]),
            flags: u32::from_le_bytes([bytes[28], bytes[29], bytes[30], bytes[31]]),
        })
    }
}

/// Computes target `(width, height)` fitting inside `(max_w, max_h)` while preserving
/// source aspect ratio and avoiding upscaling smaller windows.
pub fn compute_downscale_size(src_w: u32, src_h: u32, max_w: u32, max_h: u32) -> (u32, u32) {
    if src_w == 0 || src_h == 0 || max_w == 0 || max_h == 0 {
        return (0, 0);
    }

    if src_w <= max_w && src_h <= max_h {
        return (src_w, src_h);
    }

    let sw = src_w as u64;
    let sh = src_h as u64;
    let mw = max_w as u64;
    let mh = max_h as u64;

    if sw * mh >= mw * sh {
        let dst_h = ((sh * mw + sw / 2) / sw).clamp(1, mh) as u32;
        (max_w, dst_h)
    } else {
        let dst_w = ((sw * mh + sh / 2) / sh).clamp(1, mw) as u32;
        (dst_w, max_h)
    }
}

/// Convenience wrapper using Maestro's default `480x270` wing-card capture budget.
pub fn compute_default_downscale_size(src_w: u32, src_h: u32) -> (u32, u32) {
    compute_downscale_size(
        src_w,
        src_h,
        DEFAULT_MAX_CAPTURE_WIDTH,
        DEFAULT_MAX_CAPTURE_HEIGHT,
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn shared_frame_header_round_trip_preserves_all_fields() {
        let header = SharedFrameHeader::new(0xDEAD_BEEF_CAFE_BABE, 480, 270, 1_734_000_123_456, FLAG_MINIMIZED);
        assert!(header.is_minimized());

        let bytes = header.to_bytes();
        assert_eq!(bytes.len(), SHARED_FRAME_HEADER_SIZE);

        let decoded = SharedFrameHeader::from_bytes(&bytes).expect("valid header bytes");
        assert_eq!(decoded, header);
    }

    #[test]
    fn shared_frame_header_parses_prefix_of_frame_buffer_and_rejects_short_slices() {
        assert_eq!(SharedFrameHeader::from_bytes(&[]), None);
        assert_eq!(SharedFrameHeader::from_bytes(&[0u8; 31]), None);

        let header = SharedFrameHeader::new(42, 320, 180, 999, 0);
        assert!(!header.is_minimized());

        let mut buffer = Vec::from(header.to_bytes());
        buffer.extend_from_slice(&[255u8; 64]);
        assert_eq!(SharedFrameHeader::from_bytes(&buffer), Some(header));
    }

    #[test]
    fn downscale_preserves_aspect_ratio_within_480x270() {
        assert_eq!(compute_default_downscale_size(1920, 1080), (480, 270));
        assert_eq!(compute_default_downscale_size(2560, 1440), (480, 270));
        assert_eq!(compute_default_downscale_size(1920, 1200), (432, 270));
        assert_eq!(compute_default_downscale_size(1080, 1920), (152, 270));
        assert_eq!(compute_default_downscale_size(320, 200), (320, 200));
    }

    #[test]
    fn downscale_handles_zero_and_extreme_dimensions() {
        assert_eq!(compute_downscale_size(0, 1080, 480, 270), (0, 0));
        assert_eq!(compute_downscale_size(1920, 0, 480, 270), (0, 0));
        assert_eq!(compute_downscale_size(1920, 1080, 0, 270), (0, 0));
        assert_eq!(compute_downscale_size(1920, 1080, 480, 0), (0, 0));
        assert_eq!(compute_downscale_size(10_000, 1, 480, 270), (480, 1));
    }
}
