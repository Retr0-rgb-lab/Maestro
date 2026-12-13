import { useEffect, useRef, useState } from "react";
import {
  FileCode2,
  FolderOpen,
  Hand,
  MousePointer2,
  PanelLeftOpen,
  Sparkles,
  Terminal as TerminalIcon,
} from "lucide-react";
import { COLORS } from "../core/tokens";
import type { SpatialCard } from "../core/types";
import { useSpatialStore } from "../spatial/uiStateMachine";

function formatClock(now: Date): string {
  const hh = String(now.getHours()).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

const CODE_FILES = [
  {
    name: "spatial_engine.py",
    lines: [
      "# Maestro Spatial OS · Daily Focus Pass-Through",
      "import spatial_tracking as st",
      "import viewport_os as v_os",
      "",
      "class DailyFocusSession:",
      "    def __init__(self, target_fps=60):",
      "        self.fps = target_fps",
      "        self.noise_attenuation = 0.94",
      '        self.hand_tracking = "ACTIVE_READY"',
      "",
      "    async def initialize_workspace(self):",
      '        await st.calibrate_gesture_input(precision="sub-mm")',
      "        await v_os.set_pass_through_mode(",
      '            preset="low_noise_focus",',
      "            opacity=0.95",
      "        )",
      '        print("Maestro OS: Low-Noise Focus Engaged")',
      "",
      "    def sync_frame_state(self):",
      '        return f"Focus: {self.fps} FPS | Stable"',
    ],
  },
  {
    name: "tracking_pipeline.ts",
    lines: [
      'import { OneEuroFilter } from "../vision/oneEuroFilter";',
      'import { maestroBus } from "../core/eventBus";',
      "",
      "export function dispatchStabilizedAim(x: number, y: number): void {",
      "  const filterX = new OneEuroFilter(1.0, 0.05, 1.0);",
      "  const filterY = new OneEuroFilter(1.0, 0.05, 1.0);",
      "  maestroBus.emitIntent({",
      '    type: "AIM_MOVE",',
      "    x: filterX.filter(x, performance.now()),",
      "    y: filterY.filter(y, performance.now()),",
      "  });",
      "}",
    ],
  },
  {
    name: "workspace.json",
    lines: [
      "{",
      '  "profile": "low_noise_focus",',
      '  "wingCollapse": "edge_light_bars",',
      '  "stageViewportRatio": 0.82,',
      '  "clickThroughThrottleMs": 65,',
      '  "mouseOverride": true',
      "}",
    ],
  },
] as const;

function FocusShowcaseBody({ card }: { card: SpatialCard }) {
  const [selectedFileIndex, setSelectedFileIndex] = useState(0);
  const [noteText, setNoteText] = useState(
    "• Pass-Through: 94% noise attenuation; minimal ambient luminance\n" +
      "• Input System: Spatial hand tracking with sub-millimeter precision\n" +
      "• Sync Rate: Locked 60 FPS low-latency pass-through sync\n" +
      "• Fallback: Instant seamless keyboard & mouse override",
  );

  if (card.previewDataUrl) {
    return (
      <div className="flex-1 bg-[#05080F] flex items-center justify-center p-4 overflow-hidden">
        <img
          src={card.previewDataUrl}
          alt={card.title}
          className="max-w-full max-h-full object-contain rounded-lg border border-white/10"
        />
      </div>
    );
  }

  const activeFile = CODE_FILES[selectedFileIndex] ?? CODE_FILES[0];

  return (
    <div className="flex-1 grid grid-cols-12 min-h-0 bg-[#0A101D]/90">
      {/* Left Explorer Sidebar */}
      <aside className="hidden md:flex col-span-2 flex-col border-r border-white/[0.06] bg-[#080D18]/80 p-3 text-xs">
        <div className="flex items-center gap-1.5 text-[#8B9DB5] font-medium mb-2">
          <FolderOpen className="w-3.5 h-3.5 text-[#38E8FF]" />
          <span>src / core</span>
        </div>
        <div className="flex flex-col gap-1">
          {CODE_FILES.map((file, idx) => {
            const active = idx === selectedFileIndex;
            return (
              <button
                key={file.name}
                type="button"
                onClick={() => setSelectedFileIndex(idx)}
                className={`flex items-center gap-1.5 px-2 py-1.5 rounded text-left transition-colors ${
                  active
                    ? "bg-[#38E8FF]/12 text-[#F0F6FC] border border-[#38E8FF]/30"
                    : "text-[#8B9DB5] hover:text-[#F0F6FC] hover:bg-white/[0.03]"
                }`}
              >
                <FileCode2 className="w-3.5 h-3.5 shrink-0 text-[#38E8FF]/80" />
                <span className="truncate font-mono text-[11px]">{file.name}</span>
              </button>
            );
          })}
        </div>
      </aside>

      {/* Middle Interactive Code / Terminal Pane */}
      <div className="col-span-12 md:col-span-5 border-r border-white/[0.06] p-4 overflow-auto font-mono text-[12px] leading-6">
        {card.kind === "terminal" ? (
          <div className="space-y-2 text-[#F0F6FC]">
            <div className="flex items-center gap-2 text-[#38E8FF] text-xs mb-3">
              <TerminalIcon className="w-3.5 h-3.5" />
              <span>maestro-sidecar — cargo tauri dev</span>
            </div>
            <p className="text-[#8B9DB5]">$ maestro status --spatial</p>
            <p className="text-[#38E8FF]">[OK] WGC D3D11 Capture Pipeline active @ 60 FPS</p>
            <p className="text-[#38E8FF]">[OK] WebGL2 HandLandmarker delegate: GPU</p>
            <p className="text-[#FFB020]">[FOCUS] Click-through arbitration engaged (65ms throttle)</p>
            <p className="text-[#8B9DB5] pt-2">$ _</p>
          </div>
        ) : (
          <div>
            {activeFile.lines.map((line, i) => (
              <div
                key={i}
                className={`flex gap-4 px-2 rounded ${
                  i === 11 ? "bg-[#38E8FF]/10 border-l-2 border-[#38E8FF]" : ""
                }`}
              >
                <span className="w-6 text-right select-none text-[#8B9DB5]/50 tabular-nums">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <span
                  className={
                    line.trim().startsWith("#") || line.trim().startsWith("//")
                      ? "text-[#8B9DB5]"
                      : line.includes("await") || line.includes("class") || line.includes("export")
                        ? "text-[#38E8FF]"
                        : line.includes('"')
                          ? "text-[#FFB020]"
                          : "text-[#F0F6FC]"
                  }
                >
                  {line || " "}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Right Technical Specification / Interactive Notes Pane */}
      <div className="hidden md:flex col-span-5 flex-col p-6 overflow-auto bg-[#0B1220]/70">
        <div className="text-[10px] font-semibold tracking-[0.18em] uppercase text-[#8B9DB5] mb-1">
          MAESTRO // SPATIAL OS
        </div>
        <h2 className="text-xl font-semibold text-[#F0F6FC] mb-5">
          {card.kind === "notes" ? card.title : "Technical Specification: Daily Focus Mode"}
        </h2>

        <div className="space-y-4 text-xs leading-relaxed text-[#8B9DB5]">
          <section>
            <h3 className="text-[11px] font-semibold tracking-[0.12em] uppercase text-[#F0F6FC] mb-1.5">
              01. OVERVIEW &amp; ERGONOMICS
            </h3>
            <p className="mb-2">
              A distraction-free, low-latency spatial environment optimized for sustained deep work.
            </p>
            <textarea
              aria-label="Focus mode workspace notes"
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              rows={5}
              className="w-full rounded-lg bg-[#05080F]/60 border border-[#38E8FF]/20 focus:border-[#38E8FF]/60 outline-none p-2.5 text-xs text-[#F0F6FC] leading-relaxed resize-none"
            />
          </section>

          <section>
            <h3 className="text-[11px] font-semibold tracking-[0.12em] uppercase text-[#F0F6FC] mb-1.5">
              02. GESTURE &amp; INTERACTION SHORTCUTS
            </h3>
            <ul className="space-y-1.5 list-disc list-inside">
              <li>
                <span className="text-[#F0F6FC] font-medium">Wake Palm (350 ms)</span>: Restore Stage &amp; Wings rail
              </li>
              <li>
                <span className="text-[#F0F6FC] font-medium">Non-dominant Palm Up / OK</span>: Open radial quick menu
              </li>
              <li>
                <span className="text-[#F0F6FC] font-medium">Esc / Edge Dock Hover</span>: Instant focus breakout
              </li>
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}

function EdgeLightBar({
  side,
  tickCount,
  onRestore,
}: {
  side: "left" | "right";
  tickCount: number;
  onRestore: () => void;
}) {
  const hoverTimerRef = useRef<number | null>(null);

  const clearHoverTimer = () => {
    if (hoverTimerRef.current !== null) {
      window.clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => clearHoverTimer();
  }, []);

  const handleMouseEnter = () => {
    clearHoverTimer();
    hoverTimerRef.current = window.setTimeout(() => {
      onRestore();
    }, 240);
  };

  return (
    <button
      type="button"
      onClick={onRestore}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={clearHoverTimer}
      title={`Restore ${side === "left" ? "Left" : "Right"} Wing (Exit Focus Mode)`}
      className={`pointer-events-auto fixed top-1/2 -translate-y-1/2 z-40 maestro-glass w-7 py-3 rounded-lg flex flex-col items-center gap-2 hover:border-[#38E8FF]/65 transition-all duration-200 group ${
        side === "left" ? "left-2.5" : "right-2.5"
      }`}
    >
      <span className="text-[9px] font-mono text-[#8B9DB5] group-hover:text-[#38E8FF]">
        {tickCount}
      </span>

      <div className="flex flex-col items-center gap-1 py-1">
        {Array.from({ length: 9 }).map((_, idx) => (
          <span
            key={idx}
            className={`rounded-full transition-all ${
              idx === 4
                ? "w-1.5 h-6 bg-[#38E8FF] shadow-[0_0_10px_#38E8FF]"
                : "w-2 h-[1.5px] bg-[#8B9DB5]/40 group-hover:bg-[#38E8FF]/60"
            }`}
          />
        ))}
      </div>

      <Sparkles className="w-3 h-3 text-[#8B9DB5] group-hover:text-[#38E8FF]" />
    </button>
  );
}

export function FocusOverlayHUD() {
  const uiState = useSpatialStore((s) => s.uiState);
  const activeWorkspaceId = useSpatialStore((s) => s.activeWorkspaceId);
  const cards = useSpatialStore((s) => s.cards);
  const focusedCardId = useSpatialStore((s) => s.focusedCardId);
  const telemetry = useSpatialStore((s) => s.telemetry);
  const inputCursor = useSpatialStore((s) => s.inputCursor);
  const toggleFocusMode = useSpatialStore((s) => s.toggleFocusMode);

  const [clock, setClock] = useState(() => formatClock(new Date()));

  useEffect(() => {
    const timer = window.setInterval(() => setClock(formatClock(new Date())), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const isActive = uiState === "PASS_THROUGH_FOCUS";

  useEffect(() => {
    if (!isActive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        toggleFocusMode();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isActive, toggleFocusMode]);

  if (!isActive) {
    return null;
  }

  const workspaceCards = cards.filter((c) => c.workspaceId === activeWorkspaceId && !c.minimized);
  const stageCard =
    workspaceCards.find((c) => c.wing === "stage") ??
    workspaceCards.find((c) => c.id === focusedCardId) ??
    workspaceCards[0] ?? {
      id: "fallback-focus",
      title: "Maestro Focus Workspace",
      subtitle: "src/core/spatial_focus",
      kind: "code" as const,
      wing: "stage" as const,
      workspaceId: activeWorkspaceId,
      minimized: false,
      accentColor: COLORS.STARK_CYAN,
    };

  const leftCount = workspaceCards.filter((c) => c.wing === "left").length;
  const rightCount = workspaceCards.filter((c) => c.wing === "right").length;
  const fps = Math.round(telemetry?.fps ?? 60);
  const isMouse = inputCursor.source === "mouse" || telemetry?.engineState === "MOUSE_YIELD";

  return (
    <div
      aria-label="Pass-Through Focus Overlay"
      className="fixed inset-0 z-30 pointer-events-none select-none flex items-center justify-center"
    >
      {/* Left & Right Minimal Collapsed Vertical Light-Bars */}
      <EdgeLightBar side="left" tickCount={leftCount} onRestore={() => toggleFocusMode()} />
      <EdgeLightBar side="right" tickCount={rightCount} onRestore={() => toggleFocusMode()} />

      {/* Center Workspace Showcase Window (~82% viewport) with Restrained Cyan L-Brackets */}
      <div className="relative w-[82vw] h-[78vh] max-w-[1400px] pointer-events-auto">
        {/* Four L-shaped #38E8FF corner brackets */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -top-2.5 -left-2.5 w-7 h-7 rounded-tl-xl border-t-2 border-l-2 border-[#38E8FF]"
          style={{ filter: "drop-shadow(0 0 6px rgba(56, 232, 255, 0.55))" }}
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -top-2.5 -right-2.5 w-7 h-7 rounded-tr-xl border-t-2 border-r-2 border-[#38E8FF]"
          style={{ filter: "drop-shadow(0 0 6px rgba(56, 232, 255, 0.55))" }}
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-2.5 -left-2.5 w-7 h-7 rounded-bl-xl border-b-2 border-l-2 border-[#38E8FF]"
          style={{ filter: "drop-shadow(0 0 6px rgba(56, 232, 255, 0.55))" }}
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-2.5 -right-2.5 w-7 h-7 rounded-br-xl border-b-2 border-r-2 border-[#38E8FF]"
          style={{ filter: "drop-shadow(0 0 6px rgba(56, 232, 255, 0.55))" }}
        />

        <div className="w-full h-full rounded-xl overflow-hidden border border-[#38E8FF]/20 bg-[#0A101D]/92 backdrop-blur-2xl shadow-[0_24px_80px_rgba(0,0,0,0.78)] flex flex-col">
          {/* Clean Window Chrome */}
          <div className="h-11 px-4 flex items-center justify-between border-b border-white/[0.07] bg-[#0D1524]/95 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-white/20" />
                <span className="w-2.5 h-2.5 rounded-full bg-white/15" />
                <span className="w-2.5 h-2.5 rounded-full bg-white/15" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#F0F6FC] truncate">
                  MAESTRO // {stageCard.title}
                </div>
                <div className="text-[10px] text-[#8B9DB5] truncate">{stageCard.subtitle}</div>
              </div>
            </div>

            <div className="hidden lg:block text-[10px] font-semibold tracking-[0.18em] uppercase text-[#8B9DB5]/80">
              LOW-NOISE DAILY FOCUS MODE
            </div>

            <div className="flex items-center gap-3">
              <span className="text-xs font-mono tabular-nums text-[#8B9DB5]">{clock}</span>
              <button
                type="button"
                onClick={() => toggleFocusMode()}
                title="Exit Focus Mode (Return to Stage Shell)"
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium text-[#38E8FF] bg-[#38E8FF]/10 border border-[#38E8FF]/30 hover:bg-[#38E8FF]/20 transition-colors"
              >
                <PanelLeftOpen className="w-3.5 h-3.5" />
                <span>Stage</span>
              </button>
            </div>
          </div>

          <FocusShowcaseBody card={stageCard} />
        </div>
      </div>

      {/* Bottom Compact Frosted-Glass Pill */}
      <div className="pointer-events-auto fixed bottom-4 left-1/2 -translate-x-1/2 z-40 maestro-glass rounded-full px-4 py-2 flex items-center gap-3 shadow-[0_8px_28px_rgba(5,8,15,0.7)]">
        {isMouse ? (
          <MousePointer2 className="w-4 h-4 text-[#8B9DB5]" />
        ) : (
          <Hand
            className="w-4 h-4 text-[#38E8FF]"
            style={{ filter: "drop-shadow(0 0 6px rgba(56, 232, 255, 0.75))" }}
          />
        )}
        <span className="text-xs font-semibold tracking-[0.08em] uppercase text-[#F0F6FC] tabular-nums">
          {isMouse ? "MOUSE ACTIVE" : "HAND READY"} • {fps} FPS
        </span>
        <span aria-hidden="true" className="w-px h-3.5 bg-white/15" />
        <button
          type="button"
          onClick={() => toggleFocusMode()}
          className="text-[11px] font-medium tracking-[0.1em] uppercase text-[#8B9DB5] hover:text-[#38E8FF] transition-colors"
        >
          ESC / MOUSE
        </button>
      </div>
    </div>
  );
}
