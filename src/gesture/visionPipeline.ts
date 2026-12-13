import {
  FilesetResolver,
  HandLandmarker,
  type HandLandmarkerResult,
} from "@mediapipe/tasks-vision";
import type { DetectedHand, GestureIntent, HandSide } from "../core/types";
import { GestureEngine } from "./gestureEngine";

export type VisionStatus =
  | "idle"
  | "initializing"
  | "running"
  | "no-camera"
  | "permission-denied"
  | "model-error";

export interface VisionPipelineOptions {
  engine?: GestureEngine;
  wasmPath?: string;
  modelAssetPath?: string;
  minHandDetectionConfidence?: number;
  minHandPresenceConfidence?: number;
  minTrackingConfidence?: number;
}

type StatusListener = (status: VisionStatus, errorMessage: string | null) => void;

const DEFAULT_WASM_PATH =
  "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm";
const DEFAULT_MODEL_PATH =
  "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";

function parseHandedness(rawName: string | undefined): HandSide {
  return rawName === "Left" ? "Left" : "Right";
}

export function mapMediaPipeResultToDetectedHands(
  result: HandLandmarkerResult,
): DetectedHand[] {
  const count = result.landmarks.length;
  const hands: DetectedHand[] = [];

  for (let i = 0; i < count; i++) {
    const landmarks = result.landmarks[i];
    const worldLandmarks = result.worldLandmarks[i] ?? landmarks;
    const category = result.handedness[i]?.[0];
    if (!landmarks || landmarks.length < 21) {
      continue;
    }

    hands.push({
      handedness: parseHandedness(category?.categoryName),
      score: category?.score ?? 1,
      landmarks: landmarks.map((lm) => ({ x: lm.x, y: lm.y, z: lm.z })),
      worldLandmarks: worldLandmarks.map((lm) => ({ x: lm.x, y: lm.y, z: lm.z })),
    });
  }

  return hands;
}

function classifyCameraError(err: unknown): {
  status: VisionStatus;
  message: string;
} {
  if (err instanceof Error) {
    if (
      err.name === "NotAllowedError" ||
      err.name === "PermissionDeniedError" ||
      err.name === "SecurityError"
    ) {
      return { status: "permission-denied", message: err.message };
    }
    if (
      err.name === "NotFoundError" ||
      err.name === "DevicesNotFoundError" ||
      err.name === "OverconstrainedError" ||
      err.name === "NotReadableError"
    ) {
      return { status: "no-camera", message: err.message };
    }
    return { status: "no-camera", message: err.message };
  }
  return { status: "no-camera", message: "Unable to access webcam" };
}

/**
 * Webcam capture + MediaPipe HandLandmarker (WebGL2 GPU) vision pipeline feeding GestureEngine.
 * Fails gracefully with typed status codes when webcam or offline WASM/model assets are unavailable.
 */
export class VisionPipeline {
  readonly engine: GestureEngine;

  private readonly wasmPath: string;
  private readonly modelAssetPath: string;
  private readonly minHandDetectionConfidence: number;
  private readonly minHandPresenceConfidence: number;
  private readonly minTrackingConfidence: number;

  private status: VisionStatus = "idle";
  private errorMessage: string | null = null;
  private statusListeners = new Set<StatusListener>();

  private landmarker: HandLandmarker | null = null;
  private stream: MediaStream | null = null;
  private videoElement: HTMLVideoElement | null = null;
  private ownsVideoElement = false;
  private rafId: number | null = null;
  private lastVideoTimestampMs = -1;
  private running = false;

  constructor(options: VisionPipelineOptions = {}) {
    this.engine = options.engine ?? new GestureEngine();
    this.wasmPath = options.wasmPath ?? DEFAULT_WASM_PATH;
    this.modelAssetPath = options.modelAssetPath ?? DEFAULT_MODEL_PATH;
    this.minHandDetectionConfidence = options.minHandDetectionConfidence ?? 0.6;
    this.minHandPresenceConfidence = options.minHandPresenceConfidence ?? 0.6;
    this.minTrackingConfidence = options.minTrackingConfidence ?? 0.5;
  }

  getStatus(): VisionStatus {
    return this.status;
  }

  getErrorMessage(): string | null {
    return this.errorMessage;
  }

  getVideoElement(): HTMLVideoElement | null {
    return this.videoElement;
  }

  onStatusChange(listener: StatusListener): () => void {
    this.statusListeners.add(listener);
    return () => {
      this.statusListeners.delete(listener);
    };
  }

  async start(videoElement?: HTMLVideoElement): Promise<VisionStatus> {
    if (this.status === "running" || this.status === "initializing") {
      return this.status;
    }

    this.setStatus("initializing", null);

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== "function"
    ) {
      this.setStatus("no-camera", "navigator.mediaDevices.getUserMedia is unavailable");
      return this.status;
    }

    // 1. Acquire webcam stream (raw non-mirrored frames so MediaPipe handedness stays accurate)
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 640 },
          height: { ideal: 480 },
          frameRate: { ideal: 30 },
        },
        audio: false,
      });
    } catch (err) {
      const classified = classifyCameraError(err);
      this.setStatus(classified.status, classified.message);
      return this.status;
    }

    // 2. Attach stream to HTMLVideoElement
    try {
      if (videoElement) {
        this.videoElement = videoElement;
        this.ownsVideoElement = false;
      } else if (typeof document !== "undefined") {
        const el = document.createElement("video");
        el.playsInline = true;
        el.muted = true;
        this.videoElement = el;
        this.ownsVideoElement = true;
      } else {
        this.cleanupMedia();
        this.setStatus("no-camera", "DOM document is unavailable for video playback");
        return this.status;
      }

      this.videoElement.srcObject = this.stream;
      await this.videoElement.play();
    } catch (err) {
      this.cleanupMedia();
      const classified = classifyCameraError(err);
      this.setStatus(classified.status, classified.message);
      return this.status;
    }

    // 3. Initialize MediaPipe HandLandmarker (GPU delegate)
    try {
      const vision = await FilesetResolver.forVisionTasks(this.wasmPath);
      this.landmarker = await HandLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: this.modelAssetPath,
          delegate: "GPU",
        },
        runningMode: "VIDEO",
        numHands: 2,
        minHandDetectionConfidence: this.minHandDetectionConfidence,
        minHandPresenceConfidence: this.minHandPresenceConfidence,
        minTrackingConfidence: this.minTrackingConfidence,
      });
    } catch (err) {
      this.cleanupMedia();
      const msg = err instanceof Error ? err.message : "Failed to load HandLandmarker";
      this.setStatus("model-error", msg);
      return this.status;
    }

    // 4. Start inference loop
    this.running = true;
    this.lastVideoTimestampMs = -1;
    this.setStatus("running", null);
    this.scheduleNextFrame();

    return this.status;
  }

  /**
   * Runs a single synchronous detection pass on a video element at timestampMs.
   */
  processVideoFrame(video: HTMLVideoElement, timestampMs: number): GestureIntent[] {
    if (!this.landmarker || video.readyState < 2) {
      return [];
    }
    const monotonicTs =
      timestampMs > this.lastVideoTimestampMs
        ? timestampMs
        : this.lastVideoTimestampMs + 1;
    this.lastVideoTimestampMs = monotonicTs;

    const t0 = typeof performance !== "undefined" ? performance.now() : monotonicTs;
    const result = this.landmarker.detectForVideo(video, monotonicTs);
    const t1 = typeof performance !== "undefined" ? performance.now() : monotonicTs;

    const hands = mapMediaPipeResultToDetectedHands(result);
    return this.engine.processFrame(hands, monotonicTs, Math.max(0, t1 - t0));
  }

  stop(): void {
    this.running = false;
    if (this.rafId !== null && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    if (this.landmarker) {
      try {
        this.landmarker.close();
      } catch {
        // Ignore close errors during teardown
      }
      this.landmarker = null;
    }

    this.cleanupMedia();
    this.lastVideoTimestampMs = -1;
    this.setStatus("idle", null);
  }

  private scheduleNextFrame(): void {
    if (!this.running || typeof requestAnimationFrame !== "function") {
      return;
    }
    this.rafId = requestAnimationFrame((ts) => {
      if (!this.running) {
        return;
      }
      if (this.videoElement && this.videoElement.readyState >= 2) {
        try {
          this.processVideoFrame(this.videoElement, ts);
        } catch (err) {
          const msg = err instanceof Error ? err.message : "Vision inference failed";
          this.stop();
          this.setStatus("model-error", msg);
          return;
        }
      }
      this.scheduleNextFrame();
    });
  }

  private cleanupMedia(): void {
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }
    if (this.videoElement) {
      this.videoElement.srcObject = null;
      if (this.ownsVideoElement) {
        this.videoElement.remove();
      }
      this.videoElement = null;
      this.ownsVideoElement = false;
    }
  }

  private setStatus(status: VisionStatus, errorMessage: string | null): void {
    this.status = status;
    this.errorMessage = errorMessage;
    for (const listener of this.statusListeners) {
      listener(status, errorMessage);
    }
  }
}
