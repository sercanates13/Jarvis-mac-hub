import { Crosshair, RotateCcw, Sliders, Target, X } from "lucide-react";
import {
  type AirMouseConfig,
  clampAirMouseConfig,
  DEFAULT_AIR_MOUSE_CONFIG,
} from "../utils/handTracker.ts";
import { cyberAudioFx } from "../utils/cyberAudioFx.ts";
import type { HandTrackerUiStatus } from "./CyberHeadScene.tsx";

interface AirMouseTuningModalProps {
  isOpen: boolean;
  onClose: () => void;
  config: AirMouseConfig;
  onChange: (next: AirMouseConfig) => void;
  handStatus: HandTrackerUiStatus;
  handTrackingEnabled: boolean;
  onEnableAirMouse: () => void;
}

export function AirMouseTuningModal({
  isOpen,
  onClose,
  config,
  onChange,
  handStatus,
  handTrackingEnabled,
  onEnableAirMouse,
}: AirMouseTuningModalProps) {
  if (!isOpen) return null;

  const updateField = <K extends keyof AirMouseConfig>(
    key: K,
    value: AirMouseConfig[K]
  ) => {
    onChange(clampAirMouseConfig({ ...config, [key]: value }));
  };

  const marginX = Math.round(((config.zoneBox.xMin + (1 - config.zoneBox.xMax)) * 0.5) * 100);
  const marginY = Math.round(((config.zoneBox.yMin + (1 - config.zoneBox.yMax)) * 0.5) * 100);

  const handleSetMarginX = (pct: number) => {
    const m = Math.max(0.06, Math.min(0.36, pct / 100));
    const cx = (config.zoneBox.xMin + config.zoneBox.xMax) * 0.5;
    const half = 0.5 - m;
    const xMin = Math.max(0.04, cx - half);
    const xMax = Math.min(0.96, cx + half);
    updateField("zoneBox", { ...config.zoneBox, xMin, xMax });
  };

  const handleSetMarginY = (pct: number) => {
    const m = Math.max(0.06, Math.min(0.36, pct / 100));
    const cy = (config.zoneBox.yMin + config.zoneBox.yMax) * 0.5;
    const half = 0.5 - m;
    const yMin = Math.max(0.04, cy - half);
    const yMax = Math.min(0.96, cy + half);
    updateField("zoneBox", { ...config.zoneBox, yMin, yMax });
  };

  const handleOneClickCalibrate = () => {
    cyberAudioFx.playLock();
    const halfW = (config.zoneBox.xMax - config.zoneBox.xMin) * 0.5;
    const halfH = (config.zoneBox.yMax - config.zoneBox.yMin) * 0.5;
    const anchor = handStatus.rawAnchor ?? { x: 0.5, y: 0.5 };
    const cx = Math.max(halfW + 0.04, Math.min(0.96 - halfW, anchor.x));
    const cy = Math.max(halfH + 0.04, Math.min(0.96 - halfH, anchor.y));

    updateField("zoneBox", {
      xMin: Number((cx - halfW).toFixed(3)),
      xMax: Number((cx + halfW).toFixed(3)),
      yMin: Number((cy - halfH).toFixed(3)),
      yMax: Number((cy + halfH).toFixed(3)),
    });
  };

  const pinchLivePct = Math.max(
    0,
    Math.min(100, (1 - Math.min(1, handStatus.pinchRatio)) * 100)
  );
  const pinchTriggerPct = Math.max(
    0,
    Math.min(100, (1 - config.pinchThreshold) * 100)
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4 sm:p-6 select-none animate-in fade-in duration-150">
      <div className="relative w-full max-w-2xl border border-[#381016] bg-[#040406] shadow-[0_0_50px_rgba(255,30,45,0.2)] flex flex-col max-h-[90vh] overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#24242D] px-6 py-4 bg-[#0A0A0E]">
          <div className="flex items-center gap-3">
            <Crosshair className="h-4 w-4 text-[#FF1E2D]" />
            <h2 className="font-mono text-sm sm:text-base font-bold led-3d-white-sm tracking-wider uppercase">
              AIR MOUSE // PRECISION CALIBRATION
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              cyberAudioFx.playClick();
              onClose();
            }}
            className="p-1.5 text-[#8E96A4] hover:text-[#FF1E2D] transition-colors cursor-pointer"
            aria-label="Close Air Mouse calibration"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6 hud-scroll font-mono text-xs">
          <div className="border border-[#24242D] bg-[#0A0A0E] p-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-[#FF1E2D] font-bold tracking-wider">
                  OPTICAL ZONE &amp; PINCH TELEMETRY
                </div>
                <div className="text-[11px] text-[#8E96A4] mt-0.5">
                  {handTrackingEnabled
                    ? `STATUS: ${handStatus.gestureLabel} · RATIO ${handStatus.pinchRatio.toFixed(2)}`
                    : "Enable Air Mouse optics to calibrate center around your hand."}
                </div>
              </div>

              <div className="flex items-center gap-2">
                {!handTrackingEnabled && (
                  <button
                    type="button"
                    onClick={() => {
                      cyberAudioFx.playLock();
                      onEnableAirMouse();
                    }}
                    className="cyber-lock border border-[#FF1E2D] bg-[#140709] px-3 py-1.5 text-[11px] font-bold text-[#FF1E2D] cursor-pointer"
                  >
                    ENABLE OPTICS
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleOneClickCalibrate}
                  className="cyber-lock inline-flex items-center gap-1.5 bg-[#FF1E2D] hover:bg-[#DC1424] text-[#040406] px-3.5 py-1.5 text-[11px] font-bold cursor-pointer"
                >
                  <Target className="h-3.5 w-3.5" />
                  <span>
                    {handStatus.handDetected
                      ? "CENTER ON HAND"
                      : "RESET ZONE CENTER"}
                  </span>
                </button>
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px] text-[#8E96A4] tabular-nums">
                <span>LIVE PINCH PROXIMITY</span>
                <span className="text-[#E8222E]">
                  THRESHOLD: {config.pinchThreshold.toFixed(2)} (CURRENT:{" "}
                  {handStatus.pinchRatio.toFixed(2)})
                </span>
              </div>
              <div className="relative h-2.5 w-full border border-[#24242D] bg-[#040406] overflow-hidden">
                <div
                  className="h-full bg-[#FF1E2D] transition-all duration-75"
                  style={{ width: `${pinchLivePct}%` }}
                />
                <div
                  aria-hidden="true"
                  className="absolute top-0 bottom-0 w-0.5 bg-[#E8222E]"
                  style={{ left: `${pinchTriggerPct}%` }}
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={() => {
                cyberAudioFx.playClick();
                onChange(
                  clampAirMouseConfig({
                    ...config,
                    smoothing: 0.78,
                    deadzone: 0.008,
                    cursorSpeed: 0.95,
                    pinchThreshold: 0.35,
                    dragHoldMs: 400,
                  })
                );
              }}
              className="cyber-lock border border-[#24242D] bg-[#0A0A0E] hover:border-[#FF1E2D] p-2.5 text-left cursor-pointer"
            >
              <div className="font-bold text-[#E8222E]">PRECISION LOCK</div>
              <div className="text-[10px] text-[#8E96A4] mt-0.5">
                High smoothing for tiny buttons
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                cyberAudioFx.playClick();
                onChange(DEFAULT_AIR_MOUSE_CONFIG);
              }}
              className="cyber-lock border border-[#24242D] bg-[#0A0A0E] hover:border-[#FF1E2D] p-2.5 text-left cursor-pointer"
            >
              <div className="font-bold text-[#FF1E2D]">BALANCED (DEFAULT)</div>
              <div className="text-[10px] text-[#8E96A4] mt-0.5">
                Adaptive One-Euro velocity curve
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                cyberAudioFx.playClick();
                onChange(
                  clampAirMouseConfig({
                    ...config,
                    smoothing: 0.38,
                    deadzone: 0.003,
                    cursorSpeed: 1.55,
                    scrollSpeed: 1.65,
                  })
                );
              }}
              className="cyber-lock border border-[#24242D] bg-[#0A0A0E] hover:border-[#FF1E2D] p-2.5 text-left cursor-pointer"
            >
              <div className="font-bold text-[#E8222E]">RAPID SWEEP</div>
              <div className="text-[10px] text-[#8E96A4] mt-0.5">
                Fast dual-display traversal
              </div>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <SliderRow
              label="ANTI-JITTER SMOOTHING"
              valueDisplay={`${Math.round(config.smoothing * 100)}%`}
              min={0.15}
              max={0.95}
              step={0.02}
              value={config.smoothing}
              onChange={(v) => updateField("smoothing", v)}
              hint="Higher stabilizes micro-shake; One-Euro keeps flicks fast."
            />

            <SliderRow
              label="DEADZONE RADIUS"
              valueDisplay={`${(config.deadzone * 100).toFixed(1)}%`}
              min={0.001}
              max={0.024}
              step={0.001}
              value={config.deadzone}
              onChange={(v) => updateField("deadzone", v)}
              hint="Suppresses tiny involuntary tremor while hovering."
            />

            <SliderRow
              label="CURSOR SPEED GAIN"
              valueDisplay={`${config.cursorSpeed.toFixed(2)}x`}
              min={0.6}
              max={2.2}
              step={0.05}
              value={config.cursorSpeed}
              onChange={(v) => updateField("cursorSpeed", v)}
              hint="Controls full-display reach from comfortable hand span."
            />

            <SliderRow
              label="PINCH CLICK SENSITIVITY"
              valueDisplay={config.pinchThreshold.toFixed(2)}
              min={0.22}
              max={0.55}
              step={0.01}
              value={config.pinchThreshold}
              onChange={(v) => updateField("pinchThreshold", v)}
              hint="Higher clicks earlier before fingers fully touch."
            />

            <SliderRow
              label="DRAG HOLD DELAY"
              valueDisplay={`${config.dragHoldMs}ms`}
              min={180}
              max={750}
              step={20}
              value={config.dragHoldMs}
              onChange={(v) => updateField("dragHoldMs", v)}
              hint="Duration pinch is held before switching to window drag."
            />

            <SliderRow
              label="DRAG PRECISION GAIN"
              valueDisplay={`${config.dragSpeed.toFixed(2)}x`}
              min={0.5}
              max={1.8}
              step={0.05}
              value={config.dragSpeed}
              onChange={(v) => updateField("dragSpeed", v)}
              hint="Controls speed while dragging windows or sliders."
            />

            <SliderRow
              label="2-FINGER SCROLL SPEED"
              valueDisplay={`${config.scrollSpeed.toFixed(2)}x`}
              min={0.4}
              max={2.5}
              step={0.05}
              value={config.scrollSpeed}
              onChange={(v) => updateField("scrollSpeed", v)}
              hint="Vertical & horizontal scroll responsiveness."
            />

            <div className="border border-[#24242D] bg-[#0A0A0E] p-3.5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[#E8222E] font-bold">
                  SCREEN-EDGE MARGIN
                </span>
                <span className="text-[#FF1E2D] tabular-nums">
                  X:{marginX}% · Y:{marginY}%
                </span>
              </div>
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-[10px] text-[#8E96A4]">
                  <span className="w-8">W-BOX</span>
                  <input
                    type="range"
                    min={6}
                    max={34}
                    step={1}
                    value={marginX}
                    onChange={(e) => handleSetMarginX(Number(e.target.value))}
                    className="w-full accent-[#FF1E2D] cursor-pointer"
                  />
                </div>
                <div className="flex items-center gap-2 text-[10px] text-[#8E96A4]">
                  <span className="w-8">H-BOX</span>
                  <input
                    type="range"
                    min={6}
                    max={34}
                    step={1}
                    value={marginY}
                    onChange={(e) => handleSetMarginY(Number(e.target.value))}
                    className="w-full accent-[#FF1E2D] cursor-pointer"
                  />
                </div>
              </div>
              <div className="text-[10px] text-[#8E96A4]">
                Maps webcam zone edges directly to 100% macOS screen edges.
              </div>
            </div>
          </div>
        </div>

        <div className="border-t border-[#24242D] px-6 py-3 bg-[#040406] flex items-center justify-between font-mono text-[11px]">
          <button
            type="button"
            onClick={() => {
              cyberAudioFx.playClick();
              onChange(DEFAULT_AIR_MOUSE_CONFIG);
            }}
            className="inline-flex items-center gap-1.5 text-[#8E96A4] hover:text-[#FF1E2D] cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>RESET DEFAULTS</span>
          </button>
          <button
            type="button"
            onClick={() => {
              cyberAudioFx.playLock();
              onClose();
            }}
            className="inline-flex items-center gap-1.5 bg-[#FF1E2D] text-[#040406] px-4 py-1.5 font-bold hover:bg-[#DC1424] cursor-pointer"
          >
            <Sliders className="h-3.5 w-3.5" />
            <span>APPLY &amp; CLOSE</span>
          </button>
        </div>
      </div>
    </div>
  );
}

function SliderRow({
  label,
  valueDisplay,
  min,
  max,
  step,
  value,
  onChange,
  hint,
}: {
  label: string;
  valueDisplay: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (val: number) => void;
  hint: string;
}) {
  return (
    <div className="border border-[#24242D] bg-[#0A0A0E] p-3.5 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[#E8222E] font-bold">{label}</span>
        <span className="text-[#FF1E2D] tabular-nums">{valueDisplay}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-[#FF1E2D] cursor-pointer"
      />
      <div className="text-[10px] text-[#8E96A4] leading-snug">{hint}</div>
    </div>
  );
}
