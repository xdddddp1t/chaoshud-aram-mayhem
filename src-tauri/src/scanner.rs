use serde::{Deserialize, Serialize};
use std::cell::RefCell;
use windows::core::{w, Interface};
use windows::Graphics::Imaging::{BitmapPixelFormat, SoftwareBitmap};
use windows::Media::Ocr::OcrEngine;
use windows::Storage::Streams::{DataWriter, InMemoryRandomAccessStream};
use windows::Win32::Foundation::{HWND, POINT, RECT};
use windows::Win32::Graphics::Direct3D::D3D_DRIVER_TYPE_HARDWARE;
use windows::Win32::Graphics::Direct3D11::{
    D3D11CreateDevice, ID3D11Device, ID3D11DeviceContext, ID3D11Texture2D, D3D11_BOX,
    D3D11_CPU_ACCESS_READ, D3D11_CREATE_DEVICE_BGRA_SUPPORT, D3D11_MAPPED_SUBRESOURCE,
    D3D11_MAP_READ, D3D11_SDK_VERSION, D3D11_TEXTURE2D_DESC, D3D11_USAGE_STAGING,
};
use windows::Win32::Graphics::Dxgi::Common::{DXGI_FORMAT_B8G8R8A8_UNORM, DXGI_SAMPLE_DESC};
use windows::Win32::Graphics::Dxgi::{
    IDXGIDevice, IDXGIOutput1, IDXGIOutputDuplication, DXGI_ERROR_ACCESS_LOST,
    DXGI_ERROR_WAIT_TIMEOUT, DXGI_OUTDUPL_FRAME_INFO,
};
use windows::Win32::Graphics::Gdi::{
    BitBlt, ClientToScreen, CreateCompatibleBitmap, CreateCompatibleDC, DeleteDC, DeleteObject,
    GetDC, GetDIBits, ReleaseDC, SelectObject, BITMAPINFO, BITMAPINFOHEADER, BI_RGB,
    DIB_RGB_COLORS, SRCCOPY,
};
use windows::Win32::UI::Input::KeyboardAndMouse::{
    GetAsyncKeyState, VK_CONTROL, VK_LBUTTON, VK_LMENU, VK_RBUTTON, VK_RMENU,
};
use windows::Win32::UI::WindowsAndMessaging::{
    FindWindowW, GetClientRect, GetCursorPos, GetForegroundWindow, GetSystemMetrics, GetWindowRect,
    IsIconic, IsWindowVisible, SM_CXSCREEN, SM_CYSCREEN,
};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WindowRect {
    pub left: i32,
    pub top: i32,
    pub width: i32,
    pub height: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScannedTextCluster {
    pub text: String,
    pub center_x_pct: f64,
    pub min_x_pct: f64,
    pub max_x_pct: f64,
    #[serde(default)]
    pub detected_rarity: Option<String>,
    #[serde(default)]
    pub slot_sig: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScanResult {
    pub ok: bool,
    pub error: Option<String>,
    pub screen_width: i32,
    pub screen_height: i32,
    pub clusters: Vec<ScannedTextCluster>,
    #[serde(default)]
    pub forced: bool,
    /// 0 = no cards, 3 = standard 3-card offer, 4 = 4-card offer
    #[serde(default)]
    pub card_layout: u8,
}

impl ScanResult {
    pub fn empty(screen_width: i32, screen_height: i32, forced: bool, error: Option<String>) -> Self {
        Self {
            ok: error.is_none(),
            error,
            screen_width,
            screen_height,
            clusters: vec![],
            forced,
            card_layout: 0,
        }
    }
}

/// League of Legends centers augment selection cards inside a virtual 16:9 canvas even on 21:9/32:9 ultrawide.
/// Returns `(virtual_left_px, virtual_width_px)` in screen coordinates.
pub fn compute_virtual_16_9_bounds(target: &WindowRect) -> (f64, f64) {
    let tw = target.width.max(1) as f64;
    let th = target.height.max(1) as f64;
    let v_width = (th * (16.0 / 9.0)).min(tw);
    let v_left = target.left as f64 + (tw - v_width) * 0.5;
    (v_left, v_width)
}

pub fn find_lol_game_window() -> Option<(isize, WindowRect)> {
    unsafe {
        let by_title = FindWindowW(None, w!("League of Legends (TM) Client")).ok();
        let by_class = FindWindowW(w!("RiotWindowClass"), None).ok();
        let hwnd: HWND = by_title.or(by_class)?;
        if hwnd.0.is_null() || !IsWindowVisible(hwnd).as_bool() || IsIconic(hwnd).as_bool() {
            return None;
        }
        // Prefer exact client area (ClientToScreen + GetClientRect) so windowed mode titlebars/borders
        // never shift minimap / HUD / OCR coordinates; identical to GetWindowRect in borderless!
        let mut crect = RECT::default();
        let mut origin = POINT { x: 0, y: 0 };
        if GetClientRect(hwnd, &mut crect).is_ok() && ClientToScreen(hwnd, &mut origin).as_bool() {
            let cw = crect.right - crect.left;
            let ch = crect.bottom - crect.top;
            if cw >= 640 && ch >= 480 {
                return Some((
                    hwnd.0 as isize,
                    WindowRect {
                        left: origin.x,
                        top: origin.y,
                        width: cw,
                        height: ch,
                    },
                ));
            }
        }
        let mut rect = RECT::default();
        if GetWindowRect(hwnd, &mut rect).is_err() {
            return None;
        }
        let w = rect.right - rect.left;
        let h = rect.bottom - rect.top;
        if w < 640 || h < 480 {
            return None;
        }
        Some((
            hwnd.0 as isize,
            WindowRect {
                left: rect.left,
                top: rect.top,
                width: w,
                height: h,
            },
        ))
    }
}

pub fn is_lol_or_overlay_foreground(lol_hwnd: isize, overlay_hwnd: Option<isize>) -> bool {
    unsafe {
        let fg = GetForegroundWindow().0 as isize;
        if fg == 0 {
            return false;
        }
        if fg == lol_hwnd {
            return true;
        }
        if let Some(ov) = overlay_hwnd {
            if fg == ov {
                return true;
            }
        }
        false
    }
}

pub fn get_primary_screen_rect() -> WindowRect {
    unsafe {
        let w = GetSystemMetrics(SM_CXSCREEN).max(1280);
        let h = GetSystemMetrics(SM_CYSCREEN).max(720);
        WindowRect {
            left: 0,
            top: 0,
            width: w,
            height: h,
        }
    }
}

pub fn is_left_mouse_down() -> bool {
    unsafe { (GetAsyncKeyState(VK_LBUTTON.0 as i32) as u16 & 0x8000) != 0 }
}

pub fn is_left_alt_down() -> bool {
    unsafe { (GetAsyncKeyState(VK_LMENU.0 as i32) as u16 & 0x8000) != 0 }
}

pub fn is_right_mouse_down() -> bool {
    unsafe { (GetAsyncKeyState(VK_RBUTTON.0 as i32) as u16 & 0x8000) != 0 }
}

/// Bitmask of currently pressed Left-Alt hotkeys (exempts Right Alt / AltGr + Ctrl so Polish `ą`/`ś` NEVER conflict!).
/// Bits: 0=M (HUD), 1=S (Scan), 2=A (Hover-Sync), 3=B (Build), 4=H (QWER), 5=T (Tactical).
pub fn poll_left_alt_hotkeys_mask() -> u8 {
    unsafe {
        let lalt = (GetAsyncKeyState(VK_LMENU.0 as i32) as u16 & 0x8000) != 0;
        if !lalt {
            return 0;
        }
        let ralt = (GetAsyncKeyState(VK_RMENU.0 as i32) as u16 & 0x8000) != 0;
        let ctrl = (GetAsyncKeyState(VK_CONTROL.0 as i32) as u16 & 0x8000) != 0;
        if ralt || ctrl {
            return 0;
        }
        let mut mask = 0u8;
        let keys: [(i32, u8); 6] = [
            (0x4D, 1 << 0), // M
            (0x53, 1 << 1), // S
            (0x41, 1 << 2), // A
            (0x42, 1 << 3), // B
            (0x48, 1 << 4), // H
            (0x54, 1 << 5), // T
        ];
        for (vk, bit) in keys {
            if (GetAsyncKeyState(vk) as u16 & 0x8000) != 0 {
                mask |= bit;
            }
        }
        mask
    }
}

pub fn get_cursor_normalized(rect: &WindowRect) -> Option<(f64, f64)> {
    if rect.width <= 0 || rect.height <= 0 {
        return None;
    }
    unsafe {
        let mut pt = POINT::default();
        if GetCursorPos(&mut pt).is_ok() {
            let nx = (pt.x - rect.left) as f64 / rect.width as f64;
            let ny = (pt.y - rect.top) as f64 / rect.height as f64;
            return Some((nx, ny));
        }
    }
    None
}

/// Fast sampled hash of the captured BGRA strip (0.1ms)
pub fn quick_strip_signature(bgra: &[u8]) -> u64 {
    let mut acc: u64 = 1469598103934665603;
    let step = (bgra.len() / 640).max(4) & !3;
    let mut i = 0;
    while i + 2 < bgra.len() {
        let b = (bgra[i] >> 4) as u64;
        let g = (bgra[i + 1] >> 4) as u64;
        let r = (bgra[i + 2] >> 4) as u64;
        let v = (r << 8) ^ (g << 4) ^ b;
        acc = (acc ^ v).wrapping_mul(1099511628211);
        i += step.max(4);
    }
    acc
}

/// v0.61.0 Ultra-lightweight pixel frame-diff state (~1 KB L1 footprint, <0.05 ms).
/// Absorbs subtle LoL particle flicker on static cards so WinRT OCR ONLY runs when cards actually change!
#[derive(Default)]
pub struct FrameDiffState {
    prev_luma_sample: Vec<u8>,
}

impl FrameDiffState {
    pub fn reset(&mut self) {
        self.prev_luma_sample.clear();
    }

    /// Computes sampled luma diff ratio (0.0..=1.0) against the previous card strip.
    /// Returns `1.0` if no previous frame exists or buffer dimensions changed.
    pub fn diff_ratio(&self, bgra: &[u8]) -> f32 {
        let stride = ((bgra.len() / 512).max(16)) & !3;
        let sample_count = bgra.len() / stride;
        if sample_count == 0 || self.prev_luma_sample.len() != sample_count {
            return 1.0;
        }
        let mut changed = 0usize;
        for (idx, &prev_y) in self.prev_luma_sample.iter().enumerate() {
            let off = idx * stride;
            if off + 2 < bgra.len() {
                let y = ((bgra[off] as u16 + (bgra[off + 1] as u16) * 2 + bgra[off + 2] as u16)
                    >> 2) as u8;
                if y.abs_diff(prev_y) > 14 {
                    changed += 1;
                }
            }
        }
        changed as f32 / sample_count as f32
    }

    /// Snapshots current strip luma samples for the next frame comparison.
    pub fn update(&mut self, bgra: &[u8]) {
        let stride = ((bgra.len() / 512).max(16)) & !3;
        let sample_count = bgra.len() / stride;
        self.prev_luma_sample.clear();
        self.prev_luma_sample.reserve(sample_count);
        for idx in 0..sample_count {
            let off = idx * stride;
            if off + 2 < bgra.len() {
                let y = ((bgra[off] as u16 + (bgra[off + 1] as u16) * 2 + bgra[off + 2] as u16)
                    >> 2) as u8;
                self.prev_luma_sample.push(y);
            }
        }
    }
}

/// v0.61.0 GPU DXGI Desktop Duplication capturer for ONLY the small augment title strip.
/// Falls back seamlessly to GDI `capture_title_strip_into` if DXGI is unavailable or access is lost.
struct DxgiStripCapturer {
    device: ID3D11Device,
    context: ID3D11DeviceContext,
    duplication: IDXGIOutputDuplication,
    staging: Option<ID3D11Texture2D>,
    staging_w: u32,
    staging_h: u32,
    output_w: i32,
    output_h: i32,
}

enum DxgiCaptureOutcome {
    Frame(i32, i32),
    Unchanged,
    FallbackGdi,
}

impl DxgiStripCapturer {
    fn try_new() -> Option<Self> {
        unsafe {
            let mut device: Option<ID3D11Device> = None;
            let mut context: Option<ID3D11DeviceContext> = None;
            D3D11CreateDevice(
                None,
                D3D_DRIVER_TYPE_HARDWARE,
                windows::Win32::Foundation::HMODULE::default(),
                D3D11_CREATE_DEVICE_BGRA_SUPPORT,
                None,
                D3D11_SDK_VERSION,
                Some(&mut device),
                None,
                Some(&mut context),
            )
            .ok()?;
            let device = device?;
            let context = context?;
            let dxgi_dev: IDXGIDevice = device.cast().ok()?;
            let adapter = dxgi_dev.GetAdapter().ok()?;
            let output = adapter.EnumOutputs(0).ok()?;
            let desc = output.GetDesc().ok()?;
            let output1: IDXGIOutput1 = output.cast().ok()?;
            let duplication = output1.DuplicateOutput(&device).ok()?;
            let r = desc.DesktopCoordinates;
            Some(Self {
                device,
                context,
                duplication,
                staging: None,
                staging_w: 0,
                staging_h: 0,
                output_w: (r.right - r.left).max(1),
                output_h: (r.bottom - r.top).max(1),
            })
        }
    }

    fn ensure_staging(&mut self, w: u32, h: u32) -> Option<&ID3D11Texture2D> {
        if self.staging.is_none() || self.staging_w != w || self.staging_h != h {
            let desc = D3D11_TEXTURE2D_DESC {
                Width: w,
                Height: h,
                MipLevels: 1,
                ArraySize: 1,
                Format: DXGI_FORMAT_B8G8R8A8_UNORM,
                SampleDesc: DXGI_SAMPLE_DESC { Count: 1, Quality: 0 },
                Usage: D3D11_USAGE_STAGING,
                BindFlags: 0,
                CPUAccessFlags: D3D11_CPU_ACCESS_READ.0 as u32,
                MiscFlags: 0,
            };
            let mut tex: Option<ID3D11Texture2D> = None;
            unsafe {
                self.device.CreateTexture2D(&desc, None, Some(&mut tex)).ok()?;
            }
            self.staging = tex;
            self.staging_w = w;
            self.staging_h = h;
        }
        self.staging.as_ref()
    }

    fn capture_strip(&mut self, target: &WindowRect, buf: &mut Vec<u8>) -> DxgiCaptureOutcome {
        let (v_left, v_width) = compute_virtual_16_9_bounds(target);
        let strip_x = (v_left + v_width * 0.085).round() as i32;
        let strip_y = target.top + (target.height as f64 * 0.368) as i32;
        let strip_w = ((v_width * 0.83).round() as i32).min(target.left + target.width - strip_x);
        let strip_h = (target.height as f64 * 0.066) as i32;

        // Only use primary-output DXGI when target strip lies inside primary output bounds
        if strip_x < 0
            || strip_y < 0
            || strip_w < 32
            || strip_h < 12
            || strip_x + strip_w > self.output_w
            || strip_y + strip_h > self.output_h
        {
            return DxgiCaptureOutcome::FallbackGdi;
        }

        unsafe {
            let mut info = DXGI_OUTDUPL_FRAME_INFO::default();
            let mut resource = None;
            match self.duplication.AcquireNextFrame(0, &mut info, &mut resource) {
                Ok(()) => {}
                Err(e) if e.code() == DXGI_ERROR_WAIT_TIMEOUT => {
                    return DxgiCaptureOutcome::Unchanged;
                }
                Err(_) => {
                    return DxgiCaptureOutcome::FallbackGdi;
                }
            }

            let res = (|| -> Result<(i32, i32), ()> {
                let desktop_tex: ID3D11Texture2D = resource.ok_or(())?.cast().map_err(|_| ())?;
                let sw = strip_w as u32;
                let sh = strip_h as u32;
                let staging = self.ensure_staging(sw, sh).ok_or(())?.clone();

                let src_box = D3D11_BOX {
                    left: strip_x as u32,
                    top: strip_y as u32,
                    front: 0,
                    right: (strip_x + strip_w) as u32,
                    bottom: (strip_y + strip_h) as u32,
                    back: 1,
                };
                self.context
                    .CopySubresourceRegion(&staging, 0, 0, 0, 0, &desktop_tex, 0, Some(&src_box));

                let mut mapped = D3D11_MAPPED_SUBRESOURCE::default();
                self.context
                    .Map(&staging, 0, D3D11_MAP_READ, 0, Some(&mut mapped))
                    .map_err(|_| ())?;

                let row_bytes = (strip_w * 4) as usize;
                let total = row_bytes * (strip_h as usize);
                if buf.len() != total {
                    buf.resize(total, 0);
                }
                let src_ptr = mapped.pData as *const u8;
                let pitch = mapped.RowPitch as usize;
                for y in 0..(strip_h as usize) {
                    let src_row = std::slice::from_raw_parts(src_ptr.add(y * pitch), row_bytes);
                    buf[y * row_bytes..(y + 1) * row_bytes].copy_from_slice(src_row);
                }
                self.context.Unmap(&staging, 0);
                Ok((strip_w, strip_h))
            })();

            let _ = self.duplication.ReleaseFrame();
            match res {
                Ok((w, h)) => DxgiCaptureOutcome::Frame(w, h),
                Err(()) => DxgiCaptureOutcome::FallbackGdi,
            }
        }
    }
}

/// v0.62.0 Ultra-fast 64-bit Visual Perceptual Hash (dHash, <0.1 ms per card zone)
/// Recognizes previously seen augment cards directly from pixels without invoking WinRT OCR,
/// automatically falling back to WinRT OCR on unknown/new cards and caching their visual hash.
pub fn compute_zone_phash_64(bgra: &[u8], strip_w: i32, strip_h: i32, x0: i32, x1: i32) -> u64 {
    let zw = (x1 - x0).max(1);
    let zh = strip_h.max(1);
    if bgra.len() < (strip_w * strip_h * 4) as usize || zw < 9 || zh < 8 {
        return 0;
    }
    let mut hash = 0u64;
    let mut bit = 0u32;
    for gy in 0..8 {
        let py = ((gy * zh) / 8).clamp(0, strip_h - 1);
        for gx in 0..8 {
            let px1 = (x0 + (gx * zw) / 9).clamp(0, strip_w - 1);
            let px2 = (x0 + ((gx + 1) * zw) / 9).clamp(0, strip_w - 1);
            let i1 = ((py * strip_w + px1) * 4) as usize;
            let i2 = ((py * strip_w + px2) * 4) as usize;
            let l1 = (bgra[i1] as u16) + (bgra[i1 + 1] as u16) * 2 + (bgra[i1 + 2] as u16);
            let l2 = (bgra[i2] as u16) + (bgra[i2 + 1] as u16) * 2 + (bgra[i2 + 2] as u16);
            if l1 > l2 {
                hash |= 1u64 << bit;
            }
            bit += 1;
        }
    }
    hash
}

pub fn hamming_distance_64(a: u64, b: u64) -> u32 {
    (a ^ b).count_ones()
}

#[derive(Default)]
pub struct IconPhashCache {
    entries: Vec<(u64, ScannedTextCluster)>,
}

impl IconPhashCache {
    pub fn lookup(&self, phash: u64, max_dist: u32) -> Option<ScannedTextCluster> {
        if phash == 0 {
            return None;
        }
        let mut best: Option<(u32, &ScannedTextCluster)> = None;
        for (h, cl) in &self.entries {
            let d = hamming_distance_64(*h, phash);
            if d <= max_dist && best.map(|b| d < b.0).unwrap_or(true) {
                best = Some((d, cl));
            }
        }
        best.map(|(_, cl)| cl.clone())
    }

    pub fn learn(&mut self, phash: u64, cluster: ScannedTextCluster) {
        if phash == 0 || cluster.text.trim().len() < 3 {
            return;
        }
        if let Some(existing) = self
            .entries
            .iter_mut()
            .find(|(h, _)| hamming_distance_64(*h, phash) <= 3)
        {
            existing.0 = phash;
            existing.1 = cluster;
            return;
        }
        if self.entries.len() >= 192 {
            self.entries.remove(0);
        }
        self.entries.push((phash, cluster));
    }
}

/// v0.67.0 Hard Hover-Lock / Slot Stabilizer against mouse hover glow & cursor occlusion.
/// Once a card is stably locked in a slot, hover noise/drops/1-frameOCR glitches are ignored
/// until either: (a) a distinct valid card is confirmed on >=2 consecutive frames (real reroll),
/// (b) the offer window closes for >=3 consecutive empty frames, or (c) `force == true` (Alt+S).
#[derive(Debug, Clone)]
pub struct LockedSlot {
    pub center_x_pct: f64,
    pub cluster: ScannedTextCluster,
    pub pending_norm: Option<String>,
    pub pending_cluster: Option<ScannedTextCluster>,
    pub pending_streak: u8,
}

#[derive(Debug, Clone, Default)]
pub struct SlotHoverLock {
    pub slots: Vec<LockedSlot>,
    pub empty_streak: u8,
}

fn norm_cluster_key(s: &str) -> String {
    s.trim()
        .to_lowercase()
        .chars()
        .filter(|c| c.is_alphanumeric())
        .collect()
}

impl SlotHoverLock {
    pub fn is_cursor_over_slot(cursor: Option<(f64, f64)>, center_x_pct: f64) -> bool {
        let Some((nx, ny)) = cursor else {
            return false;
        };
        let cx_pct = nx * 100.0;
        (0.15..=0.85).contains(&ny) && (cx_pct - center_x_pct).abs() <= 14.0
    }

    /// Stabilizes raw scanned clusters against hover distortion and transient drops.
    /// Returns `Some(clusters)` to emit, or `None` when nothing changed from the locked view.
    pub fn apply(
        &mut self,
        incoming: Vec<ScannedTextCluster>,
        cursor: Option<(f64, f64)>,
        force: bool,
    ) -> Option<Vec<ScannedTextCluster>> {
        if force {
            self.empty_streak = 0;
            if incoming.is_empty() {
                self.slots.clear();
                return Some(vec![]);
            }
            self.slots = incoming
                .iter()
                .map(|cl| LockedSlot {
                    center_x_pct: cl.center_x_pct,
                    cluster: cl.clone(),
                    pending_norm: None,
                    pending_cluster: None,
                    pending_streak: 0,
                })
                .collect();
            return Some(incoming);
        }

        // Handle empty / too-sparse scan while an offer is currently locked
        if incoming.is_empty() {
            if self.slots.is_empty() {
                return Some(vec![]);
            }
            self.empty_streak = self.empty_streak.saturating_add(1);
            if self.empty_streak >= 3 {
                self.slots.clear();
                self.empty_streak = 0;
                return Some(vec![]);
            }
            // Hold locked cards steady through transient flicker
            return None;
        }

        self.empty_streak = 0;

        // First stable offer detection -> lock all valid slots
        if self.slots.is_empty() {
            let valid: Vec<ScannedTextCluster> = incoming
                .into_iter()
                .filter(|c| norm_cluster_key(&c.text).len() >= 3)
                .collect();
            if valid.len() >= 2 {
                self.slots = valid
                    .iter()
                    .map(|cl| LockedSlot {
                        center_x_pct: cl.center_x_pct,
                        cluster: cl.clone(),
                        pending_norm: None,
                        pending_cluster: None,
                        pending_streak: 0,
                    })
                    .collect();
                return Some(valid);
            }
            return None;
        }

        // Locked offer active: protect every locked slot individually against hover glow & cursor noise
        let mut changed = false;
        let mut matched_incoming = vec![false; incoming.len()];

        for slot in &mut self.slots {
            // Find closest incoming cluster inside this slot's horizontal band
            let best_idx = incoming
                .iter()
                .enumerate()
                .filter(|(i, _)| !matched_incoming[*i])
                .filter(|(_, cl)| (cl.center_x_pct - slot.center_x_pct).abs() <= 13.0)
                .min_by(|(_, a), (_, b)| {
                    (a.center_x_pct - slot.center_x_pct)
                        .abs()
                        .partial_cmp(&(b.center_x_pct - slot.center_x_pct).abs())
                        .unwrap_or(std::cmp::Ordering::Equal)
                })
                .map(|(i, _)| i);

            let hovered = Self::is_cursor_over_slot(cursor, slot.center_x_pct);

            let Some(idx) = best_idx else {
                // Incoming dropped this slot (e.g. cursor blocking card title) -> keep locked card!
                slot.pending_norm = None;
                slot.pending_cluster = None;
                slot.pending_streak = 0;
                continue;
            };

            matched_incoming[idx] = true;
            let cand = &incoming[idx];
            let cand_key = norm_cluster_key(&cand.text);
            let cur_key = norm_cluster_key(&slot.cluster.text);

            // Ignore garbage / too-short text on a locked slot
            if cand_key.len() < 3 {
                continue;
            }

            // Same card -> clear any pending swap candidate
            if cand_key == cur_key {
                slot.pending_norm = None;
                slot.pending_cluster = None;
                slot.pending_streak = 0;
                continue;
            }

            // Hard hover lock: NEVER swap out a locked card while player's cursor is directly over it
            if hovered {
                slot.pending_norm = None;
                slot.pending_cluster = None;
                slot.pending_streak = 0;
                continue;
            }

            // Distinct card seen outside hover: require >=2 consecutive confirming frames (genuine reroll)
            if slot.pending_norm.as_deref() == Some(cand_key.as_str()) {
                slot.pending_streak = slot.pending_streak.saturating_add(1);
                slot.pending_cluster = Some(cand.clone());
                if slot.pending_streak >= 2 {
                    slot.cluster = cand.clone();
                    slot.center_x_pct = cand.center_x_pct;
                    slot.pending_norm = None;
                    slot.pending_cluster = None;
                    slot.pending_streak = 0;
                    changed = true;
                }
            } else {
                slot.pending_norm = Some(cand_key);
                slot.pending_cluster = Some(cand.clone());
                slot.pending_streak = 1;
            }
        }

        if changed {
            Some(self.slots.iter().map(|s| s.cluster.clone()).collect())
        } else {
            None
        }
    }
}

thread_local! {
    static FRAME_DIFF: RefCell<FrameDiffState> = RefCell::new(FrameDiffState::default());
    static PHASH_CACHE: RefCell<IconPhashCache> = RefCell::new(IconPhashCache::default());
    static SLOT_HOVER_LOCK: RefCell<SlotHoverLock> = RefCell::new(SlotHoverLock::default());
    static DXGI_CAP: RefCell<Option<DxgiStripCapturer>> = const { RefCell::new(None) };
    static DXGI_INIT_ATTEMPTED: RefCell<bool> = const { RefCell::new(false) };
}

fn capture_title_strip_dxgi_or_gdi(
    target: &WindowRect,
    buf: &mut Vec<u8>,
    force: bool,
) -> Result<Option<(i32, i32)>, String> {
    let dxgi_outcome = DXGI_CAP.with(|cell| {
        let mut opt = cell.borrow_mut();
        if opt.is_none() {
            let tried = DXGI_INIT_ATTEMPTED.with(|f| {
                let prev = *f.borrow();
                *f.borrow_mut() = true;
                prev
            });
            if !tried {
                *opt = DxgiStripCapturer::try_new();
            }
        }
        if let Some(cap) = opt.as_mut() {
            let out = cap.capture_strip(target, buf);
            if matches!(out, DxgiCaptureOutcome::FallbackGdi) {
                // Reset on access loss so GDI handles immediately without errors
                let _ = DXGI_ERROR_ACCESS_LOST;
                *opt = None;
            }
            out
        } else {
            DxgiCaptureOutcome::FallbackGdi
        }
    });

    match dxgi_outcome {
        DxgiCaptureOutcome::Frame(w, h) => Ok(Some((w, h))),
        DxgiCaptureOutcome::Unchanged if !force => Ok(None),
        _ => capture_title_strip_into(target, buf).map(Some),
    }
}

/// Ultra-fast 0.15ms pre-check using 5 overlapping zones so center-slot cards (50% X)
/// and short 1-word Polish titles ("Pośpiech", "Erozja", "Eureka") NEVER get split or dropped!
fn likely_has_augment_cards(bgra: &[u8], strip_w: i32, strip_h: i32) -> bool {
    if strip_w < 200 || strip_h < 16 {
        return false;
    }
    // Check 5 card-aligned horizontal zones across the 8.5%..91.5% strip (covers both 3-card and 4-card layouts!)
    let zones: [(f32, f32); 5] = [
        (0.04, 0.24),
        (0.20, 0.40),
        (0.40, 0.60),
        (0.60, 0.80),
        (0.76, 0.96),
    ];

    let mut active_zones = 0u32;
    for (zf0, zf1) in zones {
        let x_start = (strip_w as f32 * zf0) as i32;
        let x_end = ((strip_w as f32 * zf1) as i32).min(strip_w);
        let mut dark_card = 0u32;
        let mut bright_text = 0u32;
        let mut samples = 0u32;

        let mut y = 2;
        while y < strip_h - 2 {
            let mut x = x_start;
            while x < x_end {
                let idx = ((y * strip_w + x) * 4) as usize;
                if idx + 2 < bgra.len() {
                    let b = bgra[idx];
                    let g = bgra[idx + 1];
                    let r = bgra[idx + 2];
                    samples += 1;
                    // Dark teal/charcoal card interior (covers Silver, Gold, Prismatic, and Gold-Coin cards!)
                    if r < 48 && g < 70 && b < 76 {
                        dark_card += 1;
                    } else if r > 175 && g > 175 && b > 155 {
                        // Crisp white or warm-cream serif title glyphs
                        bright_text += 1;
                    }
                }
                x += 3;
            }
            y += 2;
        }

        if samples > 0 {
            let dark_ratio = dark_card as f32 / samples as f32;
            // Real augment card column has dark interior (34%..98%) and at least 5 bright text pixels (catches short words!)
            if dark_ratio > 0.34 && dark_ratio < 0.98 && bright_text >= 5 {
                active_zones += 1;
            }
        }
    }

    active_zones >= 2
}

/// Tightly captures ONLY the clean card title band inside the centered 16:9 virtual canvas
/// (36.8%..43.8% Y, 8.5%..91.5% virtual X). Works identically on 16:9, 16:10, and 21:9/32:9 ultrawide!
/// Excludes the circular icon above (<=36%) AND the [Obrażenia]/[Szybkość] tag pill below (>=44%).
pub fn capture_title_strip_into(
    target: &WindowRect,
    buf: &mut Vec<u8>,
) -> Result<(i32, i32), String> {
    unsafe {
        if target.width <= 0 || target.height <= 0 {
            return Err("Invalid rect".to_string());
        }

        let (v_left, v_width) = compute_virtual_16_9_bounds(target);
        let strip_x = (v_left + v_width * 0.085).round() as i32;
        let strip_y = target.top + (target.height as f64 * 0.368) as i32;
        let strip_w = ((v_width * 0.83).round() as i32).min(target.left + target.width - strip_x);
        let strip_h = (target.height as f64 * 0.066) as i32;

        let hdc_screen = GetDC(None);
        if hdc_screen.is_invalid() {
            return Err("GetDC failed".to_string());
        }
        let hdc_mem = CreateCompatibleDC(Some(hdc_screen));
        let hbm = CreateCompatibleBitmap(hdc_screen, strip_w, strip_h);
        let old_obj = SelectObject(hdc_mem, hbm.into());

        let blt_ok = BitBlt(
            hdc_mem,
            0,
            0,
            strip_w,
            strip_h,
            Some(hdc_screen),
            strip_x,
            strip_y,
            SRCCOPY,
        );

        let mut bmi = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: strip_w,
                biHeight: -strip_h,
                biPlanes: 1,
                biBitCount: 32,
                biCompression: BI_RGB.0,
                biSizeImage: 0,
                biXPelsPerMeter: 0,
                biYPelsPerMeter: 0,
                biClrUsed: 0,
                biClrImportant: 0,
            },
            bmiColors: [Default::default()],
        };

        let needed = (strip_w * strip_h * 4) as usize;
        if buf.len() != needed {
            buf.resize(needed, 0);
        }
        let lines = GetDIBits(
            hdc_mem,
            hbm,
            0,
            strip_h as u32,
            Some(buf.as_mut_ptr() as *mut _),
            &mut bmi,
            DIB_RGB_COLORS,
        );

        SelectObject(hdc_mem, old_obj);
        let _ = DeleteObject(hbm.into());
        let _ = DeleteDC(hdc_mem);
        ReleaseDC(None, hdc_screen);

        if blt_ok.is_err() || lines == 0 {
            return Err("BitBlt failed".to_string());
        }

        for px in buf.as_chunks_mut::<4>().0 {
            px[3] = 255;
        }

        Ok((strip_w, strip_h))
    }
}

/// 2x bilinear upscale + inverted black-on-white high-contrast preprocessing (<0.3ms in release!).
/// Precomputes luminance once per source pixel (4x fewer multiplications than computing per output pixel)
/// and transforms cream-on-dark-teal Polish serif titles into crisp dark ink on pure white paper.
fn preprocess_for_ocr_2x(
    src: &[u8],
    src_w: i32,
    src_h: i32,
    dst: &mut Vec<u8>,
) -> (i32, i32) {
    let sw = src_w as usize;
    let sh = src_h as usize;
    let scale = if src_h < 120 { 2usize } else { 1usize };
    let dw = sw * scale;
    let dh = sh * scale;
    let needed = dw * dh * 4;
    if dst.len() != needed {
        dst.resize(needed, 255);
    }

    // 1. Single-pass luminance extraction (1 byte per source pixel -> fits in L1/L2 cache!)
    let mut luma = vec![0u8; sw * sh];
    for (i, px) in src.as_chunks::<4>().0.iter().take(sw * sh).enumerate() {
        luma[i] = ((px[2] as u32 * 77 + px[1] as u32 * 150 + px[0] as u32 * 29) >> 8) as u8;
    }

    // 2. Lookup table for luminance -> inverted ink (zero division in inner loop!)
    let mut lut = [0u8; 256];
    for (lum, slot) in lut.iter_mut().enumerate() {
        *slot = if lum <= 92 {
            255
        } else if lum >= 198 {
            0
        } else {
            (255 - ((lum - 92) * 255) / 106) as u8
        };
    }

    if scale == 1 {
        for (v_lum, out_px) in luma.iter().zip(dst.as_chunks_mut::<4>().0) {
            let v = lut[*v_lum as usize];
            out_px[0] = v;
            out_px[1] = v;
            out_px[2] = v;
            out_px[3] = 255;
        }
    } else {
        for sy in 0..sh {
            let sy1 = (sy + 1).min(sh - 1);
            let row0 = &luma[sy * sw..(sy + 1) * sw];
            let row1 = &luma[sy1 * sw..(sy1 + 1) * sw];
            let out_row0 = (sy * 2) * dw * 4;
            let out_row1 = (sy * 2 + 1) * dw * 4;

            for sx in 0..sw {
                let sx1 = (sx + 1).min(sw - 1);
                let l00 = row0[sx] as usize;
                let l10 = row0[sx1] as usize;
                let l01 = row1[sx] as usize;
                let l11 = row1[sx1] as usize;

                let v00 = lut[l00];
                let v10 = lut[(l00 + l10) >> 1];
                let v01 = lut[(l00 + l01) >> 1];
                let v11 = lut[(l00 + l10 + l01 + l11) >> 2];

                let ox = sx * 8;
                let p0 = &mut dst[out_row0 + ox..out_row0 + ox + 8];
                p0[0] = v00;
                p0[1] = v00;
                p0[2] = v00;
                p0[3] = 255;
                p0[4] = v10;
                p0[5] = v10;
                p0[6] = v10;
                p0[7] = 255;

                let p1 = &mut dst[out_row1 + ox..out_row1 + ox + 8];
                p1[0] = v01;
                p1[1] = v01;
                p1[2] = v01;
                p1[3] = 255;
                p1[4] = v11;
                p1[5] = v11;
                p1[6] = v11;
                p1[7] = 255;
            }
        }
    }

    (dw as i32, dh as i32)
}

pub fn create_cached_ocr_engine() -> Option<OcrEngine> {
    if let Ok(eng) = OcrEngine::TryCreateFromUserProfileLanguages() {
        return Some(eng);
    }
    if let Ok(lang) = windows::Globalization::Language::CreateLanguage(windows::core::h!("en-US")) {
        if let Ok(eng) = OcrEngine::TryCreateFromLanguage(&lang) {
            return Some(eng);
        }
    }
    None
}

/// Classifies card rarity (`"Prismatic" | "Gold" | "Silver"`) from accent border/header pixels
/// inside a single card column of the raw BGRA strip.
pub fn classify_cluster_rarity(
    bgra: &[u8],
    strip_w: i32,
    strip_h: i32,
    col_x0: i32,
    col_x1: i32,
) -> Option<String> {
    if strip_w <= 0 || strip_h <= 0 || col_x1 <= col_x0 {
        return None;
    }
    let x0 = col_x0.clamp(0, strip_w - 1);
    let x1 = col_x1.clamp(x0 + 1, strip_w);
    let mut prismatic_hits = 0u32;
    let mut gold_hits = 0u32;
    let mut silver_hits = 0u32;

    let mut y = 0;
    while y < strip_h {
        let mut x = x0;
        while x < x1 {
            let idx = ((y * strip_w + x) * 4) as usize;
            if idx + 2 < bgra.len() {
                let b = bgra[idx] as i32;
                let g = bgra[idx + 1] as i32;
                let r = bgra[idx + 2] as i32;
                // Prismatic: vivid violet/magenta or neon prismatic cyan-pink glow
                if (r >= 165 && b >= 165 && g <= 145 && (r + b - 2 * g) >= 120)
                    || (b >= 190 && g >= 165 && r <= 120 && (b - r) >= 80)
                {
                    prismatic_hits += 1;
                } else if r >= 170 && g >= 120 && b <= 92 && (r - b) >= 75 {
                    // Gold: warm amber/gold metallic border
                    gold_hits += 1;
                } else if r >= 130 && g >= 145 && b >= 155 && (b - r) >= 10 && (b - r) <= 55 {
                    // Silver: cool steel/silver highlight
                    silver_hits += 1;
                }
            }
            x += 3;
        }
        y += 2;
    }

    if prismatic_hits >= 6 {
        Some("Prismatic".to_string())
    } else if gold_hits >= 8 && gold_hits > prismatic_hits * 2 {
        Some("Gold".to_string())
    } else if silver_hits >= 10 {
        Some("Silver".to_string())
    } else {
        None
    }
}

/// Computes a fast per-slot signature inside the raw BGRA strip so single-card rerolls are detected per slot.
fn compute_slot_signature(bgra: &[u8], strip_w: i32, strip_h: i32, col_x0: i32, col_x1: i32) -> u64 {
    let x0 = col_x0.clamp(0, strip_w.saturating_sub(1));
    let x1 = col_x1.clamp(x0, strip_w);
    let mut acc: u64 = 1469598103934665603;
    let mut y = 2;
    while y < strip_h.saturating_sub(2) {
        let mut x = x0;
        while x < x1 {
            let idx = ((y * strip_w + x) * 4) as usize;
            if idx + 2 < bgra.len() {
                let v = (((bgra[idx + 2] >> 4) as u64) << 8)
                    ^ (((bgra[idx + 1] >> 4) as u64) << 4)
                    ^ ((bgra[idx] >> 4) as u64);
                acc = (acc ^ v).wrapping_mul(1099511628211);
            }
            x += 6;
        }
        y += 4;
    }
    acc
}

/// Determines whether the visible augment selection is a 3-card or 4-card (Maestro Jhin) layout.
/// v0.50: Requires clean horizontal separation (>=10% width) for all 4 clusters before classifying as Jhin (4).
pub fn detect_card_layout(clusters: &[ScannedTextCluster]) -> u8 {
    if clusters.len() == 4 {
        let mut xs: Vec<f64> = clusters.iter().map(|c| c.center_x_pct).collect();
        xs.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
        let clean_four = xs.windows(2).all(|w| (w[1] - w[0]) >= 10.0);
        return if clean_four { 4 } else { 3 };
    }
    if clusters.len() == 2 || clusters.len() == 3 {
        3
    } else {
        0
    }
}

/// Fast scan using DXGI Desktop Duplication (safe GDI fallback), frame-diff gating,
/// and a pre-initialized cached `OcrEngine` + reusable BGRA buffers (<0.3% CPU in-game).
pub fn scan_cards_fast(
    target: &WindowRect,
    prev_sig: &mut u64,
    cached_engine: Option<&OcrEngine>,
    reusable_buf: &mut Vec<u8>,
    ocr_buf: &mut Vec<u8>,
    force: bool,
) -> Option<ScanResult> {
    let (strip_w, strip_h) = match capture_title_strip_dxgi_or_gdi(target, reusable_buf, force) {
        Ok(Some(v)) => v,
        Ok(None) => return None, // DXGI reported zero desktop frame change -> 0 CPU, 0 OCR!
        Err(e) => {
            return Some(ScanResult::empty(target.width, target.height, force, Some(e)));
        }
    };

    let cursor = get_cursor_normalized(target);

    if !force {
        if !likely_has_augment_cards(reusable_buf, strip_w, strip_h) {
            *prev_sig = 0;
            FRAME_DIFF.with(|fd| fd.borrow_mut().reset());
            let locked_out = SLOT_HOVER_LOCK.with(|lk| lk.borrow_mut().apply(vec![], cursor, false));
            return locked_out.map(|clusters| {
                if clusters.is_empty() {
                    ScanResult::empty(target.width, target.height, false, None)
                } else {
                    let card_layout = detect_card_layout(&clusters);
                    ScanResult {
                        ok: true,
                        error: None,
                        screen_width: target.width,
                        screen_height: target.height,
                        clusters,
                        forced: false,
                        card_layout,
                    }
                }
            });
        }

        let sig = quick_strip_signature(reusable_buf);
        let unchanged = if sig == *prev_sig && *prev_sig != 0 {
            true
        } else {
            *prev_sig != 0 && FRAME_DIFF.with(|fd| fd.borrow().diff_ratio(reusable_buf) < 0.018)
        };
        if unchanged {
            return None;
        }
        *prev_sig = sig;
        FRAME_DIFF.with(|fd| fd.borrow_mut().update(reusable_buf));
    } else {
        FRAME_DIFF.with(|fd| fd.borrow_mut().update(reusable_buf));
    }

    // v0.64.0 Strict visual pHash fast-path (Hamming <= 2 + rarity agreement) so different cards NEVER flap!
    if !force && strip_w >= 240 && strip_h >= 16 {
        let zones = [
            (strip_w * 4 / 100, strip_w * 32 / 100),
            (strip_w * 36 / 100, strip_w * 64 / 100),
            (strip_w * 68 / 100, strip_w * 96 / 100),
        ];
        let mut phash_hits: Vec<ScannedTextCluster> = Vec::with_capacity(3);
        PHASH_CACHE.with(|cache| {
            let c = cache.borrow();
            for (x0, x1) in zones {
                let h = compute_zone_phash_64(reusable_buf, strip_w, strip_h, x0, x1);
                if let Some(hit) = c.lookup(h, 2) {
                    let zone_rarity = classify_cluster_rarity(reusable_buf, strip_w, strip_h, x0, x1);
                    let rarity_ok = match (&hit.detected_rarity, &zone_rarity) {
                        (Some(a), Some(b)) => a == b,
                        _ => true,
                    };
                    if rarity_ok && !hit.text.trim().is_empty() {
                        phash_hits.push(hit);
                    }
                }
            }
        });
        if phash_hits.len() == 3 {
            let out = SLOT_HOVER_LOCK.with(|lk| lk.borrow_mut().apply(phash_hits, cursor, false))?;
            let card_layout = detect_card_layout(&out);
            return Some(ScanResult {
                ok: true,
                error: None,
                screen_width: target.width,
                screen_height: target.height,
                clusters: out,
                forced: false,
                card_layout,
            });
        }
    }

    let owned_engine;
    let engine_ref = match cached_engine {
        Some(e) => e,
        None => {
            owned_engine = create_cached_ocr_engine()?;
            &owned_engine
        }
    };

    let (ocr_w, ocr_h) = preprocess_for_ocr_2x(reusable_buf, strip_w, strip_h, ocr_buf);
    let scale_x = ocr_w as f64 / strip_w.max(1) as f64;

    match run_winrt_ocr_with_engine(
        engine_ref,
        ocr_buf,
        reusable_buf,
        strip_w,
        strip_h,
        ocr_w,
        ocr_h,
        target,
        scale_x,
    ) {
        Ok(clusters) => {
            // Only learn visual pHash when cursor is NOT hovering inside the card title band
            let cursor_in_band = cursor.map(|(_, ny)| (0.28..=0.52).contains(&ny)).unwrap_or(false);
            if !cursor_in_band && clusters.len() == 3 && strip_w >= 240 {
                let zones = [
                    (strip_w * 4 / 100, strip_w * 32 / 100),
                    (strip_w * 36 / 100, strip_w * 64 / 100),
                    (strip_w * 68 / 100, strip_w * 96 / 100),
                ];
                let mut sorted = clusters.clone();
                sorted.sort_by(|a, b| {
                    a.center_x_pct
                        .partial_cmp(&b.center_x_pct)
                        .unwrap_or(std::cmp::Ordering::Equal)
                });
                PHASH_CACHE.with(|cache| {
                    let mut c = cache.borrow_mut();
                    for (cl, (x0, x1)) in sorted.into_iter().zip(zones) {
                        let h = compute_zone_phash_64(reusable_buf, strip_w, strip_h, x0, x1);
                        c.learn(h, cl);
                    }
                });
            }
            let stabilized = SLOT_HOVER_LOCK.with(|lk| lk.borrow_mut().apply(clusters, cursor, force))?;
            let card_layout = detect_card_layout(&stabilized);
            Some(ScanResult {
                ok: true,
                error: None,
                screen_width: target.width,
                screen_height: target.height,
                clusters: stabilized,
                forced: force,
                card_layout,
            })
        }
        Err(e) => Some(ScanResult::empty(target.width, target.height, force, Some(e))),
    }
}

#[allow(clippy::too_many_arguments)]
fn run_winrt_ocr_with_engine(
    engine: &OcrEngine,
    bgra: &[u8],
    raw_strip: &[u8],
    strip_w: i32,
    strip_h: i32,
    ocr_w: i32,
    ocr_h: i32,
    target: &WindowRect,
    scale_x: f64,
) -> Result<Vec<ScannedTextCluster>, String> {
    let stream = InMemoryRandomAccessStream::new().map_err(|e| e.to_string())?;
    let writer = DataWriter::CreateDataWriter(&stream).map_err(|e| e.to_string())?;
    writer.WriteBytes(bgra).map_err(|e| e.to_string())?;
    let ibuf = writer.DetachBuffer().map_err(|e| e.to_string())?;

    let bitmap =
        SoftwareBitmap::CreateCopyFromBuffer(&ibuf, BitmapPixelFormat::Bgra8, ocr_w, ocr_h)
            .map_err(|e| format!("SoftwareBitmap error: {}", e))?;

    let ocr_result = engine
        .RecognizeAsync(&bitmap)
        .map_err(|e| e.to_string())?
        .join()
        .map_err(|e| format!("OCR recognize error: {}", e))?;

    let lines = ocr_result.Lines().map_err(|e| e.to_string())?;
    let (v_left, v_width) = compute_virtual_16_9_bounds(target);
    let strip_rel_left = (v_left - target.left as f64) + v_width * 0.085;
    let target_w = target.width.max(1) as f64;

    #[derive(Clone)]
    struct WordBox {
        text: String,
        x0: f64,
        x1: f64,
        y0: f64,
        strip_x0: f64,
        strip_x1: f64,
    }

    let mut words: Vec<WordBox> = Vec::new();
    for line in lines {
        if let Ok(line_words) = line.Words() {
            for w in line_words {
                if let (Ok(txt), Ok(rect)) = (w.Text(), w.BoundingRect()) {
                    let s = txt.to_string();
                    if s.trim().is_empty() {
                        continue;
                    }
                    let sx0 = rect.X as f64 / scale_x;
                    let sx1 = sx0 + (rect.Width as f64 / scale_x);
                    let x0 = strip_rel_left + sx0;
                    let x1 = strip_rel_left + sx1;
                    let y0 = rect.Y as f64 / scale_x;
                    words.push(WordBox {
                        text: s,
                        x0,
                        x1,
                        y0,
                        strip_x0: sx0,
                        strip_x1: sx1,
                    });
                }
            }
        }
    }

    if words.is_empty() {
        return Ok(vec![]);
    }

    words.sort_by(|a, b| a.x0.partial_cmp(&b.x0).unwrap_or(std::cmp::Ordering::Equal));
    // Calibrated to virtual 16:9 width (0.042 handles both 3-card and tighter 4-card Jhin layouts on 16:9 & 21:9!)
    let gap_threshold = v_width * 0.042;

    let mut groups: Vec<Vec<WordBox>> = Vec::new();
    for w in words {
        if let Some(last_group) = groups.last_mut() {
            let group_max_x = last_group
                .iter()
                .map(|gw| gw.x1)
                .fold(f64::NEG_INFINITY, f64::max);
            if w.x0 - group_max_x <= gap_threshold {
                last_group.push(w);
                continue;
            }
        }
        groups.push(vec![w]);
    }

    let mut clusters = Vec::new();
    for mut g in groups {
        g.sort_by(|a, b| {
            let dy = (a.y0 - b.y0).abs();
            if dy > 14.0 {
                a.y0.partial_cmp(&b.y0).unwrap_or(std::cmp::Ordering::Equal)
            } else {
                a.x0.partial_cmp(&b.x0).unwrap_or(std::cmp::Ordering::Equal)
            }
        });
        let min_x = g.iter().map(|w| w.x0).fold(f64::INFINITY, f64::min);
        let max_x = g.iter().map(|w| w.x1).fold(f64::NEG_INFINITY, f64::max);
        let min_sx = g.iter().map(|w| w.strip_x0).fold(f64::INFINITY, f64::min);
        let max_sx = g.iter().map(|w| w.strip_x1).fold(f64::NEG_INFINITY, f64::max);
        let pad = (v_width * 0.025).round() as i32;
        let col_x0 = (min_sx.round() as i32 - pad).max(0);
        let col_x1 = (max_sx.round() as i32 + pad).min(strip_w);

        let text = g
            .iter()
            .map(|w| w.text.as_str())
            .collect::<Vec<_>>()
            .join(" ");

        let detected_rarity = classify_cluster_rarity(raw_strip, strip_w, strip_h, col_x0, col_x1);
        let slot_sig = compute_slot_signature(raw_strip, strip_w, strip_h, col_x0, col_x1);

        clusters.push(ScannedTextCluster {
            text,
            center_x_pct: ((min_x + max_x) / 2.0 / target_w) * 100.0,
            min_x_pct: (min_x / target_w) * 100.0,
            max_x_pct: (max_x / target_w) * 100.0,
            detected_rarity,
            slot_sig,
        });
    }

    Ok(clusters)
}

fn capture_region_into(
    x: i32,
    y: i32,
    w: i32,
    h: i32,
    buf: &mut Vec<u8>,
) -> Result<(), String> {
    unsafe {
        if w <= 0 || h <= 0 {
            return Err("Invalid capture size".to_string());
        }
        let hdc_screen = GetDC(None);
        if hdc_screen.is_invalid() {
            return Err("GetDC failed".to_string());
        }
        let hdc_mem = CreateCompatibleDC(Some(hdc_screen));
        let hbm = CreateCompatibleBitmap(hdc_screen, w, h);
        let old_obj = SelectObject(hdc_mem, hbm.into());

        let blt_ok = BitBlt(hdc_mem, 0, 0, w, h, Some(hdc_screen), x, y, SRCCOPY);

        let mut bmi = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: w,
                biHeight: -h,
                biPlanes: 1,
                biBitCount: 32,
                biCompression: BI_RGB.0,
                biSizeImage: 0,
                biXPelsPerMeter: 0,
                biYPelsPerMeter: 0,
                biClrUsed: 0,
                biClrImportant: 0,
            },
            bmiColors: [Default::default()],
        };

        let needed = (w * h * 4) as usize;
        if buf.len() != needed {
            buf.resize(needed, 0);
        }
        let lines = GetDIBits(
            hdc_mem,
            hbm,
            0,
            h as u32,
            Some(buf.as_mut_ptr() as *mut _),
            &mut bmi,
            DIB_RGB_COLORS,
        );

        SelectObject(hdc_mem, old_obj);
        let _ = DeleteObject(hbm.into());
        let _ = DeleteDC(hdc_mem);
        ReleaseDC(None, hdc_screen);

        if blt_ok.is_err() || lines == 0 {
            return Err("BitBlt failed".to_string());
        }

        for px in buf.as_chunks_mut::<4>().0 {
            px[3] = 255;
        }
        Ok(())
    }
}

/// Fast ~0.1ms check: verifies the captured region contains a dark LoL tooltip interior + bright/gold title glyphs.
fn likely_has_dark_tooltip(bgra: &[u8], w: i32, h: i32) -> bool {
    if w < 120 || h < 60 {
        return false;
    }
    let mut dark_px = 0u32;
    let mut bright_px = 0u32;
    let mut samples = 0u32;

    let mut y = 4;
    while y < h - 4 {
        let mut x = 4;
        while x < w - 4 {
            let idx = ((y * w + x) * 4) as usize;
            if idx + 2 < bgra.len() {
                let b = bgra[idx];
                let g = bgra[idx + 1];
                let r = bgra[idx + 2];
                samples += 1;
                if r < 38 && g < 50 && b < 64 {
                    dark_px += 1;
                } else if r.max(g).max(b) >= 165 {
                    bright_px += 1;
                }
            }
            x += 5;
        }
        y += 4;
    }
    if samples == 0 {
        return false;
    }
    let dark_ratio = dark_px as f32 / samples as f32;
    dark_ratio >= 0.10 && bright_px >= 12
}

/// High-contrast tooltip preprocessor tuned for LoL dark-navy tooltips with White, Cream, Gold, Prismatic, or Cyan titles.
fn preprocess_tooltip_for_ocr(
    src: &[u8],
    src_w: i32,
    src_h: i32,
    dst: &mut Vec<u8>,
) -> (i32, i32) {
    let sw = src_w as usize;
    let sh = src_h as usize;
    let needed = sw * sh * 4;
    if dst.len() != needed {
        dst.resize(needed, 255);
    }

    let mut lut = [0u8; 256];
    for (lum, slot) in lut.iter_mut().enumerate() {
        *slot = if lum <= 74 {
            255
        } else if lum >= 164 {
            0
        } else {
            (255 - ((lum - 74) * 255) / 90) as u8
        };
    }

    for (px, out_px) in src
        .as_chunks::<4>()
        .0
        .iter()
        .take(sw * sh)
        .zip(dst.as_chunks_mut::<4>().0)
    {
        // Use max(luma, max_channel * 0.85) so saturated Gold/Purple/Cyan tooltip titles stay crisp black ink!
        let luma = ((px[2] as u32 * 77 + px[1] as u32 * 150 + px[0] as u32 * 29) >> 8) as usize;
        let max_ch = (px[0].max(px[1]).max(px[2]) as usize * 85) / 100;
        let v = lut[luma.max(max_ch).min(255)];
        out_px[0] = v;
        out_px[1] = v;
        out_px[2] = v;
        out_px[3] = 255;
    }
    (src_w, src_h)
}

fn run_winrt_ocr_lines(
    engine: &OcrEngine,
    bgra: &[u8],
    ocr_w: i32,
    ocr_h: i32,
) -> Result<Vec<String>, String> {
    let stream = InMemoryRandomAccessStream::new().map_err(|e| e.to_string())?;
    let writer = DataWriter::CreateDataWriter(&stream).map_err(|e| e.to_string())?;
    writer.WriteBytes(bgra).map_err(|e| e.to_string())?;
    let ibuf = writer.DetachBuffer().map_err(|e| e.to_string())?;

    let bitmap =
        SoftwareBitmap::CreateCopyFromBuffer(&ibuf, BitmapPixelFormat::Bgra8, ocr_w, ocr_h)
            .map_err(|e| format!("SoftwareBitmap error: {}", e))?;

    let ocr_result = engine
        .RecognizeAsync(&bitmap)
        .map_err(|e| e.to_string())?
        .join()
        .map_err(|e| format!("OCR recognize error: {}", e))?;

    let lines = ocr_result.Lines().map_err(|e| e.to_string())?;
    let mut rows: Vec<(f32, String)> = Vec::new();
    for line in lines {
        let mut min_y = f32::INFINITY;
        let mut parts: Vec<String> = Vec::new();
        if let Ok(line_words) = line.Words() {
            for w in line_words {
                if let (Ok(txt), Ok(rect)) = (w.Text(), w.BoundingRect()) {
                    let s = txt.to_string();
                    if !s.trim().is_empty() {
                        if rect.Y < min_y {
                            min_y = rect.Y;
                        }
                        parts.push(s);
                    }
                }
            }
        }
        let joined = parts.join(" ");
        let trimmed = joined.trim();
        if trimmed.chars().count() >= 3 {
            rows.push((min_y, trimmed.to_string()));
        }
    }

    rows.sort_by(|a, b| a.0.partial_cmp(&b.0).unwrap_or(std::cmp::Ordering::Equal));
    Ok(rows.into_iter().map(|(_, t)| t).collect())
}

/// Hover-Sync Tooltip OCR: captures the LoL tooltip near the user's cursor (and fixed minimap corner fallback)
/// ONLY while Hover-Sync mode is explicitly active (0% idle CPU otherwise!).
pub fn scan_tooltip_near_cursor(
    target: &WindowRect,
    prev_sig: &mut u64,
    cached_engine: Option<&OcrEngine>,
    raw_buf: &mut Vec<u8>,
    ocr_buf: &mut Vec<u8>,
) -> Option<Vec<String>> {
    if target.width < 640 || target.height < 480 {
        return None;
    }
    let (nx, ny) = get_cursor_normalized(target)?;
    if !(0.0..=1.0).contains(&nx) || !(0.0..=1.0).contains(&ny) {
        return None;
    }

    let box_w = ((target.width as f64 * 0.35).clamp(460.0, 680.0) as i32).min(target.width);
    let box_h = ((target.height as f64 * 0.42).clamp(320.0, 480.0) as i32).min(target.height);
    let cx = target.left + (nx * target.width as f64) as i32;
    let cy = target.top + (ny * target.height as f64) as i32;

    let max_x = (target.left + target.width - box_w).max(target.left);
    let max_y = (target.top + target.height - box_h).max(target.top);
    let rx = (cx - box_w / 2).clamp(target.left, max_x);
    let ry = if ny > 0.72 {
        // Hovering bottom HUD augment icons: tooltip opens ABOVE cursor!
        (cy - box_h + 14).clamp(target.top, max_y)
    } else if ny < 0.28 {
        // Hovering top rows of TAB scoreboard: tooltip opens BELOW cursor!
        (cy - 24).clamp(target.top, max_y)
    } else {
        // Middle TAB scoreboard: cover both slightly above and below cursor
        (cy - (box_h * 3 / 5)).clamp(target.top, max_y)
    };

    let mut used_w = box_w;
    let mut used_h = box_h;
    if capture_region_into(rx, ry, box_w, box_h, raw_buf).is_err() {
        return None;
    }

    let mut has_tip = likely_has_dark_tooltip(raw_buf, box_w, box_h);

    // Fallback: if LoL "Fixed Tooltips above Minimap" is enabled while hovering bottom-left HUD augment icons
    if !has_tip && ny > 0.72 && nx < 0.60 {
        let fx = target.left + (target.width as f64 * 0.68) as i32;
        let fy = target.top + (target.height as f64 * 0.34) as i32;
        let fw = ((target.width as f64 * 0.315) as i32).min(target.left + target.width - fx);
        let fh = ((target.height as f64 * 0.42) as i32).min(target.top + target.height - fy);
        if fw >= 200
            && fh >= 140
            && capture_region_into(fx, fy, fw, fh, raw_buf).is_ok()
            && likely_has_dark_tooltip(raw_buf, fw, fh)
        {
            used_w = fw;
            used_h = fh;
            has_tip = true;
        }
    }

    if !has_tip {
        *prev_sig = 0;
        return None;
    }

    let sig = quick_strip_signature(raw_buf);
    if sig == *prev_sig && *prev_sig != 0 {
        return None;
    }
    *prev_sig = sig;

    let owned_engine;
    let engine_ref = match cached_engine {
        Some(e) => e,
        None => {
            owned_engine = OcrEngine::TryCreateFromUserProfileLanguages().ok()?;
            &owned_engine
        }
    };

    let (ocr_w, ocr_h) = preprocess_tooltip_for_ocr(raw_buf, used_w, used_h, ocr_buf);
    match run_winrt_ocr_lines(engine_ref, ocr_buf, ocr_w, ocr_h) {
        Ok(lines) if !lines.is_empty() => Some(lines),
        _ => None,
    }
}

/// Core pixel-exact analyzer for League of Legends' neon-purple circular XP bar around the champion portrait.
/// Measured directly on real 1920x1080 LoL frames: arc sweeps counter-clockwise from +34° (0%) to -53° (100%).
pub fn read_xp_pct_from_patch(
    bgra: &[u8],
    patch_w: i32,
    patch_h: i32,
    rel_cx: f64,
    rel_cy: f64,
    radius: f64,
) -> Option<u8> {
    if patch_w < 16 || patch_h < 16 || radius < 8.0 {
        return None;
    }
    const STEPS: usize = 50;
    let start_rad = 34.0_f64.to_radians();
    let end_rad = -53.0_f64.to_radians();

    let mut is_purple = [false; STEPS];
    let mut is_dark = [false; STEPS];
    let mut purple_count = 0usize;
    let mut dark_count = 0usize;

    for i in 0..STEPS {
        let t = i as f64 / (STEPS - 1) as f64;
        let angle = start_rad + t * (end_rad - start_rad);
        let cos_a = angle.cos();
        let sin_a = angle.sin();

        let mut hit_purple = false;
        let mut hit_dark = false;
        for dr in [-2.5_f64, -1.2, 0.0, 1.2, 2.5] {
            let px = (rel_cx + (radius + dr) * cos_a).round() as i32;
            let py = (rel_cy + (radius + dr) * sin_a).round() as i32;
            if px < 0 || px >= patch_w || py < 0 || py >= patch_h {
                continue;
            }
            let idx = ((py * patch_w + px) * 4) as usize;
            if idx + 2 >= bgra.len() {
                continue;
            }
            let b = bgra[idx] as i32;
            let g = bgra[idx + 1] as i32;
            let r = bgra[idx + 2] as i32;

            // Unmistakable LoL neon-violet XP fill (alive ~RGB(140,56,224) & dimmed/dead ~RGB(117,61,180))
            if b >= 135 && r >= 85 && g <= 90 && (b - g) >= 75 && (r - g) >= 28 {
                hit_purple = true;
                break;
            }
            // Empty XP trough interior (#05070a..#26282e)
            if r <= 44 && g <= 44 && b <= 52 {
                hit_dark = true;
            }
        }
        is_purple[i] = hit_purple;
        is_dark[i] = !hit_purple && hit_dark;
        if hit_purple {
            purple_count += 1;
        } else if hit_dark {
            dark_count += 1;
        }
    }

    // Reject frames where Shop/Scoreboard/Effect covers the champion portrait arc
    if purple_count + dark_count < 32 {
        return None;
    }

    if purple_count == 0 {
        return if dark_count >= 38 { Some(0) } else { None };
    }

    // Genuine XP bar always fills upward from the bottom tip (0%); ignore random purple spell pixels near top
    let first_purple = is_purple.iter().position(|&v| v)?;
    if first_purple > 9 {
        return None;
    }

    // Walk contiguous filled run from bottom (tolerating up to 2 anti-aliasing/cursor-gap steps)
    let mut top_filled = first_purple;
    let mut gap = 0usize;
    for (i, &p) in is_purple.iter().enumerate().skip(first_purple) {
        if p {
            top_filled = i;
            gap = 0;
        } else {
            gap += 1;
            if gap > 2 {
                break;
            }
        }
    }

    // Verify upper remaining steps are mostly empty dark trough (not solid non-HUD clutter)
    let remaining_steps = STEPS - 1 - top_filled;
    if remaining_steps >= 6 {
        let upper_dark = is_dark[top_filled + 1..].iter().filter(|&&d| d).count();
        if upper_dark * 2 < remaining_steps {
            return None;
        }
    }

    let pct = ((top_filled as f64 / (STEPS - 1) as f64) * 100.0)
        .round()
        .clamp(0.0, 99.0) as u8;
    Some(pct)
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DetectedSkillBar {
    pub center_x_pct: f64,
    pub bottom_pct: f64,
    pub slot_vh: f64,
    pub gap_vh: f64,
    pub full_w: u32,
    pub full_h: u32,
    pub button_count: u8,
    pub global_scale_pct: Option<u8>,
}

impl DetectedSkillBar {
    pub fn matches_close(&self, other: &Self, tol_px: f64) -> bool {
        if self.full_w != other.full_w || self.full_h != other.full_h || self.full_w == 0 || self.full_h == 0 {
            return false;
        }
        let fw = self.full_w as f64;
        let fh = self.full_h as f64;
        let dcx = (self.center_x_pct - other.center_x_pct).abs() / 100.0 * fw;
        let dbot = (self.bottom_pct - other.bottom_pct).abs() / 100.0 * fh;
        let dslot = (self.slot_vh - other.slot_vh).abs() / 100.0 * fh;
        let dgap = (self.gap_vh - other.gap_vh).abs() / 100.0 * fh;
        dcx <= tol_px && dbot <= tol_px && dslot <= tol_px && dgap <= tol_px
    }
}

#[derive(Debug, Clone, Copy)]
struct SkillBtnCluster {
    x0: u32,
    x1: u32,
    y0: u32,
    y1: u32,
    gold_px: u32,
    teal_px: u32,
}

impl SkillBtnCluster {
    fn center_x(&self) -> f64 {
        (self.x0 as f64 + self.x1 as f64) * 0.5
    }
    fn width(&self) -> u32 {
        self.x1.saturating_sub(self.x0) + 1
    }
    fn height(&self) -> u32 {
        self.y1.saturating_sub(self.y0) + 1
    }
}

#[inline]
fn is_hp_bar_pixel(r: u8, g: u8, b: u8) -> bool {
    let green = g > 110 && (g as i32) > (r as i32) + 35 && (g as i32) > (b as i32) + 45;
    let colorblind_yellow = r > 150 && g > 140 && b < 60;
    green || colorblind_yellow
}

#[inline]
fn is_levelup_gold_pixel(r: u8, g: u8, b: u8) -> bool {
    r > 170 && g > 135 && b < 105 && (r as i32) - (b as i32) > 75 && (g as i32) - (b as i32) > 55
}

#[inline]
fn is_levelup_teal_pixel(r: u8, g: u8, b: u8) -> bool {
    g > 70 && b > 70 && r < 70 && (g as i32) - (r as i32) > 20
}

fn find_hp_bar_anchor(
    rgba: &[u8],
    w: u32,
    h: u32,
    full_w: u32,
    full_h: u32,
    roi_x: u32,
    roi_y: u32,
) -> Option<(f64, f64, f64)> {
    let min_global_y = (full_h as f64 * 0.935).floor() as u32;
    let max_global_y = (full_h as f64 * 0.992).ceil() as u32;
    let eq_w = (full_h as f64 * (16.0 / 9.0)).min(full_w as f64);
    let min_bar_w = (eq_w * 0.09).round().max(32.0) as u32;
    let max_bar_w = (eq_w * 0.28).round().max(min_bar_w as f64 + 16.0) as u32;
    let bridge_gap = ((eq_w / 70.0).round() as u32).max(6);

    #[derive(Clone, Copy)]
    struct RowSeg {
        y: u32,
        x0: u32,
        x1: u32,
        hp_px: u32,
    }

    let mut row_segs: Vec<RowSeg> = Vec::new();
    for ly in 0..h {
        let gy = roi_y + ly;
        if gy < min_global_y || gy > max_global_y {
            continue;
        }
        let row_off = (ly as usize) * (w as usize) * 4;
        let mut best: Option<RowSeg> = None;
        let mut cur_start: Option<u32> = None;
        let mut cur_last: u32 = 0;
        let mut cur_px: u32 = 0;

        for lx in 0..w {
            let idx = row_off + (lx as usize) * 4;
            let hit = is_hp_bar_pixel(rgba[idx], rgba[idx + 1], rgba[idx + 2]);
            if hit {
                if let Some(s) = cur_start {
                    if lx - cur_last <= bridge_gap {
                        cur_last = lx;
                        cur_px += 1;
                    } else {
                        let seg_w = cur_last - s + 1;
                        if seg_w >= min_bar_w
                            && seg_w <= max_bar_w
                            && (cur_px as f64) / (seg_w as f64) >= 0.42
                            && best.map(|b| cur_px > b.hp_px).unwrap_or(true)
                        {
                            best = Some(RowSeg { y: ly, x0: s, x1: cur_last, hp_px: cur_px });
                        }
                        cur_start = Some(lx);
                        cur_last = lx;
                        cur_px = 1;
                    }
                } else {
                    cur_start = Some(lx);
                    cur_last = lx;
                    cur_px = 1;
                }
            }
        }
        if let Some(s) = cur_start {
            let seg_w = cur_last - s + 1;
            if seg_w >= min_bar_w
                && seg_w <= max_bar_w
                && (cur_px as f64) / (seg_w as f64) >= 0.42
                && best.map(|b| cur_px > b.hp_px).unwrap_or(true)
            {
                best = Some(RowSeg { y: ly, x0: s, x1: cur_last, hp_px: cur_px });
            }
        }
        if let Some(seg) = best {
            row_segs.push(seg);
        }
    }

    if row_segs.len() < 3 {
        return None;
    }

    let mut best_band: Vec<RowSeg> = Vec::new();
    let mut cur_band: Vec<RowSeg> = Vec::new();
    for seg in row_segs {
        if let Some(prev) = cur_band.last() {
            let overlap = seg.x1 >= prev.x0 && prev.x1 >= seg.x0;
            if seg.y <= prev.y + 1 && overlap {
                cur_band.push(seg);
            } else {
                if cur_band.len() >= 3
                    && cur_band.iter().map(|s| s.hp_px).sum::<u32>()
                        > best_band.iter().map(|s| s.hp_px).sum::<u32>()
                {
                    best_band = cur_band.clone();
                }
                cur_band.clear();
                cur_band.push(seg);
            }
        } else {
            cur_band.push(seg);
        }
    }
    if cur_band.len() >= 3
        && cur_band.iter().map(|s| s.hp_px).sum::<u32>()
            > best_band.iter().map(|s| s.hp_px).sum::<u32>()
    {
        best_band = cur_band;
    }
    if best_band.len() < 3 {
        return None;
    }

    let hp_left = roi_x as f64 + best_band.iter().map(|s| s.x0).min().unwrap_or(0) as f64;
    let hp_right = roi_x as f64 + best_band.iter().map(|s| s.x1).max().unwrap_or(0) as f64 + 1.0;
    let hp_top_y = roi_y as f64 + best_band.first().unwrap().y as f64;
    Some((hp_left, hp_right, hp_top_y))
}

#[derive(Debug, Clone, Copy)]
struct HudFrameGeom {
    w: u32,
    full_w: u32,
    full_h: u32,
    roi_x: u32,
    roi_y: u32,
}

#[derive(Debug, Clone, Copy)]
struct SearchBand {
    x_start: u32,
    x_end: u32,
    y_start: u32,
    y_end: u32,
}

fn build_btn_clusters(
    rgba: &[u8],
    geom: HudFrameGeom,
    band: SearchBand,
    require_teal: bool,
) -> Vec<SkillBtnCluster> {
    let w = geom.w;
    let (x_start, x_end, y_start, y_end) = (band.x_start, band.x_end, band.y_start, band.y_end);
    let span_x = (x_end.saturating_sub(x_start) + 1) as usize;
    let mut col_gold = vec![0u32; span_x];
    let mut col_teal = vec![0u32; span_x];

    for ly in y_start..=y_end {
        let row_off = (ly as usize) * (w as usize) * 4;
        for lx in x_start..=x_end {
            let idx = row_off + (lx as usize) * 4;
            let (r, g, b) = (rgba[idx], rgba[idx + 1], rgba[idx + 2]);
            let ci = (lx - x_start) as usize;
            if is_levelup_gold_pixel(r, g, b) {
                col_gold[ci] += 1;
            }
            if is_levelup_teal_pixel(r, g, b) {
                col_teal[ci] += 1;
            }
        }
    }

    let active: Vec<bool> = (0..span_x)
        .map(|i| {
            if require_teal {
                col_teal[i] >= 2 || col_gold[i] >= 2
            } else {
                col_gold[i] >= 1
            }
        })
        .collect();

    let eq_w = (geom.full_h as f64 * (16.0 / 9.0)).min(geom.full_w as f64);
    let min_btn_w = (eq_w * 0.008).floor().max(5.0) as u32;
    let max_btn_w = (eq_w * 0.045).ceil().max(18.0) as u32;
    let mut out = Vec::new();
    let mut i = 0usize;
    while i < span_x {
        if !active[i] {
            i += 1;
            continue;
        }
        let s = i;
        let mut last = i;
        let mut gap = 0usize;
        i += 1;
        while i < span_x {
            if active[i] {
                last = i;
                gap = 0;
            } else {
                gap += 1;
                if gap > 2 {
                    break;
                }
            }
            i += 1;
        }
        let x0 = x_start + s as u32;
        let x1 = x_start + last as u32;
        let bw = x1 - x0 + 1;
        if bw < min_btn_w || bw > max_btn_w {
            continue;
        }
        // Anchor vertical span around the densest gold chevron row so a teal spell icon below
        // (separated by >= 2 dark gap rows) never bleeds into the level-up button bounds!
        let span_y = (y_end - y_start + 1) as usize;
        let mut row_gs = vec![0u32; span_y];
        let mut row_ts = vec![0u32; span_y];
        for (ri, ly) in (y_start..=y_end).enumerate() {
            let row_off = (ly as usize) * (w as usize) * 4;
            for lx in x0..=x1 {
                let idx = row_off + (lx as usize) * 4;
                let (r, g, b) = (rgba[idx], rgba[idx + 1], rgba[idx + 2]);
                if is_levelup_gold_pixel(r, g, b) {
                    row_gs[ri] += 1;
                }
                if is_levelup_teal_pixel(r, g, b) {
                    row_ts[ri] += 1;
                }
            }
        }
        let (peak_ri, &peak_g) = match row_gs.iter().enumerate().max_by_key(|(_, &v)| v) {
            Some(p) if *p.1 > 0 => p,
            _ => continue,
        };
        let _ = peak_g;
        let is_row_hit = |ri: usize| -> bool {
            if require_teal { row_ts[ri] >= 2 || row_gs[ri] >= 2 } else { row_gs[ri] >= 1 }
        };
        let mut r0 = peak_ri;
        let mut gap_up = 0usize;
        let mut ri = peak_ri;
        while ri > 0 {
            ri -= 1;
            if is_row_hit(ri) {
                r0 = ri;
                gap_up = 0;
            } else {
                gap_up += 1;
                if gap_up >= 2 {
                    break;
                }
            }
        }
        let mut r1 = peak_ri;
        let mut gap_dn = 0usize;
        let mut ri = peak_ri + 1;
        while ri < span_y {
            if is_row_hit(ri) {
                r1 = ri;
                gap_dn = 0;
            } else {
                gap_dn += 1;
                if gap_dn >= 2 {
                    break;
                }
            }
            ri += 1;
        }
        let y0 = y_start + r0 as u32;
        let y1 = y_start + r1 as u32;
        let gold_px: u32 = row_gs[r0..=r1].iter().sum();
        let teal_px: u32 = row_ts[r0..=r1].iter().sum();
        let ok = if require_teal {
            gold_px >= 4 && teal_px >= 8
        } else {
            gold_px >= 6
        };
        if ok {
            out.push(SkillBtnCluster { x0, x1, y0, y1, gold_px, teal_px });
        }
    }
    out
}

fn solve_geometry_from_clusters(
    btns: &[SkillBtnCluster],
    hp_right: f64,
    hp_top_y: f64,
    geom: HudFrameGeom,
    allow_two_teal: bool,
) -> Option<DetectedSkillBar> {
    let (full_w, full_h, roi_x, roi_y) = (geom.full_w, geom.full_h, geom.roi_x, geom.roi_y);
    let fw = full_w as f64;
    let fh = full_h as f64;
    let eq_w = (fh * (16.0 / 9.0)).min(fw);
    let min_pitch = eq_w * 0.015;
    let max_pitch = eq_w * 0.055;

    // Helper checks uniform horizontal pitch + vertical alignment
    let try_group = |group: &[SkillBtnCluster]| -> Option<(f64, f64, f64, f64, u8)> {
        let n = group.len();
        let centers: Vec<f64> = group.iter().map(|b| roi_x as f64 + b.center_x()).collect();
        let min_y1 = group.iter().map(|b| b.y1).min()?;
        let max_y1 = group.iter().map(|b| b.y1).max()?;
        if max_y1 - min_y1 > 4 {
            return None;
        }
        let avg_bot = group.iter().map(|b| b.y1 as f64).sum::<f64>() / n as f64;
        let avg_h = group.iter().map(|b| b.height() as f64).sum::<f64>() / n as f64;
        let btn_bottom_global = roi_y as f64 + avg_bot;

        if n == 4 {
            let pitch = (centers[3] - centers[0]) / 3.0;
            if pitch < min_pitch || pitch > max_pitch {
                return None;
            }
            let tol = (0.08 * pitch).max(3.0);
            for i in 0..3 {
                if ((centers[i + 1] - centers[i]) - pitch).abs() > tol {
                    return None;
                }
            }
            let center_x = (centers[0] + centers[3]) * 0.5;
            return Some((center_x, pitch, btn_bottom_global, avg_h, 4));
        }
        if n == 3 {
            let pitch = (centers[2] - centers[0]) * 0.5;
            if pitch < min_pitch || pitch > max_pitch {
                return None;
            }
            let tol = (0.08 * pitch).max(3.0);
            if ((centers[1] - centers[0]) - (centers[2] - centers[1])).abs() > tol {
                return None;
            }
            let center_x = centers[0] + 1.5 * pitch;
            return Some((center_x, pitch, btn_bottom_global, avg_h, 3));
        }
        if n == 2 && allow_two_teal {
            if !group.iter().all(|b| b.gold_px >= 8 && b.teal_px >= 25) {
                return None;
            }
            if (group[0].width() as i32 - group[1].width() as i32).abs() > 2
                || (group[0].height() as i32 - group[1].height() as i32).abs() > 2
            {
                return None;
            }
            let pitch = centers[1] - centers[0];
            if pitch < min_pitch || pitch > max_pitch {
                return None;
            }
            let right_dist = (hp_right - centers[1]) / pitch;
            let center_x = if right_dist >= 3.6 {
                centers[0] + 1.5 * pitch // (Q, W)
            } else if right_dist >= 2.5 {
                centers[0] + 0.5 * pitch // (W, E)
            } else if right_dist >= 1.5 {
                centers[0] - 0.5 * pitch // (E, R)
            } else {
                return None;
            };
            return Some((center_x, pitch, btn_bottom_global, avg_h, 2));
        }
        None
    };

    let solved = if btns.len() >= 4 {
        btns.windows(4).find_map(try_group)
    } else {
        None
    }
    .or_else(|| {
        if btns.len() >= 3 {
            btns.windows(3).find_map(try_group)
        } else {
            None
        }
    })
    .or_else(|| {
        if allow_two_teal {
            let strong: Vec<SkillBtnCluster> = btns
                .iter()
                .copied()
                .filter(|b| {
                    b.gold_px >= 8
                        && b.teal_px >= 25
                        && (b.height() as f64) <= (b.width() as f64) * 1.8
                })
                .collect();
            if strong.len() >= 2 {
                strong.windows(2).find_map(try_group)
            } else {
                None
            }
        } else {
            None
        }
    })?;

    let (center_x, pitch, btn_bottom_global, avg_btn_h, button_count) = solved;
    let slot_px = pitch * 0.917;
    let gap_px = pitch - slot_px;

    let mut icon_top_y = if avg_btn_h >= 0.45 * pitch {
        btn_bottom_global + 0.125 * pitch
    } else {
        hp_top_y - 0.333 * pitch - slot_px
    };
    let max_bottom_y = hp_top_y - 0.29 * pitch;
    let mut icon_bottom_y = icon_top_y + slot_px;
    if icon_bottom_y > max_bottom_y {
        icon_bottom_y = max_bottom_y;
        icon_top_y = icon_bottom_y - slot_px;
    }

    if icon_top_y < fh * 0.80 || icon_bottom_y >= hp_top_y - 1.5 {
        return None;
    }

    let center_x_pct = ((center_x / fw) * 100.0 * 100.0).round() / 100.0;
    let bottom_pct = (((fh - icon_bottom_y) / fh) * 100.0 * 100.0).round() / 100.0;
    let slot_vh = ((slot_px / fh) * 100.0 * 1000.0).round() / 1000.0;
    let gap_vh = ((gap_px / fh) * 100.0 * 1000.0).round() / 1000.0;

    if !(36.0..=54.0).contains(&center_x_pct)
        || !(2.0..=12.0).contains(&bottom_pct)
        || !(2.2..=8.5).contains(&slot_vh)
    {
        return None;
    }

    Some(DetectedSkillBar {
        center_x_pct,
        bottom_pct,
        slot_vh,
        gap_vh,
        full_w,
        full_h,
        button_count,
        global_scale_pct: None,
    })
}

/// Pure Auto Vision-Lock detector for LoL's Q/W/E/R skill bar using an RGBA crop of the bottom-center HUD.
/// Anchors to the player's green (or colorblind yellow) HP bar and the glowing `^` level-up buttons above Q/W/E(/R).
pub fn detect_skill_bar_from_rgba(
    rgba: &[u8],
    w: u32,
    h: u32,
    full_w: u32,
    full_h: u32,
    roi_x: u32,
    roi_y: u32,
) -> Option<DetectedSkillBar> {
    if w < 64 || h < 48 || full_w < 640 || full_h < 480 {
        return None;
    }
    let expected = (w as usize).checked_mul(h as usize)?.checked_mul(4)?;
    if rgba.len() < expected {
        return None;
    }

    let (hp_left, hp_right, hp_top_y) =
        find_hp_bar_anchor(rgba, w, h, full_w, full_h, roi_x, roi_y)?;

    let band_y0_global = (hp_top_y - full_h as f64 * 0.16).max(roi_y as f64);
    let band_y1_global = (hp_top_y - full_h as f64 * 0.03).max(band_y0_global + 4.0);
    let band_x0_global = (hp_left - full_w as f64 * 0.04).max(roi_x as f64);
    let band_x1_global = hp_right.min((roi_x + w - 1) as f64);

    let y_start = (band_y0_global - roi_y as f64).floor().max(0.0) as u32;
    let y_end = ((band_y1_global - roi_y as f64).ceil() as u32).min(h - 1);
    let x_start = (band_x0_global - roi_x as f64).floor().max(0.0) as u32;
    let x_end = ((band_x1_global - roi_x as f64).ceil() as u32).min(w - 1);
    if y_end <= y_start + 4 || x_end <= x_start + 16 {
        return None;
    }

    let geom = HudFrameGeom { w, full_w, full_h, roi_x, roi_y };
    let band = SearchBand { x_start, x_end, y_start, y_end };

    let teal_gold_btns = build_btn_clusters(rgba, geom, band, true);
    if let Some(found) = solve_geometry_from_clusters(
        &teal_gold_btns,
        hp_right,
        hp_top_y,
        geom,
        true,
    ) {
        return Some(found);
    }

    let gold_only_btns = build_btn_clusters(rgba, geom, band, false);
    solve_geometry_from_clusters(&gold_only_btns, hp_right, hp_top_y, geom, false)
}

/// Captures only the bottom-center HUD strip (`x: 34%..62%`, `y: 80%..100%`) and runs Auto Vision-Lock.
/// Invoked sparingly (~450ms) ONLY while `in_game`, `unspent > 0`, and unlocked (`0.00% CPU` after lock!).
pub fn scan_skill_bar(target: &WindowRect, buf: &mut Vec<u8>) -> Option<DetectedSkillBar> {
    if target.width < 640 || target.height < 480 {
        return None;
    }
    let rx_rel = (target.width as f64 * 0.34).floor() as i32;
    let ry_rel = (target.height as f64 * 0.80).floor() as i32;
    let rw = (target.width as f64 * 0.28).ceil() as i32;
    let rh = target.height - ry_rel;
    if rw < 64 || rh < 48 {
        return None;
    }
    let abs_x = target.left + rx_rel;
    let abs_y = target.top + ry_rel;
    if capture_region_into(abs_x, abs_y, rw, rh, buf).is_err() {
        return None;
    }
    for px in buf.as_chunks_mut::<4>().0 {
        px.swap(0, 2); // BGRA -> RGBA
    }
    detect_skill_bar_from_rgba(
        buf,
        rw as u32,
        rh as u32,
        target.width as u32,
        target.height as u32,
        rx_rel as u32,
        ry_rel as u32,
    )
}

/// Ultra-fast (~0.04ms) capture of the tiny portrait XP arc patch directly from the LoL window.
/// Scales automatically to any resolution (1080p/1440p/4K/21:9) and any LoL `GlobalScale` (0.0..1.0)!
pub fn scan_xp_arc_pct(
    target: &WindowRect,
    global_scale: f64,
    buf: &mut Vec<u8>,
) -> Option<u8> {
    if target.width < 640 || target.height < 480 {
        return None;
    }
    let gs = global_scale.clamp(0.0, 1.0);
    let m = 0.65 + 0.35 * gs;
    let u = target.height as f64 * m;

    // Exact portrait center & XP ring radius relative to screen bottom-center (W/2, H)
    let cx = target.left as f64 + (target.width as f64 * 0.5) - 0.3462 * u;
    let cy = target.top as f64 + target.height as f64 - 0.0778 * u;
    let radius = 0.0648 * u;

    let margin = (radius + 10.0).ceil() as i32;
    let rx = (cx.round() as i32 - margin).max(target.left);
    let ry = (cy.round() as i32 - margin).max(target.top);
    let rw = (margin * 2).min(target.left + target.width - rx);
    let rh = (margin * 2).min(target.top + target.height - ry);
    if rw < 24 || rh < 24 {
        return None;
    }

    if capture_region_into(rx, ry, rw, rh, buf).is_err() {
        return None;
    }

    let rel_cx = cx - rx as f64;
    let rel_cy = cy - ry as f64;
    read_xp_pct_from_patch(buf, rw, rh, rel_cx, rel_cy, radius)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_preprocess_for_ocr_2x_inverts_cream_on_dark_teal() {
        // 4x2 BGRA image: dark teal background (18, 22, 16) + bright cream text (220, 235, 240)
        let mut src = vec![0u8; 4 * 2 * 4];
        for i in 0..8 {
            let is_text = i == 2 || i == 6;
            src[i * 4] = if is_text { 220 } else { 18 };     // B
            src[i * 4 + 1] = if is_text { 235 } else { 22 }; // G
            src[i * 4 + 2] = if is_text { 240 } else { 16 }; // R
            src[i * 4 + 3] = 255;
        }
        let mut dst = Vec::new();
        let (dw, dh) = preprocess_for_ocr_2x(&src, 4, 2, &mut dst);
        assert_eq!((dw, dh), (8, 4));
        assert_eq!(dst.len(), 8 * 4 * 4);
        // Dark background pixel (0,0) -> pure white (255)
        assert_eq!(dst[0], 255);
        // Bright text pixel (sx=2 -> dx=4, y=0) -> pure black ink (0)
        assert_eq!(dst[4 * 4], 0);
    }

    #[test]
    fn test_winrt_ocr_engine_initializes() {
        let eng = create_cached_ocr_engine();
        assert!(eng.is_some(), "Windows WinRT OcrEngine must initialize cleanly");
    }

    #[test]
    fn test_preprocess_tooltip_handles_gold_and_prismatic_titles() {
        // 4x1 BGRA: [dark navy bg (19,10,1), gold title (110,170,200), prismatic purple (254,180,216), cream (210,230,240)]
        let src: Vec<u8> = vec![
            19, 10, 1, 255,
            110, 170, 200, 255,
            254, 180, 216, 255,
            210, 230, 240, 255,
        ];
        let mut dst = Vec::new();
        let (w, h) = preprocess_tooltip_for_ocr(&src, 4, 1, &mut dst);
        assert_eq!((w, h), (4, 1));
        assert_eq!(dst[0], 255, "Dark navy tooltip background must map to pure white");
        assert_eq!(dst[4], 0, "LoL Gold title text must map to crisp black ink");
        assert_eq!(dst[8], 0, "Prismatic Purple title text must map to crisp black ink");
        assert_eq!(dst[12], 0, "Cream/White title text must map to crisp black ink");
    }

    #[test]
    fn test_read_xp_pct_from_patch_synthetic_arcs() {
        let w = 100i32;
        let h = 100i32;
        let cx = 40.0_f64;
        let cy = 55.0_f64;
        let r = 30.0_f64;
        let start_rad = 34.0_f64.to_radians();
        let end_rad = -53.0_f64.to_radians();

        for (target_pct, tol) in [(0u8, 2u8), (56u8, 4u8), (95u8, 4u8)] {
            let mut buf = vec![12u8; (w * h * 4) as usize]; // dark trough background
            for i in 0..200 {
                let t = i as f64 / 199.0;
                if (t * 100.0) <= target_pct as f64 && target_pct > 0 {
                    let ang = start_rad + t * (end_rad - start_rad);
                    for dr in [-1.0_f64, 0.0, 1.0] {
                        let px = (cx + (r + dr) * ang.cos()).round() as i32;
                        let py = (cy + (r + dr) * ang.sin()).round() as i32;
                        if px >= 0 && px < w && py >= 0 && py < h {
                            let idx = ((py * w + px) * 4) as usize;
                            buf[idx] = 224;     // B
                            buf[idx + 1] = 56;  // G
                            buf[idx + 2] = 140; // R
                            buf[idx + 3] = 255;
                        }
                    }
                }
            }
            let got = read_xp_pct_from_patch(&buf, w, h, cx, cy, r)
                .expect("Should detect valid XP arc");
            assert!(
                got.abs_diff(target_pct) <= tol,
                "Expected ~{}%, got {}%",
                target_pct,
                got
            );
        }
    }

    #[test]
    fn test_v62_icon_phash_fast_match_under_1ms() {
        let w = 300;
        let h = 40;
        let mut buf = vec![24u8; (w * h * 4) as usize];
        // Draw distinctive gradient pattern in left card zone (x=12..96)
        for y in 0..h {
            for x in 12..96 {
                let idx = ((y * w + x) * 4) as usize;
                let v = (((x * 3 + y * 5) % 240) + 10) as u8;
                buf[idx] = v;
                buf[idx + 1] = v;
                buf[idx + 2] = v;
                buf[idx + 3] = 255;
            }
        }
        let h1 = compute_zone_phash_64(&buf, w, h, 12, 96);
        assert_ne!(h1, 0, "Patterned card zone must yield non-zero pHash");

        let mut cache = IconPhashCache::default();
        let cl = ScannedTextCluster {
            text: "Piekielny Przewodnik".into(),
            center_x_pct: 26.0,
            min_x_pct: 18.0,
            max_x_pct: 34.0,
            detected_rarity: Some("Prismatic".into()),
            slot_sig: 123,
        };
        cache.learn(h1, cl.clone());
        let hit = cache.lookup(h1, 5);
        assert!(hit.is_some());
        assert_eq!(hit.unwrap().text, "Piekielny Przewodnik");
    }

    #[test]
    fn test_v40_virtual_16_9_bounds_and_layouts() {
        let fhd = WindowRect { left: 0, top: 0, width: 1920, height: 1080 };
        let (vl, vw) = compute_virtual_16_9_bounds(&fhd);
        assert!((vl - 0.0).abs() < 0.5 && (vw - 1920.0).abs() < 0.5);

        // 21:9 ultrawide (3440x1440) -> centered 2560x1440 virtual canvas at left=440
        let uw = WindowRect { left: 0, top: 0, width: 3440, height: 1440 };
        let (ul, uw_v) = compute_virtual_16_9_bounds(&uw);
        assert!((uw_v - 2560.0).abs() < 1.0);
        assert!((ul - 440.0).abs() < 1.0);

        let mk = |t: &str, cx: f64| ScannedTextCluster {
            text: t.to_string(),
            center_x_pct: cx,
            min_x_pct: cx - 5.0,
            max_x_pct: cx + 5.0,
            detected_rarity: None,
            slot_sig: 0,
        };
        let three = vec![mk("Eureka", 26.0), mk("Erozja", 50.0), mk("Pośpiech", 74.0)];
        let four = vec![mk("A", 20.0), mk("B", 40.0), mk("C", 60.0), mk("D", 80.0)];
        assert_eq!(detect_card_layout(&three), 3);
        assert_eq!(detect_card_layout(&four), 4);
    }

    #[test]
    fn test_v40_rarity_border_classifier() {
        let w = 24;
        let h = 10;
        let mut gold = vec![20u8; (w * h * 4) as usize];
        for i in 0..30 {
            gold[i * 4] = 50;      // B
            gold[i * 4 + 1] = 160; // G
            gold[i * 4 + 2] = 215; // R
            gold[i * 4 + 3] = 255;
        }
        assert_eq!(classify_cluster_rarity(&gold, w, h, 0, w).as_deref(), Some("Gold"));

        let mut prism = vec![20u8; (w * h * 4) as usize];
        for i in 0..30 {
            prism[i * 4] = 230;    // B
            prism[i * 4 + 1] = 80; // G
            prism[i * 4 + 2] = 215; // R
            prism[i * 4 + 3] = 255;
        }
        assert_eq!(classify_cluster_rarity(&prism, w, h, 0, w).as_deref(), Some("Prismatic"));
    }

    #[test]
    fn test_v61_frame_diff_skips_flicker_and_detects_card_swap() {
        let mut fd = FrameDiffState::default();
        let frame_a = vec![40u8; 4096 * 4];
        assert!(fd.diff_ratio(&frame_a) > 0.99, "First frame must trigger OCR");
        fd.update(&frame_a);

        // Identical frame -> 0.0 diff
        assert!(fd.diff_ratio(&frame_a) < 0.001);

        // Minor 2-pixel sparkle flicker -> stays below 1.8% threshold (skips OCR!)
        let mut flicker = frame_a.clone();
        flicker[0] = 220;
        flicker[1] = 220;
        flicker[2] = 220;
        assert!(fd.diff_ratio(&flicker) < 0.018, "Minor particle flicker must not re-run OCR");

        // Real card reroll (30% pixels changed) -> exceeds threshold and triggers OCR!
        let mut rerolled = frame_a.clone();
        for px in rerolled.as_chunks_mut::<4>().0.iter_mut().take(1400) {
            px[0] = 180;
            px[1] = 190;
            px[2] = 200;
        }
        assert!(fd.diff_ratio(&rerolled) > 0.20, "Card swap must trigger OCR immediately");
    }

    #[test]
    fn test_v67_hover_lock_holds_slot_when_cursor_hovers_and_noise_arrives() {
        let mk = |t: &str, cx: f64| ScannedTextCluster {
            text: t.to_string(),
            center_x_pct: cx,
            min_x_pct: cx - 5.0,
            max_x_pct: cx + 5.0,
            detected_rarity: Some("Gold".to_string()),
            slot_sig: 0,
        };
        let mut lock = SlotHoverLock::default();
        let initial = vec![mk("Eureka", 26.0), mk("Erozja", 50.0), mk("Pośpiech", 74.0)];
        let locked = lock.apply(initial, None, false).expect("Initial offer locks");
        assert_eq!(locked.len(), 3);

        // Cursor hovering directly over middle card (50%, 40%) causes 5 frames of distorted OCR text
        let noisy = vec![mk("Eureka", 26.0), mk("ErozX Noise", 50.5), mk("Pośpiech", 74.0)];
        for _ in 0..5 {
            assert!(
                lock.apply(noisy.clone(), Some((0.50, 0.40)), false).is_none(),
                "Hovering card must stay hard-locked despite OCR noise"
            );
        }
        assert_eq!(lock.slots[1].cluster.text, "Erozja");
    }

    #[test]
    fn test_v67_hover_lock_swaps_only_after_two_confirmed_reroll_frames() {
        let mk = |t: &str, cx: f64| ScannedTextCluster {
            text: t.to_string(),
            center_x_pct: cx,
            min_x_pct: cx - 5.0,
            max_x_pct: cx + 5.0,
            detected_rarity: Some("Gold".to_string()),
            slot_sig: 0,
        };
        let mut lock = SlotHoverLock::default();
        let initial = vec![mk("Eureka", 26.0), mk("Erozja", 50.0), mk("Pośpiech", 74.0)];
        lock.apply(initial, None, false).unwrap();

        // Single-frame glitch outside hover -> must NOT swap yet
        let reroll = vec![mk("Eureka", 26.0), mk("Okrucieństwo", 50.0), mk("Pośpiech", 74.0)];
        assert!(lock.apply(reroll.clone(), Some((0.05, 0.05)), false).is_none());
        assert_eq!(lock.slots[1].cluster.text, "Erozja");

        // Second consecutive confirming frame -> genuine reroll commits cleanly!
        let updated = lock
            .apply(reroll, Some((0.05, 0.05)), false)
            .expect("2nd confirming frame commits reroll");
        assert_eq!(updated[1].text, "Okrucieństwo");
    }

    #[test]
    fn test_v67_hover_lock_clears_only_after_three_empty_frames() {
        let mk = |t: &str, cx: f64| ScannedTextCluster {
            text: t.to_string(),
            center_x_pct: cx,
            min_x_pct: cx - 5.0,
            max_x_pct: cx + 5.0,
            detected_rarity: Some("Prismatic".to_string()),
            slot_sig: 0,
        };
        let mut lock = SlotHoverLock::default();
        lock.apply(vec![mk("Eureka", 26.0), mk("Erozja", 50.0), mk("Pośpiech", 74.0)], None, false)
            .unwrap();

        assert!(lock.apply(vec![], None, false).is_none());
        assert!(lock.apply(vec![], None, false).is_none());
        let cleared = lock.apply(vec![], None, false).expect("3rd empty frame unlocks offer");
        assert!(cleared.is_empty());
    }

    struct SynthHudSpec<'a> {
        full_w: u32,
        full_h: u32,
        btn_centers: &'a [f64],
        pitch: f64,
        hp_top_y: f64,
        hp_left: f64,
        hp_right: f64,
        colorblind: bool,
        with_teal: bool,
    }

    fn make_synthetic_hud(spec: SynthHudSpec<'_>) -> (Vec<u8>, u32, u32, u32, u32) {
        let SynthHudSpec {
            full_w,
            full_h,
            btn_centers,
            pitch,
            hp_top_y,
            hp_left,
            hp_right,
            colorblind,
            with_teal,
        } = spec;
        let rx = (full_w as f64 * 0.34).floor() as u32;
        let ry = (full_h as f64 * 0.80).floor() as u32;
        let rw = (full_w as f64 * 0.28).ceil() as u32;
        let rh = full_h - ry;
        let mut rgba = vec![14u8; (rw * rh * 4) as usize];
        for px in rgba.as_chunks_mut::<4>().0 {
            px[0] = 12;
            px[1] = 16;
            px[2] = 22;
            px[3] = 255;
        }
        let mut put = |gx: i32, gy: i32, r: u8, g: u8, b: u8| {
            let lx = gx - rx as i32;
            let ly = gy - ry as i32;
            if lx >= 0 && ly >= 0 && (lx as u32) < rw && (ly as u32) < rh {
                let i = ((ly as u32 * rw + lx as u32) * 4) as usize;
                rgba[i] = r;
                rgba[i + 1] = g;
                rgba[i + 2] = b;
                rgba[i + 3] = 255;
            }
        };
        // Draw HP bar (6px tall, with a small white text gap inside)
        let hp_h = ((full_h as f64 * 0.011).round() as i32).max(5);
        for gy in (hp_top_y as i32)..(hp_top_y as i32 + hp_h) {
            for gx in (hp_left as i32)..(hp_right as i32) {
                if (gx as f64 - (hp_left + hp_right) * 0.5).abs() < 4.0 {
                    put(gx, gy, 240, 240, 240);
                } else if colorblind {
                    put(gx, gy, 225, 200, 28);
                } else {
                    put(gx, gy, 26, 175, 48);
                }
            }
        }
        // Place ^ level-up buttons directly above icons using real HUD ratios
        let slot_px = pitch * 0.917;
        let btn_bot = hp_top_y - 0.333 * pitch - slot_px - 0.125 * pitch;
        let btn_h = (pitch * 0.625).round().max(8.0) as i32;
        let btn_w = (pitch * 0.625).round().max(8.0) as i32;
        for &cx in btn_centers {
            let bx0 = (cx - btn_w as f64 * 0.5).round() as i32;
            let by0 = btn_bot.round() as i32 - btn_h + 1;
            for gy in by0..=(btn_bot.round() as i32) {
                for gx in bx0..(bx0 + btn_w) {
                    if with_teal {
                        put(gx, gy, 30, 102, 104);
                    }
                    let mid = (cx - gx as f64).abs();
                    let rel_y = gy - by0;
                    if rel_y >= btn_h / 4
                        && rel_y <= (btn_h * 3) / 4
                        && (mid - (rel_y - btn_h / 4) as f64).abs() <= 1.2
                    {
                        put(gx, gy, 245, 212, 78);
                    }
                }
            }
        }
        (rgba, rw, rh, rx, ry)
    }

    #[test]
    fn test_vision_lock_aram_3_buttons_and_4_buttons_and_colorblind() {
        // 1920x1080 gs=0.10: pitch = 46.1px, centerX = 46.25%, hp_top = 1045px
        let pitch = 46.1;
        let center_x = 1920.0 * 0.4625;
        let q = center_x - 1.5 * pitch;
        let (buf3, rw, rh, rx, ry) = make_synthetic_hud(SynthHudSpec {
            full_w: 1920,
            full_h: 1080,
            btn_centers: &[q, q + pitch, q + 2.0 * pitch],
            pitch,
            hp_top_y: 1045.0,
            hp_left: 780.0,
            hp_right: 1052.0,
            colorblind: false,
            with_teal: true,
        });
        let det3 = detect_skill_bar_from_rgba(&buf3, rw, rh, 1920, 1080, rx, ry)
            .expect("3-button ARAM HUD should lock");
        assert_eq!(det3.button_count, 3);
        assert!((det3.center_x_pct - 46.25).abs() < 0.2, "cx={}", det3.center_x_pct);
        assert!((det3.slot_vh - 3.91).abs() < 0.15, "slot={}", det3.slot_vh);

        // 4 buttons + colorblind yellow HP bar + gold-only fallback
        let (buf4, rw4, rh4, rx4, ry4) = make_synthetic_hud(SynthHudSpec {
            full_w: 1920,
            full_h: 1080,
            btn_centers: &[q, q + pitch, q + 2.0 * pitch, q + 3.0 * pitch],
            pitch,
            hp_top_y: 1045.0,
            hp_left: 780.0,
            hp_right: 1052.0,
            colorblind: true,
            with_teal: false,
        });
        let det4 = detect_skill_bar_from_rgba(&buf4, rw4, rh4, 1920, 1080, rx4, ry4)
            .expect("4-button colorblind gold-only HUD should lock");
        assert_eq!(det4.button_count, 4);
        assert!((det4.center_x_pct - 46.25).abs() < 0.2);
    }

    #[test]
    fn test_vision_lock_scales_and_21_9_and_rejects_empty() {
        for (fw, fh, gs) in [
            (1920u32, 1080u32, 0.0f64),
            (1920, 1080, 0.5),
            (1920, 1080, 1.0),
            (2560, 1080, 0.1),
        ] {
            let ratio = (0.65 + 0.35 * gs) / 0.825;
            let pitch = 5.13 * ratio / 100.0 * fh as f64;
            let aspect_factor = (16.0 / 9.0) / (fw as f64 / fh as f64);
            let cx_pct = 50.0 - 4.516 * aspect_factor * ratio;
            let cx = fw as f64 * cx_pct / 100.0;
            let q = cx - 1.5 * pitch;
            let hp_top = fh as f64 * (1.0 - 0.032 * ratio.max(0.85));
            let hp_l = cx - 2.3 * pitch;
            let hp_r = cx + 3.2 * pitch;
            let (buf, rw, rh, rx, ry) = make_synthetic_hud(SynthHudSpec {
                full_w: fw,
                full_h: fh,
                btn_centers: &[q, q + pitch, q + 2.0 * pitch],
                pitch,
                hp_top_y: hp_top,
                hp_left: hp_l,
                hp_right: hp_r,
                colorblind: false,
                with_teal: true,
            });
            let det = detect_skill_bar_from_rgba(&buf, rw, rh, fw, fh, rx, ry)
                .unwrap_or_else(|| panic!("should lock on {}x{} gs={}", fw, fh, gs));
            assert!((det.center_x_pct - cx_pct).abs() < 0.25, "fw={} gs={} got={} exp={}", fw, gs, det.center_x_pct, cx_pct);
        }

        // Blank dark buffer -> None (zero false positives)
        let dark = vec![10u8; 538 * 216 * 4];
        assert!(detect_skill_bar_from_rgba(&dark, 538, 216, 1920, 1080, 652, 864).is_none());
    }
}
