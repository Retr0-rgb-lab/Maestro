import { useEffect, useState, type WheelEvent } from "react";
import {
  Aperture,
  Cpu,
  Layers,
  LayoutGrid,
  Maximize2,
  PlaySquare,
  Settings,
  Volume2,
  X,
} from "lucide-react";
import { COLORS, RADIAL_SECTORS } from "../core/tokens";
import type { RadialSectorId } from "../core/types";
import { useSpatialStore } from "../spatial/uiStateMachine";

const MENU_SIZE = 440;
const HALF_MENU = MENU_SIZE / 2;
const CENTER = HALF_MENU;

function degToRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function polarToXY(cx: number, cy: number, r: number, angleDeg: number): { x: number; y: number } {
  const rad = degToRad(angleDeg);
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeAnnularSector(
  cx: number,
  cy: number,
  rInner: number,
  rOuter: number,
  startDeg: number,
  endDeg: number,
): string {
  const p1 = polarToXY(cx, cy, rOuter, startDeg);
  const p2 = polarToXY(cx, cy, rOuter, endDeg);
  const p3 = polarToXY(cx, cy, rInner, endDeg);
  const p4 = polarToXY(cx, cy, rInner, startDeg);
  const largeArc = endDeg - startDeg > 180 ? 1 : 0;

  return [
    `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`,
    `A ${rOuter} ${rOuter} 0 ${largeArc} 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`,
    `L ${p3.x.toFixed(2)} ${p3.y.toFixed(2)}`,
    `A ${rInner} ${rInner} 0 ${largeArc} 0 ${p4.x.toFixed(2)} ${p4.y.toFixed(2)}`,
    "Z",
  ].join(" ");
}

function describeArc(cx: number, cy: number, r: number, startDeg: number, endDeg: number, sweep = 1): string {
  const start = polarToXY(cx, cy, r, startDeg);
  const end = polarToXY(cx, cy, r, endDeg);
  const delta = Math.abs(endDeg - startDeg);
  const largeArc = delta > 180 ? 1 : 0;
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArc} ${sweep} ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

function SectorIcon({ id, color }: { id: RadialSectorId; color: string }) {
  const props = { className: "w-5 h-5", style: { color } };
  switch (id) {
    case "workspace":
      return <Layers {...props} />;
    case "media":
      return <PlaySquare {...props} />;
    case "ai-core":
      return <Cpu {...props} />;
    case "capture":
      return <Aperture {...props} />;
    case "layout":
      return <LayoutGrid {...props} />;
    case "settings":
      return <Settings {...props} />;
  }
}

export function RadialMenuHUD() {
  const uiState = useSpatialStore((s) => s.uiState);
  const radialOpen = useSpatialStore((s) => s.radialOpen);
  const radialAnchor = useSpatialStore((s) => s.radialAnchor);
  const radialSectorIndex = useSpatialStore((s) => s.radialSectorIndex);
  const dialValue = useSpatialStore((s) => s.dialValue);
  const telemetry = useSpatialStore((s) => s.telemetry);

  const selectRadialSector = useSpatialStore((s) => s.selectRadialSector);
  const setDialValue = useSpatialStore((s) => s.setDialValue);
  const dispatchIntent = useSpatialStore((s) => s.dispatchIntent);

  const [viewport, setViewport] = useState(() => ({
    w: typeof window !== "undefined" ? window.innerWidth : 1280,
    h: typeof window !== "undefined" ? window.innerHeight : 720,
  }));

  useEffect(() => {
    const onResize = () => {
      setViewport({ w: window.innerWidth, h: window.innerHeight });
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const isVisible =
    uiState === "RADIAL_COMMAND" ||
    uiState === "WIDGET_DIAL" ||
    (radialOpen && uiState !== "PASS_THROUGH_FOCUS" && uiState !== "SLEEP_DORMANT");

  useEffect(() => {
    if (!isVisible) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        dispatchIntent({ type: "RADIAL_CANCEL" });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isVisible, dispatchIntent]);

  if (!isVisible) {
    return null;
  }

  const padding = HALF_MENU + 16;
  const rawX = (radialAnchor?.x ?? 0.5) * viewport.w;
  const rawY = (radialAnchor?.y ?? 0.5) * viewport.h;
  const centerX = Math.max(padding, Math.min(viewport.w - padding, rawX));
  const centerY = Math.max(padding, Math.min(viewport.h - padding, rawY));

  const activeIndex = radialSectorIndex;
  const activeSector =
    activeIndex !== null ? (RADIAL_SECTORS.find((s) => s.index === activeIndex) ?? null) : null;
  const showDial = Boolean(activeSector?.hasDial) || uiState === "WIDGET_DIAL";

  const isZoomDial = activeSector?.id === "layout";
  const currentDial = isZoomDial ? dialValue.zoom : dialValue.volume;
  const dialRatio = isZoomDial
    ? Math.max(0, Math.min(1, (currentDial - 50) / 150))
    : Math.max(0, Math.min(1, currentDial / 100));
  const commitProgress = Math.max(0, Math.min(1, telemetry?.commitProgress ?? 0));

  // Two-node pinch reticle distance shrinks cleanly as commitProgress approaches 1
  const nodeOffset = 15 * (1 - commitProgress * 0.78);
  const nodeDiag = nodeOffset * Math.SQRT1_2;
  const pinchRingR = 37;
  const pinchCircumference = 2 * Math.PI * pinchRingR;
  const pinchDashOffset = pinchCircumference * (1 - commitProgress);

  // Inner dial horseshoe ticks: 46 ticks from 205 deg counter-clockwise to -25 deg (230 deg sweep)
  const dialTickCount = 46;
  const dialStartDeg = 205;
  const dialSweepDeg = 230;
  const activeTickThreshold = Math.round(dialRatio * dialTickCount);

  const handleWheel = (e: WheelEvent<HTMLDivElement>) => {
    if (!showDial) return;
    e.stopPropagation();
    const step = e.deltaY < 0 ? 4 : -4;
    setDialValue(step);
  };

  const adjustDial = (delta: number) => {
    setDialValue(delta);
  };

  return (
    <div
      aria-label="JARVIS Radial Command Menu"
      className="fixed inset-0 z-40 pointer-events-none select-none"
    >
      <div
        onWheel={handleWheel}
        onContextMenu={(e) => {
          e.preventDefault();
          dispatchIntent({ type: "RADIAL_CANCEL" });
        }}
        className="pointer-events-auto absolute"
        style={{
          width: `${MENU_SIZE}px`,
          height: `${MENU_SIZE}px`,
          left: `${centerX - HALF_MENU}px`,
          top: `${centerY - HALF_MENU}px`,
        }}
      >
        {/* Frosted glass disc backdrop */}
        <div
          aria-hidden="true"
          className="absolute rounded-full backdrop-blur-2xl"
          style={{
            inset: "18px",
            background:
              "radial-gradient(circle, rgba(10,16,29,0.72) 0%, rgba(14,26,43,0.68) 65%, rgba(5,8,15,0.45) 100%)",
            boxShadow: "0 0 60px rgba(5, 8, 15, 0.85), inset 0 0 24px rgba(56, 232, 255, 0.08)",
          }}
        />

        {/* SVG Radial Geometry */}
        <svg
          width={MENU_SIZE}
          height={MENU_SIZE}
          viewBox={`0 0 ${MENU_SIZE} ${MENU_SIZE}`}
          className="relative z-10 overflow-visible"
        >
          <defs>
            <radialGradient id="radial-sector-amber" cx="50%" cy="50%" r="70%">
              <stop offset="0%" stopColor={COLORS.ARC_AMBER} stopOpacity="0.34" />
              <stop offset="100%" stopColor={COLORS.ARC_AMBER_WARM} stopOpacity="0.14" />
            </radialGradient>
            <linearGradient id="radial-dial-grad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor={COLORS.STARK_CYAN} />
              <stop offset="100%" stopColor={COLORS.ARC_AMBER} />
            </linearGradient>
            <filter id="amber-sector-glow" x="-25%" y="-25%" width="150%" height="150%">
              <feGaussianBlur stdDeviation="4" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
            <path
              id="maestro-radial-title-arc"
              d={describeArc(CENTER, CENTER, 206, -125, -55, 1)}
            />
          </defs>

          {/* Outermost telemetry bezel & ticks */}
          <circle
            cx={CENTER}
            cy={CENTER}
            r={201}
            fill="none"
            stroke="rgba(56, 232, 255, 0.18)"
            strokeWidth="1"
          />
          <circle
            cx={CENTER}
            cy={CENTER}
            r={190}
            fill="none"
            stroke="rgba(56, 232, 255, 0.16)"
            strokeWidth="0.75"
          />

          {/* 4 outer diagonal glowing cyan brackets */}
          {[-68, 22, 112, 202].map((start) => (
            <path
              key={start}
              d={describeArc(CENTER, CENTER, 208, start, start + 46, 1)}
              fill="none"
              stroke={COLORS.STARK_CYAN}
              strokeWidth="2"
              strokeLinecap="round"
              opacity={0.75}
            />
          ))}

          {/* Top curved OS version label */}
          <text
            fill="rgba(139, 157, 181, 0.72)"
            fontSize="8.5"
            fontWeight="600"
            letterSpacing="2.2"
          >
            <textPath href="#maestro-radial-title-arc" startOffset="50%" textAnchor="middle">
              MAESTRO // SPATIAL OS // V2.4
            </textPath>
          </text>

          {/* Perimeter fine tick marks */}
          {Array.from({ length: 120 }).map((_, idx) => {
            const angle = idx * 3;
            const isMajor = idx % 5 === 0;
            const p1 = polarToXY(CENTER, CENTER, isMajor ? 191 : 194, angle);
            const p2 = polarToXY(CENTER, CENTER, 199, angle);
            return (
              <line
                key={idx}
                x1={p1.x}
                y1={p1.y}
                x2={p2.x}
                y2={p2.y}
                stroke={isMajor ? "rgba(56, 232, 255, 0.45)" : "rgba(139, 157, 181, 0.25)"}
                strokeWidth={isMajor ? 1.2 : 0.8}
              />
            );
          })}

          {/* 6 Wide 60-degree Pie Sectors */}
          {RADIAL_SECTORS.map((sector) => {
            const centerDeg = -90 + sector.index * 60;
            const startDeg = centerDeg - 28.6;
            const endDeg = centerDeg + 28.6;
            const isActive = sector.index === activeIndex;
            const d = describeAnnularSector(CENTER, CENTER, 105, 186, startDeg, endDeg);

            return (
              <g
                key={sector.id}
                className="cursor-pointer transition-opacity duration-150"
                onMouseEnter={() => selectRadialSector(sector.index)}
                onClick={() => dispatchIntent({ type: "RADIAL_COMMIT", sectorIndex: sector.index })}
              >
                <path
                  d={d}
                  fill={isActive ? "url(#radial-sector-amber)" : "rgba(14, 26, 43, 0.56)"}
                  stroke={isActive ? COLORS.ARC_AMBER : "rgba(56, 232, 255, 0.26)"}
                  strokeWidth={isActive ? 2.1 : 1}
                  filter={isActive ? "url(#amber-sector-glow)" : undefined}
                />

                {/* Crisp inner hairline arc tick on active sector */}
                {isActive && (
                  <path
                    d={describeArc(CENTER, CENTER, 181, startDeg + 4, endDeg - 4, 1)}
                    fill="none"
                    stroke={COLORS.MIST_WHITE}
                    strokeWidth="1.2"
                    opacity={0.55}
                  />
                )}
              </g>
            );
          })}

          {/* Inner Continuous Rotary Dial Arc Ring */}
          <circle
            cx={CENTER}
            cy={CENTER}
            r={99}
            fill="rgba(8, 13, 24, 0.72)"
            stroke="rgba(56, 232, 255, 0.25)"
            strokeWidth="1"
          />

          {showDial && (
            <g>
              {/* Curved wrist-rotation guide arcs at top left & top right */}
              <path
                d={describeArc(CENTER, CENTER, 78, -142, -118, 1)}
                fill="none"
                stroke="rgba(240, 246, 252, 0.55)"
                strokeWidth="1.2"
                strokeLinecap="round"
              />
              <path
                d={describeArc(CENTER, CENTER, 78, -62, -38, 1)}
                fill="none"
                stroke="rgba(240, 246, 252, 0.55)"
                strokeWidth="1.2"
                strokeLinecap="round"
              />

              {/* Horseshoe continuous rotary dial tick gauge (0%..100%) */}
              {Array.from({ length: dialTickCount + 1 }).map((_, idx) => {
                const ratio = idx / dialTickCount;
                const angle = dialStartDeg - ratio * dialSweepDeg;
                const isLit = idx <= activeTickThreshold;
                const isMajor = idx % 5 === 0;
                const rIn = isMajor ? 74 : 78;
                const rOut = 87;
                const p1 = polarToXY(CENTER, CENTER, rIn, angle);
                const p2 = polarToXY(CENTER, CENTER, rOut, angle);

                let tickColor = "rgba(139, 157, 181, 0.26)";
                if (isLit) {
                  tickColor = ratio > 0.45 ? COLORS.ARC_AMBER : COLORS.STARK_CYAN;
                }

                return (
                  <line
                    key={idx}
                    x1={p1.x}
                    y1={p1.y}
                    x2={p2.x}
                    y2={p2.y}
                    stroke={tickColor}
                    strokeWidth={isMajor ? 2 : 1.3}
                    strokeLinecap="round"
                  />
                );
              })}
            </g>
          )}

          {/* Center Two-Node Luminous Pinch-Progress Reticle */}
          <circle
            cx={CENTER}
            cy={CENTER}
            r={54}
            fill="rgba(5, 8, 15, 0.78)"
            stroke="rgba(56, 232, 255, 0.26)"
            strokeWidth="1"
          />

          {/* Orthogonal tactical crosshairs */}
          <line
            x1={CENTER - 48}
            y1={CENTER}
            x2={CENTER + 48}
            y2={CENTER}
            stroke="rgba(56, 232, 255, 0.28)"
            strokeWidth="0.9"
          />
          <line
            x1={CENTER}
            y1={CENTER - 48}
            x2={CENTER}
            y2={CENTER + 48}
            stroke="rgba(56, 232, 255, 0.28)"
            strokeWidth="0.9"
          />

          {/* Outer cyan ring & inner amber ring */}
          <circle
            cx={CENTER}
            cy={CENTER}
            r={30}
            fill="none"
            stroke={COLORS.STARK_CYAN}
            strokeWidth="1.4"
            opacity={0.85}
          />
          <circle
            cx={CENTER}
            cy={CENTER}
            r={22}
            fill="none"
            stroke={COLORS.ARC_AMBER}
            strokeWidth="1.4"
            opacity={0.85}
          />

          {/* Live pinch commit progress arc */}
          <circle
            cx={CENTER}
            cy={CENTER}
            r={pinchRingR}
            fill="none"
            stroke={commitProgress > 0.65 ? COLORS.ARC_AMBER : COLORS.STARK_CYAN}
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeDasharray={pinchCircumference}
            strokeDashoffset={pinchDashOffset}
            transform={`rotate(-90 ${CENTER} ${CENTER})`}
          />

          {/* Connecting beam between two pinch nodes */}
          <line
            x1={CENTER - nodeDiag}
            y1={CENTER + nodeDiag}
            x2={CENTER + nodeDiag}
            y2={CENTER - nodeDiag}
            stroke={COLORS.MIST_WHITE}
            strokeWidth="1.4"
            opacity={0.8}
          />
          {/* Node 1 (bottom-left) */}
          <circle
            cx={CENTER - nodeDiag}
            cy={CENTER + nodeDiag}
            r={4.2}
            fill={COLORS.MIST_WHITE}
            stroke={COLORS.STARK_CYAN}
            strokeWidth="2"
          />
          {/* Node 2 (top-right) */}
          <circle
            cx={CENTER + nodeDiag}
            cy={CENTER - nodeDiag}
            r={4.2}
            fill={COLORS.MIST_WHITE}
            stroke={COLORS.ARC_AMBER}
            strokeWidth="2"
          />
          <circle cx={CENTER} cy={CENTER} r={2} fill={COLORS.STARK_CYAN} />
        </svg>

        {/* Sector Icons & Labels positioned cleanly inside each 60-deg wedge */}
        <div className="pointer-events-none absolute inset-0 z-20">
          {RADIAL_SECTORS.map((sector) => {
            const centerDeg = -90 + sector.index * 60;
            const pos = polarToXY(CENTER, CENTER, 145, centerDeg);
            const isActive = sector.index === activeIndex;
            const iconColor = isActive ? COLORS.MIST_WHITE : COLORS.STARK_CYAN;

            return (
              <div
                key={sector.id}
                className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center gap-1 text-center"
                style={{ left: `${pos.x}px`, top: `${pos.y}px` }}
              >
                <SectorIcon id={sector.id} color={iconColor} />
                <span
                  className="text-[10px] font-semibold tracking-[0.12em] uppercase leading-none"
                  style={{
                    color: isActive ? COLORS.MIST_WHITE : COLORS.SLATE_SECONDARY,
                    textShadow: isActive ? "0 0 10px rgba(255,176,32,0.7)" : undefined,
                  }}
                >
                  {sector.label}
                </span>
              </div>
            );
          })}
        </div>

        {/* Inner Dial Numeric Readout + Interactive +/- Wrist-Roll Controls */}
        {showDial ? (
          <div
            className="pointer-events-auto absolute left-1/2 -translate-x-1/2 z-30 flex items-center gap-2"
            style={{ top: `${CENTER - 84}px` }}
          >
            <button
              type="button"
              onClick={() => adjustDial(-6)}
              title="Rotate Wrist -45° (Decrease)"
              className="w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-mono text-[#8B9DB5] hover:text-[#38E8FF] bg-[#0A101D]/80 border border-[#38E8FF]/25 hover:border-[#38E8FF]/60 transition-colors"
            >
              −
            </button>

            <div className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#0A101D]/80 border border-[#FFB020]/35">
              <span className="text-sm font-bold tabular-nums text-[#F0F6FC]">
                {Math.round(currentDial)}%
              </span>
              {isZoomDial ? (
                <Maximize2 className="w-3.5 h-3.5 text-[#FFB020]" />
              ) : (
                <Volume2 className="w-3.5 h-3.5 text-[#38E8FF]" />
              )}
            </div>

            <button
              type="button"
              onClick={() => adjustDial(6)}
              title="Rotate Wrist +45° (Increase)"
              className="w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-mono text-[#8B9DB5] hover:text-[#FFB020] bg-[#0A101D]/80 border border-[#38E8FF]/25 hover:border-[#FFB020]/60 transition-colors"
            >
              +
            </button>
          </div>
        ) : (
          <div
            className="pointer-events-none absolute left-1/2 -translate-x-1/2 z-30 text-[9px] font-semibold tracking-[0.16em] uppercase text-[#38E8FF]/80"
            style={{ top: `${CENTER - 76}px` }}
          >
            {activeSector?.label ?? "RADIAL"}
          </div>
        )}

        {/* Center Reticle Click-to-Commit & Bottom Cancel Pill */}
        <button
          type="button"
          onClick={() =>
            dispatchIntent({
              type: "RADIAL_COMMIT",
              sectorIndex: activeSector?.index ?? -1,
            })
          }
          title={activeSector ? `Commit ${activeSector.label}` : "Commit Radial Selection"}
          className="pointer-events-auto absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-30 w-[86px] h-[86px] rounded-full bg-transparent hover:bg-[#38E8FF]/5 transition-colors"
        />

        <button
          type="button"
          onClick={() => dispatchIntent({ type: "RADIAL_CANCEL" })}
          title="Close Radial Menu (Esc)"
          className="pointer-events-auto absolute left-1/2 -translate-x-1/2 z-30 flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[9px] font-semibold tracking-[0.14em] uppercase text-[#8B9DB5] hover:text-[#F0F6FC] bg-[#0A101D]/85 border border-[#38E8FF]/25 hover:border-[#FF3B5C]/60 transition-colors"
          style={{ top: `${MENU_SIZE - 10}px` }}
        >
          <X className="w-2.5 h-2.5" />
          <span>ESC</span>
        </button>
      </div>
    </div>
  );
}
