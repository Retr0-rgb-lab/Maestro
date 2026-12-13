import { describe, expect, it } from "vitest";
import { OneEuroFilter, Point2DOneEuroFilter } from "../oneEuroFilter";

describe("OneEuroFilter", () => {
  it("returns the exact first sample and suppresses high-frequency low-amplitude jitter", () => {
    const filter = new OneEuroFilter();
    expect(filter.filter(0.5, 0)).toBe(0.5);

    const noisyOutputs: number[] = [];
    for (let i = 1; i <= 30; i++) {
      const jitter = i % 2 === 0 ? 0.015 : -0.015;
      noisyOutputs.push(filter.filter(0.5 + jitter, i * 16));
    }

    const maxDeviation = Math.max(...noisyOutputs.map((v) => Math.abs(v - 0.5)));
    expect(maxDeviation).toBeLessThan(0.01);
  });

  it("tracks rapid step/ramp motion with low lag thanks to adaptive beta cutoff", () => {
    const adaptive = new OneEuroFilter({ minCutoff: 1.0, beta: 0.05, dCutoff: 1.0 });
    const staticFilter = new OneEuroFilter({ minCutoff: 1.0, beta: 0, dCutoff: 1.0 });
    adaptive.filter(0, 0);
    staticFilter.filter(0, 0);
    adaptive.filter(0, 16);
    staticFilter.filter(0, 16);

    let outAdaptive = 0;
    let outStatic = 0;
    // Pixel-scale ramp 0 -> 800 px over 256ms (canonical beta=0.05 regime)
    for (let i = 2; i <= 17; i++) {
      const target = Math.min(800, ((i - 1) / 16) * 800);
      outAdaptive = adaptive.filter(target, i * 16);
      outStatic = staticFilter.filter(target, i * 16);
    }

    expect(outAdaptive).toBeGreaterThan(outStatic);
    expect(outAdaptive).toBeGreaterThan(750);
  });

  it("handles duplicate timestamps without NaN and supports reset()", () => {
    const filter = new OneEuroFilter();
    expect(filter.filter(0.2, 100)).toBe(0.2);
    expect(filter.filter(0.9, 100)).toBe(0.2);

    filter.reset();
    expect(filter.filter(0.9, 100)).toBe(0.9);
  });
});

describe("Point2DOneEuroFilter", () => {
  it("filters 2D points independently and resets cleanly", () => {
    const filter = new Point2DOneEuroFilter();
    expect(filter.filter({ x: 0.25, y: 0.75 }, 0)).toEqual({ x: 0.25, y: 0.75 });

    const p1 = filter.filter({ x: 0.27, y: 0.73 }, 16);
    expect(p1.x).toBeGreaterThan(0.25);
    expect(p1.x).toBeLessThan(0.27);
    expect(p1.y).toBeLessThan(0.75);
    expect(p1.y).toBeGreaterThan(0.73);

    filter.reset();
    expect(filter.filter({ x: 0.9, y: 0.1 }, 16)).toEqual({ x: 0.9, y: 0.1 });
  });
});
