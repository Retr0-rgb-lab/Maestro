import React, { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { Line } from "@react-three/drei";
import * as THREE from "three";
import { COLORS } from "../core/tokens";
import type { SpatialCard } from "../core/types";
import { useSpatialStore } from "../spatial/uiStateMachine";
import { getCardTexture } from "./cardTextureGenerator";

export interface SpatialCard3DProps {
  card: SpatialCard;
  width: number;
  height: number;
  targetPosition: [number, number, number];
  targetYawRad?: number;
  targetScale?: number;
  isFocused?: boolean;
  isDragging?: boolean;
  isStage?: boolean;
  enableBimanualScale?: boolean;
  dimmed?: boolean;
  interactive?: boolean;
  onSelect?: (cardId: string) => void;
}

function createRoundedRectShape(width: number, height: number, radius: number): THREE.Shape {
  const hw = width / 2;
  const hh = height / 2;
  const r = Math.min(radius, hw * 0.45, hh * 0.45);
  const shape = new THREE.Shape();

  shape.moveTo(-hw + r, -hh);
  shape.lineTo(hw - r, -hh);
  shape.quadraticCurveTo(hw, -hh, hw, -hh + r);
  shape.lineTo(hw, hh - r);
  shape.quadraticCurveTo(hw, hh, hw - r, hh);
  shape.lineTo(-hw + r, hh);
  shape.quadraticCurveTo(-hw, hh, -hw, hh - r);
  shape.lineTo(-hw, -hh + r);
  shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  return shape;
}

function createRoundedBorderPoints(
  width: number,
  height: number,
  radius: number,
  z = 0
): Array<[number, number, number]> {
  const shape = createRoundedRectShape(width, height, radius);
  const pts2d = shape.getPoints(48);
  const pts: Array<[number, number, number]> = pts2d.map((p) => [p.x, p.y, z]);
  if (pts.length > 0) {
    pts.push(pts[0]);
  }
  return pts;
}

export const SpatialCard3D: React.FC<SpatialCard3DProps> = ({
  card,
  width,
  height,
  targetPosition,
  targetYawRad = 0,
  targetScale = 1,
  isFocused = false,
  isDragging = false,
  isStage = false,
  enableBimanualScale = false,
  dimmed = false,
  interactive = true,
  onSelect,
}) => {
  const groupRef = useRef<THREE.Group>(null);
  const initializedRef = useRef(false);
  const [hovered, setHovered] = useState(false);

  const bimanualScale = useSpatialStore((s) => s.bimanualScale);
  const focusedCardId = useSpatialStore((s) => s.focusedCardId);
  const draggingCardId = useSpatialStore((s) => s.draggingCardId);
  const focusCard = useSpatialStore((s) => s.focusCard);
  const promoteCardToStage = useSpatialStore((s) => s.promoteCardToStage);

  const texture = useMemo(() => getCardTexture(card), [card]);

  const cornerRadius = useMemo(() => (22 / 768) * width, [width]);

  const backingGeo = useMemo(() => {
    const shape = createRoundedRectShape(width, height, cornerRadius);
    return new THREE.ShapeGeometry(shape, 12);
  }, [width, height, cornerRadius]);

  const rimPoints = useMemo(
    () => createRoundedBorderPoints(width + 0.012, height + 0.012, cornerRadius + 0.006, 0.005),
    [width, height, cornerRadius]
  );

  const outerHaloPoints = useMemo(
    () => createRoundedBorderPoints(width + 0.036, height + 0.036, cornerRadius + 0.016, 0.002),
    [width, height, cornerRadius]
  );

  const cornerTicks = useMemo(() => {
    const hw = width / 2 + 0.038;
    const hh = height / 2 + 0.038;
    const tick = Math.min(width, height) * 0.095;
    const z = 0.008;
    return [
      [
        [-hw, hh - tick, z],
        [-hw, hh, z],
        [-hw + tick, hh, z],
      ],
      [
        [hw - tick, hh, z],
        [hw, hh, z],
        [hw, hh - tick, z],
      ],
      [
        [-hw, -hh + tick, z],
        [-hw, -hh, z],
        [-hw + tick, -hh, z],
      ],
      [
        [hw - tick, -hh, z],
        [hw, -hh, z],
        [hw, -hh + tick, z],
      ],
    ] as Array<Array<[number, number, number]>>;
  }, [width, height]);

  useEffect(() => {
    return () => {
      backingGeo.dispose();
    };
  }, [backingGeo]);

  useEffect(() => {
    return () => {
      if (typeof document !== "undefined") {
        document.body.style.cursor = "auto";
      }
    };
  }, []);

  const activeHighlight = isFocused || isDragging || hovered;
  const rimColor = activeHighlight ? COLORS.ARC_AMBER : COLORS.STARK_CYAN;
  const effectiveScale =
    targetScale * (enableBimanualScale ? Math.max(0.65, Math.min(1.65, bimanualScale)) : 1);

  useFrame((_, delta) => {
    const group = groupRef.current;
    if (!group) return;

    if (!initializedRef.current) {
      group.position.set(targetPosition[0], targetPosition[1], targetPosition[2]);
      group.rotation.set(0, targetYawRad, 0);
      group.scale.setScalar(effectiveScale);
      initializedRef.current = true;
      return;
    }

    const dt = Math.min(delta, 0.05);
    const posLambda = isDragging ? 22 : isFocused ? 14 : 10;
    const rotLambda = isFocused ? 14 : 10;
    const scaleLambda = 12;

    const posAlpha = 1 - Math.exp(-posLambda * dt);
    const rotAlpha = 1 - Math.exp(-rotLambda * dt);
    const scaleAlpha = 1 - Math.exp(-scaleLambda * dt);

    group.position.x = THREE.MathUtils.lerp(group.position.x, targetPosition[0], posAlpha);
    group.position.y = THREE.MathUtils.lerp(group.position.y, targetPosition[1], posAlpha);
    group.position.z = THREE.MathUtils.lerp(group.position.z, targetPosition[2], posAlpha);
    group.rotation.y = THREE.MathUtils.lerp(group.rotation.y, targetYawRad, rotAlpha);

    const nextScale = THREE.MathUtils.lerp(group.scale.x, effectiveScale, scaleAlpha);
    group.scale.setScalar(nextScale);
  });

  const handlePointerOver = (e: ThreeEvent<PointerEvent>) => {
    if (!interactive) return;
    e.stopPropagation();
    setHovered(true);
    focusCard(card.id);
    if (typeof document !== "undefined") {
      document.body.style.cursor = "pointer";
    }
  };

  const handlePointerOut = (e: ThreeEvent<PointerEvent>) => {
    if (!interactive) return;
    e.stopPropagation();
    setHovered(false);
    if (focusedCardId === card.id && draggingCardId !== card.id) {
      focusCard(null);
    }
    if (typeof document !== "undefined") {
      document.body.style.cursor = "auto";
    }
  };

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    if (!interactive) return;
    e.stopPropagation();
    if (onSelect) {
      onSelect(card.id);
    } else {
      promoteCardToStage(card.id);
    }
  };

  const surfaceOpacity = dimmed ? 0.42 : 0.98;
  const backingOpacity = dimmed ? 0.35 : 0.88;

  return (
    <group ref={groupRef}>
      {/* Frosted dark-obsidian backing slab */}
      <mesh geometry={backingGeo} position={[0, 0, -0.01]}>
        <meshStandardMaterial
          color="#070E1B"
          roughness={0.35}
          metalness={0.18}
          transparent
          opacity={backingOpacity}
        />
      </mesh>

      {/* Crisp CanvasTexture UI face */}
      <mesh
        position={[0, 0, 0.002]}
        onPointerOver={handlePointerOver}
        onPointerOut={handlePointerOut}
        onClick={handleClick}
      >
        <planeGeometry args={[width, height]} />
        <meshBasicMaterial
          map={texture}
          transparent
          opacity={surfaceOpacity}
          toneMapped={false}
        />
      </mesh>

      {/* Hairline luminous specular rim */}
      <Line
        points={rimPoints}
        color={rimColor}
        lineWidth={activeHighlight ? 2.2 : isStage ? 1.5 : 1.15}
        transparent
        opacity={activeHighlight ? 0.96 : isStage ? 0.65 : dimmed ? 0.2 : 0.42}
      />

      {/* Soft outer amber glow halo when focused or dragging */}
      {activeHighlight && (
        <Line
          points={outerHaloPoints}
          color={COLORS.ARC_AMBER}
          lineWidth={3.5}
          transparent
          opacity={0.28}
        />
      )}

      {/* Corner tactical accent ticks */}
      {(activeHighlight || isStage) &&
        cornerTicks.map((pts, idx) => (
          <Line
            key={idx}
            points={pts}
            color={activeHighlight ? COLORS.ARC_AMBER : COLORS.STARK_CYAN}
            lineWidth={activeHighlight ? 2.1 : 1.7}
            transparent
            opacity={activeHighlight ? 0.95 : 0.72}
          />
        ))}
    </group>
  );
};
