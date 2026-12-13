import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Cpu, Fingerprint, Mic, Power, SkipForward } from "lucide-react";
import { cyberAudioFx } from "../utils/cyberAudioFx.ts";

export type HudPowerState = "booting" | "online" | "shutting_down" | "standby";

interface HudBootOverlayProps {
  powerState: HudPowerState;
  onBootComplete: () => void;
  onReboot: () => void;
  snapWakeArmed?: boolean;
  snapLevel?: number;
  onToggleSnapWake?: () => void;
}

const SEGMENTS = 16;

export function HudBootOverlay({
  powerState,
  onBootComplete,
  onReboot,
  snapWakeArmed = false,
  snapLevel = 0,
  onToggleSnapWake,
}: HudBootOverlayProps) {
  const [progress, setProgress] = useState(0);
  const onBootCompleteRef = useRef(onBootComplete);
  onBootCompleteRef.current = onBootComplete;

  useEffect(() => {
    if (powerState !== "booting" && powerState !== "shutting_down") return;

    const prefersReducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    if (prefersReducedMotion) {
      setProgress(powerState === "booting" ? 100 : 0);
      const t = window.setTimeout(() => onBootCompleteRef.current(), 120);
      return () => window.clearTimeout(t);
    }

    const durationMs = powerState === "booting" ? 1200 : 800;
    const startMs = performance.now();
    let rafId = 0;
    let completed = false;

    const step = (now: number) => {
      if (completed) return;
      const elapsed = Math.min(1, (now - startMs) / durationMs);
      const eased =
        elapsed < 0.5
          ? 2 * elapsed * elapsed
          : 1 - Math.pow(-2 * elapsed + 2, 2) / 2;

      const pct =
        powerState === "booting"
          ? Math.round(eased * 100)
          : Math.round((1 - eased) * 100);
      setProgress(pct);

      if (elapsed < 1) {
        rafId = requestAnimationFrame(step);
      } else {
        completed = true;
        onBootCompleteRef.current();
      }
    };

    rafId = requestAnimationFrame(step);
    return () => {
      completed = true;
      cancelAnimationFrame(rafId);
    };
  }, [powerState]);

  const active = powerState !== "online";
  const ringR = 46;
  const ringCirc = 2 * Math.PI * ringR;
  const ringOffset = ringCirc - (progress / 100) * ringCirc;
  const filledSegs = Math.round((progress / 100) * SEGMENTS);

  return (
    <AnimatePresence>
      {active && (
        <motion.div
          key="hud-power-overlay"
          initial={{ opacity: powerState === "booting" ? 1 : 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, scale: 1.03 }}
          transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          className="fixed inset-0 z-[100] bg-[#040406]/95 backdrop-blur-md flex flex-col items-center justify-center p-6 select-none overflow-hidden"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 cyber-grid-bg opacity-65"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 cyber-scanlines opacity-75"
          />

          <motion.div
            initial={{ scale: 0.78, opacity: 0 }}
            animate={{
              scale: powerState === "standby" ? 0.9 : 1,
              opacity: 1,
            }}
            transition={{ duration: 0.42, ease: [0.16, 1, 0.3, 1] }}
            className="relative w-full max-w-2xl border border-[#2D1015] bg-[#0A0A0E]/95 p-7 sm:p-10 cyber-chamfer shadow-[0_0_60px_rgba(255,30,45,0.16)]"
          >
            {powerState === "standby" ? (
              <div className="flex flex-col items-center text-center space-y-6 py-4">
                <div className="h-16 w-16 border border-[#3B1218] bg-[#040406] flex items-center justify-center text-[#FF1E2D]">
                  <Power className="h-7 w-7" />
                </div>
                <div className="space-y-2">
                  <p className="font-mono text-xs tracking-[0.28em] text-[#8E96A4]">
                    STANDBY · CORE SUSPENDED
                  </p>
                  <h2 className="font-display text-4xl sm:text-5xl font-black uppercase tracking-tight led-3d-white">
                    DÆMON HUD STANDBY
                  </h2>
                  <p className="font-mono text-xs text-[#8E96A4]">
                    Neural telemetry bus drained cleanly. Re-engage command core to restore HUD optics.
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      cyberAudioFx.playBootSequence();
                      onReboot();
                    }}
                    className="cyber-lock cyber-chamfer-sm inline-flex items-center gap-2.5 bg-[#FF1E2D] px-6 py-3 font-mono text-xs font-bold tracking-[0.18em] text-[#040406] hover:bg-[#DC1424] cursor-pointer"
                  >
                    <Power className="h-4 w-4" />
                    <span>INITIALIZE HUD CORE</span>
                  </button>

                  {onToggleSnapWake && (
                    <button
                      type="button"
                      onClick={() => {
                        cyberAudioFx.playLock();
                        onToggleSnapWake();
                      }}
                      className={`cyber-lock cyber-chamfer-sm inline-flex items-center gap-2 border px-5 py-3 font-mono text-xs font-bold tracking-[0.16em] cursor-pointer ${
                        snapWakeArmed
                          ? "border-[#FF1E2D] bg-[#16070A] text-[#FF1E2D]"
                          : "border-[#24242D] bg-[#040406] text-[#E2E8F0] hover:border-[#FF1E2D]"
                      }`}
                    >
                      <Mic className="h-4 w-4 text-[#FF1E2D]" />
                      <span>
                        {snapWakeArmed
                          ? "SNAP SENSOR ARMED (SNAP TO WAKE)"
                          : "ARM FINGER-SNAP WAKE"}
                      </span>
                    </button>
                  )}
                </div>

                {snapWakeArmed && (
                  <div className="w-full max-w-sm space-y-1.5 pt-1 font-mono text-[10px] text-[#962A34]">
                    <div className="flex items-center justify-between">
                      <span>ACOUSTIC SNAP RADAR</span>
                      <span className="text-[#FF1E2D] font-bold">LISTENING</span>
                    </div>
                    <div className="h-1.5 w-full border border-[#24242D] bg-[#040406] overflow-hidden">
                      <div
                        className="h-full bg-[#FF1E2D] transition-[width] duration-75"
                        style={{ width: `${Math.min(100, Math.round(snapLevel * 100))}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-6">
                <div className="flex items-center justify-between gap-4 border-b border-[#24242D] pb-4 font-mono">
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2.5">
                      <span className="bg-[#FF1E2D] px-2 py-0.5 text-[10px] font-bold tracking-[0.22em] text-[#040406]">
                        {powerState === "booting" ? "SYSTEM LOGIN" : "SYSTEM HALT"}
                      </span>
                      <span className="inline-flex items-center gap-1 border border-[#24242D] bg-[#040406] px-2 py-0.5 text-[10px] font-bold tracking-[0.18em] text-[#E8222E]">
                        <Cpu className="h-3 w-3 text-[#FF1E2D]" />
                        <span>DEPTH_CLOUD_3D</span>
                      </span>
                    </div>
                    <div className="text-[11px] text-[#8E96A4] tracking-[0.18em]">
                      {powerState === "booting"
                        ? "CALIBRATING 3D POINT MATRIX · MAGNETIC CURL FIELD"
                        : "SAVING SESSION & LOCKING TELEMETRY"}
                    </div>
                  </div>
                  <div className="font-mono text-3xl sm:text-4xl font-bold text-[#FF1E2D] tabular-nums pixel-led-glow-red">
                    {progress}%
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-6 items-center">
                  <div className="sm:col-span-4 flex flex-col items-center justify-center gap-2">
                    <div className="relative h-28 w-28 flex items-center justify-center">
                      <svg viewBox="0 0 112 112" className="h-28 w-28 -rotate-90">
                        <circle
                          cx="56"
                          cy="56"
                          r={ringR}
                          fill="none"
                          stroke="#181820"
                          strokeWidth="4"
                        />
                        <circle
                          cx="56"
                          cy="56"
                          r={ringR - 9}
                          fill="none"
                          stroke="rgba(255,30,45,0.35)"
                          strokeWidth="2"
                          strokeDasharray="4 6"
                        />
                        <circle
                          cx="56"
                          cy="56"
                          r={ringR}
                          fill="none"
                          stroke="#FF1E2D"
                          strokeWidth="5"
                          strokeDasharray={ringCirc}
                          strokeDashoffset={ringOffset}
                          strokeLinecap="butt"
                        />
                      </svg>
                      <div className="absolute flex flex-col items-center font-mono">
                        <Fingerprint className="h-5 w-5 text-[#FF1E2D] mb-0.5" />
                        <span className="text-sm font-bold text-[#E8222E] tabular-nums">
                          {progress}%
                        </span>
                      </div>
                    </div>
                    <span className="font-mono text-[10px] tracking-[0.22em] text-[#8E96A4]">
                      BIOMETRIC_SYNC
                    </span>
                  </div>

                  <div className="sm:col-span-8 space-y-4 font-mono">
                    <div className="space-y-1.5">
                      <div className="flex justify-between text-[10px] tracking-[0.18em] text-[#8E96A4]">
                        <span>
                          {powerState === "booting"
                            ? "LOADING 3D PARTICLE FIELD"
                            : "DEALLOCATING BUFFERS"}
                        </span>
                        <span className="text-[#E8222E] tabular-nums">
                          [{filledSegs}/{SEGMENTS}]
                        </span>
                      </div>
                      <div className="grid grid-cols-16 gap-1 border border-[#24242D] p-1.5 bg-[#040406]">
                        {Array.from({ length: SEGMENTS }).map((_, idx) => {
                          const activeSeg = idx < filledSegs;
                          return (
                            <div
                              key={idx}
                              className={`h-5 transition-colors duration-75 ${
                                activeSeg
                                  ? idx % 4 === 3
                                    ? "bg-[#E8222E]"
                                    : "bg-[#FF1E2D]"
                                  : "bg-[#15151C]"
                              }`}
                            />
                          );
                        })}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex justify-between text-[10px] tracking-[0.18em] text-[#8E96A4]">
                        <span>MAGNETIC CURL MATRIX</span>
                        <span className="text-[#FF1E2D] tabular-nums">
                          {Math.min(100, Math.round(progress * 1.04))}%
                        </span>
                      </div>
                      <div className="h-3 w-full border border-[#24242D] bg-[#040406] p-0.5 overflow-hidden">
                        <div
                          className="h-full hud-loader-stripes transition-[width] duration-75"
                          style={{ width: `${progress}%` }}
                        />
                      </div>
                    </div>

                    <div className="h-1.5 w-full cyber-crimson-stripes opacity-85" />
                  </div>
                </div>

                <div className="flex items-center justify-between gap-4 border-t border-[#24242D] pt-4 font-mono text-[10px] text-[#8E96A4]">
                  <span className="tracking-[0.2em] tabular-nums">
                    M2_N5P · PORT_3000
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      cyberAudioFx.playClick();
                      onBootComplete();
                    }}
                    className="cyber-lock inline-flex items-center gap-1.5 border border-[#24242D] bg-[#040406] px-3 py-1 text-[10px] text-[#E8222E] hover:border-[#FF1E2D] cursor-pointer"
                  >
                    <SkipForward className="h-3 w-3 text-[#FF1E2D]" />
                    <span>SKIP</span>
                  </button>
                </div>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
