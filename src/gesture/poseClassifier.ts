import { GESTURE_THRESHOLDS } from "../core/tokens";
import type { CanonicalPose, DetectedHand, HandLandmark } from "../core/types";
import {
  distance3D,
  isFingerExtended,
  isThumbExtended,
  palmNormal,
  pinchRatio,
} from "./geometry";

const HAND_OVERLAP_WRIST_MIN_DIST = 0.15;

interface BBox2D {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

function computeBoundingBox(landmarks: HandLandmark[]): BBox2D {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const lm of landmarks) {
    if (lm.x < minX) minX = lm.x;
    if (lm.x > maxX) maxX = lm.x;
    if (lm.y < minY) minY = lm.y;
    if (lm.y > maxY) maxY = lm.y;
  }

  return { minX, maxX, minY, maxY };
}

/**
 * Classifies a 21-landmark hand into one of Maestro's canonical discrete poses.
 */
export function classifyPose(hand: DetectedHand): CanonicalPose {
  const { landmarks, worldLandmarks, handedness } = hand;
  if (landmarks.length < 21 || worldLandmarks.length < 21) {
    return "NONE";
  }

  const index = isFingerExtended(worldLandmarks, 8, 6);
  const middle = isFingerExtended(worldLandmarks, 12, 10);
  const ring = isFingerExtended(worldLandmarks, 16, 14);
  const pinky = isFingerExtended(worldLandmarks, 20, 18);
  const thumb = isThumbExtended(worldLandmarks);
  const pRatio = pinchRatio(landmarks);
  const normal = palmNormal(worldLandmarks, handedness);

  // Palm facing upward (negative Y in MediaPipe Y-down coordinates) with open fingers
  if (normal.y < -0.55 && middle && ring && pinky) {
    return "PALM_UP";
  }

  // OK sign: thumb-index loop with middle, ring, and pinky extended
  if (pRatio < 0.34 && middle && ring && pinky) {
    return "OK";
  }

  // Thumb-index pinch: close aperture while index is forward of palm (distinguishes from tight fist)
  const indexTipToWrist = distance3D(worldLandmarks[8], worldLandmarks[0]);
  const indexPipToWrist = distance3D(worldLandmarks[6], worldLandmarks[0]);
  if (
    pRatio < GESTURE_THRESHOLDS.PINCH_ON &&
    (index || indexTipToWrist >= 0.85 * indexPipToWrist)
  ) {
    return "PINCH";
  }

  // Fist: all four non-thumb fingers curled
  if (!index && !middle && !ring && !pinky) {
    return "FIST";
  }

  // Single index point
  if (index && !middle && !ring && !pinky) {
    return "POINT";
  }

  // Two-finger scroll pose (index + middle extended)
  if (index && middle && !ring && !pinky) {
    return "TWO";
  }

  // Open palm: all four fingers extended (and thumb extended or non-pinching)
  if (index && middle && ring && pinky && (thumb || pRatio >= 0.34)) {
    return "OPEN";
  }

  return "NONE";
}

/**
 * Tier 3 safety guard: returns true if two detected hands overlap in 2D bounding box
 * or if their wrists are closer than 0.15 normalized screen width.
 */
export function areHandsOverlapping(a: DetectedHand, b: DetectedHand): boolean {
  if (a.landmarks.length < 21 || b.landmarks.length < 21) {
    return false;
  }

  const wristDist = Math.hypot(
    a.landmarks[0].x - b.landmarks[0].x,
    a.landmarks[0].y - b.landmarks[0].y,
  );
  if (wristDist < HAND_OVERLAP_WRIST_MIN_DIST) {
    return true;
  }

  const boxA = computeBoundingBox(a.landmarks);
  const boxB = computeBoundingBox(b.landmarks);

  return (
    boxA.minX <= boxB.maxX &&
    boxA.maxX >= boxB.minX &&
    boxA.minY <= boxB.maxY &&
    boxA.maxY >= boxB.minY
  );
}
