import React, { useEffect, useMemo } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Line } from "@react-three/drei";
import * as THREE from "three";
import { COLORS, SPATIAL_GEOMETRY } from "../core/tokens";
import { useSpatialStore } from "../spatial/uiStateMachine";
import { HandReticle3D } from "./HandReticle3D";
import { OrbitOverview } from "./OrbitOverview";
import { PerspectiveWing } from "./PerspectiveWing";
import { StageCenter } from "./StageCenter";

const FLOOR_Y = -1.38;

const CameraRig: React.FC = () => {
  const inputCursor = useSpatialStore((s) => s.inputCursor);
  const uiState = useSpatialStore((s) => s.uiState);

  useFrame(({ camera }, delta) => {
    const allowParallax =
      uiState !== "PASS_THROUGH_FOCUS" &&
      uiState !== "SLEEP_DORMANT" &&
      inputCursor.active;

    const normX = allowParallax ? THREE.MathUtils.clamp(inputCursor.x - 0.5, -0.5, 0.5) : 0;
    const normY = allowParallax ? THREE.MathUtils.clamp(inputCursor.y - 0.5, -0.5, 0.5) : 0;

    // Clamped subtle parallax sway to prevent motion sickness
    const targetX = normX * 0.24;
    const targetY = -normY * 0.14;
    const alpha = 1 - Math.exp(-5.5 * Math.min(delta, 0.05));

    camera.position.x = THREE.MathUtils.lerp(camera.position.x, targetX, alpha);
    camera.position.y = THREE.MathUtils.lerp(camera.position.y, targetY, alpha);
    camera.position.z = SPATIAL_GEOMETRY.CAMERA_Z;
    camera.lookAt(0, 0, 0);
  });

  return null;
};

interface PerspectiveFloorGridProps {
  dimmed: boolean;
}

const PerspectiveFloorGrid: React.FC<PerspectiveFloorGridProps> = ({ dimmed }) => {
  const gridGeometry = useMemo(() => {
    const pts: number[] = [];
    const halfWidth = 10;
    const minZ = -10;
    const maxZ = 4.5;
    const step = 0.65;

    for (let x = -halfWidth; x <= halfWidth; x += step) {
      pts.push(x, 0, minZ, x, 0, maxZ);
    }
    for (let z = minZ; z <= maxZ; z += step) {
      pts.push(-halfWidth, 0, z, halfWidth, 0, z);
    }

    // Center runway calibration ticks
    for (let z = -6; z <= 3.5; z += 0.325) {
      pts.push(-0.08, 0.002, z, 0.08, 0.002, z);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    return geo;
  }, []);

  useEffect(() => {
    return () => {
      gridGeometry.dispose();
    };
  }, [gridGeometry]);

  return (
    <group position={[0, FLOOR_Y, 0]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, -2]}>
        <planeGeometry args={[28, 24]} />
        <meshBasicMaterial
          color={COLORS.OBSIDIAN_DEEP}
          transparent
          opacity={dimmed ? 0.35 : 0.72}
        />
      </mesh>
      <lineSegments geometry={gridGeometry}>
        <lineBasicMaterial
          color={COLORS.STARK_CYAN}
          transparent
          opacity={dimmed ? 0.05 : 0.14}
        />
      </lineSegments>
    </group>
  );
};

const PassThroughFocusFrame: React.FC = () => {
  const brackets = useMemo(() => {
    const hw = 2.65;
    const hh = 1.48;
    const len = 0.24;
    return [
      [
        [-hw, hh - len, 0],
        [-hw, hh, 0],
        [-hw + len, hh, 0],
      ],
      [
        [hw - len, hh, 0],
        [hw, hh, 0],
        [hw, hh - len, 0],
      ],
      [
        [-hw, -hh + len, 0],
        [-hw, -hh, 0],
        [-hw + len, -hh, 0],
      ],
      [
        [hw - len, -hh, 0],
        [hw, -hh, 0],
        [hw, -hh + len, 0],
      ],
    ] as Array<Array<[number, number, number]>>;
  }, []);

  return (
    <group>
      {brackets.map((pts, idx) => (
        <Line
          key={idx}
          points={pts}
          color={COLORS.STARK_CYAN}
          lineWidth={1.3}
          transparent
          opacity={0.42}
        />
      ))}
      {/* Ultra-slim wing collapse indicator slivers */}
      <Line
        points={[
          [-3.45, -0.75, -0.2],
          [-3.45, 0.75, -0.2],
        ]}
        color={COLORS.STARK_CYAN}
        lineWidth={2}
        transparent
        opacity={0.22}
      />
      <Line
        points={[
          [3.45, -0.75, -0.2],
          [3.45, 0.75, -0.2],
        ]}
        color={COLORS.STARK_CYAN}
        lineWidth={2}
        transparent
        opacity={0.22}
      />
    </group>
  );
};

const SpatialSceneContent: React.FC = () => {
  const uiState = useSpatialStore((s) => s.uiState);

  const isPassThrough = uiState === "PASS_THROUGH_FOCUS";
  const isDormant = uiState === "SLEEP_DORMANT";
  const isOrbit = uiState === "ORBIT_OVERVIEW";
  const showStageAndWings = !isPassThrough && !isDormant && !isOrbit;

  return (
    <>
      <color attach="background" args={[COLORS.OBSIDIAN_VOID]} />
      <fog attach="fog" args={[COLORS.OBSIDIAN_VOID, 6.2, 16.5]} />

      {/* Deep obsidian ambient + Stark cyan/amber rim lighting */}
      <ambientLight intensity={isPassThrough ? 0.25 : 0.55} color="#B8D4F5" />
      <directionalLight
        position={[0, 4, 6]}
        intensity={isPassThrough ? 0.2 : 0.75}
        color="#E2F1FF"
      />
      <pointLight
        position={[-4.2, 1.4, 2.2]}
        intensity={isPassThrough ? 0.15 : 0.85}
        distance={12}
        color={COLORS.STARK_CYAN}
      />
      <pointLight
        position={[4.2, 1.4, 2.2]}
        intensity={isPassThrough ? 0.1 : 0.65}
        distance={12}
        color={COLORS.ARC_AMBER}
      />

      <CameraRig />
      <PerspectiveFloorGrid dimmed={isPassThrough || isDormant} />

      {showStageAndWings && (
        <group>
          <StageCenter />
          <PerspectiveWing side="left" />
          <PerspectiveWing side="right" />
        </group>
      )}

      {isOrbit && <OrbitOverview />}

      {isPassThrough && <PassThroughFocusFrame />}

      <HandReticle3D />
    </>
  );
};

export const SpatialCanvas: React.FC = () => {
  return (
    <div className="relative h-full w-full overflow-hidden bg-[#05080F]">
      <Canvas
        camera={{
          fov: SPATIAL_GEOMETRY.CAMERA_FOV,
          position: [0, 0, SPATIAL_GEOMETRY.CAMERA_Z],
          near: 0.1,
          far: 40,
        }}
        dpr={[1, 2]}
        gl={{
          antialias: true,
          powerPreference: "high-performance",
        }}
      >
        <SpatialSceneContent />
      </Canvas>
    </div>
  );
};
