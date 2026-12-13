export interface Point2D {
  x: number;
  y: number;
}

export interface Point3D {
  x: number;
  y: number;
  z: number;
}

export type HandLandmark = Point3D;

export type HandSide = "Left" | "Right";

export type CanonicalPose =
  | "NONE"
  | "FIST"
  | "POINT"
  | "TWO"
  | "OPEN"
  | "PINCH"
  | "OK"
  | "PALM_UP";

export interface DetectedHand {
  handedness: HandSide;
  score: number;
  /** 21 normalized image-space landmarks [0..1] (z relative to wrist) */
  landmarks: HandLandmark[];
  /** 21 metric world-space landmarks (meters, palm-centered) */
  worldLandmarks: HandLandmark[];
}

export type GestureEngineState =
  | "DORMANT"
  | "IDLE_WATCH"
  | "MAGNETIC_AIM"
  | "PINCH_PENDING"
  | "GRAB_DRAG"
  | "FLICK_COAST"
  | "SCROLL_GLIDE"
  | "RADIAL_MENU"
  | "ROTARY_DIAL"
  | "BIMANUAL_TRANSFORM"
  | "LEGACY_POINTER"
  | "MOUSE_YIELD";

export interface HandTelemetryFrame {
  timestampMs: number;
  engineState: GestureEngineState;
  activeHand: HandSide | null;
  bimanualActive: boolean;
  pose: CanonicalPose;
  /** Normalized Active Strike Box cursor [0..1], mirrored & 1-Euro filtered */
  cursorNorm: Point2D | null;
  /** Palm-normalized thumb-index pinch ratio (0 = closed, 1 = open) */
  pinchRatio: number;
  /** Visual commit ring progress [0..1] */
  commitProgress: number;
  /** True when wrist approaches <8% edge of camera frame */
  edgeWarning: boolean;
  /** Mirrored 21 landmarks for miniature Strike Zone HUD skeleton */
  skeleton2D: Point2D[];
  /** Inference latency in ms */
  inferenceMs: number;
  fps: number;
}

export type GestureIntent =
  | { type: "WAKE_SHELL" }
  | { type: "SLEEP_DORMANT" }
  | { type: "AIM_MOVE"; x: number; y: number }
  | { type: "TARGET_COMMIT"; x: number; y: number }
  | { type: "GRAB_START"; x: number; y: number }
  | { type: "GRAB_MOVE"; dx: number; dy: number; x: number; y: number }
  | { type: "GRAB_RELEASE"; velocityX: number; velocityY: number; x: number; y: number }
  | { type: "GRAB_CANCEL" }
  | { type: "BALLISTIC_SWIPE"; direction: "left" | "right" | "up" | "down"; velocity: number }
  | { type: "SCROLL_DELTA"; dx: number; dy: number; isMomentum: boolean }
  | { type: "RADIAL_OPEN"; anchorX: number; anchorY: number; blindMode: boolean }
  | { type: "RADIAL_VECTOR"; angleRad: number; magnitude: number }
  | { type: "RADIAL_COMMIT"; sectorIndex: number }
  | { type: "RADIAL_CANCEL" }
  | { type: "DIAL_ROTATE"; deltaDegrees: number }
  | { type: "DIAL_COMMIT" }
  | { type: "BIMANUAL_SCALE"; scaleRatio: number }
  | { type: "BIMANUAL_ROTATE"; deltaAngleRad: number }
  | { type: "ORBIT_TRIGGER"; expand: boolean }
  | { type: "SHELL_TOGGLE_FOCUS" }
  | { type: "LEGACY_TOGGLE"; enabled: boolean }
  | { type: "INPUT_SOURCE_CHANGED"; source: "hand" | "mouse" | "keyboard" };

export type UISceneState =
  | "SLEEP_DORMANT"
  | "PASS_THROUGH_FOCUS"
  | "STAGE_SHELL"
  | "CARD_DRAG_STAGE"
  | "ORBIT_OVERVIEW"
  | "RADIAL_COMMAND"
  | "WIDGET_DIAL"
  | "LEGACY_POINTER_OVERLAY";

export interface InputCursor {
  x: number;
  y: number;
  source: "hand" | "mouse" | "keyboard";
  active: boolean;
  pointerDown: boolean;
}

export type SpatialCardKind =
  | "code"
  | "browser"
  | "notes"
  | "terminal"
  | "music"
  | "telemetry"
  | "ai"
  | "media"
  | "globe"
  | "analytics";

export type WorkspaceId = "code-space" | "design-lab" | "research";

export interface WorkspaceDef {
  id: WorkspaceId;
  label: string;
  shortLabel: string;
  accent: string;
}

export interface SpatialCard {
  id: string;
  title: string;
  subtitle: string;
  kind: SpatialCardKind;
  wing: "left" | "right" | "stage";
  workspaceId: WorkspaceId;
  minimized: boolean;
  accentColor: string;
  hwnd?: number;
  previewDataUrl?: string;
}

export type RadialSectorId =
  | "workspace"
  | "media"
  | "ai-core"
  | "capture"
  | "layout"
  | "settings";

export interface RadialSectorDef {
  id: RadialSectorId;
  label: string;
  index: number;
  hasDial: boolean;
  dialLabel?: string;
}

export interface NativeWindowInfo {
  hwnd: number;
  title: string;
  processName: string;
  minimized: boolean;
  rect: { x: number; y: number; width: number; height: number };
}
