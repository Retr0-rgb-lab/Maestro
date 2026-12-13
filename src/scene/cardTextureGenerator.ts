import * as THREE from "three";
import { COLORS } from "../core/tokens";
import type { SpatialCard, SpatialCardKind } from "../core/types";

export const CARD_TEXTURE_WIDTH = 768;
export const CARD_TEXTURE_HEIGHT = 480;

export type CardTextureDescriptor = Pick<
  SpatialCard,
  "kind" | "title" | "subtitle" | "accentColor"
> & {
  previewDataUrl?: string;
};

const textureCache = new Map<string, THREE.CanvasTexture>();

const DEFAULT_TITLES: Record<SpatialCardKind, { title: string; subtitle: string; accent: string }> = {
  code: { title: "Maestro", subtitle: "main.py · Spatial SDK", accent: COLORS.STARK_CYAN },
  browser: { title: "Browser", subtitle: "maestro.spatial/docs", accent: COLORS.STARK_CYAN },
  notes: { title: "Notes", subtitle: "Sprint Planning", accent: COLORS.ARC_AMBER },
  terminal: { title: "Terminal", subtitle: "zsh · ~/SpatialOS", accent: COLORS.STARK_CYAN },
  music: { title: "Music", subtitle: "Solar Wind · Nova", accent: COLORS.SIGNAL_CRIMSON },
  telemetry: { title: "Telemetry", subtitle: "Stark System Core", accent: COLORS.STARK_CYAN },
  ai: { title: "AI Assistant", subtitle: "JARVIS Spatial Core", accent: "#A855F7" },
  media: { title: "Media", subtitle: "Horizon Pulse · Atmos", accent: "#818CF8" },
  globe: { title: "Telemetry Globe", subtitle: "37.77° N · 122.41° W", accent: COLORS.STARK_CYAN },
  analytics: { title: "Analytics", subtitle: "Gesture Pipeline v0.1", accent: COLORS.STARK_CYAN },
};

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function fillRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string | CanvasGradient
): void {
  drawRoundedRectPath(ctx, x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
}

function strokeRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  stroke: string,
  lineWidth = 1
): void {
  drawRoundedRectPath(ctx, x, y, w, h, r);
  ctx.strokeStyle = stroke;
  ctx.lineWidth = lineWidth;
  ctx.stroke();
}

function drawCardShell(
  ctx: CanvasRenderingContext2D,
  title: string,
  subtitle: string,
  accent: string
): void {
  const W = CARD_TEXTURE_WIDTH;
  const H = CARD_TEXTURE_HEIGHT;

  ctx.clearRect(0, 0, W, H);
  ctx.save();
  drawRoundedRectPath(ctx, 0, 0, W, H, 22);
  ctx.clip();

  // Deep obsidian glass gradient base
  const bgGrad = ctx.createLinearGradient(0, 0, W, H);
  bgGrad.addColorStop(0, "#0B1322");
  bgGrad.addColorStop(0.5, "#08101C");
  bgGrad.addColorStop(1, "#050912");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // Subtle ambient specular sheen at top
  const sheen = ctx.createRadialGradient(W * 0.5, 0, 20, W * 0.5, 0, W * 0.72);
  sheen.addColorStop(0, "rgba(56, 232, 255, 0.11)");
  sheen.addColorStop(1, "rgba(56, 232, 255, 0)");
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, W, H * 0.5);

  // Subtle technical micro-grid
  ctx.strokeStyle = "rgba(56, 232, 255, 0.035)";
  ctx.lineWidth = 1;
  for (let gx = 48; gx < W; gx += 48) {
    ctx.beginPath();
    ctx.moveTo(gx, 52);
    ctx.lineTo(gx, H);
    ctx.stroke();
  }
  for (let gy = 52; gy < H; gy += 48) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(W, gy);
    ctx.stroke();
  }

  // Top Header Bar
  ctx.fillStyle = "rgba(13, 24, 41, 0.88)";
  ctx.fillRect(0, 0, W, 52);
  ctx.strokeStyle = "rgba(56, 232, 255, 0.16)";
  ctx.beginPath();
  ctx.moveTo(0, 52.5);
  ctx.lineTo(W, 52.5);
  ctx.stroke();

  // Accent badge glyph on header left
  fillRoundedRect(ctx, 20, 14, 24, 24, 7, "rgba(56, 232, 255, 0.14)");
  strokeRoundedRect(ctx, 20, 14, 24, 24, 7, accent, 1.2);
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(32, 26, 4.5, 0, Math.PI * 2);
  ctx.fill();

  // Title & Subtitle
  ctx.font = '600 18px "Inter", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = COLORS.MIST_WHITE;
  ctx.textBaseline = "middle";
  ctx.fillText(title, 56, 26);

  ctx.font = '500 13px "JetBrains Mono", "Consolas", monospace';
  ctx.fillStyle = COLORS.SLATE_SECONDARY;
  const titleW = ctx.measureText(title).width;
  if (subtitle) {
    ctx.fillText(`·  ${subtitle}`, 68 + titleW, 27);
  }

  // Right status indicators (anti-WIMP: no tiny close buttons)
  ctx.fillStyle = "rgba(56, 232, 255, 0.25)";
  ctx.fillRect(W - 76, 24, 18, 3);
  strokeRoundedRect(ctx, W - 46, 19, 14, 14, 3, "rgba(139, 157, 181, 0.55)", 1.3);

  // Inner glass rim
  strokeRoundedRect(ctx, 1, 1, W - 2, H - 2, 21, "rgba(56, 232, 255, 0.22)", 1.5);
}

function renderCodeCard(ctx: CanvasRenderingContext2D): void {
  const W = CARD_TEXTURE_WIDTH;
  const H = CARD_TEXTURE_HEIGHT;

  // Left icon rail
  ctx.fillStyle = "rgba(9, 17, 30, 0.9)";
  ctx.fillRect(0, 52, 56, H - 52);
  ctx.strokeStyle = "rgba(56, 232, 255, 0.12)";
  ctx.beginPath();
  ctx.moveTo(56.5, 52);
  ctx.lineTo(56.5, H);
  ctx.stroke();

  const railIcons = [84, 132, 180, 228, 376, 424];
  railIcons.forEach((cy, idx) => {
    const active = idx === 1;
    if (active) {
      fillRoundedRect(ctx, 10, cy - 16, 36, 32, 8, "rgba(56, 232, 255, 0.16)");
      strokeRoundedRect(ctx, 10, cy - 16, 36, 32, 8, "rgba(56, 232, 255, 0.45)", 1);
    }
    ctx.strokeStyle = active ? COLORS.STARK_CYAN : "rgba(139, 157, 181, 0.55)";
    ctx.lineWidth = 1.8;
    ctx.strokeRect(21, cy - 7, 14, 14);
  });

  // File tab bar
  ctx.fillStyle = "rgba(12, 22, 38, 0.8)";
  ctx.fillRect(56, 52, 412, 36);
  fillRoundedRect(ctx, 64, 58, 128, 28, 6, "rgba(21, 36, 58, 0.95)");
  ctx.font = '500 13px "JetBrains Mono", "Consolas", monospace';
  ctx.fillStyle = COLORS.MIST_WHITE;
  ctx.fillText("main.py", 82, 73);
  ctx.fillStyle = COLORS.STARK_CYAN;
  ctx.fillRect(64, 84, 128, 2);

  ctx.fillStyle = COLORS.SLATE_SECONDARY;
  ctx.fillText("stage_rail.ts", 206, 73);

  // Code lines
  const codeLines: Array<Array<{ text: string; color: string }>> = [
    [
      { text: "import ", color: "#7DD3FC" },
      { text: "maestro", color: COLORS.MIST_WHITE },
    ],
    [
      { text: "from ", color: "#7DD3FC" },
      { text: "spatial ", color: COLORS.MIST_WHITE },
      { text: "import ", color: "#7DD3FC" },
      { text: "Stage", color: COLORS.STARK_CYAN },
    ],
    [],
    [
      { text: "def ", color: "#C084FC" },
      { text: "init_workspace", color: COLORS.ARC_AMBER },
      { text: "():", color: COLORS.MIST_WHITE },
    ],
    [
      { text: "    stage = ", color: COLORS.MIST_WHITE },
      { text: "Stage", color: COLORS.STARK_CYAN },
      { text: "(depth=", color: COLORS.MIST_WHITE },
      { text: "0", color: "#FCA5A5" },
      { text: ", fov=", color: COLORS.MIST_WHITE },
      { text: "44", color: "#FCA5A5" },
      { text: ")", color: COLORS.MIST_WHITE },
    ],
    [
      { text: "    stage.enable_gestures(hz=", color: COLORS.MIST_WHITE },
      { text: "60", color: "#FCA5A5" },
      { text: ")", color: COLORS.MIST_WHITE },
    ],
    [
      { text: "    ", color: COLORS.MIST_WHITE },
      { text: "return ", color: "#C084FC" },
      { text: "stage.mount()", color: COLORS.MIST_WHITE },
    ],
    [],
    [
      { text: "if ", color: "#C084FC" },
      { text: '__name__ == "__main__":', color: "#86EFAC" },
    ],
    [{ text: "    init_workspace()", color: COLORS.STARK_CYAN }],
    [
      { text: "    # Active Strike Box ready", color: COLORS.SLATE_SECONDARY },
    ],
  ];

  ctx.font = '400 14px "JetBrains Mono", "Consolas", monospace';
  codeLines.forEach((tokens, i) => {
    const y = 114 + i * 28;
    ctx.fillStyle = "rgba(139, 157, 181, 0.45)";
    ctx.fillText(String(i + 1).padStart(2, " "), 70, y);

    let x = 104;
    for (const tok of tokens) {
      ctx.fillStyle = tok.color;
      ctx.fillText(tok.text, x, y);
      x += ctx.measureText(tok.text).width;
    }
  });

  // Right documentation sidebar
  const sideX = 468;
  ctx.fillStyle = "rgba(10, 19, 34, 0.85)";
  ctx.fillRect(sideX, 52, W - sideX, H - 52);
  ctx.strokeStyle = "rgba(56, 232, 255, 0.14)";
  ctx.beginPath();
  ctx.moveTo(sideX + 0.5, 52);
  ctx.lineTo(sideX + 0.5, H);
  ctx.stroke();

  ctx.font = '600 17px "Inter", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = COLORS.MIST_WHITE;
  ctx.fillText("Maestro Spatial SDK", sideX + 24, 92);

  ctx.font = '400 13px "Inter", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = COLORS.SLATE_SECONDARY;
  ctx.fillText("Low-latency hand tracking and", sideX + 24, 122);
  ctx.fillText("layered 3D perspective windows.", sideX + 24, 142);

  const bullets = [
    "Stage & Wings 22° perspective rail",
    "Magnetic Z-axis focus elevation",
    "60 FPS 1-Euro cursor filtering",
  ];
  bullets.forEach((text, i) => {
    const y = 180 + i * 26;
    ctx.fillStyle = COLORS.STARK_CYAN;
    ctx.beginPath();
    ctx.arc(sideX + 29, y, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#CBD5E1";
    ctx.fillText(text, sideX + 42, y);
  });

  // Constellation node diagram at bottom right
  const cx = sideX + (W - sideX) / 2;
  const cy = 356;
  [26, 52, 76].forEach((r, idx) => {
    ctx.strokeStyle = `rgba(56, 232, 255, ${0.38 - idx * 0.1})`;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  });

  const nodes = [
    [cx - 64, cy - 32],
    [cx + 66, cy - 28],
    [cx - 72, cy + 28],
    [cx + 62, cy + 32],
    [cx, cy - 58],
  ];
  ctx.strokeStyle = "rgba(56, 232, 255, 0.25)";
  nodes.forEach(([nx, ny]) => {
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(nx, ny);
    ctx.stroke();

    ctx.fillStyle = COLORS.OBSIDIAN_DEEP;
    ctx.beginPath();
    ctx.arc(nx, ny, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = COLORS.STARK_CYAN;
    ctx.stroke();
  });

  ctx.fillStyle = COLORS.STARK_CYAN;
  ctx.beginPath();
  ctx.arc(cx, cy, 8, 0, Math.PI * 2);
  ctx.fill();
}

function renderTelemetryCard(ctx: CanvasRenderingContext2D): void {
  const W = CARD_TEXTURE_WIDTH;
  const cx = 216;
  const cy = 266;

  // Stark concentric circular gauge
  const rings = [
    { r: 142, color: "rgba(56, 232, 255, 0.18)", width: 2 },
    { r: 122, color: "rgba(56, 232, 255, 0.35)", width: 6 },
    { r: 96, color: "rgba(56, 232, 255, 0.22)", width: 2 },
    { r: 74, color: "rgba(255, 176, 32, 0.4)", width: 3 },
  ];
  rings.forEach((ring) => {
    ctx.strokeStyle = ring.color;
    ctx.lineWidth = ring.width;
    ctx.beginPath();
    ctx.arc(cx, cy, ring.r, 0, Math.PI * 2);
    ctx.stroke();
  });

  // Active cyan progress arc
  ctx.strokeStyle = COLORS.STARK_CYAN;
  ctx.lineWidth = 12;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(cx, cy, 122, -Math.PI * 0.78, Math.PI * 0.62);
  ctx.stroke();
  ctx.lineCap = "butt";

  // Tick marks
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    const inner = i % 3 === 0 ? 132 : 137;
    ctx.strokeStyle = i % 3 === 0 ? COLORS.STARK_CYAN : "rgba(56, 232, 255, 0.32)";
    ctx.lineWidth = i % 3 === 0 ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
    ctx.lineTo(cx + Math.cos(a) * 145, cy + Math.sin(a) * 145);
    ctx.stroke();
  }

  // Center readout
  ctx.textAlign = "center";
  ctx.font = '700 56px "Inter", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = COLORS.MIST_WHITE;
  ctx.fillText("60", cx, cy - 4);
  ctx.font = '600 15px "JetBrains Mono", "Consolas", monospace';
  ctx.fillStyle = COLORS.STARK_CYAN;
  ctx.fillText("FPS · LOCK", cx, cy + 34);
  ctx.textAlign = "left";

  // Right side telemetry stats
  const rx = 410;
  const barW = W - rx - 42;

  ctx.font = '600 14px "JetBrains Mono", "Consolas", monospace';
  ctx.fillStyle = COLORS.SLATE_SECONDARY;
  ctx.fillText("CPU LOAD", rx, 108);
  ctx.font = '700 42px "Inter", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = COLORS.MIST_WHITE;
  ctx.fillText("24%", rx, 148);
  ctx.font = '500 13px "JetBrains Mono", "Consolas", monospace';
  ctx.fillStyle = COLORS.STARK_CYAN;
  ctx.fillText("8.2 ms inference", rx + 115, 148);

  fillRoundedRect(ctx, rx, 174, barW, 12, 6, "rgba(255, 255, 255, 0.08)");
  fillRoundedRect(ctx, rx, 174, barW * 0.36, 12, 6, COLORS.STARK_CYAN);

  ctx.font = '600 14px "JetBrains Mono", "Consolas", monospace';
  ctx.fillStyle = COLORS.SLATE_SECONDARY;
  ctx.fillText("MEMORY", rx, 224);
  ctx.font = '700 32px "Inter", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = COLORS.MIST_WHITE;
  ctx.fillText("12.4 GB", rx, 260);
  ctx.font = '500 13px "JetBrains Mono", "Consolas", monospace';
  ctx.fillStyle = COLORS.ARC_AMBER;
  ctx.fillText("/ 32.0 GB", rx + 142, 260);

  fillRoundedRect(ctx, rx, 284, barW, 12, 6, "rgba(255, 255, 255, 0.08)");
  fillRoundedRect(ctx, rx, 284, barW * 0.48, 12, 6, COLORS.ARC_AMBER);

  // Waveform box
  fillRoundedRect(ctx, rx, 326, barW, 108, 12, "rgba(10, 20, 36, 0.88)");
  strokeRoundedRect(ctx, rx, 326, barW, 108, 12, "rgba(56, 232, 255, 0.22)", 1);
  ctx.font = '500 12px "JetBrains Mono", "Consolas", monospace';
  ctx.fillStyle = COLORS.SLATE_SECONDARY;
  ctx.fillText("SIGNAL SPECTRUM · 60 HZ", rx + 14, 346);

  ctx.strokeStyle = COLORS.STARK_CYAN;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  const baseLine = 398;
  for (let i = 0; i <= 52; i++) {
    const px = rx + 14 + (i / 52) * (barW - 28);
    const amp =
      Math.sin(i * 0.55) * 14 * Math.exp(-Math.pow((i - 26) / 14, 2)) +
      Math.cos(i * 1.1) * 5;
    const py = baseLine - amp;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.stroke();
}

function renderNotesCard(ctx: CanvasRenderingContext2D): void {
  const W = CARD_TEXTURE_WIDTH;
  fillRoundedRect(ctx, 28, 76, W - 56, 372, 16, "rgba(16, 26, 44, 0.65)");
  strokeRoundedRect(ctx, 28, 76, W - 56, 372, 16, "rgba(255, 176, 32, 0.25)", 1);

  ctx.font = '700 26px "Inter", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = COLORS.MIST_WHITE;
  ctx.fillText("Sprint Planning · Maestro v0.1", 56, 120);

  ctx.font = '500 13px "JetBrains Mono", "Consolas", monospace';
  ctx.fillStyle = COLORS.ARC_AMBER;
  ctx.fillText("ACTIVE MILESTONE  ·  UPDATED 2M AGO", 56, 150);

  const items = [
    { done: true, text: "Pinch hysteresis & 1-Euro cursor filter" },
    { done: true, text: "Stage & Wings ±22° perspective rail" },
    { done: false, text: "Magnetic Z-axis focus elevation (+0.22m)" },
    { done: false, text: "Concave Orbit cylindrical wall & swipe inertia" },
    { done: false, text: "WGC native window live texture bridge" },
  ];

  items.forEach((item, idx) => {
    const y = 204 + idx * 44;
    if (item.done) {
      fillRoundedRect(ctx, 56, y - 11, 22, 22, 6, "rgba(56, 232, 255, 0.2)");
      strokeRoundedRect(ctx, 56, y - 11, 22, 22, 6, COLORS.STARK_CYAN, 1.4);
      ctx.strokeStyle = COLORS.STARK_CYAN;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(61, y);
      ctx.lineTo(65, y + 5);
      ctx.lineTo(73, y - 5);
      ctx.stroke();
    } else {
      strokeRoundedRect(ctx, 56, y - 11, 22, 22, 6, "rgba(255, 176, 32, 0.7)", 1.4);
    }

    ctx.font = '500 18px "Inter", "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = item.done ? COLORS.SLATE_SECONDARY : COLORS.MIST_WHITE;
    ctx.fillText(item.text, 94, y);
  });

  // Tag pills at bottom
  const tags = ["#spatial-os", "#gesture-hig", "#stage-wings"];
  let tx = 56;
  ctx.font = '500 13px "JetBrains Mono", "Consolas", monospace';
  tags.forEach((tag) => {
    const tw = ctx.measureText(tag).width + 24;
    fillRoundedRect(ctx, tx, 404, tw, 28, 14, "rgba(56, 232, 255, 0.1)");
    strokeRoundedRect(ctx, tx, 404, tw, 28, 14, "rgba(56, 232, 255, 0.3)", 1);
    ctx.fillStyle = COLORS.STARK_CYAN;
    ctx.fillText(tag, tx + 12, 418);
    tx += tw + 12;
  });
}

function renderBrowserCard(ctx: CanvasRenderingContext2D): void {
  const W = CARD_TEXTURE_WIDTH;
  // Address bar
  fillRoundedRect(ctx, 28, 70, W - 56, 42, 12, "rgba(10, 18, 32, 0.92)");
  strokeRoundedRect(ctx, 28, 70, W - 56, 42, 12, "rgba(56, 232, 255, 0.24)", 1);
  ctx.font = '500 14px "JetBrains Mono", "Consolas", monospace';
  ctx.fillStyle = COLORS.STARK_CYAN;
  ctx.fillText("HTTPS", 48, 91);
  ctx.fillStyle = COLORS.MIST_WHITE;
  ctx.fillText("maestro.spatial/docs/architecture", 104, 91);

  // Hero banner
  const heroGrad = ctx.createLinearGradient(28, 128, W - 28, 282);
  heroGrad.addColorStop(0, "#0F2442");
  heroGrad.addColorStop(1, "#091224");
  fillRoundedRect(ctx, 28, 128, W - 56, 152, 16, heroGrad);
  strokeRoundedRect(ctx, 28, 128, W - 56, 152, 16, "rgba(56, 232, 255, 0.22)", 1);

  // Orbital arc illustration in hero
  ctx.strokeStyle = "rgba(56, 232, 255, 0.35)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(W - 148, 212, 72, Math.PI * 0.9, Math.PI * 2.1);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(W - 148, 212, 44, 0, Math.PI * 2);
  ctx.stroke();

  ctx.font = '700 24px "Inter", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = COLORS.MIST_WHITE;
  ctx.fillText("Spatial Computing Shell", 56, 178);
  ctx.font = '400 15px "Inter", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = COLORS.SLATE_SECONDARY;
  ctx.fillText("Stark Precision × visionOS Clarity for desktop workflows", 56, 212);
  fillRoundedRect(ctx, 56, 232, 138, 30, 8, "rgba(56, 232, 255, 0.16)");
  strokeRoundedRect(ctx, 56, 232, 138, 30, 8, COLORS.STARK_CYAN, 1);
  ctx.font = '600 13px "Inter", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = COLORS.STARK_CYAN;
  ctx.fillText("Read Spec →", 78, 247);

  // Two lower content cards
  const cols = [
    { x: 28, title: "Gesture State Machine", desc: "60Hz pinch, flick & rotary dial" },
    { x: 396, title: "Orbit Mission Control", desc: "Concave cylindrical 3D wall" },
  ];
  cols.forEach((col) => {
    fillRoundedRect(ctx, col.x, 298, 344, 148, 14, "rgba(13, 24, 42, 0.85)");
    strokeRoundedRect(ctx, col.x, 298, 344, 148, 14, "rgba(56, 232, 255, 0.18)", 1);
    ctx.font = '600 17px "Inter", "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = COLORS.MIST_WHITE;
    ctx.fillText(col.title, col.x + 22, 336);
    ctx.font = '400 14px "Inter", "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = COLORS.SLATE_SECONDARY;
    ctx.fillText(col.desc, col.x + 22, 368);
    fillRoundedRect(ctx, col.x + 22, 396, 180, 8, 4, "rgba(56, 232, 255, 0.25)");
    fillRoundedRect(ctx, col.x + 22, 414, 120, 8, 4, "rgba(139, 157, 181, 0.2)");
  });
}

function renderTerminalCard(ctx: CanvasRenderingContext2D): void {
  const W = CARD_TEXTURE_WIDTH;
  fillRoundedRect(ctx, 24, 72, W - 48, 382, 14, "rgba(4, 8, 15, 0.94)");
  strokeRoundedRect(ctx, 24, 72, W - 48, 382, 14, "rgba(56, 232, 255, 0.2)", 1);

  const lines: Array<{ text: string; color: string }> = [
    { text: "maestro@spatial-os:~/Maestro$ cargo tauri dev", color: COLORS.STARK_CYAN },
    { text: "  Compiling maestro-shell v0.1.0 (release)", color: COLORS.SLATE_SECONDARY },
    { text: "  [OK] WGC window capture bridge active (60.0 Hz)", color: "#4ADE80" },
    { text: "  [OK] MediaPipe hand landmarker initialized", color: "#4ADE80" },
    { text: "  [OK] Active Strike Box: x[0.175..0.825] y[0.35..0.85]", color: COLORS.MIST_WHITE },
    { text: "", color: COLORS.MIST_WHITE },
    { text: "maestro@spatial-os:~/Maestro$ npx vitest run", color: COLORS.STARK_CYAN },
    { text: "  PASS  src/gesture/gestureFSM.test.ts (12 tests)", color: "#4ADE80" },
    { text: "  PASS  src/spatial/uiStateMachine.test.ts (9 tests)", color: "#4ADE80" },
    { text: "  Duration: 184ms · 0 warnings", color: COLORS.ARC_AMBER },
    { text: "maestro@spatial-os:~/Maestro$ _", color: COLORS.MIST_WHITE },
  ];

  ctx.font = '500 15px "JetBrains Mono", "Consolas", monospace';
  lines.forEach((line, idx) => {
    const y = 108 + idx * 31;
    ctx.fillStyle = line.color;
    ctx.fillText(line.text, 44, y);
  });
}

function renderMusicOrMediaCard(ctx: CanvasRenderingContext2D, isMedia: boolean): void {
  const W = CARD_TEXTURE_WIDTH;

  // Album cover square
  const artGrad = ctx.createLinearGradient(44, 92, 244, 292);
  artGrad.addColorStop(0, isMedia ? "#1D4ED8" : "#0EA5E9");
  artGrad.addColorStop(0.55, isMedia ? "#7C3AED" : "#F59E0B");
  artGrad.addColorStop(1, "#0F172A");
  fillRoundedRect(ctx, 44, 92, 210, 210, 18, artGrad);
  strokeRoundedRect(ctx, 44, 92, 210, 210, 18, "rgba(255, 255, 255, 0.22)", 1.5);

  // Subtle orbital ring inside cover art
  ctx.strokeStyle = "rgba(240, 246, 252, 0.45)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(149, 197, 74, 26, -0.35, 0, Math.PI * 2);
  ctx.stroke();

  // Track details
  const tx = 286;
  ctx.font = '600 13px "JetBrains Mono", "Consolas", monospace';
  ctx.fillStyle = COLORS.STARK_CYAN;
  ctx.fillText(isMedia ? "SPATIAL AUDIO · DOLBY ATMOS" : "NOW PLAYING · 48 KHZ", tx, 114);

  ctx.font = '700 30px "Inter", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = COLORS.MIST_WHITE;
  ctx.fillText(isMedia ? "Horizon Pulse" : "Solar Wind", tx, 156);

  ctx.font = '500 18px "Inter", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = COLORS.SLATE_SECONDARY;
  ctx.fillText(isMedia ? "Maestro Acoustic Lab" : "Nova · Orbital Sessions", tx, 190);

  // Audio spectrum bars
  const barCount = 32;
  for (let i = 0; i < barCount; i++) {
    const h = 14 + Math.abs(Math.sin(i * 0.48 + (isMedia ? 1.2 : 0)) * 42);
    const bx = tx + i * 13.5;
    fillRoundedRect(
      ctx,
      bx,
      276 - h,
      8,
      h,
      4,
      i < 19 ? COLORS.STARK_CYAN : "rgba(139, 157, 181, 0.28)"
    );
  }

  // Timeline scrubber
  fillRoundedRect(ctx, 44, 342, W - 88, 8, 4, "rgba(255, 255, 255, 0.12)");
  fillRoundedRect(ctx, 44, 342, (W - 88) * 0.56, 8, 4, COLORS.STARK_CYAN);
  ctx.fillStyle = COLORS.MIST_WHITE;
  ctx.beginPath();
  ctx.arc(44 + (W - 88) * 0.56, 346, 8, 0, Math.PI * 2);
  ctx.fill();

  ctx.font = '500 13px "JetBrains Mono", "Consolas", monospace';
  ctx.fillStyle = COLORS.SLATE_SECONDARY;
  ctx.fillText("01:42", 44, 372);
  ctx.textAlign = "right";
  ctx.fillText("-02:35", W - 44, 372);
  ctx.textAlign = "left";

  // Transport controls
  const cx = W / 2;
  const cy = 414;
  fillRoundedRect(ctx, cx - 28, cy - 28, 56, 56, 28, "rgba(56, 232, 255, 0.18)");
  strokeRoundedRect(ctx, cx - 28, cy - 28, 56, 56, 28, COLORS.STARK_CYAN, 1.5);
  ctx.fillStyle = COLORS.MIST_WHITE;
  ctx.fillRect(cx - 8, cy - 10, 5, 20);
  ctx.fillRect(cx + 3, cy - 10, 5, 20);

  // Prev / Next triangles
  ctx.fillStyle = COLORS.SLATE_SECONDARY;
  ctx.beginPath();
  ctx.moveTo(cx - 72, cy);
  ctx.lineTo(cx - 56, cy - 10);
  ctx.lineTo(cx - 56, cy + 10);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(cx + 72, cy);
  ctx.lineTo(cx + 56, cy - 10);
  ctx.lineTo(cx + 56, cy + 10);
  ctx.closePath();
  ctx.fill();
}

function renderAiCard(ctx: CanvasRenderingContext2D): void {
  const W = CARD_TEXTURE_WIDTH;

  // User prompt bubble (right)
  fillRoundedRect(ctx, 240, 88, W - 276, 62, 16, "rgba(56, 232, 255, 0.14)");
  strokeRoundedRect(ctx, 240, 88, W - 276, 62, 16, "rgba(56, 232, 255, 0.35)", 1);
  ctx.font = '500 16px "Inter", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = COLORS.MIST_WHITE;
  ctx.fillText("Optimize wing yaw angles for 44° camera FOV", 264, 119);

  // AI avatar & response bubble (left)
  fillRoundedRect(ctx, 36, 174, 38, 38, 19, "rgba(168, 85, 247, 0.22)");
  strokeRoundedRect(ctx, 36, 174, 38, 38, 19, "#C084FC", 1.3);
  ctx.fillStyle = "#E9D5FF";
  ctx.font = '700 14px "JetBrains Mono", "Consolas", monospace';
  ctx.fillText("AI", 46, 194);

  fillRoundedRect(ctx, 90, 174, W - 160, 122, 16, "rgba(16, 28, 48, 0.88)");
  strokeRoundedRect(ctx, 90, 174, W - 160, 122, 16, "rgba(168, 85, 247, 0.35)", 1);
  ctx.font = '500 16px "Inter", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = COLORS.MIST_WHITE;
  ctx.fillText("Analyzing spatial layout...", 114, 206);
  ctx.font = '400 15px "Inter", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = COLORS.SLATE_SECONDARY;
  ctx.fillText("Wing yaw clamped at ±22° for crisp typography.", 114, 236);
  ctx.fillText("Focused cards elevate +0.22m along +Z and rotate to ±10°.", 114, 262);

  // Action chips
  const chips = ["Switch to Orbit", "Enable Focus Mode", "Run Diagnostics"];
  let cx = 90;
  ctx.font = '500 13px "Inter", "Segoe UI", system-ui, sans-serif';
  chips.forEach((chip) => {
    const cw = ctx.measureText(chip).width + 26;
    fillRoundedRect(ctx, cx, 318, cw, 34, 17, "rgba(56, 232, 255, 0.1)");
    strokeRoundedRect(ctx, cx, 318, cw, 34, 17, "rgba(56, 232, 255, 0.32)", 1);
    ctx.fillStyle = COLORS.STARK_CYAN;
    ctx.fillText(chip, cx + 13, 335);
    cx += cw + 12;
  });

  // Bottom prompt input bar
  fillRoundedRect(ctx, 36, 388, W - 72, 54, 14, "rgba(8, 16, 29, 0.94)");
  strokeRoundedRect(ctx, 36, 388, W - 72, 54, 14, "rgba(56, 232, 255, 0.28)", 1);
  ctx.font = '400 16px "Inter", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = COLORS.SLATE_SECONDARY;
  ctx.fillText("Ask JARVIS spatial assistant...", 60, 415);

  fillRoundedRect(ctx, W - 92, 397, 42, 36, 10, "rgba(56, 232, 255, 0.2)");
  ctx.fillStyle = COLORS.STARK_CYAN;
  ctx.beginPath();
  ctx.moveTo(W - 63, 415);
  ctx.lineTo(W - 77, 407);
  ctx.lineTo(W - 77, 423);
  ctx.closePath();
  ctx.fill();
}

function renderGlobeCard(ctx: CanvasRenderingContext2D): void {
  const W = CARD_TEXTURE_WIDTH;
  const cx = W / 2;
  const cy = 266;
  const r = 136;

  // Outer atmosphere halo
  const halo = ctx.createRadialGradient(cx, cy, r * 0.4, cx, cy, r * 1.35);
  halo.addColorStop(0, "rgba(56, 232, 255, 0.16)");
  halo.addColorStop(1, "rgba(56, 232, 255, 0)");
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 1.35, 0, Math.PI * 2);
  ctx.fill();

  // Wireframe Earth sphere
  ctx.strokeStyle = COLORS.STARK_CYAN;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();

  // Meridians
  [0.25, 0.55, 0.82].forEach((scale) => {
    ctx.strokeStyle = "rgba(56, 232, 255, 0.28)";
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.ellipse(cx, cy, r * scale, r, 0, 0, Math.PI * 2);
    ctx.stroke();
  });

  // Parallels
  [-0.6, -0.3, 0, 0.3, 0.6].forEach((offset) => {
    const py = cy + offset * r;
    const rx = Math.sqrt(Math.max(0, 1 - offset * offset)) * r;
    ctx.strokeStyle = offset === 0 ? "rgba(56, 232, 255, 0.48)" : "rgba(56, 232, 255, 0.24)";
    ctx.beginPath();
    ctx.ellipse(cx, py, rx, rx * 0.22, 0, 0, Math.PI * 2);
    ctx.stroke();
  });

  // Orbital satellite trajectory & nodes
  ctx.strokeStyle = "rgba(255, 176, 32, 0.55)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.ellipse(cx, cy, r * 1.32, r * 0.4, -0.28, 0, Math.PI * 2);
  ctx.stroke();

  const geoNodes = [
    [cx - 48, cy - 44, COLORS.STARK_CYAN],
    [cx + 62, cy - 22, COLORS.ARC_AMBER],
    [cx - 22, cy + 54, COLORS.STARK_CYAN],
    [cx + 38, cy + 36, COLORS.STARK_CYAN],
  ] as const;

  geoNodes.forEach(([nx, ny, col]) => {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(nx, ny, 5, 0, Math.PI * 2);
    ctx.fill();
  });

  // Left & Right telemetry columns
  const leftStats = [
    ["LATENCY", "11.4 ms"],
    ["UPLINK", "1.8 Gbps"],
    ["ACTIVE NODES", "24 / 24"],
  ];
  leftStats.forEach(([label, val], i) => {
    const y = 128 + i * 94;
    ctx.font = '600 12px "JetBrains Mono", "Consolas", monospace';
    ctx.fillStyle = COLORS.SLATE_SECONDARY;
    ctx.fillText(label, 34, y);
    ctx.font = '700 22px "Inter", "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = COLORS.MIST_WHITE;
    ctx.fillText(val, 34, y + 28);
  });

  const rightStats = [
    ["SYNC", "99.8%"],
    ["SECTOR", "PAC-NW"],
    ["ORBIT", "5.40 m"],
  ];
  ctx.textAlign = "right";
  rightStats.forEach(([label, val], i) => {
    const y = 128 + i * 94;
    ctx.font = '600 12px "JetBrains Mono", "Consolas", monospace';
    ctx.fillStyle = COLORS.SLATE_SECONDARY;
    ctx.fillText(label, W - 34, y);
    ctx.font = '700 22px "Inter", "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = i === 0 ? COLORS.ARC_AMBER : COLORS.MIST_WHITE;
    ctx.fillText(val, W - 34, y + 28);
  });
  ctx.textAlign = "left";
}

function renderAnalyticsCard(ctx: CanvasRenderingContext2D): void {
  const W = CARD_TEXTURE_WIDTH;
  const kpis = [
    { label: "TRACKING FPS", value: "60.0", accent: COLORS.STARK_CYAN },
    { label: "LATENCY", value: "8.2 ms", accent: COLORS.MIST_WHITE },
    { label: "COMMITS", value: "1,428", accent: COLORS.ARC_AMBER },
    { label: "PRECISION", value: "99.2%", accent: "#4ADE80" },
  ];

  kpis.forEach((kpi, i) => {
    const kx = 28 + i * 180;
    fillRoundedRect(ctx, kx, 72, 166, 76, 12, "rgba(12, 23, 40, 0.88)");
    strokeRoundedRect(ctx, kx, 72, 166, 76, 12, "rgba(56, 232, 255, 0.2)", 1);
    ctx.font = '600 11px "JetBrains Mono", "Consolas", monospace';
    ctx.fillStyle = COLORS.SLATE_SECONDARY;
    ctx.fillText(kpi.label, kx + 14, 94);
    ctx.font = '700 26px "Inter", "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = kpi.accent;
    ctx.fillText(kpi.value, kx + 14, 124);
  });

  // Main line chart
  fillRoundedRect(ctx, 28, 164, W - 56, 164, 14, "rgba(10, 19, 34, 0.88)");
  strokeRoundedRect(ctx, 28, 164, W - 56, 164, 14, "rgba(56, 232, 255, 0.2)", 1);

  const pts = [0.22, 0.34, 0.3, 0.56, 0.48, 0.72, 0.65, 0.82, 0.78, 0.91];
  const chartX = 48;
  const chartY = 304;
  const chartW = W - 96;
  const chartH = 112;

  ctx.strokeStyle = COLORS.STARK_CYAN;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  pts.forEach((p, idx) => {
    const px = chartX + (idx / (pts.length - 1)) * chartW;
    const py = chartY - p * chartH;
    if (idx === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.stroke();

  // Secondary amber series
  const pts2 = [0.16, 0.24, 0.28, 0.33, 0.44, 0.41, 0.52, 0.58, 0.62, 0.69];
  ctx.strokeStyle = COLORS.ARC_AMBER;
  ctx.lineWidth = 2;
  ctx.beginPath();
  pts2.forEach((p, idx) => {
    const px = chartX + (idx / (pts2.length - 1)) * chartW;
    const py = chartY - p * chartH;
    if (idx === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.stroke();

  // Bottom bar chart
  fillRoundedRect(ctx, 28, 344, W - 56, 108, 14, "rgba(10, 19, 34, 0.88)");
  strokeRoundedRect(ctx, 28, 344, W - 56, 108, 14, "rgba(56, 232, 255, 0.16)", 1);
  const bars = [0.45, 0.72, 0.58, 0.88, 0.64, 0.92, 0.76, 0.52, 0.84, 0.69, 0.95, 0.74];
  bars.forEach((b, idx) => {
    const bx = 54 + idx * 56;
    const bh = b * 66;
    fillRoundedRect(
      ctx,
      bx,
      434 - bh,
      32,
      bh,
      5,
      idx === 10 ? COLORS.ARC_AMBER : "rgba(56, 232, 255, 0.55)"
    );
  });
}

function renderCardContent(
  ctx: CanvasRenderingContext2D,
  kind: SpatialCardKind,
  title: string,
  subtitle: string,
  accent: string
): void {
  drawCardShell(ctx, title, subtitle, accent);

  switch (kind) {
    case "code":
      renderCodeCard(ctx);
      break;
    case "telemetry":
      renderTelemetryCard(ctx);
      break;
    case "notes":
      renderNotesCard(ctx);
      break;
    case "browser":
      renderBrowserCard(ctx);
      break;
    case "terminal":
      renderTerminalCard(ctx);
      break;
    case "music":
      renderMusicOrMediaCard(ctx, false);
      break;
    case "media":
      renderMusicOrMediaCard(ctx, true);
      break;
    case "ai":
      renderAiCard(ctx);
      break;
    case "globe":
      renderGlobeCard(ctx);
      break;
    case "analytics":
      renderAnalyticsCard(ctx);
      break;
  }

  ctx.restore();
}

export function getCardTexture(cardOrKind: CardTextureDescriptor | SpatialCardKind): THREE.Texture {
  const kind: SpatialCardKind = typeof cardOrKind === "string" ? cardOrKind : cardOrKind.kind;
  const defaults = DEFAULT_TITLES[kind];
  const title = typeof cardOrKind === "string" ? defaults.title : cardOrKind.title || defaults.title;
  const subtitle =
    typeof cardOrKind === "string" ? defaults.subtitle : cardOrKind.subtitle || defaults.subtitle;
  const accent =
    typeof cardOrKind === "string" ? defaults.accent : cardOrKind.accentColor || defaults.accent;
  const previewDataUrl = typeof cardOrKind === "string" ? undefined : cardOrKind.previewDataUrl;

  const cacheKey = `${kind}|${title}|${subtitle}|${accent}|${previewDataUrl ?? ""}`;
  const existing = textureCache.get(cacheKey);
  if (existing) {
    return existing;
  }

  // Safe fallback for non-DOM test environments (Vitest node env)
  if (typeof document === "undefined") {
    const fallback = new THREE.DataTexture(new Uint8Array([10, 16, 29, 255]), 1, 1);
    fallback.needsUpdate = true;
    return fallback;
  }

  const canvas = document.createElement("canvas");
  canvas.width = CARD_TEXTURE_WIDTH;
  canvas.height = CARD_TEXTURE_HEIGHT;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    renderCardContent(ctx, kind, title, subtitle, accent);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;

  if (previewDataUrl && ctx) {
    const img = new Image();
    img.onload = () => {
      ctx.save();
      drawRoundedRectPath(ctx, 16, 62, CARD_TEXTURE_WIDTH - 32, CARD_TEXTURE_HEIGHT - 78, 12);
      ctx.clip();
      ctx.drawImage(img, 16, 62, CARD_TEXTURE_WIDTH - 32, CARD_TEXTURE_HEIGHT - 78);
      ctx.restore();
      texture.needsUpdate = true;
    };
    img.src = previewDataUrl;
  }

  textureCache.set(cacheKey, texture);
  return texture;
}

export function disposeCardTextureCache(): void {
  for (const tex of textureCache.values()) {
    tex.dispose();
  }
  textureCache.clear();
}
