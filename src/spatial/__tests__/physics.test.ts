import { describe, expect, it } from "vitest";
import { PHYSICS_PARAMS } from "../../core/tokens";
import {
  computeMagneticPull,
  projectVelocity,
  rubberBand,
  snapToNearestSlot,
  stepSpring,
} from "../physics";

describe("physics.ts", () => {
  describe("stepSpring", () => {
    it("converges to target across all PHYSICS_PARAMS presets", () => {
      const presets = [
        PHYSICS_PARAMS.SPRING_FOCUS,
        PHYSICS_PARAMS.SPRING_STAGE,
        PHYSICS_PARAMS.SPRING_RADIAL,
      ];

      for (const config of presets) {
        let value = 0;
        let velocity = 0;
        const target = 1.5;
        let settled = false;

        for (let i = 0; i < 180; i += 1) {
          const res = stepSpring(value, velocity, target, config, 1 / 60);
          value = res.value;
          velocity = res.velocity;
          settled = res.settled;
          if (settled) break;
        }

        expect(settled).toBe(true);
        expect(value).toBeCloseTo(target, 4);
        expect(velocity).toBe(0);
      }
    });

    it("supports mid-flight interruption while preserving momentum", () => {
      let value = 0;
      let velocity = 0;

      // Step partway toward 10
      for (let i = 0; i < 6; i += 1) {
        const step = stepSpring(
          value,
          velocity,
          10,
          PHYSICS_PARAMS.SPRING_STAGE,
          1 / 60
        );
        value = step.value;
        velocity = step.velocity;
      }

      const velocityBeforeInterrupt = velocity;
      expect(velocityBeforeInterrupt).toBeGreaterThan(1);

      // Interrupt mid-flight with a new target closer to current value
      const interrupted = stepSpring(
        value,
        velocity,
        value - 1,
        PHYSICS_PARAMS.SPRING_STAGE,
        1 / 60
      );

      expect(interrupted.settled).toBe(false);
      // Position continues smoothly without teleporting
      expect(Math.abs(interrupted.value - value)).toBeLessThan(2);

      // Eventually settles at new target
      let v = interrupted.value;
      let vel = interrupted.velocity;
      const newTarget = value - 1;
      for (let i = 0; i < 240; i += 1) {
        const res = stepSpring(
          v,
          vel,
          newTarget,
          PHYSICS_PARAMS.SPRING_STAGE,
          1 / 60
        );
        v = res.value;
        vel = res.velocity;
        if (res.settled) break;
      }
      expect(v).toBeCloseTo(newTarget, 3);
    });
  });

  describe("projectVelocity & snapToNearestSlot", () => {
    it("projects landing position forward along velocity and snaps to nearest slot", () => {
      const slots = [0, 1, 2, 3, 4, 5, 6];
      const projected = projectVelocity(1.1, 0.2, 0.92);
      // 1.1 + (0.2 * 0.92) / 0.08 = 1.1 + 2.3 = 3.4
      expect(projected).toBeCloseTo(3.4, 5);

      const snapped = snapToNearestSlot(projected, slots);
      expect(snapped.index).toBe(3);
      expect(snapped.position).toBe(3);
    });

    it("handles negative velocity and empty slots safely", () => {
      const projected = projectVelocity(4, -0.25, 0.92);
      expect(projected).toBeLessThan(4);
      const snapped = snapToNearestSlot(projected, [0, 1, 2, 3, 4]);
      expect(snapped.index).toBe(1);

      const empty = snapToNearestSlot(2.5, []);
      expect(empty.index).toBe(-1);
      expect(empty.position).toBe(2.5);
    });
  });

  describe("rubberBand", () => {
    it("is strictly monotonic, odd-symmetric, and bounded by dimension", () => {
      const dimension = 100;
      const samples = [0, 10, 25, 60, 150, 500, 2000];
      const outputs = samples.map((over) => rubberBand(over, dimension, 0.55));

      expect(outputs[0]).toBe(0);
      for (let i = 1; i < outputs.length; i += 1) {
        expect(outputs[i]).toBeGreaterThan(outputs[i - 1]);
        expect(outputs[i]).toBeLessThan(dimension);
      }

      // Odd symmetry for negative overscroll
      expect(rubberBand(-40, dimension, 0.55)).toBeCloseTo(
        -rubberBand(40, dimension, 0.55),
        8
      );
    });
  });

  describe("computeMagneticPull", () => {
    const targets = [
      { id: "card-a", x: 0.25, y: 0.5, radius: 0.1 },
      { id: "card-b", x: 0.75, y: 0.5, radius: 0.1 },
    ];

    it("snaps cursor gently toward target within 1.2x radius when slow", () => {
      const pull = computeMagneticPull({ x: 0.3, y: 0.5 }, targets, 0.05);
      expect(pull.targetId).toBe("card-a");
      expect(pull.strength).toBeGreaterThan(0);
      expect(pull.snappedX).toBeLessThan(0.3);
      expect(pull.snappedX).toBeGreaterThan(0.25);
      expect(pull.snappedY).toBeCloseTo(0.5, 5);
    });

    it("attenuates pull strength at high cursor speed", () => {
      const slowPull = computeMagneticPull({ x: 0.29, y: 0.5 }, targets, 0.1);
      const mediumPull = computeMagneticPull({ x: 0.29, y: 0.5 }, targets, 1.1);
      const fastPull = computeMagneticPull({ x: 0.29, y: 0.5 }, targets, 3.0);

      expect(slowPull.strength).toBeGreaterThan(mediumPull.strength);
      expect(fastPull.strength).toBe(0);
      expect(fastPull.targetId).toBeNull();
      expect(fastPull.snappedX).toBe(0.29);
    });

    it("returns null targetId when cursor is outside 1.2x radius", () => {
      const miss = computeMagneticPull({ x: 0.5, y: 0.5 }, targets, 0);
      expect(miss.targetId).toBeNull();
      expect(miss.strength).toBe(0);
    });
  });
});
