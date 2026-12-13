import type { RadialSectorDef, WorkspaceDef } from "./types";

export const COLORS = {
  OBSIDIAN_VOID: "#05080F",
  OBSIDIAN_DEEP: "#0A101D",
  GLASS_SURFACE: "rgba(14, 26, 43, 0.68)",
  GLASS_RIM_IDLE: "rgba(56, 232, 255, 0.24)",
  STARK_CYAN: "#38E8FF",
  STARK_CYAN_DIM: "#00C2FF",
  ARC_AMBER: "#FFB020",
  ARC_AMBER_WARM: "#FF8A00",
  SIGNAL_CRIMSON: "#FF3B5C",
  MIST_WHITE: "#F0F6FC",
  SLATE_SECONDARY: "#8B9DB5",
} as const;

export const SPATIAL_GEOMETRY = {
  CAMERA_FOV: 44,
  CAMERA_Z: 5.4,
  LEFT_WING_YAW_DEG: 22,
  RIGHT_WING_YAW_DEG: -22,
  FOCUS_YAW_DEG: 10,
  FOCUS_Z_LIFT: 0.22,
  ORNAMENT_Z: 0.15,
  ORBIT_RADIUS: 5.4,
  STAGE_WIDTH: 3.15,
  STAGE_HEIGHT: 1.98,
  WING_CARD_WIDTH: 1.42,
  WING_CARD_HEIGHT: 0.92,
} as const;

export const PHYSICS_PARAMS = {
  SPRING_FOCUS: { stiffness: 320, dampingRatio: 0.92 },
  SPRING_STAGE: { stiffness: 200, dampingRatio: 0.85 },
  SPRING_RADIAL: { stiffness: 520, dampingRatio: 0.95 },
  ORBIT_FRICTION_DECAY: 0.92,
  RUBBER_BAND_COEFF: 0.55,
} as const;

export const GESTURE_THRESHOLDS = {
  PINCH_ON: 0.28,
  PINCH_OFF: 0.42,
  PINCH_FREEZE_PRE: 0.36,
  PINCH_CONFIRM_FRAMES: 2,
  DRAG_THRESHOLD_PX: 10,
  POINT_ENTER_MS: 120,
  TWO_ENTER_MS: 120,
  FIST_CLUTCH_MS: 80,
  OK_MENU_MS: 260,
  WAKE_PALM_MS: 350,
  SINGLE_HAND_ORBIT_MS: 400,
  HAND_LOST_MS: 400,
  DORMANT_TIMEOUT_MS: 30_000,
  FLICK_STABLE_MS: 180,
  FLICK_VELOCITY_THRESHOLD: 1.2,
  FLICK_DISPLACEMENT_MIN: 0.15,
  FLICK_COOLDOWN_MS: 650,
  WRIST_ROLL_MAX_DEG: 45,
  STRIKE_BOX: {
    xMin: 0.175,
    xMax: 0.825,
    yMin: 0.35,
    yMax: 0.85,
  },
  EDGE_GUARD_MARGIN: 0.08,
  ONE_EURO_FCMIN: 1.0,
  ONE_EURO_BETA: 0.05,
  ONE_EURO_DCUTOFF: 1.0,
} as const;

export const WORKSPACES: WorkspaceDef[] = [
  { id: "code-space", label: "CODE SPACE", shortLabel: "CODE", accent: COLORS.STARK_CYAN },
  { id: "design-lab", label: "DESIGN LAB", shortLabel: "DESIGN", accent: COLORS.ARC_AMBER },
  { id: "research", label: "RESEARCH", shortLabel: "R&D", accent: COLORS.STARK_CYAN_DIM },
];

export const RADIAL_SECTORS: RadialSectorDef[] = [
  { id: "workspace", label: "WORKSPACE", index: 0, hasDial: false },
  { id: "media", label: "MEDIA", index: 1, hasDial: true, dialLabel: "VOLUME" },
  { id: "ai-core", label: "AI CORE", index: 2, hasDial: false },
  { id: "capture", label: "CAPTURE", index: 3, hasDial: false },
  { id: "layout", label: "LAYOUT", index: 4, hasDial: true, dialLabel: "ZOOM" },
  { id: "settings", label: "SETTINGS", index: 5, hasDial: false },
];
