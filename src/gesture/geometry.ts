import { GESTURE_THRESHOLDS } from "../core/tokens";
import type { HandLandmark, HandSide, Point2D, Point3D } from "../core/types";

const PALM_CENTROID_INDICES = [0, 5, 9, 13, 17] as const;
const EPSILON = 1e-6;

// Nonlinear CD-Gain curve parameters (docs/handgesture/01-expressive-capability-and-constraints.md)
const CD_GAIN_MIN = 0.65;
const CD_GAIN_MAX = 1.85;
const CD_GAIN_MID_SPEED = 0.45;
const CD_GAIN_SLOPE = 0.15;

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function distance3D(a: Point3D, b: Point3D): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

/**
 * Mirrors normalized X coordinate from raw webcam space to user-facing screen space.
 */
export function mirrorX(x: number): number {
  return 1 - x;
}

/**
 * Computes the 2D centroid of the palm using wrist (0) and MCP joints (5, 9, 13, 17).
 */
export function palmCentroid(landmarks: HandLandmark[]): Point2D {
  if (landmarks.length < 18) {
    return { x: 0.5, y: 0.5 };
  }
  let sumX = 0;
  let sumY = 0;
  for (const idx of PALM_CENTROID_INDICES) {
    sumX += landmarks[idx].x;
    sumY += landmarks[idx].y;
  }
  const count = PALM_CENTROID_INDICES.length;
  return { x: sumX / count, y: sumY / count };
}

/**
 * Computes palm scale reference S = ||L0 - L9|| (wrist to middle MCP).
 */
export function palmScale(landmarks: HandLandmark[]): number {
  if (landmarks.length < 10) {
    return 0;
  }
  return distance3D(landmarks[0], landmarks[9]);
}

/**
 * Checks whether a non-thumb finger is extended using world-space radial distance ratio:
 * ||tip - wrist|| > 1.05 * ||pip - wrist||.
 */
export function isFingerExtended(
  worldLandmarks: HandLandmark[],
  tipIdx: number,
  pipIdx: number,
): boolean {
  if (
    worldLandmarks.length <= Math.max(tipIdx, pipIdx) ||
    worldLandmarks.length === 0
  ) {
    return false;
  }
  const wrist = worldLandmarks[0];
  const tipDist = distance3D(worldLandmarks[tipIdx], wrist);
  const pipDist = distance3D(worldLandmarks[pipIdx], wrist);
  return tipDist > 1.05 * pipDist;
}

/**
 * Checks whether the thumb is extended outward from the palm in metric world landmarks.
 * Combines radial wrist distance, abduction away from pinky MCP (17), and separation from index MCP (5).
 */
export function isThumbExtended(worldLandmarks: HandLandmark[]): boolean {
  if (worldLandmarks.length < 18) {
    return false;
  }
  const wrist = worldLandmarks[0];
  const thumbMcp = worldLandmarks[2];
  const thumbIp = worldLandmarks[3];
  const thumbTip = worldLandmarks[4];
  const indexMcp = worldLandmarks[5];
  const pinkyMcp = worldLandmarks[17];

  const scale = Math.max(palmScale(worldLandmarks), EPSILON);
  const tipToWrist = distance3D(thumbTip, wrist);
  const ipToWrist = distance3D(thumbIp, wrist);
  const tipToPinkyMcp = distance3D(thumbTip, pinkyMcp);
  const mcpToPinkyMcp = distance3D(thumbMcp, pinkyMcp);
  const tipToIndexMcp = distance3D(thumbTip, indexMcp);

  return (
    tipToWrist > 1.05 * ipToWrist &&
    tipToPinkyMcp > 1.1 * mcpToPinkyMcp &&
    tipToIndexMcp > 0.35 * scale
  );
}

/**
 * Palm-normalized thumb-index pinch aperture: ||L4 - L8|| / palmScale, clamped to [0, 2].
 */
export function pinchRatio(landmarks: HandLandmark[]): number {
  if (landmarks.length < 10) {
    return 1;
  }
  const scale = palmScale(landmarks);
  if (scale <= EPSILON) {
    return 2;
  }
  return clamp(distance3D(landmarks[4], landmarks[8]) / scale, 0, 2);
}

/**
 * Palm-normalized thumb-middle pinch aperture: ||L4 - L12|| / palmScale.
 */
export function middlePinchRatio(landmarks: HandLandmark[]): number {
  if (landmarks.length < 13) {
    return 1;
  }
  const scale = palmScale(landmarks);
  if (scale <= EPSILON) {
    return 2;
  }
  return distance3D(landmarks[4], landmarks[12]) / scale;
}

/**
 * Computes unit palm normal vector from cross(L5 - L0, L17 - L0),
 * adjusted by handedness so positive Z points out of the palm toward the camera.
 */
export function palmNormal(
  worldLandmarks: HandLandmark[],
  handedness: HandSide,
): Point3D {
  if (worldLandmarks.length < 18) {
    return { x: 0, y: 0, z: 1 };
  }
  const wrist = worldLandmarks[0];
  const indexMcp = worldLandmarks[5];
  const pinkyMcp = worldLandmarks[17];

  const ax = indexMcp.x - wrist.x;
  const ay = indexMcp.y - wrist.y;
  const az = indexMcp.z - wrist.z;

  const bx = pinkyMcp.x - wrist.x;
  const by = pinkyMcp.y - wrist.y;
  const bz = pinkyMcp.z - wrist.z;

  const sign = handedness === "Right" ? 1 : -1;
  const cx = (ay * bz - az * by) * sign;
  const cy = (az * bx - ax * bz) * sign;
  const cz = (ax * by - ay * bx) * sign;

  const len = Math.hypot(cx, cy, cz);
  if (len <= EPSILON) {
    return { x: 0, y: 0, z: 1 };
  }
  return { x: cx / len, y: cy / len, z: cz / len };
}

/**
 * Forearm/wrist roll angle in degrees computed across the palm transverse axis (L5 -> L17).
 */
export function wristRollDegrees(landmarks: HandLandmark[]): number {
  if (landmarks.length < 18) {
    return 0;
  }
  const indexMcp = landmarks[5];
  const pinkyMcp = landmarks[17];
  const rad = Math.atan2(pinkyMcp.y - indexMcp.y, pinkyMcp.x - indexMcp.x);
  return (rad * 180) / Math.PI;
}

/**
 * Wraps an angular delta to [-180, 180] and clamps it to [-WRIST_ROLL_MAX_DEG, WRIST_ROLL_MAX_DEG] ([-45, 45]).
 */
export function clampWristRollDelta(deg: number): number {
  const wrapped = ((((deg + 180) % 360) + 360) % 360) - 180;
  const maxDeg = GESTURE_THRESHOLDS.WRIST_ROLL_MAX_DEG;
  return clamp(wrapped, -maxDeg, maxDeg);
}

/**
 * Maps a mirrored camera-space point into the comfortable Active Strike Box [0..1]^2.
 */
export function mapStrikeBox(mirroredPoint: Point2D): Point2D {
  const { xMin, xMax, yMin, yMax } = GESTURE_THRESHOLDS.STRIKE_BOX;
  const xSpan = Math.max(xMax - xMin, EPSILON);
  const ySpan = Math.max(yMax - yMin, EPSILON);
  return {
    x: clamp((mirroredPoint.x - xMin) / xSpan, 0, 1),
    y: clamp((mirroredPoint.y - yMin) / ySpan, 0, 1),
  };
}

/**
 * Applies a nonlinear sigmoid Control-Display (CD) gain curve:
 * lower gain at slow speeds for precision aiming, amplified gain at high speeds for wide traversal.
 */
export function applyCdGain(delta: Point2D, dtSec: number): Point2D {
  if (dtSec <= 0) {
    return { x: delta.x * CD_GAIN_MIN, y: delta.y * CD_GAIN_MIN };
  }
  const speed = Math.hypot(delta.x, delta.y) / dtSec;
  const sigma = 1 / (1 + Math.exp(-(speed - CD_GAIN_MID_SPEED) / CD_GAIN_SLOPE));
  const gain = CD_GAIN_MIN + (CD_GAIN_MAX - CD_GAIN_MIN) * sigma;
  return {
    x: delta.x * gain,
    y: delta.y * gain,
  };
}

/**
 * Returns true if the wrist landmark approaches closer than EDGE_GUARD_MARGIN (8%) to any frame border.
 */
export function isNearFrameEdge(wrist: Point2D): boolean {
  const m = GESTURE_THRESHOLDS.EDGE_GUARD_MARGIN;
  return wrist.x < m || wrist.x > 1 - m || wrist.y < m || wrist.y > 1 - m;
}
