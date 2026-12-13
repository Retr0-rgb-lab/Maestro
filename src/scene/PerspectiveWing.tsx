import React, { useMemo } from "react";
import { SPATIAL_GEOMETRY } from "../core/tokens";
import { useSpatialStore } from "../spatial/uiStateMachine";
import { SpatialCard3D } from "./SpatialCard3D";

export interface PerspectiveWingProps {
  side: "left" | "right";
}

function degToRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function getWingSlotOffset(
  side: "left" | "right",
  index: number,
  total: number
): { x: number; y: number } {
  const dir = side === "left" ? -1 : 1;

  if (total <= 1) {
    return { x: dir * 2.48, y: 0.08 };
  }

  if (total === 2) {
    return {
      x: dir * 2.48,
      y: index === 0 ? 0.52 : -0.48,
    };
  }

  // 3+ cards: staggered 2-lane perspective rail matching Stage & Wings layout
  switch (index) {
    case 0:
      return { x: dir * 2.46, y: 0.56 };
    case 1:
      return { x: dir * 3.22, y: 0.06 };
    case 2:
      return { x: dir * 2.46, y: -0.48 };
    default: {
      const extra = index - 3;
      return {
        x: dir * (3.22 + extra * 0.48),
        y: -0.46 + (extra % 2) * 0.54,
      };
    }
  }
}

export const PerspectiveWing: React.FC<PerspectiveWingProps> = ({ side }) => {
  const activeWorkspaceId = useSpatialStore((s) => s.activeWorkspaceId);
  const cards = useSpatialStore((s) => s.cards);
  const focusedCardId = useSpatialStore((s) => s.focusedCardId);
  const draggingCardId = useSpatialStore((s) => s.draggingCardId);
  const dragOffset = useSpatialStore((s) => s.dragOffset);

  const wingCards = useMemo(
    () =>
      cards.filter(
        (c) => c.wing === side && c.workspaceId === activeWorkspaceId && !c.minimized
      ),
    [cards, side, activeWorkspaceId]
  );

  const baseYawDeg =
    side === "left"
      ? SPATIAL_GEOMETRY.LEFT_WING_YAW_DEG
      : SPATIAL_GEOMETRY.RIGHT_WING_YAW_DEG;
  const focusYawDeg =
    side === "left"
      ? SPATIAL_GEOMETRY.FOCUS_YAW_DEG
      : -SPATIAL_GEOMETRY.FOCUS_YAW_DEG;

  return (
    <group>
      {wingCards.map((card, index) => {
        const isFocused = focusedCardId === card.id;
        const isDragging = draggingCardId === card.id;
        const { x: baseX, y: baseY } = getWingSlotOffset(side, index, wingCards.length);

        // Step back by -0.35m per card starting at Z = -0.35
        let z = -0.35 - index * 0.35;
        let x = baseX;
        let y = baseY;
        let yawDeg: number = baseYawDeg;

        if (isDragging) {
          x += (dragOffset?.x ?? 0) * 5.0;
          y -= (dragOffset?.y ?? 0) * 3.2;
          z = 0.28;
          yawDeg = 0;
        } else if (isFocused) {
          z += SPATIAL_GEOMETRY.FOCUS_Z_LIFT;
          yawDeg = focusYawDeg;
        }

        // Strict <= 22 deg invariant
        const clampedYawDeg = Math.max(-22, Math.min(22, yawDeg));

        return (
          <SpatialCard3D
            key={card.id}
            card={card}
            width={SPATIAL_GEOMETRY.WING_CARD_WIDTH}
            height={SPATIAL_GEOMETRY.WING_CARD_HEIGHT}
            targetPosition={[x, y, z]}
            targetYawRad={degToRad(clampedYawDeg)}
            targetScale={isDragging ? 1.08 : isFocused ? 1.07 : 1}
            isFocused={isFocused}
            isDragging={isDragging}
            enableBimanualScale={isFocused || isDragging}
          />
        );
      })}
    </group>
  );
};
