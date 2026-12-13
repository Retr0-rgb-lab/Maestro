import { useEffect, useRef, useState } from "react";
import { GestureEngine } from "./gesture/gestureEngine";
import { VisionPipeline, type VisionStatus } from "./gesture/visionPipeline";
import { FocusOverlayHUD } from "./hud/FocusOverlayHUD";
import { HorizonArcHUD } from "./hud/HorizonArcHUD";
import { JarvisWidgets } from "./hud/JarvisWidgets";
import { RadialMenuHUD } from "./hud/RadialMenuHUD";
import { StrikeZoneHUD } from "./hud/StrikeZoneHUD";
import { SpatialCanvas } from "./scene/SpatialCanvas";
import { attachInputArbitrator } from "./spatial/inputArbitrator";
import { useSpatialStore, type VisionStatus as StoreVisionStatus } from "./spatial/uiStateMachine";

function mapPipelineStatus(status: VisionStatus): StoreVisionStatus {
  switch (status) {
    case "idle":
      return "idle";
    case "initializing":
      return "initializing";
    case "running":
      return "ready";
    case "no-camera":
    case "permission-denied":
    case "model-error":
      return "error";
  }
}

export function App() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const engineRef = useRef<GestureEngine | null>(null);
  const pipelineRef = useRef<VisionPipeline | null>(null);
  const [fallbackReason, setFallbackReason] = useState<VisionStatus | null>(null);

  const cameraActive = useSpatialStore((s) => s.cameraActive);
  const uiState = useSpatialStore((s) => s.uiState);
  const visionStatus = useSpatialStore((s) => s.visionStatus);

  // Bind maestroBus <-> UI state machine & attach mouse/keyboard hybrid arbitrator
  useEffect(() => {
    const store = useSpatialStore.getState();
    const unbindBus = store.bindEventBus();

    const engine = new GestureEngine({ emitToBus: true });
    const pipeline = new VisionPipeline({ engine });
    engineRef.current = engine;
    pipelineRef.current = pipeline;

    const unsubStatus = pipeline.onStatusChange((status) => {
      const mapped = mapPipelineStatus(status);
      const current = useSpatialStore.getState();
      current.setVisionStatus(mapped);
      if (status === "no-camera" || status === "permission-denied" || status === "model-error") {
        setFallbackReason(status);
        current.setCameraActive(false);
      } else {
        setFallbackReason(null);
      }
    });

    const detachInput = attachInputArbitrator(
      () => engine.feedMouseOverride(),
      () => engine.wakeFromMouse(),
    );

    return () => {
      detachInput();
      unsubStatus();
      pipeline.stop();
      unbindBus();
    };
  }, []);

  // Start / stop webcam + GPU MediaPipe inference when cameraActive toggles
  useEffect(() => {
    const pipeline = pipelineRef.current;
    if (!pipeline) return;

    if (cameraActive) {
      void pipeline.start(videoRef.current ?? undefined);
    } else {
      pipeline.stop();
      const current = useSpatialStore.getState();
      if (current.visionStatus === "ready" || current.visionStatus === "initializing") {
        current.setVisionStatus("idle");
      }
    }
  }, [cameraActive]);

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#05080F] text-[#F0F6FC]">
      <video ref={videoRef} playsInline muted className="hidden" aria-hidden="true" />

      {/* 3D Linear Perspective Stage, Wings, Orbit Overview & Magnetic Reticle */}
      <SpatialCanvas />

      {/* Foreground HUD Overlays (pointer-events-none root containers) */}
      <HorizonArcHUD />
      <FocusOverlayHUD />
      <RadialMenuHUD />
      <JarvisWidgets />
      <StrikeZoneHUD />

      {/* Dormant Sleep Overlay Prompt */}
      {uiState === "SLEEP_DORMANT" && (
        <div className="pointer-events-none fixed inset-0 z-30 flex items-center justify-center">
          <div className="pointer-events-auto maestro-glass rounded-full px-6 py-3 flex items-center gap-3 text-xs tracking-wider text-[#8B9DB5]">
            <span className="h-2 w-2 rounded-full bg-[#38E8FF] animate-pulse" />
            <span>DORMANT · MOVE MOUSE, PRESS ANY KEY, OR HOLD OPEN PALM TO WAKE</span>
            <button
              type="button"
              onClick={() => useSpatialStore.getState().dispatchIntent({ type: "WAKE_SHELL" })}
              className="rounded-full border border-[#38E8FF]/40 bg-[#38E8FF]/15 px-3 py-1 text-[#38E8FF] hover:bg-[#38E8FF]/25 transition"
            >
              WAKE STAGE
            </button>
          </div>
        </div>
      )}

      {/* Non-blocking camera fallback notice */}
      {visionStatus === "error" && (
        <div className="pointer-events-none fixed top-20 right-6 z-40">
          <div className="maestro-glass rounded-xl px-3.5 py-2 text-[11px] text-[#8B9DB5] border-[#FFB020]/40">
            <span className="text-[#FFB020] font-medium">CAMERA FALLBACK:</span>{" "}
            {fallbackReason === "permission-denied"
              ? "Permission denied — using Mouse/Keyboard & Simulator"
              : fallbackReason === "no-camera"
                ? "No webcam detected — using Mouse/Keyboard & Simulator"
                : "Vision GPU init unavailable — using Mouse/Keyboard & Simulator"}
          </div>
        </div>
      )}
    </main>
  );
}

export default App;
