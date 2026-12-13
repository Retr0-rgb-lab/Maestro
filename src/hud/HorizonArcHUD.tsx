import { useEffect, useState } from "react";
import {
  Camera,
  CameraOff,
  Cpu,
  Hand,
  MousePointer2,
  Orbit,
  SlidersHorizontal,
  Volume2,
  VolumeX,
} from "lucide-react";
import { COLORS, WORKSPACES } from "../core/tokens";
import type { WorkspaceId } from "../core/types";
import { useSpatialStore } from "../spatial/uiStateMachine";

function formatClock(now: Date): string {
  const hh = String(now.getHours()).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

export function HorizonArcHUD() {
  const uiState = useSpatialStore((s) => s.uiState);
  const activeWorkspaceId = useSpatialStore((s) => s.activeWorkspaceId);
  const telemetry = useSpatialStore((s) => s.telemetry);
  const inputCursor = useSpatialStore((s) => s.inputCursor);
  const cameraActive = useSpatialStore((s) => s.cameraActive);
  const visionStatus = useSpatialStore((s) => s.visionStatus);
  const audioMuted = useSpatialStore((s) => s.audioMuted);
  const simulatorOpen = useSpatialStore((s) => s.simulatorOpen);

  const switchWorkspace = useSpatialStore((s) => s.switchWorkspace);
  const toggleOrbit = useSpatialStore((s) => s.toggleOrbit);
  const setCameraActive = useSpatialStore((s) => s.setCameraActive);
  const toggleAudioMuted = useSpatialStore((s) => s.toggleAudioMuted);
  const setSimulatorOpen = useSpatialStore((s) => s.setSimulatorOpen);

  const [clock, setClock] = useState<string>(() => formatClock(new Date()));

  useEffect(() => {
    const timer = window.setInterval(() => {
      setClock(formatClock(new Date()));
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const isHidden = uiState === "PASS_THROUGH_FOCUS" || uiState === "SLEEP_DORMANT";

  const modeBadge = (() => {
    if (simulatorOpen || visionStatus === "simulated") {
      return {
        label: "SIMULATOR",
        Icon: Cpu,
        accent: COLORS.ARC_AMBER,
        border: "rgba(255, 176, 32, 0.45)",
        bg: "rgba(255, 176, 32, 0.12)",
      };
    }
    if (inputCursor.source === "mouse" || telemetry?.engineState === "MOUSE_YIELD") {
      return {
        label: "MOUSE ACTIVE",
        Icon: MousePointer2,
        accent: COLORS.SLATE_SECONDARY,
        border: "rgba(139, 157, 181, 0.35)",
        bg: "rgba(139, 157, 181, 0.10)",
      };
    }
    return {
      label: "HAND READY",
      Icon: Hand,
      accent: COLORS.STARK_CYAN,
      border: "rgba(56, 232, 255, 0.40)",
      bg: "rgba(56, 232, 255, 0.12)",
    };
  })();

  const fpsLabel = telemetry ? `${Math.round(telemetry.fps)} FPS` : "-- FPS";
  const latencyLabel = telemetry ? `${Math.round(telemetry.inferenceMs)} ms` : "-- ms";
  const isOrbit = uiState === "ORBIT_OVERVIEW";
  const ModeIcon = modeBadge.Icon;

  return (
    <header
      aria-label="Maestro Horizon Arc"
      className={`fixed top-0 inset-x-0 z-30 pointer-events-none flex flex-col items-center pt-2.5 px-4 select-none transition-all duration-300 ${
        isHidden ? "opacity-0 -translate-y-4" : "opacity-100 translate-y-0"
      }`}
    >
      {/* Subtle curved horizon arc line matching Prototype 1 */}
      <svg
        aria-hidden="true"
        className="pointer-events-none w-full max-w-[980px] h-7 -mb-5 opacity-75"
        viewBox="0 0 980 28"
        preserveAspectRatio="none"
      >
        <defs>
          <linearGradient id="maestro-horizon-arc-grad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor={COLORS.STARK_CYAN} stopOpacity="0" />
            <stop offset="22%" stopColor={COLORS.STARK_CYAN} stopOpacity="0.28" />
            <stop offset="50%" stopColor={COLORS.STARK_CYAN} stopOpacity="0.48" />
            <stop offset="78%" stopColor={COLORS.STARK_CYAN} stopOpacity="0.28" />
            <stop offset="100%" stopColor={COLORS.STARK_CYAN} stopOpacity="0" />
          </linearGradient>
        </defs>
        <path
          d="M 10 4 Q 490 28 970 4"
          fill="none"
          stroke="url(#maestro-horizon-arc-grad)"
          strokeWidth="1.2"
        />
      </svg>

      {/* Frosted-glass Horizon Arc Capsule */}
      <div
        className={`maestro-glass flex items-center gap-2.5 rounded-full px-3 py-1.5 shadow-[0_12px_36px_rgba(5,8,15,0.72)] ${
          isHidden ? "pointer-events-none" : "pointer-events-auto"
        }`}
        style={{
          borderBottomLeftRadius: "22px",
          borderBottomRightRadius: "22px",
        }}
      >
        {/* 3 Workspace Switcher Pills (Prototype 3) */}
        <nav aria-label="Spatial Workspaces" className="flex items-center gap-1.5">
          {WORKSPACES.map((ws) => {
            const active = ws.id === activeWorkspaceId;
            return (
              <button
                key={ws.id}
                type="button"
                onClick={() => switchWorkspace(ws.id as WorkspaceId)}
                className={`relative px-3 py-1.5 rounded-full text-[11px] font-semibold tracking-[0.12em] uppercase transition-all duration-200 ${
                  active
                    ? "text-[#F0F6FC] bg-[#FFB020]/15 border border-[#FFB020]/65 shadow-[0_0_16px_rgba(255,176,32,0.24)]"
                    : "text-[#8B9DB5] hover:text-[#F0F6FC] bg-white/[0.02] border border-transparent hover:border-[#38E8FF]/25"
                }`}
              >
                {ws.label}
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute left-1/2 -translate-x-1/2 -bottom-[1px] h-[2px] w-7 rounded-full"
                    style={{
                      backgroundColor: COLORS.STARK_CYAN,
                      boxShadow: `0 0 8px ${COLORS.STARK_CYAN}`,
                    }}
                  />
                )}
              </button>
            );
          })}
        </nav>

        <div aria-hidden="true" className="w-px h-5 bg-[#38E8FF]/20" />

        {/* Live Clock + Status Badge + FPS / Latency */}
        <div className="flex items-center gap-2.5 px-1">
          <span className="text-xs font-semibold tabular-nums tracking-wider text-[#F0F6FC]">
            {clock}
          </span>

          <div
            className="flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-semibold tracking-[0.1em] uppercase"
            style={{
              color: modeBadge.accent,
              backgroundColor: modeBadge.bg,
              border: `1px solid ${modeBadge.border}`,
            }}
            title={`Vision: ${String(visionStatus)}`}
          >
            <ModeIcon className="w-3 h-3" />
            <span>{modeBadge.label}</span>
          </div>

          <div className="hidden sm:flex items-center gap-1.5 text-[11px] font-mono tabular-nums text-[#8B9DB5]">
            <span className="text-[#38E8FF]">{fpsLabel}</span>
            <span className="opacity-40">·</span>
            <span>{latencyLabel}</span>
          </div>
        </div>

        <div aria-hidden="true" className="w-px h-5 bg-[#38E8FF]/20" />

        {/* Orbit, Camera, Audio Mute & Demo Simulator Controls */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => toggleOrbit()}
            title="Toggle Orbit Overview (Alt+O)"
            aria-pressed={isOrbit}
            className={`p-1.5 rounded-full border transition-all duration-200 ${
              isOrbit
                ? "text-[#FFB020] bg-[#FFB020]/15 border-[#FFB020]/60 shadow-[0_0_12px_rgba(255,176,32,0.25)]"
                : "text-[#8B9DB5] hover:text-[#38E8FF] bg-white/[0.03] border-[#38E8FF]/15 hover:border-[#38E8FF]/45"
            }`}
          >
            <Orbit className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setCameraActive(!cameraActive)}
            title={cameraActive ? "Disable Webcam Tracking" : "Enable Webcam Tracking"}
            aria-pressed={cameraActive}
            className={`p-1.5 rounded-full border transition-all duration-200 ${
              cameraActive
                ? "text-[#38E8FF] bg-[#38E8FF]/15 border-[#38E8FF]/55 shadow-[0_0_12px_rgba(56,232,255,0.25)]"
                : "text-[#8B9DB5] hover:text-[#F0F6FC] bg-white/[0.03] border-[#38E8FF]/15 hover:border-[#38E8FF]/40"
            }`}
          >
            {cameraActive ? (
              <Camera className="w-3.5 h-3.5" />
            ) : (
              <CameraOff className="w-3.5 h-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={() => toggleAudioMuted()}
            title={audioMuted ? "Unmute Spatial Audio" : "Mute Spatial Audio"}
            aria-pressed={audioMuted}
            className={`p-1.5 rounded-full border transition-all duration-200 ${
              audioMuted
                ? "text-[#FF3B5C] bg-[#FF3B5C]/12 border-[#FF3B5C]/45"
                : "text-[#38E8FF] bg-[#38E8FF]/10 border-[#38E8FF]/35 hover:border-[#38E8FF]/60"
            }`}
          >
            {audioMuted ? (
              <VolumeX className="w-3.5 h-3.5" />
            ) : (
              <Volume2 className="w-3.5 h-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setSimulatorOpen(!simulatorOpen)}
            title="Toggle Interactive Gesture Simulator (Ctrl+Shift+G)"
            aria-pressed={simulatorOpen}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold tracking-wider uppercase border transition-all duration-200 ${
              simulatorOpen
                ? "text-[#FFB020] bg-[#FFB020]/15 border-[#FFB020]/65 shadow-[0_0_14px_rgba(255,176,32,0.28)]"
                : "text-[#F0F6FC] bg-[#38E8FF]/10 border-[#38E8FF]/30 hover:border-[#38E8FF]/65"
            }`}
          >
            <SlidersHorizontal className="w-3 h-3" />
            <span>Demo</span>
          </button>
        </div>
      </div>
    </header>
  );
}
