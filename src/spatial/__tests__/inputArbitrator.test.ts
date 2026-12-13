import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  attachInputArbitrator,
  type ArbitratorEventTarget,
} from "../inputArbitrator";
import { getWorkspaceCards } from "../demoWorkspaces";
import { useSpatialStore } from "../uiStateMachine";

function createMockTarget(): {
  target: ArbitratorEventTarget;
  emit: (type: string, event: Record<string, unknown>) => void;
  listenerCount: (type: string) => number;
} {
  const listeners = new Map<string, Set<(event: unknown) => void>>();

  const target: ArbitratorEventTarget = {
    innerWidth: 1000,
    innerHeight: 500,
    addEventListener: (type, listener) => {
      if (!listeners.has(type)) {
        listeners.set(type, new Set());
      }
      listeners.get(type)!.add(listener);
    },
    removeEventListener: (type, listener) => {
      listeners.get(type)?.delete(listener);
    },
  };

  return {
    target,
    emit: (type, event) => {
      for (const listener of listeners.get(type) ?? []) {
        listener(event);
      }
    },
    listenerCount: (type) => listeners.get(type)?.size ?? 0,
  };
}

describe("inputArbitrator.ts", () => {
  let detach: () => void;
  let mock: ReturnType<typeof createMockTarget>;
  let onMouseOverride: ReturnType<typeof vi.fn>;
  let onWakeHand: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    useSpatialStore.getState().resetDemo();
    mock = createMockTarget();
    onMouseOverride = vi.fn();
    onWakeHand = vi.fn();
    detach = attachInputArbitrator(onMouseOverride, onWakeHand, mock.target);
  });

  afterEach(() => {
    detach();
  });

  it("ignores tiny <= 4px pointer jitter and switches to mouse on > 4px movement", () => {
    // Baseline sample
    mock.emit("pointermove", { clientX: 100, clientY: 100 });
    expect(onMouseOverride).not.toHaveBeenCalled();

    // <= 4px jitter
    mock.emit("pointermove", { clientX: 103, clientY: 102 });
    expect(onMouseOverride).not.toHaveBeenCalled();
    expect(useSpatialStore.getState().inputCursor.source).toBe("hand");

    // > 4px movement triggers mouse override immediately
    mock.emit("pointermove", { clientX: 250, clientY: 250 });
    expect(onMouseOverride).toHaveBeenCalledTimes(1);
    const cursor = useSpatialStore.getState().inputCursor;
    expect(cursor.source).toBe("mouse");
    expect(cursor.x).toBeCloseTo(0.25, 3);
    expect(cursor.y).toBeCloseTo(0.5, 3);
  });

  it("promotes left-wing card on Alt+1..5", () => {
    const leftBefore = getWorkspaceCards(
      useSpatialStore.getState().cards,
      "code-space"
    ).left;
    const secondCardId = leftBefore[1].id;

    mock.emit("keydown", { key: "2", code: "Digit2", altKey: true });

    const stageAfter = getWorkspaceCards(
      useSpatialStore.getState().cards,
      "code-space"
    ).stage;
    expect(stageAfter?.id).toBe(secondCardId);
    expect(useSpatialStore.getState().inputCursor.source).toBe("keyboard");
  });

  it("handles Alt+O (Orbit), Alt+R (Radial), Escape, and Alt+Space (Focus)", () => {
    // Alt+O toggles Orbit
    mock.emit("keydown", { key: "o", code: "KeyO", altKey: true });
    expect(useSpatialStore.getState().uiState).toBe("ORBIT_OVERVIEW");

    // Escape exits Orbit back to STAGE_SHELL
    mock.emit("keydown", { key: "Escape" });
    expect(useSpatialStore.getState().uiState).toBe("STAGE_SHELL");

    // Alt+R opens Radial
    mock.emit("keydown", { key: "r", code: "KeyR", altKey: true });
    expect(useSpatialStore.getState().uiState).toBe("RADIAL_COMMAND");
    expect(useSpatialStore.getState().radialOpen).toBe(true);

    // Escape closes Radial
    mock.emit("keydown", { key: "Escape" });
    expect(useSpatialStore.getState().uiState).toBe("STAGE_SHELL");
    expect(useSpatialStore.getState().radialOpen).toBe(false);

    // Alt+Space toggles Focus
    mock.emit("keydown", { key: " ", code: "Space", altKey: true });
    expect(useSpatialStore.getState().uiState).toBe("PASS_THROUGH_FOCUS");
    mock.emit("keydown", { key: " ", code: "Space", altKey: true });
    expect(useSpatialStore.getState().uiState).toBe("STAGE_SHELL");
  });

  it("handles Ctrl+Alt+ArrowRight/Left, Ctrl+Alt+M, and Ctrl+Shift+G", () => {
    // Switch workspace forward & backward
    mock.emit("keydown", {
      key: "ArrowRight",
      ctrlKey: true,
      altKey: true,
    });
    expect(useSpatialStore.getState().activeWorkspaceId).toBe("design-lab");

    mock.emit("keydown", {
      key: "ArrowLeft",
      ctrlKey: true,
      altKey: true,
    });
    expect(useSpatialStore.getState().activeWorkspaceId).toBe("code-space");

    // Ctrl+Alt+M sleeps hand when awake, then wakes hand and invokes onWakeHand
    mock.emit("keydown", { key: "m", code: "KeyM", ctrlKey: true, altKey: true });
    expect(useSpatialStore.getState().uiState).toBe("SLEEP_DORMANT");

    mock.emit("keydown", { key: "m", code: "KeyM", ctrlKey: true, altKey: true });
    expect(useSpatialStore.getState().uiState).toBe("STAGE_SHELL");
    expect(useSpatialStore.getState().inputCursor.source).toBe("hand");
    expect(onWakeHand).toHaveBeenCalledTimes(1);

    // Ctrl+Shift+G toggles simulator
    expect(useSpatialStore.getState().simulatorOpen).toBe(false);
    mock.emit("keydown", {
      key: "G",
      code: "KeyG",
      ctrlKey: true,
      shiftKey: true,
    });
    expect(useSpatialStore.getState().simulatorOpen).toBe(true);
  });

  it("detaches all listeners on cleanup", () => {
    expect(mock.listenerCount("pointermove")).toBe(1);
    expect(mock.listenerCount("keydown")).toBe(1);

    detach();

    expect(mock.listenerCount("pointermove")).toBe(0);
    expect(mock.listenerCount("keydown")).toBe(0);
  });
});
