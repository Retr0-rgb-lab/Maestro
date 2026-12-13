import { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  Compass,
  Focus,
  Hand,
  MoveHorizontal,
  Orbit,
  Pointer,
  ShieldAlert,
  Sparkles,
  X,
} from "lucide-react";
import { maestroBus } from "../core/eventBus";
import { COLORS } from "../core/tokens";
import type { CanonicalPose, GestureEngineState, HandTelemetryFrame, Point2D } from "../core/types";
import { useSpatialStore } from "../spatial/uiStateMachine";

const CANVAS_W = 64;
const CANVAS_H = 44;

const HAND_CONNECTIONS: ReadonlyArray<readonly [number, number]> = [
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 4],
  [0, 5],
  [5, 6],
  [6, 7],
  [7, 8],
  [0, 9],
  [9, 10],
  [10, 11],
  [11, 12],
  [0, 13],
  [13, 14],
  [14, 15],
  [15, 16],
  [0, 17],
  [17, 18],
  [18, 19],
  [19, 20],
  [5, 9],
  [9, 13],
  [13, 17],
];

const FINGERTIP_INDICES = new Set([4, 8, 12, 16, 20]);

function buildSyntheticSkeleton(pose: CanonicalPose): Point2D[] {
  // Normalized 21-point hand coordinates around wrist (0.5, 0.86)
  const base: Point2D[] = [
    { x: 0.5, y: 0.88 }, // 0 wrist
    { x: 0.37, y: 0.78 }, // 1 thumb cmc
    { x: 0.28, y: 0.66 }, // 2 thumb mcp
    { x: 0.22, y: 0.54 }, // 3 thumb ip
    { x: 0.18, y: 0.43 }, // 4 thumb tip
    { x: 0.39, y: 0.58 }, // 5 index mcp
    { x: 0.37, y: 0.41 }, // 6 index pip
    { x: 0.36, y: 0.27 }, // 7 index dip
    { x: 0.36, y: 0.14 }, // 8 index tip
    { x: 0.48, y: 0.56 }, // 9 middle mcp
    { x: 0.48, y: 0.37 }, // 10 middle pip
    { x: 0.48, y: 0.22 }, // 11 middle dip
    { x: 0.48, y: 0.10 }, // 12 middle tip
    { x: 0.57, y: 0.58 }, // 13 ring mcp
    { x: 0.59, y: 0.40 }, // 14 ring pip
    { x: 0.60, y: 0.26 }, // 15 ring dip
    { x: 0.61, y: 0.15 }, // 16 ring tip
    { x: 0.66, y: 0.63 }, // 17 pinky mcp
    { x: 0.70, y: 0.49 }, // 18 pinky pip
    { x: 0.73, y: 0.38 }, // 19 pinky dip
    { x: 0.75, y: 0.28 }, // 20 pinky tip
  ];

  const curl = (indices: number[], targetY: number) => {
    for (const idx of indices) {
      base[idx] = { x: base[idx].x, y: targetY };
    }
  };

  if (pose === "FIST") {
    base[4] = { x: 0.42, y: 0.60 };
    curl([6, 7, 8], 0.62);
    curl([10, 11, 12], 0.61);
    curl([14, 15, 16], 0.62);
    curl([18, 19, 20], 0.66);
  } else if (pose === "POINT") {
    base[4] = { x: 0.41, y: 0.60 };
    curl([10, 11, 12], 0.60);
    curl([14, 15, 16], 0.61);
    curl([18, 19, 20], 0.65);
  } else if (pose === "PINCH") {
    base[3] = { x: 0.31, y: 0.48 };
    base[4] = { x: 0.37, y: 0.38 };
    base[7] = { x: 0.38, y: 0.38 };
    base[8] = { x: 0.38, y: 0.38 };
    curl([10, 11, 12], 0.56);
    curl([14, 15, 16], 0.58);
    curl([18, 19, 20], 0.62);
  } else if (pose === "OK") {
    base[4] = { x: 0.37, y: 0.39 };
    base[8] = { x: 0.38, y: 0.39 };
  }

  return base;
}

function emitSimulatedTelemetry(
  engineState: GestureEngineState,
  pose: CanonicalPose,
  cursorNorm: Point2D,
  commitProgress = 0,
): void {
  const frame: HandTelemetryFrame = {
    timestampMs: typeof performance !== "undefined" ? performance.now() : Date.now(),
    engineState,
    activeHand: "Right",
    bimanualActive: engineState === "BIMANUAL_TRANSFORM",
    pose,
    cursorNorm,
    pinchRatio: pose === "PINCH" ? 0.18 : 0.78,
    commitProgress,
    edgeWarning: false,
    skeleton2D: buildSyntheticSkeleton(pose),
    inferenceMs: 11.4,
    fps: 60,
  };
  maestroBus.emitTelemetry(frame);
}

export function StrikeZoneHUD() {
  const uiState = useSpatialStore((s) => s.uiState);
  const simulatorOpen = useSpatialStore((s) => s.simulatorOpen);
  const telemetry = useSpatialStore((s) => s.telemetry);
  const setSimulatorOpen = useSpatialStore((s) => s.setSimulatorOpen);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const simTimersRef = useRef<number[]>([]);
  const prevWristAngleRef = useRef<number>(0);
  const [wristAngle, setWristAngle] = useState<number>(0);

  const clearSimTimers = () => {
    for (const id of simTimersRef.current) {
      window.clearTimeout(id);
    }
    simTimersRef.current = [];
  };

  useEffect(() => {
    return () => clearSimTimers();
  }, []);

  // Keyboard shortcut Ctrl+Shift+G to toggle simulator drawer
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === "g") {
        e.preventDefault();
        setSimulatorOpen(!simulatorOpen);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [simulatorOpen, setSimulatorOpen]);

  // Draw live 21-point hand skeleton onto <canvas width={64} height={44}>
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);

    const pts = telemetry?.skeleton2D;
    if (!pts || pts.length < 21) {
      return;
    }

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < 21; i += 1) {
      const p = pts[i];
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }

    const spanX = Math.max(0.05, maxX - minX);
    const spanY = Math.max(0.05, maxY - minY);
    const padX = 8;
    const padY = 5;
    const scale = Math.min((CANVAS_W - padX * 2) / spanX, (CANVAS_H - padY * 2) / spanY);
    const offsetX = (CANVAS_W - spanX * scale) / 2;
    const offsetY = (CANVAS_H - spanY * scale) / 2;

    const mapPt = (p: Point2D): Point2D => ({
      x: offsetX + (p.x - minX) * scale,
      y: offsetY + (p.y - minY) * scale,
    });

    const isGrabbing =
      telemetry.engineState === "GRAB_DRAG" || telemetry.engineState === "PINCH_PENDING";
    const strokeColor = telemetry.edgeWarning
      ? COLORS.ARC_AMBER
      : isGrabbing
        ? COLORS.ARC_AMBER
        : COLORS.STARK_CYAN;

    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 1.25;
    ctx.lineCap = "round";

    for (const [a, b] of HAND_CONNECTIONS) {
      const pa = mapPt(pts[a]);
      const pb = mapPt(pts[b]);
      ctx.beginPath();
      ctx.moveTo(pa.x, pa.y);
      ctx.lineTo(pb.x, pb.y);
      ctx.stroke();
    }

    for (let i = 0; i < 21; i += 1) {
      const p = mapPt(pts[i]);
      const isTip = FINGERTIP_INDICES.has(i);
      ctx.fillStyle = isTip ? COLORS.MIST_WHITE : strokeColor;
      ctx.beginPath();
      ctx.arc(p.x, p.y, isTip ? 1.8 : 1.15, 0, Math.PI * 2);
      ctx.fill();
    }
  }, [telemetry]);

  const hasLiveSkeleton = Boolean(telemetry?.skeleton2D && telemetry.skeleton2D.length >= 21);
  const edgeWarning = Boolean(telemetry?.edgeWarning);
  const engineState = telemetry?.engineState ?? "IDLE_WATCH";

  // Simulator handlers
  const handleWakePalm = () => {
    clearSimTimers();
    emitSimulatedTelemetry("IDLE_WATCH", "OPEN", { x: 0.5, y: 0.5 }, 0);
    maestroBus.emitIntent({ type: "WAKE_SHELL" });
  };

  const handleAimLeftWing = () => {
    clearSimTimers();
    emitSimulatedTelemetry("MAGNETIC_AIM", "POINT", { x: 0.16, y: 0.44 }, 0);
    maestroBus.emitIntent({ type: "AIM_MOVE", x: 0.16, y: 0.44 });
  };

  const handlePinchGrabToStage = () => {
    clearSimTimers();
    emitSimulatedTelemetry("MAGNETIC_AIM", "POINT", { x: 0.16, y: 0.44 }, 0.35);
    maestroBus.emitIntent({ type: "AIM_MOVE", x: 0.16, y: 0.44 });

    const t1 = window.setTimeout(() => {
      emitSimulatedTelemetry("PINCH_PENDING", "PINCH", { x: 0.18, y: 0.45 }, 0.9);
      maestroBus.emitIntent({ type: "GRAB_START", x: 0.18, y: 0.45 });
    }, 90);

    const t2 = window.setTimeout(() => {
      emitSimulatedTelemetry("GRAB_DRAG", "PINCH", { x: 0.34, y: 0.48 }, 1);
      maestroBus.emitIntent({ type: "GRAB_MOVE", dx: 0.16, dy: 0.03, x: 0.34, y: 0.48 });
    }, 220);

    const t3 = window.setTimeout(() => {
      emitSimulatedTelemetry("GRAB_DRAG", "PINCH", { x: 0.5, y: 0.5 }, 1);
      maestroBus.emitIntent({ type: "GRAB_MOVE", dx: 0.16, dy: 0.02, x: 0.5, y: 0.5 });
    }, 360);

    const t4 = window.setTimeout(() => {
      emitSimulatedTelemetry("MAGNETIC_AIM", "OPEN", { x: 0.5, y: 0.5 }, 0);
      maestroBus.emitIntent({
        type: "GRAB_RELEASE",
        velocityX: 0.3,
        velocityY: 0,
        x: 0.5,
        y: 0.5,
      });
    }, 520);

    simTimersRef.current.push(t1, t2, t3, t4);
  };

  const handleSwipeWorkspace = (direction: "left" | "right") => {
    clearSimTimers();
    emitSimulatedTelemetry("FLICK_COAST", "OPEN", { x: direction === "left" ? 0.25 : 0.75, y: 0.5 }, 0);
    maestroBus.emitIntent({ type: "BALLISTIC_SWIPE", direction, velocity: 1.85 });
  };

  const handleExpandOrbit = () => {
    clearSimTimers();
    const expand = uiState !== "ORBIT_OVERVIEW";
    emitSimulatedTelemetry(expand ? "BIMANUAL_TRANSFORM" : "IDLE_WATCH", "OPEN", { x: 0.5, y: 0.5 }, 0);
    maestroBus.emitIntent({ type: "ORBIT_TRIGGER", expand });
  };

  const handleOpenRadial = () => {
    clearSimTimers();
    emitSimulatedTelemetry("RADIAL_MENU", "OK", { x: 0.5, y: 0.48 }, 0.4);
    maestroBus.emitIntent({
      type: "RADIAL_OPEN",
      anchorX: 0.5,
      anchorY: 0.48,
      blindMode: false,
    });
  };

  const handleWristRollChange = (nextAngle: number) => {
    const delta = nextAngle - prevWristAngleRef.current;
    prevWristAngleRef.current = nextAngle;
    setWristAngle(nextAngle);
    if (uiState !== "WIDGET_DIAL") {
      maestroBus.emitIntent({
        type: "RADIAL_OPEN",
        anchorX: 0.5,
        anchorY: 0.48,
        blindMode: false,
      });
      useSpatialStore.getState().selectRadialSector(1);
    }
    emitSimulatedTelemetry("ROTARY_DIAL", "OK", { x: 0.5, y: 0.48 }, 0.7);
    maestroBus.emitIntent({ type: "DIAL_ROTATE", deltaDegrees: delta });
  };

  const handleFocusMode = () => {
    clearSimTimers();
    emitSimulatedTelemetry("IDLE_WATCH", "OPEN", { x: 0.5, y: 0.5 }, 0);
    maestroBus.emitIntent({ type: "SHELL_TOGGLE_FOCUS" });
  };

  const handleFistClutchCancel = () => {
    clearSimTimers();
    emitSimulatedTelemetry("IDLE_WATCH", "FIST", { x: 0.5, y: 0.5 }, 0);
    maestroBus.emitIntent({ type: "GRAB_CANCEL" });
    maestroBus.emitIntent({ type: "RADIAL_CANCEL" });
    if (uiState === "ORBIT_OVERVIEW") {
      maestroBus.emitIntent({ type: "ORBIT_TRIGGER", expand: false });
    }
  };

  const hideCapsuleInFocus = uiState === "PASS_THROUGH_FOCUS";

  return (
    <div
      aria-label="Active Strike Zone and Gesture Simulator"
      className="fixed bottom-4 inset-x-0 z-30 pointer-events-none flex flex-col items-center gap-2.5 px-4 select-none"
    >
      {/* Expandable Interactive Gesture Simulator Drawer */}
      {simulatorOpen && (
        <section
          aria-label="Interactive Gesture Simulator"
          className="pointer-events-auto maestro-glass rounded-2xl p-4 w-[min(94vw,760px)] shadow-[0_20px_60px_rgba(5,8,15,0.85)]"
        >
          <div className="flex items-center justify-between gap-3 pb-3 mb-3 border-b border-[#38E8FF]/15">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#FFB020]" />
              <h2 className="text-xs font-semibold tracking-[0.14em] uppercase text-[#F0F6FC]">
                Interactive Gesture Simulator
              </h2>
              <span className="hidden sm:inline-block px-2 py-0.5 rounded bg-white/[0.05] text-[10px] font-mono text-[#8B9DB5]">
                Ctrl+Shift+G
              </span>
            </div>

            <div className="flex items-center gap-2.5">
              <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded-full bg-[#38E8FF]/10 text-[#38E8FF] border border-[#38E8FF]/25">
                {uiState}
              </span>
              <button
                type="button"
                onClick={() => setSimulatorOpen(false)}
                title="Close Gesture Simulator"
                className="p-1 rounded-full text-[#8B9DB5] hover:text-[#F0F6FC] hover:bg-white/[0.06] transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
            <button
              type="button"
              onClick={handleWakePalm}
              className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg text-[11px] font-medium bg-[#38E8FF]/10 hover:bg-[#38E8FF]/20 text-[#F0F6FC] border border-[#38E8FF]/30 transition-colors"
            >
              <Hand className="w-3.5 h-3.5 text-[#38E8FF]" />
              <span>Wake Palm</span>
            </button>

            <button
              type="button"
              onClick={handleAimLeftWing}
              className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg text-[11px] font-medium bg-white/[0.04] hover:bg-[#38E8FF]/15 text-[#F0F6FC] border border-[#38E8FF]/20 transition-colors"
            >
              <Pointer className="w-3.5 h-3.5 text-[#38E8FF]" />
              <span>Aim Left Wing</span>
            </button>

            <button
              type="button"
              onClick={handlePinchGrabToStage}
              className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg text-[11px] font-medium bg-[#FFB020]/12 hover:bg-[#FFB020]/22 text-[#F0F6FC] border border-[#FFB020]/40 transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#FFB020]" />
              <span>Pinch Grab → Stage</span>
            </button>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => handleSwipeWorkspace("left")}
                title="Swipe Workspace Left"
                className="flex-1 flex items-center justify-center gap-1 px-2 py-2 rounded-lg text-[11px] font-medium bg-white/[0.04] hover:bg-[#38E8FF]/15 text-[#F0F6FC] border border-[#38E8FF]/20 transition-colors"
              >
                <MoveHorizontal className="w-3 h-3 text-[#38E8FF]" />
                <span>Swipe L</span>
              </button>
              <button
                type="button"
                onClick={() => handleSwipeWorkspace("right")}
                title="Swipe Workspace Right"
                className="flex-1 flex items-center justify-center gap-1 px-2 py-2 rounded-lg text-[11px] font-medium bg-white/[0.04] hover:bg-[#38E8FF]/15 text-[#F0F6FC] border border-[#38E8FF]/20 transition-colors"
              >
                <span>Swipe R</span>
              </button>
            </div>

            <button
              type="button"
              onClick={handleExpandOrbit}
              className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg text-[11px] font-medium bg-white/[0.04] hover:bg-[#38E8FF]/15 text-[#F0F6FC] border border-[#38E8FF]/20 transition-colors"
            >
              <Orbit className="w-3.5 h-3.5 text-[#38E8FF]" />
              <span>Expand Orbit</span>
            </button>

            <button
              type="button"
              onClick={handleOpenRadial}
              className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg text-[11px] font-medium bg-white/[0.04] hover:bg-[#FFB020]/18 text-[#F0F6FC] border border-[#38E8FF]/20 hover:border-[#FFB020]/45 transition-colors"
            >
              <Compass className="w-3.5 h-3.5 text-[#FFB020]" />
              <span>Open Radial Menu</span>
            </button>

            <button
              type="button"
              onClick={handleFocusMode}
              className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg text-[11px] font-medium bg-white/[0.04] hover:bg-[#38E8FF]/15 text-[#F0F6FC] border border-[#38E8FF]/20 transition-colors"
            >
              <Focus className="w-3.5 h-3.5 text-[#38E8FF]" />
              <span>Focus Mode</span>
            </button>

            <button
              type="button"
              onClick={handleFistClutchCancel}
              className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg text-[11px] font-medium bg-[#FF3B5C]/12 hover:bg-[#FF3B5C]/22 text-[#F0F6FC] border border-[#FF3B5C]/40 transition-colors"
            >
              <ShieldAlert className="w-3.5 h-3.5 text-[#FF3B5C]" />
              <span>Fist Clutch Cancel</span>
            </button>

            {/* Wrist Roll Slider (-45° .. +45°) */}
            <div className="col-span-2 flex items-center gap-2.5 px-3 py-1.5 rounded-lg bg-[#05080F]/65 border border-[#38E8FF]/20">
              <span className="text-[10px] font-semibold tracking-wider uppercase text-[#8B9DB5] whitespace-nowrap">
                Wrist Roll
              </span>
              <input
                aria-label="Wrist Roll Slider"
                type="range"
                min={-45}
                max={45}
                step={1}
                value={wristAngle}
                onChange={(e) => handleWristRollChange(Number(e.target.value))}
                className="flex-1 accent-[#FFB020] h-1.5 cursor-pointer"
              />
              <span className="w-10 text-right text-[11px] font-mono tabular-nums text-[#FFB020]">
                {wristAngle > 0 ? `+${wristAngle}°` : `${wristAngle}°`}
              </span>
              <button
                type="button"
                onClick={() => maestroBus.emitIntent({ type: "DIAL_COMMIT" })}
                className="px-2 py-0.5 rounded text-[10px] font-semibold uppercase bg-[#FFB020]/15 text-[#FFB020] border border-[#FFB020]/40 hover:bg-[#FFB020]/25"
              >
                Set
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Compact Bottom-Center Active Strike Zone Capsule */}
      {!hideCapsuleInFocus && (
        <button
          type="button"
          onClick={() => setSimulatorOpen(!simulatorOpen)}
          title="Toggle Active Strike Zone Gesture Simulator (Ctrl+Shift+G)"
          className={`pointer-events-auto flex items-center gap-2.5 rounded-full px-3.5 py-1 transition-all duration-200 shadow-[0_10px_30px_rgba(5,8,15,0.75)] ${
            edgeWarning
              ? "maestro-glass-amber animate-pulse"
              : "maestro-glass hover:border-[#38E8FF]/45"
          }`}
        >
          {/* 64x44 Hand Skeleton Canvas + Idle Palm Fallback */}
          <div className="relative w-[64px] h-[44px] flex items-center justify-center rounded-lg bg-[#05080F]/55 border border-[#38E8FF]/15 overflow-hidden">
            <canvas ref={canvasRef} width={CANVAS_W} height={CANVAS_H} className="block" />
            {!hasLiveSkeleton && (
              <Hand
                aria-hidden="true"
                className="absolute w-4 h-4 text-[#38E8FF]/85"
                style={{ filter: "drop-shadow(0 0 6px rgba(56, 232, 255, 0.5))" }}
              />
            )}
          </div>

          <div className="flex flex-col items-start text-left pr-1">
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-semibold tracking-[0.08em] uppercase text-[#F0F6FC]">
                Active Strike Zone
              </span>
              {edgeWarning && (
                <span className="px-1.5 py-0.5 rounded text-[9px] font-bold tracking-wider uppercase bg-[#FFB020]/20 text-[#FFB020] border border-[#FFB020]/50">
                  EDGE
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 mt-0.5">
              <span className="text-[10px] font-mono tracking-wider text-[#38E8FF]">
                {engineState}
              </span>
              {telemetry && telemetry.commitProgress > 0.02 && (
                <span className="w-12 h-1 rounded-full bg-white/10 overflow-hidden">
                  <span
                    className="block h-full bg-[#FFB020] transition-all duration-75"
                    style={{ width: `${Math.round(telemetry.commitProgress * 100)}%` }}
                  />
                </span>
              )}
            </div>
          </div>

          {simulatorOpen ? (
            <ChevronDown className="w-3.5 h-3.5 text-[#8B9DB5]" />
          ) : (
            <ChevronUp className="w-3.5 h-3.5 text-[#8B9DB5]" />
          )}
        </button>
      )}
    </div>
  );
}
