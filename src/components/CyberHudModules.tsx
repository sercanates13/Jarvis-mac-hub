import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import type { JarvisCoreState } from "../shared/jarvisConfig.ts";
import { cyberAudioFx } from "../utils/cyberAudioFx.ts";

/* 0. PHYSICAL 3D GLASS DOME LED LAMP WITH RECESSED OBSIDIAN BEZEL */
export function Led3DDomeLamp({
  tone = "crimson",
  size = "md",
  pulse = false,
  label,
}: {
  tone?: "crimson" | "amber" | "white" | "dim";
  size?: "sm" | "md" | "lg";
  pulse?: boolean;
  label?: string;
}) {
  const bezelSize =
    size === "sm"
      ? "h-3.5 w-3.5"
      : size === "lg"
        ? "h-5 w-5"
        : "h-4 w-4";
  const domeSize =
    size === "sm"
      ? "h-2 w-2"
      : size === "lg"
        ? "h-3.5 w-3.5"
        : "h-2.5 w-2.5";

  const toneClass =
    tone === "amber"
      ? "led-3d-dome-amber"
      : tone === "white"
        ? "led-3d-dome-white"
        : tone === "dim"
          ? "led-3d-dome-dim"
          : "led-3d-dome-crimson";

  return (
    <span
      className={`led-3d-bezel ${bezelSize} shrink-0 ${
        pulse ? "animate-pulse" : ""
      }`}
      aria-label={label}
      title={label}
    >
      <span className={`led-3d-dome ${toneClass} ${domeSize}`} />
    </span>
  );
}

/* 1. LIVE 20-BAND PURE CRIMSON AUDIO FREQUENCY SPECTRUM */
export function LiveAudioSpectrumEq({
  getFrequencyBins,
  getInputLevel,
  coreState,
}: {
  getFrequencyBins: () => number[];
  getInputLevel: () => number;
  coreState: JarvisCoreState;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const prefersReducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    const bandCount = 20;
    const peaks = new Float32Array(bandCount);
    const smoothed = new Float32Array(bandCount);
    let animId = 0;
    let phase = 0;

    const draw = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = canvas.clientWidth || 320;
      const h = canvas.clientHeight || 48;
      if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
        canvas.width = w * dpr;
        canvas.height = h * dpr;
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, w, h);

      const rawBins = getFrequencyBins();
      const inLevel = getInputLevel();
      const hasBins = rawBins.some((v) => v > 0.015);
      phase += prefersReducedMotion ? 0 : 0.14;

      const gap = 3;
      const barW = Math.max(3, (w - gap * (bandCount - 1)) / bandCount);

      for (let i = 0; i < bandCount; i++) {
        let target = rawBins[i] ?? 0;
        if (!hasBins) {
          if (inLevel > 0.02) {
            const bell = Math.sin(((i + 0.5) / bandCount) * Math.PI);
            target =
              inLevel *
              (0.45 + 0.55 * Math.abs(Math.sin(phase + i * 0.65))) *
              bell;
          } else if (coreState === "speaking" || coreState === "executing") {
            target = 0.25 + 0.35 * Math.abs(Math.sin(phase * 1.3 + i * 0.55));
          } else if (coreState === "listening" || coreState === "thinking") {
            target = 0.08 + 0.08 * Math.abs(Math.sin(phase * 0.7 + i * 0.4));
          } else {
            target = 0.04;
          }
        }

        smoothed[i] = smoothed[i] * 0.68 + Math.min(1, target) * 0.32;
        if (smoothed[i] >= peaks[i]) {
          peaks[i] = smoothed[i];
        } else {
          peaks[i] = Math.max(0.04, peaks[i] - 0.012);
        }

        const x = i * (barW + gap);
        const barH = Math.max(2, smoothed[i] * (h - 6));
        const y = h - barH;

        ctx.fillStyle =
          smoothed[i] > 0.66
            ? "#FF4D38"
            : i % 3 === 0
              ? "#FF1E2D"
              : "rgba(255, 30, 45, 0.72)";
        ctx.fillRect(x, y, barW, barH);

        const peakY = Math.max(1, h - peaks[i] * (h - 6) - 2);
        ctx.fillStyle = "#FF1E2D";
        ctx.fillRect(x, peakY, barW, 1.5);
      }

      ctx.restore();
      animId = requestAnimationFrame(draw);
    };

    animId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(animId);
  }, [getFrequencyBins, getInputLevel, coreState]);

  return (
    <canvas
      ref={canvasRef}
      aria-label="Live frequency spectrum EQ analyzer"
      className="w-full h-12 block bg-[#040406]/90 border border-[#24242D] px-1.5 py-1"
    />
  );
}

/* 2. DUAL INTERACTIVE RADAR ENERGY GAUGES (CPU + RAM) */
export function CircularEnergyGauges({
  cpuPercent,
  memoryPercent,
  memoryUsedGb,
  memoryTotalGb,
  scanning = false,
  onInspectGauge,
}: {
  cpuPercent: number;
  memoryPercent: number;
  memoryUsedGb: number;
  memoryTotalGb: number;
  scanning?: boolean;
  onInspectGauge?: (metric: "cpu" | "ram") => void;
}) {
  const [pulseTarget, setPulseTarget] = useState<"cpu" | "ram" | null>(null);
  const cpuClamped = Math.max(0, Math.min(100, cpuPercent));
  const memClamped = Math.max(0, Math.min(100, memoryPercent));
  const cpuCirc = 2 * Math.PI * 24;
  const memCirc = 2 * Math.PI * 24;

  const triggerInspect = (metric: "cpu" | "ram") => {
    cyberAudioFx.playLock();
    setPulseTarget(metric);
    window.setTimeout(() => setPulseTarget(null), 900);
    onInspectGauge?.(metric);
  };

  return (
    <div className="grid grid-cols-2 gap-3 border border-[#24242D] bg-[#0A0A0E] p-3 cyber-chamfer-sm">
      <button
        type="button"
        onClick={() => triggerInspect("cpu")}
        className="cyber-lock relative overflow-hidden flex items-center gap-3 border border-transparent hover:border-[#FF1E2D]/50 bg-[#07070A] p-2 text-left cursor-pointer"
        title="Click to run live CPU core radar scan"
      >
        {(scanning || pulseTarget === "cpu") && (
          <div
            aria-hidden="true"
            className="cyber-scan-bar pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-[#FF1E2D]/25 to-transparent"
          />
        )}
        <div className="relative h-14 w-14 shrink-0 flex items-center justify-center">
          <svg viewBox="0 0 60 60" className="h-14 w-14">
            <g className="-rotate-90 origin-center">
              <circle
                cx="30"
                cy="30"
                r="24"
                fill="none"
                stroke="#181820"
                strokeWidth="4"
              />
              <circle
                cx="30"
                cy="30"
                r="24"
                fill="none"
                stroke="#FF1E2D"
                strokeWidth="4"
                strokeDasharray={cpuCirc}
                strokeDashoffset={cpuCirc - (cpuClamped / 100) * cpuCirc}
                strokeLinecap="butt"
                className="transition-all duration-300"
              />
            </g>
            {/* Live Radar Sweep Sector */}
            <g
              className="cyber-radar-sweep"
              style={{
                animationDuration: `${Math.max(1.4, 4.4 - (cpuClamped / 100) * 2.5)}s`,
              }}
            >
              <line
                x1="30"
                y1="30"
                x2="30"
                y2="9"
                stroke="#FF4D38"
                strokeOpacity="0.6"
                strokeWidth="1.2"
              />
              <circle cx="30" cy="11" r="1.4" fill="#FF1E2D" />
            </g>
          </svg>
          <span className="absolute font-mono text-[11px] font-bold led-3d-white-sm tabular-nums">
            {cpuClamped.toFixed(0)}%
          </span>
        </div>
        <div className="font-mono text-[10px] leading-tight min-w-0">
          <div className="flex items-center gap-1.5">
            <Led3DDomeLamp
              size="sm"
              tone={scanning || pulseTarget === "cpu" ? "amber" : "crimson"}
              pulse={scanning || pulseTarget === "cpu"}
            />
            <span className="text-[#E8222E] font-bold">CPU_CORE</span>
          </div>
          <div className="text-[#FF1E2D] font-bold tabular-nums mt-0.5">
            {cpuPercent.toFixed(1)}%
          </div>
          <div className="text-[#8E96A4]">RADAR SCAN</div>
        </div>
      </button>

      <button
        type="button"
        onClick={() => triggerInspect("ram")}
        className="cyber-lock relative overflow-hidden flex items-center gap-3 border border-transparent hover:border-[#FF1E2D]/50 bg-[#07070A] p-2 text-left cursor-pointer"
        title="Click to inspect unified memory allocation"
      >
        {(scanning || pulseTarget === "ram") && (
          <div
            aria-hidden="true"
            className="cyber-scan-bar pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-[#FF1E2D]/25 to-transparent"
          />
        )}
        <div className="relative h-14 w-14 shrink-0 flex items-center justify-center">
          <svg viewBox="0 0 60 60" className="h-14 w-14">
            <g className="-rotate-90 origin-center">
              <circle
                cx="30"
                cy="30"
                r="24"
                fill="none"
                stroke="#181820"
                strokeWidth="4"
              />
              <circle
                cx="30"
                cy="30"
                r="24"
                fill="none"
                stroke={memClamped > 80 ? "#FF1E2D" : "#D62839"}
                strokeWidth="4"
                strokeDasharray={memCirc}
                strokeDashoffset={memCirc - (memClamped / 100) * memCirc}
                strokeLinecap="butt"
                className="transition-all duration-300"
              />
            </g>
            {/* Counter-sweeping RAM pool radar */}
            <g
              className="cyber-radar-sweep"
              style={{
                animationDuration: "4.8s",
                animationDirection: "reverse",
              }}
            >
              <line
                x1="30"
                y1="30"
                x2="30"
                y2="9"
                stroke="#E2E8F0"
                strokeOpacity="0.4"
                strokeWidth="1.1"
              />
              <circle cx="30" cy="11" r="1.2" fill="#E2E8F0" />
            </g>
          </svg>
          <span className="absolute font-mono text-[11px] font-bold led-3d-white-sm tabular-nums">
            {memClamped.toFixed(0)}%
          </span>
        </div>
        <div className="font-mono text-[10px] leading-tight min-w-0">
          <div className="flex items-center gap-1.5">
            <Led3DDomeLamp
              size="sm"
              tone={scanning || pulseTarget === "ram" ? "amber" : "crimson"}
              pulse={scanning || pulseTarget === "ram"}
            />
            <span className="text-[#E8222E] font-bold">MEM_POOL</span>
          </div>
          <div className="text-[#FF1E2D] font-bold tabular-nums mt-0.5">
            {memoryUsedGb.toFixed(1)} GB
          </div>
          <div className="text-[#8E96A4]">OF {memoryTotalGb} GB</div>
        </div>
      </button>
    </div>
  );
}

/* 3. INTERACTIVE ROLLING CPU / MEMORY TELEMETRY HISTORY GRAPH */
export interface TelemetryPoint {
  cpu: number;
  ram: number;
}

export function TelemetryHistoryChart({
  history,
  scanning = false,
}: {
  history: TelemetryPoint[];
  scanning?: boolean;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const w = 320;
  const h = 68;
  const pts = history.length > 1 ? history : [{ cpu: 18, ram: 52 }, ...history];

  const getCoord = (idx: number, key: "cpu" | "ram") => {
    const x = (idx / Math.max(1, pts.length - 1)) * w;
    const val = Math.max(0, Math.min(100, pts[idx][key]));
    const y = h - 4 - (val / 100) * (h - 10);
    return { x, y };
  };

  const buildPath = (key: "cpu" | "ram") =>
    pts
      .map((_, idx) => {
        const { x, y } = getCoord(idx, key);
        return `${idx === 0 ? "M" : "L"} ${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(" ");

  const cpuPath = buildPath("cpu");
  const ramPath = buildPath("ram");
  const activeIdx =
    hoverIdx !== null ? Math.min(pts.length - 1, Math.max(0, hoverIdx)) : pts.length - 1;
  const activePoint = pts[activeIdx] ?? { cpu: 0, ram: 0 };
  const activeCpuCoord = getCoord(activeIdx, "cpu");

  return (
    <div className="border border-[#24242D] bg-[#0A0A0E] p-3 space-y-2 relative overflow-hidden">
      <div className="flex items-center justify-between font-mono text-[10px]">
        <div className="flex items-center gap-1.5">
          <Led3DDomeLamp size="sm" tone={scanning ? "amber" : "crimson"} pulse={scanning} />
          <span className="text-[#8E96A4]">
            {hoverIdx !== null ? `TRACE_SAMPLE #${activeIdx + 1}` : "TELEMETRY_TRACE"}
          </span>
        </div>
        <div className="flex items-center gap-3 tabular-nums">
          <span className="text-[#FF1E2D]">CPU {activePoint.cpu.toFixed(0)}%</span>
          <span className="text-[#CBD5E1]">RAM {activePoint.ram.toFixed(0)}%</span>
        </div>
      </div>

      <div className="relative">
        {scanning && (
          <div
            aria-hidden="true"
            className="cyber-scan-bar pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-[#FF1E2D]/30 to-transparent z-10"
          />
        )}
        <svg
          viewBox={`0 0 ${w} ${h}`}
          className="w-full h-16 bg-[#040406] border border-[#1E1E26] block cursor-crosshair"
          preserveAspectRatio="none"
          aria-label="Live CPU and memory telemetry history graph"
          onMouseMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
            setHoverIdx(Math.round(ratio * (pts.length - 1)));
          }}
          onMouseLeave={() => setHoverIdx(null)}
        >
          <line x1="0" y1={h * 0.25} x2={w} y2={h * 0.25} stroke="#191920" strokeWidth="1" />
          <line x1="0" y1={h * 0.5} x2={w} y2={h * 0.5} stroke="#191920" strokeWidth="1" />
          <line x1="0" y1={h * 0.75} x2={w} y2={h * 0.75} stroke="#191920" strokeWidth="1" />

          <path
            d={ramPath}
            fill="none"
            stroke="#94A3B8"
            strokeOpacity="0.65"
            strokeDasharray="4 3"
            strokeWidth="1.3"
          />
          <path d={cpuPath} fill="none" stroke="#FF1E2D" strokeWidth="1.9" />

          {hoverIdx !== null && (
            <g>
              <line
                x1={activeCpuCoord.x}
                y1="0"
                x2={activeCpuCoord.x}
                y2={h}
                stroke="#FF1E2D"
                strokeOpacity="0.55"
                strokeDasharray="2 2"
                strokeWidth="1"
              />
              <circle
                cx={activeCpuCoord.x}
                cy={activeCpuCoord.y}
                r="3.2"
                fill="#FF1E2D"
              />
            </g>
          )}
        </svg>
      </div>
    </div>
  );
}

/* 4. CINEMATIC TACTICAL EXECUTION / ACCESS BANNER */
export interface TacticalFlashBanner {
  id: string;
  label: string;
  detail: string;
  variant: "executing" | "granted" | "fault";
}

export function CinematicTacticalBanner({
  banner,
}: {
  banner: TacticalFlashBanner | null;
}) {
  return (
    <AnimatePresence>
      {banner && (
        <motion.div
          key={banner.id}
          initial={{ opacity: 0, y: -14, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -10, scale: 0.97 }}
          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
          className="pointer-events-none fixed top-20 left-1/2 -translate-x-1/2 z-40"
        >
          <div
            className={`cyber-chamfer border px-5 py-2 font-mono shadow-[0_0_28px_rgba(255,30,45,0.38)] flex items-center gap-3 ${
              banner.variant === "fault"
                ? "border-[#FF1E2D] bg-[#140709] text-[#FF1E2D]"
                : banner.variant === "granted"
                  ? "border-[#FF1E2D]/70 bg-[#0A0A0E]/95 text-[#E8222E]"
                  : "border-[#FF1E2D] bg-[#040406]/95 text-[#FF1E2D]"
            }`}
          >
            <Led3DDomeLamp
              size="sm"
              tone={banner.variant === "executing" ? "amber" : "crimson"}
              pulse
            />
            <span className="text-xs font-bold tracking-[0.2em] text-[#E2E8F0]">
              {banner.label}
            </span>
            <span className="text-[11px] text-[#94A3B8] border-l border-[#24242D] pl-3">
              {banner.detail}
            </span>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/* 5. CYBER CIPHER GLITCH-DECODE HEADLINE TEXT */
const CYBER_GLYPHS = "ÆØΣΞΔΛΨΩ01/#*+";

export function CyberGlitchText({
  text,
  triggerKey,
  className = "",
  delayMs = 0,
}: {
  text: string;
  triggerKey?: string | number;
  className?: string;
  delayMs?: number;
}) {
  const [rendered, setRendered] = useState(text);

  useEffect(() => {
    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (prefersReducedMotion) {
      setRendered(text);
      return;
    }

    let intervalId = 0;
    let startTimeoutId = 0;
    const len = text.length;
    const totalTicks = Math.max(12, len * 2);

    const runDecode = () => {
      let tick = 0;
      intervalId = window.setInterval(() => {
        tick++;
        const lockedCount = Math.floor((tick / totalTicks) * len);
        let next = "";
        for (let i = 0; i < len; i++) {
          const ch = text[i];
          if (ch === " ") {
            next += " ";
          } else if (i < lockedCount) {
            next += ch;
          } else {
            next +=
              CYBER_GLYPHS[Math.floor(Math.random() * CYBER_GLYPHS.length)];
          }
        }
        setRendered(next);
        if (tick >= totalTicks) {
          window.clearInterval(intervalId);
          setRendered(text);
        }
      }, 42);
    };

    if (delayMs > 0) {
      startTimeoutId = window.setTimeout(runDecode, delayMs);
    } else {
      runDecode();
    }

    return () => {
      window.clearTimeout(startTimeoutId);
      window.clearInterval(intervalId);
    };
  }, [text, triggerKey, delayMs]);

  return (
    <span className={`tabular-nums ${className}`} aria-label={text}>
      {rendered}
    </span>
  );
}

