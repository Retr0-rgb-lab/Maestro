import React, { useMemo } from "react";
import { Html, Line } from "@react-three/drei";
import { Camera, Compass, Layout, Maximize2, Orbit, Sparkles } from "lucide-react";
import { COLORS, SPATIAL_GEOMETRY } from "../core/tokens";
import { useSpatialStore } from "../spatial/uiStateMachine";
import { SpatialCard3D } from "./SpatialCard3D";

const STAGE_Y_OFFSET = 0.06;

export const StageCenter: React.FC = () => {
  const uiState = useSpatialStore((s) => s.uiState);
  const activeWorkspaceId = useSpatialStore((s) => s.activeWorkspaceId);
  const cards = useSpatialStore((s) => s.cards);
  const focusedCardId = useSpatialStore((s) => s.focusedCardId);
  const draggingCardId = useSpatialStore((s) => s.draggingCardId);
  const cameraActive = useSpatialStore((s) => s.cameraActive);
  const aiDrawerOpen = useSpatialStore((s) => s.aiDrawerOpen);

  const toggleOrbit = useSpatialStore((s) => s.toggleOrbit);
  const openRadial = useSpatialStore((s) => s.openRadial);
  const toggleFocusMode = useSpatialStore((s) => s.toggleFocusMode);
  const setCameraActive = useSpatialStore((s) => s.setCameraActive);
  const setAiDrawerOpen = useSpatialStore((s) => s.setAiDrawerOpen);
  const dispatchIntent = useSpatialStore((s) => s.dispatchIntent);

  const stageCard = useMemo(() => {
    const visible = cards.filter((c) => !c.minimized);
    return (
      visible.find((c) => c.wing === "stage" && c.workspaceId === activeWorkspaceId) ??
      visible.find((c) => c.wing === "stage") ??
      visible[0] ??
      null
    );
  }, [cards, activeWorkspaceId]);

  const stageBrackets = useMemo(() => {
    const hw = SPATIAL_GEOMETRY.STAGE_WIDTH / 2 + 0.1;
    const hh = SPATIAL_GEOMETRY.STAGE_HEIGHT / 2 + 0.1;
    const len = 0.22;
    const z = 0.015;
    return [
      [
        [-hw, hh - len, z],
        [-hw, hh, z],
        [-hw + len, hh, z],
      ],
      [
        [hw - len, hh, z],
        [hw, hh, z],
        [hw, hh - len, z],
      ],
      [
        [-hw, -hh + len, z],
        [-hw, -hh, z],
        [-hw + len, -hh, z],
      ],
      [
        [hw - len, -hh, z],
        [hw, -hh, z],
        [hw, -hh + len, z],
      ],
    ] as Array<Array<[number, number, number]>>;
  }, []);

  const ghostZonePoints = useMemo(() => {
    const hw = SPATIAL_GEOMETRY.STAGE_WIDTH / 2 + 0.04;
    const hh = SPATIAL_GEOMETRY.STAGE_HEIGHT / 2 + 0.04;
    const z = 0.035;
    return [
      [-hw, hh, z],
      [hw, hh, z],
      [hw, -hh, z],
      [-hw, -hh, z],
      [-hw, hh, z],
    ] as Array<[number, number, number]>;
  }, []);

  const isDragStage = uiState === "CARD_DRAG_STAGE";

  const handleStageClick = () => {
    if (uiState === "ORBIT_OVERVIEW") {
      toggleOrbit();
    } else if (uiState === "PASS_THROUGH_FOCUS") {
      toggleFocusMode();
    } else {
      dispatchIntent({ type: "WAKE_SHELL" });
    }
  };

  const ornamentButtons = [
    {
      id: "stage",
      label: "Stage",
      icon: Layout,
      active: uiState === "STAGE_SHELL" || uiState === "CARD_DRAG_STAGE",
      onClick: handleStageClick,
    },
    {
      id: "orbit",
      label: "Orbit",
      icon: Orbit,
      active: uiState === "ORBIT_OVERVIEW",
      onClick: () => toggleOrbit(),
    },
    {
      id: "radial",
      label: "Radial",
      icon: Compass,
      active: uiState === "RADIAL_COMMAND" || uiState === "WIDGET_DIAL",
      onClick: () => openRadial(0.5, 0.5, false),
    },
    {
      id: "focus",
      label: "Focus",
      icon: Maximize2,
      active: uiState === "PASS_THROUGH_FOCUS",
      onClick: () => toggleFocusMode(),
    },
    {
      id: "ai-core",
      label: "AI Core",
      icon: Sparkles,
      active: aiDrawerOpen,
      onClick: () => setAiDrawerOpen(!aiDrawerOpen),
    },
    {
      id: "camera",
      label: "Camera",
      icon: Camera,
      active: cameraActive,
      onClick: () => setCameraActive(!cameraActive),
    },
  ];

  return (
    <group position={[0, STAGE_Y_OFFSET, 0]}>
      {/* Central Stage Card (Z = 0, Yaw = 0°) */}
      {stageCard && (
        <SpatialCard3D
          card={stageCard}
          width={SPATIAL_GEOMETRY.STAGE_WIDTH}
          height={SPATIAL_GEOMETRY.STAGE_HEIGHT}
          targetPosition={[0, 0, isDragStage ? -0.06 : 0]}
          targetYawRad={0}
          targetScale={isDragStage ? 0.96 : 1}
          isStage
          enableBimanualScale
          isFocused={focusedCardId === stageCard.id}
          isDragging={draggingCardId === stageCard.id}
          dimmed={isDragStage}
          interactive={!isDragStage}
        />
      )}

      {/* Delicate Stark Ice Cyan L-shaped outer corner brackets */}
      {stageBrackets.map((pts, idx) => (
        <Line
          key={idx}
          points={pts}
          color={isDragStage ? COLORS.ARC_AMBER : COLORS.STARK_CYAN}
          lineWidth={isDragStage ? 2.2 : 1.75}
          transparent
          opacity={isDragStage ? 0.92 : 0.72}
        />
      ))}

      {/* Amber dashed Ghost Drop Zone overlay during CARD_DRAG_STAGE */}
      {isDragStage && (
        <group>
          <mesh position={[0, 0, 0.025]}>
            <planeGeometry
              args={[SPATIAL_GEOMETRY.STAGE_WIDTH + 0.06, SPATIAL_GEOMETRY.STAGE_HEIGHT + 0.06]}
            />
            <meshBasicMaterial color={COLORS.ARC_AMBER} transparent opacity={0.1} />
          </mesh>
          <Line
            points={ghostZonePoints}
            color={COLORS.ARC_AMBER}
            lineWidth={2.4}
            dashed
            dashSize={0.14}
            gapSize={0.08}
            transparent
            opacity={0.95}
          />
          <Html center position={[0, 0, 0.06]} zIndexRange={[25, 0]}>
            <div
              onPointerDown={(e) => e.stopPropagation()}
              className="pointer-events-none select-none rounded-full border border-[#FFB020]/75 bg-[#181612]/85 px-5 py-2 text-xs font-semibold tracking-[0.18em] text-[#FFB020] shadow-[0_0_24px_rgba(255,176,32,0.28)] backdrop-blur-md"
            >
              DROP TO STAGE
            </div>
          </Html>
        </group>
      )}

      {/* Floating visionOS-style Ornament Bar (Z = +0.15) */}
      <Html
        center
        position={[0, -SPATIAL_GEOMETRY.STAGE_HEIGHT / 2 - 0.14, SPATIAL_GEOMETRY.ORNAMENT_Z]}
        distanceFactor={5.25}
        zIndexRange={[30, 0]}
      >
        <div
          role="toolbar"
          aria-label="Stage Ornament Bar"
          onPointerDown={(e) => e.stopPropagation()}
          onPointerUp={(e) => e.stopPropagation()}
          onPointerMove={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className="maestro-glass flex items-center gap-2 rounded-2xl px-3 py-2 shadow-[0_14px_40px_rgba(0,0,0,0.55)]"
        >
          {ornamentButtons.map((btn) => {
            const Icon = btn.icon;
            return (
              <button
                key={btn.id}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  btn.onClick();
                }}
                className={[
                  "group flex min-w-[64px] h-[52px] flex-col items-center justify-center gap-1 rounded-xl px-2.5 transition-all duration-150 select-none cursor-pointer",
                  btn.active
                    ? "border border-[#38E8FF]/65 bg-[#38E8FF]/18 text-[#F0F6FC] shadow-[0_0_16px_rgba(56,232,255,0.25)]"
                    : "border border-transparent bg-white/[0.03] text-[#8B9DB5] hover:border-[#38E8FF]/35 hover:bg-[#38E8FF]/10 hover:text-[#F0F6FC]",
                ].join(" ")}
              >
                <Icon
                  className={[
                    "h-4 w-4 transition-transform duration-150 group-hover:scale-110",
                    btn.active ? "text-[#38E8FF]" : "text-current",
                  ].join(" ")}
                />
                <span className="text-[10px] font-medium tracking-wide">{btn.label}</span>
              </button>
            );
          })}
        </div>
      </Html>
    </group>
  );
};
