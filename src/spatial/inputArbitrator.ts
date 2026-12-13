import { WORKSPACES } from "../core/tokens";
import { useSpatialStore } from "./uiStateMachine";

export interface ArbitratorEventTarget {
  addEventListener: (type: string, listener: (event: unknown) => void) => void;
  removeEventListener: (
    type: string,
    listener: (event: unknown) => void
  ) => void;
  innerWidth?: number;
  innerHeight?: number;
}

interface PointerLikeEvent {
  clientX?: number;
  clientY?: number;
  movementX?: number;
  movementY?: number;
  pointerType?: string;
}

interface KeyLikeEvent {
  key: string;
  code?: string;
  altKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
  repeat?: boolean;
  preventDefault?: () => void;
}

const POINTER_OVERRIDE_DISTANCE_PX = 4;

function parseDigitShortcut(event: KeyLikeEvent): number | null {
  if (/^[1-5]$/.test(event.key)) {
    return Number(event.key) - 1;
  }
  if (event.code && /^Digit[1-5]$/.test(event.code)) {
    return Number(event.code.slice(5)) - 1;
  }
  return null;
}

/**
 * Attaches mouse-override and keyboard-parity listeners.
 * Movement > 4px immediately switches InputCursor.source to 'mouse' and invokes onMouseOverride.
 * Returns a cleanup function that detaches all listeners.
 */
export function attachInputArbitrator(
  onMouseOverride: () => void,
  onWakeHand: () => void,
  customTarget?: ArbitratorEventTarget
): () => void {
  const target: ArbitratorEventTarget | undefined =
    customTarget ??
    (typeof window !== "undefined"
      ? (window as unknown as ArbitratorEventTarget)
      : undefined);

  if (!target) {
    return () => {};
  }

  let lastPointerX: number | null = null;
  let lastPointerY: number | null = null;

  const handlePointerMove = (rawEvent: unknown): void => {
    const e = rawEvent as PointerLikeEvent;
    if (e.pointerType && e.pointerType !== "mouse") {
      return;
    }

    const clientX = typeof e.clientX === "number" ? e.clientX : 0;
    const clientY = typeof e.clientY === "number" ? e.clientY : 0;

    const dx =
      lastPointerX !== null
        ? clientX - lastPointerX
        : typeof e.movementX === "number"
          ? e.movementX
          : 0;
    const dy =
      lastPointerY !== null
        ? clientY - lastPointerY
        : typeof e.movementY === "number"
          ? e.movementY
          : 0;

    lastPointerX = clientX;
    lastPointerY = clientY;

    if (Math.hypot(dx, dy) <= POINTER_OVERRIDE_DISTANCE_PX) {
      return;
    }

    const width =
      typeof target.innerWidth === "number" && target.innerWidth > 0
        ? target.innerWidth
        : 1280;
    const height =
      typeof target.innerHeight === "number" && target.innerHeight > 0
        ? target.innerHeight
        : 720;

    const xNorm = Math.min(Math.max(clientX / width, 0), 1);
    const yNorm = Math.min(Math.max(clientY / height, 0), 1);

    const store = useSpatialStore.getState();
    store.setCursor(xNorm, yNorm, "mouse", true);
    if (
      store.inputCursor.source !== "mouse" ||
      store.uiState === "SLEEP_DORMANT"
    ) {
      store.dispatchIntent({ type: "INPUT_SOURCE_CHANGED", source: "mouse" });
    }
    onMouseOverride();
  };

  const handleKeyDown = (rawEvent: unknown): void => {
    const e = rawEvent as KeyLikeEvent;
    if (e.repeat) return;

    const alt = Boolean(e.altKey);
    const ctrlOrMeta = Boolean(e.ctrlKey || e.metaKey);
    const shift = Boolean(e.shiftKey);
    const keyLower = (e.key ?? "").toLowerCase();
    const store = useSpatialStore.getState();

    // Alt + 1..5: Promote left-wing card
    if (alt && !ctrlOrMeta && !shift) {
      const slotIndex = parseDigitShortcut(e);
      if (slotIndex !== null) {
        const leftCards = store.cards.filter(
          (c) =>
            c.workspaceId === store.activeWorkspaceId &&
            !c.minimized &&
            c.wing === "left"
        );
        const targetCard = leftCards[slotIndex];
        if (targetCard) {
          e.preventDefault?.();
          store.dispatchIntent({
            type: "INPUT_SOURCE_CHANGED",
            source: "keyboard",
          });
          store.promoteCardToStage(targetCard.id);
        }
        return;
      }
    }

    // Alt + O: Toggle Orbit overview
    if (alt && !ctrlOrMeta && !shift && (e.code === "KeyO" || keyLower === "o")) {
      e.preventDefault?.();
      store.dispatchIntent({ type: "INPUT_SOURCE_CHANGED", source: "keyboard" });
      store.toggleOrbit();
      return;
    }

    // Alt + R: Open / toggle Radial command menu
    if (alt && !ctrlOrMeta && !shift && (e.code === "KeyR" || keyLower === "r")) {
      e.preventDefault?.();
      store.dispatchIntent({ type: "INPUT_SOURCE_CHANGED", source: "keyboard" });
      if (
        store.radialOpen ||
        store.uiState === "RADIAL_COMMAND" ||
        store.uiState === "WIDGET_DIAL"
      ) {
        store.dispatchIntent({ type: "RADIAL_CANCEL" });
      } else {
        store.openRadial(store.inputCursor.x, store.inputCursor.y, false);
      }
      return;
    }

    // Alt + Space: Toggle Focus mode
    if (
      alt &&
      !ctrlOrMeta &&
      !shift &&
      (e.code === "Space" || e.key === " ")
    ) {
      e.preventDefault?.();
      store.dispatchIntent({ type: "INPUT_SOURCE_CHANGED", source: "keyboard" });
      store.toggleFocusMode();
      return;
    }

    // Escape: Close Radial / Cancel Drag / Exit Orbit / Toggle Focus
    if (!alt && !ctrlOrMeta && !shift && e.key === "Escape") {
      e.preventDefault?.();
      store.dispatchIntent({ type: "INPUT_SOURCE_CHANGED", source: "keyboard" });
      if (
        store.radialOpen ||
        store.uiState === "RADIAL_COMMAND" ||
        store.uiState === "WIDGET_DIAL"
      ) {
        store.dispatchIntent({ type: "RADIAL_CANCEL" });
      } else if (store.uiState === "CARD_DRAG_STAGE") {
        store.dispatchIntent({ type: "GRAB_CANCEL" });
      } else if (store.uiState === "ORBIT_OVERVIEW") {
        store.toggleOrbit(false);
      } else {
        store.toggleFocusMode();
      }
      return;
    }

    // Ctrl + Alt + ArrowLeft / ArrowRight: Switch workspace
    if (
      ctrlOrMeta &&
      alt &&
      !shift &&
      (e.key === "ArrowLeft" || e.key === "ArrowRight")
    ) {
      e.preventDefault?.();
      const idx = WORKSPACES.findIndex((w) => w.id === store.activeWorkspaceId);
      const base = idx >= 0 ? idx : 0;
      const step = e.key === "ArrowRight" ? 1 : -1;
      const next =
        WORKSPACES[(base + step + WORKSPACES.length) % WORKSPACES.length];
      store.dispatchIntent({ type: "INPUT_SOURCE_CHANGED", source: "keyboard" });
      store.switchWorkspace(next.id);
      return;
    }

    // Ctrl + Alt + M: Wake / Sleep hand tracking
    if (
      ctrlOrMeta &&
      alt &&
      !shift &&
      (e.code === "KeyM" || keyLower === "m")
    ) {
      e.preventDefault?.();
      if (store.uiState === "SLEEP_DORMANT") {
        store.dispatchIntent({ type: "WAKE_SHELL" });
        store.dispatchIntent({ type: "INPUT_SOURCE_CHANGED", source: "hand" });
        onWakeHand();
      } else {
        store.dispatchIntent({ type: "SLEEP_DORMANT" });
      }
      return;
    }

    // Ctrl + Shift + G: Toggle gesture simulator drawer
    if (
      ctrlOrMeta &&
      shift &&
      !alt &&
      (e.code === "KeyG" || keyLower === "g")
    ) {
      e.preventDefault?.();
      store.setSimulatorOpen(!store.simulatorOpen);
    }
  };

  target.addEventListener("pointermove", handlePointerMove);
  target.addEventListener("keydown", handleKeyDown);

  return () => {
    target.removeEventListener("pointermove", handlePointerMove);
    target.removeEventListener("keydown", handleKeyDown);
  };
}
