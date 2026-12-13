import { describe, expect, it } from "vitest";
import type { DetectedHand, HandLandmark, HandSide } from "../../core/types";
import {
  applyCdGain,
  clampWristRollDelta,
  isFingerExtended,
  isNearFrameEdge,
  isThumbExtended,
  mapStrikeBox,
  middlePinchRatio,
  mirrorX,
  palmCentroid,
  palmNormal,
  palmScale,
  pinchRatio,
  wristRollDegrees,
} from "../geometry";
import { areHandsOverlapping, classifyPose } from "../poseClassifier";

function makeBlankLandmarks(): HandLandmark[] {
  return Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.6, z: 0 }));
}

function makePoseLandmarks(
  pose: "OPEN" | "FIST" | "POINT" | "TWO" | "PINCH" | "OK" | "PALM_UP",
  handedness: HandSide = "Right",
): { landmarks: HandLandmark[]; worldLandmarks: HandLandmark[] } {
  const world = makeBlankLandmarks();
  const sign = handedness === "Right" ? 1 : -1;

  if (pose === "PALM_UP") {
    // Wrist at origin, fingers pointing toward camera (-Z), palm facing UP (-Y in Y-down coords)
    world[0] = { x: 0, y: 0, z: 0 };
    world[5] = { x: -0.03 * sign, y: 0, z: -0.08 };
    world[9] = { x: 0, y: 0, z: -0.09 };
    world[13] = { x: 0.025 * sign, y: 0, z: -0.085 };
    world[17] = { x: 0.05 * sign, y: 0, z: -0.075 };

    world[1] = { x: -0.03 * sign, y: 0, z: -0.02 };
    world[2] = { x: -0.05 * sign, y: 0, z: -0.04 };
    world[3] = { x: -0.07 * sign, y: 0, z: -0.06 };
    world[4] = { x: -0.09 * sign, y: 0, z: -0.08 };

    for (const [mcp, pip, tip] of [
      [5, 6, 8],
      [9, 10, 12],
      [13, 14, 16],
      [17, 18, 20],
    ]) {
      world[pip] = { x: world[mcp].x, y: 0, z: world[mcp].z - 0.04 };
      world[tip - 1] = { x: world[mcp].x, y: 0, z: world[mcp].z - 0.06 };
      world[tip] = { x: world[mcp].x, y: 0, z: world[mcp].z - 0.08 };
    }
  } else {
    // Upright hand facing camera: wrist at bottom (y=0), MCPs above (y < 0)
    world[0] = { x: 0, y: 0, z: 0 };
    world[5] = { x: -0.03 * sign, y: -0.08, z: 0 };
    world[9] = { x: 0, y: -0.09, z: 0 };
    world[13] = { x: 0.025 * sign, y: -0.085, z: 0 };
    world[17] = { x: 0.05 * sign, y: -0.075, z: 0 };

    // Thumb base
    world[1] = { x: -0.03 * sign, y: -0.02, z: 0 };
    world[2] = { x: -0.05 * sign, y: -0.045, z: 0 };

    const extIndex = pose === "OPEN" || pose === "POINT" || pose === "TWO";
    const extMiddle = pose === "OPEN" || pose === "TWO" || pose === "OK";
    const extRing = pose === "OPEN" || pose === "OK";
    const extPinky = pose === "OPEN" || pose === "OK";

    const setFinger = (mcp: number, pip: number, tip: number, extended: boolean) => {
      const mx = world[mcp].x;
      const my = world[mcp].y;
      if (extended) {
        world[pip] = { x: mx, y: my - 0.035, z: 0 };
        world[tip - 1] = { x: mx, y: my - 0.055, z: 0 };
        world[tip] = { x: mx, y: my - 0.075, z: 0 };
      } else {
        world[pip] = { x: mx, y: my - 0.015, z: -0.02 };
        world[tip - 1] = { x: mx, y: my + 0.01, z: -0.02 };
        world[tip] = { x: mx, y: my + 0.03, z: -0.01 };
      }
    };

    setFinger(5, 6, 8, extIndex);
    setFinger(9, 10, 12, extMiddle);
    setFinger(13, 14, 16, extRing);
    setFinger(17, 18, 20, extPinky);

    if (pose === "PINCH" || pose === "OK") {
      // Index meets thumb in front of index MCP
      world[6] = { x: -0.03 * sign, y: -0.105, z: -0.015 };
      world[7] = { x: -0.035 * sign, y: -0.115, z: -0.03 };
      world[8] = { x: -0.04 * sign, y: -0.115, z: -0.04 };
      world[3] = { x: -0.05 * sign, y: -0.085, z: -0.025 };
      world[4] = { x: -0.042 * sign, y: -0.112, z: -0.04 };
    } else if (pose === "OPEN") {
      world[3] = { x: -0.07 * sign, y: -0.065, z: 0 };
      world[4] = { x: -0.09 * sign, y: -0.085, z: 0 };
    } else {
      // Tucked thumb
      world[3] = { x: -0.02 * sign, y: -0.07, z: -0.02 };
      world[4] = { x: 0.01 * sign, y: -0.075, z: -0.03 };
    }
  }

  // Project worldLandmarks into normalized [0..1] image landmarks around (0.5, 0.6)
  const landmarks: HandLandmark[] = world.map((w) => ({
    x: 0.5 + w.x * 1.2,
    y: 0.65 + w.y * 1.2,
    z: w.z,
  }));

  return { landmarks, worldLandmarks: world };
}

describe("geometry helpers", () => {
  it("mirrors X and computes palmCentroid and palmScale accurately", () => {
    expect(mirrorX(0.2)).toBeCloseTo(0.8);
    expect(mirrorX(0.75)).toBeCloseTo(0.25);

    const lm = makeBlankLandmarks();
    lm[0] = { x: 0.4, y: 0.8, z: 0 };
    lm[5] = { x: 0.35, y: 0.6, z: 0 };
    lm[9] = { x: 0.4, y: 0.55, z: 0 };
    lm[13] = { x: 0.45, y: 0.6, z: 0 };
    lm[17] = { x: 0.5, y: 0.65, z: 0 };

    const centroid = palmCentroid(lm);
    expect(centroid.x).toBeCloseTo(0.42);
    expect(centroid.y).toBeCloseTo(0.64);
    expect(palmScale(lm)).toBeCloseTo(0.25);
  });

  it("computes finger & thumb extension, pinchRatio, and middlePinchRatio", () => {
    const open = makePoseLandmarks("OPEN", "Right");
    expect(isFingerExtended(open.worldLandmarks, 8, 6)).toBe(true);
    expect(isFingerExtended(open.worldLandmarks, 12, 10)).toBe(true);
    expect(isThumbExtended(open.worldLandmarks)).toBe(true);
    expect(pinchRatio(open.landmarks)).toBeGreaterThan(0.5);

    const fist = makePoseLandmarks("FIST", "Right");
    expect(isFingerExtended(fist.worldLandmarks, 8, 6)).toBe(false);
    expect(isThumbExtended(fist.worldLandmarks)).toBe(false);

    const pinch = makePoseLandmarks("PINCH", "Right");
    expect(pinchRatio(pinch.landmarks)).toBeLessThan(0.28);

    // Verify middlePinchRatio & clamping [0, 2]
    const extreme = makeBlankLandmarks();
    extreme[0] = { x: 0.5, y: 0.6, z: 0 };
    extreme[9] = { x: 0.5, y: 0.5, z: 0 }; // scale = 0.1
    extreme[4] = { x: 0.2, y: 0.5, z: 0 };
    extreme[8] = { x: 0.8, y: 0.5, z: 0 }; // dist = 0.6 => raw 6.0 -> clamped to 2
    extreme[12] = { x: 0.35, y: 0.5, z: 0 }; // dist = 0.15 => 1.5
    expect(pinchRatio(extreme)).toBe(2);
    expect(middlePinchRatio(extreme)).toBeCloseTo(1.5);
  });

  it("computes palmNormal with positive Z pointing out of palm for both Right and Left hands", () => {
    const rightOpen = makePoseLandmarks("OPEN", "Right");
    const leftOpen = makePoseLandmarks("OPEN", "Left");

    const rNormal = palmNormal(rightOpen.worldLandmarks, "Right");
    const lNormal = palmNormal(leftOpen.worldLandmarks, "Left");

    expect(rNormal.z).toBeGreaterThan(0.8);
    expect(lNormal.z).toBeGreaterThan(0.8);

    const rightPalmUp = makePoseLandmarks("PALM_UP", "Right");
    const upNormal = palmNormal(rightPalmUp.worldLandmarks, "Right");
    expect(upNormal.y).toBeLessThan(-0.8);
  });

  it("computes wristRollDegrees, clamps deltas to [-45, 45], maps Strike Box, CD-Gain, and Edge Guard", () => {
    const lm = makeBlankLandmarks();
    lm[5] = { x: 0.4, y: 0.5, z: 0 };
    lm[17] = { x: 0.6, y: 0.5, z: 0 };
    expect(wristRollDegrees(lm)).toBeCloseTo(0);

    lm[17] = { x: 0.6, y: 0.7, z: 0 };
    expect(wristRollDegrees(lm)).toBeCloseTo(45);

    expect(clampWristRollDelta(30)).toBe(30);
    expect(clampWristRollDelta(72)).toBe(45);
    expect(clampWristRollDelta(-90)).toBe(-45);
    expect(clampWristRollDelta(350)).toBe(-10);

    // Strike box [0.175..0.825] x [0.35..0.85]
    const center = mapStrikeBox({ x: 0.5, y: 0.6 });
    expect(center.x).toBeCloseTo(0.5, 6);
    expect(center.y).toBeCloseTo(0.5, 6);
    expect(mapStrikeBox({ x: 0.0, y: 0.1 })).toEqual({ x: 0, y: 0 });
    expect(mapStrikeBox({ x: 0.99, y: 0.99 })).toEqual({ x: 1, y: 1 });

    // Nonlinear CD-Gain: fast delta gets higher gain factor than slow delta
    const slowOut = applyCdGain({ x: 0.001, y: 0 }, 0.016); // v ~ 0.06
    const fastOut = applyCdGain({ x: 0.05, y: 0 }, 0.016); // v ~ 3.1
    const slowGain = slowOut.x / 0.001;
    const fastGain = fastOut.x / 0.05;
    expect(slowGain).toBeLessThan(1.0);
    expect(fastGain).toBeGreaterThan(1.5);

    // Edge guard (< 0.08)
    expect(isNearFrameEdge({ x: 0.05, y: 0.5 })).toBe(true);
    expect(isNearFrameEdge({ x: 0.5, y: 0.95 })).toBe(true);
    expect(isNearFrameEdge({ x: 0.5, y: 0.5 })).toBe(false);
  });
});

describe("poseClassifier & bimanual overlap guard", () => {
  it("classifies all canonical poses accurately", () => {
    for (const pose of ["FIST", "POINT", "TWO", "OPEN", "PINCH", "OK", "PALM_UP"] as const) {
      const { landmarks, worldLandmarks } = makePoseLandmarks(pose, "Right");
      const hand: DetectedHand = {
        handedness: "Right",
        score: 0.99,
        landmarks,
        worldLandmarks,
      };
      expect(classifyPose(hand)).toBe(pose);
    }

    const emptyHand: DetectedHand = {
      handedness: "Right",
      score: 0.5,
      landmarks: [],
      worldLandmarks: [],
    };
    expect(classifyPose(emptyHand)).toBe("NONE");
  });

  it("detects overlapping hands via bounding box or wrist proximity (< 0.15)", () => {
    const leftBase = makePoseLandmarks("OPEN", "Left");
    const rightBase = makePoseLandmarks("OPEN", "Right");

    const shift = (lms: HandLandmark[], dx: number): HandLandmark[] =>
      lms.map((l) => ({ x: l.x + dx, y: l.y, z: l.z }));

    const separatedLeft: DetectedHand = {
      handedness: "Left",
      score: 0.98,
      landmarks: shift(leftBase.landmarks, -0.25),
      worldLandmarks: leftBase.worldLandmarks,
    };
    const separatedRight: DetectedHand = {
      handedness: "Right",
      score: 0.98,
      landmarks: shift(rightBase.landmarks, 0.25),
      worldLandmarks: rightBase.worldLandmarks,
    };
    expect(areHandsOverlapping(separatedLeft, separatedRight)).toBe(false);

    const overlappingRight: DetectedHand = {
      handedness: "Right",
      score: 0.98,
      landmarks: shift(rightBase.landmarks, -0.2),
      worldLandmarks: rightBase.worldLandmarks,
    };
    expect(areHandsOverlapping(separatedLeft, overlappingRight)).toBe(true);
  });
});
