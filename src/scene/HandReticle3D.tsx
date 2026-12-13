import React, { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Line } from "@react-three/drei";
import * as THREE from "three";
import { COLORS, SPATIAL_GEOMETRY } from "../core/tokens";
import { useSpatialStore } from "../spatial/uiStateMachine";

const RETICLE_Z = 0.9;
const ARC_SEGMENTS = 64;

function buildCirclePoints(radius: number, segments = 48): Array<[number, number, number]> {
  const pts: Array<[number, number, number]> = [];
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    pts.push([Math.cos(a) * radius, Math.sin(a) * radius, 0]);
  }
  return pts;
}

export const HandReticle3D: React.FC = () => {
  const uiState = useSpatialStore((s) => s.uiState);
  const inputCursor = useSpatialStore((s) => s.inputCursor);
  const telemetry = useSpatialStore((s) => s.telemetry);

  const { size } = useThree();

  const rootRef = useRef<THREE.Group>(null);
  const outerRingRef = useRef<THREE.Group>(null);
  const amberGroupRef = useRef<THREE.Group>(null);
  const centerDotRef = useRef<THREE.Mesh>(null);
  const edgeWarnMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const edgeWarnMeshRef = useRef<THREE.Mesh>(null);

  const initializedRef = useRef(false);

  const outerCirclePts = useMemo(() => buildCirclePoints(0.115, 56), []);
  const edgeCirclePts = useMemo(() => buildCirclePoints(0.155, 56), []);

  const crosshairs = useMemo(
    () =>
      [
        [
          [-0.145, 0, 0],
          [-0.095, 0, 0],
        ],
        [
          [0.095, 0, 0],
          [0.145, 0, 0],
        ],
        [
          [0, 0.095, 0],
          [0, 0.145, 0],
        ],
        [
          [0, -0.145, 0],
          [0, -0.095, 0],
        ],
      ] as Array<Array<[number, number, number]>>,
    []
  );

  // Zero-allocation contracting amber progress arc
  const progressArcObj = useMemo(() => {
    const positions = new Float32Array((ARC_SEGMENTS + 1) * 3);
    const radius = 0.088;
    for (let i = 0; i <= ARC_SEGMENTS; i++) {
      // Start at 12 o'clock and sweep clockwise
      const angle = Math.PI / 2 - (i / ARC_SEGMENTS) * Math.PI * 2;
      positions[i * 3] = Math.cos(angle) * radius;
      positions[i * 3 + 1] = Math.sin(angle) * radius;
      positions[i * 3 + 2] = 0.002;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.setDrawRange(0, 0);

    const mat = new THREE.LineBasicMaterial({
      color: COLORS.ARC_AMBER,
      transparent: true,
      opacity: 0.95,
    });

    return new THREE.Line(geo, mat);
  }, []);

  useEffect(() => {
    return () => {
      progressArcObj.geometry.dispose();
      (progressArcObj.material as THREE.Material).dispose();
    };
  }, [progressArcObj]);

  const cursorNorm =
    inputCursor.source === "hand" && telemetry?.cursorNorm
      ? telemetry.cursorNorm
      : inputCursor.active
        ? { x: inputCursor.x, y: inputCursor.y }
        : telemetry?.cursorNorm ?? null;

  const isVisible = uiState !== "SLEEP_DORMANT" && cursorNorm !== null;
  const commitProgress = Math.max(0, Math.min(1, telemetry?.commitProgress ?? 0));
  const edgeWarning = Boolean(telemetry?.edgeWarning);

  useFrame(({ clock }, delta) => {
    const root = rootRef.current;
    if (!root || !cursorNorm) return;

    const aspect = size.height > 0 ? size.width / size.height : 16 / 9;
    const dist = SPATIAL_GEOMETRY.CAMERA_Z - RETICLE_Z;
    const halfH = dist * Math.tan(((SPATIAL_GEOMETRY.CAMERA_FOV * Math.PI) / 180) * 0.5);
    const halfW = halfH * aspect;

    const targetX = (cursorNorm.x - 0.5) * 2 * halfW;
    const targetY = (0.5 - cursorNorm.y) * 2 * halfH;

    if (!initializedRef.current) {
      root.position.set(targetX, targetY, RETICLE_Z);
      initializedRef.current = true;
    } else {
      const alpha = 1 - Math.exp(-26 * Math.min(delta, 0.05));
      root.position.x = THREE.MathUtils.lerp(root.position.x, targetX, alpha);
      root.position.y = THREE.MathUtils.lerp(root.position.y, targetY, alpha);
    }

    const t = clock.getElapsedTime();

    if (outerRingRef.current) {
      outerRingRef.current.rotation.z = t * 0.28;
    }

    // Contracting amber pinch-progress arc
    if (amberGroupRef.current) {
      const contractScale = THREE.MathUtils.lerp(1.05, 0.42, commitProgress);
      amberGroupRef.current.scale.setScalar(contractScale);
      const drawCount = commitProgress > 0.02 ? Math.max(2, Math.round(commitProgress * (ARC_SEGMENTS + 1))) : 0;
      progressArcObj.geometry.setDrawRange(0, drawCount);
    }

    if (centerDotRef.current) {
      const mat = centerDotRef.current.material as THREE.MeshBasicMaterial;
      mat.color.set(commitProgress > 0.2 ? COLORS.ARC_AMBER : COLORS.STARK_CYAN);
      const dotScale = 1 + commitProgress * 0.6;
      centerDotRef.current.scale.setScalar(dotScale);
    }

    // Crimson edge-guard pulse
    if (edgeWarnMeshRef.current && edgeWarnMatRef.current) {
      if (edgeWarning) {
        const pulse = 0.5 + 0.5 * Math.sin(t * 9.0);
        edgeWarnMeshRef.current.scale.setScalar(1 + pulse * 0.16);
        edgeWarnMatRef.current.opacity = 0.35 + pulse * 0.55;
      } else {
        edgeWarnMatRef.current.opacity = 0;
      }
    }
  });

  if (!isVisible) return null;

  return (
    <group ref={rootRef} position={[0, 0, RETICLE_Z]}>
      {/* Outer cyan hairline ring & crosshairs */}
      <group ref={outerRingRef}>
        <Line
          points={outerCirclePts}
          color={edgeWarning ? COLORS.SIGNAL_CRIMSON : COLORS.STARK_CYAN}
          lineWidth={1.4}
          transparent
          opacity={0.78}
        />
        {crosshairs.map((pts, idx) => (
          <Line
            key={idx}
            points={pts}
            color={edgeWarning ? COLORS.SIGNAL_CRIMSON : COLORS.STARK_CYAN}
            lineWidth={1.6}
            transparent
            opacity={0.85}
          />
        ))}
      </group>

      {/* Contracting inner amber pinch-progress arc */}
      <group ref={amberGroupRef}>
        <primitive object={progressArcObj} />
      </group>

      {/* Center precision dot */}
      <mesh ref={centerDotRef} position={[0, 0, 0.003]}>
        <circleGeometry args={[0.014, 16]} />
        <meshBasicMaterial color={COLORS.STARK_CYAN} transparent opacity={0.95} />
      </mesh>

      {/* Crimson edge-guard warning pulse */}
      {edgeWarning && (
        <group>
          <Line
            points={edgeCirclePts}
            color={COLORS.SIGNAL_CRIMSON}
            lineWidth={2.2}
            transparent
            opacity={0.88}
          />
          <mesh ref={edgeWarnMeshRef} position={[0, 0, -0.002]}>
            <ringGeometry args={[0.135, 0.165, 48]} />
            <meshBasicMaterial
              ref={edgeWarnMatRef}
              color={COLORS.SIGNAL_CRIMSON}
              transparent
              opacity={0.6}
              side={THREE.DoubleSide}
            />
          </mesh>
        </group>
      )}
    </group>
  );
};
