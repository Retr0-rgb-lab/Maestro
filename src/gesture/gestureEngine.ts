import { maestroBus } from "../core/eventBus";
import { GESTURE_THRESHOLDS, RADIAL_SECTORS } from "../core/tokens";
import type {
  CanonicalPose,
  DetectedHand,
  GestureEngineState,
  GestureIntent,
  HandSide,
  HandTelemetryFrame,
  Point2D,
} from "../core/types";
import {
  applyCdGain,
  clamp,
  clampWristRollDelta,
  isNearFrameEdge,
  mapStrikeBox,
  mirrorX,
  palmCentroid,
  palmNormal,
  pinchRatio,
  wristRollDegrees,
} from "./geometry";
import { Point2DOneEuroFilter } from "./oneEuroFilter";
import { areHandsOverlapping, classifyPose } from "./poseClassifier";

const DORMANT_WAKE_MS = 200;
const FLICK_COAST_MS = 200;
const RADIAL_DIAL_DWELL_MS = 180;
const AIM_EXIT_OK_COOLDOWN_MS = 200;
const SCROLL_MOMENTUM_MIN_SPEED = 0.02;
const SCROLL_FRICTION = 0.92;
const RADIAL_COMMIT_MIN_MAG = 0.06;
const RADIAL_DIAL_MIN_MAG = 0.08;
const ORBIT_SPREAD_DELTA = 0.12;
const DEFAULT_DRAG_THRESHOLD_NORM = GESTURE_THRESHOLDS.DRAG_THRESHOLD_PX / 1280;

export interface GestureEngineOptions {
  /** Dominant hand used for primary pointing, grabbing, and radial steering (default: "Right"). */
  dominantHand?: HandSide;
  /** Normalized displacement threshold in [0..1] Strike Box space before PINCH_PENDING becomes GRAB_DRAG. */
  dragThresholdNorm?: number;
  /** Whether to publish GestureIntent and HandTelemetryFrame onto maestroBus (default: true). */
  emitToBus?: boolean;
}

function normalizeAngleRad(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

function sectorIndexFromAngle(angleRad: number): number {
  const count = RADIAL_SECTORS.length;
  const shifted = ((angleRad + Math.PI / 2) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI);
  return Math.floor((shifted / (2 * Math.PI)) * count) % count;
}

/**
 * 12-state deterministic spatial gesture FSM and signal-disambiguation engine.
 * Consumes DetectedHand[] frames with explicit timestamps and emits typed GestureIntent events.
 */
export class GestureEngine {
  private readonly dominantHand: HandSide;
  private readonly dragThresholdNorm: number;
  private readonly emitToBus: boolean;
  private readonly cursorFilter = new Point2DOneEuroFilter();

  private state: GestureEngineState = "DORMANT";
  private cursor: Point2D = { x: 0.5, y: 0.5 };
  private prevFilteredPt: Point2D | null = null;
  private prevRawMirrored: Point2D | null = null;
  private lastTimestampMs: number | null = null;
  private fps = 0;
  private commitProgress = 0;

  // Lifecycle & dwell timers
  private dormantPresentSinceMs: number | null = null;
  private handLostSinceMs: number | null = null;
  private wakePalmSinceMs: number | null = null;
  private pointSinceMs: number | null = null;
  private twoSinceMs: number | null = null;
  private okSinceMs: number | null = null;
  private fistSinceMs: number | null = null;
  private openOrbitSinceMs: number | null = null;
  private singleOrbitTriggered = false;
  private aimNoneSinceMs: number | null = null;
  private lastAimExitMs: number | null = null;

  // Anti-Heisenberg pinch & grab state
  private frozenCursor: Point2D | null = null;
  private pinchConfirmCount = 0;
  private pinchAnchor: Point2D = { x: 0.5, y: 0.5 };
  private pinchRawAnchor: Point2D = { x: 0.5, y: 0.5 };
  private lastGrabPos: Point2D = { x: 0.5, y: 0.5 };
  private grabVelocity: Point2D = { x: 0, y: 0 };
  private flickCoastSinceMs: number | null = null;

  // Ballistic flick detector state
  private flickStableSinceMs: number | null = null;
  private lastFlickTriggerMs = -Infinity;
  private swingStart: Point2D | null = null;
  private flickArmed = false;
  private flickPeakSpeed = 0;
  private flickPeakDirVec: Point2D = { x: 0, y: 0 };

  // Scroll glide state
  private lastScrollPos: Point2D = { x: 0.5, y: 0.5 };
  private scrollVelocity: Point2D = { x: 0, y: 0 };

  // Radial menu & rotary dial state
  private radialMode: "bimanual" | "single-ok" = "single-ok";
  private radialAnchor: Point2D = { x: 0.5, y: 0.5 };
  private dialCandidateSector: number | null = null;
  private dialCandidateSinceMs: number | null = null;
  private dialBaselineDeg = 0;
  private prevDialClampedDeg = 0;
  private dialPinchConfirm = 0;
  private dialWaitForRelease = false;

  // Bimanual state
  private bimanualMode: "pinch" | "orbit" = "pinch";
  private bimanualLastDist = 0;
  private bimanualLastAngle = 0;
  private bimanualInitialDist = 0;
  private bimanualOrbitTriggered = false;

  // Legacy pointer state
  private legacyPinchDown = false;
  private legacyPinchConfirm = 0;
  private legacyLastPos: Point2D = { x: 0.5, y: 0.5 };

  constructor(options: GestureEngineOptions = {}) {
    this.dominantHand = options.dominantHand ?? "Right";
    this.dragThresholdNorm = options.dragThresholdNorm ?? DEFAULT_DRAG_THRESHOLD_NORM;
    this.emitToBus = options.emitToBus ?? true;
  }

  getState(): GestureEngineState {
    return this.state;
  }

  reset(): void {
    this.state = "DORMANT";
    this.cursor = { x: 0.5, y: 0.5 };
    this.prevFilteredPt = null;
    this.prevRawMirrored = null;
    this.lastTimestampMs = null;
    this.fps = 0;
    this.commitProgress = 0;
    this.cursorFilter.reset();
    this.clearTransientTimers();
    this.lastFlickTriggerMs = -Infinity;
    this.lastAimExitMs = null;
  }

  feedMouseOverride(): void {
    if (this.state === "MOUSE_YIELD") {
      return;
    }
    if (this.state === "GRAB_DRAG" || this.state === "PINCH_PENDING") {
      this.publishIntent({ type: "GRAB_CANCEL" });
    } else if (this.state === "RADIAL_MENU" || this.state === "ROTARY_DIAL") {
      this.publishIntent({ type: "RADIAL_CANCEL" });
    }
    this.clearTransientTimers();
    this.state = "MOUSE_YIELD";
    this.publishIntent({ type: "INPUT_SOURCE_CHANGED", source: "mouse" });
  }

  wakeFromMouse(): void {
    if (this.state !== "MOUSE_YIELD") {
      return;
    }
    this.clearTransientTimers();
    this.state = "IDLE_WATCH";
    this.publishIntent({ type: "INPUT_SOURCE_CHANGED", source: "hand" });
    this.publishIntent({ type: "WAKE_SHELL" });
  }

  setLegacyMode(enabled: boolean): void {
    if (enabled) {
      if (this.state === "GRAB_DRAG" || this.state === "PINCH_PENDING") {
        this.publishIntent({ type: "GRAB_CANCEL" });
      } else if (this.state === "RADIAL_MENU" || this.state === "ROTARY_DIAL") {
        this.publishIntent({ type: "RADIAL_CANCEL" });
      }
      this.clearTransientTimers();
      this.legacyPinchDown = false;
      this.legacyPinchConfirm = 0;
      this.state = "LEGACY_POINTER";
      this.publishIntent({ type: "LEGACY_TOGGLE", enabled: true });
    } else if (this.state === "LEGACY_POINTER") {
      this.legacyPinchDown = false;
      this.legacyPinchConfirm = 0;
      this.state = "IDLE_WATCH";
      this.publishIntent({ type: "LEGACY_TOGGLE", enabled: false });
    }
  }

  injectSimulatedIntent(intent: GestureIntent): void {
    if (intent.type === "LEGACY_TOGGLE") {
      this.setLegacyMode(intent.enabled);
      return;
    }
    if (intent.type === "SLEEP_DORMANT") {
      this.clearTransientTimers();
      this.state = "DORMANT";
    } else if (intent.type === "WAKE_SHELL" && (this.state === "DORMANT" || this.state === "MOUSE_YIELD")) {
      this.clearTransientTimers();
      this.state = "IDLE_WATCH";
    }
    this.publishIntent(intent);
  }

  processFrame(
    hands: DetectedHand[],
    timestampMs: number,
    inferenceMs = 0,
  ): GestureIntent[] {
    const intents: GestureIntent[] = [];
    const dtSec =
      this.lastTimestampMs !== null && timestampMs > this.lastTimestampMs
        ? (timestampMs - this.lastTimestampMs) / 1000
        : 1 / 60;

    if (this.lastTimestampMs !== null && timestampMs > this.lastTimestampMs) {
      const instFps = clamp(1 / dtSec, 0, 120);
      this.fps = this.fps === 0 ? instFps : this.fps * 0.8 + instFps * 0.2;
    }
    this.lastTimestampMs = timestampMs;

    if (hands.length === 0) {
      this.handleNoHands(timestampMs, dtSec, intents);
      this.emitTelemetryFrame(timestampMs, null, false, "NONE", 1, false, [], inferenceMs);
      this.dispatchIntents(intents);
      return intents;
    }

    this.handLostSinceMs = null;

    const overlapping = hands.length >= 2 && areHandsOverlapping(hands[0], hands[1]);
    const { primary, secondary } = this.assignHands(hands);

    const primaryPose = classifyPose(primary);
    const primaryPinch = pinchRatio(primary.landmarks);
    const rawWrist = primary.landmarks[0];
    const mirroredWrist = { x: mirrorX(rawWrist.x), y: rawWrist.y };
    const edgeWarning = isNearFrameEdge(mirroredWrist);

    const centroid = palmCentroid(primary.landmarks);
    const mirroredCentroid = { x: mirrorX(centroid.x), y: centroid.y };
    const strikePt = mapStrikeBox(mirroredCentroid);
    const filteredPt = this.cursorFilter.filter(strikePt, timestampMs);
    const skeleton2D = primary.landmarks.map((lm) => ({
      x: mirrorX(lm.x),
      y: lm.y,
    }));

    const prevFiltered = this.prevFilteredPt ?? filteredPt;
    this.prevFilteredPt = filteredPt;
    const prevRaw = this.prevRawMirrored ?? mirroredCentroid;
    this.prevRawMirrored = mirroredCentroid;

    // Update flick stability timer whenever hand is comfortably inside frame
    if (edgeWarning) {
      this.flickStableSinceMs = null;
      this.flickArmed = false;
    } else if (this.flickStableSinceMs === null) {
      this.flickStableSinceMs = timestampMs;
      this.swingStart = { ...mirroredCentroid };
    }

    // Handle MOUSE_YIELD wake check exclusively
    if (this.state === "MOUSE_YIELD") {
      this.handleMouseYield(primary, primaryPose, timestampMs, intents);
      this.emitTelemetryFrame(
        timestampMs,
        primary.handedness,
        hands.length >= 2 && !overlapping,
        primaryPose,
        primaryPinch,
        edgeWarning,
        skeleton2D,
        inferenceMs,
      );
      this.dispatchIntents(intents);
      return intents;
    }

    // Handle DORMANT wake check
    if (this.state === "DORMANT") {
      this.handleDormant(edgeWarning, filteredPt, timestampMs, intents);
      this.emitTelemetryFrame(
        timestampMs,
        primary.handedness,
        hands.length >= 2 && !overlapping,
        primaryPose,
        primaryPinch,
        edgeWarning,
        skeleton2D,
        inferenceMs,
      );
      this.dispatchIntents(intents);
      return intents;
    }

    // Global safety Fist Clutch (>= 80ms) overrides any active state
    const secondaryPose = secondary ? classifyPose(secondary) : "NONE";
    const anyFist = primaryPose === "FIST" || (!overlapping && secondaryPose === "FIST");
    if (anyFist && this.state !== "IDLE_WATCH") {
      if (this.fistSinceMs === null) {
        this.fistSinceMs = timestampMs;
      } else if (timestampMs - this.fistSinceMs >= GESTURE_THRESHOLDS.FIST_CLUTCH_MS) {
        this.triggerFistClutch(timestampMs, intents);
        this.emitTelemetryFrame(
          timestampMs,
          primary.handedness,
          hands.length >= 2 && !overlapping,
          primaryPose,
          primaryPinch,
          edgeWarning,
          skeleton2D,
          inferenceMs,
        );
        this.dispatchIntents(intents);
        return intents;
      }
    } else {
      this.fistSinceMs = null;
    }

    // Edge guard freezes action processing to prevent boundary landmark collapse
    if (edgeWarning) {
      this.emitTelemetryFrame(
        timestampMs,
        primary.handedness,
        hands.length >= 2 && !overlapping,
        primaryPose,
        primaryPinch,
        true,
        skeleton2D,
        inferenceMs,
      );
      this.dispatchIntents(intents);
      return intents;
    }

    // Tier 3 overlap guard: cancel/block bimanual transforms if hands cross
    if (overlapping && this.state === "BIMANUAL_TRANSFORM") {
      this.state = "IDLE_WATCH";
      this.bimanualOrbitTriggered = false;
    }

    // Bimanual triggers when two non-overlapping hands are tracked
    if (
      secondary &&
      !overlapping &&
      this.state !== "LEGACY_POINTER" &&
      this.state !== "GRAB_DRAG" &&
      this.state !== "PINCH_PENDING"
    ) {
      const handledBimanual = this.handleBimanual(
        primary,
        secondary,
        primaryPose,
        secondaryPose,
        primaryPinch,
        strikePt,
        filteredPt,
        intents,
      );
      if (handledBimanual) {
        this.emitTelemetryFrame(
          timestampMs,
          primary.handedness,
          true,
          primaryPose,
          primaryPinch,
          false,
          skeleton2D,
          inferenceMs,
        );
        this.dispatchIntents(intents);
        return intents;
      }
    }

    // Single-hand & primary FSM dispatch
    switch (this.state) {
      case "IDLE_WATCH":
        this.handleIdleWatch(
          primaryPose,
          strikePt,
          mirroredCentroid,
          prevRaw,
          filteredPt,
          dtSec,
          timestampMs,
          intents,
        );
        break;
      case "MAGNETIC_AIM":
        this.handleMagneticAim(
          primaryPose,
          primaryPinch,
          mirroredCentroid,
          prevRaw,
          filteredPt,
          prevFiltered,
          dtSec,
          timestampMs,
          intents,
        );
        break;
      case "PINCH_PENDING":
        this.handlePinchPending(primaryPose, primaryPinch, filteredPt, intents);
        break;
      case "GRAB_DRAG":
        this.handleGrabDrag(primaryPose, primaryPinch, filteredPt, dtSec, timestampMs, intents);
        break;
      case "FLICK_COAST":
        this.handleFlickCoast(primaryPose, timestampMs);
        break;
      case "SCROLL_GLIDE":
        this.handleScrollGlide(primaryPose, filteredPt, dtSec, timestampMs, intents);
        break;
      case "RADIAL_MENU":
        this.handleRadialMenu(
          primary,
          secondary,
          primaryPose,
          secondaryPose,
          primaryPinch,
          strikePt,
          timestampMs,
          intents,
        );
        break;
      case "ROTARY_DIAL":
        this.handleRotaryDial(primary, primaryPinch, intents);
        break;
      case "BIMANUAL_TRANSFORM":
        // Reached if secondary disappeared while in bimanual; safely drop to IDLE_WATCH
        this.state = "IDLE_WATCH";
        this.bimanualOrbitTriggered = false;
        break;
      case "LEGACY_POINTER":
        this.handleLegacyPointer(primaryPinch, filteredPt, prevFiltered, dtSec, intents);
        break;
    }

    this.emitTelemetryFrame(
      timestampMs,
      primary.handedness,
      hands.length >= 2 && !overlapping,
      primaryPose,
      primaryPinch,
      false,
      skeleton2D,
      inferenceMs,
    );
    this.dispatchIntents(intents);
    return intents;
  }

  private clearTransientTimers(): void {
    this.dormantPresentSinceMs = null;
    this.handLostSinceMs = null;
    this.wakePalmSinceMs = null;
    this.pointSinceMs = null;
    this.twoSinceMs = null;
    this.okSinceMs = null;
    this.fistSinceMs = null;
    this.openOrbitSinceMs = null;
    this.singleOrbitTriggered = false;
    this.aimNoneSinceMs = null;
    this.frozenCursor = null;
    this.pinchConfirmCount = 0;
    this.commitProgress = 0;
    this.flickStableSinceMs = null;
    this.swingStart = null;
    this.flickArmed = false;
    this.flickPeakSpeed = 0;
    this.flickCoastSinceMs = null;
    this.dialCandidateSector = null;
    this.dialCandidateSinceMs = null;
    this.dialPinchConfirm = 0;
    this.dialWaitForRelease = false;
    this.bimanualOrbitTriggered = false;
  }

  private assignHands(hands: DetectedHand[]): {
    primary: DetectedHand;
    secondary: DetectedHand | null;
  } {
    if (hands.length === 1) {
      return { primary: hands[0], secondary: null };
    }
    const domIdx = hands.findIndex((h) => h.handedness === this.dominantHand);
    if (domIdx === 0) {
      return { primary: hands[0], secondary: hands[1] };
    }
    if (domIdx > 0) {
      return { primary: hands[domIdx], secondary: hands[0] };
    }
    return { primary: hands[0], secondary: hands[1] };
  }

  private handleNoHands(
    timestampMs: number,
    dtSec: number,
    intents: GestureIntent[],
  ): void {
    this.dormantPresentSinceMs = null;
    this.wakePalmSinceMs = null;
    this.fistSinceMs = null;
    this.pointSinceMs = null;
    this.twoSinceMs = null;
    this.okSinceMs = null;
    this.openOrbitSinceMs = null;
    this.flickStableSinceMs = null;
    this.flickArmed = false;

    if (this.handLostSinceMs === null) {
      this.handLostSinceMs = timestampMs;
    }

    if (this.state === "SCROLL_GLIDE") {
      this.emitScrollMomentum(dtSec, intents);
    }

    const lostDuration = timestampMs - this.handLostSinceMs;

    if (
      this.state !== "DORMANT" &&
      this.state !== "IDLE_WATCH" &&
      this.state !== "MOUSE_YIELD" &&
      lostDuration >= GESTURE_THRESHOLDS.HAND_LOST_MS
    ) {
      if (this.state === "GRAB_DRAG" || this.state === "PINCH_PENDING") {
        intents.push({ type: "GRAB_CANCEL" });
      } else if (this.state === "RADIAL_MENU" || this.state === "ROTARY_DIAL") {
        intents.push({ type: "RADIAL_CANCEL" });
      } else if (this.state === "LEGACY_POINTER") {
        intents.push({ type: "LEGACY_TOGGLE", enabled: false });
      }
      this.state = "IDLE_WATCH";
      this.commitProgress = 0;
      this.pinchConfirmCount = 0;
      this.frozenCursor = null;
    }

    if (
      this.state === "IDLE_WATCH" &&
      lostDuration >= GESTURE_THRESHOLDS.DORMANT_TIMEOUT_MS
    ) {
      this.state = "DORMANT";
      this.cursorFilter.reset();
      this.prevFilteredPt = null;
      this.prevRawMirrored = null;
      intents.push({ type: "SLEEP_DORMANT" });
    }
  }

  private handleMouseYield(
    primary: DetectedHand,
    pose: CanonicalPose,
    timestampMs: number,
    intents: GestureIntent[],
  ): void {
    const normal = palmNormal(primary.worldLandmarks, primary.handedness);
    if (pose === "OPEN" && normal.z > 0.35) {
      if (this.wakePalmSinceMs === null) {
        this.wakePalmSinceMs = timestampMs;
      } else if (timestampMs - this.wakePalmSinceMs >= GESTURE_THRESHOLDS.WAKE_PALM_MS) {
        this.wakePalmSinceMs = null;
        this.state = "IDLE_WATCH";
        intents.push({ type: "INPUT_SOURCE_CHANGED", source: "hand" });
        intents.push({ type: "WAKE_SHELL" });
      }
    } else {
      this.wakePalmSinceMs = null;
    }
  }

  private handleDormant(
    edgeWarning: boolean,
    filteredPt: Point2D,
    timestampMs: number,
    intents: GestureIntent[],
  ): void {
    if (edgeWarning) {
      this.dormantPresentSinceMs = null;
      return;
    }
    if (this.dormantPresentSinceMs === null) {
      this.dormantPresentSinceMs = timestampMs;
      this.cursor = { ...filteredPt };
      return;
    }
    if (timestampMs - this.dormantPresentSinceMs >= DORMANT_WAKE_MS) {
      this.dormantPresentSinceMs = null;
      this.cursor = { ...filteredPt };
      this.state = "IDLE_WATCH";
      intents.push({ type: "WAKE_SHELL" });
    }
  }

  private triggerFistClutch(timestampMs: number, intents: GestureIntent[]): void {
    if (this.state === "GRAB_DRAG" || this.state === "PINCH_PENDING") {
      intents.push({ type: "GRAB_CANCEL" });
    } else if (this.state === "RADIAL_MENU" || this.state === "ROTARY_DIAL") {
      intents.push({ type: "RADIAL_CANCEL" });
    } else if (this.state === "LEGACY_POINTER") {
      intents.push({ type: "LEGACY_TOGGLE", enabled: false });
    }
    if (this.state === "MAGNETIC_AIM") {
      this.lastAimExitMs = timestampMs;
    }
    this.state = "IDLE_WATCH";
    this.fistSinceMs = null;
    this.pinchConfirmCount = 0;
    this.commitProgress = 0;
    this.frozenCursor = null;
    this.pointSinceMs = null;
    this.twoSinceMs = null;
    this.okSinceMs = null;
    this.openOrbitSinceMs = null;
    this.bimanualOrbitTriggered = false;
    this.legacyPinchDown = false;
  }

  private handleBimanual(
    primary: DetectedHand,
    secondary: DetectedHand,
    primaryPose: CanonicalPose,
    secondaryPose: CanonicalPose,
    primaryPinch: number,
    strikePt: Point2D,
    filteredPt: Point2D,
    intents: GestureIntent[],
  ): boolean {
    const secondaryPinch = pinchRatio(secondary.landmarks);

    // Guiard non-dominant PALM_UP + light pinch opens Radial Menu
    if (
      (this.state === "IDLE_WATCH" || this.state === "MAGNETIC_AIM") &&
      secondaryPose === "PALM_UP" &&
      secondaryPinch < GESTURE_THRESHOLDS.PINCH_OFF
    ) {
      this.state = "RADIAL_MENU";
      this.radialMode = "bimanual";
      this.radialAnchor = { ...strikePt };
      this.dialCandidateSector = null;
      this.dialCandidateSinceMs = null;
      intents.push({
        type: "RADIAL_OPEN",
        anchorX: this.radialAnchor.x,
        anchorY: this.radialAnchor.y,
        blindMode: false,
      });
      return true;
    }

    const domCentroid = palmCentroid(primary.landmarks);
    const ndCentroid = palmCentroid(secondary.landmarks);
    const domMirrored = { x: mirrorX(domCentroid.x), y: domCentroid.y };
    const ndMirrored = { x: mirrorX(ndCentroid.x), y: ndCentroid.y };

    const dist = Math.hypot(domMirrored.x - ndMirrored.x, domMirrored.y - ndMirrored.y);
    const angle = Math.atan2(domMirrored.y - ndMirrored.y, domMirrored.x - ndMirrored.x);

    const bothPinched =
      primaryPinch < GESTURE_THRESHOLDS.PINCH_ON &&
      secondaryPinch < GESTURE_THRESHOLDS.PINCH_ON;
    const bothOpen = primaryPose === "OPEN" && secondaryPose === "OPEN";

    if (this.state === "BIMANUAL_TRANSFORM") {
      if (this.bimanualMode === "pinch") {
        if (
          primaryPinch > GESTURE_THRESHOLDS.PINCH_OFF ||
          secondaryPinch > GESTURE_THRESHOLDS.PINCH_OFF
        ) {
          this.state = "IDLE_WATCH";
          return true;
        }
        const scaleRatio = this.bimanualLastDist > 1e-4 ? dist / this.bimanualLastDist : 1;
        const deltaAngleRad = normalizeAngleRad(angle - this.bimanualLastAngle);

        if (Math.abs(scaleRatio - 1) > 0.001) {
          intents.push({ type: "BIMANUAL_SCALE", scaleRatio });
        }
        if (Math.abs(deltaAngleRad) > 0.002) {
          intents.push({ type: "BIMANUAL_ROTATE", deltaAngleRad });
        }
        this.bimanualLastDist = dist;
        this.bimanualLastAngle = angle;
        return true;
      }

      // bimanualMode === "orbit"
      if (!bothOpen) {
        this.state = "IDLE_WATCH";
        this.bimanualOrbitTriggered = false;
        return true;
      }
      if (!this.bimanualOrbitTriggered && dist - this.bimanualInitialDist > ORBIT_SPREAD_DELTA) {
        this.bimanualOrbitTriggered = true;
        intents.push({ type: "ORBIT_TRIGGER", expand: true });
      } else if (
        this.bimanualOrbitTriggered &&
        this.bimanualInitialDist - dist > ORBIT_SPREAD_DELTA
      ) {
        this.bimanualOrbitTriggered = false;
        intents.push({ type: "ORBIT_TRIGGER", expand: false });
      }
      return true;
    }

    if (this.state === "IDLE_WATCH" || this.state === "MAGNETIC_AIM") {
      if (bothPinched) {
        this.state = "BIMANUAL_TRANSFORM";
        this.bimanualMode = "pinch";
        this.bimanualLastDist = dist;
        this.bimanualLastAngle = angle;
        this.cursor = { ...filteredPt };
        return true;
      }
      if (bothOpen) {
        this.state = "BIMANUAL_TRANSFORM";
        this.bimanualMode = "orbit";
        this.bimanualInitialDist = dist;
        this.bimanualOrbitTriggered = false;
        return true;
      }
    }

    return false;
  }

  private handleIdleWatch(
    pose: CanonicalPose,
    strikePt: Point2D,
    rawMirrored: Point2D,
    prevRaw: Point2D,
    filteredPt: Point2D,
    dtSec: number,
    timestampMs: number,
    intents: GestureIntent[],
  ): void {
    this.commitProgress = 0;

    // 1. Pointing -> MAGNETIC_AIM (>= 120ms)
    if (pose === "POINT") {
      if (this.pointSinceMs === null) {
        this.pointSinceMs = timestampMs;
      } else if (timestampMs - this.pointSinceMs >= GESTURE_THRESHOLDS.POINT_ENTER_MS) {
        this.pointSinceMs = null;
        this.okSinceMs = null;
        this.openOrbitSinceMs = null;
        this.state = "MAGNETIC_AIM";
        this.cursor = { ...filteredPt };
        intents.push({ type: "AIM_MOVE", x: this.cursor.x, y: this.cursor.y });
        return;
      }
    } else {
      this.pointSinceMs = null;
    }

    // 2. Two-finger -> SCROLL_GLIDE (>= 120ms)
    if (pose === "TWO") {
      if (this.twoSinceMs === null) {
        this.twoSinceMs = timestampMs;
      } else if (timestampMs - this.twoSinceMs >= GESTURE_THRESHOLDS.TWO_ENTER_MS) {
        this.twoSinceMs = null;
        this.state = "SCROLL_GLIDE";
        this.lastScrollPos = { ...filteredPt };
        this.scrollVelocity = { x: 0, y: 0 };
        return;
      }
    } else {
      this.twoSinceMs = null;
    }

    // 3. Single-hand OK -> RADIAL_MENU (>= 260ms, guarded against recent MAGNETIC_AIM exit)
    const okCooldownClear =
      this.lastAimExitMs === null ||
      timestampMs - this.lastAimExitMs >= AIM_EXIT_OK_COOLDOWN_MS;
    if (pose === "OK" && okCooldownClear) {
      if (this.okSinceMs === null) {
        this.okSinceMs = timestampMs;
      } else if (timestampMs - this.okSinceMs >= GESTURE_THRESHOLDS.OK_MENU_MS) {
        this.okSinceMs = null;
        this.state = "RADIAL_MENU";
        this.radialMode = "single-ok";
        this.radialAnchor = { ...strikePt };
        this.cursor = { ...filteredPt };
        this.dialCandidateSector = null;
        this.dialCandidateSinceMs = null;
        intents.push({
          type: "RADIAL_OPEN",
          anchorX: this.radialAnchor.x,
          anchorY: this.radialAnchor.y,
          blindMode: false,
        });
        return;
      }
    } else {
      this.okSinceMs = null;
    }

    // 4. OPEN hand: ballistic swipe OR single-hand stationary Orbit fallback (>= 400ms)
    if (pose === "OPEN") {
      const swiped = this.updateBallisticFlick(rawMirrored, prevRaw, dtSec, timestampMs, intents);
      if (swiped) {
        this.openOrbitSinceMs = null;
        return;
      }

      const speed = dtSec > 0 ? Math.hypot(rawMirrored.x - prevRaw.x, rawMirrored.y - prevRaw.y) / dtSec : 0;
      if (speed < 0.35) {
        if (this.openOrbitSinceMs === null) {
          this.openOrbitSinceMs = timestampMs;
        } else if (
          !this.singleOrbitTriggered &&
          timestampMs - this.openOrbitSinceMs >= GESTURE_THRESHOLDS.SINGLE_HAND_ORBIT_MS
        ) {
          this.singleOrbitTriggered = true;
          intents.push({ type: "ORBIT_TRIGGER", expand: true });
        }
      } else {
        this.openOrbitSinceMs = null;
      }
    } else {
      this.openOrbitSinceMs = null;
      this.singleOrbitTriggered = false;
      this.flickArmed = false;
      this.flickPeakSpeed = 0;
      this.swingStart = { ...rawMirrored };
    }
  }

  private handleMagneticAim(
    pose: CanonicalPose,
    pRatio: number,
    rawMirrored: Point2D,
    prevRaw: Point2D,
    filteredPt: Point2D,
    prevFiltered: Point2D,
    dtSec: number,
    timestampMs: number,
    intents: GestureIntent[],
  ): void {
    // Allow ballistic flick directly if user opens hand in MAGNETIC_AIM
    if (pose === "OPEN") {
      this.updateBallisticFlick(rawMirrored, prevRaw, dtSec, timestampMs, intents);
    } else {
      this.flickArmed = false;
      this.flickPeakSpeed = 0;
      this.swingStart = { ...rawMirrored };
    }

    // Transition to SCROLL_GLIDE on TWO (>= 120ms)
    if (pose === "TWO") {
      if (this.twoSinceMs === null) {
        this.twoSinceMs = timestampMs;
      } else if (timestampMs - this.twoSinceMs >= GESTURE_THRESHOLDS.TWO_ENTER_MS) {
        this.twoSinceMs = null;
        this.frozenCursor = null;
        this.pinchConfirmCount = 0;
        this.commitProgress = 0;
        this.state = "SCROLL_GLIDE";
        this.lastScrollPos = { ...filteredPt };
        this.scrollVelocity = { x: 0, y: 0 };
        return;
      }
    } else {
      this.twoSinceMs = null;
    }

    // Anti-Heisenberg pre-freeze: freeze pointer before pinch contact
    if (pRatio < GESTURE_THRESHOLDS.PINCH_FREEZE_PRE) {
      if (this.frozenCursor === null) {
        this.frozenCursor = { ...this.cursor };
      }
      this.cursor = { ...this.frozenCursor };
    } else {
      this.frozenCursor = null;
      const rawDelta = {
        x: filteredPt.x - prevFiltered.x,
        y: filteredPt.y - prevFiltered.y,
      };
      const gained = applyCdGain(rawDelta, dtSec);
      this.cursor = {
        x: clamp(this.cursor.x + gained.x, 0, 1),
        y: clamp(this.cursor.y + gained.y, 0, 1),
      };
      if (Math.hypot(gained.x, gained.y) > 1e-5) {
        intents.push({ type: "AIM_MOVE", x: this.cursor.x, y: this.cursor.y });
      }
    }

    // Pinch confirmation with hysteresis & 2-frame debounce
    if (pRatio < GESTURE_THRESHOLDS.PINCH_ON) {
      this.pinchConfirmCount += 1;
      this.commitProgress = clamp(
        this.pinchConfirmCount / GESTURE_THRESHOLDS.PINCH_CONFIRM_FRAMES,
        0,
        1,
      );
      if (this.pinchConfirmCount >= GESTURE_THRESHOLDS.PINCH_CONFIRM_FRAMES) {
        this.state = "PINCH_PENDING";
        this.pinchAnchor = { ...(this.frozenCursor ?? this.cursor) };
        this.cursor = { ...this.pinchAnchor };
        this.pinchRawAnchor = { ...filteredPt };
        this.commitProgress = 1;
        this.aimNoneSinceMs = null;
        return;
      }
    } else {
      this.pinchConfirmCount = 0;
      const band = GESTURE_THRESHOLDS.PINCH_OFF - GESTURE_THRESHOLDS.PINCH_ON;
      this.commitProgress =
        pRatio < GESTURE_THRESHOLDS.PINCH_OFF
          ? clamp(((GESTURE_THRESHOLDS.PINCH_OFF - pRatio) / band) * 0.9, 0, 0.9)
          : 0;
    }

    // Graceful return to IDLE_WATCH if hand relaxes out of POINT/PINCH for >= 250ms
    if (pose === "NONE" || pose === "OPEN") {
      if (this.aimNoneSinceMs === null) {
        this.aimNoneSinceMs = timestampMs;
      } else if (timestampMs - this.aimNoneSinceMs >= 250) {
        this.aimNoneSinceMs = null;
        this.frozenCursor = null;
        this.pinchConfirmCount = 0;
        this.commitProgress = 0;
        this.lastAimExitMs = timestampMs;
        this.state = "IDLE_WATCH";
      }
    } else {
      this.aimNoneSinceMs = null;
    }
  }

  private handlePinchPending(
    pose: CanonicalPose,
    pRatio: number,
    filteredPt: Point2D,
    intents: GestureIntent[],
  ): void {
    // Cursor stays frozen at pinchAnchor to eliminate Heisenberg pinch jitter
    this.cursor = { ...this.pinchAnchor };
    this.commitProgress = 1;

    // While FIST clutch is accumulating toward 80ms, hold state without firing click
    if (pose === "FIST") {
      return;
    }

    const disp = Math.hypot(
      filteredPt.x - this.pinchRawAnchor.x,
      filteredPt.y - this.pinchRawAnchor.y,
    );

    if (pRatio > GESTURE_THRESHOLDS.PINCH_OFF) {
      // Released before exceeding drag threshold => crisp target click/commit
      intents.push({
        type: "TARGET_COMMIT",
        x: this.pinchAnchor.x,
        y: this.pinchAnchor.y,
      });
      this.state = "MAGNETIC_AIM";
      this.pinchConfirmCount = 0;
      this.frozenCursor = null;
      this.commitProgress = 0;
      return;
    }

    if (disp > this.dragThresholdNorm) {
      this.state = "GRAB_DRAG";
      this.lastGrabPos = { ...filteredPt };
      this.grabVelocity = { x: 0, y: 0 };
      intents.push({
        type: "GRAB_START",
        x: this.pinchAnchor.x,
        y: this.pinchAnchor.y,
      });
    }
  }

  private handleGrabDrag(
    pose: CanonicalPose,
    pRatio: number,
    filteredPt: Point2D,
    dtSec: number,
    timestampMs: number,
    intents: GestureIntent[],
  ): void {
    this.commitProgress = 1;
    // While FIST clutch is accumulating toward 80ms, freeze drag without emitting GRAB_RELEASE
    if (pose === "FIST") {
      return;
    }
    const dx = filteredPt.x - this.lastGrabPos.x;
    const dy = filteredPt.y - this.lastGrabPos.y;
    this.lastGrabPos = { ...filteredPt };
    this.cursor = {
      x: clamp(this.cursor.x + dx, 0, 1),
      y: clamp(this.cursor.y + dy, 0, 1),
    };

    if (dtSec > 0) {
      const vx = dx / dtSec;
      const vy = dy / dtSec;
      this.grabVelocity = {
        x: this.grabVelocity.x * 0.4 + vx * 0.6,
        y: this.grabVelocity.y * 0.4 + vy * 0.6,
      };
    }

    if (pRatio > GESTURE_THRESHOLDS.PINCH_OFF) {
      const releaseSpeed = Math.hypot(this.grabVelocity.x, this.grabVelocity.y);
      intents.push({
        type: "GRAB_RELEASE",
        velocityX: this.grabVelocity.x,
        velocityY: this.grabVelocity.y,
        x: this.cursor.x,
        y: this.cursor.y,
      });
      this.pinchConfirmCount = 0;
      this.frozenCursor = null;
      this.commitProgress = 0;

      if (releaseSpeed > GESTURE_THRESHOLDS.FLICK_VELOCITY_THRESHOLD) {
        this.state = "FLICK_COAST";
        this.flickCoastSinceMs = timestampMs;
      } else {
        this.state = "MAGNETIC_AIM";
      }
      return;
    }

    if (Math.hypot(dx, dy) > 1e-5) {
      intents.push({
        type: "GRAB_MOVE",
        dx,
        dy,
        x: this.cursor.x,
        y: this.cursor.y,
      });
    }
  }

  private handleFlickCoast(pose: CanonicalPose, timestampMs: number): void {
    if (this.flickCoastSinceMs === null) {
      this.flickCoastSinceMs = timestampMs;
    }
    if (
      pose === "POINT" ||
      timestampMs - this.flickCoastSinceMs >= FLICK_COAST_MS
    ) {
      this.flickCoastSinceMs = null;
      this.state = "MAGNETIC_AIM";
    }
  }

  private handleScrollGlide(
    pose: CanonicalPose,
    filteredPt: Point2D,
    dtSec: number,
    timestampMs: number,
    intents: GestureIntent[],
  ): void {
    if (pose === "TWO") {
      this.pointSinceMs = null;
      const dx = filteredPt.x - this.lastScrollPos.x;
      const dy = filteredPt.y - this.lastScrollPos.y;
      this.lastScrollPos = { ...filteredPt };
      if (dtSec > 0) {
        this.scrollVelocity = { x: dx / dtSec, y: dy / dtSec };
      }
      if (Math.hypot(dx, dy) > 1e-5) {
        intents.push({ type: "SCROLL_DELTA", dx, dy, isMomentum: false });
      }
      return;
    }

    // Release momentum glide
    this.emitScrollMomentum(dtSec, intents);

    if (pose === "POINT") {
      if (this.pointSinceMs === null) {
        this.pointSinceMs = timestampMs;
      } else if (timestampMs - this.pointSinceMs >= GESTURE_THRESHOLDS.POINT_ENTER_MS) {
        this.pointSinceMs = null;
        this.state = "MAGNETIC_AIM";
        this.cursor = { ...filteredPt };
      }
      return;
    }

    this.pointSinceMs = null;
    if (Math.hypot(this.scrollVelocity.x, this.scrollVelocity.y) <= SCROLL_MOMENTUM_MIN_SPEED) {
      this.state = "IDLE_WATCH";
    }
  }

  private emitScrollMomentum(dtSec: number, intents: GestureIntent[]): void {
    const speed = Math.hypot(this.scrollVelocity.x, this.scrollVelocity.y);
    if (speed <= SCROLL_MOMENTUM_MIN_SPEED) {
      this.scrollVelocity = { x: 0, y: 0 };
      return;
    }
    const dx = this.scrollVelocity.x * dtSec;
    const dy = this.scrollVelocity.y * dtSec;
    intents.push({ type: "SCROLL_DELTA", dx, dy, isMomentum: true });
    this.scrollVelocity = {
      x: this.scrollVelocity.x * SCROLL_FRICTION,
      y: this.scrollVelocity.y * SCROLL_FRICTION,
    };
  }

  private handleRadialMenu(
    primary: DetectedHand,
    secondary: DetectedHand | null,
    primaryPose: CanonicalPose,
    secondaryPose: CanonicalPose,
    primaryPinch: number,
    filteredPt: Point2D,
    timestampMs: number,
    intents: GestureIntent[],
  ): void {
    const vx = filteredPt.x - this.radialAnchor.x;
    const vy = filteredPt.y - this.radialAnchor.y;
    const magnitude = Math.hypot(vx, vy);
    const angleRad = Math.atan2(vy, vx);
    const sectorIndex = sectorIndexFromAngle(angleRad);

    intents.push({ type: "RADIAL_VECTOR", angleRad, magnitude });

    // Check dwell on dial-capable sector (MEDIA / LAYOUT)
    const sector = RADIAL_SECTORS[sectorIndex];
    if (magnitude >= RADIAL_DIAL_MIN_MAG && sector?.hasDial) {
      if (this.dialCandidateSector !== sectorIndex) {
        this.dialCandidateSector = sectorIndex;
        this.dialCandidateSinceMs = timestampMs;
      } else if (
        this.dialCandidateSinceMs !== null &&
        timestampMs - this.dialCandidateSinceMs >= RADIAL_DIAL_DWELL_MS
      ) {
        this.state = "ROTARY_DIAL";
        this.dialBaselineDeg = wristRollDegrees(primary.landmarks);
        this.prevDialClampedDeg = 0;
        this.dialPinchConfirm = 0;
        this.dialWaitForRelease = primaryPinch < GESTURE_THRESHOLDS.PINCH_OFF;
        intents.push({ type: "RADIAL_COMMIT", sectorIndex });
        return;
      }
    } else {
      this.dialCandidateSector = null;
      this.dialCandidateSinceMs = null;
    }

    const secondaryPinch = secondary ? pinchRatio(secondary.landmarks) : 1;
    const releaseTriggered =
      this.radialMode === "bimanual"
        ? !secondary ||
          secondaryPose !== "PALM_UP" ||
          secondaryPinch > GESTURE_THRESHOLDS.PINCH_OFF
        : primaryPose !== "OK" && primaryPinch > GESTURE_THRESHOLDS.PINCH_OFF;

    if (releaseTriggered) {
      if (magnitude >= RADIAL_COMMIT_MIN_MAG) {
        intents.push({ type: "RADIAL_COMMIT", sectorIndex });
      } else {
        intents.push({ type: "RADIAL_CANCEL" });
      }
      this.dialCandidateSector = null;
      this.dialCandidateSinceMs = null;
      this.state = "IDLE_WATCH";
    }
  }

  private handleRotaryDial(
    primary: DetectedHand,
    pRatio: number,
    intents: GestureIntent[],
  ): void {
    const currentDeg = wristRollDegrees(primary.landmarks);
    const totalClamped = clampWristRollDelta(currentDeg - this.dialBaselineDeg);
    const deltaDegrees = totalClamped - this.prevDialClampedDeg;

    if (Math.abs(deltaDegrees) > 0.25) {
      this.prevDialClampedDeg = totalClamped;
      intents.push({ type: "DIAL_ROTATE", deltaDegrees });
    }

    if (this.dialWaitForRelease) {
      if (pRatio > GESTURE_THRESHOLDS.PINCH_OFF) {
        this.dialWaitForRelease = false;
      }
      return;
    }

    if (pRatio < GESTURE_THRESHOLDS.PINCH_ON) {
      this.dialPinchConfirm += 1;
      if (this.dialPinchConfirm >= GESTURE_THRESHOLDS.PINCH_CONFIRM_FRAMES) {
        this.dialPinchConfirm = 0;
        this.state = "IDLE_WATCH";
        intents.push({ type: "DIAL_COMMIT" });
      }
    } else {
      this.dialPinchConfirm = 0;
    }
  }

  private handleLegacyPointer(
    pRatio: number,
    filteredPt: Point2D,
    prevFiltered: Point2D,
    dtSec: number,
    intents: GestureIntent[],
  ): void {
    const gained = applyCdGain(
      { x: filteredPt.x - prevFiltered.x, y: filteredPt.y - prevFiltered.y },
      dtSec,
    );
    this.cursor = {
      x: clamp(this.cursor.x + gained.x, 0, 1),
      y: clamp(this.cursor.y + gained.y, 0, 1),
    };

    if (!this.legacyPinchDown) {
      if (Math.hypot(gained.x, gained.y) > 1e-5) {
        intents.push({ type: "AIM_MOVE", x: this.cursor.x, y: this.cursor.y });
      }
      if (pRatio < GESTURE_THRESHOLDS.PINCH_ON) {
        this.legacyPinchConfirm += 1;
        if (this.legacyPinchConfirm >= GESTURE_THRESHOLDS.PINCH_CONFIRM_FRAMES) {
          this.legacyPinchDown = true;
          this.legacyLastPos = { ...this.cursor };
          intents.push({ type: "GRAB_START", x: this.cursor.x, y: this.cursor.y });
        }
      } else {
        this.legacyPinchConfirm = 0;
      }
    } else if (pRatio > GESTURE_THRESHOLDS.PINCH_OFF) {
      this.legacyPinchDown = false;
      this.legacyPinchConfirm = 0;
      intents.push({
        type: "GRAB_RELEASE",
        velocityX: 0,
        velocityY: 0,
        x: this.cursor.x,
        y: this.cursor.y,
      });
    } else {
      const dx = this.cursor.x - this.legacyLastPos.x;
      const dy = this.cursor.y - this.legacyLastPos.y;
      if (Math.hypot(dx, dy) > 1e-5) {
        this.legacyLastPos = { ...this.cursor };
        intents.push({ type: "GRAB_MOVE", dx, dy, x: this.cursor.x, y: this.cursor.y });
      }
    }
  }

  private updateBallisticFlick(
    filteredPt: Point2D,
    prevFiltered: Point2D,
    dtSec: number,
    timestampMs: number,
    intents: GestureIntent[],
  ): boolean {
    if (
      this.flickStableSinceMs === null ||
      timestampMs - this.flickStableSinceMs < GESTURE_THRESHOLDS.FLICK_STABLE_MS ||
      timestampMs - this.lastFlickTriggerMs < GESTURE_THRESHOLDS.FLICK_COOLDOWN_MS
    ) {
      this.flickArmed = false;
      this.flickPeakSpeed = 0;
      this.swingStart = { ...filteredPt };
      return false;
    }

    if (this.swingStart === null) {
      this.swingStart = { ...filteredPt };
    }

    const speed =
      dtSec > 0
        ? Math.hypot(filteredPt.x - prevFiltered.x, filteredPt.y - prevFiltered.y) / dtSec
        : 0;

    if (!this.flickArmed && speed < 0.35) {
      this.swingStart = { ...filteredPt };
      this.flickPeakSpeed = 0;
      return false;
    }

    const dispX = filteredPt.x - this.swingStart.x;
    const dispY = filteredPt.y - this.swingStart.y;
    const disp = Math.hypot(dispX, dispY);

    if (
      !this.flickArmed &&
      speed > GESTURE_THRESHOLDS.FLICK_VELOCITY_THRESHOLD &&
      disp >= GESTURE_THRESHOLDS.FLICK_DISPLACEMENT_MIN
    ) {
      this.flickArmed = true;
      this.flickPeakSpeed = speed;
      this.flickPeakDirVec = { x: dispX, y: dispY };
      return false;
    }

    if (this.flickArmed) {
      if (speed >= this.flickPeakSpeed) {
        this.flickPeakSpeed = speed;
        this.flickPeakDirVec = { x: dispX, y: dispY };
        return false;
      }
      if (speed <= 0.5 * this.flickPeakSpeed) {
        const direction: "left" | "right" | "up" | "down" =
          Math.abs(this.flickPeakDirVec.x) >= Math.abs(this.flickPeakDirVec.y)
            ? this.flickPeakDirVec.x > 0
              ? "right"
              : "left"
            : this.flickPeakDirVec.y > 0
              ? "down"
              : "up";
        intents.push({
          type: "BALLISTIC_SWIPE",
          direction,
          velocity: this.flickPeakSpeed,
        });
        this.lastFlickTriggerMs = timestampMs;
        this.flickArmed = false;
        this.flickPeakSpeed = 0;
        this.swingStart = { ...filteredPt };
        return true;
      }
    }

    return false;
  }

  private dispatchIntents(intents: GestureIntent[]): void {
    if (!this.emitToBus) {
      return;
    }
    for (const intent of intents) {
      maestroBus.emitIntent(intent);
    }
  }

  private publishIntent(intent: GestureIntent): void {
    if (this.emitToBus) {
      maestroBus.emitIntent(intent);
    }
  }

  private emitTelemetryFrame(
    timestampMs: number,
    activeHand: HandSide | null,
    bimanualActive: boolean,
    pose: CanonicalPose,
    pRatio: number,
    edgeWarning: boolean,
    skeleton2D: Point2D[],
    inferenceMs: number,
  ): void {
    if (!this.emitToBus) {
      return;
    }
    const frame: HandTelemetryFrame = {
      timestampMs,
      engineState: this.state,
      activeHand,
      bimanualActive,
      pose,
      cursorNorm: activeHand ? { ...this.cursor } : null,
      pinchRatio: pRatio,
      commitProgress: this.commitProgress,
      edgeWarning,
      skeleton2D,
      inferenceMs,
      fps: this.fps,
    };
    maestroBus.emitTelemetry(frame);
  }
}
