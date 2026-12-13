import type { Point2D } from "../core/types";
import { PHYSICS_PARAMS } from "../core/tokens";

export interface SpringConfig {
  stiffness: number;
  dampingRatio: number;
}

export interface SpringResult {
  value: number;
  velocity: number;
  settled: boolean;
}

export interface SnapResult {
  index: number;
  position: number;
}

export interface MagneticTarget {
  id: string;
  x: number;
  y: number;
  radius: number;
}

export interface MagneticPullResult {
  targetId: string | null;
  snappedX: number;
  snappedY: number;
  strength: number;
}

const POSITION_EPSILON = 0.0005;
const VELOCITY_EPSILON = 0.001;
const CRIT_DAMPING_EPSILON = 1e-6;
const CAPTURE_RADIUS_MULTIPLIER = 1.2;
const MAX_MAGNETIC_STRENGTH = 0.65;
const SPEED_ATTENUATION_START = 0.2;
const SPEED_ATTENUATION_SPAN = 1.8;

/**
 * Interruptible second-order damped harmonic oscillator (unit mass).
 * Analytical integration ensures unconditional stability across arbitrary dt
 * while preserving velocity when targets change mid-flight.
 */
export function stepSpring(
  value: number,
  velocity: number,
  target: number,
  config: SpringConfig,
  dt: number
): SpringResult {
  const displacement = value - target;

  if (
    Math.abs(displacement) <= POSITION_EPSILON &&
    Math.abs(velocity) <= VELOCITY_EPSILON
  ) {
    return { value: target, velocity: 0, settled: true };
  }

  if (dt <= 0 || config.stiffness <= 0) {
    return { value, velocity, settled: false };
  }

  const safeDt = Math.min(dt, 0.25);
  const omega = Math.sqrt(config.stiffness);
  const zeta = Math.max(0, config.dampingRatio);

  let nextDisplacement: number;
  let nextVelocity: number;

  if (Math.abs(zeta - 1) <= CRIT_DAMPING_EPSILON) {
    // Critically damped
    const decay = Math.exp(-omega * safeDt);
    const term = velocity + omega * displacement;
    nextDisplacement = decay * (displacement + term * safeDt);
    nextVelocity = decay * (velocity - term * omega * safeDt);
  } else if (zeta < 1) {
    // Underdamped
    const omegaD = omega * Math.sqrt(1 - zeta * zeta);
    const decay = Math.exp(-zeta * omega * safeDt);
    const cosTerm = Math.cos(omegaD * safeDt);
    const sinTerm = Math.sin(omegaD * safeDt);

    nextDisplacement =
      decay *
      (displacement * cosTerm +
        ((velocity + zeta * omega * displacement) / omegaD) * sinTerm);
    nextVelocity =
      decay *
      (velocity * cosTerm -
        ((zeta * omega * velocity + omega * omega * displacement) / omegaD) *
          sinTerm);
  } else {
    // Overdamped
    const gamma = omega * Math.sqrt(zeta * zeta - 1);
    const r1 = -omega * zeta + gamma;
    const r2 = -omega * zeta - gamma;
    const c1 = (velocity - r2 * displacement) / (2 * gamma);
    const c2 = displacement - c1;
    const e1 = Math.exp(r1 * safeDt);
    const e2 = Math.exp(r2 * safeDt);

    nextDisplacement = c1 * e1 + c2 * e2;
    nextVelocity = c1 * r1 * e1 + c2 * r2 * e2;
  }

  const nextValue = target + nextDisplacement;

  if (
    Math.abs(nextValue - target) <= POSITION_EPSILON &&
    Math.abs(nextVelocity) <= VELOCITY_EPSILON
  ) {
    return { value: target, velocity: 0, settled: true };
  }

  return {
    value: nextValue,
    velocity: nextVelocity,
    settled: false,
  };
}

/**
 * WWDC18 Designing Fluid Interfaces velocity projection formula:
 * x_projected = x_release + (v_release * d) / (1 - d)
 */
export function projectVelocity(
  pos: number,
  vel: number,
  decay: number = PHYSICS_PARAMS.ORBIT_FRICTION_DECAY
): number {
  const safeDecay = Math.min(Math.max(decay, 0), 0.9999);
  return pos + (vel * safeDecay) / (1 - safeDecay);
}

/**
 * Finds the nearest discrete slot position to a projected landing coordinate.
 */
export function snapToNearestSlot(
  projected: number,
  slotPositions: readonly number[]
): SnapResult {
  if (slotPositions.length === 0) {
    return { index: -1, position: projected };
  }

  let bestIndex = 0;
  let bestDistance = Math.abs(projected - slotPositions[0]);

  for (let i = 1; i < slotPositions.length; i += 1) {
    const dist = Math.abs(projected - slotPositions[i]);
    if (dist < bestDistance) {
      bestDistance = dist;
      bestIndex = i;
    }
  }

  return {
    index: bestIndex,
    position: slotPositions[bestIndex],
  };
}

/**
 * Non-linear boundary resistance (rubber-banding) when dragging past bounds.
 * Formula: (1 - 1 / ((|over| * coeff) / dimension + 1)) * dimension * sign(over)
 */
export function rubberBand(
  over: number,
  dimension: number,
  coeff: number = PHYSICS_PARAMS.RUBBER_BAND_COEFF
): number {
  if (over === 0 || dimension <= 0) {
    return 0;
  }
  const absOver = Math.abs(over);
  const safeCoeff = Math.max(0, coeff);
  const resistance = 1 - 1 / ((absOver * safeCoeff) / dimension + 1);
  return resistance * dimension * Math.sign(over);
}

/**
 * Subtle magnetic reticle snap within 1.2x target hit-slop.
 * Pull strength attenuates linearly down to 0 at high cursor speeds so fast sweeps
 * never feel sticky.
 */
export function computeMagneticPull(
  cursorNorm: Point2D,
  targets: readonly MagneticTarget[],
  cursorSpeed: number
): MagneticPullResult {
  const speed = Math.max(0, cursorSpeed);
  const speedAttenuation =
    speed <= SPEED_ATTENUATION_START
      ? 1
      : Math.max(0, 1 - (speed - SPEED_ATTENUATION_START) / SPEED_ATTENUATION_SPAN);

  if (speedAttenuation <= 0 || targets.length === 0) {
    return {
      targetId: null,
      snappedX: cursorNorm.x,
      snappedY: cursorNorm.y,
      strength: 0,
    };
  }

  let bestTarget: MagneticTarget | null = null;
  let bestRatio = Infinity;
  let bestDist = Infinity;

  for (const target of targets) {
    if (target.radius <= 0) continue;
    const captureRadius = target.radius * CAPTURE_RADIUS_MULTIPLIER;
    const dist = Math.hypot(cursorNorm.x - target.x, cursorNorm.y - target.y);
    if (dist <= captureRadius) {
      const ratio = dist / captureRadius;
      if (ratio < bestRatio || (ratio === bestRatio && dist < bestDist)) {
        bestRatio = ratio;
        bestDist = dist;
        bestTarget = target;
      }
    }
  }

  if (!bestTarget) {
    return {
      targetId: null,
      snappedX: cursorNorm.x,
      snappedY: cursorNorm.y,
      strength: 0,
    };
  }

  const radialFalloff = Math.max(0, 1 - bestRatio);
  const strength = radialFalloff * MAX_MAGNETIC_STRENGTH * speedAttenuation;

  return {
    targetId: bestTarget.id,
    snappedX: cursorNorm.x + (bestTarget.x - cursorNorm.x) * strength,
    snappedY: cursorNorm.y + (bestTarget.y - cursorNorm.y) * strength,
    strength,
  };
}
