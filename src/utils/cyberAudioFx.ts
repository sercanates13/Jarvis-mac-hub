class CyberAudioEngine {
  private ctx: AudioContext | null = null;
  private masterBus: DynamicsCompressorNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private enabled = true;

  public setEnabled(enabled: boolean) {
    this.enabled = enabled;
  }

  private ensureGraph(): {
    ctx: AudioContext;
    out: AudioNode;
    noise: AudioBuffer;
  } | null {
    if (!this.enabled || typeof window === "undefined") return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();

      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.knee.value = 12;
      comp.ratio.value = 5;
      comp.attack.value = 0.002;
      comp.release.value = 0.12;

      const outGain = this.ctx.createGain();
      outGain.gain.value = 0.88;

      comp.connect(outGain);
      outGain.connect(this.ctx.destination);
      this.masterBus = comp;

      // Precompute warm white-noise buffer for mechanical switch transients & analog sweeps
      const len = Math.floor(this.ctx.sampleRate * 1.5);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const ch = buf.getChannelData(0);
      let prev = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        // Subtle low-shelf warmth so noise bursts sound mechanical rather than harsh hiss
        prev = prev * 0.28 + white * 0.72;
        ch[i] = prev;
      }
      this.noiseBuffer = buf;
    }

    if (this.ctx.state === "suspended") {
      void this.ctx.resume().catch(() => {});
    }

    if (!this.masterBus || !this.noiseBuffer) return null;
    return { ctx: this.ctx, out: this.masterBus, noise: this.noiseBuffer };
  }

  // Cinematic mechanical cyberdeck switch + analog bandpass filter snap (zero 8-bit beeps)
  public playClick() {
    const graph = this.ensureGraph();
    if (!graph) return;
    const { ctx, out, noise } = graph;
    const now = ctx.currentTime;

    // 1. Heavy aluminum chassis sub-thock (94Hz -> 36Hz in 26ms)
    const bodyOsc = ctx.createOscillator();
    const bodyGain = ctx.createGain();
    bodyOsc.type = "sine";
    bodyOsc.frequency.setValueAtTime(94, now);
    bodyOsc.frequency.exponentialRampToValueAtTime(36, now + 0.026);

    bodyGain.gain.setValueAtTime(0.18, now);
    bodyGain.gain.exponentialRampToValueAtTime(0.001, now + 0.032);
    bodyOsc.connect(bodyGain);
    bodyGain.connect(out);
    bodyOsc.start(now);
    bodyOsc.stop(now + 0.035);

    // 2. Crisp mechanical tactile contact transient + fast analog filter sweep
    const snap = ctx.createBufferSource();
    snap.buffer = noise;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(1750, now);
    bp.frequency.exponentialRampToValueAtTime(620, now + 0.024);
    bp.Q.value = 2.2;

    const snapGain = ctx.createGain();
    snapGain.gain.setValueAtTime(0.14, now);
    snapGain.gain.exponentialRampToValueAtTime(0.001, now + 0.025);

    snap.connect(bp);
    bp.connect(snapGain);
    snapGain.connect(out);
    snap.start(now, Math.random() * 0.8, 0.03);
  }

  // Dual-stage mechanical latch + resonant analog low-pass sweep (zero arcade pings)
  public playLock() {
    const graph = this.ensureGraph();
    if (!graph) return;
    const { ctx, out, noise } = graph;
    const now = ctx.currentTime;

    // Stage 1: Pneumatic mechanical housing latch
    const latchOsc = ctx.createOscillator();
    const latchGain = ctx.createGain();
    latchOsc.type = "sine";
    latchOsc.frequency.setValueAtTime(108, now);
    latchOsc.frequency.exponentialRampToValueAtTime(34, now + 0.044);
    latchGain.gain.setValueAtTime(0.2, now);
    latchGain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    latchOsc.connect(latchGain);
    latchGain.connect(out);
    latchOsc.start(now);
    latchOsc.stop(now + 0.055);

    // Stage 2: Offset mechanical relay tick + warm analog resonant lowpass sweep
    const relayTime = now + 0.032;
    const sweepNoise = ctx.createBufferSource();
    sweepNoise.buffer = noise;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(2900, relayTime);
    lp.frequency.exponentialRampToValueAtTime(340, relayTime + 0.075);
    lp.Q.value = 4.6;

    const relayGain = ctx.createGain();
    relayGain.gain.setValueAtTime(0.14, relayTime);
    relayGain.gain.exponentialRampToValueAtTime(0.001, relayTime + 0.082);

    sweepNoise.connect(lp);
    lp.connect(relayGain);
    relayGain.connect(out);
    sweepNoise.start(relayTime, Math.random() * 0.6, 0.09);
  }

  // Deep cinema sub-bass neural link handshake + analog filtered air sweep
  public playConnect() {
    const graph = this.ensureGraph();
    if (!graph) return;
    const { ctx, out, noise } = graph;
    const now = ctx.currentTime;

    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = "sine";
    sub.frequency.setValueAtTime(48, now);
    sub.frequency.exponentialRampToValueAtTime(102, now + 0.28);
    subGain.gain.setValueAtTime(0.001, now);
    subGain.gain.linearRampToValueAtTime(0.22, now + 0.06);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
    sub.connect(subGain);
    subGain.connect(out);
    sub.start(now);
    sub.stop(now + 0.36);

    const sweepNoise = ctx.createBufferSource();
    sweepNoise.buffer = noise;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(320, now);
    bp.frequency.exponentialRampToValueAtTime(2200, now + 0.28);
    bp.Q.value = 3.0;

    const airGain = ctx.createGain();
    airGain.gain.setValueAtTime(0.001, now);
    airGain.gain.linearRampToValueAtTime(0.11, now + 0.08);
    airGain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);

    sweepNoise.connect(bp);
    bp.connect(airGain);
    airGain.connect(out);
    sweepNoise.start(now, 0.1, 0.35);
  }

  // Encrypted telemetry static burst + sub impact
  public playGlitchBurst(severity: "normal" | "error" = "normal") {
    const graph = this.ensureGraph();
    if (!graph) return;
    const { ctx, out } = graph;
    const now = ctx.currentTime;

    const duration = severity === "error" ? 0.19 : 0.1;
    const sampleCount = Math.floor(ctx.sampleRate * duration);
    const glitchBuffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = glitchBuffer.getChannelData(0);

    let hold = 0;
    const stepSize = severity === "error" ? 28 : 16;
    for (let i = 0; i < sampleCount; i++) {
      if (i % stepSize === 0) {
        hold = (Math.random() * 2 - 1) * (Math.random() > 0.42 ? 1 : 0.12);
      }
      data[i] = hold;
    }

    const src = ctx.createBufferSource();
    src.buffer = glitchBuffer;

    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(severity === "error" ? 480 : 1450, now);
    bp.Q.value = 2.4;

    const g = ctx.createGain();
    g.gain.setValueAtTime(severity === "error" ? 0.14 : 0.08, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(bp);
    bp.connect(g);
    g.connect(out);
    src.start(now);
    src.stop(now + duration);

    if (severity === "error") {
      const thud = ctx.createOscillator();
      const thudG = ctx.createGain();
      thud.type = "sine";
      thud.frequency.setValueAtTime(86, now);
      thud.frequency.exponentialRampToValueAtTime(32, now + 0.16);
      thudG.gain.setValueAtTime(0.2, now);
      thudG.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      thud.connect(thudG);
      thudG.connect(out);
      thud.start(now);
      thud.stop(now + 0.19);
    }
  }

  // Hollywood HUD turbine spin-up + mechanical relay ticks
  public playBootSequence() {
    const graph = this.ensureGraph();
    if (!graph) return;
    const { ctx, out, noise } = graph;
    const now = ctx.currentTime;

    const sub = ctx.createOscillator();
    const subG = ctx.createGain();
    sub.type = "sine";
    sub.frequency.setValueAtTime(38, now);
    sub.frequency.exponentialRampToValueAtTime(110, now + 0.48);
    sub.frequency.exponentialRampToValueAtTime(46, now + 0.85);
    subG.gain.setValueAtTime(0.001, now);
    subG.gain.linearRampToValueAtTime(0.24, now + 0.14);
    subG.gain.exponentialRampToValueAtTime(0.001, now + 0.88);
    sub.connect(subG);
    subG.connect(out);
    sub.start(now);
    sub.stop(now + 0.9);

    const air = ctx.createBufferSource();
    air.buffer = noise;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(220, now);
    bp.frequency.exponentialRampToValueAtTime(2600, now + 0.55);
    bp.Q.value = 3.5;

    const airG = ctx.createGain();
    airG.gain.setValueAtTime(0.001, now);
    airG.gain.linearRampToValueAtTime(0.12, now + 0.25);
    airG.gain.exponentialRampToValueAtTime(0.001, now + 0.68);

    air.connect(bp);
    bp.connect(airG);
    airG.connect(out);
    air.start(now, 0.05, 0.72);

    [0.18, 0.36, 0.56].forEach((offset) => {
      const t = now + offset;
      const tick = ctx.createBufferSource();
      tick.buffer = noise;
      const tickFilter = ctx.createBiquadFilter();
      tickFilter.type = "bandpass";
      tickFilter.frequency.setValueAtTime(1850 + offset * 750, t);
      tickFilter.Q.value = 3.8;

      const tickGain = ctx.createGain();
      tickGain.gain.setValueAtTime(0.09, t);
      tickGain.gain.exponentialRampToValueAtTime(0.001, t + 0.02);

      tick.connect(tickFilter);
      tickFilter.connect(tickGain);
      tickGain.connect(out);
      tick.start(t, Math.random() * 0.4, 0.025);
    });
  }

  // Deep reactor power-down turbine sweep
  public playShutdownSequence() {
    const graph = this.ensureGraph();
    if (!graph) return;
    const { ctx, out, noise } = graph;
    const now = ctx.currentTime;

    const sub = ctx.createOscillator();
    const subG = ctx.createGain();
    sub.type = "sine";
    sub.frequency.setValueAtTime(118, now);
    sub.frequency.exponentialRampToValueAtTime(32, now + 0.58);
    subG.gain.setValueAtTime(0.24, now);
    subG.gain.exponentialRampToValueAtTime(0.001, now + 0.62);
    sub.connect(subG);
    subG.connect(out);
    sub.start(now);
    sub.stop(now + 0.64);

    const air = ctx.createBufferSource();
    air.buffer = noise;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(2200, now);
    lp.frequency.exponentialRampToValueAtTime(140, now + 0.56);

    const airG = ctx.createGain();
    airG.gain.setValueAtTime(0.11, now);
    airG.gain.exponentialRampToValueAtTime(0.001, now + 0.58);

    air.connect(lp);
    lp.connect(airG);
    airG.connect(out);
    air.start(now, 0.2, 0.6);
  }
}

export const cyberAudioFx = new CyberAudioEngine();
