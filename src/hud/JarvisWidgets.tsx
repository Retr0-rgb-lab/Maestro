import { useState } from "react";
import {
  Camera,
  CameraOff,
  Compass,
  Cpu,
  Focus,
  LayoutGrid,
  Sliders,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { WORKSPACES } from "../core/tokens";
import { useSpatialStore } from "../spatial/uiStateMachine";

export function JarvisWidgets() {
  const aiDrawerOpen = useSpatialStore((s) => s.aiDrawerOpen);
  const activeWorkspaceId = useSpatialStore((s) => s.activeWorkspaceId);
  const cards = useSpatialStore((s) => s.cards);
  const dialValue = useSpatialStore((s) => s.dialValue);
  const audioMuted = useSpatialStore((s) => s.audioMuted);
  const cameraActive = useSpatialStore((s) => s.cameraActive);

  const setAiDrawerOpen = useSpatialStore((s) => s.setAiDrawerOpen);
  const switchWorkspace = useSpatialStore((s) => s.switchWorkspace);
  const promoteCardToStage = useSpatialStore((s) => s.promoteCardToStage);
  const toggleOrbit = useSpatialStore((s) => s.toggleOrbit);
  const setDialValue = useSpatialStore((s) => s.setDialValue);
  const toggleAudioMuted = useSpatialStore((s) => s.toggleAudioMuted);
  const setCameraActive = useSpatialStore((s) => s.setCameraActive);
  const toggleFocusMode = useSpatialStore((s) => s.toggleFocusMode);

  const [sensitivity, setSensitivity] = useState<number>(1.0);
  const [assistantOutput, setAssistantOutput] = useState<string>(
    "AI Core online. Select a spatial directive or calibrate gesture response below.",
  );

  if (!aiDrawerOpen) {
    return null;
  }

  const workspaceCards = cards.filter((c) => c.workspaceId === activeWorkspaceId && !c.minimized);
  const stageCard = workspaceCards.find((c) => c.wing === "stage");
  const leftWings = workspaceCards.filter((c) => c.wing === "left");
  const rightWings = workspaceCards.filter((c) => c.wing === "right");
  const activeWorkspace = WORKSPACES.find((w) => w.id === activeWorkspaceId);

  const handleSummarizeWorkspace = () => {
    const stageTitle = stageCard?.title ?? "Empty Stage";
    const wingNames = [...leftWings, ...rightWings]
      .slice(0, 4)
      .map((c) => c.title)
      .join(", ");
    setAssistantOutput(
      `[${activeWorkspace?.label ?? activeWorkspaceId}] Stage: ${stageTitle}. ${workspaceCards.length} active cards (${wingNames || "no auxiliary wings"}).`,
    );
  };

  const handleArrangeStage = () => {
    const candidate = leftWings[0] ?? rightWings[0];
    if (candidate) {
      promoteCardToStage(candidate.id);
      setAssistantOutput(`Promoted "${candidate.title}" onto Center Stage and rebalanced wings.`);
    } else {
      toggleOrbit();
      setAssistantOutput("Expanded Orbit overview to balance spatial deck.");
    }
  };

  const handleSwitchResearch = () => {
    if (activeWorkspaceId === "research") {
      switchWorkspace("code-space");
      setAssistantOutput("Transitioned spatial rail to CODE SPACE.");
    } else {
      switchWorkspace("research");
      setAssistantOutput("Transitioned spatial rail to RESEARCH.");
    }
  };

  return (
    <div
      aria-label="JARVIS AI Core Drawer"
      className="fixed inset-0 z-30 pointer-events-none select-none"
    >
      <aside className="pointer-events-auto fixed right-5 top-20 w-80 maestro-glass rounded-2xl p-4 shadow-[0_20px_56px_rgba(5,8,15,0.82)] flex flex-col gap-3.5">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#38E8FF]/18 pb-2.5">
          <div className="flex items-center gap-2">
            <Cpu className="w-4 h-4 text-[#38E8FF]" />
            <span className="text-xs font-semibold tracking-[0.14em] uppercase text-[#F0F6FC]">
              JARVIS // AI Core
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 rounded-full text-[9px] font-semibold tracking-wider uppercase bg-[#38E8FF]/12 text-[#38E8FF] border border-[#38E8FF]/30">
              {activeWorkspace?.shortLabel ?? "STAGE"}
            </span>
            <button
              type="button"
              onClick={() => setAiDrawerOpen(false)}
              title="Close AI Core Drawer"
              className="p-1 rounded-full text-[#8B9DB5] hover:text-[#F0F6FC] hover:bg-white/[0.06] transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Contextual Assistant Feed */}
        <div className="rounded-xl bg-[#05080F]/65 border border-[#38E8FF]/15 p-3 text-xs leading-relaxed text-[#F0F6FC]/90">
          <div className="flex items-center gap-1.5 text-[10px] font-semibold tracking-[0.12em] uppercase text-[#FFB020] mb-1">
            <Sparkles className="w-3 h-3" />
            <span>Contextual Co-Pilot</span>
          </div>
          <p className="text-[11px] text-[#8B9DB5]">{assistantOutput}</p>
        </div>

        {/* Contextual Assistant Commands */}
        <div className="flex flex-col gap-1.5">
          <span className="text-[10px] font-semibold tracking-[0.14em] uppercase text-[#8B9DB5]">
            Spatial Directives
          </span>

          <button
            type="button"
            onClick={handleSummarizeWorkspace}
            className="flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium text-[#F0F6FC] bg-[#38E8FF]/10 hover:bg-[#38E8FF]/18 border border-[#38E8FF]/25 transition-colors"
          >
            <span className="flex items-center gap-2">
              <Sparkles className="w-3.5 h-3.5 text-[#38E8FF]" />
              <span>Summarize Workspace</span>
            </span>
            <span className="text-[10px] font-mono text-[#8B9DB5]">AI</span>
          </button>

          <button
            type="button"
            onClick={handleArrangeStage}
            className="flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium text-[#F0F6FC] bg-white/[0.04] hover:bg-[#FFB020]/15 border border-[#38E8FF]/18 hover:border-[#FFB020]/45 transition-colors"
          >
            <span className="flex items-center gap-2">
              <LayoutGrid className="w-3.5 h-3.5 text-[#FFB020]" />
              <span>Arrange Stage</span>
            </span>
            <span className="text-[10px] font-mono text-[#8B9DB5]">Z-RAIL</span>
          </button>

          <button
            type="button"
            onClick={handleSwitchResearch}
            className="flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium text-[#F0F6FC] bg-white/[0.04] hover:bg-[#38E8FF]/15 border border-[#38E8FF]/18 transition-colors"
          >
            <span className="flex items-center gap-2">
              <Compass className="w-3.5 h-3.5 text-[#38E8FF]" />
              <span>
                {activeWorkspaceId === "research" ? "Switch to Code Space" : "Switch to Research"}
              </span>
            </span>
            <span className="text-[10px] font-mono text-[#8B9DB5]">SPACE</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setAiDrawerOpen(false);
              toggleFocusMode();
            }}
            className="flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium text-[#F0F6FC] bg-white/[0.04] hover:bg-[#38E8FF]/15 border border-[#38E8FF]/18 transition-colors"
          >
            <span className="flex items-center gap-2">
              <Focus className="w-3.5 h-3.5 text-[#38E8FF]" />
              <span>Enter Focus Mode</span>
            </span>
            <span className="text-[10px] font-mono text-[#8B9DB5]">ESC</span>
          </button>
        </div>

        {/* Gesture Sensitivity & Audio Controls */}
        <div className="pt-2 border-t border-[#38E8FF]/15 space-y-3">
          <div className="flex items-center gap-1.5 text-[10px] font-semibold tracking-[0.14em] uppercase text-[#8B9DB5]">
            <Sliders className="w-3 h-3 text-[#38E8FF]" />
            <span>Gesture &amp; Audio Calibration</span>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-[#8B9DB5]">Gesture Sensitivity</span>
              <span className="font-mono tabular-nums text-[#38E8FF]">
                {sensitivity.toFixed(1)}×
              </span>
            </div>
            <input
              aria-label="Gesture Sensitivity"
              type="range"
              min={0.6}
              max={1.8}
              step={0.1}
              value={sensitivity}
              onChange={(e) => setSensitivity(Number(e.target.value))}
              className="w-full accent-[#38E8FF] h-1.5 cursor-pointer"
            />
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-[#8B9DB5]">Spatial Media Gain</span>
              <span className="font-mono tabular-nums text-[#FFB020]">
                {Math.round(dialValue.volume)}%
              </span>
            </div>
            <input
              aria-label="Spatial Media Gain"
              type="range"
              min={0}
              max={100}
              step={1}
              value={Math.round(dialValue.volume)}
              onChange={(e) => setDialValue(Number(e.target.value) - dialValue.volume)}
              className="w-full accent-[#FFB020] h-1.5 cursor-pointer"
            />
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              onClick={() => toggleAudioMuted()}
              className={`flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-[11px] font-medium border transition-colors ${
                audioMuted
                  ? "text-[#FF3B5C] bg-[#FF3B5C]/12 border-[#FF3B5C]/40"
                  : "text-[#38E8FF] bg-[#38E8FF]/10 border-[#38E8FF]/30"
              }`}
            >
              {audioMuted ? (
                <>
                  <VolumeX className="w-3.5 h-3.5" />
                  <span>Muted</span>
                </>
              ) : (
                <>
                  <Volume2 className="w-3.5 h-3.5" />
                  <span>Audio On</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setCameraActive(!cameraActive)}
              className={`flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-[11px] font-medium border transition-colors ${
                cameraActive
                  ? "text-[#38E8FF] bg-[#38E8FF]/10 border-[#38E8FF]/30"
                  : "text-[#8B9DB5] bg-white/[0.04] border-white/10"
              }`}
            >
              {cameraActive ? (
                <>
                  <Camera className="w-3.5 h-3.5" />
                  <span>Cam Active</span>
                </>
              ) : (
                <>
                  <CameraOff className="w-3.5 h-3.5" />
                  <span>Cam Off</span>
                </>
              )}
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
}
