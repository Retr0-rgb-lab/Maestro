import { create } from "zustand";
import type {
  GestureIntent,
  HandTelemetryFrame,
  InputCursor,
  Point2D,
  SpatialCard,
  UISceneState,
  WorkspaceId,
} from "../core/types";
import { PHYSICS_PARAMS, RADIAL_SECTORS, WORKSPACES } from "../core/tokens";
import { maestroBus } from "../core/eventBus";
import { tauriBridge } from "../core/tauriBridge";
import { projectVelocity, snapToNearestSlot } from "./physics";
import {
  playCancelWhoosh,
  playCommitDetent,
  playHoverTick,
  playTentativeHum,
  setMuted as setAudioMuted,
} from "./spatialAudio";
import {
  createInitialDemoCards,
  getOrbitDeckCards,
} from "./demoWorkspaces";

export type VisionStatus =
  | "idle"
  | "initializing"
  | "ready"
  | "simulated"
  | "dormant"
  | "error";

export interface DialValue {
  volume: number;
  zoom: number;
}

export interface SpatialStoreState {
  uiState: UISceneState;
  activeWorkspaceId: WorkspaceId;
  cards: SpatialCard[];
  focusedCardId: string | null;
  draggingCardId: string | null;
  dragOffset: Point2D;
  orbitIndex: number;
  orbitScrollVelocity: number;
  radialOpen: boolean;
  radialAnchor: Point2D;
  radialSectorIndex: number | null;
  radialBlindMode: boolean;
  dialValue: DialValue;
  aiDrawerOpen: boolean;
  simulatorOpen: boolean;
  audioMuted: boolean;
  cameraActive: boolean;
  visionStatus: VisionStatus;
  inputCursor: InputCursor;
  telemetry: HandTelemetryFrame | null;
  bimanualScale: number;
  orbitRotateY: number;

  dispatchIntent: (intent: GestureIntent) => void;
  setCursor: (
    x: number,
    y: number,
    source?: InputCursor["source"],
    active?: boolean,
    pointerDown?: boolean
  ) => void;
  focusCard: (cardId: string | null) => void;
  promoteCardToStage: (cardId: string) => void;
  switchWorkspace: (id: WorkspaceId) => void;
  toggleOrbit: (expand?: boolean) => void;
  openRadial: (x: number, y: number, blind?: boolean) => void;
  selectRadialSector: (idx: number) => void;
  commitRadial: () => void;
  setDialValue: (delta: number) => void;
  toggleFocusMode: () => void;
  setCameraActive: (active: boolean) => void;
  setVisionStatus: (status: VisionStatus) => void;
  setSimulatorOpen: (open: boolean) => void;
  setAiDrawerOpen: (open: boolean) => void;
  toggleAudioMuted: () => void;
  setTelemetry: (frame: HandTelemetryFrame | null) => void;
  resetDemo: () => void;
  bindEventBus: () => () => void;
}

const CLICK_THROUGH_STATES = new Set<UISceneState>([
  "SLEEP_DORMANT",
  "PASS_THROUGH_FOCUS",
  "LEGACY_POINTER_OVERLAY",
]);

function syncClickThrough(nextState: UISceneState): void {
  void tauriBridge.setClickThrough(CLICK_THROUGH_STATES.has(nextState));
}

function clamp(val: number, min: number, max: number): number {
  return Math.min(Math.max(val, min), max);
}

function clamp01(val: number): number {
  return clamp(val, 0, 1);
}

function getNextWorkspaceId(
  current: WorkspaceId,
  direction: 1 | -1 = 1
): WorkspaceId {
  const idx = WORKSPACES.findIndex((w) => w.id === current);
  const baseIdx = idx >= 0 ? idx : 0;
  const nextIdx = (baseIdx + direction + WORKSPACES.length) % WORKSPACES.length;
  return WORKSPACES[nextIdx].id;
}

function angleToSectorIndex(angleRad: number): number {
  const count = RADIAL_SECTORS.length;
  const twoPi = Math.PI * 2;
  const normalized = ((angleRad % twoPi) + twoPi) % twoPi;
  const step = twoPi / count;
  return Math.floor(((normalized + step / 2) % twoPi) / step) % count;
}

function resolveGrabCandidate(
  cards: readonly SpatialCard[],
  workspaceId: WorkspaceId,
  focusedCardId: string | null,
  cursorX: number
): SpatialCard | null {
  const workspaceCards = cards.filter(
    (c) => c.workspaceId === workspaceId && !c.minimized && c.wing !== "stage"
  );
  if (focusedCardId) {
    const focused = workspaceCards.find((c) => c.id === focusedCardId);
    if (focused) return focused;
  }
  const preferredWing = cursorX > 0.62 ? "right" : "left";
  return (
    workspaceCards.find((c) => c.wing === preferredWing) ??
    workspaceCards[0] ??
    null
  );
}

function applyPromoteToCards(
  cards: readonly SpatialCard[],
  cardId: string
): { cards: SpatialCard[]; promoted: SpatialCard | null } {
  const target = cards.find((c) => c.id === cardId);
  if (!target) {
    return { cards: cards.slice(), promoted: null };
  }

  const demoteWing: "left" | "right" =
    target.wing === "right" ? "right" : "left";

  const nextCards = cards.map((card) => {
    if (card.id === target.id) {
      return { ...card, wing: "stage" as const, minimized: false };
    }
    if (
      card.workspaceId === target.workspaceId &&
      card.wing === "stage"
    ) {
      return { ...card, wing: demoteWing };
    }
    return card;
  });

  return {
    cards: nextCards,
    promoted: nextCards.find((c) => c.id === target.id) ?? null,
  };
}

function createDefaultFields() {
  return {
    uiState: "STAGE_SHELL" as UISceneState,
    activeWorkspaceId: "code-space" as WorkspaceId,
    cards: createInitialDemoCards(),
    focusedCardId: null as string | null,
    draggingCardId: null as string | null,
    dragOffset: { x: 0, y: 0 },
    orbitIndex: 0,
    orbitScrollVelocity: 0,
    radialOpen: false,
    radialAnchor: { x: 0.5, y: 0.5 },
    radialSectorIndex: null as number | null,
    radialBlindMode: false,
    dialValue: { volume: 68, zoom: 100 },
    aiDrawerOpen: false,
    simulatorOpen: false,
    audioMuted: false,
    cameraActive: false,
    visionStatus: "idle" as VisionStatus,
    inputCursor: {
      x: 0.5,
      y: 0.5,
      source: "hand" as const,
      active: false,
      pointerDown: false,
    },
    telemetry: null as HandTelemetryFrame | null,
    bimanualScale: 1,
    orbitRotateY: 0,
  };
}

export const useSpatialStore = create<SpatialStoreState>()((set, get) => ({
  ...createDefaultFields(),

  setCursor: (x, y, source, active, pointerDown) => {
    set((state) => ({
      inputCursor: {
        x: clamp01(x),
        y: clamp01(y),
        source: source ?? state.inputCursor.source,
        active: active ?? state.inputCursor.active,
        pointerDown: pointerDown ?? state.inputCursor.pointerDown,
      },
    }));
  },

  focusCard: (cardId) => {
    const prev = get().focusedCardId;
    if (prev !== cardId && cardId !== null) {
      playHoverTick();
    }
    set({ focusedCardId: cardId });
  },

  promoteCardToStage: (cardId) => {
    const state = get();
    const { cards, promoted } = applyPromoteToCards(state.cards, cardId);
    if (!promoted) return;

    void tauriBridge.promoteWindow(promoted.hwnd);
    playCommitDetent();
    syncClickThrough("STAGE_SHELL");

    set({
      cards,
      activeWorkspaceId: promoted.workspaceId,
      focusedCardId: promoted.id,
      draggingCardId: null,
      dragOffset: { x: 0, y: 0 },
      uiState: "STAGE_SHELL",
      radialOpen: false,
      inputCursor: {
        ...state.inputCursor,
        pointerDown: false,
      },
    });
  },

  switchWorkspace: (id) => {
    const state = get();
    if (state.activeWorkspaceId === id) return;
    playCommitDetent();
    set({
      activeWorkspaceId: id,
      focusedCardId: null,
      draggingCardId: null,
      dragOffset: { x: 0, y: 0 },
      orbitIndex: 0,
      orbitScrollVelocity: 0,
    });
  },

  toggleOrbit: (expand) => {
    const state = get();
    const shouldExpand =
      expand !== undefined ? expand : state.uiState !== "ORBIT_OVERVIEW";

    if (shouldExpand) {
      playCommitDetent();
      syncClickThrough("ORBIT_OVERVIEW");
      set({
        uiState: "ORBIT_OVERVIEW",
        radialOpen: false,
        radialSectorIndex: null,
        draggingCardId: null,
        dragOffset: { x: 0, y: 0 },
        orbitScrollVelocity: 0,
        bimanualScale: 1,
      });
    } else {
      if (state.uiState === "ORBIT_OVERVIEW") {
        playCancelWhoosh();
      }
      syncClickThrough("STAGE_SHELL");
      set({
        uiState: "STAGE_SHELL",
        orbitScrollVelocity: 0,
        bimanualScale: 1,
        orbitRotateY: 0,
      });
    }
  },

  openRadial: (x, y, blind = false) => {
    playCommitDetent();
    syncClickThrough("RADIAL_COMMAND");
    set({
      uiState: "RADIAL_COMMAND",
      radialOpen: true,
      radialAnchor: { x: clamp01(x), y: clamp01(y) },
      radialBlindMode: blind,
      radialSectorIndex: null,
    });
  },

  selectRadialSector: (idx) => {
    if (idx < 0 || idx >= RADIAL_SECTORS.length) return;
    const sector = RADIAL_SECTORS[idx];
    const state = get();

    if (sector.hasDial) {
      playCommitDetent();
      syncClickThrough("WIDGET_DIAL");
      set({
        uiState: "WIDGET_DIAL",
        radialOpen: true,
        radialSectorIndex: idx,
      });
      return;
    }

    if (state.radialSectorIndex !== idx) {
      playHoverTick();
    }
    set({ radialSectorIndex: idx });
  },

  commitRadial: () => {
    const state = get();
    const idx = state.radialSectorIndex;

    if (state.uiState === "WIDGET_DIAL") {
      playCommitDetent();
      syncClickThrough("STAGE_SHELL");
      set({
        uiState: "STAGE_SHELL",
        radialOpen: false,
        radialSectorIndex: null,
      });
      return;
    }

    if (idx === null || idx < 0 || idx >= RADIAL_SECTORS.length) {
      playCancelWhoosh();
      syncClickThrough("STAGE_SHELL");
      set({
        uiState: "STAGE_SHELL",
        radialOpen: false,
        radialSectorIndex: null,
      });
      return;
    }

    const sector = RADIAL_SECTORS[idx];
    if (sector.hasDial) {
      playCommitDetent();
      syncClickThrough("WIDGET_DIAL");
      set({
        uiState: "WIDGET_DIAL",
        radialOpen: true,
        radialSectorIndex: idx,
      });
      return;
    }

    playCommitDetent();
    syncClickThrough("STAGE_SHELL");

    switch (sector.id) {
      case "workspace": {
        const nextWs = getNextWorkspaceId(state.activeWorkspaceId, 1);
        set({
          uiState: "STAGE_SHELL",
          radialOpen: false,
          radialSectorIndex: null,
          activeWorkspaceId: nextWs,
          focusedCardId: null,
          orbitIndex: 0,
        });
        break;
      }
      case "ai-core": {
        set({
          uiState: "STAGE_SHELL",
          radialOpen: false,
          radialSectorIndex: null,
          aiDrawerOpen: !state.aiDrawerOpen,
        });
        break;
      }
      case "capture": {
        set({
          uiState: "STAGE_SHELL",
          radialOpen: false,
          radialSectorIndex: null,
          simulatorOpen: !state.simulatorOpen,
        });
        break;
      }
      case "settings": {
        const nextMuted = !state.audioMuted;
        setAudioMuted(nextMuted);
        set({
          uiState: "STAGE_SHELL",
          radialOpen: false,
          radialSectorIndex: null,
          audioMuted: nextMuted,
        });
        break;
      }
      default: {
        set({
          uiState: "STAGE_SHELL",
          radialOpen: false,
          radialSectorIndex: null,
        });
        break;
      }
    }
  },

  setDialValue: (delta) => {
    const state = get();
    const sector =
      state.radialSectorIndex !== null
        ? RADIAL_SECTORS[state.radialSectorIndex]
        : null;

    playHoverTick();

    if (sector?.id === "layout") {
      set({
        dialValue: {
          ...state.dialValue,
          zoom: clamp(Math.round(state.dialValue.zoom + delta), 50, 200),
        },
      });
      return;
    }

    set({
      dialValue: {
        ...state.dialValue,
        volume: clamp(Math.round(state.dialValue.volume + delta), 0, 100),
      },
    });
  },

  toggleFocusMode: () => {
    const state = get();
    if (state.uiState === "PASS_THROUGH_FOCUS") {
      playCommitDetent();
      syncClickThrough("STAGE_SHELL");
      set({
        uiState: "STAGE_SHELL",
        radialOpen: false,
        radialSectorIndex: null,
      });
    } else {
      playCancelWhoosh();
      syncClickThrough("PASS_THROUGH_FOCUS");
      set({
        uiState: "PASS_THROUGH_FOCUS",
        radialOpen: false,
        radialSectorIndex: null,
        draggingCardId: null,
        dragOffset: { x: 0, y: 0 },
      });
    }
  },

  setCameraActive: (active) => set({ cameraActive: active }),
  setVisionStatus: (status) => set({ visionStatus: status }),
  setSimulatorOpen: (open) => set({ simulatorOpen: open }),
  setAiDrawerOpen: (open) => set({ aiDrawerOpen: open }),

  toggleAudioMuted: () => {
    const nextMuted = !get().audioMuted;
    setAudioMuted(nextMuted);
    set({ audioMuted: nextMuted });
  },

  setTelemetry: (frame) => set({ telemetry: frame }),

  resetDemo: () => {
    const defaults = createDefaultFields();
    setAudioMuted(defaults.audioMuted);
    syncClickThrough(defaults.uiState);
    set(defaults);
  },

  dispatchIntent: (intent) => {
    const state = get();

    switch (intent.type) {
      case "WAKE_SHELL": {
        playCommitDetent();
        syncClickThrough("STAGE_SHELL");
        set({
          uiState: "STAGE_SHELL",
          visionStatus:
            state.visionStatus === "dormant" ? "ready" : state.visionStatus,
          radialOpen: false,
          draggingCardId: null,
          dragOffset: { x: 0, y: 0 },
        });
        break;
      }

      case "SLEEP_DORMANT": {
        syncClickThrough("SLEEP_DORMANT");
        set({
          uiState: "SLEEP_DORMANT",
          visionStatus: "dormant",
          radialOpen: false,
          radialSectorIndex: null,
          draggingCardId: null,
          dragOffset: { x: 0, y: 0 },
          inputCursor: {
            ...state.inputCursor,
            active: false,
            pointerDown: false,
          },
        });
        break;
      }

      case "AIM_MOVE": {
        const x = clamp01(intent.x);
        const y = clamp01(intent.y);
        set({
          inputCursor: {
            ...state.inputCursor,
            x,
            y,
            active: true,
          },
        });
        if (state.uiState === "LEGACY_POINTER_OVERLAY") {
          void tauriBridge.injectLegacyPointer("move", x, y);
        }
        break;
      }

      case "TARGET_COMMIT": {
        const x = clamp01(intent.x);
        const y = clamp01(intent.y);

        if (state.uiState === "LEGACY_POINTER_OVERLAY") {
          void tauriBridge.injectLegacyPointer("left_down", x, y);
          void tauriBridge.injectLegacyPointer("left_up", x, y);
          break;
        }

        if (state.uiState === "ORBIT_OVERVIEW") {
          const deck = getOrbitDeckCards(state.cards, state.activeWorkspaceId);
          const selected = deck[state.orbitIndex] ?? deck[0];
          if (selected) {
            const existsInStore = state.cards.some((c) => c.id === selected.id);
            if (existsInStore) {
              get().promoteCardToStage(selected.id);
            } else {
              playCommitDetent();
              syncClickThrough("STAGE_SHELL");
              set({
                uiState: "STAGE_SHELL",
                focusedCardId: selected.id,
              });
            }
          } else {
            get().toggleOrbit(false);
          }
          break;
        }

        if (state.focusedCardId) {
          const focused = state.cards.find((c) => c.id === state.focusedCardId);
          if (focused) {
            if (focused.kind === "ai") {
              playCommitDetent();
              set({ aiDrawerOpen: !state.aiDrawerOpen });
            } else if (focused.wing !== "stage") {
              get().promoteCardToStage(focused.id);
            } else {
              playCommitDetent();
              void tauriBridge.promoteWindow(focused.hwnd);
            }
          }
        }
        break;
      }

      case "GRAB_START": {
        if (
          state.uiState !== "STAGE_SHELL" &&
          state.uiState !== "CARD_DRAG_STAGE"
        ) {
          break;
        }
        const x = clamp01(intent.x);
        const y = clamp01(intent.y);
        const candidate = resolveGrabCandidate(
          state.cards,
          state.activeWorkspaceId,
          state.focusedCardId,
          x
        );
        if (!candidate) break;

        playTentativeHum(0.45);
        syncClickThrough("CARD_DRAG_STAGE");
        set({
          uiState: "CARD_DRAG_STAGE",
          draggingCardId: candidate.id,
          focusedCardId: candidate.id,
          dragOffset: { x: 0, y: 0 },
          inputCursor: {
            ...state.inputCursor,
            x,
            y,
            active: true,
            pointerDown: true,
          },
        });
        break;
      }

      case "GRAB_MOVE": {
        if (state.uiState !== "CARD_DRAG_STAGE") break;
        const x = clamp01(intent.x);
        const y = clamp01(intent.y);
        playTentativeHum(0.75);
        set({
          dragOffset: {
            x: state.dragOffset.x + intent.dx,
            y: state.dragOffset.y + intent.dy,
          },
          inputCursor: {
            ...state.inputCursor,
            x,
            y,
            active: true,
            pointerDown: true,
          },
        });
        break;
      }

      case "GRAB_RELEASE": {
        if (state.uiState !== "CARD_DRAG_STAGE") break;
        const x = clamp01(intent.x);
        const y = clamp01(intent.y);
        const draggedId = state.draggingCardId;

        if (!draggedId) {
          syncClickThrough("STAGE_SHELL");
          set({
            uiState: "STAGE_SHELL",
            dragOffset: { x: 0, y: 0 },
            inputCursor: { ...state.inputCursor, x, y, pointerDown: false },
          });
          break;
        }

        const inCenterStage =
          x >= 0.25 && x <= 0.75 && y >= 0.15 && y <= 0.85;
        const speed = Math.hypot(intent.velocityX, intent.velocityY);
        const thrownOutEdge =
          speed > 1.4 && (x <= 0.1 || x >= 0.9 || y <= 0.1 || y >= 0.9);

        if (inCenterStage) {
          get().promoteCardToStage(draggedId);
        } else if (thrownOutEdge) {
          playCancelWhoosh();
          syncClickThrough("STAGE_SHELL");
          set({
            cards: state.cards.map((c) =>
              c.id === draggedId ? { ...c, minimized: true } : c
            ),
            uiState: "STAGE_SHELL",
            draggingCardId: null,
            focusedCardId: null,
            dragOffset: { x: 0, y: 0 },
            inputCursor: { ...state.inputCursor, x, y, pointerDown: false },
          });
        } else {
          // Elastic snap-back to original wing
          playCancelWhoosh();
          syncClickThrough("STAGE_SHELL");
          set({
            uiState: "STAGE_SHELL",
            draggingCardId: null,
            dragOffset: { x: 0, y: 0 },
            inputCursor: { ...state.inputCursor, x, y, pointerDown: false },
          });
        }
        break;
      }

      case "GRAB_CANCEL": {
        if (state.uiState === "CARD_DRAG_STAGE") {
          playCancelWhoosh();
          syncClickThrough("STAGE_SHELL");
          set({
            uiState: "STAGE_SHELL",
            draggingCardId: null,
            dragOffset: { x: 0, y: 0 },
            inputCursor: { ...state.inputCursor, pointerDown: false },
          });
        } else if (state.uiState === "ORBIT_OVERVIEW") {
          get().toggleOrbit(false);
        } else if (
          state.uiState === "RADIAL_COMMAND" ||
          state.uiState === "WIDGET_DIAL"
        ) {
          playCancelWhoosh();
          syncClickThrough("STAGE_SHELL");
          set({
            uiState: "STAGE_SHELL",
            radialOpen: false,
            radialSectorIndex: null,
          });
        } else if (state.uiState === "LEGACY_POINTER_OVERLAY") {
          get().dispatchIntent({ type: "LEGACY_TOGGLE", enabled: false });
        }
        break;
      }

      case "BALLISTIC_SWIPE": {
        if (state.uiState === "ORBIT_OVERVIEW") {
          const deck = getOrbitDeckCards(state.cards, state.activeWorkspaceId);
          if (deck.length === 0) break;
          const dirSign =
            intent.direction === "left"
              ? 1
              : intent.direction === "right"
                ? -1
                : 0;
          if (dirSign === 0) break;
          const slots = deck.map((_, i) => i);
          const velocityStep = dirSign * Math.max(0.12, Math.abs(intent.velocity) * 0.16);
          const projected = projectVelocity(
            state.orbitIndex,
            velocityStep,
            PHYSICS_PARAMS.ORBIT_FRICTION_DECAY
          );
          const snapped = snapToNearestSlot(projected, slots);
          playCommitDetent();
          set({
            orbitIndex: snapped.index,
            orbitScrollVelocity: dirSign * intent.velocity,
          });
        } else if (state.uiState === "STAGE_SHELL") {
          if (intent.direction === "down") {
            get().toggleFocusMode();
          } else if (
            intent.direction === "left" ||
            intent.direction === "right"
          ) {
            const nextId = getNextWorkspaceId(
              state.activeWorkspaceId,
              intent.direction === "left" ? 1 : -1
            );
            get().switchWorkspace(nextId);
          }
        }
        break;
      }

      case "SCROLL_DELTA": {
        if (state.uiState === "ORBIT_OVERVIEW") {
          const deck = getOrbitDeckCards(state.cards, state.activeWorkspaceId);
          if (deck.length === 0) break;
          const deltaSlots = Math.round(intent.dx * 4);
          const nextIdx = clamp(
            state.orbitIndex + deltaSlots,
            0,
            deck.length - 1
          );
          set({
            orbitIndex: nextIdx,
            orbitScrollVelocity: intent.dx,
          });
        }
        break;
      }

      case "RADIAL_OPEN": {
        get().openRadial(intent.anchorX, intent.anchorY, intent.blindMode);
        break;
      }

      case "RADIAL_VECTOR": {
        if (state.uiState !== "RADIAL_COMMAND") break;
        if (intent.magnitude < 0.18) {
          set({ radialSectorIndex: null });
          break;
        }
        const idx = angleToSectorIndex(intent.angleRad);
        if (idx !== state.radialSectorIndex) {
          playHoverTick();
        }
        set({ radialSectorIndex: idx });
        break;
      }

      case "RADIAL_COMMIT": {
        if (
          intent.sectorIndex >= 0 &&
          intent.sectorIndex < RADIAL_SECTORS.length
        ) {
          set({ radialSectorIndex: intent.sectorIndex });
        }
        get().commitRadial();
        break;
      }

      case "RADIAL_CANCEL": {
        if (
          state.uiState === "RADIAL_COMMAND" ||
          state.uiState === "WIDGET_DIAL" ||
          state.radialOpen
        ) {
          playCancelWhoosh();
          syncClickThrough("STAGE_SHELL");
          set({
            uiState: "STAGE_SHELL",
            radialOpen: false,
            radialSectorIndex: null,
          });
        }
        break;
      }

      case "DIAL_ROTATE": {
        if (state.uiState !== "WIDGET_DIAL") break;
        // Map +/- 45 deg wrist rotation to smooth percentage steps
        const step = intent.deltaDegrees * 0.45;
        get().setDialValue(step);
        break;
      }

      case "DIAL_COMMIT": {
        if (state.uiState === "WIDGET_DIAL") {
          get().commitRadial();
        }
        break;
      }

      case "BIMANUAL_SCALE": {
        const nextScale = clamp(intent.scaleRatio, 0.5, 2.0);
        if (state.uiState === "ORBIT_OVERVIEW" && nextScale < 0.65) {
          get().toggleOrbit(false);
          break;
        }
        set({ bimanualScale: nextScale });
        break;
      }

      case "BIMANUAL_ROTATE": {
        const nextYaw = state.orbitRotateY + intent.deltaAngleRad;
        if (state.uiState === "ORBIT_OVERVIEW") {
          const deck = getOrbitDeckCards(state.cards, state.activeWorkspaceId);
          if (deck.length > 0) {
            const slotShift = Math.round(nextYaw / 0.45);
            const nextIndex = clamp(
              Math.floor(deck.length / 2) + slotShift,
              0,
              deck.length - 1
            );
            set({ orbitRotateY: nextYaw, orbitIndex: nextIndex });
            break;
          }
        }
        set({ orbitRotateY: nextYaw });
        break;
      }

      case "ORBIT_TRIGGER": {
        get().toggleOrbit(intent.expand);
        break;
      }

      case "SHELL_TOGGLE_FOCUS": {
        get().toggleFocusMode();
        break;
      }

      case "LEGACY_TOGGLE": {
        if (intent.enabled) {
          playCommitDetent();
          syncClickThrough("LEGACY_POINTER_OVERLAY");
          set({
            uiState: "LEGACY_POINTER_OVERLAY",
            radialOpen: false,
            radialSectorIndex: null,
            draggingCardId: null,
            dragOffset: { x: 0, y: 0 },
          });
        } else {
          playCancelWhoosh();
          syncClickThrough("STAGE_SHELL");
          set({ uiState: "STAGE_SHELL" });
        }
        break;
      }

      case "INPUT_SOURCE_CHANGED": {
        const nextActive =
          intent.source === "keyboard" ? state.inputCursor.active : true;
        const wakeFromSleep =
          state.uiState === "SLEEP_DORMANT" && intent.source !== "hand";
        const nextUiState: UISceneState = wakeFromSleep
          ? "PASS_THROUGH_FOCUS"
          : state.uiState;

        if (wakeFromSleep) {
          syncClickThrough(nextUiState);
        }

        set({
          uiState: nextUiState,
          inputCursor: {
            ...state.inputCursor,
            source: intent.source,
            active: nextActive,
          },
        });
        break;
      }
    }
  },

  bindEventBus: () => {
    const unsubIntent = maestroBus.onIntent((intent) => {
      get().dispatchIntent(intent);
    });
    const unsubTelemetry = maestroBus.onTelemetry((frame) => {
      get().setTelemetry(frame);
    });
    return () => {
      unsubIntent();
      unsubTelemetry();
    };
  },
}));
