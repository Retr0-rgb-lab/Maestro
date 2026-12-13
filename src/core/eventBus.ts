import type { GestureIntent, HandTelemetryFrame } from "./types";

type IntentListener = (intent: GestureIntent) => void;
type TelemetryListener = (frame: HandTelemetryFrame) => void;

class MaestroEventBus {
  private intentListeners = new Set<IntentListener>();
  private telemetryListeners = new Set<TelemetryListener>();

  emitIntent(intent: GestureIntent): void {
    for (const listener of this.intentListeners) {
      listener(intent);
    }
  }

  onIntent(listener: IntentListener): () => void {
    this.intentListeners.add(listener);
    return () => {
      this.intentListeners.delete(listener);
    };
  }

  emitTelemetry(frame: HandTelemetryFrame): void {
    for (const listener of this.telemetryListeners) {
      listener(frame);
    }
  }

  onTelemetry(listener: TelemetryListener): () => void {
    this.telemetryListeners.add(listener);
    return () => {
      this.telemetryListeners.delete(listener);
    };
  }
}

export const maestroBus = new MaestroEventBus();
