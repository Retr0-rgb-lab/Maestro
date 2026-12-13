import type { NativeWindowInfo } from "./types";

interface TauriInternals {
  invoke: <T = unknown>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
}

declare global {
  interface Window {
    __TAURI_INTERNALS__?: TauriInternals;
  }
}

let lastClickThroughValue: boolean | null = null;
let lastClickThroughAt = 0;
const CLICK_THROUGH_THROTTLE_MS = 65;

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && Boolean(window.__TAURI_INTERNALS__?.invoke);
}

async function safeInvoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T | null> {
  if (!isTauriRuntime()) {
    return null;
  }
  try {
    return await window.__TAURI_INTERNALS__!.invoke<T>(cmd, args);
  } catch (err) {
    console.warn(`[tauriBridge] invoke("${cmd}") failed:`, err);
    return null;
  }
}

export const tauriBridge = {
  async listWindows(): Promise<NativeWindowInfo[]> {
    const res = await safeInvoke<NativeWindowInfo[]>("list_windows");
    return res ?? [];
  },

  async promoteWindow(hwnd?: number): Promise<boolean> {
    if (hwnd === undefined) return false;
    const res = await safeInvoke<boolean>("promote_window", { hwnd });
    return res ?? false;
  },

  async setClickThrough(ignore: boolean): Promise<void> {
    const now = typeof performance !== "undefined" ? performance.now() : Date.now();
    if (lastClickThroughValue === ignore) return;
    if (now - lastClickThroughAt < CLICK_THROUGH_THROTTLE_MS) return;

    lastClickThroughValue = ignore;
    lastClickThroughAt = now;
    await safeInvoke<void>("set_click_through", { ignore });
  },

  async injectLegacyPointer(action: "move" | "left_down" | "left_up" | "right_click", xNorm: number, yNorm: number): Promise<void> {
    await safeInvoke<void>("inject_legacy_pointer", {
      action,
      xNorm,
      yNorm,
    });
  },
};
