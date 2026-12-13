import { beforeEach, describe, expect, it } from "vitest";
import { getWorkspaceCards } from "../demoWorkspaces";
import { isMuted } from "../spatialAudio";
import { useSpatialStore } from "../uiStateMachine";

describe("uiStateMachine.ts (8-state UI Scene FSM)", () => {
  beforeEach(() => {
    useSpatialStore.getState().resetDemo();
  });

  it("starts in STAGE_SHELL with rich demo workspaces", () => {
    const state = useSpatialStore.getState();
    expect(state.uiState).toBe("STAGE_SHELL");
    expect(state.activeWorkspaceId).toBe("code-space");

    const codeCards = getWorkspaceCards(state.cards, "code-space");
    expect(codeCards.stage?.title).toBe("Maestro Spatial IDE");
    expect(codeCards.left).toHaveLength(4);
    expect(codeCards.right).toHaveLength(3);

    state.switchWorkspace("design-lab");
    const designCards = getWorkspaceCards(
      useSpatialStore.getState().cards,
      "design-lab"
    );
    expect(designCards.stage?.title).toBe("Spatial Shader Canvas");
    expect(designCards.stage?.id).not.toBe(codeCards.stage?.id);
  });

  it("handles stage drag -> drop promote transition (CARD_DRAG_STAGE -> STAGE_SHELL)", () => {
    const store = useSpatialStore.getState();
    store.focusCard("code-left-browser");

    store.dispatchIntent({ type: "GRAB_START", x: 0.15, y: 0.45 });
    expect(useSpatialStore.getState().uiState).toBe("CARD_DRAG_STAGE");
    expect(useSpatialStore.getState().draggingCardId).toBe("code-left-browser");

    store.dispatchIntent({
      type: "GRAB_MOVE",
      dx: 0.35,
      dy: 0.05,
      x: 0.5,
      y: 0.5,
    });
    expect(useSpatialStore.getState().dragOffset).toEqual({ x: 0.35, y: 0.05 });

    store.dispatchIntent({
      type: "GRAB_RELEASE",
      velocityX: 0.2,
      velocityY: 0,
      x: 0.5,
      y: 0.5,
    });

    const after = useSpatialStore.getState();
    expect(after.uiState).toBe("STAGE_SHELL");
    expect(after.draggingCardId).toBeNull();

    const { stage, left } = getWorkspaceCards(after.cards, "code-space");
    expect(stage?.id).toBe("code-left-browser");
    expect(left.some((c) => c.id === "code-stage-ide")).toBe(true);
  });

  it("rolls back drag cleanly on fist GRAB_CANCEL", () => {
    const store = useSpatialStore.getState();
    store.focusCard("code-left-terminal");
    store.dispatchIntent({ type: "GRAB_START", x: 0.15, y: 0.5 });
    store.dispatchIntent({
      type: "GRAB_MOVE",
      dx: 0.2,
      dy: -0.1,
      x: 0.35,
      y: 0.4,
    });
    expect(useSpatialStore.getState().uiState).toBe("CARD_DRAG_STAGE");

    store.dispatchIntent({ type: "GRAB_CANCEL" });

    const after = useSpatialStore.getState();
    expect(after.uiState).toBe("STAGE_SHELL");
    expect(after.draggingCardId).toBeNull();
    expect(after.dragOffset).toEqual({ x: 0, y: 0 });
    const { stage } = getWorkspaceCards(after.cards, "code-space");
    expect(stage?.id).toBe("code-stage-ide");
  });

  it("minimizes dragged card when flicked past screen edge", () => {
    const store = useSpatialStore.getState();
    store.focusCard("code-left-music");
    store.dispatchIntent({ type: "GRAB_START", x: 0.15, y: 0.6 });
    store.dispatchIntent({
      type: "GRAB_RELEASE",
      velocityX: -2.2,
      velocityY: 0,
      x: 0.04,
      y: 0.6,
    });

    const after = useSpatialStore.getState();
    expect(after.uiState).toBe("STAGE_SHELL");
    const musicCard = after.cards.find((c) => c.id === "code-left-music");
    expect(musicCard?.minimized).toBe(true);
  });

  it("handles ORBIT_OVERVIEW trigger, ballistic swipe, and bimanual pinch exit", () => {
    const store = useSpatialStore.getState();
    store.dispatchIntent({ type: "ORBIT_TRIGGER", expand: true });
    expect(useSpatialStore.getState().uiState).toBe("ORBIT_OVERVIEW");

    store.dispatchIntent({
      type: "BALLISTIC_SWIPE",
      direction: "left",
      velocity: 2.0,
    });
    expect(useSpatialStore.getState().orbitIndex).toBeGreaterThan(0);

    // Bimanual close gesture exits orbit
    store.dispatchIntent({ type: "BIMANUAL_SCALE", scaleRatio: 0.55 });
    expect(useSpatialStore.getState().uiState).toBe("STAGE_SHELL");
  });

  it("executes RADIAL_COMMAND -> WIDGET_DIAL -> commit flow", () => {
    const store = useSpatialStore.getState();
    store.openRadial(0.5, 0.5, false);

    expect(useSpatialStore.getState().uiState).toBe("RADIAL_COMMAND");
    expect(useSpatialStore.getState().radialOpen).toBe(true);

    // Select sector 1 (MEDIA -> hasDial: true)
    store.selectRadialSector(1);
    expect(useSpatialStore.getState().uiState).toBe("WIDGET_DIAL");
    expect(useSpatialStore.getState().radialSectorIndex).toBe(1);

    const initialVol = useSpatialStore.getState().dialValue.volume;
    store.dispatchIntent({ type: "DIAL_ROTATE", deltaDegrees: 20 });
    expect(useSpatialStore.getState().dialValue.volume).toBeGreaterThan(
      initialVol
    );

    store.dispatchIntent({ type: "DIAL_COMMIT" });
    const after = useSpatialStore.getState();
    expect(after.uiState).toBe("STAGE_SHELL");
    expect(after.radialOpen).toBe(false);
  });

  it("toggles PASS_THROUGH_FOCUS, SLEEP_DORMANT, LEGACY_POINTER_OVERLAY, and mouse override", () => {
    const store = useSpatialStore.getState();

    // Focus toggle
    store.toggleFocusMode();
    expect(useSpatialStore.getState().uiState).toBe("PASS_THROUGH_FOCUS");
    store.toggleFocusMode();
    expect(useSpatialStore.getState().uiState).toBe("STAGE_SHELL");

    // Legacy pointer overlay
    store.dispatchIntent({ type: "LEGACY_TOGGLE", enabled: true });
    expect(useSpatialStore.getState().uiState).toBe("LEGACY_POINTER_OVERLAY");
    store.dispatchIntent({ type: "LEGACY_TOGGLE", enabled: false });
    expect(useSpatialStore.getState().uiState).toBe("STAGE_SHELL");

    // Sleep dormant -> mouse override wakes to PASS_THROUGH_FOCUS
    store.dispatchIntent({ type: "SLEEP_DORMANT" });
    expect(useSpatialStore.getState().uiState).toBe("SLEEP_DORMANT");
    expect(useSpatialStore.getState().visionStatus).toBe("dormant");

    store.dispatchIntent({ type: "INPUT_SOURCE_CHANGED", source: "mouse" });
    const afterMouse = useSpatialStore.getState();
    expect(afterMouse.inputCursor.source).toBe("mouse");
    expect(afterMouse.uiState).toBe("PASS_THROUGH_FOCUS");
  });

  it("syncs audio mute state safely in Node without AudioContext", () => {
    const store = useSpatialStore.getState();
    expect(store.audioMuted).toBe(false);
    expect(isMuted()).toBe(false);

    store.toggleAudioMuted();
    expect(useSpatialStore.getState().audioMuted).toBe(true);
    expect(isMuted()).toBe(true);
  });
});
