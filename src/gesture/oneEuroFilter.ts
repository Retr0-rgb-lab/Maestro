import { GESTURE_THRESHOLDS } from "../core/tokens";
import type { Point2D } from "../core/types";

export interface OneEuroFilterOptions {
  /** Minimum cutoff frequency in Hz (controls jitter at rest). */
  minCutoff?: number;
  /** Speed coefficient (reduces lag at high velocities). */
  beta?: number;
  /** Derivative cutoff frequency in Hz. */
  dCutoff?: number;
}

class LowPassFilter {
  private initialized = false;
  private raw = 0;
  private smoothed = 0;

  filterWithAlpha(value: number, alpha: number): number {
    if (!this.initialized) {
      this.initialized = true;
      this.raw = value;
      this.smoothed = value;
      return value;
    }
    this.raw = value;
    this.smoothed = alpha * value + (1 - alpha) * this.smoothed;
    return this.smoothed;
  }

  hasInitialized(): boolean {
    return this.initialized;
  }

  lastRaw(): number {
    return this.raw;
  }

  lastSmoothed(): number {
    return this.smoothed;
  }

  reset(): void {
    this.initialized = false;
    this.raw = 0;
    this.smoothed = 0;
  }
}

function computeAlpha(cutoffHz: number, dtSec: number): number {
  if (cutoffHz <= 0 || dtSec <= 0) {
    return 1;
  }
  const tau = 1 / (2 * Math.PI * cutoffHz);
  return 1 / (1 + tau / dtSec);
}

/**
 * Adaptive 1-Euro low-pass filter (Casiez et al., CHI 2012).
 * Suppresses jitter at low speeds while minimizing lag during rapid motion.
 */
export class OneEuroFilter {
  private readonly minCutoff: number;
  private readonly beta: number;
  private readonly dCutoff: number;
  private readonly xFilter = new LowPassFilter();
  private readonly dxFilter = new LowPassFilter();
  private lastTimestampMs: number | null = null;

  constructor(options: OneEuroFilterOptions = {}) {
    this.minCutoff = options.minCutoff ?? GESTURE_THRESHOLDS.ONE_EURO_FCMIN;
    this.beta = options.beta ?? GESTURE_THRESHOLDS.ONE_EURO_BETA;
    this.dCutoff = options.dCutoff ?? GESTURE_THRESHOLDS.ONE_EURO_DCUTOFF;
  }

  filter(value: number, timestampMs: number): number {
    if (this.lastTimestampMs === null) {
      this.lastTimestampMs = timestampMs;
      this.dxFilter.filterWithAlpha(0, 1);
      return this.xFilter.filterWithAlpha(value, 1);
    }

    const dtSec = (timestampMs - this.lastTimestampMs) / 1000;
    if (dtSec <= 0) {
      return this.xFilter.hasInitialized() ? this.xFilter.lastSmoothed() : value;
    }

    this.lastTimestampMs = timestampMs;

    const dx = (value - this.xFilter.lastRaw()) / dtSec;
    const edx = this.dxFilter.filterWithAlpha(dx, computeAlpha(this.dCutoff, dtSec));
    const cutoff = this.minCutoff + this.beta * Math.abs(edx);

    return this.xFilter.filterWithAlpha(value, computeAlpha(cutoff, dtSec));
  }

  reset(): void {
    this.lastTimestampMs = null;
    this.xFilter.reset();
    this.dxFilter.reset();
  }
}

/**
 * Paired 2D 1-Euro filter for normalized cursor / landmark coordinates.
 */
export class Point2DOneEuroFilter {
  private readonly filterX: OneEuroFilter;
  private readonly filterY: OneEuroFilter;

  constructor(options: OneEuroFilterOptions = {}) {
    this.filterX = new OneEuroFilter(options);
    this.filterY = new OneEuroFilter(options);
  }

  filter(point: Point2D, timestampMs: number): Point2D {
    return {
      x: this.filterX.filter(point.x, timestampMs),
      y: this.filterY.filter(point.y, timestampMs),
    };
  }

  reset(): void {
    this.filterX.reset();
    this.filterY.reset();
  }
}
