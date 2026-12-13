import React, { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Line } from "@react-three/drei";
import * as THREE from "three";
import { COLORS, SPATIAL_GEOMETRY } from "../core/tokens";
import { getOrbitDeckCards } from "../spatial/demoWorkspaces";
import { useSpatialStore } from "../spatial/uiStateMachine";
import { SpatialCard3D } from "./SpatialCard3D";

const MAX_ARC_HALF_SPAN = 3;
const STEP_RAD = 0.205; // ~11.75 deg per slot -> 7 visible cards span ~±35.2 deg inside 44 deg FOV

function buildArcPoints(
  radius: number,
  startAngle: number,
  endAngle: number,
  y: number,
  zCenter: number,
  segments = 48
): Array<[number, number, number]> {
  const pts: Array<[number, number, number]> = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const a = THREE.MathUtils.lerp(startAngle, endAngle, t);
    pts.push([radius * Math.sin(a), y, zCenter - radius * Math.cos(a)]);
  }
  return pts;
}

export const OrbitOverview: React.FC = () => {
  const cards = useSpatialStore((s) => s.cards);
  const activeWorkspaceId = useSpatialStore((s) => s.activeWorkspaceId);
  const orbitIndex = useSpatialStore((s) => s.orbitIndex);
  const orbitRotateY = useSpatialStore((s) => s.orbitRotateY);
  const promoteCardToStage = useSpatialStore((s) => s.promoteCardToStage);

  const pulseGroupRef = useRef<THREE.Group>(null);

  const deck = useMemo(
    () => getOrbitDeckCards(cards, activeWorkspaceId),
    [cards, activeWorkspaceId]
  );

  const floorRings = useMemo(() => {
    const R = SPATIAL_GEOMETRY.ORBIT_RADIUS;
    return [
      buildArcPoints(R * 0.92, -0.78, 0.78, -1.16, R, 64),
      buildArcPoints(R * 1.0, -0.82, 0.82, -1.18, R, 64),
      buildArcPoints(R * 1.08, -0.86, 0.86, -1.2, R, 64),
    ];
  }, []);

  const spreadTrails = useMemo(() => {
    const leftTrail: Array<[number, number, number]> = [];
    const rightTrail: Array<[number, number, number]> = [];
    const steps = 28;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = 0.28 + t * 2.15;
      const y = -1.06 + Math.pow(t, 1.5) * 0.42;
      const z = 0.95 - t * 0.55;
      rightTrail.push([x, y, z]);
      leftTrail.push([-x, y, z]);
    }
    return { leftTrail, rightTrail };
  }, []);

  useFrame(({ clock }) => {
    if (!pulseGroupRef.current) return;
    const t = clock.getElapsedTime();
    pulseGroupRef.current.position.y = Math.sin(t * 1.8) * 0.015;
  });

  const count = deck.length;
  if (count === 0) return null;

  const R = SPATIAL_GEOMETRY.ORBIT_RADIUS;
  const clampedCenter = THREE.MathUtils.clamp(orbitIndex, 0, count - 1);

  return (
    <group>
      {/* Up to 7 visible workspace cards along concave cylindrical arc */}
      {deck.map((card, i) => {
        const rel = i - clampedCenter;
        if (Math.abs(rel) > MAX_ARC_HALF_SPAN) {
          return null;
        }

        const theta = rel * STEP_RAD + THREE.MathUtils.clamp(orbitRotateY * 0.08, -0.1, 0.1);
        const x = R * Math.sin(theta);
        const z = R - R * Math.cos(theta);
        const y = 0.02 + Math.min(0.08, Math.abs(rel) * 0.015);
        const yawRad = -theta;

        const isCenter = Math.abs(rel) < 0.45;
        const scale = isCenter ? 1.36 : Math.max(0.84, 0.98 - Math.abs(rel) * 0.045);

        return (
          <SpatialCard3D
            key={card.id}
            card={card}
            width={1.16}
            height={0.76}
            targetPosition={[x, y, z]}
            targetYawRad={yawRad}
            targetScale={scale}
            isFocused={isCenter}
            isStage={isCenter}
            enableBimanualScale={isCenter}
            dimmed={Math.abs(rel) >= 2.6}
            onSelect={(id) => promoteCardToStage(id)}
          />
        );
      })}

      {/* Concentric orbital floor arcs */}
      <group>
        {floorRings.map((pts, idx) => (
          <Line
            key={idx}
            points={pts}
            color={idx === 1 ? COLORS.STARK_CYAN : COLORS.STARK_CYAN_DIM}
            lineWidth={idx === 1 ? 1.6 : 1.0}
            transparent
            opacity={idx === 1 ? 0.38 : 0.18}
          />
        ))}
      </group>

      {/* Dual-hand spread light-trail arc underneath */}
      <group ref={pulseGroupRef}>
        <Line
          points={spreadTrails.leftTrail}
          color={COLORS.STARK_CYAN}
          lineWidth={2.4}
          transparent
          opacity={0.62}
        />
        <Line
          points={spreadTrails.rightTrail}
          color={COLORS.STARK_CYAN}
          lineWidth={2.4}
          transparent
          opacity={0.62}
        />
        <Line
          points={[
            [-0.22, -1.06, 0.95],
            [0.22, -1.06, 0.95],
          ]}
          color={COLORS.ARC_AMBER}
          lineWidth={1.6}
          dashed
          dashSize={0.05}
          gapSize={0.04}
          transparent
          opacity={0.55}
        />
      </group>
    </group>
  );
};
