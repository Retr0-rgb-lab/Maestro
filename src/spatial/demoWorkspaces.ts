import type { SpatialCard, WorkspaceId } from "../core/types";
import { COLORS } from "../core/tokens";

export const DEMO_CARDS: readonly SpatialCard[] = [
  // ======================== CODE SPACE ========================
  {
    id: "code-stage-ide",
    title: "Maestro Spatial IDE",
    subtitle: "src/spatial/uiStateMachine.ts · Strict TS · 0 Errors",
    kind: "code",
    wing: "stage",
    workspaceId: "code-space",
    minimized: false,
    accentColor: COLORS.STARK_CYAN,
  },
  {
    id: "code-left-browser",
    title: "Browser · Docs",
    subtitle: "visionOS Spatial Layout HIG · WebGL2 PBR",
    kind: "browser",
    wing: "left",
    workspaceId: "code-space",
    minimized: false,
    accentColor: COLORS.STARK_CYAN,
  },
  {
    id: "code-left-notes",
    title: "Notes · Sprint",
    subtitle: "Phase 2 · Damped Springs & Radial Kurtenbach",
    kind: "notes",
    wing: "left",
    workspaceId: "code-space",
    minimized: false,
    accentColor: COLORS.STARK_CYAN_DIM,
  },
  {
    id: "code-left-terminal",
    title: "Terminal · Rust",
    subtitle: "cargo tauri dev · WGC Sidecar 60 FPS",
    kind: "terminal",
    wing: "left",
    workspaceId: "code-space",
    minimized: false,
    accentColor: COLORS.STARK_CYAN,
  },
  {
    id: "code-left-music",
    title: "Music · Nova",
    subtitle: "Synthwave Focus · 118 BPM · Spatial Mix",
    kind: "music",
    wing: "left",
    workspaceId: "code-space",
    minimized: false,
    accentColor: COLORS.ARC_AMBER,
  },
  {
    id: "code-right-telemetry",
    title: "JARVIS Telemetry",
    subtitle: "CPU 24% · GPU 38% · Tracking 60 FPS",
    kind: "telemetry",
    wing: "right",
    workspaceId: "code-space",
    minimized: false,
    accentColor: COLORS.STARK_CYAN,
  },
  {
    id: "code-right-ai",
    title: "AI Core",
    subtitle: "Maestro Spatial Co-Pilot · Context Synced",
    kind: "ai",
    wing: "right",
    workspaceId: "code-space",
    minimized: false,
    accentColor: COLORS.ARC_AMBER,
  },
  {
    id: "code-right-media",
    title: "Media Dial",
    subtitle: "Master Output 68% · Wrist Rotary Ready",
    kind: "media",
    wing: "right",
    workspaceId: "code-space",
    minimized: false,
    accentColor: COLORS.STARK_CYAN_DIM,
  },

  // ======================== DESIGN LAB ========================
  {
    id: "design-stage-canvas",
    title: "Spatial Shader Canvas",
    subtitle: "Obsidian Glassmorphism · Specular Rim 24px",
    kind: "analytics",
    wing: "stage",
    workspaceId: "design-lab",
    minimized: false,
    accentColor: COLORS.ARC_AMBER,
  },
  {
    id: "design-left-figma",
    title: "Figma · HUD Kit",
    subtitle: "Stark × visionOS Component Tokens v2.4",
    kind: "browser",
    wing: "left",
    workspaceId: "design-lab",
    minimized: false,
    accentColor: COLORS.ARC_AMBER,
  },
  {
    id: "design-left-spec",
    title: "Perspective Grid Spec",
    subtitle: "22° Wing Yaw · 44° FOV Comfort Arc",
    kind: "notes",
    wing: "left",
    workspaceId: "design-lab",
    minimized: false,
    accentColor: COLORS.ARC_AMBER_WARM,
  },
  {
    id: "design-left-shader",
    title: "GLSL · Rim Compiler",
    subtitle: "Fresnel Specular Pass · 0.4ms Frame Budget",
    kind: "terminal",
    wing: "left",
    workspaceId: "design-lab",
    minimized: false,
    accentColor: COLORS.STARK_CYAN,
  },
  {
    id: "design-left-sound",
    title: "Ambient Soundscape",
    subtitle: "Procedural Web Audio · -28 dB Air Tick",
    kind: "music",
    wing: "left",
    workspaceId: "design-lab",
    minimized: false,
    accentColor: COLORS.ARC_AMBER,
  },
  {
    id: "design-right-profiler",
    title: "Frame Profiler",
    subtitle: "42 Draw Calls · 120Hz Spring Integrator",
    kind: "telemetry",
    wing: "right",
    workspaceId: "design-lab",
    minimized: false,
    accentColor: COLORS.ARC_AMBER,
  },
  {
    id: "design-right-critic",
    title: "Design Critic AI",
    subtitle: "Hit-Slop >= 60pt · Anti-WIMP Audit Pass",
    kind: "ai",
    wing: "right",
    workspaceId: "design-lab",
    minimized: false,
    accentColor: COLORS.STARK_CYAN,
  },
  {
    id: "design-right-zoom",
    title: "Viewport Zoom Dial",
    subtitle: "Canvas Scale 100% · Bimanual Ready",
    kind: "media",
    wing: "right",
    workspaceId: "design-lab",
    minimized: false,
    accentColor: COLORS.ARC_AMBER_WARM,
  },

  // ======================== RESEARCH ========================
  {
    id: "research-stage-paper",
    title: "ArXiv · Spatial HCI",
    subtitle: "Kurtenbach Marking Menus & 1-Euro Filtering",
    kind: "notes",
    wing: "stage",
    workspaceId: "research",
    minimized: false,
    accentColor: COLORS.STARK_CYAN_DIM,
  },
  {
    id: "research-left-scholar",
    title: "Scholar · Citations",
    subtitle: "Casiez et al. CHI 2012 · Adaptive Cutoff",
    kind: "browser",
    wing: "left",
    workspaceId: "research",
    minimized: false,
    accentColor: COLORS.STARK_CYAN_DIM,
  },
  {
    id: "research-left-notebook",
    title: "Lab Notebook",
    subtitle: "Pinch Hysteresis 0.28 / 0.42 · Fitts Analysis",
    kind: "notes",
    wing: "left",
    workspaceId: "research",
    minimized: false,
    accentColor: COLORS.STARK_CYAN,
  },
  {
    id: "research-left-eval",
    title: "Python · Vision Bench",
    subtitle: "mediapipe_eval.py · p95 Latency 11.4ms",
    kind: "terminal",
    wing: "left",
    workspaceId: "research",
    minimized: false,
    accentColor: COLORS.STARK_CYAN_DIM,
  },
  {
    id: "research-left-binaural",
    title: "Focus Acoustics",
    subtitle: "40Hz Gamma Alpha · Deep Reading Mode",
    kind: "music",
    wing: "left",
    workspaceId: "research",
    minimized: false,
    accentColor: COLORS.ARC_AMBER,
  },
  {
    id: "research-right-sensor",
    title: "Strike Box Telemetry",
    subtitle: "21 World Landmarks · Wrist Roll <= 45°",
    kind: "telemetry",
    wing: "right",
    workspaceId: "research",
    minimized: false,
    accentColor: COLORS.STARK_CYAN_DIM,
  },
  {
    id: "research-right-rag",
    title: "Literature AI",
    subtitle: "14 Spatial Papers Indexed · Synthesis Ready",
    kind: "ai",
    wing: "right",
    workspaceId: "research",
    minimized: false,
    accentColor: COLORS.STARK_CYAN,
  },
  {
    id: "research-right-scrub",
    title: "Lecture Scrub Dial",
    subtitle: "Playback 1.25x · Wrist Precision Control",
    kind: "media",
    wing: "right",
    workspaceId: "research",
    minimized: false,
    accentColor: COLORS.ARC_AMBER,
  },
];

export const DEMO_ORBIT_CARDS: readonly SpatialCard[] = [
  // code-space Orbit extras
  {
    id: "code-orbit-globe",
    title: "Telemetry Globe",
    subtitle: "Spatial Mesh Nodes · 14ms Sync RTT",
    kind: "globe",
    wing: "right",
    workspaceId: "code-space",
    minimized: false,
    accentColor: COLORS.STARK_CYAN,
  },
  {
    id: "code-orbit-diff",
    title: "Code Diff",
    subtitle: "+412 -38 · feature/8-state-spatial-fsm",
    kind: "code",
    wing: "left",
    workspaceId: "code-space",
    minimized: false,
    accentColor: COLORS.ARC_AMBER,
  },
  {
    id: "code-orbit-analytics",
    title: "Analytics",
    subtitle: "Gesture Commit p95 · 11.4ms · 0 Drops",
    kind: "analytics",
    wing: "right",
    workspaceId: "code-space",
    minimized: false,
    accentColor: COLORS.STARK_CYAN_DIM,
  },

  // design-lab Orbit extras
  {
    id: "design-orbit-globe",
    title: "Material Globe",
    subtitle: "PBR Obsidian Glass · Fresnel IOR 1.48",
    kind: "globe",
    wing: "right",
    workspaceId: "design-lab",
    minimized: false,
    accentColor: COLORS.ARC_AMBER,
  },
  {
    id: "design-orbit-curves",
    title: "Motion Curves",
    subtitle: "WWDC18 Spring · Stiffness 320 · ζ 0.92",
    kind: "code",
    wing: "left",
    workspaceId: "design-lab",
    minimized: false,
    accentColor: COLORS.STARK_CYAN,
  },
  {
    id: "design-orbit-metrics",
    title: "Layout Metrics",
    subtitle: "FOV 44° · Stage Width 3.15m · Yaw 22°",
    kind: "analytics",
    wing: "right",
    workspaceId: "design-lab",
    minimized: false,
    accentColor: COLORS.ARC_AMBER_WARM,
  },

  // research Orbit extras
  {
    id: "research-orbit-globe",
    title: "Citation Graph",
    subtitle: "Spatial Computing · 48 Linked Clusters",
    kind: "globe",
    wing: "right",
    workspaceId: "research",
    minimized: false,
    accentColor: COLORS.STARK_CYAN_DIM,
  },
  {
    id: "research-orbit-weights",
    title: "Model Weights",
    subtitle: "hand_landmarker.task · Float16 Delegate",
    kind: "code",
    wing: "left",
    workspaceId: "research",
    minimized: false,
    accentColor: COLORS.STARK_CYAN,
  },
  {
    id: "research-orbit-fitts",
    title: "Fitts Law Matrix",
    subtitle: "60° Radial Sectors · 4.8° Comfort Cone",
    kind: "analytics",
    wing: "right",
    workspaceId: "research",
    minimized: false,
    accentColor: COLORS.ARC_AMBER,
  },
];

export function createInitialDemoCards(): SpatialCard[] {
  return DEMO_CARDS.map((card) => ({ ...card }));
}

export function getWorkspaceCards(
  cards: readonly SpatialCard[],
  workspaceId: WorkspaceId
): {
  stage: SpatialCard | null;
  left: SpatialCard[];
  right: SpatialCard[];
} {
  const active = cards.filter(
    (card) => card.workspaceId === workspaceId && !card.minimized
  );
  const stage = active.find((card) => card.wing === "stage") ?? null;
  const left = active.filter((card) => card.wing === "left");
  const right = active.filter((card) => card.wing === "right");
  return { stage, left, right };
}

export function getOrbitDeckCards(
  cards: readonly SpatialCard[],
  workspaceId: WorkspaceId
): SpatialCard[] {
  const workspaceCards = cards.filter(
    (card) => card.workspaceId === workspaceId && !card.minimized
  );
  const extras = DEMO_ORBIT_CARDS.filter(
    (card) => card.workspaceId === workspaceId
  ).map((card) => ({ ...card }));

  const seen = new Set(workspaceCards.map((c) => c.id));
  const combined = [...workspaceCards];
  for (const extra of extras) {
    if (!seen.has(extra.id)) {
      combined.push(extra);
    }
  }
  return combined;
}
