import type { JarvisCoreState } from "../shared/jarvisConfig.ts";

export interface FlankGlitchDrawParams {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  timeSec: number;
  audioLevel: number;
  voiceHigh: number;
  pulse: number;
  coreState: JarvisCoreState;
  freqBins: number[];
  pipActive: boolean;
  reducedMotion: boolean;
}

const GLITCH_TOKENS = [
  "0xF4",
  "Æ//9",
  "1011",
  "0x2D",
  "SIG_",
  "DÆM0",
  "7A.C",
  "0010",
  "NEUR",
  "FF1E",
  "ERR0",
  "SYNC",
];

function hash01(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

export function drawSideGlitchFlanks({
  ctx,
  width,
  height,
  timeSec,
  audioLevel,
  voiceHigh,
  pulse,
  coreState,
  freqBins,
  pipActive,
  reducedMotion,
}: FlankGlitchDrawParams): void {
  if (width < 460 || height < 240) return;

  const corridorW = Math.min(188, Math.max(84, width * 0.21));
  const topY = 56;
  const bottomYLeft = height - 52;
  const bottomYRight = pipActive ? Math.max(topY + 90, height - 196) : height - 52;

  const stateBoost =
    coreState === "speaking" || coreState === "executing"
      ? 0.65
      : coreState === "thinking" || coreState === "error"
        ? 0.45
        : coreState === "listening"
          ? 0.25
          : 0.12;

  const energy = Math.min(
    1,
    stateBoost + audioLevel * 0.95 + voiceHigh * 0.45 + pulse * 0.85
  );

  // Quantized glitch clock (~14 Hz for crisp digital stutters, frozen when reducedMotion)
  const qTime = reducedMotion ? 1 : Math.floor(timeSec * 14);
  const burstGate = reducedMotion
    ? 0
    : hash01(Math.floor(timeSec * 2.4)) > 0.54 - energy * 0.36
      ? 1
      : 0;
  const burstPower = reducedMotion ? 0 : Math.max(pulse * 0.9, burstGate * energy);

  const drawSide = (side: "left" | "right") => {
    const isLeft = side === "left";
    const bottomY = isLeft ? bottomYLeft : bottomYRight;
    const spanH = Math.max(60, bottomY - topY);
    const outerX = isLeft ? 16 : width - 16;
    const dir = isLeft ? 1 : -1;
    const innerX = outerX + dir * corridorW;
    const seedOffset = isLeft ? 13 : 97;

    // 1. Subtle outer calibration telemetry tokens (leaving 3D WebGL glitch wings crisp)
    const railX = outerX + dir * 4;
    ctx.font = '600 9px "JetBrains Mono", monospace';
    ctx.textBaseline = "middle";
    ctx.textAlign = isLeft ? "left" : "right";
    const tokenRows = Math.min(4, Math.max(2, Math.floor(spanH / 76)));
    for (let k = 0; k < tokenRows; k++) {
      const kSeed = Math.floor(timeSec * (reducedMotion ? 0 : 5)) * 13 + k * 29 + seedOffset;
      if (hash01(kSeed + 2) < 0.25) continue;

      const ky = topY + 26 + (k / Math.max(1, tokenRows - 1)) * (spanH - 52);
      const tokenIdx = Math.floor(hash01(kSeed) * GLITCH_TOKENS.length);
      const label = GLITCH_TOKENS[tokenIdx];
      const kxShift =
        burstPower > 0.3 && hash01(kSeed + 5) > 0.65
          ? (hash01(kSeed + 9) - 0.5) * 8
          : 0;
      const kx = railX + kxShift;
      const isHot = hash01(kSeed + 7) > 0.72 - burstPower * 0.3;

      ctx.fillStyle = isHot
        ? `rgba(255, 30, 45, ${0.42 + energy * 0.35})`
        : "rgba(150, 42, 52, 0.36)";
      ctx.fillText(label, kx, ky);
    }

    // 2. Micro CRT scan-tear hairlines during peak bursts
    if (!reducedMotion && burstPower > 0.28) {
      const tearCount = Math.round(2 + burstPower * 4);
      for (let s = 0; s < tearCount; s++) {
        const sSeed = qTime * 19 + s * 37 + seedOffset;
        if (hash01(sSeed) > 0.58) continue;
        const sy = topY + hash01(sSeed + 1) * (spanH - 8);
        const sw = 18 + hash01(sSeed + 2) * 44;
        const sx = isLeft
          ? outerX + hash01(sSeed + 3) * (corridorW * 0.65)
          : outerX - sw - hash01(sSeed + 3) * (corridorW * 0.65);
        ctx.fillStyle =
          hash01(sSeed + 4) > 0.7
            ? "rgba(226, 232, 240, 0.42)"
            : "rgba(255, 30, 45, 0.45)";
        ctx.fillRect(sx, sy, sw, 1.2);
      }
    }
  };

  drawSide("left");
  drawSide("right");
}
