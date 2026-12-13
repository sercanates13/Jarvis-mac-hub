export function resampleFloat32(
  samples: Float32Array,
  fromRate: number,
  toRate: number
): Float32Array {
  if (!samples.length || !fromRate || !toRate || fromRate === toRate) {
    return samples;
  }
  const ratio = fromRate / toRate;
  const outLength = Math.max(1, Math.round(samples.length / ratio));
  const out = new Float32Array(outLength);
  for (let i = 0; i < outLength; i++) {
    const srcPos = i * ratio;
    const idx = Math.floor(srcPos);
    const frac = srcPos - idx;
    const s0 = samples[idx] ?? 0;
    const s1 = samples[Math.min(samples.length - 1, idx + 1)] ?? s0;
    out[i] = s0 + (s1 - s0) * frac;
  }
  return out;
}

export function float32ToPcm16Base64(float32: Float32Array): string {
  const pcm16 = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i++) {
    const clamped = Math.max(-1, Math.min(1, float32[i]));
    pcm16[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
  }
  const bytes = new Uint8Array(pcm16.buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...sub);
  }
  return btoa(binary);
}

export function computeRmsLevel(samples: Float32Array): number {
  if (samples.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i++) {
    sum += samples[i] * samples[i];
  }
  const rms = Math.sqrt(sum / samples.length);
  return Math.min(1, rms * 4.5);
}

const MIC_WORKLET_CODE = `
class JarvisMicCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this._buf = new Float32Array(2048);
    this._idx = 0;
  }
  process(inputs) {
    const input = inputs[0];
    if (!input || !input[0]) return true;
    const ch0 = input[0];
    const ch1 = input[1];
    for (let i = 0; i < ch0.length; i++) {
      const sample = ch1 ? (ch0[i] + ch1[i]) * 0.5 : ch0[i];
      this._buf[this._idx++] = sample;
      if (this._idx >= this._buf.length) {
        const out = this._buf.slice();
        this.port.postMessage(out, [out.buffer]);
        this._idx = 0;
      }
    }
    return true;
  }
}
registerProcessor("jarvis-mic-capture", JarvisMicCaptureProcessor);
`;

export function createMicWorkletBlobUrl(): string {
  const blob = new Blob([MIC_WORKLET_CODE], { type: "application/javascript" });
  return URL.createObjectURL(blob);
}

export class GaplessPcmPlayer {
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private freqData: Uint8Array<ArrayBuffer> | null = null;
  private waveData: Uint8Array<ArrayBuffer> | null = null;
  private nextStartTime = 0;
  private activeSources = new Set<AudioBufferSourceNode>();
  private muted = false;
  private cyberVoice = true;
  private glitchTimerId: number | null = null;

  private gainNode: GainNode | null = null;
  private bassFilter: BiquadFilterNode | null = null;
  private presenceFilter: BiquadFilterNode | null = null;
  private metallicBand: BiquadFilterNode | null = null;
  private combDelayA: DelayNode | null = null;
  private combFeedbackA: GainNode | null = null;
  private combGainA: GainNode | null = null;
  private combDelayB: DelayNode | null = null;
  private combFeedbackB: GainNode | null = null;
  private combGainB: GainNode | null = null;
  private shaper: WaveShaperNode | null = null;
  private glitchModGain: GainNode | null = null;
  private ringCarrier: OscillatorNode | null = null;
  private ringDepth: GainNode | null = null;
  private dryGain: GainNode | null = null;
  private wetBus: GainNode | null = null;

  private makeCyberCurve(): Float32Array<ArrayBuffer> {
    const samples = 1024;
    const curve = new Float32Array(new ArrayBuffer(samples * 4));
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / samples - 1;
      // Stepped synthetic soft saturation for futuristic android vocal texture
      const stepped = Math.round(x * 26) / 26;
      curve[i] = Math.tanh((x * 0.62 + stepped * 0.38) * 1.65);
    }
    return curve;
  }

  public ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtxCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      try {
        this.ctx = new AudioCtxCtor({ sampleRate: 24000 });
      } catch {
        this.ctx = new AudioCtxCtor();
      }

      this.gainNode = this.ctx.createGain();
      this.gainNode.gain.value = this.muted ? 0 : 1;

      // Sub-bass authority + crisp metallic upper-mid vocal resonance
      this.bassFilter = this.ctx.createBiquadFilter();
      this.bassFilter.type = "lowshelf";
      this.bassFilter.frequency.value = 140;
      this.bassFilter.gain.value = this.cyberVoice ? 6.2 : 0;

      this.presenceFilter = this.ctx.createBiquadFilter();
      this.presenceFilter.type = "highshelf";
      this.presenceFilter.frequency.value = 2400;
      this.presenceFilter.gain.value = this.cyberVoice ? 5.0 : 0;

      this.metallicBand = this.ctx.createBiquadFilter();
      this.metallicBand.type = "peaking";
      this.metallicBand.frequency.value = 1380;
      this.metallicBand.Q.value = 2.6;
      this.metallicBand.gain.value = this.cyberVoice ? 4.8 : 0;

      // Stepped cyber harmonic shaper
      this.shaper = this.ctx.createWaveShaper();
      this.shaper.curve = this.makeCyberCurve();
      this.shaper.oversample = "2x";

      // Titanium chassis feedback-comb delays (4.1ms + 8.9ms)
      this.dryGain = this.ctx.createGain();
      this.dryGain.gain.value = 0.62;

      this.wetBus = this.ctx.createGain();
      this.wetBus.gain.value = this.cyberVoice ? 0.74 : 0;

      this.combDelayA = this.ctx.createDelay(0.05);
      this.combDelayA.delayTime.value = 0.0041;
      this.combFeedbackA = this.ctx.createGain();
      this.combFeedbackA.gain.value = 0.38;
      this.combGainA = this.ctx.createGain();
      this.combGainA.gain.value = 0.56;

      this.combDelayB = this.ctx.createDelay(0.05);
      this.combDelayB.delayTime.value = 0.0089;
      this.combFeedbackB = this.ctx.createGain();
      this.combFeedbackB.gain.value = 0.36;
      this.combGainB = this.ctx.createGain();
      this.combGainB.gain.value = 0.48;

      // 92Hz android metallic ring-modulation sideband + micro-glitch bus
      this.glitchModGain = this.ctx.createGain();
      this.glitchModGain.gain.value = 1.0;

      this.ringCarrier = this.ctx.createOscillator();
      this.ringCarrier.type = "sine";
      this.ringCarrier.frequency.value = 92;
      this.ringDepth = this.ctx.createGain();
      this.ringDepth.gain.value = this.cyberVoice ? 0.16 : 0;
      this.ringCarrier.connect(this.ringDepth);
      this.ringDepth.connect(this.glitchModGain.gain);
      this.ringCarrier.start();

      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 128;
      this.analyser.smoothingTimeConstant = 0.72;
      this.freqData = new Uint8Array(
        new ArrayBuffer(this.analyser.frequencyBinCount)
      );
      this.waveData = new Uint8Array(
        new ArrayBuffer(this.analyser.frequencyBinCount)
      );

      this.gainNode.connect(this.bassFilter);
      this.bassFilter.connect(this.presenceFilter);
      this.presenceFilter.connect(this.metallicBand);

      // Dry path
      this.metallicBand.connect(this.dryGain);
      this.dryGain.connect(this.glitchModGain);

      // Wet metallic feedback-comb resonance path
      this.metallicBand.connect(this.shaper);

      this.shaper.connect(this.combDelayA);
      this.combDelayA.connect(this.combFeedbackA);
      this.combFeedbackA.connect(this.combDelayA);
      this.combDelayA.connect(this.combGainA);
      this.combGainA.connect(this.wetBus);

      this.shaper.connect(this.combDelayB);
      this.combDelayB.connect(this.combFeedbackB);
      this.combFeedbackB.connect(this.combDelayB);
      this.combDelayB.connect(this.combGainB);
      this.combGainB.connect(this.wetBus);

      this.wetBus.connect(this.glitchModGain);
      this.glitchModGain.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private scheduleMicroGlitchLoop() {
    if (!this.cyberVoice || this.glitchTimerId !== null) return;
    const scheduleNext = () => {
      if (!this.cyberVoice || !this.isPlaying()) {
        this.glitchTimerId = null;
        return;
      }
      if (this.ctx && this.glitchModGain) {
        const now = this.ctx.currentTime;
        // Brief crisp synthetic speech splice stutter (45ms micro-dip + spike)
        this.glitchModGain.gain.setValueAtTime(1.0, now);
        this.glitchModGain.gain.setValueAtTime(0.18, now + 0.008);
        this.glitchModGain.gain.setValueAtTime(1.22, now + 0.026);
        this.glitchModGain.gain.setValueAtTime(0.32, now + 0.042);
        this.glitchModGain.gain.setValueAtTime(1.0, now + 0.06);
      }
      const nextDelay = 480 + Math.random() * 920;
      this.glitchTimerId = window.setTimeout(scheduleNext, nextDelay);
    };
    this.glitchTimerId = window.setTimeout(scheduleNext, 340);
  }

  private clearMicroGlitchLoop() {
    if (this.glitchTimerId !== null) {
      window.clearTimeout(this.glitchTimerId);
      this.glitchTimerId = null;
    }
    if (this.ctx && this.glitchModGain) {
      this.glitchModGain.gain.setValueAtTime(1.0, this.ctx.currentTime);
    }
  }

  public setCyberVoice(enabled: boolean) {
    this.cyberVoice = enabled;
    if (
      this.ctx &&
      this.bassFilter &&
      this.presenceFilter &&
      this.metallicBand &&
      this.wetBus &&
      this.ringDepth
    ) {
      const t = this.ctx.currentTime;
      this.bassFilter.gain.setValueAtTime(enabled ? 6.2 : 0, t);
      this.presenceFilter.gain.setValueAtTime(enabled ? 5.0 : 0, t);
      this.metallicBand.gain.setValueAtTime(enabled ? 4.8 : 0, t);
      this.wetBus.gain.setValueAtTime(enabled ? 0.74 : 0, t);
      this.ringDepth.gain.setValueAtTime(enabled ? 0.16 : 0, t);
    }
    if (!enabled) {
      this.clearMicroGlitchLoop();
    }
  }

  public setDeepTone(enabled: boolean) {
    this.setCyberVoice(enabled);
  }

  public setMuted(muted: boolean) {
    this.muted = muted;
    if (this.gainNode && this.ctx) {
      this.gainNode.gain.setValueAtTime(muted ? 0 : 1, this.ctx.currentTime);
    }
  }

  public enqueueBase64Pcm24k(base64: string) {
    const ctx = this.ensureContext();
    if (!this.gainNode) return;

    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }

    const int16 = new Int16Array(bytes.buffer);
    const float32 = new Float32Array(int16.length);
    for (let i = 0; i < int16.length; i++) {
      float32[i] = int16[i] / 32768;
    }

    const audioBuffer = ctx.createBuffer(1, float32.length, 24000);
    audioBuffer.copyToChannel(float32, 0);

    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(this.gainNode);

    const now = ctx.currentTime;
    if (this.nextStartTime < now + 0.02) {
      this.nextStartTime = now + 0.03;
    }

    source.start(this.nextStartTime);
    this.nextStartTime += audioBuffer.duration;

    this.activeSources.add(source);
    this.scheduleMicroGlitchLoop();
    source.onended = () => {
      this.activeSources.delete(source);
      if (this.activeSources.size === 0) {
        this.clearMicroGlitchLoop();
      }
    };
  }

  // Play unary TTS WAV response through the metallic feedback-comb & glitch DSP graph
  public async playWavBase64(base64: string): Promise<void> {
    const ctx = this.ensureContext();
    if (!this.gainNode) return;

    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }

    const decoded = await ctx.decodeAudioData(bytes.buffer.slice(0));
    const source = ctx.createBufferSource();
    source.buffer = decoded;
    source.connect(this.gainNode);

    this.stopAll();
    const startAt = ctx.currentTime + 0.02;
    this.nextStartTime = startAt + decoded.duration;
    this.activeSources.add(source);
    this.scheduleMicroGlitchLoop();

    await new Promise<void>((resolve) => {
      source.onended = () => {
        this.activeSources.delete(source);
        if (this.activeSources.size === 0) {
          this.clearMicroGlitchLoop();
        }
        resolve();
      };
      source.start(startAt);
    });
  }

  public stopAll() {
    this.clearMicroGlitchLoop();
    for (const src of this.activeSources) {
      try {
        src.stop();
      } catch {
        // ignore already-stopped sources
      }
    }
    this.activeSources.clear();
    if (this.ctx) {
      this.nextStartTime = this.ctx.currentTime;
    }
  }

  public isPlaying(): boolean {
    if (!this.ctx) return false;
    return (
      this.activeSources.size > 0 ||
      this.nextStartTime > this.ctx.currentTime + 0.05
    );
  }

  public getOutputLevel(): number {
    if (!this.analyser || !this.freqData || !this.isPlaying()) return 0;
    this.analyser.getByteFrequencyData(this.freqData);
    let sum = 0;
    for (let i = 0; i < this.freqData.length; i++) {
      sum += this.freqData[i];
    }
    return Math.min(1, sum / (this.freqData.length * 140));
  }

  public getFrequencyBins(binCount = 16): number[] {
    if (!this.analyser || !this.freqData || !this.isPlaying()) {
      return Array(binCount).fill(0);
    }
    this.analyser.getByteFrequencyData(this.freqData);
    const step = Math.max(1, Math.floor(this.freqData.length / binCount));
    const bins: number[] = [];
    for (let i = 0; i < binCount; i++) {
      let acc = 0;
      for (let j = 0; j < step; j++) {
        acc +=
          this.freqData[Math.min(this.freqData.length - 1, i * step + j)] || 0;
      }
      bins.push(Math.min(1, acc / (step * 210)));
    }
    return bins;
  }

  public getWaveformSamples(pointCount = 32): number[] {
    if (!this.analyser || !this.waveData || !this.isPlaying()) {
      return Array(pointCount).fill(0);
    }
    this.analyser.getByteTimeDomainData(this.waveData);
    const step = Math.max(1, Math.floor(this.waveData.length / pointCount));
    const out: number[] = [];
    for (let i = 0; i < pointCount; i++) {
      const v =
        this.waveData[Math.min(this.waveData.length - 1, i * step)] ?? 128;
      out.push((v - 128) / 128);
    }
    return out;
  }

  public dispose() {
    this.stopAll();
    try {
      this.ringCarrier?.stop();
    } catch {
      // ignore
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
      this.analyser = null;
      this.gainNode = null;
      this.freqData = null;
      this.waveData = null;
      this.ringCarrier = null;
    }
  }
}
