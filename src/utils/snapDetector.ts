export type SnapCountMode = "single" | "double";

export type SnapActionTarget = "voice" | "voice_and_air" | "air_mouse";

export interface SnapTelemetry {
  armed: boolean;
  level: number;
  snapScore: number;
  waitingSecondSnap: boolean;
}

export interface SnapDetectedPayload {
  confidence: number;
  peak: number;
  mode: SnapCountMode;
}

export interface SnapDetectorOptions {
  sensitivity?: number; // 1..10 (default 6)
  countMode?: SnapCountMode;
  cooldownMs?: number;
  onSnapDetected: (payload: SnapDetectedPayload) => void;
  onTelemetry?: (telemetry: SnapTelemetry) => void;
  onError?: (message: string) => void;
}

export class FingerSnapDetector {
  private ctx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private analyser: AnalyserNode | null = null;
  private rafId = 0;
  private running = false;

  private sensitivity: number;
  private countMode: SnapCountMode;
  private cooldownMs: number;
  private onSnapDetected: (payload: SnapDetectedPayload) => void;
  private onTelemetry?: (telemetry: SnapTelemetry) => void;
  private onError?: (message: string) => void;

  private noiseFloor = 0.006;
  private pendingAttack: {
    startedAt: number;
    peak: number;
    highRatio: number;
  } | null = null;
  private firstSnapAt = 0;
  private lastTriggerAt = 0;
  private lastTelemetryAt = 0;

  constructor(options: SnapDetectorOptions) {
    this.sensitivity = Math.max(1, Math.min(10, options.sensitivity ?? 6));
    this.countMode = options.countMode ?? "single";
    this.cooldownMs = options.cooldownMs ?? 1350;
    this.onSnapDetected = options.onSnapDetected;
    this.onTelemetry = options.onTelemetry;
    this.onError = options.onError;
  }

  public setSensitivity(val: number): void {
    this.sensitivity = Math.max(1, Math.min(10, val));
  }

  public setCountMode(mode: SnapCountMode): void {
    this.countMode = mode;
    this.firstSnapAt = 0;
  }

  public isRunning(): boolean {
    return this.running;
  }

  public async start(): Promise<boolean> {
    if (this.running) return true;
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      this.onError?.("Tarayıcı mikrofon API'si kullanılamıyor.");
      return false;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) {
      this.onError?.("Web Audio API desteklenmiyor.");
      return false;
    }

    try {
      // Preserve crisp transient impulses by disabling heavy speech AGC/noise suppression when possible
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
          },
          video: false,
        });
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: false,
        });
      }

      const ctx = new AudioCtx();
      if (ctx.state === "suspended") {
        await ctx.resume().catch(() => {});
      }

      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.06;
      source.connect(analyser);

      this.stream = stream;
      this.ctx = ctx;
      this.source = source;
      this.analyser = analyser;
      this.running = true;
      this.noiseFloor = 0.008;
      this.pendingAttack = null;
      this.firstSnapAt = 0;

      const timeBuf = new Float32Array(analyser.fftSize);
      const freqBuf = new Uint8Array(analyser.frequencyBinCount);
      const sampleRate = ctx.sampleRate || 48000;
      const binHz = sampleRate / analyser.fftSize;

      const lowStart = Math.max(1, Math.floor(80 / binHz));
      const lowEnd = Math.min(freqBuf.length - 1, Math.ceil(450 / binHz));
      const snapStart = Math.max(lowEnd + 1, Math.floor(1450 / binHz));
      const snapEnd = Math.min(freqBuf.length - 1, Math.ceil(6200 / binHz));

      const loop = (nowMs: number) => {
        if (!this.running || !this.analyser) return;

        this.analyser.getFloatTimeDomainData(timeBuf);
        this.analyser.getByteFrequencyData(freqBuf);

        let sumSq = 0;
        let peak = 0;
        for (let i = 0; i < timeBuf.length; i++) {
          const v = timeBuf[i];
          const av = Math.abs(v);
          if (av > peak) peak = av;
          sumSq += v * v;
        }
        const rms = Math.sqrt(sumSq / timeBuf.length);

        let lowSum = 0;
        for (let i = lowStart; i <= lowEnd; i++) {
          lowSum += freqBuf[i];
        }
        const lowAvg = lowSum / Math.max(1, lowEnd - lowStart + 1);

        let snapSum = 0;
        let snapMax = 0;
        for (let i = snapStart; i <= snapEnd; i++) {
          const val = freqBuf[i];
          snapSum += val;
          if (val > snapMax) snapMax = val;
        }
        const snapAvg = snapSum / Math.max(1, snapEnd - snapStart + 1);

        // Spectral sharpness: finger snaps concentrate energy in 1.5kHz-6kHz over low voice fundamentals
        const highRatio = (snapAvg + snapMax * 0.35) / (lowAvg + 18);

        // Adapt noise floor slowly when not inside a spike
        if (!this.pendingAttack && rms < this.noiseFloor * 2.2) {
          this.noiseFloor = Math.max(0.0035, this.noiseFloor * 0.94 + rms * 0.06);
        }

        // Map sensitivity (1..10) to threshold multipliers
        const normSens = (this.sensitivity - 1) / 9; // 0..1
        const minPeak = 0.27 - normSens * 0.19; // 0.27 (strict) .. 0.08 (sensitive)
        const spikeRatioReq = 4.6 - normSens * 2.1; // 4.6x .. 2.5x noise floor
        const ratioReq = 0.92 - normSens * 0.32; // 0.92 .. 0.60

        const spikeRatio = rms / Math.max(0.003, this.noiseFloor);
        const snapScore = Math.min(
          1,
          (peak / Math.max(0.05, minPeak)) *
            0.45 +
            Math.min(1.5, highRatio / Math.max(0.4, ratioReq)) * 0.55
        );

        if (
          !this.pendingAttack &&
          nowMs - this.lastTriggerAt > this.cooldownMs &&
          peak >= minPeak &&
          spikeRatio >= spikeRatioReq &&
          highRatio >= ratioReq
        ) {
          this.pendingAttack = {
            startedAt: nowMs,
            peak,
            highRatio,
          };
        } else if (this.pendingAttack) {
          const elapsed = nowMs - this.pendingAttack.startedAt;
          if (peak > this.pendingAttack.peak) {
            this.pendingAttack.peak = peak;
          }
          // Snap must decay sharply within ~135ms (reject sustained speech/music/clapping hum)
          if (elapsed >= 35 && peak < this.pendingAttack.peak * 0.52) {
            const confirmedPeak = this.pendingAttack.peak;
            const confirmedConfidence = Math.min(
              0.99,
              0.6 + this.pendingAttack.highRatio * 0.22
            );
            this.pendingAttack = null;
            this.handleConfirmedSnap(nowMs, confirmedConfidence, confirmedPeak);
          } else if (elapsed > 155) {
            // Sustained sound (speech/noise), discard
            this.pendingAttack = null;
          }
        }

        if (this.firstSnapAt > 0 && nowMs - this.firstSnapAt > 720) {
          this.firstSnapAt = 0;
        }

        if (nowMs - this.lastTelemetryAt > 55) {
          this.lastTelemetryAt = nowMs;
          this.onTelemetry?.({
            armed: true,
            level: Math.min(1, rms * 8),
            snapScore: Math.max(0, Math.min(1, snapScore)),
            waitingSecondSnap:
              this.countMode === "double" && this.firstSnapAt > 0,
          });
        }

        this.rafId = requestAnimationFrame(loop);
      };

      this.rafId = requestAnimationFrame(loop);
      return true;
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Parmak şıklatma sensörü başlatılamadı.";
      this.onError?.(msg);
      this.stop();
      return false;
    }
  }

  private handleConfirmedSnap(
    nowMs: number,
    confidence: number,
    peak: number
  ): void {
    if (this.countMode === "single") {
      this.lastTriggerAt = nowMs;
      this.onSnapDetected({ confidence, peak, mode: "single" });
      return;
    }

    if (this.firstSnapAt === 0) {
      this.firstSnapAt = nowMs;
      return;
    }

    const gap = nowMs - this.firstSnapAt;
    if (gap >= 110 && gap <= 720) {
      this.firstSnapAt = 0;
      this.lastTriggerAt = nowMs;
      this.onSnapDetected({ confidence, peak, mode: "double" });
    } else {
      this.firstSnapAt = nowMs;
    }
  }

  public stop(): void {
    this.running = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    if (this.source) {
      try {
        this.source.disconnect();
      } catch {
        // ignore
      }
      this.source = null;
    }
    if (this.analyser) {
      try {
        this.analyser.disconnect();
      } catch {
        // ignore
      }
      this.analyser = null;
    }
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    this.pendingAttack = null;
    this.firstSnapAt = 0;
    this.onTelemetry?.({
      armed: false,
      level: 0,
      snapScore: 0,
      waitingSecondSnap: false,
    });
  }
}
