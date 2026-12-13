import { beforeEach, describe, expect, it } from "vitest";
import type {
  CanonicalPose,
  DetectedHand,
  GestureIntent,
  HandLandmark,
  HandSide,
} from "../../core/types";
import { GestureEngine } from "../gestureEngine";

interface MakeHandOptions {
  pose?: Exclude<CanonicalPose, "NONE">;
  handedness?: HandSide;
  centerX?: number;
  centerY?: number;
  pinchOverride?: number;
  rollDeg?: number;
}

function makeHand(opts: MakeHandOptions = {}): DetectedHand {
  const pose = opts.pose ?? "OPEN";
  const handedness = opts.handedness ?? "Right";
  const centerX = opts.centerX ?? 0.5;
  const centerY = opts.centerY ?? 0.6;
  const rollRad = ((opts.rollDeg ?? 0) * Math.PI) / 180;
  const sign = handedness === "Right" ? 1 : -1;

  const world: HandLandmark[] = Array.from({ length: 21 }, () => ({
    x: 0,
    y: 0,
    z: 0,
  }));

  if (pose === "PALM_UP") {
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
    world[0] = { x: 0, y: 0, z: 0 };
    world[5] = { x: -0.03 * sign, y: -0.08, z: 0 };
    world[9] = { x: 0, y: -0.09, z: 0 };
    world[13] = { x: 0.025 * sign, y: -0.085, z: 0 };
    world[17] = { x: 0.05 * sign, y: -0.075, z: 0 };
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
      world[6] = { x: -0.03 * sign, y: -0.105, z: -0.015 };
      world[7] = { x: -0.035 * sign, y: -0.115, z: -0.03 };
      world[8] = { x: -0.04 * sign, y: -0.115, z: -0.04 };
      world[3] = { x: -0.05 * sign, y: -0.085, z: -0.025 };
      world[4] = { x: -0.042 * sign, y: -0.112, z: -0.04 };
    } else if (pose === "OPEN") {
      world[3] = { x: -0.07 * sign, y: -0.065, z: 0 };
      world[4] = { x: -0.09 * sign, y: -0.085, z: 0 };
    } else {
      world[3] = { x: -0.02 * sign, y: -0.07, z: -0.02 };
      world[4] = { x: 0.01 * sign, y: -0.075, z: -0.03 };
    }
  }

  // Build image landmarks centered at (centerX, centerY) with palm centroid offset removed
  const scale = 1.0;
  const rawLm: HandLandmark[] = world.map((w) => {
    const rx = w.x * Math.cos(rollRad) - w.y * Math.sin(rollRad);
    const ry = w.x * Math.sin(rollRad) + w.y * Math.cos(rollRad);
    return {
      x: rx * scale,
      y: ry * scale,
      z: w.z,
    };
  });

  // Shift so palm centroid {0,5,9,13,17} is exactly (centerX, centerY)
  const palmIdx = [0, 5, 9, 13, 17];
  const avgX = palmIdx.reduce((acc, idx) => acc + rawLm[idx].x, 0) / palmIdx.length;
  const avgY = palmIdx.reduce((acc, idx) => acc + rawLm[idx].y, 0) / palmIdx.length;

  const landmarks = rawLm.map((p) => ({
    x: p.x - avgX + centerX,
    y: p.y - avgY + centerY,
    z: p.z,
  }));

  // Apply explicit pinchOverride by adjusting thumb tip (4) along vector from index tip (8)
  if (opts.pinchOverride !== undefined) {
    const palmLen = Math.hypot(
      landmarks[0].x - landmarks[9].x,
      landmarks[0].y - landmarks[9].y,
      landmarks[0].z - landmarks[9].z,
    );
    landmarks[4] = {
      x: landmarks[8].x + opts.pinchOverride * palmLen,
      y: landmarks[8].y,
      z: landmarks[8].z,
    };
  }

  return {
    handedness,
    score: 0.99,
    landmarks,
    worldLandmarks: world,
  };
}

function wakeToMagneticAim(engine: GestureEngine, startTs = 0): number {
  let ts = startTs;
  // 200ms presence wakes DORMANT -> IDLE_WATCH
  engine.processFrame([makeHand({ pose: "POINT" })], ts);
  ts += 220;
  engine.processFrame([makeHand({ pose: "POINT" })], ts);
  // 120ms POINT enters MAGNETIC_AIM
  ts += 20;
  engine.processFrame([makeHand({ pose: "POINT" })], ts);
  ts += 130;
  engine.processFrame([makeHand({ pose: "POINT" })], ts);
  return ts;
}

describe("GestureEngine FSM", () => {
  let engine: GestureEngine;

  beforeEach(() => {
    engine = new GestureEngine({ emitToBus: false });
  });

  it("enforces pinch hysteresis (PINCH_ON=0.28, PINCH_OFF=0.42, 2-frame confirm)", () => {
    let ts = wakeToMagneticAim(engine, 0);
    expect(engine.getState()).toBe("MAGNETIC_AIM");

    // 1st frame below PINCH_ON (0.25) does not yet enter PINCH_PENDING
    ts += 16;
    engine.processFrame([makeHand({ pose: "POINT", pinchOverride: 0.25 })], ts);
    expect(engine.getState()).toBe("MAGNETIC_AIM");

    // 2nd consecutive frame below PINCH_ON enters PINCH_PENDING
    ts += 16;
    engine.processFrame([makeHand({ pose: "PINCH", pinchOverride: 0.25 })], ts);
    expect(engine.getState()).toBe("PINCH_PENDING");

    // Bounce into hysteresis deadband (0.35): stays in PINCH_PENDING (must exceed 0.42 to release)
    ts += 16;
    const bounceIntents = engine.processFrame(
      [makeHand({ pose: "POINT", pinchOverride: 0.35 })],
      ts,
    );
    expect(engine.getState()).toBe("PINCH_PENDING");
    expect(bounceIntents.some((i) => i.type === "TARGET_COMMIT")).toBe(false);

    // Exceed PINCH_OFF (0.45): releases cleanly and emits TARGET_COMMIT
    ts += 16;
    const commitIntents = engine.processFrame(
      [makeHand({ pose: "POINT", pinchOverride: 0.45 })],
      ts,
    );
    expect(engine.getState()).toBe("MAGNETIC_AIM");
    expect(commitIntents.some((i) => i.type === "TARGET_COMMIT")).toBe(true);
  });

  it("prevents Heisenberg jitter: pre-freezes cursor < 0.36 and holds anchor until displacement > threshold", () => {
    let ts = wakeToMagneticAim(engine, 0);

    // Move hand to a known stable location
    for (let i = 0; i < 6; i++) {
      ts += 16;
      engine.processFrame([makeHand({ pose: "POINT", centerX: 0.5, centerY: 0.6, pinchOverride: 0.6 })], ts);
    }

    // Enter pre-freeze zone (pinchRatio = 0.33 < 0.36) while shifting hand by tendon pull
    ts += 16;
    const preFreezeIntents = engine.processFrame(
      [makeHand({ pose: "POINT", centerX: 0.504, centerY: 0.604, pinchOverride: 0.33 })],
      ts,
    );
    expect(preFreezeIntents.some((i) => i.type === "AIM_MOVE")).toBe(false);

    // Confirm pinch (2 frames < 0.28)
    ts += 16;
    engine.processFrame([makeHand({ pose: "PINCH", centerX: 0.504, centerY: 0.604, pinchOverride: 0.22 })], ts);
    ts += 16;
    engine.processFrame([makeHand({ pose: "PINCH", centerX: 0.504, centerY: 0.604, pinchOverride: 0.22 })], ts);
    expect(engine.getState()).toBe("PINCH_PENDING");

    // Micro jitter inside drag threshold keeps state in PINCH_PENDING without GRAB_START
    ts += 16;
    const microIntents = engine.processFrame(
      [makeHand({ pose: "PINCH", centerX: 0.505, centerY: 0.605, pinchOverride: 0.22 })],
      ts,
    );
    expect(engine.getState()).toBe("PINCH_PENDING");
    expect(microIntents.some((i) => i.type === "GRAB_START")).toBe(false);

    // Large drag past threshold transitions to GRAB_DRAG and emits GRAB_START at frozen anchor
    ts += 16;
    const dragIntents = engine.processFrame(
      [makeHand({ pose: "PINCH", centerX: 0.6, centerY: 0.6, pinchOverride: 0.22 })],
      ts,
    );
    expect(engine.getState()).toBe("GRAB_DRAG");
    const grabStart = dragIntents.find((i) => i.type === "GRAB_START");
    expect(grabStart).toBeDefined();
    if (grabStart?.type === "GRAB_START") {
      expect(grabStart.x).toBeCloseTo(0.5, 2);
    }
  });

  it("global fist clutch (>= 80ms) cancels GRAB_DRAG and returns to IDLE_WATCH", () => {
    let ts = wakeToMagneticAim(engine, 0);
    // Enter GRAB_DRAG
    ts += 16;
    engine.processFrame([makeHand({ pose: "PINCH", centerX: 0.5, pinchOverride: 0.22 })], ts);
    ts += 16;
    engine.processFrame([makeHand({ pose: "PINCH", centerX: 0.5, pinchOverride: 0.22 })], ts);
    ts += 16;
    engine.processFrame([makeHand({ pose: "PINCH", centerX: 0.6, pinchOverride: 0.22 })], ts);
    expect(engine.getState()).toBe("GRAB_DRAG");

    // Fist frame 1 (0ms dwell) does not cancel immediately
    ts += 16;
    const f1 = engine.processFrame([makeHand({ pose: "FIST", centerX: 0.6 })], ts);
    expect(f1.some((i) => i.type === "GRAB_CANCEL")).toBe(false);
    expect(engine.getState()).toBe("GRAB_DRAG");

    // Fist held >= 80ms triggers GRAB_CANCEL and IDLE_WATCH
    ts += 90;
    const f2 = engine.processFrame([makeHand({ pose: "FIST", centerX: 0.6 })], ts);
    expect(engine.getState()).toBe("IDLE_WATCH");
    expect(f2.some((i) => i.type === "GRAB_CANCEL")).toBe(true);
  });

  it("triggers ballistic swipe after 180ms stability on peak drop to 50%, enforcing 650ms cooldown", () => {
    let ts = 0;
    // Wake to IDLE_WATCH with OPEN palm
    engine.processFrame([makeHand({ pose: "OPEN", centerX: 0.65 })], ts);
    ts += 220;
    engine.processFrame([makeHand({ pose: "OPEN", centerX: 0.65 })], ts);
    expect(engine.getState()).toBe("IDLE_WATCH");

    // Stabilize for >= 180ms
    for (let i = 0; i < 6; i++) {
      ts += 35;
      engine.processFrame([makeHand({ pose: "OPEN", centerX: 0.65 })], ts);
    }

    // Rapid swing toward raw X=0.35 (mirrored X moves RIGHT from ~0.35 to ~0.65 -> strikeX ~0.27 -> ~0.73)
    const collected: GestureIntent[] = [];
    const positions = [0.60, 0.52, 0.43, 0.36, 0.35, 0.349];
    for (const cx of positions) {
      ts += 25;
      collected.push(...engine.processFrame([makeHand({ pose: "OPEN", centerX: cx })], ts));
    }

    const swipes = collected.filter((i) => i.type === "BALLISTIC_SWIPE");
    expect(swipes.length).toBe(1);
    if (swipes[0]?.type === "BALLISTIC_SWIPE") {
      expect(swipes[0].direction).toBe("right");
      expect(swipes[0].velocity).toBeGreaterThan(1.2);
    }

    // Immediate second swipe within 650ms cooldown must be suppressed
    const cooldownIntents: GestureIntent[] = [];
    for (const cx of [0.35, 0.45, 0.55, 0.65, 0.651]) {
      ts += 25;
      cooldownIntents.push(...engine.processFrame([makeHand({ pose: "OPEN", centerX: cx })], ts));
    }
    expect(cooldownIntents.some((i) => i.type === "BALLISTIC_SWIPE")).toBe(false);

    // After 650ms cooldown elapses, stabilize briefly and perform another swipe
    ts += 700;
    engine.processFrame([makeHand({ pose: "OPEN", centerX: 0.65 })], ts);
    ts += 25;
    engine.processFrame([makeHand({ pose: "OPEN", centerX: 0.65 })], ts);
    const postCooldown: GestureIntent[] = [];
    for (const cx of [0.58, 0.48, 0.38, 0.33, 0.33, 0.33]) {
      ts += 25;
      postCooldown.push(...engine.processFrame([makeHand({ pose: "OPEN", centerX: cx })], ts));
    }
    expect(postCooldown.some((i) => i.type === "BALLISTIC_SWIPE")).toBe(true);
  });

  it("supports bimanual pinch scale/rotate and cancels on hand overlap", () => {
    let ts = 0;
    const left1 = makeHand({ pose: "PINCH", handedness: "Left", centerX: 0.35, centerY: 0.6, pinchOverride: 0.2 });
    const right1 = makeHand({ pose: "PINCH", handedness: "Right", centerX: 0.65, centerY: 0.6, pinchOverride: 0.2 });

    // Wake to IDLE_WATCH
    engine.processFrame([right1, left1], ts);
    ts += 220;
    engine.processFrame([right1, left1], ts);
    expect(engine.getState()).toBe("IDLE_WATCH");

    // Enter BIMANUAL_TRANSFORM
    ts += 16;
    engine.processFrame([right1, left1], ts);
    expect(engine.getState()).toBe("BIMANUAL_TRANSFORM");

    // Spread hands apart and rotate slightly
    ts += 16;
    const left2 = makeHand({ pose: "PINCH", handedness: "Left", centerX: 0.25, centerY: 0.65, pinchOverride: 0.2 });
    const right2 = makeHand({ pose: "PINCH", handedness: "Right", centerX: 0.75, centerY: 0.55, pinchOverride: 0.2 });
    const intents = engine.processFrame([right2, left2], ts);

    const scaleIntent = intents.find((i) => i.type === "BIMANUAL_SCALE");
    const rotateIntent = intents.find((i) => i.type === "BIMANUAL_ROTATE");
    expect(scaleIntent).toBeDefined();
    expect(rotateIntent).toBeDefined();
    if (scaleIntent?.type === "BIMANUAL_SCALE") {
      expect(scaleIntent.scaleRatio).toBeGreaterThan(1.2);
    }

    // Overlap guard: hands cross/overlap -> exits BIMANUAL_TRANSFORM safely
    ts += 16;
    const overlapLeft = makeHand({ pose: "PINCH", handedness: "Left", centerX: 0.5, centerY: 0.6, pinchOverride: 0.2 });
    const overlapRight = makeHand({ pose: "PINCH", handedness: "Right", centerX: 0.52, centerY: 0.6, pinchOverride: 0.2 });
    const overlapIntents = engine.processFrame([overlapRight, overlapLeft], ts);
    expect(engine.getState()).toBe("IDLE_WATCH");
    expect(overlapIntents.some((i) => i.type === "BIMANUAL_SCALE")).toBe(false);
  });

  it("supports Guiard PALM_UP + light pinch radial menu and single-hand OK fallback", () => {
    let ts = 0;
    const ndPalmUp = makeHand({ pose: "PALM_UP", handedness: "Left", centerX: 0.3, centerY: 0.65, pinchOverride: 0.35 });
    const domPoint = makeHand({ pose: "POINT", handedness: "Right", centerX: 0.65, centerY: 0.6 });

    engine.processFrame([domPoint, ndPalmUp], ts);
    ts += 220;
    engine.processFrame([domPoint, ndPalmUp], ts);
    ts += 16;
    const openIntents = engine.processFrame([domPoint, ndPalmUp], ts);
    expect(engine.getState()).toBe("RADIAL_MENU");
    expect(openIntents.some((i) => i.type === "RADIAL_OPEN")).toBe(true);

    // Move dominant hand outward and release non-dominant palm -> commits sector
    ts += 16;
    const domMoved = makeHand({ pose: "POINT", handedness: "Right", centerX: 0.78, centerY: 0.6 });
    const ndReleased = makeHand({ pose: "OPEN", handedness: "Left", centerX: 0.3, centerY: 0.65, pinchOverride: 0.8 });
    const commitIntents = engine.processFrame([domMoved, ndReleased], ts);
    expect(engine.getState()).toBe("IDLE_WATCH");
    expect(commitIntents.some((i) => i.type === "RADIAL_COMMIT")).toBe(true);

    // Single-hand OK >= 260ms fallback
    ts += 250;
    engine.processFrame([makeHand({ pose: "OK", centerX: 0.5, pinchOverride: 0.25 })], ts);
    ts += 270;
    const okIntents = engine.processFrame(
      [makeHand({ pose: "OK", centerX: 0.5, pinchOverride: 0.25 })],
      ts,
    );
    expect(engine.getState()).toBe("RADIAL_MENU");
    expect(okIntents.some((i) => i.type === "RADIAL_OPEN")).toBe(true);
  });

  it("yields to MOUSE_YIELD immediately on feedMouseOverride and wakes via palm or wakeFromMouse", () => {
    let ts = wakeToMagneticAim(engine, 0);
    expect(engine.getState()).toBe("MAGNETIC_AIM");

    engine.feedMouseOverride();
    expect(engine.getState()).toBe("MOUSE_YIELD");

    // Normal pointing in MOUSE_YIELD must not produce AIM_MOVE
    ts += 50;
    const muted = engine.processFrame([makeHand({ pose: "POINT", centerX: 0.4 })], ts);
    expect(muted).toEqual([]);
    expect(engine.getState()).toBe("MOUSE_YIELD");

    // Holding OPEN palm facing camera >= 350ms wakes back to IDLE_WATCH
    engine.processFrame([makeHand({ pose: "OPEN", centerX: 0.5 })], ts);
    ts += 360;
    const woke = engine.processFrame([makeHand({ pose: "OPEN", centerX: 0.5 })], ts);
    expect(engine.getState()).toBe("IDLE_WATCH");
    expect(woke.some((i) => i.type === "INPUT_SOURCE_CHANGED" && i.source === "hand")).toBe(true);
    expect(woke.some((i) => i.type === "WAKE_SHELL")).toBe(true);

    // Also test wakeFromMouse()
    engine.feedMouseOverride();
    expect(engine.getState()).toBe("MOUSE_YIELD");
    engine.wakeFromMouse();
    expect(engine.getState()).toBe("IDLE_WATCH");
  });
});
