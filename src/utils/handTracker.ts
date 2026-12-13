import {
  FilesetResolver,
  HandLandmarker,
  type NormalizedLandmark,
} from "@mediapipe/tasks-vision";
import type { AirControlPayload } from "./macAgentClient.ts";

export type HandControlMode = "hud" | "desktop";

export type HandGestureType =
  | "none"
  | "pointer"
  | "pinch"
  | "drag"
  | "right_click"
  | "scroll"
  | "open_palm"
  | "closed_fist"
  | "swipe_left"
  | "swipe_right"
  | "mission_control";

export interface AirMouseZoneBox {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
}

export interface AirMouseConfig {
  smoothing: number; // 0.15 (raw) .. 0.95 (ultra steady)
  deadzone: number; // 0.001 .. 0.025 normalized radius
  cursorSpeed: number; // 0.6 .. 2.2 gain multiplier
  pinchThreshold: number; // 0.22 .. 0.55 thumb-index ratio
  dragHoldMs: number; // 180 .. 750 ms before drag engages
  dragSpeed: number; // 0.5 .. 1.8 multiplier while dragging
  scrollSpeed: number; // 0.4 .. 2.5 two-finger scroll multiplier
  zoneBox: AirMouseZoneBox;
}

export const AIR_MOUSE_CONFIG_STORAGE_KEY = "jarvis_air_mouse_config_v1";

export const DEFAULT_AIR_MOUSE_CONFIG: AirMouseConfig = {
  smoothing: 0.65,
  deadzone: 0.006,
  cursorSpeed: 1.15,
  pinchThreshold: 0.37,
  dragHoldMs: 360,
  dragSpeed: 0.95,
  scrollSpeed: 1.25,
  zoneBox: {
    xMin: 0.16,
    xMax: 0.84,
    yMin: 0.16,
    yMax: 0.84,
  },
};

export function clampAirMouseConfig(
  raw: Partial<AirMouseConfig> | null | undefined
): AirMouseConfig {
  const base = DEFAULT_AIR_MOUSE_CONFIG;
  if (!raw) return { ...base, zoneBox: { ...base.zoneBox } };

  const xMin = Math.max(0.04, Math.min(0.42, Number(raw.zoneBox?.xMin ?? base.zoneBox.xMin)));
  const xMax = Math.max(0.58, Math.min(0.96, Number(raw.zoneBox?.xMax ?? base.zoneBox.xMax)));
  const yMin = Math.max(0.04, Math.min(0.42, Number(raw.zoneBox?.yMin ?? base.zoneBox.yMin)));
  const yMax = Math.max(0.58, Math.min(0.96, Number(raw.zoneBox?.yMax ?? base.zoneBox.yMax)));

  return {
    smoothing: Math.max(0.15, Math.min(0.95, Number(raw.smoothing ?? base.smoothing))),
    deadzone: Math.max(0.001, Math.min(0.025, Number(raw.deadzone ?? base.deadzone))),
    cursorSpeed: Math.max(0.6, Math.min(2.2, Number(raw.cursorSpeed ?? base.cursorSpeed))),
    pinchThreshold: Math.max(
      0.22,
      Math.min(0.55, Number(raw.pinchThreshold ?? base.pinchThreshold))
    ),
    dragHoldMs: Math.max(180, Math.min(750, Number(raw.dragHoldMs ?? base.dragHoldMs))),
    dragSpeed: Math.max(0.5, Math.min(1.8, Number(raw.dragSpeed ?? base.dragSpeed))),
    scrollSpeed: Math.max(0.4, Math.min(2.5, Number(raw.scrollSpeed ?? base.scrollSpeed))),
    zoneBox: {
      xMin,
      xMax: Math.max(xMin + 0.2, xMax),
      yMin,
      yMax: Math.max(yMin + 0.2, yMax),
    },
  };
}

export function loadAirMouseConfig(): AirMouseConfig {
  try {
    const saved = localStorage.getItem(AIR_MOUSE_CONFIG_STORAGE_KEY);
    if (!saved) return clampAirMouseConfig(null);
    return clampAirMouseConfig(JSON.parse(saved) as Partial<AirMouseConfig>);
  } catch {
    return clampAirMouseConfig(null);
  }
}

export function saveAirMouseConfig(cfg: AirMouseConfig): AirMouseConfig {
  const clean = clampAirMouseConfig(cfg);
  try {
    localStorage.setItem(AIR_MOUSE_CONFIG_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // ignore storage quota errors
  }
  return clean;
}

export interface HandTrackingFrame {
  handDetected: boolean;
  landmarks: NormalizedLandmark[][];
  gesture: HandGestureType;
  gestureLabel: string;
  pointer: { x: number; y: number } | null;
  rawAnchor: { x: number; y: number } | null;
  pinchRatio: number;
  tiltX: number;
  tiltY: number;
  pinchScale: number;
  isPinching: boolean;
  holdProgress: number;
  triggeredAction:
    | "open_palm"
    | "closed_fist"
    | "swipe_left"
    | "swipe_right"
    | "mission_control"
    | null;
  desktopEvents: AirControlPayload[];
  desktopPaused: boolean;
}

const WASM_CDN =
  "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0/wasm";
const HAND_MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/latest/hand_landmarker.task";

export async function createHandLandmarker(): Promise<HandLandmarker> {
  const vision = await FilesetResolver.forVisionTasks(WASM_CDN);

  try {
    return await HandLandmarker.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath: HAND_MODEL_URL,
        delegate: "GPU",
      },
      runningMode: "VIDEO",
      numHands: 2,
      minHandDetectionConfidence: 0.55,
      minHandPresenceConfidence: 0.55,
      minTrackingConfidence: 0.55,
    });
  } catch {
    return await HandLandmarker.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath: HAND_MODEL_URL,
        delegate: "CPU",
      },
      runningMode: "VIDEO",
      numHands: 2,
      minHandDetectionConfidence: 0.55,
      minHandPresenceConfidence: 0.55,
      minTrackingConfidence: 0.55,
    });
  }
}

function dist2d(a: NormalizedLandmark, b: NormalizedLandmark): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function isFingerExtended(
  hand: NormalizedLandmark[],
  tipIdx: number,
  pipIdx: number
): boolean {
  const wrist = hand[0];
  return dist2d(hand[tipIdx], wrist) > dist2d(hand[pipIdx], wrist) * 1.12;
}

function isFingerCurled(
  hand: NormalizedLandmark[],
  tipIdx: number,
  pipIdx: number
): boolean {
  const wrist = hand[0];
  return dist2d(hand[tipIdx], wrist) < dist2d(hand[pipIdx], wrist) * 1.02;
}

function isFingerTightFist(
  hand: NormalizedLandmark[],
  tipIdx: number,
  pipIdx: number
): boolean {
  const wrist = hand[0];
  return dist2d(hand[tipIdx], wrist) < dist2d(hand[pipIdx], wrist) * 0.92;
}

class OneEuroScalarFilter {
  private prevX: number | null = null;
  private prevDx = 0;

  reset(initialVal?: number): void {
    this.prevX = initialVal ?? null;
    this.prevDx = 0;
  }

  private alpha(cutoffHz: number, dt: number): number {
    const tau = 1 / (2 * Math.PI * Math.max(0.01, cutoffHz));
    return 1 / (1 + tau / Math.max(1 / 240, dt));
  }

  filter(x: number, dt: number, minCutoffHz: number, beta: number): number {
    if (this.prevX === null) {
      this.prevX = x;
      this.prevDx = 0;
      return x;
    }

    const dx = (x - this.prevX) / Math.max(1 / 240, dt);
    const aD = this.alpha(1.0, dt);
    const dxHat = aD * dx + (1 - aD) * this.prevDx;
    this.prevDx = dxHat;

    const cutoff = minCutoffHz + beta * Math.abs(dxHat);
    const a = this.alpha(cutoff, dt);
    const out = a * x + (1 - a) * this.prevX;
    this.prevX = out;
    return out;
  }
}

export class HandGestureEngine {
  private config: AirMouseConfig = loadAirMouseConfig();

  private smoothTiltX = 0;
  private smoothTiltY = 0;
  private smoothScale = 1;
  private smoothPtrX = 0.5;
  private smoothPtrY = 0.5;
  private lastSampleMs = 0;

  private euroX = new OneEuroScalarFilter();
  private euroY = new OneEuroScalarFilter();

  private wristHistory: Array<{ x: number; y: number; t: number }> = [];
  private lastSwipeTime = 0;

  private holdKind: "open_palm" | "closed_fist" | "mission_control" | null = null;
  private holdStartTime = 0;
  private holdFiredForCurrent = false;
  private lastActionTime = 0;

  // Desktop air-mouse state
  private desktopPaused = false;
  private isPinchActive = false;
  private pinchStartMs = 0;
  private lastPinchReleaseMs = 0;
  private pinchStartPos = { x: 0.5, y: 0.5 };
  private isDragging = false;
  private lastClickMs = 0;
  private isRightPinchActive = false;
  private prevScrollPos: { x: number; y: number } | null = null;
  private lastMoveSentMs = 0;

  public setConfig(next: AirMouseConfig): void {
    this.config = clampAirMouseConfig(next);
  }

  public getConfig(): AirMouseConfig {
    return this.config;
  }

  reset(): void {
    this.smoothTiltX = 0;
    this.smoothTiltY = 0;
    this.smoothScale = 1;
    this.lastSampleMs = 0;
    this.euroX.reset();
    this.euroY.reset();
    this.wristHistory = [];
    this.holdKind = null;
    this.holdFiredForCurrent = false;
    this.isPinchActive = false;
    this.isRightPinchActive = false;
    this.isDragging = false;
    this.prevScrollPos = null;
  }

  /**
   * Maps smoothed raw camera coordinates [zoneBox] + speed gain into
   * the macOS Python agent's expected [0.12..0.88] normalized display window.
   */
  private mapToMacDisplayNorm(nx: number, ny: number): { x: number; y: number } {
    const { zoneBox, cursorSpeed } = this.config;
    const spanX = Math.max(0.18, zoneBox.xMax - zoneBox.xMin);
    const spanY = Math.max(0.18, zoneBox.yMax - zoneBox.yMin);
    const centerX = (zoneBox.xMin + zoneBox.xMax) * 0.5;
    const centerY = (zoneBox.yMin + zoneBox.yMax) * 0.5;

    const u = ((nx - centerX) / (spanX * 0.5)) * cursorSpeed * 0.5 + 0.5;
    const v = ((ny - centerY) / (spanY * 0.5)) * cursorSpeed * 0.5 + 0.5;

    const clampedU = Math.max(0, Math.min(1, u));
    const clampedV = Math.max(0, Math.min(1, v));

    // Align cleanly with Python _norm_to_point inner 0.12..0.88 screen map
    return {
      x: 0.12 + clampedU * 0.76,
      y: 0.12 + clampedV * 0.76,
    };
  }

  process(
    landmarks: NormalizedLandmark[][],
    nowMs: number,
    mode: HandControlMode = "hud"
  ): HandTrackingFrame {
    const dt =
      this.lastSampleMs > 0
        ? Math.min(0.08, Math.max(1 / 120, (nowMs - this.lastSampleMs) / 1000))
        : 1 / 60;
    this.lastSampleMs = nowMs;

    if (!landmarks || landmarks.length === 0) {
      this.smoothTiltX *= 0.88;
      this.smoothTiltY *= 0.88;
      this.smoothScale = this.smoothScale * 0.92 + 1 * 0.08;
      this.holdKind = null;
      this.holdFiredForCurrent = false;
      this.wristHistory = [];
      this.prevScrollPos = null;
      this.isRightPinchActive = false;

      const cleanupEvents: AirControlPayload[] = [];
      if (this.isDragging) {
        const mapped = this.mapToMacDisplayNorm(this.smoothPtrX, this.smoothPtrY);
        cleanupEvents.push({
          action: "mouse_up",
          nx: mapped.x,
          ny: mapped.y,
        });
        this.isDragging = false;
      }
      this.isPinchActive = false;

      return {
        handDetected: false,
        landmarks: [],
        gesture: "none",
        gestureLabel: this.desktopPaused ? "CURSOR LOCKED" : "AWAITING HAND",
        pointer: null,
        rawAnchor: null,
        pinchRatio: 1,
        tiltX: this.smoothTiltX,
        tiltY: this.smoothTiltY,
        pinchScale: this.smoothScale,
        isPinching: false,
        holdProgress: 0,
        triggeredAction: null,
        desktopEvents: cleanupEvents,
        desktopPaused: this.desktopPaused,
      };
    }

    const hand = landmarks[0];
    const wrist = hand[0];
    const thumbTip = hand[4];
    const indexMcp = hand[5];
    const indexTip = hand[8];
    const middleMcp = hand[9];
    const middleTip = hand[12];

    // Palm knuckle anchor keeps cursor rock-solid while thumb/index pinch
    const rawAnchorX =
      mode === "desktop"
        ? 1 - (indexMcp.x * 0.6 + middleMcp.x * 0.4)
        : 1 - indexTip.x;
    const rawAnchorY =
      mode === "desktop"
        ? indexMcp.y * 0.6 + middleMcp.y * 0.4
        : indexTip.y;

    const handScale = Math.max(0.06, dist2d(wrist, middleMcp));
    const pinchRatio = dist2d(thumbTip, indexTip) / handScale;
    const middlePinchRatio = dist2d(thumbTip, middleTip) / handScale;

    const triggerRatio = this.config.pinchThreshold;
    const releaseRatio = Math.min(0.68, triggerRatio + 0.12);
    const isPinching = this.isPinchActive
      ? pinchRatio < releaseRatio
      : pinchRatio < triggerRatio;

    const indexExt = isFingerExtended(hand, 8, 6);
    const middleExt = isFingerExtended(hand, 12, 10);
    const ringExt = isFingerExtended(hand, 16, 14);
    const pinkyExt = isFingerExtended(hand, 20, 18);

    const indexCurled = isFingerCurled(hand, 8, 6);
    const middleCurled = isFingerCurled(hand, 12, 10);
    const ringCurled = isFingerCurled(hand, 16, 14);
    const pinkyCurled = isFingerCurled(hand, 20, 18);

    const isOpenPalm =
      indexExt && middleExt && ringExt && pinkyExt && !isPinching;

    const isTightFist =
      !isPinching &&
      !this.isPinchActive &&
      isFingerTightFist(hand, 8, 6) &&
      isFingerTightFist(hand, 12, 10) &&
      isFingerTightFist(hand, 16, 14) &&
      isFingerTightFist(hand, 20, 18) &&
      nowMs - this.lastPinchReleaseMs > 450;

    const isClosedFist =
      mode === "desktop"
        ? isTightFist
        : indexCurled && middleCurled && ringCurled && pinkyCurled && !isPinching;

    const isTwoFingerScroll =
      mode === "desktop" &&
      indexExt &&
      middleExt &&
      ringCurled &&
      pinkyCurled &&
      !isPinching;

    // One-Euro Adaptive Velocity Filtering + Deadzone + Pinch-Click Stabilization
    const freezeForClick =
      mode === "desktop" && isPinching && nowMs - this.pinchStartMs < 115;

    if (!freezeForClick) {
      // Higher smoothing => lower minCutoff (steadier); lower smoothing => crisp immediate response
      const smoothFactor = this.config.smoothing;
      const minCutoffHz = 0.7 + (1 - smoothFactor) * 4.4;
      const beta = 10 + (1 - smoothFactor) * 28;

      const filteredX = this.euroX.filter(rawAnchorX, dt, minCutoffHz, beta);
      const filteredY = this.euroY.filter(rawAnchorY, dt, minCutoffHz, beta);

      const distMoved = Math.hypot(
        filteredX - this.smoothPtrX,
        filteredY - this.smoothPtrY
      );
      if (distMoved > this.config.deadzone) {
        if (this.isDragging && this.config.dragSpeed !== 1) {
          const dragGain = Math.max(0.4, Math.min(1.6, this.config.dragSpeed));
          this.smoothPtrX = Math.max(
            0,
            Math.min(1, this.smoothPtrX + (filteredX - this.smoothPtrX) * dragGain)
          );
          this.smoothPtrY = Math.max(
            0,
            Math.min(1, this.smoothPtrY + (filteredY - this.smoothPtrY) * dragGain)
          );
        } else {
          this.smoothPtrX = filteredX;
          this.smoothPtrY = filteredY;
        }
      }
    }

    const targetTiltX = (this.smoothPtrX - 0.5) * 2;
    const targetTiltY = (this.smoothPtrY - 0.5) * 2;
    this.smoothTiltX = this.smoothTiltX * 0.72 + targetTiltX * 0.28;
    this.smoothTiltY = this.smoothTiltY * 0.72 + targetTiltY * 0.28;

    const targetScale = isPinching
      ? 1.24
      : isOpenPalm
        ? Math.min(1.32, Math.max(0.86, 0.85 + pinchRatio * 0.28))
        : 1;
    this.smoothScale = this.smoothScale * 0.8 + targetScale * 0.2;

    const mirroredWristX = 1 - wrist.x;
    this.wristHistory.push({ x: mirroredWristX, y: wrist.y, t: nowMs });
    this.wristHistory = this.wristHistory.filter((p) => nowMs - p.t <= 280);

    if (mode === "hud") {
      return this.processHudMode(
        landmarks,
        nowMs,
        rawAnchorX,
        rawAnchorY,
        pinchRatio,
        isPinching,
        isOpenPalm,
        isClosedFist,
        mirroredWristX
      );
    }

    return this.processDesktopMode(
      landmarks,
      nowMs,
      rawAnchorX,
      rawAnchorY,
      pinchRatio,
      isPinching,
      middlePinchRatio,
      indexExt,
      middleExt,
      ringExt,
      pinkyExt,
      middleCurled,
      ringCurled,
      pinkyCurled,
      isClosedFist,
      isTwoFingerScroll,
      mirroredWristX
    );
  }

  private processHudMode(
    landmarks: NormalizedLandmark[][],
    nowMs: number,
    rawAnchorX: number,
    rawAnchorY: number,
    pinchRatio: number,
    isPinching: boolean,
    isOpenPalm: boolean,
    isClosedFist: boolean,
    mirroredWristX: number
  ): HandTrackingFrame {
    this.isPinchActive = isPinching;
    let triggeredAction: HandTrackingFrame["triggeredAction"] = null;
    let gesture: HandGestureType = "pointer";
    let gestureLabel = "POINTER ACTIVE";

    if (
      this.wristHistory.length >= 4 &&
      nowMs - this.lastSwipeTime > 900 &&
      !isClosedFist
    ) {
      const oldest = this.wristHistory[0];
      const dx = mirroredWristX - oldest.x;
      const dt = Math.max(1, nowMs - oldest.t);
      if (Math.abs(dx) > 0.24 && dt < 280) {
        this.lastSwipeTime = nowMs;
        this.wristHistory = [];
        triggeredAction = dx > 0 ? "swipe_right" : "swipe_left";
        gesture = triggeredAction;
        gestureLabel = dx > 0 ? "SWIPE RIGHT" : "SWIPE LEFT";
      }
    }

    let holdProgress = 0;
    const currentHold: "open_palm" | "closed_fist" | null = isClosedFist
      ? "closed_fist"
      : isOpenPalm
        ? "open_palm"
        : null;

    if (currentHold) {
      if (this.holdKind !== currentHold) {
        this.holdKind = currentHold;
        this.holdStartTime = nowMs;
        this.holdFiredForCurrent = false;
      }
      const thresholdMs = currentHold === "closed_fist" ? 600 : 700;
      holdProgress = Math.min(1, (nowMs - this.holdStartTime) / thresholdMs);

      if (
        holdProgress >= 1 &&
        !this.holdFiredForCurrent &&
        nowMs - this.lastActionTime > 1200
      ) {
        this.holdFiredForCurrent = true;
        this.lastActionTime = nowMs;
        triggeredAction = currentHold;
      }

      if (!triggeredAction) {
        gesture = currentHold;
        gestureLabel =
          currentHold === "closed_fist" ? "FIST LOCKING" : "PALM HOLD";
      } else if (triggeredAction === "closed_fist") {
        gesture = "closed_fist";
        gestureLabel = "COMMAND EXECUTED";
      } else if (triggeredAction === "open_palm") {
        gesture = "open_palm";
        gestureLabel = "AUDIO TOGGLED";
      }
    } else {
      this.holdKind = null;
      this.holdFiredForCurrent = false;
      if (isPinching && gesture === "pointer") {
        gesture = "pinch";
        gestureLabel = "PINCH · ZOOM";
      }
    }

    return {
      handDetected: true,
      landmarks,
      gesture,
      gestureLabel,
      pointer: { x: this.smoothPtrX, y: this.smoothPtrY },
      rawAnchor: { x: rawAnchorX, y: rawAnchorY },
      pinchRatio,
      tiltX: this.smoothTiltX,
      tiltY: this.smoothTiltY,
      pinchScale: this.smoothScale,
      isPinching,
      holdProgress,
      triggeredAction,
      desktopEvents: [],
      desktopPaused: false,
    };
  }

  private processDesktopMode(
    landmarks: NormalizedLandmark[][],
    nowMs: number,
    rawAnchorX: number,
    rawAnchorY: number,
    pinchRatio: number,
    isPinching: boolean,
    middlePinchRatio: number,
    indexExt: boolean,
    middleExt: boolean,
    ringExt: boolean,
    pinkyExt: boolean,
    middleCurled: boolean,
    ringCurled: boolean,
    pinkyCurled: boolean,
    isTightFist: boolean,
    isTwoFingerScroll: boolean,
    mirroredWristX: number
  ): HandTrackingFrame {
    const desktopEvents: AirControlPayload[] = [];
    let gesture: HandGestureType = "pointer";
    let gestureLabel = this.desktopPaused
      ? "AIR MOUSE LOCKED"
      : "CURSOR ACTIVE";
    let holdProgress = 0;
    let triggeredAction: HandTrackingFrame["triggeredAction"] = null;

    const mapped = this.mapToMacDisplayNorm(this.smoothPtrX, this.smoothPtrY);

    // 1. Tight fist (held 950ms, never during pinch) toggles Air Mouse Lock
    if (isTightFist) {
      this.prevScrollPos = null;
      if (this.holdKind !== "closed_fist") {
        this.holdKind = "closed_fist";
        this.holdStartTime = nowMs;
        this.holdFiredForCurrent = false;
      }
      holdProgress = Math.min(1, (nowMs - this.holdStartTime) / 950);
      if (
        holdProgress >= 1 &&
        !this.holdFiredForCurrent &&
        nowMs - this.lastActionTime > 1200
      ) {
        this.holdFiredForCurrent = true;
        this.lastActionTime = nowMs;
        this.desktopPaused = !this.desktopPaused;
      }
      gesture = "closed_fist";
      gestureLabel = this.desktopPaused
        ? "LOCKED · FIST TO UNLOCK"
        : "LOCKING...";

      if (this.isDragging) {
        desktopEvents.push({
          action: "mouse_up",
          nx: mapped.x,
          ny: mapped.y,
        });
        this.isDragging = false;
      }
      this.isPinchActive = false;

      return {
        handDetected: true,
        landmarks,
        gesture,
        gestureLabel,
        pointer: { x: this.smoothPtrX, y: this.smoothPtrY },
        rawAnchor: { x: rawAnchorX, y: rawAnchorY },
        pinchRatio,
        tiltX: this.smoothTiltX,
        tiltY: this.smoothTiltY,
        pinchScale: this.smoothScale,
        isPinching: false,
        holdProgress,
        triggeredAction: null,
        desktopEvents,
        desktopPaused: this.desktopPaused,
      };
    } else if (this.holdKind === "closed_fist") {
      this.holdKind = null;
      this.holdFiredForCurrent = false;
    }

    if (this.desktopPaused) {
      return {
        handDetected: true,
        landmarks,
        gesture: "none",
        gestureLabel: "LOCKED · HOLD FIST TO UNLOCK",
        pointer: { x: this.smoothPtrX, y: this.smoothPtrY },
        rawAnchor: { x: rawAnchorX, y: rawAnchorY },
        pinchRatio,
        tiltX: this.smoothTiltX,
        tiltY: this.smoothTiltY,
        pinchScale: this.smoothScale,
        isPinching: false,
        holdProgress: 0,
        triggeredAction: null,
        desktopEvents,
        desktopPaused: true,
      };
    }

    // 2. Two-finger pose -> Configurable Smooth Scroll
    if (isTwoFingerScroll) {
      if (this.prevScrollPos) {
        const deltaY = this.smoothPtrY - this.prevScrollPos.y;
        const deltaX = this.smoothPtrX - this.prevScrollPos.x;
        if (Math.abs(deltaY) > 0.0028 || Math.abs(deltaX) > 0.0028) {
          const mult = this.config.scrollSpeed;
          desktopEvents.push({
            action: "scroll",
            dy: Math.round(-deltaY * 1100 * mult),
            dx: Math.round(-deltaX * 900 * mult),
          });
        }
      }
      this.prevScrollPos = { x: this.smoothPtrX, y: this.smoothPtrY };
      return {
        handDetected: true,
        landmarks,
        gesture: "scroll",
        gestureLabel: "SCROLLING",
        pointer: { x: this.smoothPtrX, y: this.smoothPtrY },
        rawAnchor: { x: rawAnchorX, y: rawAnchorY },
        pinchRatio,
        tiltX: this.smoothTiltX,
        tiltY: this.smoothTiltY,
        pinchScale: this.smoothScale,
        isPinching: false,
        holdProgress: 0,
        triggeredAction: null,
        desktopEvents,
        desktopPaused: false,
      };
    } else {
      this.prevScrollPos = null;
    }

    // 2b. Three-finger swipe macro -> Switch macOS Space / Slides
    const isThreeFingerSwipePose =
      indexExt && middleExt && ringExt && pinkyCurled && !isPinching && !this.isDragging;
    if (
      isThreeFingerSwipePose &&
      this.wristHistory.length >= 4 &&
      nowMs - this.lastSwipeTime > 950
    ) {
      const oldest = this.wristHistory[0];
      const dx = mirroredWristX - oldest.x;
      const dtSwipe = Math.max(1, nowMs - oldest.t);
      if (Math.abs(dx) > 0.21 && dtSwipe < 280) {
        this.lastSwipeTime = nowMs;
        this.wristHistory = [];
        const isRight = dx > 0;
        triggeredAction = isRight ? "swipe_right" : "swipe_left";
        gesture = triggeredAction;
        gestureLabel = isRight ? "3F SWIPE · NEXT SPACE" : "3F SWIPE · PREV SPACE";
        desktopEvents.push({
          action: isRight ? "space_right" : "space_left",
        });
        return {
          handDetected: true,
          landmarks,
          gesture,
          gestureLabel,
          pointer: { x: this.smoothPtrX, y: this.smoothPtrY },
          rawAnchor: { x: rawAnchorX, y: rawAnchorY },
          pinchRatio,
          tiltX: this.smoothTiltX,
          tiltY: this.smoothTiltY,
          pinchScale: this.smoothScale,
          isPinching: false,
          holdProgress: 0,
          triggeredAction,
          desktopEvents,
          desktopPaused: false,
        };
      }
    }

    // 2c. Cyber Horns pose (Index + Pinky extended, Middle + Ring curled) -> Mission Control
    const isHornsPose =
      indexExt &&
      pinkyExt &&
      middleCurled &&
      ringCurled &&
      !isPinching &&
      !this.isDragging;
    if (isHornsPose) {
      if (this.holdKind !== "mission_control") {
        this.holdKind = "mission_control";
        this.holdStartTime = nowMs;
        this.holdFiredForCurrent = false;
      }
      holdProgress = Math.min(1, (nowMs - this.holdStartTime) / 680);
      if (
        holdProgress >= 1 &&
        !this.holdFiredForCurrent &&
        nowMs - this.lastActionTime > 1400
      ) {
        this.holdFiredForCurrent = true;
        this.lastActionTime = nowMs;
        triggeredAction = "mission_control";
        desktopEvents.push({ action: "mission_control" });
      }
      gesture = "mission_control";
      gestureLabel = triggeredAction ? "MISSION CONTROL" : "HORNS · MISSION CTRL";
      return {
        handDetected: true,
        landmarks,
        gesture,
        gestureLabel,
        pointer: { x: this.smoothPtrX, y: this.smoothPtrY },
        rawAnchor: { x: rawAnchorX, y: rawAnchorY },
        pinchRatio,
        tiltX: this.smoothTiltX,
        tiltY: this.smoothTiltY,
        pinchScale: this.smoothScale,
        isPinching: false,
        holdProgress,
        triggeredAction,
        desktopEvents,
        desktopPaused: false,
      };
    } else if (this.holdKind === "mission_control") {
      this.holdKind = null;
      this.holdFiredForCurrent = false;
    }

    // 3. Edge-triggered Right Click (Middle + Thumb pinch)
    const canRightPinch = indexExt && ringExt && pinkyExt && !isPinching;
    if (
      canRightPinch &&
      middlePinchRatio < this.config.pinchThreshold &&
      !this.isRightPinchActive
    ) {
      this.isRightPinchActive = true;
      desktopEvents.push({
        action: "right_click",
        nx: mapped.x,
        ny: mapped.y,
      });
      gesture = "right_click";
      gestureLabel = "RIGHT CLICK";
    } else if (middlePinchRatio > this.config.pinchThreshold + 0.14 || !canRightPinch) {
      this.isRightPinchActive = false;
    }

    // 4. Thumb + Index pinch -> Left Click / Double Click / Drag & Drop
    if (isPinching && !this.isPinchActive) {
      this.isPinchActive = true;
      this.pinchStartMs = nowMs;
      this.pinchStartPos = { x: this.smoothPtrX, y: this.smoothPtrY };
      this.isDragging = false;
      gesture = "pinch";
      gestureLabel = "CLICK READY";
    } else if (isPinching && this.isPinchActive) {
      const heldMs = nowMs - this.pinchStartMs;
      const movedSincePinch = Math.hypot(
        this.smoothPtrX - this.pinchStartPos.x,
        this.smoothPtrY - this.pinchStartPos.y
      );
      if (
        !this.isDragging &&
        (heldMs > this.config.dragHoldMs || movedSincePinch > 0.045)
      ) {
        this.isDragging = true;
        desktopEvents.push({
          action: "mouse_down",
          nx: mapped.x,
          ny: mapped.y,
        });
      }
      gesture = this.isDragging ? "drag" : "pinch";
      gestureLabel = this.isDragging ? "DRAGGING" : "LEFT HOLD";
    } else if (!isPinching && this.isPinchActive) {
      this.isPinchActive = false;
      this.lastPinchReleaseMs = nowMs;
      if (this.isDragging) {
        this.isDragging = false;
        desktopEvents.push({
          action: "mouse_up",
          nx: mapped.x,
          ny: mapped.y,
        });
        gestureLabel = "RELEASED";
      } else {
        if (nowMs - this.lastClickMs < 400) {
          this.lastClickMs = 0;
          desktopEvents.push({
            action: "double_click",
            nx: mapped.x,
            ny: mapped.y,
          });
          gestureLabel = "DOUBLE CLICK";
        } else {
          this.lastClickMs = nowMs;
          desktopEvents.push({
            action: "click",
            nx: mapped.x,
            ny: mapped.y,
          });
          gestureLabel = "LEFT CLICK";
        }
      }
    }

    // 5. Stream cursor move at ~35Hz max
    if (nowMs - this.lastMoveSentMs >= 26) {
      this.lastMoveSentMs = nowMs;
      desktopEvents.push({
        action: "move",
        nx: mapped.x,
        ny: mapped.y,
        dragging: this.isDragging,
      });
    }

    return {
      handDetected: true,
      landmarks,
      gesture,
      gestureLabel,
      pointer: { x: this.smoothPtrX, y: this.smoothPtrY },
      rawAnchor: { x: rawAnchorX, y: rawAnchorY },
      pinchRatio,
      tiltX: this.smoothTiltX,
      tiltY: this.smoothTiltY,
      pinchScale: this.smoothScale,
      isPinching,
      holdProgress,
      triggeredAction,
      desktopEvents,
      desktopPaused: false,
    };
  }
}

export function drawHandSkeletonOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  hands: NormalizedLandmark[][],
  accentMode: boolean
): void {
  if (hands.length === 0) return;

  const connections = HandLandmarker.HAND_CONNECTIONS;
  const strokeColor = accentMode
    ? "rgba(255, 30, 45, 0.98)"
    : "rgba(232, 34, 46, 0.78)";
  const jointColor = accentMode ? "#FF3B47" : "#FF1E2D";

  for (const hand of hands) {
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = strokeColor;

    for (const conn of connections) {
      const a = hand[conn.start];
      const b = hand[conn.end];
      if (!a || !b) continue;
      ctx.beginPath();
      ctx.moveTo((1 - a.x) * width, a.y * height);
      ctx.lineTo((1 - b.x) * width, b.y * height);
      ctx.stroke();
    }

    for (let i = 0; i < hand.length; i++) {
      const lm = hand[i];
      const x = (1 - lm.x) * width;
      const y = lm.y * height;
      ctx.beginPath();
      ctx.arc(x, y, i === 4 || i === 8 ? 3.8 : 2.1, 0, Math.PI * 2);
      ctx.fillStyle = i === 4 || i === 8 ? "#FF1E2D" : jointColor;
      ctx.fill();
    }
  }
}

export function drawAirMouseZoneOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  zoneBox: AirMouseZoneBox,
  paused: boolean
): void {
  const x = zoneBox.xMin * width;
  const y = zoneBox.yMin * height;
  const bw = (zoneBox.xMax - zoneBox.xMin) * width;
  const bh = (zoneBox.yMax - zoneBox.yMin) * height;

  ctx.save();
  ctx.strokeStyle = paused
    ? "rgba(255, 30, 45, 0.22)"
    : "rgba(255, 30, 45, 0.48)";
  ctx.lineWidth = 1;
  ctx.setLineDash([5, 5]);
  ctx.strokeRect(x, y, bw, bh);

  // Corner L-brackets
  const c = 12;
  ctx.setLineDash([]);
  ctx.strokeStyle = paused ? "#5E1118" : "#FF1E2D";
  ctx.lineWidth = 2;

  ctx.beginPath();
  // Top-left
  ctx.moveTo(x, y + c);
  ctx.lineTo(x, y);
  ctx.lineTo(x + c, y);
  // Top-right
  ctx.moveTo(x + bw - c, y);
  ctx.lineTo(x + bw, y);
  ctx.lineTo(x + bw, y + c);
  // Bottom-left
  ctx.moveTo(x, y + bh - c);
  ctx.lineTo(x, y + bh);
  ctx.lineTo(x + c, y + bh);
  // Bottom-right
  ctx.moveTo(x + bw - c, y + bh);
  ctx.lineTo(x + bw, y + bh);
  ctx.lineTo(x + bw, y + bh - c);
  ctx.stroke();

  ctx.font = "10px 'JetBrains Mono', monospace";
  ctx.fillStyle = paused ? "#5E1118" : "#FF1E2D";
  ctx.fillText("AIR_MOUSE_ZONE", x + 6, Math.max(14, y - 6));
  ctx.restore();
}
