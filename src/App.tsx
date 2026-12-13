import { useCallback, useEffect, useRef, useState } from "react";
import {
  Activity,
  Camera,
  Check,
  Code2,
  Copy,
  Crosshair,
  Download,
  ExternalLink,
  Eye,
  Globe,
  ImagePlus,
  Lock,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Phone,
  PhoneOff,
  RefreshCw,
  ScanEye,
  Send,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
  X,
  Zap,
} from "lucide-react";
import {
  CyberHeadScene,
  type HandTrackerUiStatus,
  type VisorLayerMode,
} from "./components/CyberHeadScene.tsx";
import {
  CinematicTacticalBanner,
  CircularEnergyGauges,
  CyberGlitchText,
  Led3DDomeLamp,
  LiveAudioSpectrumEq,
  type TacticalFlashBanner,
  type TelemetryPoint,
  TelemetryHistoryChart,
} from "./components/CyberHudModules.tsx";
import { HudBootOverlay, type HudPowerState } from "./components/HudBootOverlay.tsx";
import { MacAgentPanel } from "./components/MacAgentPanel.tsx";
import { DemoScenariosPanel } from "./components/DemoScenariosPanel.tsx";
import { SilhouetteStudioModal } from "./components/SilhouetteStudioModal.tsx";
import { AirMouseTuningModal } from "./components/AirMouseTuningModal.tsx";
import { PixelLedMatrix } from "./components/PixelLedMatrix.tsx";
import {
  OperatorMemoryPanel,
  type OperatorMemoryRecord,
} from "./components/OperatorMemoryPanel.tsx";
import {
  type ChatTimelineItem,
  type JarvisCoreState,
  type SystemMetrics,
  type ToolExecutionLog,
} from "./shared/jarvisConfig.ts";
import {
  computeRmsLevel,
  createMicWorkletBlobUrl,
  float32ToPcm16Base64,
  GaplessPcmPlayer,
  resampleFloat32,
} from "./utils/audioPcm.ts";
import {
  checkMacAgentHealth,
  DEFAULT_PREVIEW_METRICS,
  executeJarvisTool,
  sendAirControlEvent,
} from "./utils/macAgentClient.ts";
import {
  type AirMouseConfig,
  type HandControlMode,
  loadAirMouseConfig,
  saveAirMouseConfig,
} from "./utils/handTracker.ts";
import {
  FingerSnapDetector,
  type SnapActionTarget,
  type SnapCountMode,
  type SnapTelemetry,
} from "./utils/snapDetector.ts";
import { cyberAudioFx } from "./utils/cyberAudioFx.ts";

type ActiveTab = "hud" | "agent" | "scenarios";

function formatClock(d: Date): string {
  return d.toLocaleTimeString("en-US", {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function makeId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

const DEFAULT_HAND_STATUS: HandTrackerUiStatus = {
  loading: false,
  ready: false,
  error: null,
  handDetected: false,
  gestureLabel: "TRACKING OFF",
  pinchScale: 1,
  pinchRatio: 1,
  desktopPaused: false,
  rawAnchor: null,
};

export function App() {
  const [powerState, setPowerState] = useState<HudPowerState>("booting");
  const [activeTab, setActiveTab] = useState<ActiveTab>("hud");
  const [showcaseMode, setShowcaseMode] = useState(false);
  const [clock, setClock] = useState(() => formatClock(new Date()));

  const [coreState, setCoreState] = useState<JarvisCoreState>("idle");
  const [liveConnected, setLiveConnected] = useState(false);
  const [liveMicActive, setLiveMicActive] = useState(false);
  const [micMuted, setMicMuted] = useState(false);
  const [speakerMuted, setSpeakerMuted] = useState(false);

  const [handTrackingEnabled, setHandTrackingEnabled] = useState(false);
  const [controlMode, setControlMode] = useState<HandControlMode>("desktop");
  const [handStatus, setHandStatus] = useState<HandTrackerUiStatus>(
    DEFAULT_HAND_STATUS
  );
  const [airMouseConfig, setAirMouseConfig] = useState<AirMouseConfig>(() =>
    loadAirMouseConfig()
  );
  const [airTuningOpen, setAirTuningOpen] = useState(false);

  const [studioOpen, setStudioOpen] = useState(false);
  const [activeSilhouetteId, setActiveSilhouetteId] = useState("cyber_agent");
  const [customSilhouetteDataUrl, setCustomSilhouetteDataUrl] = useState<
    string | null
  >(null);
  const [visorMode, setVisorMode] = useState<VisorLayerMode>("video_only");
  const [customGlbUrl, setCustomGlbUrl] = useState<string | null>(null);
  const [customGlbName, setCustomGlbName] = useState<string | null>(null);

  const [metrics, setMetrics] = useState<SystemMetrics>(DEFAULT_PREVIEW_METRICS);
  const [telemetryHistory, setTelemetryHistory] = useState<TelemetryPoint[]>(
    () => [
      { cpu: 12, ram: 56 },
      { cpu: 15, ram: 57 },
      { cpu: 14, ram: 58 },
    ]
  );
  const [macConnected, setMacConnected] = useState(false);
  const [macReason, setMacReason] = useState<string | undefined>(undefined);
  const [testingConnection, setTestingConnection] = useState(false);

  const [banner, setBanner] = useState<TacticalFlashBanner | null>(null);
  const [titleDecodeSeed, setTitleDecodeSeed] = useState(0);
  const bannerTimerRef = useRef<number | null>(null);

  const [timeline, setTimeline] = useState<ChatTimelineItem[]>([
    {
      id: "init-msg",
      role: "jarvis",
      text: "DÆMON neural core online, Operator. Voice link, optical Air Mouse, and M2 telemetry standing by.",
      timestamp: formatClock(new Date()),
    },
  ]);

  const [promptInput, setPromptInput] = useState("");
  const [sendingText, setSendingText] = useState(false);
  const [runningDiagnostic, setRunningDiagnostic] = useState(false);
  const [scanningSubsystem, setScanningSubsystem] = useState<
    "cpu" | "ram" | "app" | "audio" | "battery" | "uptime" | null
  >(null);
  const [attachedImage, setAttachedImage] = useState<{
    dataUrl: string;
    base64: string;
    mimeType: string;
  } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [cameraVisionEnabled, setCameraVisionEnabled] = useState(false);
  const captureCameraFrameRef = useRef<(() => Promise<string | null>) | null>(
    null
  );

  const [snapWakeArmed, setSnapWakeArmed] = useState(false);
  const [snapActionTarget, setSnapActionTarget] =
    useState<SnapActionTarget>("voice_and_air");
  const [snapCountMode, setSnapCountMode] = useState<SnapCountMode>("single");
  const [snapSensitivity, setSnapSensitivity] = useState(6);
  const [snapTelemetry, setSnapTelemetry] = useState<SnapTelemetry>({
    armed: false,
    level: 0,
    snapScore: 0,
    waitingSecondSnap: false,
  });
  const snapDetectorRef = useRef<FingerSnapDetector | null>(null);
  const snapPausedForVoiceRef = useRef(false);
  const snapActionTargetRef = useRef(snapActionTarget);
  const powerStateRef = useRef(powerState);
  const liveConnectedRef = useRef(liveConnected);

  const [memoryItems, setMemoryItems] = useState<OperatorMemoryRecord[]>([]);
  const [memoryLoading, setMemoryLoading] = useState(true);

  const pointerTargetRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const playerRef = useRef<GaplessPcmPlayer>(new GaplessPcmPlayer());
  const [micInputState, setMicInputState] = useState<
    "idle" | "listening" | "receiving" | "silent" | "unavailable"
  >("idle");
  const [micDenialHint, setMicDenialHint] = useState<string | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const micCtxRef = useRef<AudioContext | null>(null);
  const micWorkletRef = useRef<AudioWorkletNode | null>(null);
  const micProcRef = useRef<ScriptProcessorNode | null>(null);
  const micSinkRef = useRef<GainNode | null>(null);
  const micWatchdogRef = useRef<number | null>(null);
  const intentionalCloseRef = useRef(false);
  const micLevelRef = useRef(0);
  const micMutedRef = useRef(micMuted);
  const speakerMutedRef = useRef(speakerMuted);
  const macConnectedRef = useRef(macConnected);
  const metricsRef = useRef(metrics);
  const historyRef = useRef<
    Array<{ role: string; parts: Array<Record<string, unknown>> }>
  >([]);
  const streamContainerRef = useRef<HTMLDivElement | null>(null);
  const imageUploadRef = useRef<HTMLInputElement | null>(null);

  snapActionTargetRef.current = snapActionTarget;
  powerStateRef.current = powerState;
  liveConnectedRef.current = liveConnected;

  useEffect(() => {
    micMutedRef.current = micMuted;
  }, [micMuted]);

  useEffect(() => {
    speakerMutedRef.current = speakerMuted;
    playerRef.current.setMuted(speakerMuted);
    cyberAudioFx.setEnabled(!speakerMuted);
  }, [speakerMuted]);

  useEffect(() => {
    macConnectedRef.current = macConnected;
  }, [macConnected]);

  useEffect(() => {
    metricsRef.current = metrics;
  }, [metrics]);

  useEffect(() => {
    const id = window.setInterval(() => setClock(formatClock(new Date())), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === "h" || e.key === "H") {
        setActiveTab("hud");
        setShowcaseMode((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (timeline.length <= 1) return;
    const container = streamContainerRef.current;
    if (!container) return;
    container.scrollTo({
      top: container.scrollHeight,
      behavior: "smooth",
    });
  }, [timeline]);

  const triggerBanner = useCallback(
    (
      label: string,
      detail: string,
      variant: TacticalFlashBanner["variant"] = "executing"
    ) => {
      if (bannerTimerRef.current !== null) {
        window.clearTimeout(bannerTimerRef.current);
      }
      setBanner({
        id: makeId(),
        label,
        detail,
        variant,
      });
      bannerTimerRef.current = window.setTimeout(() => {
        setBanner(null);
      }, 2400);
    },
    []
  );

  const appendTimeline = useCallback(
    (item: Omit<ChatTimelineItem, "id" | "timestamp">) => {
      setTimeline((prev) => [
        ...prev.slice(-48),
        {
          ...item,
          id: makeId(),
          timestamp: formatClock(new Date()),
        },
      ]);
    },
    []
  );

  const refreshMacHealth = useCallback(async () => {
    const res = await checkMacAgentHealth();
    setMacConnected(res.connected);
    setMacReason(res.reason);
    if (res.metrics) {
      setMetrics(res.metrics);
      setTelemetryHistory((prev) => [
        ...prev.slice(-23),
        { cpu: res.metrics!.cpuPercent, ram: res.metrics!.memoryPercent },
      ]);
    }
  }, []);

  useEffect(() => {
    void refreshMacHealth();
    const id = window.setInterval(() => {
      void refreshMacHealth();
    }, 6000);
    return () => window.clearInterval(id);
  }, [refreshMacHealth]);

  const handleTestMacConnection = useCallback(async () => {
    setTestingConnection(true);
    try {
      await refreshMacHealth();
    } finally {
      setTestingConnection(false);
    }
  }, [refreshMacHealth]);

  const loadMemory = useCallback(async () => {
    try {
      const res = await fetch("/api/daemon/memory");
      if (!res.ok) return;
      const data = (await res.json()) as { items?: OperatorMemoryRecord[] };
      if (Array.isArray(data.items)) {
        setMemoryItems(data.items);
      }
    } catch {
      // ignore transient errors
    } finally {
      setMemoryLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMemory();
  }, [loadMemory]);

  const addMemoryItem = useCallback(
    async (
      text: string,
      category: "task" | "note",
      priority: "high" | "normal"
    ) => {
      const res = await fetch("/api/daemon/memory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, category, priority }),
      });
      if (res.ok) {
        const data = (await res.json()) as { items?: OperatorMemoryRecord[] };
        if (Array.isArray(data.items)) setMemoryItems(data.items);
      }
    },
    []
  );

  const toggleMemoryDone = useCallback(async (id: string, done: boolean) => {
    const res = await fetch(`/api/daemon/memory/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ done }),
    });
    if (res.ok) {
      const data = (await res.json()) as { items?: OperatorMemoryRecord[] };
      if (Array.isArray(data.items)) setMemoryItems(data.items);
    }
  }, []);

  const deleteMemoryItem = useCallback(async (id: string) => {
    const res = await fetch(`/api/daemon/memory/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      const data = (await res.json()) as { items?: OperatorMemoryRecord[] };
      if (Array.isArray(data.items)) setMemoryItems(data.items);
    }
  }, []);

  // Continuous 1 FPS live camera vision frame stream when Live Voice + Camera Vision are both active
  useEffect(() => {
    if (!cameraVisionEnabled || !liveConnected) return;
    const id = window.setInterval(() => {
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) return;
      const captureFn = captureCameraFrameRef.current;
      if (!captureFn) return;
      void captureFn().then((base64) => {
        if (base64 && ws.readyState === WebSocket.OPEN) {
          ws.send(
            JSON.stringify({
              type: "video",
              data: base64,
              mimeType: "image/jpeg",
            })
          );
        }
      });
    }, 1250);
    return () => window.clearInterval(id);
  }, [cameraVisionEnabled, liveConnected]);

  // Global mouse parallax tracking for stage
  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      const nx = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      const ny = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
      pointerTargetRef.current = { x: nx, y: ny };
    };
    window.addEventListener("mousemove", onMove, { passive: true });
    return () => window.removeEventListener("mousemove", onMove);
  }, []);

  const stopLiveAudio = useCallback(() => {
    intentionalCloseRef.current = true;
    micLevelRef.current = 0;
    if (micWatchdogRef.current !== null) {
      window.clearTimeout(micWatchdogRef.current);
      micWatchdogRef.current = null;
    }
    if (micWorkletRef.current) {
      try {
        micWorkletRef.current.port.onmessage = null;
        micWorkletRef.current.disconnect();
      } catch {
        // ignore
      }
      micWorkletRef.current = null;
    }
    if (micProcRef.current) {
      try {
        micProcRef.current.onaudioprocess = null;
        micProcRef.current.disconnect();
      } catch {
        // ignore
      }
      micProcRef.current = null;
    }
    if (micSinkRef.current) {
      try {
        micSinkRef.current.disconnect();
      } catch {
        // ignore
      }
      micSinkRef.current = null;
    }
    if (micCtxRef.current) {
      void micCtxRef.current.close().catch(() => {});
      micCtxRef.current = null;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
    if (wsRef.current) {
      const ws = wsRef.current;
      wsRef.current = null;
      ws.onopen = null;
      ws.onmessage = null;
      ws.onerror = null;
      ws.onclose = null;
      try {
        ws.close(1000, "Operator terminated");
      } catch {
        // ignore
      }
    }
    playerRef.current.stopAll();
    setMicInputState("idle");
    setMicDenialHint(null);
    setLiveMicActive(false);
    setLiveConnected(false);
    setCoreState("idle");
  }, []);

  useEffect(() => {
    return () => {
      stopLiveAudio();
      playerRef.current.dispose();
    };
  }, [stopLiveAudio]);

  // Keep coreState synced cleanly during voice output playback
  useEffect(() => {
    if (!liveConnected && coreState !== "speaking") return;
    const id = window.setInterval(() => {
      const playing = playerRef.current.isPlaying();
      setCoreState((prev) => {
        if (prev === "executing" || prev === "thinking" || prev === "error") {
          return prev;
        }
        if (playing) return "speaking";
        return liveConnected ? "listening" : "idle";
      });
    }, 140);
    return () => window.clearInterval(id);
  }, [liveConnected, coreState]);

  const startLiveVoice = useCallback(async () => {
    if (liveConnected || coreState === "connecting") {
      cyberAudioFx.playClick();
      stopLiveAudio();
      return;
    }

    cyberAudioFx.playConnect();
    intentionalCloseRef.current = false;
    setCoreState("connecting");
    setMicMuted(false);
    micMutedRef.current = false;
    triggerBanner("NEURAL LINK", "ESTABLISHING VOICE CHANNEL", "executing");

    // Pre-create and resume BOTH AudioContexts SYNCHRONOUSLY while inside the user click gesture
    const playCtx = playerRef.current.ensureContext();
    if (playCtx.state === "suspended") {
      void playCtx.resume().catch(() => {});
    }

    const AudioCtxCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    let preMicCtx: AudioContext | null = null;
    try {
      preMicCtx = new AudioCtxCtor();
      if (preMicCtx.state === "suspended") {
        void preMicCtx.resume().catch(() => {});
      }
    } catch {
      preMicCtx = null;
    }

    try {
      if (playCtx.state === "suspended") {
        await playCtx.resume().catch(() => {});
      }

      let micReady = false;
      let micWarning: string | null = null;
      let micSource: MediaStreamAudioSourceNode | null = null;
      let micWorklet: AudioWorkletNode | null = null;
      let micProc: ScriptProcessorNode | null = null;
      let micSink: GainNode | null = null;
      const micCtx = preMicCtx;
      let captureSampleRate = micCtx?.sampleRate || 48000;

      if (navigator.mediaDevices?.getUserMedia && micCtx) {
        try {
          let stream: MediaStream;
          try {
            stream = await navigator.mediaDevices.getUserMedia({
              audio: {
                echoCancellation: true,
                noiseSuppression: true,
                autoGainControl: true,
              },
              video: false,
            });
          } catch (firstMicErr) {
            if (
              firstMicErr instanceof DOMException &&
              (firstMicErr.name === "NotAllowedError" ||
                firstMicErr.name === "SecurityError")
            ) {
              throw firstMicErr;
            }
            // Fallback to unconstrained audio only if hardware rejected specific audio constraints
            stream = await navigator.mediaDevices.getUserMedia({
              audio: true,
              video: false,
            });
          }

          const track = stream.getAudioTracks()[0];
          if (!track || track.readyState !== "live") {
            stream.getTracks().forEach((t) => t.stop());
            throw new Error("Microphone track is not active.");
          }
          track.enabled = true;
          micStreamRef.current = stream;

          if (micCtx.state === "suspended") {
            await micCtx.resume().catch(() => {});
          }
          micCtxRef.current = micCtx;
          captureSampleRate = micCtx.sampleRate || 48000;

          micSource = micCtx.createMediaStreamSource(stream);
          micSink = micCtx.createGain();
          micSink.gain.value = 0;
          micSinkRef.current = micSink;

          // Prefer modern AudioWorklet capture; fall back to ScriptProcessor if unsupported
          if (typeof micCtx.audioWorklet?.addModule === "function") {
            try {
              const workletUrl = createMicWorkletBlobUrl();
              try {
                await micCtx.audioWorklet.addModule(workletUrl);
              } finally {
                URL.revokeObjectURL(workletUrl);
              }
              micWorklet = new AudioWorkletNode(micCtx, "jarvis-mic-capture", {
                numberOfInputs: 1,
                numberOfOutputs: 1,
                channelCount: 1,
              });
              micWorkletRef.current = micWorklet;
            } catch {
              micWorklet = null;
            }
          }

          if (!micWorklet) {
            micProc = micCtx.createScriptProcessor(2048, 1, 1);
            micProcRef.current = micProc;
          }

          micReady = true;
        } catch (micErr) {
          micReady = false;
          micWarning =
            micErr instanceof Error ? micErr.message : "Microphone unavailable";
          if (micStreamRef.current) {
            micStreamRef.current.getTracks().forEach((t) => t.stop());
            micStreamRef.current = null;
          }
          if (micCtx) {
            void micCtx.close().catch(() => {});
            micCtxRef.current = null;
          }
        }
      } else {
        micWarning = !navigator.mediaDevices?.getUserMedia
          ? "Microphone API unavailable"
          : "Web Audio API unavailable";
        if (micCtx) {
          void micCtx.close().catch(() => {});
        }
      }

      if (!micReady) {
        let permState: string | null = null;
        try {
          if (navigator.permissions?.query) {
            const p = await navigator.permissions.query({
              name: "microphone" as PermissionName,
            });
            permState = p.state;
          }
        } catch {
          // permissions query unsupported for microphone in some browsers
        }
        const inIframe =
          typeof window !== "undefined" && window.self !== window.top;
        const hintText =
          permState === "denied"
            ? "Tarayıcı veya sistem mikrofon izni kapalı. Adres çubuğundan/Sistem Ayarları'ndan Mikrofon'a izin verin veya yeni sekmede açın."
            : inIframe
              ? "Önizleme penceresi (iframe) mikrofon erişimini engelliyor. Tam sesli konuşma için uygulamayı doğrudan yeni sekmede açın."
              : `Mikrofon alınamadı (${micWarning ?? "izin/donanım yok"}).`;
        setMicDenialHint(hintText);
        setMicInputState("unavailable");
        appendTimeline({
          role: "jarvis",
          text: `${hintText} Şu an mikrofonsuz yazı-ses modundasınız — yazdığınız komutlar sesli yanıtlanır.`,
        });
      } else {
        setMicDenialHint(null);
        setMicInputState("listening");
      }

      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const wsUrl = `${protocol}//${window.location.host}/ws/jarvis-live?voice=Alnilam`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      let outputTranscriptAcc = "";
      let wsReadyReceived = false;
      let capturedFrames = 0;
      let maxRmsSeen = 0;

      const handlePcmFrame = (input: Float32Array) => {
        capturedFrames++;
        if (micMutedRef.current) {
          micLevelRef.current = 0;
          return;
        }
        const rms = computeRmsLevel(input);
        micLevelRef.current = rms;
        if (rms > maxRmsSeen) maxRmsSeen = rms;
        if (rms > 0.025) {
          setMicInputState((prev) => (prev === "receiving" ? prev : "receiving"));
        }
        if (ws.readyState === WebSocket.OPEN) {
          const pcm16k = resampleFloat32(input, captureSampleRate, 16000);
          ws.send(
            JSON.stringify({
              type: "audio",
              data: float32ToPcm16Base64(pcm16k),
            })
          );
        }
      };

      if (micReady && micSource && micSink && micCtx) {
        if (micWorklet) {
          micWorklet.port.onmessage = (ev: MessageEvent<Float32Array>) => {
            if (ev.data instanceof Float32Array) {
              handlePcmFrame(ev.data);
            }
          };
          micSource.connect(micWorklet);
          micWorklet.connect(micSink);
          micSink.connect(micCtx.destination);
        } else if (micProc) {
          micProc.onaudioprocess = (ev) => {
            const ch0 = ev.inputBuffer.getChannelData(0);
            handlePcmFrame(ch0);
          };
          micSource.connect(micProc);
          micProc.connect(micSink);
          micSink.connect(micCtx.destination);
        }
      }

      ws.onopen = () => {
        if (micCtx && micCtx.state === "suspended") {
          void micCtx.resume().catch(() => {});
        }
        if (micReady) {
          if (micWatchdogRef.current !== null) {
            window.clearTimeout(micWatchdogRef.current);
          }
          micWatchdogRef.current = window.setTimeout(() => {
            if (intentionalCloseRef.current || !wsRef.current) return;
            if (capturedFrames === 0) {
              setMicInputState("silent");
              appendTimeline({
                role: "jarvis",
                text: "Uyarı: Tarayıcı ses yakalamayı askıya aldı. Sayfa içine bir kez tıklayın veya mikrofon iznini kontrol edin.",
              });
            } else if (maxRmsSeen < 0.002 && !micMutedRef.current) {
              setMicInputState("silent");
              appendTimeline({
                role: "jarvis",
                text: "Mikrofon bağlı ancak ses sinyali çok zayıf (0 dB). Lütfen sistem mikrofonunuzun sessizde olmadığını doğrulayın.",
              });
            }
          }, 4500);
        }
      };

      ws.onmessage = async (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as {
            type: string;
            data?: string;
            text?: string;
            message?: string;
            code?: number;
            reason?: string;
            calls?: Array<{
              id?: string;
              name: string;
              args?: Record<string, unknown>;
            }>;
          };

          if (msg.type === "ready") {
            wsReadyReceived = true;
            setLiveConnected(true);
            setLiveMicActive(micReady);
            setCoreState("listening");
            triggerBanner(
              micReady ? "ACCESS GRANTED" : "TEXT-VOICE LINK",
              micReady
                ? "GEMINI LIVE VOICE ACTIVE"
                : "MIC-FREE TEXT-TO-VOICE ACTIVE",
              "granted"
            );
          } else if (msg.type === "audio" && msg.data) {
            playerRef.current.enqueueBase64Pcm24k(msg.data);
            setCoreState("speaking");
          } else if (msg.type === "input_transcript" && msg.text) {
            setMicInputState("receiving");
            appendTimeline({ role: "user", text: msg.text });
          } else if (msg.type === "output_transcript" && msg.text) {
            outputTranscriptAcc += msg.text;
          } else if (msg.type === "interrupted") {
            playerRef.current.stopAll();
            setCoreState("listening");
          } else if (msg.type === "turn_complete") {
            if (outputTranscriptAcc.trim()) {
              appendTimeline({ role: "jarvis", text: outputTranscriptAcc.trim() });
              outputTranscriptAcc = "";
            }
          } else if (msg.type === "tool_call" && Array.isArray(msg.calls)) {
            setCoreState("executing");
            const responses: Array<{
              id?: string;
              name: string;
              response: Record<string, unknown>;
              imageBase64?: string;
            }> = [];

            for (const call of msg.calls) {
              triggerBanner("EXECUTING", call.name.toUpperCase(), "executing");
              const execRes = await executeUnifiedTool(call.name, call.args ?? {});
              const logItem: ToolExecutionLog = {
                id: makeId(),
                name: call.name,
                args: call.args ?? {},
                status: execRes.ok ? "success" : "error",
                mode: execRes.mode,
                resultSummary: execRes.summary,
                timestamp: formatClock(new Date()),
                codePreview: execRes.codePreview,
                visualPreview: execRes.visualPreview,
                cameraSnapshotUrl: execRes.cameraSnapshotUrl,
                researchSources: execRes.researchSources,
              };
              appendTimeline({
                role: "tool",
                text: execRes.summary,
                toolLog: logItem,
              });
              responses.push({
                id: call.id,
                name: call.name,
                response: execRes.responsePayload,
                imageBase64: execRes.imageBase64,
              });
            }

            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: "tool_response", responses }));
            }
            setCoreState("listening");
          } else if (msg.type === "error") {
            cyberAudioFx.playGlitchBurst("error");
            triggerBanner("LINK FAULT", msg.message || "Voice error", "fault");
            appendTimeline({
              role: "jarvis",
              text: `Voice link fault: ${msg.message || "Unknown error"}`,
            });
            stopLiveAudio();
          } else if (msg.type === "session_closed") {
            if (msg.reason) {
              appendTimeline({
                role: "jarvis",
                text: `Voice session closed (${msg.code ?? "closed"}): ${msg.reason}`,
              });
            }
            stopLiveAudio();
          }
        } catch {
          // ignore malformed WS frames
        }
      };

      ws.onerror = () => {
        if (intentionalCloseRef.current) return;
        cyberAudioFx.playGlitchBurst("error");
        triggerBanner("LINK FAULT", "WEBSOCKET HANDSHAKE FAILED", "fault");
        appendTimeline({
          role: "jarvis",
          text: "Voice WebSocket handshake failed. Check network or try again.",
        });
        stopLiveAudio();
      };

      ws.onclose = (ev) => {
        if (intentionalCloseRef.current) return;
        if (!wsReadyReceived || (ev.code !== 1000 && ev.code !== 1005)) {
          triggerBanner(
            "LINK CLOSED",
            ev.reason || `WS CLOSED (${ev.code})`,
            "fault"
          );
          appendTimeline({
            role: "jarvis",
            text: `Voice link closed (${ev.code}${ev.reason ? `: ${ev.reason}` : ""}).`,
          });
        }
        stopLiveAudio();
      };
    } catch (err) {
      if (preMicCtx && !micCtxRef.current) {
        void preMicCtx.close().catch(() => {});
      }
      cyberAudioFx.playGlitchBurst("error");
      const msg =
        err instanceof Error ? err.message : "Voice initialization failed.";
      triggerBanner("VOICE FAULT", msg, "fault");
      appendTimeline({ role: "jarvis", text: msg });
      stopLiveAudio();
    }
  }, [appendTimeline, coreState, liveConnected, stopLiveAudio, triggerBanner]);

  const executeUnifiedTool = useCallback(
    async (toolName: string, rawArgs: Record<string, unknown>) => {
      if (toolName === "control_air_mouse") {
        const enabled = Boolean(rawArgs.enabled);
        const requestedMode =
          rawArgs.mode === "hud" || rawArgs.mode === "desktop"
            ? rawArgs.mode
            : enabled
              ? "desktop"
              : controlMode;
        const macro = String(rawArgs.macro || "none");

        setControlMode(requestedMode);
        setHandTrackingEnabled(enabled);

        if (macro === "open_tuning") {
          setAirTuningOpen(true);
        } else if (
          (macro === "mission_control" ||
            macro === "space_left" ||
            macro === "space_right") &&
          macConnectedRef.current
        ) {
          sendAirControlEvent({ action: macro });
        }

        const label = enabled
          ? `Air Mouse & el takibi AÇILDI (${requestedMode.toUpperCase()} modu${macro !== "none" ? `, makro: ${macro}` : ""}).`
          : "Air Mouse & el takibi KAPATILDI.";
        triggerBanner(
          "HUD OPTICS",
          enabled ? "AIR MOUSE ENGAGED" : "AIR MOUSE DISENGAGED",
          "granted"
        );
        return {
          mode: macConnectedRef.current ? ("mac-local" as const) : ("preview" as const),
          ok: true,
          summary: label,
          responsePayload: {
            ok: true,
            enabled,
            mode: requestedMode,
            macro,
            macAgentConnected: macConnectedRef.current,
          },
        };
      }

      if (toolName === "capture_and_analyze_camera") {
        if (typeof rawArgs.toggleLiveStream === "boolean") {
          setCameraVisionEnabled(rawArgs.toggleLiveStream);
        }
        const captureFn = captureCameraFrameRef.current;
        const b64 = captureFn ? await captureFn() : null;
        if (!b64) {
          return {
            mode: "preview" as const,
            ok: false,
            summary:
              "MacBook kamerasından kare alınamadı. Tarayıcı kamera iznini veya yeni sekmede açmayı kontrol edin.",
            responsePayload: {
              ok: false,
              error: "Camera frame unavailable (permission denied or camera busy).",
            },
          };
        }
        return {
          mode: "preview" as const,
          ok: true,
          summary: "Canlı MacBook kamera karesi yakalandı ve analiz için iletildi.",
          responsePayload: {
            ok: true,
            question: String(rawArgs.question || "Inspect camera frame"),
            liveStreamActive:
              typeof rawArgs.toggleLiveStream === "boolean"
                ? rawArgs.toggleLiveStream
                : cameraVisionEnabled,
          },
          imageBase64: b64,
          cameraSnapshotUrl: `data:image/jpeg;base64,${b64}`,
        };
      }

      const execRes = await executeJarvisTool(
        toolName,
        rawArgs,
        metricsRef.current,
        macConnectedRef.current
      );
      if (execRes.updatedMetrics) {
        setMetrics((prev) => ({ ...prev, ...execRes.updatedMetrics }));
        if (
          execRes.updatedMetrics.cpuPercent !== undefined ||
          execRes.updatedMetrics.memoryPercent !== undefined
        ) {
          setTelemetryHistory((prev) => [
            ...prev.slice(-23),
            {
              cpu:
                execRes.updatedMetrics?.cpuPercent ??
                metricsRef.current.cpuPercent,
              ram:
                execRes.updatedMetrics?.memoryPercent ??
                metricsRef.current.memoryPercent,
            },
          ]);
        }
      }
      if (toolName === "manage_operator_memory") {
        void loadMemory();
      }
      return execRes;
    },
    [cameraVisionEnabled, controlMode, loadMemory, triggerBanner]
  );

  // Finger Snap Wake Detector lifecycle
  const startSnapDetector = useCallback(async () => {
    if (!snapDetectorRef.current) {
      snapDetectorRef.current = new FingerSnapDetector({
        sensitivity: snapSensitivity,
        countMode: snapCountMode,
        onTelemetry: (t) => setSnapTelemetry(t),
        onError: (msg) => {
          setSnapWakeArmed(false);
          appendTimeline({
            role: "jarvis",
            text: `Şıklatma sensörü hatası: ${msg}`,
          });
        },
        onSnapDetected: ({ mode }) => {
          cyberAudioFx.playBootSequence();
          setTitleDecodeSeed((n) => n + 1);
          triggerBanner(
            "SNAP DETECTED",
            `${mode === "double" ? "2X" : "1X"} FINGER SNAP // NEURAL WAKE`,
            "granted"
          );

          if (powerStateRef.current !== "online") {
            setPowerState("online");
          }

          const target = snapActionTargetRef.current;
          if (target === "air_mouse" || target === "voice_and_air") {
            setControlMode("desktop");
            setHandTrackingEnabled(true);
          }
          if (
            (target === "voice" || target === "voice_and_air") &&
            !liveConnectedRef.current
          ) {
            snapPausedForVoiceRef.current = true;
            snapDetectorRef.current?.stop();
            void startLiveVoice();
          }
        },
      });
    } else {
      snapDetectorRef.current.setSensitivity(snapSensitivity);
      snapDetectorRef.current.setCountMode(snapCountMode);
    }

    const ok = await snapDetectorRef.current.start();
    setSnapWakeArmed(ok);
    return ok;
  }, [appendTimeline, snapCountMode, snapSensitivity, startLiveVoice, triggerBanner]);

  const toggleSnapWake = useCallback(async () => {
    if (snapWakeArmed) {
      snapPausedForVoiceRef.current = false;
      snapDetectorRef.current?.stop();
      setSnapWakeArmed(false);
      triggerBanner("SNAP SENSOR", "ACOUSTIC TRIGGER DISARMED", "fault");
    } else {
      const ok = await startSnapDetector();
      if (ok) {
        triggerBanner("SNAP SENSOR", "FINGER SNAP TRIGGER ARMED", "granted");
      }
    }
  }, [snapWakeArmed, startSnapDetector, triggerBanner]);

  useEffect(() => {
    snapDetectorRef.current?.setSensitivity(snapSensitivity);
  }, [snapSensitivity]);

  useEffect(() => {
    snapDetectorRef.current?.setCountMode(snapCountMode);
  }, [snapCountMode]);

  useEffect(() => {
    if (!liveConnected && snapPausedForVoiceRef.current) {
      snapPausedForVoiceRef.current = false;
      const t = window.setTimeout(() => {
        void startSnapDetector();
      }, 350);
      return () => window.clearTimeout(t);
    }
  }, [liveConnected, startSnapDetector]);

  useEffect(() => {
    return () => {
      snapDetectorRef.current?.stop();
    };
  }, []);

  const speakTextReply = useCallback(async (text: string) => {
    if (speakerMutedRef.current || !text.trim()) return;
    try {
      const res = await fetch("/api/jarvis/speak", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, voiceName: "Alnilam" }),
      });
      if (!res.ok) return;
      const data = (await res.json()) as { audioBase64?: string };
      if (data.audioBase64) {
        setCoreState("speaking");
        await playerRef.current.playWavBase64(data.audioBase64);
        setCoreState((prev) => (prev === "speaking" ? "idle" : prev));
      }
    } catch {
      // Non-fatal if TTS playback is unavailable
    }
  }, []);

  const sendCommand = useCallback(
    async (rawPrompt: string) => {
      const prompt = rawPrompt.trim();
      if (!prompt || sendingText) return;

      cyberAudioFx.playClick();
      setSendingText(true);
      setCoreState("thinking");
      setActiveTab("hud");

      appendTimeline({
        role: "user",
        text: prompt,
        attachmentPreview: attachedImage?.dataUrl,
      });

      const currentAttachment = attachedImage;
      setPromptInput("");
      setAttachedImage(null);

      // Route text directly over active Gemini Live WebSocket (supports mic-free text-to-voice mode)
      if (
        liveConnected &&
        !currentAttachment &&
        wsRef.current &&
        wsRef.current.readyState === WebSocket.OPEN
      ) {
        try {
          wsRef.current.send(JSON.stringify({ type: "text", text: prompt }));
          setSendingText(false);
          return;
        } catch {
          // Fall through to standard HTTP command route if WS send fails
        }
      }

      try {
        const res = await fetch("/api/jarvis/command", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            prompt,
            imageBase64: currentAttachment?.base64,
            imageMimeType: currentAttachment?.mimeType,
            history: historyRef.current,
          }),
        });

        const data = (await res.json()) as {
          error?: string;
          replyText?: string;
          functionCalls?: Array<{
            id?: string;
            name: string;
            args?: Record<string, unknown>;
          }>;
          modelContent?: Record<string, unknown> | null;
          userContent?: Record<string, unknown>;
        };

        if (!res.ok) {
          throw new Error(data.error || "Command dispatch failed.");
        }

        const nextHistory = [...historyRef.current];
        if (data.userContent) nextHistory.push(data.userContent as never);
        if (data.modelContent) nextHistory.push(data.modelContent as never);

        let finalReply = data.replyText || "";

        if (data.functionCalls && data.functionCalls.length > 0) {
          setCoreState("executing");
          const functionResponses: Array<{
            id?: string;
            name: string;
            response: Record<string, unknown>;
            imageBase64?: string;
          }> = [];

          for (const call of data.functionCalls) {
            triggerBanner("EXECUTING", call.name.toUpperCase(), "executing");
            const execRes = await executeUnifiedTool(call.name, call.args ?? {});
            const logItem: ToolExecutionLog = {
              id: makeId(),
              name: call.name,
              args: call.args ?? {},
              status: execRes.ok ? "success" : "error",
              mode: execRes.mode,
              resultSummary: execRes.summary,
              timestamp: formatClock(new Date()),
              codePreview: execRes.codePreview,
              visualPreview: execRes.visualPreview,
              cameraSnapshotUrl: execRes.cameraSnapshotUrl,
              researchSources: execRes.researchSources,
            };
            appendTimeline({
              role: "tool",
              text: execRes.summary,
              toolLog: logItem,
            });
            functionResponses.push({
              id: call.id,
              name: call.name,
              response: execRes.responsePayload,
              imageBase64: execRes.imageBase64,
            });
          }

          const followRes = await fetch("/api/jarvis/tool-followup", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              contents: nextHistory,
              functionResponses,
            }),
          });
          const followData = (await followRes.json()) as {
            replyText?: string;
            modelContent?: Record<string, unknown> | null;
          };
          if (followData.replyText) {
            finalReply = followData.replyText;
          }
          if (followData.modelContent) {
            nextHistory.push(followData.modelContent as never);
          }
          triggerBanner("ACCESS GRANTED", "DIRECTIVE COMPLETE", "granted");
        }

        historyRef.current = nextHistory.slice(-10);

        if (finalReply.trim()) {
          appendTimeline({ role: "jarvis", text: finalReply.trim() });
          if (!liveConnected) {
            void speakTextReply(finalReply.trim());
          }
        }
      } catch (err) {
        cyberAudioFx.playGlitchBurst("error");
        const msg = err instanceof Error ? err.message : "Command failed.";
        triggerBanner("COMMAND FAULT", msg, "fault");
        appendTimeline({ role: "jarvis", text: `Fault: ${msg}` });
      } finally {
        setSendingText(false);
        setCoreState((prev) =>
          prev === "speaking" || liveConnected ? prev : "idle"
        );
      }
    },
    [
      appendTimeline,
      attachedImage,
      executeUnifiedTool,
      liveConnected,
      sendingText,
      speakTextReply,
      triggerBanner,
    ]
  );

  const scanCameraNow = useCallback(async () => {
    const captureFn = captureCameraFrameRef.current;
    if (!captureFn) return;
    cyberAudioFx.playLock();
    triggerBanner("OPTICAL VISION", "CAPTURING CAMERA FRAME", "executing");
    const b64 = await captureFn();
    if (!b64) {
      appendTimeline({
        role: "jarvis",
        text: "Kameradan görüntü alınamadı. Tarayıcı kamera iznini kontrol edin.",
      });
      return;
    }
    const dataUrl = `data:image/jpeg;base64,${b64}`;
    setAttachedImage({ dataUrl, base64: b64, mimeType: "image/jpeg" });
    // Send directly with captured image context
    setSendingText(true);
    setCoreState("thinking");
    setActiveTab("hud");
    const prompt = "Kameramdaki canlı görüntüyü analiz et; ne görüyorsan kısaca Türkçe açıkla.";
    appendTimeline({
      role: "user",
      text: prompt,
      attachmentPreview: dataUrl,
    });
    setAttachedImage(null);
    try {
      const res = await fetch("/api/jarvis/command", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt,
          imageBase64: b64,
          imageMimeType: "image/jpeg",
          history: historyRef.current,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        replyText?: string;
        modelContent?: Record<string, unknown> | null;
        userContent?: Record<string, unknown>;
      };
      if (!res.ok) throw new Error(data.error || "Kamera analizi başarısız.");
      if (data.userContent) historyRef.current.push(data.userContent as never);
      if (data.modelContent) historyRef.current.push(data.modelContent as never);
      historyRef.current = historyRef.current.slice(-10);
      if (data.replyText?.trim()) {
        appendTimeline({ role: "jarvis", text: data.replyText.trim() });
        triggerBanner("VISION COMPLETE", "OPTICAL FRAME ANALYZED", "granted");
        if (!liveConnected) {
          void speakTextReply(data.replyText.trim());
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Kamera taraması başarısız.";
      appendTimeline({ role: "jarvis", text: `Fault: ${msg}` });
      triggerBanner("VISION FAULT", msg, "fault");
    } finally {
      setSendingText(false);
      setCoreState((prev) => (prev === "speaking" || liveConnected ? prev : "idle"));
    }
  }, [appendTimeline, liveConnected, speakTextReply, triggerBanner]);

  const requestOperatorBriefing = useCallback(() => {
    const pending = memoryItems.filter((i) => !i.done);
    const pendingList =
      pending.length > 0
        ? pending
            .slice(0, 5)
            .map((p, idx) => `${idx + 1}) [${p.priority.toUpperCase()}] ${p.text}`)
            .join("; ")
        : "Bekleyen açık görev yok";
    const prompt = `Operatöre kısa ve etkileyici bir günlük brifing ver. Sistem durumu: CPU %${Math.round(metricsRef.current.cpuPercent)}, RAM %${Math.round(metricsRef.current.memoryPercent)}. Operatör hafızasındaki bekleyen görevler: ${pendingList}.`;
    void sendCommand(prompt);
  }, [memoryItems, sendCommand]);

  const runSystemDiagnostic = useCallback(async () => {
    if (runningDiagnostic) return;
    cyberAudioFx.playLock();
    setRunningDiagnostic(true);
    setCoreState("executing");
    setActiveTab("hud");
    triggerBanner("DIAGNOSTIC", "SCANNING M2 & VISOR SUBSYSTEMS", "executing");

    appendTimeline({
      role: "user",
      text: "Run full system diagnostic (CPU, unified memory, audio, optics & 3D visor).",
    });

    try {
      const [healthRes, toolRes] = await Promise.all([
        checkMacAgentHealth(),
        executeJarvisTool(
          "get_system_status",
          {},
          metricsRef.current,
          macConnectedRef.current
        ),
      ]);

      setMacConnected(healthRes.connected);
      setMacReason(healthRes.reason);

      const latestMetrics: SystemMetrics = {
        ...metricsRef.current,
        ...(toolRes.updatedMetrics ?? {}),
        ...(healthRes.metrics ?? {}),
      };
      setMetrics(latestMetrics);
      setTelemetryHistory((prev) => [
        ...prev.slice(-23),
        {
          cpu: latestMetrics.cpuPercent,
          ram: latestMetrics.memoryPercent,
        },
      ]);

      const visorReady = Boolean(document.querySelector("canvas"));
      const audioReady =
        typeof window !== "undefined" &&
        ("AudioContext" in window || "webkitAudioContext" in window);

      const logItem: ToolExecutionLog = {
        id: makeId(),
        name: "get_system_status",
        args: { scope: "full_diagnostic" },
        status: "success",
        mode: toolRes.mode,
        resultSummary: toolRes.summary,
        timestamp: formatClock(new Date()),
      };
      appendTimeline({
        role: "tool",
        text: toolRes.summary,
        toolLog: logItem,
      });

      const report = [
        `DIAGNOSTIC COMPLETE // ${healthRes.connected ? "MAC_ONLINE" : "CLOUD_PREVIEW"}`,
        `• CPU LOAD: ${Math.round(latestMetrics.cpuPercent)}% | UNIFIED RAM: ${Math.round(latestMetrics.memoryPercent)}% (${latestMetrics.memoryUsedGb.toFixed(1)}/${latestMetrics.memoryTotalGb} GB)`,
        `• POWER: ${latestMetrics.batteryPercent ?? "--"}% (${latestMetrics.isCharging ? "AC" : "BAT"}) | ACTIVE_APP: ${latestMetrics.activeApp}`,
        `• AUDIO_OUT: ${latestMetrics.volumePercent}% (${speakerMutedRef.current ? "MUTED" : "ARMED"}) | WEB_AUDIO: ${audioReady ? "OK" : "UNAVAILABLE"}`,
        `• 3D_VISOR: ${visorReady ? "WEBGL_ACTIVE" : "INITIALIZING"} | HAND_OPTICS: ${handTrackingEnabled ? controlMode.toUpperCase() : "STANDBY"}`,
      ].join("\n");

      appendTimeline({
        role: "jarvis",
        text: report,
      });

      cyberAudioFx.playLock();
      triggerBanner("ACCESS GRANTED", "SYSTEM DIAGNOSTIC NOMINAL", "granted");
    } catch (err) {
      cyberAudioFx.playGlitchBurst("error");
      const msg = err instanceof Error ? err.message : "Diagnostic check failed.";
      triggerBanner("DIAGNOSTIC FAULT", msg, "fault");
      appendTimeline({ role: "jarvis", text: `Diagnostic fault: ${msg}` });
    } finally {
      setRunningDiagnostic(false);
      setCoreState((prev) =>
        prev === "speaking" || liveConnected ? prev : "idle"
      );
    }
  }, [
    appendTimeline,
    controlMode,
    handTrackingEnabled,
    liveConnected,
    runningDiagnostic,
    triggerBanner,
  ]);

  const pingSubsystem = useCallback(
    async (sub: "cpu" | "ram" | "app" | "audio" | "battery" | "uptime") => {
      cyberAudioFx.playLock();
      setScanningSubsystem(sub);
      try {
        const res = await checkMacAgentHealth();
        setMacConnected(res.connected);
        setMacReason(res.reason);
        const latest: SystemMetrics = {
          ...metricsRef.current,
          ...(res.metrics ?? {}),
        };
        if (res.metrics) {
          setMetrics(latest);
          setTelemetryHistory((prev) => [
            ...prev.slice(-23),
            { cpu: latest.cpuPercent, ram: latest.memoryPercent },
          ]);
        }

        const labelMap: Record<typeof sub, string> = {
          cpu: `CPU_CORE RADAR // ${Math.round(latest.cpuPercent)}% load nominal`,
          ram: `MEM_POOL SCAN // ${latest.memoryUsedGb.toFixed(1)}/${latest.memoryTotalGb} GB (${Math.round(latest.memoryPercent)}%)`,
          app: `ACTIVE_APP PROBE // Foreground context: ${latest.activeApp}`,
          audio: `AUDIO_OUT BUS // Level ${latest.volumePercent}% (${speakerMutedRef.current ? "MUTED" : "LIVE"})`,
          battery: `POWER CELL // ${latest.batteryPercent ?? "--"}% (${latest.isCharging ? "AC ADAPTER" : "BATTERY"})`,
          uptime: `KERNEL UPTIME // Continuous session ${latest.uptimeText}`,
        };

        appendTimeline({
          role: "tool",
          text: labelMap[sub],
        });
      } finally {
        window.setTimeout(() => {
          setScanningSubsystem((prev) => (prev === sub ? null : prev));
        }, 780);
      }
    },
    [appendTimeline]
  );

  const handleGestureAction = useCallback(
    (
      action:
        | "open_palm"
        | "closed_fist"
        | "swipe_left"
        | "swipe_right"
        | "mission_control"
    ) => {
      if (action === "open_palm") {
        setSpeakerMuted((m) => !m);
        triggerBanner("HUD OPTICS", "AUDIO OUTPUT TOGGLED", "granted");
      } else if (action === "closed_fist") {
        void runSystemDiagnostic();
      } else if (action === "mission_control") {
        triggerBanner("AIR MACRO", "MISSION CONTROL DISPATCHED", "granted");
      } else if (action === "swipe_left") {
        if (controlMode === "desktop") {
          triggerBanner("AIR MACRO", "PREVIOUS WORKSPACE", "granted");
        } else {
          setActiveTab((prev) =>
            prev === "hud" ? "scenarios" : prev === "scenarios" ? "agent" : "hud"
          );
        }
      } else if (action === "swipe_right") {
        if (controlMode === "desktop") {
          triggerBanner("AIR MACRO", "NEXT WORKSPACE", "granted");
        } else {
          setActiveTab((prev) =>
            prev === "hud" ? "agent" : prev === "agent" ? "scenarios" : "hud"
          );
        }
      }
    },
    [controlMode, runSystemDiagnostic, triggerBanner]
  );

  const getInputLevel = useCallback(() => micLevelRef.current, []);
  const getOutputLevel = useCallback(
    () => playerRef.current.getOutputLevel(),
    []
  );
  const getFrequencyBins = useCallback(
    () => playerRef.current.getFrequencyBins(20),
    []
  );

  const handleAirMouseConfigChange = useCallback((next: AirMouseConfig) => {
    const saved = saveAirMouseConfig(next);
    setAirMouseConfig(saved);
  }, []);

  const handleImageFileChange = (file: File | undefined) => {
    if (!file || !file.type.startsWith("image/")) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      const base64 = dataUrl.split(",")[1] || "";
      setAttachedImage({
        dataUrl,
        base64,
        mimeType: file.type || "image/jpeg",
      });
    };
    reader.readAsDataURL(file);
  };

  const handleBootComplete = useCallback(() => {
    setPowerState("online");
  }, []);

  const handleReboot = useCallback(() => {
    setPowerState("booting");
  }, []);

  return (
    <div className="min-h-screen bg-[#040406] text-[#E8222E] relative flex flex-col">
      <HudBootOverlay
        powerState={powerState}
        onBootComplete={handleBootComplete}
        onReboot={handleReboot}
        snapWakeArmed={snapWakeArmed}
        snapLevel={snapTelemetry.level}
        onToggleSnapWake={() => void toggleSnapWake()}
      />

      <CinematicTacticalBanner banner={banner} />

      {/* Background Tactical Grid & Scanlines */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 cyber-grid-bg opacity-35 z-0"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 cyber-scanlines opacity-40 z-0"
      />

      {/* Top Navigation Bar + Compact Top System-Status Pixel LED Strip */}
      <div className="sticky top-0 z-30 bg-[#040406]/95 backdrop-blur-md">
        <header className="border-b border-[#24242D]">
          <div className="mx-auto max-w-[1680px] px-4 sm:px-6 h-14 sm:h-15 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <Led3DDomeLamp
                size="md"
                tone={
                  coreState === "executing" || coreState === "thinking"
                    ? "amber"
                    : "crimson"
                }
                pulse={coreState !== "idle"}
                label="DÆMON Core Power LED"
              />
              <span className="font-display text-2xl sm:text-3xl font-black tracking-tight led-3d-white uppercase truncate">
                DÆMON
              </span>
              <span className="hidden sm:inline font-mono text-[11px] text-[#962A34] tracking-[0.2em]">
                // M2_CYBER_HUD
              </span>
            </div>

          <nav className="flex items-center border border-[#24242D] bg-[#0A0A0E] font-mono text-[11px]">
            {(
              [
                { id: "hud", label: "HUD" },
                { id: "agent", label: "MAC AGENT" },
                { id: "scenarios", label: "SCENARIOS" },
              ] as const
            ).map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    cyberAudioFx.playClick();
                    setActiveTab(tab.id);
                  }}
                  className={`px-3 sm:px-4 py-2 font-bold tracking-wider transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? "bg-[#FF1E2D] text-[#040406]"
                      : "text-[#B84550] hover:text-[#E8222E]"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <span className="hidden lg:inline font-mono text-xs text-[#962A34] tabular-nums">
              {clock}
            </span>

            <button
              type="button"
              onClick={() => {
                cyberAudioFx.playShutdownSequence();
                setPowerState("standby");
              }}
              className="cyber-lock cyber-chamfer-sm inline-flex items-center gap-1.5 border border-[#24242D] bg-[#0A0A0E] text-[#CBD5E1] hover:border-[#FF1E2D] hover:text-[#FF1E2D] px-2.5 py-2 font-mono text-[11px] font-bold tracking-wider cursor-pointer whitespace-nowrap"
              title="Suspend HUD to Standby (Use Finger Snap to wake on camera)"
            >
              <Lock className="h-3.5 w-3.5 text-[#FF1E2D]" />
              <span className="hidden xl:inline">STANDBY</span>
            </button>

            {activeTab === "hud" && (
              <button
                type="button"
                onClick={() => {
                  cyberAudioFx.playClick();
                  setShowcaseMode((prev) => !prev);
                }}
                className={`cyber-lock cyber-chamfer-sm inline-flex items-center gap-1.5 border px-3 py-2 font-mono text-[11px] font-bold tracking-wider cursor-pointer whitespace-nowrap ${
                  showcaseMode
                    ? "border-[#FF1E2D] bg-[#16070A] text-[#FF1E2D]"
                    : "border-[#24242D] bg-[#0A0A0E] text-[#CBD5E1] hover:border-[#FF1E2D] hover:text-[#FF1E2D]"
                }`}
                title="Toggle clean Showcase View (Shortcut: H)"
              >
                {showcaseMode ? (
                  <>
                    <Minimize2 className="h-3.5 w-3.5 text-[#FF1E2D]" />
                    <span className="hidden sm:inline">EXIT SHOWCASE</span>
                  </>
                ) : (
                  <>
                    <Maximize2 className="h-3.5 w-3.5 text-[#FF1E2D]" />
                    <span className="hidden sm:inline">SHOWCASE</span>
                  </>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={() => void startLiveVoice()}
              className={`cyber-lock cyber-chamfer-sm inline-flex items-center gap-2 px-3.5 sm:px-4 py-2 font-mono text-xs font-bold tracking-wider cursor-pointer whitespace-nowrap ${
                liveConnected
                  ? "border border-[#FF1E2D] bg-[#16070A] text-[#FF1E2D]"
                  : "bg-[#FF1E2D] text-[#040406] hover:bg-[#DC1424]"
              }`}
            >
              {liveConnected ? (
                <>
                  <PhoneOff className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">TERMINATE VOICE</span>
                  <span className="sm:hidden">STOP</span>
                </>
              ) : (
                <>
                  <Phone className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">INITIATE VOICE</span>
                  <span className="sm:hidden">VOICE</span>
                </>
              )}
            </button>
          </div>
          </div>
        </header>

        {/* Ultra-Thin Animation-Free Top Pixel LED Strip */}
        <PixelLedMatrix
          systemStatus={{
            coreState,
            macConnected,
            liveConnected,
            cpuPercent: metrics.cpuPercent,
            memoryPercent: metrics.memoryPercent,
            memoryUsedGb: metrics.memoryUsedGb,
            memoryTotalGb: metrics.memoryTotalGb,
            batteryPercent: metrics.batteryPercent,
            isCharging: metrics.isCharging,
            activeApp: metrics.activeApp,
          }}
        />
      </div>

      {/* Main Content */}
      <main className="relative z-10 flex-1">
        {activeTab === "agent" && (
          <MacAgentPanel
            macConnected={macConnected}
            macReason={macReason}
            onTestConnection={handleTestMacConnection}
            testingConnection={testingConnection}
          />
        )}

        {activeTab === "scenarios" && (
          <DemoScenariosPanel
            onRunScenario={(prompt) => {
              void sendCommand(prompt);
            }}
          />
        )}

        {activeTab === "hud" && (
          <div
            className={`mx-auto max-w-[1680px] ${
              showcaseMode
                ? "px-2 sm:px-4 py-3 space-y-3"
                : "px-4 sm:px-6 py-4 space-y-5"
            }`}
          >
            {/* Live Dashboard SYSTEM STATUS Strip with Interactive 3D Dome LED */}
            <section
              aria-label="System Status"
              className="relative overflow-hidden border border-[#24242D] bg-[#0A0A0E]/95 px-3.5 sm:px-4 py-2.5 flex flex-wrap items-center justify-between gap-x-5 gap-y-2 font-mono text-[11px]"
            >
              {(runningDiagnostic || sendingText || coreState === "executing") && (
                <div
                  aria-hidden="true"
                  className="cyber-data-bus pointer-events-none absolute top-0 left-0 right-0 h-[2px]"
                />
              )}
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => void runSystemDiagnostic()}
                  className="inline-flex items-center gap-2 cursor-pointer group"
                  title="Click to run live hardware diagnostic scan"
                >
                  <Led3DDomeLamp
                    size="md"
                    tone={
                      runningDiagnostic || coreState === "executing"
                        ? "amber"
                        : "crimson"
                    }
                    pulse={runningDiagnostic || coreState === "executing"}
                    label="System Status 3D LED"
                  />
                  <span className="font-bold tracking-[0.2em] led-3d-white-sm group-hover:text-[#FF1E2D] transition-colors">
                    SYSTEM STATUS
                  </span>
                </button>
                <span className="border border-[#2D1015] bg-[#140508] px-2 py-0.5 text-[10px] font-bold text-[#FF1E2D]">
                  {macConnected ? "MAC_ONLINE" : "CLOUD_PREVIEW"}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[10px] sm:text-[11px] tabular-nums">
                <span className="text-[#962A34]">
                  CORE{" "}
                  <strong className="text-[#E8222E]">
                    {coreState.toUpperCase()}
                  </strong>
                </span>
                <span className="text-[#962A34]">
                  VOICE{" "}
                  <strong className="led-3d-crimson">
                    {liveConnected
                      ? liveMicActive
                        ? "DUPLEX"
                        : "TEXT-LIVE"
                      : "STANDBY"}
                  </strong>
                </span>
                <span className="text-[#962A34]">
                  CPU{" "}
                  <strong className="text-[#CBD5E1]">
                    {Math.round(metrics.cpuPercent)}%
                  </strong>
                </span>
                <span className="text-[#962A34]">
                  RAM{" "}
                  <strong className="text-[#CBD5E1]">
                    {Math.round(metrics.memoryPercent)}% (
                    {metrics.memoryUsedGb.toFixed(1)}/{metrics.memoryTotalGb}GB)
                  </strong>
                </span>
                <span className="text-[#962A34]">
                  BAT{" "}
                  <strong className="text-[#CBD5E1]">
                    {metrics.batteryPercent ?? "--"}%{" "}
                    {metrics.isCharging ? "AC" : "BAT"}
                  </strong>
                </span>
                <span className="text-[#962A34]">
                  APP{" "}
                  <strong className="text-[#E8222E]">{metrics.activeApp}</strong>
                </span>
                <span className="hidden xl:inline text-[#962A34]">
                  UPTIME{" "}
                  <strong className="text-[#CBD5E1]">{metrics.uptimeText}</strong>
                </span>
              </div>
            </section>

            {/* Hero Stage: Collapsible Left Control & Enlarged Right 3D Depth Head */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
              {!showcaseMode && (
                <div className="lg:col-span-4 flex flex-col justify-between gap-5 border border-[#24242D] bg-[#0A0A0E]/95 p-5 sm:p-6 cyber-chamfer">
                  <div className="space-y-4">
                    <div className="flex items-center justify-between font-mono text-[11px] text-[#962A34]">
                      <span className="inline-flex items-center gap-2 font-bold tracking-[0.2em]">
                        <Led3DDomeLamp
                          size="sm"
                          tone={coreState === "executing" ? "amber" : "crimson"}
                          pulse={coreState !== "idle"}
                        />
                        <span className="led-3d-white-sm">
                          NEURAL CORE // {coreState.toUpperCase()}
                        </span>
                      </span>
                      <span className="tabular-nums text-[#962A34]">
                        {macConnected ? "MAC_ONLINE" : "CLOUD_PREVIEW"}
                      </span>
                    </div>

                    <div className="space-y-2">
                      <h1
                        onClick={() => {
                          cyberAudioFx.playClick();
                          setTitleDecodeSeed((n) => n + 1);
                        }}
                        onMouseEnter={() => setTitleDecodeSeed((n) => n + 1)}
                        className="font-display text-2xl sm:text-3xl xl:text-[2rem] font-black uppercase tracking-tight leading-[1.04] cursor-pointer select-none"
                        title="Click to run cyber cipher decode"
                      >
                        <CyberGlitchText
                          text="DÆMON"
                          triggerKey={`${coreState}-${powerState}-${titleDecodeSeed}`}
                          className="led-3d-white"
                        />{" "}
                        <CyberGlitchText
                          text="NEURAL OS"
                          triggerKey={`${coreState}-${powerState}-${titleDecodeSeed}`}
                          delayMs={110}
                          className="led-3d-crimson"
                        />
                      </h1>
                      <p className="font-mono text-xs text-[#A8535B] leading-relaxed">
                        3D volumetric video mesh, mouse-shatter physics,
                        curl-noise magnetic cloud, optical Air Mouse, and live
                        Apple M2 hardware telemetry.
                      </p>
                    </div>

                    {/* 20-Band All-Crimson Live Audio Frequency Spectrum */}
                    <div className="space-y-1.5 pt-1">
                      <div className="flex items-center justify-between font-mono text-[10px] text-[#962A34]">
                        <span>ACOUSTIC_SPECTRUM // 20-BAND</span>
                        <span className="text-[#FF1E2D] font-bold">
                          {liveConnected
                            ? liveMicActive
                              ? micInputState === "receiving"
                                ? "MIC_SIGNAL_OK"
                                : micInputState === "silent"
                                  ? "MIC_0DB_CHECK"
                                  : "LIVE_LISTENING"
                              : "TEXT_TO_VOICE"
                            : "SYNTH_MONITOR"}
                        </span>
                      </div>
                      <LiveAudioSpectrumEq
                        getFrequencyBins={getFrequencyBins}
                        getInputLevel={getInputLevel}
                        coreState={coreState}
                      />
                      {liveConnected && !liveMicActive && (
                        <div className="border border-[#FF1E2D]/50 bg-[#140508] p-2.5 space-y-2 font-mono text-[10px]">
                          <p className="text-[#E8222E] leading-snug">
                            {micDenialHint ??
                              "Mikrofon izni engellendi. Tam sesli konuşma için yeni sekmede açın veya tarayıcı iznini verin."}
                          </p>
                          <div className="flex flex-wrap items-center gap-2">
                            <a
                              href={
                                typeof window !== "undefined"
                                  ? window.location.href
                                  : "#"
                              }
                              target="_blank"
                              rel="noopener noreferrer"
                              className="cyber-lock inline-flex items-center gap-1.5 bg-[#FF1E2D] hover:bg-[#DC1424] text-[#040406] px-2.5 py-1 font-bold"
                            >
                              <ExternalLink className="h-3 w-3" />
                              <span>YENİ SEKMEDE AÇ</span>
                            </a>
                            <button
                              type="button"
                              onClick={() => {
                                cyberAudioFx.playClick();
                                stopLiveAudio();
                                window.setTimeout(() => {
                                  void startLiveVoice();
                                }, 120);
                              }}
                              className="cyber-lock inline-flex items-center gap-1 border border-[#FF1E2D]/60 bg-[#0A0A0E] hover:border-[#FF1E2D] text-[#FF1E2D] px-2.5 py-1 font-bold cursor-pointer"
                            >
                              <RefreshCw className="h-3 w-3" />
                              <span>TEKRAR DENE</span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* 4 Action Controls with Physical 3D Dome LEDs */}
                  <div className="grid grid-cols-2 gap-3 pt-2 font-mono text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        cyberAudioFx.playLock();
                        setHandTrackingEnabled((v) => !v);
                      }}
                      className={`cyber-lock border px-3.5 py-3 flex items-center justify-between gap-2 font-bold cursor-pointer ${
                        handTrackingEnabled
                          ? "border-[#FF1E2D] bg-[#16070A]"
                          : "border-[#24242D] bg-[#040406] hover:border-[#FF1E2D]/70"
                      }`}
                    >
                      <span className="inline-flex items-center gap-2 truncate">
                        <Led3DDomeLamp
                          size="sm"
                          tone={handTrackingEnabled ? "crimson" : "dim"}
                          pulse={handTrackingEnabled}
                        />
                        <Camera className="h-3.5 w-3.5 text-[#FF1E2D] shrink-0" />
                        <span className="truncate text-[#E2E8F0]">
                          HAND TRACKING
                        </span>
                      </span>
                      <span className="text-[10px] text-[#FF1E2D] shrink-0">
                        {handTrackingEnabled ? "ON" : "OFF"}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        cyberAudioFx.playClick();
                        setControlMode((m) =>
                          m === "desktop" ? "hud" : "desktop"
                        );
                      }}
                      className="cyber-lock border border-[#24242D] bg-[#040406] hover:border-[#FF1E2D]/70 px-3.5 py-3 flex items-center justify-between gap-2 font-bold cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-2 truncate">
                        <Led3DDomeLamp
                          size="sm"
                          tone={controlMode === "desktop" ? "crimson" : "amber"}
                        />
                        <Crosshair className="h-3.5 w-3.5 text-[#FF1E2D] shrink-0" />
                        <span className="truncate text-[#E2E8F0]">
                          {controlMode === "desktop" ? "AIR MOUSE" : "HUD OPTICS"}
                        </span>
                      </span>
                      <span className="text-[10px] text-[#FF1E2D] shrink-0">
                        MODE
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        cyberAudioFx.playClick();
                        if (micCtxRef.current?.state === "suspended") {
                          void micCtxRef.current.resume().catch(() => {});
                        }
                        if (liveConnected && !liveMicActive) {
                          stopLiveAudio();
                          window.setTimeout(() => {
                            void startLiveVoice();
                          }, 120);
                          return;
                        }
                        setMicMuted((m) => !m);
                      }}
                      className={`cyber-lock border px-3.5 py-3 flex items-center justify-between gap-2 font-bold cursor-pointer ${
                        micMuted
                          ? "border-[#FF1E2D] bg-[#16070A]"
                          : "border-[#24242D] bg-[#040406] hover:border-[#FF1E2D]/70"
                      }`}
                    >
                      <span className="inline-flex items-center gap-2">
                        <Led3DDomeLamp
                          size="sm"
                          tone={micMuted || !liveMicActive ? "dim" : "crimson"}
                          pulse={!micMuted && liveConnected && liveMicActive}
                        />
                        {micMuted ? (
                          <MicOff className="h-3.5 w-3.5 text-[#FF1E2D]" />
                        ) : (
                          <Mic className="h-3.5 w-3.5 text-[#FF1E2D]" />
                        )}
                        <span className="text-[#E2E8F0]">MIC</span>
                      </span>
                      <span className="text-[10px] text-[#FF1E2D]">
                        {liveConnected && !liveMicActive
                          ? "RETRY"
                          : micMuted
                            ? "MUTED"
                            : "LIVE"}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        const nextMuted = !speakerMuted;
                        if (!nextMuted) {
                          cyberAudioFx.setEnabled(true);
                          cyberAudioFx.playClick();
                        } else {
                          cyberAudioFx.playClick();
                        }
                        setSpeakerMuted(nextMuted);
                      }}
                      className={`cyber-lock border px-3.5 py-3 flex items-center justify-between gap-2 font-bold cursor-pointer ${
                        speakerMuted
                          ? "border-[#FF1E2D] bg-[#16070A]"
                          : "border-[#24242D] bg-[#040406] hover:border-[#FF1E2D]/70"
                      }`}
                    >
                      <span className="inline-flex items-center gap-2">
                        <Led3DDomeLamp
                          size="sm"
                          tone={speakerMuted ? "dim" : "crimson"}
                        />
                        {speakerMuted ? (
                          <VolumeX className="h-3.5 w-3.5 text-[#FF1E2D]" />
                        ) : (
                          <Volume2 className="h-3.5 w-3.5 text-[#FF1E2D]" />
                        )}
                        <span className="text-[#E2E8F0]">AUDIO</span>
                      </span>
                      <span className="text-[10px] text-[#FF1E2D]">
                        {speakerMuted ? "OFF" : "ON"}
                      </span>
                    </button>
                  </div>

                  {/* Finger-Snap Wake & Optical Camera Vision Controls */}
                  <div className="border-t border-[#24242D] pt-3 space-y-2 font-mono text-[10px]">
                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => void toggleSnapWake()}
                        className={`cyber-lock border px-3 py-2 flex items-center justify-between gap-1.5 font-bold cursor-pointer ${
                          snapWakeArmed
                            ? "border-[#FF1E2D] bg-[#16070A] text-[#FF1E2D]"
                            : "border-[#24242D] bg-[#040406] text-[#CBD5E1] hover:border-[#FF1E2D]/70"
                        }`}
                        title="Parmak şıklatarak DÆMON'u ve Air Mouse'u tetikle"
                      >
                        <span className="inline-flex items-center gap-1.5 truncate">
                          <Zap className="h-3.5 w-3.5 text-[#FF1E2D] shrink-0" />
                          <span className="truncate">SNAP WAKE</span>
                        </span>
                        <span className="text-[#FF1E2D] shrink-0">
                          {snapWakeArmed ? "ARMED" : "OFF"}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          cyberAudioFx.playLock();
                          setCameraVisionEnabled((v) => !v);
                        }}
                        className={`cyber-lock border px-3 py-2 flex items-center justify-between gap-1.5 font-bold cursor-pointer ${
                          cameraVisionEnabled
                            ? "border-[#FF1E2D] bg-[#16070A] text-[#FF1E2D]"
                            : "border-[#24242D] bg-[#040406] text-[#CBD5E1] hover:border-[#FF1E2D]/70"
                        }`}
                        title="Sesli bağlantı sırasında canlı kamera görüntüsü aktar (1 FPS)"
                      >
                        <span className="inline-flex items-center gap-1.5 truncate">
                          <Eye className="h-3.5 w-3.5 text-[#FF1E2D] shrink-0" />
                          <span className="truncate">CAM VISION</span>
                        </span>
                        <span className="text-[#FF1E2D] shrink-0">
                          {cameraVisionEnabled ? "LIVE" : "OFF"}
                        </span>
                      </button>
                    </div>

                    {snapWakeArmed && (
                      <div className="border border-[#2D1015] bg-[#040406] p-2.5 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[#962A34]">
                            SNAP RADAR {snapTelemetry.waitingSecondSnap ? "(2. ŞIK BEKLENİYOR)" : ""}
                          </span>
                          <div className="flex items-center gap-1">
                            {(["single", "double"] as const).map((m) => (
                              <button
                                key={m}
                                type="button"
                                onClick={() => setSnapCountMode(m)}
                                className={`px-1.5 py-0.5 border cursor-pointer ${
                                  snapCountMode === m
                                    ? "border-[#FF1E2D] bg-[#FF1E2D] text-[#040406] font-bold"
                                    : "border-[#24242D] text-[#962A34]"
                                }`}
                              >
                                {m === "single" ? "1X" : "2X"}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="h-1.5 w-full border border-[#24242D] bg-[#0A0A0E] overflow-hidden">
                          <div
                            className="h-full bg-[#FF1E2D] transition-[width] duration-75"
                            style={{
                              width: `${Math.min(100, Math.round(snapTelemetry.snapScore * 100))}%`,
                            }}
                          />
                        </div>

                        <div className="flex items-center justify-between gap-2">
                          <select
                            value={snapActionTarget}
                            onChange={(e) =>
                              setSnapActionTarget(e.target.value as SnapActionTarget)
                            }
                            aria-label="Snap wake action target"
                            className="bg-[#0A0A0E] border border-[#24242D] px-1.5 py-0.5 text-[10px] text-[#E2E8F0] outline-none"
                          >
                            <option value="voice_and_air">UYANDIR + SES + AIR MOUSE</option>
                            <option value="voice">UYANDIR + SES</option>
                            <option value="air_mouse">SADECE AIR MOUSE</option>
                          </select>

                          <label className="inline-flex items-center gap-1.5 text-[#962A34]">
                            <span>HASSASİYET</span>
                            <input
                              type="range"
                              min={1}
                              max={10}
                              value={snapSensitivity}
                              onChange={(e) =>
                                setSnapSensitivity(Number(e.target.value))
                              }
                              className="w-16 accent-[#FF1E2D] cursor-pointer"
                            />
                          </label>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* 3D Depth Particle Head + Magnetic Curl-Noise Cloud */}
              <div
                className={`relative border border-[#24242D] bg-[#040406] ${
                  showcaseMode ? "lg:col-span-12" : "lg:col-span-8"
                }`}
              >
                <CyberHeadScene
                  state={coreState}
                  getInputLevel={getInputLevel}
                  getOutputLevel={getOutputLevel}
                  getFrequencyBins={getFrequencyBins}
                  handTrackingEnabled={handTrackingEnabled}
                  controlMode={controlMode}
                  macConnected={macConnected}
                  pointerTargetRef={pointerTargetRef}
                  onGestureAction={handleGestureAction}
                  onTrackingStatusChange={setHandStatus}
                  activeSilhouetteId={activeSilhouetteId}
                  customSilhouetteDataUrl={customSilhouetteDataUrl}
                  customGlbUrl={customGlbUrl}
                  visorMode={visorMode}
                  airMouseConfig={airMouseConfig}
                  cameraVisionActive={cameraVisionEnabled}
                  captureCameraFrameRef={captureCameraFrameRef}
                  onOpenStudio={() => setStudioOpen(true)}
                  onOpenAirMouseTuning={() => setAirTuningOpen(true)}
                  showcaseMode={showcaseMode}
                />

                {showcaseMode && (
                  <div className="pointer-events-auto absolute left-4 bottom-4 z-30 flex flex-wrap items-center gap-2 font-mono text-[10px]">
                    <button
                      type="button"
                      onClick={() => {
                        cyberAudioFx.playClick();
                        setMicMuted((m) => !m);
                      }}
                      className="cyber-lock inline-flex items-center gap-1.5 border border-[#24242D] bg-[#0A0A0E] hover:border-[#FF1E2D] px-2.5 py-1.5 text-[#E8222E] cursor-pointer"
                    >
                      {micMuted ? (
                        <MicOff className="h-3 w-3 text-[#FF1E2D]" />
                      ) : (
                        <Mic className="h-3 w-3 text-[#FF1E2D]" />
                      )}
                      <span>{micMuted ? "MIC OFF" : "MIC LIVE"}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        cyberAudioFx.playLock();
                        setHandTrackingEnabled((v) => !v);
                      }}
                      className="cyber-lock inline-flex items-center gap-1.5 border border-[#24242D] bg-[#0A0A0E] hover:border-[#FF1E2D] px-2.5 py-1.5 text-[#E8222E] cursor-pointer"
                    >
                      <Camera className="h-3 w-3 text-[#FF1E2D]" />
                      <span>OPTICS {handTrackingEnabled ? "ON" : "OFF"}</span>
                    </button>
                  </div>
                )}
              </div>
            </section>

            {/* Lower Grid: M2 Telemetry + Neural Stream & Command Console */}
            {!showcaseMode && (
              <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                {/* Left Column: Telemetry Panel + Operator Memory Vault */}
                <div className="lg:col-span-4 space-y-5">
                <div className="space-y-4 border border-[#24242D] bg-[#0A0A0E]/95 p-5">
                  <div className="flex items-center justify-between border-b border-[#24242D] pb-3 font-mono text-xs">
                    <div className="flex items-center gap-2 font-bold">
                      <Led3DDomeLamp
                        size="md"
                        tone={runningDiagnostic ? "amber" : "crimson"}
                        pulse={runningDiagnostic}
                      />
                      <Activity className="h-4 w-4 text-[#FF1E2D]" />
                      <span className="led-3d-white-sm">HARDWARE TELEMETRY</span>
                    </div>
                    <button
                      type="button"
                      disabled={runningDiagnostic}
                      onClick={() => {
                        void runSystemDiagnostic();
                      }}
                      className="cyber-lock inline-flex items-center gap-1 border border-[#24242D] bg-[#040406] px-2.5 py-1 text-[10px] font-bold text-[#E2E8F0] hover:border-[#FF1E2D] disabled:opacity-50 cursor-pointer"
                    >
                      <RefreshCw
                        className={`h-3 w-3 text-[#FF1E2D] ${runningDiagnostic ? "animate-spin" : ""}`}
                      />
                      <span>{runningDiagnostic ? "SCANNING" : "DIAGNOSTIC"}</span>
                    </button>
                  </div>

                  <CircularEnergyGauges
                    cpuPercent={metrics.cpuPercent}
                    memoryPercent={metrics.memoryPercent}
                    memoryUsedGb={metrics.memoryUsedGb}
                    memoryTotalGb={metrics.memoryTotalGb}
                    scanning={
                      runningDiagnostic ||
                      scanningSubsystem === "cpu" ||
                      scanningSubsystem === "ram"
                    }
                    onInspectGauge={(metric) => {
                      void pingSubsystem(metric);
                    }}
                  />

                  <TelemetryHistoryChart
                    history={telemetryHistory}
                    scanning={runningDiagnostic || scanningSubsystem !== null}
                  />

                  <div className="grid grid-cols-2 gap-2.5 font-mono text-[11px]">
                    {(
                      [
                        {
                          key: "app",
                          label: "ACTIVE_APP",
                          value: metrics.activeApp,
                          tone: "crimson",
                        },
                        {
                          key: "audio",
                          label: "AUDIO_OUT",
                          value: `${metrics.volumePercent}%`,
                          tone: speakerMuted ? "dim" : "crimson",
                        },
                        {
                          key: "battery",
                          label: "BATTERY",
                          value: `${metrics.batteryPercent ?? "--"}% ${metrics.isCharging ? "AC" : "BAT"}`,
                          tone: "crimson",
                        },
                        {
                          key: "uptime",
                          label: "UPTIME",
                          value: metrics.uptimeText,
                          tone: "crimson",
                        },
                      ] as const
                    ).map((card) => {
                      const activeScan =
                        runningDiagnostic || scanningSubsystem === card.key;
                      return (
                        <button
                          key={card.key}
                          type="button"
                          onClick={() => void pingSubsystem(card.key)}
                          className="cyber-lock relative overflow-hidden border border-[#24242D] bg-[#040406] hover:border-[#FF1E2D]/75 p-2.5 text-left cursor-pointer"
                          title={`Click to scan ${card.label}`}
                        >
                          {activeScan && (
                            <div
                              aria-hidden="true"
                              className="cyber-scan-bar pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-[#FF1E2D]/28 to-transparent"
                            />
                          )}
                          <div className="flex items-center justify-between text-[#962A34] text-[10px]">
                            <span>{card.label}</span>
                            <Led3DDomeLamp
                              size="sm"
                              tone={activeScan ? "amber" : card.tone}
                              pulse={activeScan}
                            />
                          </div>
                          <div className="text-[#E2E8F0] font-bold truncate tabular-nums mt-0.5">
                            {card.value}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Persistent Operator Memory & Briefing Vault */}
                <OperatorMemoryPanel
                  items={memoryItems}
                  loading={memoryLoading}
                  onAdd={addMemoryItem}
                  onToggleDone={toggleMemoryDone}
                  onDelete={deleteMemoryItem}
                  onRequestBriefing={requestOperatorBriefing}
                />
                </div>

                {/* Neural Stream & Command Console */}
                <div className="lg:col-span-8 relative overflow-hidden flex flex-col border border-[#24242D] bg-[#0A0A0E]/95">
                  {(sendingText || runningDiagnostic || coreState === "thinking" || coreState === "executing") && (
                    <div
                      aria-hidden="true"
                      className="cyber-data-bus pointer-events-none absolute top-0 left-0 right-0 h-[2px] z-10"
                    />
                  )}
                  <div className="flex items-center justify-between border-b border-[#24242D] px-5 py-3.5 font-mono text-xs">
                    <div className="flex items-center gap-2.5 font-bold">
                      <Led3DDomeLamp
                        size="md"
                        tone={
                          sendingText || runningDiagnostic ? "amber" : "crimson"
                        }
                        pulse={sendingText || runningDiagnostic}
                      />
                      <span className="led-3d-white-sm">
                        NEURAL STREAM // COMMAND CONSOLE
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        cyberAudioFx.playClick();
                        historyRef.current = [];
                        setTimeline([]);
                      }}
                      className="cyber-lock inline-flex items-center gap-1.5 border border-[#24242D] bg-[#040406] px-2.5 py-1 text-[10px] text-[#CBD5E1] hover:border-[#FF1E2D] hover:text-[#FF1E2D] cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3 text-[#FF1E2D]" />
                      <span>CLEAR</span>
                    </button>
                  </div>

                  {/* Message Stream */}
                  <div
                    ref={streamContainerRef}
                    className="hud-scroll h-[320px] overflow-y-auto p-4 sm:p-5 space-y-3 bg-[#040406]/80"
                  >
                    {timeline.length === 0 ? (
                      <div className="h-full flex items-center justify-center font-mono text-xs text-[#962A34]">
                        STREAM CLEARED // AWAITING OPERATOR DIRECTIVE
                      </div>
                    ) : (
                      timeline.map((item) => (
                        <div
                          key={item.id}
                          className={`border p-3.5 space-y-2 font-mono text-xs ${
                            item.role === "user"
                              ? "border-[#3A1319] bg-[#100608]"
                              : item.role === "tool"
                                ? "border-[#382026] bg-[#0A0A0E]"
                                : "border-[#24242D] bg-[#07070A]"
                          }`}
                        >
                          <div className="flex items-center justify-between text-[10px] text-[#962A34]">
                            <span
                              className={`font-bold ${
                                item.role === "jarvis"
                                  ? "led-3d-white-sm"
                                  : "led-3d-crimson"
                              }`}
                            >
                              {item.role === "user"
                                ? "OPERATOR"
                                : item.role === "tool"
                                  ? `TOOL // ${item.toolLog?.name.toUpperCase() || "EXEC"}`
                                  : "DÆMON_CORE"}
                            </span>
                            <span className="tabular-nums text-[#94A3B8]">
                              {item.timestamp}
                            </span>
                          </div>

                          <p className="text-[#E2E8F0] leading-relaxed whitespace-pre-wrap">
                            {item.text}
                          </p>

                          {item.attachmentPreview && (
                            <img
                              src={item.attachmentPreview}
                              alt="Uploaded visual context"
                              className="max-h-40 border border-[#24242D] object-contain bg-black"
                            />
                          )}

                          {item.toolLog?.codePreview && (
                            <div className="border border-[#24242D] bg-[#040406] overflow-hidden">
                              <div className="flex items-center justify-between border-b border-[#24242D] px-3 py-1.5 text-[10px] text-[#962A34]">
                                <span className="inline-flex items-center gap-1.5 text-[#F8FAFC]">
                                  <Code2 className="h-3.5 w-3.5 text-[#FF1E2D]" />
                                  {item.toolLog.codePreview.filename}
                                </span>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    cyberAudioFx.playClick();
                                    await navigator.clipboard.writeText(
                                      item.toolLog!.codePreview!.code
                                    );
                                    setCopiedId(item.id);
                                    window.setTimeout(() => setCopiedId(null), 1500);
                                  }}
                                  className="inline-flex items-center gap-1 text-[#CBD5E1] hover:text-[#FF1E2D] cursor-pointer"
                                >
                                  {copiedId === item.id ? (
                                    <>
                                      <Check className="h-3 w-3 text-[#FF1E2D]" />
                                      <span>COPIED</span>
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="h-3 w-3" />
                                      <span>COPY</span>
                                    </>
                                  )}
                                </button>
                              </div>
                              <pre className="hud-scroll max-h-48 overflow-auto p-3 text-[11px] text-[#E2E8F0]">
                                {item.toolLog.codePreview.code}
                              </pre>
                            </div>
                          )}

                          {item.toolLog?.visualPreview && (
                            <div className="border border-[#24242D] bg-[#040406] p-3 space-y-2">
                              <div className="flex items-center justify-between text-[10px]">
                                <span className="inline-flex items-center gap-1.5 text-[#F8FAFC] font-bold">
                                  <Sparkles className="h-3.5 w-3.5 text-[#FF1E2D]" />
                                  {item.toolLog.visualPreview.title}
                                </span>
                                <a
                                  href={item.toolLog.visualPreview.svgDataUrl}
                                  download={`${item.toolLog.visualPreview.filename}.svg`}
                                  className="inline-flex items-center gap-1 text-[#FF1E2D] hover:underline"
                                >
                                  <Download className="h-3 w-3" />
                                  <span>SVG</span>
                                </a>
                              </div>
                              <img
                                src={item.toolLog.visualPreview.svgDataUrl}
                                alt={item.toolLog.visualPreview.title}
                                className="max-h-56 w-full object-contain bg-black border border-[#24242D]"
                              />
                            </div>
                          )}
                          {item.toolLog?.cameraSnapshotUrl && (
                            <div className="border border-[#24242D] bg-[#040406] p-2 space-y-1.5">
                              <span className="inline-flex items-center gap-1.5 text-[10px] font-bold text-[#FF1E2D]">
                                <ScanEye className="h-3 w-3" />
                                <span>OPTICAL CAMERA CAPTURE</span>
                              </span>
                              <img
                                src={item.toolLog.cameraSnapshotUrl}
                                alt="Live camera snapshot"
                                className="max-h-44 border border-[#24242D] object-contain bg-black"
                              />
                            </div>
                          )}

                          {item.toolLog?.researchSources &&
                            item.toolLog.researchSources.length > 0 && (
                              <div className="border border-[#24242D] bg-[#040406] p-2.5 space-y-1.5">
                                <div className="flex items-center gap-1.5 text-[10px] font-bold text-[#962A34]">
                                  <Globe className="h-3 w-3 text-[#FF1E2D]" />
                                  <span>GROUNDED WEB SOURCES</span>
                                </div>
                                <div className="flex flex-wrap gap-1.5">
                                  {item.toolLog.researchSources.map((src, idx) => (
                                    <a
                                      key={`${src.uri}-${idx}`}
                                      href={src.uri}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 border border-[#2D1015] bg-[#0A0A0E] hover:border-[#FF1E2D] px-2 py-0.5 text-[10px] text-[#E2E8F0] hover:text-[#FF1E2D]"
                                    >
                                      <ExternalLink className="h-2.5 w-2.5 text-[#FF1E2D]" />
                                      <span className="max-w-[180px] truncate">
                                        {src.title}
                                      </span>
                                    </a>
                                  ))}
                                </div>
                              </div>
                            )}
                        </div>
                      ))
                    )}
                  </div>

                  {/* Quick Command Strip */}
                  <div className="border-t border-[#24242D] px-4 py-2.5 flex flex-wrap gap-2 bg-[#07070A] font-mono text-[10px]">
                    <button
                      type="button"
                      onClick={() => void scanCameraNow()}
                      className="cyber-lock inline-flex items-center gap-1 border border-[#FF1E2D]/60 bg-[#140508] px-2.5 py-1 text-[#FF1E2D] hover:bg-[#FF1E2D] hover:text-[#040406] font-bold cursor-pointer"
                    >
                      <ScanEye className="h-3 w-3" />
                      <span>SCAN CAM</span>
                    </button>
                    {[
                      {
                        label: "AIR MOUSE ON",
                        cmd: "Air Mouse'u masaüstü modunda aç.",
                        isDiagnostic: false,
                      },
                      {
                        label: "WEB RESEARCH",
                        cmd: "Bugün yapay zeka dünyasındaki en önemli 3 gelişmeyi web'de araştır ve özetle.",
                        isDiagnostic: false,
                      },
                      {
                        label: "CODING MODE",
                        cmd: "DÆMON, initialize coding mode. Launch VS Code and Terminal.",
                        isDiagnostic: false,
                      },
                      {
                        label: "M2 STATUS",
                        cmd: "",
                        isDiagnostic: true,
                      },
                    ].map((q) => (
                      <button
                        key={q.label}
                        type="button"
                        onClick={() => {
                          if (q.isDiagnostic) {
                            void runSystemDiagnostic();
                          } else {
                            void sendCommand(q.cmd);
                          }
                        }}
                        className="cyber-lock border border-[#24242D] bg-[#0A0A0E] px-2.5 py-1 text-[#E2E8F0] hover:border-[#FF1E2D] hover:text-[#FF1E2D] cursor-pointer"
                      >
                        &gt; {q.label}
                      </button>
                    ))}
                  </div>

                  {/* Input Bar */}
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void sendCommand(promptInput);
                    }}
                    className="border-t border-[#24242D] p-3 sm:p-4 bg-[#0A0A0E] space-y-2.5"
                  >
                    {attachedImage && (
                      <div className="flex items-center justify-between border border-[#2D1015] bg-[#040406] px-3 py-1.5 font-mono text-[11px]">
                        <span className="text-[#F8FAFC]">
                          IMAGE CONTEXT ATTACHED
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            cyberAudioFx.playClick();
                            setAttachedImage(null);
                          }}
                          className="text-[#962A34] hover:text-[#FF1E2D] cursor-pointer"
                          aria-label="Remove attached image"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}

                    <div className="flex items-center gap-2.5">
                      <input
                        ref={imageUploadRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          handleImageFileChange(e.target.files?.[0]);
                          e.target.value = "";
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => {
                          cyberAudioFx.playClick();
                          imageUploadRef.current?.click();
                        }}
                        className="cyber-lock border border-[#24242D] bg-[#040406] p-2.5 text-[#CBD5E1] hover:border-[#FF1E2D] hover:text-[#F8FAFC] cursor-pointer shrink-0"
                        title="Attach screen/image context"
                      >
                        <ImagePlus className="h-4 w-4" />
                      </button>

                      <input
                        type="text"
                        value={promptInput}
                        onChange={(e) => setPromptInput(e.target.value)}
                        placeholder="Issue directive to DÆMON..."
                        className="flex-1 bg-[#040406] border border-[#24242D] focus:border-[#FF1E2D] px-3.5 py-2.5 font-mono text-xs text-[#F8FAFC] placeholder:text-[#7E2832] outline-none"
                      />

                      <button
                        type="submit"
                        disabled={sendingText || !promptInput.trim()}
                        className="cyber-lock inline-flex items-center gap-2 bg-[#FF1E2D] hover:bg-[#DC1424] disabled:opacity-45 px-4 py-2.5 font-mono text-xs font-bold text-[#040406] cursor-pointer shrink-0"
                      >
                        <Send className="h-3.5 w-3.5" />
                        <span>{sendingText ? "SENDING" : "EXECUTE"}</span>
                      </button>
                    </div>
                  </form>
                </div>
              </section>
            )}
          </div>
        )}
      </main>

      <SilhouetteStudioModal
        isOpen={studioOpen}
        onClose={() => setStudioOpen(false)}
        activeSilhouetteId={activeSilhouetteId}
        onSelectSilhouette={(id, dataUrl) => {
          setActiveSilhouetteId(id);
          if (dataUrl) {
            setCustomSilhouetteDataUrl(dataUrl);
          }
        }}
        customSilhouetteDataUrl={customSilhouetteDataUrl}
        visorMode={visorMode}
        onSelectVisorMode={setVisorMode}
        customGlbName={customGlbName}
        onUploadGlb={(url, fileName) => {
          setCustomGlbUrl((prev) => {
            if (prev) URL.revokeObjectURL(prev);
            return url;
          });
          setCustomGlbName(fileName);
        }}
        onClearGlb={() => {
          setCustomGlbUrl((prev) => {
            if (prev) URL.revokeObjectURL(prev);
            return null;
          });
          setCustomGlbName(null);
        }}
      />

      <AirMouseTuningModal
        isOpen={airTuningOpen}
        onClose={() => setAirTuningOpen(false)}
        config={airMouseConfig}
        onChange={handleAirMouseConfigChange}
        handStatus={handStatus}
        handTrackingEnabled={handTrackingEnabled}
        onEnableAirMouse={() => {
          setControlMode("desktop");
          setHandTrackingEnabled(true);
        }}
      />
    </div>
  );
}

export default App;
