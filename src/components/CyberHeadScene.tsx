import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { HandLandmarker } from "@mediapipe/tasks-vision";
import type { JarvisCoreState } from "../shared/jarvisConfig.ts";
import {
  type AirMouseConfig,
  createHandLandmarker,
  DEFAULT_AIR_MOUSE_CONFIG,
  drawAirMouseZoneOverlay,
  drawHandSkeletonOverlay,
  type HandControlMode,
  HandGestureEngine,
  type HandTrackingFrame,
} from "../utils/handTracker.ts";
import { sendAirControlEvent } from "../utils/macAgentClient.ts";
import { cyberAudioFx } from "../utils/cyberAudioFx.ts";
import { drawSideGlitchFlanks } from "../utils/cyberGlitchRenderer.ts";
import {
  createSide3DGlitchWings,
  createVolumetricHeadEcho,
  type Side3DGlitchWingsHandle,
  type VolumetricHeadEchoHandle,
} from "../utils/cyber3dEffects.ts";
import { Camera, Crosshair, Eye, Sliders } from "lucide-react";

export interface HandTrackerUiStatus {
  loading: boolean;
  ready: boolean;
  error: string | null;
  handDetected: boolean;
  gestureLabel: string;
  pinchScale: number;
  pinchRatio: number;
  desktopPaused: boolean;
  rawAnchor: { x: number; y: number } | null;
}

export type VisorLayerMode = "video_only" | "custom_glb";

interface CyberHeadSceneProps {
  state: JarvisCoreState;
  getInputLevel: () => number;
  getOutputLevel: () => number;
  getFrequencyBins: () => number[];
  handTrackingEnabled: boolean;
  controlMode: HandControlMode;
  macConnected: boolean;
  pointerTargetRef: React.MutableRefObject<{ x: number; y: number }>;
  onGestureAction: (
    action:
      | "open_palm"
      | "closed_fist"
      | "swipe_left"
      | "swipe_right"
      | "mission_control"
  ) => void;
  onTrackingStatusChange?: (status: HandTrackerUiStatus) => void;
  activeSilhouetteId?: string;
  customSilhouetteDataUrl?: string | null;
  customGlbUrl?: string | null;
  visorMode?: VisorLayerMode;
  airMouseConfig?: AirMouseConfig;
  cameraVisionActive?: boolean;
  captureCameraFrameRef?: React.MutableRefObject<
    (() => Promise<string | null>) | null
  >;
  onOpenStudio?: () => void;
  onOpenAirMouseTuning?: () => void;
  showcaseMode?: boolean;
}

const STATE_LABELS: Record<JarvisCoreState, string> = {
  idle: "STANDBY",
  connecting: "HANDSHAKE",
  listening: "LISTENING",
  thinking: "ANALYZING",
  speaking: "TRANSMITTING",
  executing: "EXECUTING",
  error: "FAULT",
};

const VIDEO_53_SRC =
  "/assets/aistudio/pinterest_977703400402504053_df0dc29b.mp4";

function detectSoftwareWebGL(): boolean {
  try {
    const testCanvas = document.createElement("canvas");
    const gl =
      (testCanvas.getContext("webgl2") as WebGLRenderingContext | null) ||
      (testCanvas.getContext("webgl") as WebGLRenderingContext | null);
    if (!gl) return true;
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const rendererStr = ext
      ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || "")
      : "";
    const loseExt = gl.getExtension("WEBGL_lose_context");
    loseExt?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(
      rendererStr
    );
  } catch {
    return true;
  }
}

function disposeObject3D(obj: THREE.Object3D): void {
  obj.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    if (mesh.material) {
      const mats = Array.isArray(mesh.material)
        ? mesh.material
        : [mesh.material];
      for (const m of mats) {
        const std = m as THREE.MeshStandardMaterial;
        std.map?.dispose();
        std.normalMap?.dispose();
        std.roughnessMap?.dispose();
        std.metalnessMap?.dispose();
        std.emissiveMap?.dispose();
        m.dispose();
      }
    }
  });
}

interface ThreeSceneHandle {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  rootRig: THREE.Group;
  headMesh: THREE.Mesh;
  headUniforms: {
    uMap: { value: THREE.Texture | null };
    uTime: { value: number };
    uAudio: { value: number };
    uVoiceHigh: { value: number };
    uPulse: { value: number };
    uHover: { value: number };
    uTexAspect: { value: number };
    uPlaneAspect: { value: number };
    uMouseLocal: { value: THREE.Vector2 };
  };
  headPhysics: {
    count: number;
    homeXY: Float32Array;
    offsets: Float32Array;
    vertOffsets: Float32Array;
    velocities: Float32Array;
    seeds: Float32Array;
    offsetAttr: THREE.BufferAttribute;
  };
  magneticCloud: THREE.Points;
  cloudUniforms: {
    uTime: { value: number };
    uAudio: { value: number };
    uVoiceHigh: { value: number };
    uSpeaking: { value: number };
    uMouse: { value: THREE.Vector2 };
    uHover: { value: number };
    uPulse: { value: number };
    uPixelRatio: { value: number };
  };
  headEcho: VolumetricHeadEchoHandle;
  sideGlitchWings: Side3DGlitchWingsHandle;
  customGlbSlot: THREE.Group;
  setTextureSource: (
    tex: THREE.Texture,
    aspect: number,
    ownsTexture: boolean
  ) => void;
  loadCustomGlb: (url: string | null) => void;
  updateAnimationMixer: (dt: number) => void;
  isSoftwareGl: boolean;
  isContextLost: boolean;
  disposeAll: () => void;
}

export function CyberHeadScene({
  state,
  getInputLevel,
  getOutputLevel,
  getFrequencyBins,
  handTrackingEnabled,
  controlMode,
  macConnected,
  pointerTargetRef,
  onGestureAction,
  onTrackingStatusChange,
  activeSilhouetteId = "cyber_agent",
  customSilhouetteDataUrl,
  customGlbUrl,
  visorMode = "video_only",
  airMouseConfig = DEFAULT_AIR_MOUSE_CONFIG,
  cameraVisionActive = false,
  captureCameraFrameRef,
  onOpenStudio,
  onOpenAirMouseTuning,
  showcaseMode = false,
}: CyberHeadSceneProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const webglMountRef = useRef<HTMLDivElement | null>(null);
  const headVideoRef = useRef<HTMLVideoElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const pipCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const camVideoRef = useRef<HTMLVideoElement | null>(null);

  const threeRef = useRef<ThreeSceneHandle | null>(null);
  const localMouseRef = useRef<{
    x: number;
    y: number;
    uvX: number;
    uvY: number;
    active: boolean;
  }>({
    x: 0,
    y: 0,
    uvX: 0.5,
    uvY: 0.5,
    active: false,
  });
  const clickLocalRef = useRef<{ x: number; y: number; active: boolean }>({
    x: 0,
    y: 0,
    active: false,
  });
  const dragOrbitRef = useRef<{
    isDragging: boolean;
    startX: number;
    startY: number;
    yawOffset: number;
    pitchOffset: number;
    baseYaw: number;
    basePitch: number;
  }>({
    isDragging: false,
    startX: 0,
    startY: 0,
    yawOffset: 0,
    pitchOffset: 0,
    baseYaw: 0,
    basePitch: 0,
  });
  const pulseRef = useRef(0);

  const stateRef = useRef<JarvisCoreState>(state);
  const handEnabledRef = useRef(handTrackingEnabled);
  const camVisionRef = useRef(cameraVisionActive);
  const controlModeRef = useRef<HandControlMode>(controlMode);
  const macConnectedRef = useRef(macConnected);
  const gestureActionRef = useRef(onGestureAction);
  const statusCallbackRef = useRef(onTrackingStatusChange);
  const visorModeRef = useRef<VisorLayerMode>(visorMode);
  const airConfigRef = useRef<AirMouseConfig>(airMouseConfig);
  camVisionRef.current = cameraVisionActive;

  const landmarkerRef = useRef<HandLandmarker | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const engineRef = useRef<HandGestureEngine>(new HandGestureEngine());
  const latestFrameRef = useRef<HandTrackingFrame>({
    handDetected: false,
    landmarks: [],
    gesture: "none",
    gestureLabel: "TRACKING OFF",
    pointer: null,
    rawAnchor: null,
    pinchRatio: 1,
    tiltX: 0,
    tiltY: 0,
    pinchScale: 1,
    isPinching: false,
    holdProgress: 0,
    triggeredAction: null,
    desktopEvents: [],
    desktopPaused: false,
  });

  const [cameraReady, setCameraReady] = useState(false);
  const [camViewMode, setCamViewMode] = useState<"pip" | "overlay" | "minimal">(
    "pip"
  );
  const camViewModeRef = useRef<"pip" | "overlay" | "minimal">("pip");
  const [webglFailed, setWebglFailed] = useState(false);
  const [hudOverlayStatus, setHudOverlayStatus] = useState<{
    gestureLabel: string;
    handDetected: boolean;
    pinchScale: number;
    pinchRatio: number;
    desktopPaused: boolean;
  }>({
    gestureLabel: "STANDBY",
    handDetected: false,
    pinchScale: 1,
    pinchRatio: 1,
    desktopPaused: false,
  });

  const showCustomTexture =
    activeSilhouetteId === "custom" && Boolean(customSilhouetteDataUrl);

  useEffect(() => {
    stateRef.current = state;
    const vid = headVideoRef.current;
    if (!vid) return;
    vid.playbackRate =
      state === "speaking" || state === "executing"
        ? 1.14
        : state === "thinking"
          ? 1.05
          : 0.94;
  }, [state]);

  useEffect(() => {
    handEnabledRef.current = handTrackingEnabled;
  }, [handTrackingEnabled]);

  useEffect(() => {
    controlModeRef.current = controlMode;
    engineRef.current.reset();
  }, [controlMode]);

  useEffect(() => {
    macConnectedRef.current = macConnected;
  }, [macConnected]);

  useEffect(() => {
    gestureActionRef.current = onGestureAction;
  }, [onGestureAction]);

  useEffect(() => {
    statusCallbackRef.current = onTrackingStatusChange;
  }, [onTrackingStatusChange]);

  useEffect(() => {
    visorModeRef.current = visorMode;
  }, [visorMode]);

  useEffect(() => {
    airConfigRef.current = airMouseConfig;
    engineRef.current.setConfig(airMouseConfig);
  }, [airMouseConfig]);

  useEffect(() => {
    camViewModeRef.current = camViewMode;
  }, [camViewMode]);

  // Core Three.js WebGL Stage:
  // 1) True 3D Video 53 Depth Particle Head (Mouse scatter + spring reassembly, NO rings)
  // 2) Dipolar Magnetic Curl-Noise Particle Cloud beneath the head
  useEffect(() => {
    const mount = webglMountRef.current;
    const stageEl = stageRef.current;
    const videoEl = headVideoRef.current;
    if (!mount || !stageEl || !videoEl) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const isNarrowViewport = window.innerWidth < 768;
    const pixelRatio = isSoftwareGl
      ? 1
      : Math.min(window.devicePixelRatio || 1, 2);

    const rect = mount.getBoundingClientRect();
    const initW = Math.max(320, Math.round(rect.width || 640));
    const initH = Math.max(360, Math.round(rect.height || 560));

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        alpha: true,
        antialias: !isSoftwareGl,
        powerPreference: "high-performance",
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(initW, initH, false);
    renderer.setClearColor(0x000000, 0);
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.display = "block";
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(39, initW / initH, 0.1, 30);
    camera.position.set(0, -0.1, 4.32);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmrem.dispose();

    const keyLight = new THREE.DirectionalLight(0xff1e2d, 1.5);
    keyLight.position.set(2.4, 3.0, 4.2);
    scene.add(keyLight);

    const rimLight = new THREE.PointLight(0xff1e2d, 2.5, 8);
    rimLight.position.set(-1.6, 0.8, 2.2);
    scene.add(rimLight);

    const fillLight = new THREE.AmbientLight(0x3a0508, 0.72);
    scene.add(fillLight);

    const rootRig = new THREE.Group();
    scene.add(rootRig);

    // ------------------------------------------------------------------
    // 1. CRISP 3D DEPTH-DISPLACED SHATTERABLE VIDEO MESH (Zero Rings)
    // ------------------------------------------------------------------
    const videoTex = new THREE.VideoTexture(videoEl);
    videoTex.colorSpace = THREE.NoColorSpace;
    videoTex.minFilter = THREE.LinearFilter;
    videoTex.magFilter = THREE.LinearFilter;
    videoTex.generateMipmaps = false;

    const gridCols = isSoftwareGl ? 64 : isNarrowViewport ? 88 : 112;
    const gridRows = gridCols;
    const shardCount = gridCols * gridRows;
    const vertCount = shardCount * 6;

    const bustW = 2.68;
    const bustH = 2.68;

    const positions = new Float32Array(vertCount * 3);
    const centroids = new Float32Array(vertCount * 3);
    const uvs = new Float32Array(vertCount * 2);
    const vertOffsets = new Float32Array(vertCount * 3);
    const vertSeeds = new Float32Array(vertCount * 3);

    const homeXY = new Float32Array(shardCount * 2);
    const offsets = new Float32Array(shardCount * 3);
    const velocities = new Float32Array(shardCount * 3);
    const seeds = new Float32Array(shardCount * 3);

    let shardIdx = 0;
    let vPtr = 0;

    for (let r = 0; r < gridRows; r++) {
      const v0 = r / gridRows;
      const v1 = (r + 1) / gridRows;
      const y0 = (v0 - 0.5) * bustH;
      const y1 = (v1 - 0.5) * bustH;
      const cy = (y0 + y1) * 0.5;

      for (let c = 0; c < gridCols; c++) {
        const u0 = c / gridCols;
        const u1 = (c + 1) / gridCols;
        const x0 = (u0 - 0.5) * bustW;
        const x1 = (u1 - 0.5) * bustW;
        const cx = (x0 + x1) * 0.5;

        homeXY[shardIdx * 2] = cx;
        homeXY[shardIdx * 2 + 1] = cy;

        const sPhase = Math.random() * Math.PI * 2;
        const sAmp = 0.65 + Math.random() * 0.8;
        const sSpin = (Math.random() - 0.5) * 2.0;
        seeds[shardIdx * 3] = sPhase;
        seeds[shardIdx * 3 + 1] = sAmp;
        seeds[shardIdx * 3 + 2] = sSpin;

        // Two triangles forming one micro-shard quad (counter-clockwise)
        const triVerts: Array<[number, number, number, number]> = [
          [x0, y0, u0, v0],
          [x1, y0, u1, v0],
          [x1, y1, u1, v1],
          [x0, y0, u0, v0],
          [x1, y1, u1, v1],
          [x0, y1, u0, v1],
        ];

        for (let k = 0; k < 6; k++) {
          const [vx, vy, vu, vv] = triVerts[k];
          const i3 = vPtr * 3;
          const i2 = vPtr * 2;

          positions[i3] = vx;
          positions[i3 + 1] = vy;
          positions[i3 + 2] = 0;

          centroids[i3] = cx;
          centroids[i3 + 1] = cy;
          centroids[i3 + 2] = 0;

          uvs[i2] = vu;
          uvs[i2 + 1] = vv;

          vertSeeds[i3] = sPhase;
          vertSeeds[i3 + 1] = sAmp;
          vertSeeds[i3 + 2] = sSpin;

          vPtr++;
        }
        shardIdx++;
      }
    }

    const headGeo = new THREE.BufferGeometry();
    headGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    headGeo.setAttribute("aCentroid", new THREE.BufferAttribute(centroids, 3));
    const offsetAttr = new THREE.BufferAttribute(vertOffsets, 3);
    offsetAttr.setUsage(THREE.DynamicDrawUsage);
    headGeo.setAttribute("aOffset", offsetAttr);
    headGeo.setAttribute("aUv", new THREE.BufferAttribute(uvs, 2));
    headGeo.setAttribute("aSeed", new THREE.BufferAttribute(vertSeeds, 3));

    const headUniforms = {
      uMap: { value: videoTex as THREE.Texture | null },
      uTime: { value: 0 },
      uAudio: { value: 0 },
      uVoiceHigh: { value: 0 },
      uPulse: { value: 0 },
      uHover: { value: 0 },
      uTexAspect: { value: 0.78 },
      uPlaneAspect: { value: bustW / bustH },
      uMouseLocal: { value: new THREE.Vector2(0, 0) },
    };

    const headMat = new THREE.ShaderMaterial({
      uniforms: headUniforms,
      transparent: true,
      side: THREE.DoubleSide,
      depthTest: true,
      depthWrite: true,
      blending: THREE.NormalBlending,
      vertexShader: /* glsl */ `
        attribute vec3 aCentroid;
        attribute vec3 aOffset;
        attribute vec2 aUv;
        attribute vec3 aSeed;

        uniform sampler2D uMap;
        uniform float uTime;
        uniform float uAudio;
        uniform float uVoiceHigh;
        uniform float uPulse;
        uniform float uHover;
        uniform float uTexAspect;
        uniform float uPlaneAspect;
        uniform vec2 uMouseLocal;

        varying vec2 vUvMapped;
        varying vec2 vUvRaw;
        varying float vScatter;
        varying float vVoiceGlow;
        varying float vMouseEdge;

        vec2 fitAspectUv(vec2 rawUv) {
          vec2 uv = rawUv - 0.5;
          if (uTexAspect > uPlaneAspect) {
            uv.y *= uTexAspect / uPlaneAspect;
          } else {
            uv.x *= uPlaneAspect / uTexAspect;
          }
          return uv + 0.5;
        }

        void main() {
          vec2 mappedUv = fitAspectUv(aUv);
          vUvMapped = mappedUv;
          vUvRaw = aUv;

          vec2 clampedUv = clamp(mappedUv, 0.0, 1.0);
          // Smooth 5-tap broad luma sampling prevents sharp highlights from creating spiky vertices
          float rTap = 0.018;
          vec3 c0 = texture2D(uMap, clampedUv).rgb;
          vec3 c1 = texture2D(uMap, clamp(clampedUv + vec2(rTap, 0.0), 0.0, 1.0)).rgb;
          vec3 c2 = texture2D(uMap, clamp(clampedUv - vec2(rTap, 0.0), 0.0, 1.0)).rgb;
          vec3 c3 = texture2D(uMap, clamp(clampedUv + vec2(0.0, rTap), 0.0, 1.0)).rgb;
          vec3 c4 = texture2D(uMap, clamp(clampedUv - vec2(0.0, rTap), 0.0, 1.0)).rgb;
          float smoothLuma = dot((c0 * 2.0 + c1 + c2 + c3 + c4) / 6.0, vec3(0.299, 0.587, 0.114));

          // Gentle C1-continuous 3D cranial curvature
          vec2 headNorm = (aUv - vec2(0.5, 0.53)) * vec2(1.42, 1.18);
          float r2 = dot(headNorm, headNorm);
          float dome = pow(max(0.0, 1.0 - min(1.0, r2 * 0.72)), 1.35);
          float sphereZ = dome * 0.28;
          float reliefZ = smoothLuma * 0.10;

          vec3 p = position;
          float baseZ = sphereZ + reliefZ - 0.10;
          p.z += baseZ;

          // Smooth continuous vocal contour ripple
          float vocalWave = sin(aUv.y * 10.0 - uTime * 10.0)
                          * (uAudio * 0.02 + uVoiceHigh * 0.012);
          p.z += vocalWave;

          // Interactive shard spin around local centroid ONLY when scattered by mouse/click
          float scatterMag = length(aOffset);
          if (scatterMag > 0.002) {
            vec3 pivot = vec3(aCentroid.xy, baseZ + vocalWave);
            vec3 localPos = p - pivot;
            float angle = scatterMag * 2.4 * aSeed.z;
            float cs = cos(angle);
            float sn = sin(angle);
            localPos.xz = mat2(cs, -sn, sn, cs) * localPos.xz;
            localPos.xy = mat2(cs, sn * 0.6, -sn * 0.6, cs) * localPos.xy;
            p = pivot + localPos * (1.0 + min(0.35, scatterMag * 0.45));
          }

          p += aOffset;

          // Cursor proximity fields (sharp center ripple + outer perimeter dispersion boost)
          float dMouse = distance(p.xy, uMouseLocal);
          float hoverField = exp(-dMouse * dMouse * 4.5) * uHover;
          float mouseEdge = exp(-dMouse * dMouse * 2.0) * uHover;
          p.z += hoverField * 0.055;

          // Disperse ONLY outer circular boundary shards outward, leaving central face completely intact
          vec2 relUv = aUv - 0.5;
          float rDist = length(relUv);
          float edgeZone = smoothstep(0.26, 0.48, rDist);
          if (edgeZone > 0.001) {
            vec2 outDir = rDist > 0.001 ? relUv / rDist : vec2(0.0, 1.0);
            float edgeDrift = edgeZone * (0.045 + uAudio * 0.13 + uVoiceHigh * 0.06 + uPulse * 0.16 + mouseEdge * 0.11) * (0.55 + aSeed.y * 0.65);
            p.xy += outDir * edgeDrift;
            p.z += (sin(aSeed.x + uTime * 2.4) * 0.032 + aSeed.z * 0.022) * edgeZone * (1.0 + uAudio * 1.4 + mouseEdge * 1.2);
          }

          vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mvPos;

          vScatter = clamp(scatterMag * 1.4, 0.0, 1.0);
          vVoiceGlow = clamp(uAudio * (0.5 + 0.5 * sin(aUv.y * 16.0 - uTime * 12.0)) + uPulse * 0.35, 0.0, 1.0);
          vMouseEdge = mouseEdge;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        uniform float uTime;
        uniform float uAudio;
        uniform float uPulse;

        varying vec2 vUvMapped;
        varying vec2 vUvRaw;
        varying float vScatter;
        varying float vVoiceGlow;
        varying float vMouseEdge;

        float hash12(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }

        void main() {
          if (
            vUvMapped.x < 0.01 ||
            vUvMapped.x > 0.99 ||
            vUvMapped.y < 0.01 ||
            vUvMapped.y > 0.99
          ) {
            discard;
          }

          vec3 texSample = texture2D(uMap, vUvMapped).rgb;
          float rawLuma = dot(texSample, vec3(0.299, 0.587, 0.114));

          vec2 relUv = vUvRaw - 0.5;
          float rDist = length(relUv);

          // Multi-scale pixel grid noise breaks up the circular outline while keeping the face intact
          float nFine = hash12(floor(vUvRaw * 84.0));
          float nMid = hash12(floor(vUvRaw * 38.0));
          float nAnim = hash12(floor(vUvRaw * 72.0) + floor(uTime * 8.0) * 0.19);
          float reactiveEdge = clamp(uAudio * 0.75 + uPulse * 0.65 + vMouseEdge * 0.85, 0.0, 1.4);

          float noisyDist = rDist
            + (nMid - 0.5) * 0.12
            + (nFine - 0.5) * 0.08
            + (nAnim - 0.35) * (0.04 + reactiveEdge * 0.085);

          float baseFade = 1.0 - smoothstep(0.25, 0.475, noisyDist);
          float pixelDrop = smoothstep(
            0.0,
            0.26,
            baseFade - (1.0 - nFine) * smoothstep(0.26, 0.46, rDist) * (0.55 + reactiveEdge * 0.32)
          );
          float edgeMask = rDist <= 0.25 ? 1.0 : pixelDrop;

          float alphaMask = smoothstep(0.02, 0.09, rawLuma) * edgeMask;
          if (alphaMask < 0.03) discard;

          // Crisp 4-tap unsharp mask on central face; soft dissolve only on outer circular perimeter
          float dStep = 0.0018;
          vec3 avgNeighbor = (
            texture2D(uMap, clamp(vUvMapped + vec2(dStep, 0.0), 0.0, 1.0)).rgb +
            texture2D(uMap, clamp(vUvMapped - vec2(dStep, 0.0), 0.0, 1.0)).rgb +
            texture2D(uMap, clamp(vUvMapped + vec2(0.0, dStep), 0.0, 1.0)).rgb +
            texture2D(uMap, clamp(vUvMapped - vec2(0.0, dStep), 0.0, 1.0)).rgb
          ) * 0.25;

          vec3 sharpRgb = clamp(texSample + (texSample - avgNeighbor) * 0.45, 0.0, 1.0);

          // Strict anti-pink / anti-magenta guard (zero pink anywhere)
          if (sharpRgb.r > 0.24 && sharpRgb.b > 0.24 && sharpRgb.g < min(sharpRgb.r, sharpRgb.b) * 0.86) {
            if (sharpRgb.b > sharpRgb.r) {
              sharpRgb.r *= 0.32;
              sharpRgb.g = max(sharpRgb.g, sharpRgb.b * 0.45);
            } else {
              sharpRgb.b *= 0.20;
            }
          }

          // Keep central face sharp; soften outer perimeter pixels slightly as they dissolve
          float outerSoften = smoothstep(0.27, 0.44, rDist) * 0.72;
          vec3 edgeSoftRgb = mix(sharpRgb, avgNeighbor * 0.92, outerSoften);
          vec3 baseCol = edgeSoftRgb * 0.94;

          float shatterGlow = smoothstep(0.015, 0.72, vScatter);
          vec3 fractureTint = vec3(1.0, 0.15, 0.20);
          vec3 finalCol = mix(
            baseCol,
            baseCol * (1.24 + vVoiceGlow * 0.15) + fractureTint * 0.48,
            shatterGlow
          );

          gl_FragColor = vec4(clamp(finalCol, 0.0, 1.0), alphaMask);
        }
      `,
    });

    const headMesh = new THREE.Mesh(headGeo, headMat);
    headMesh.position.set(0, 0.24, 0.0);
    headMesh.frustumCulled = false;
    rootRig.add(headMesh);

    const headEcho = createVolumetricHeadEcho(
      bustW,
      bustH,
      isSoftwareGl,
      pixelRatio
    );
    headEcho.uniforms.uMap.value = videoTex;
    rootRig.add(headEcho.points);

    const sideGlitchWings = createSide3DGlitchWings(isSoftwareGl, pixelRatio);
    scene.add(sideGlitchWings.group);

    const syncVideoAspect = () => {
      if (videoEl.videoWidth > 0 && videoEl.videoHeight > 0) {
        const aspect = videoEl.videoWidth / videoEl.videoHeight;
        headUniforms.uTexAspect.value = aspect;
        headEcho.uniforms.uTexAspect.value = aspect;
      }
    };
    videoEl.addEventListener("loadedmetadata", syncVideoAspect);
    syncVideoAspect();

    // ------------------------------------------------------------------
    // 2. MAGNETIC CURL-NOISE FIELD CLOUD BELOW THE HEAD
    // ------------------------------------------------------------------
    const cloudCount = isSoftwareGl ? 1700 : isNarrowViewport ? 2600 : 4600;
    const cloudPos = new Float32Array(cloudCount * 3);
    const cloudSeeds = new Float32Array(cloudCount * 3);
    const cloudBand = new Float32Array(cloudCount);

    for (let i = 0; i < cloudCount; i++) {
      // Dipolar magnetic field shell coordinates beneath bust
      const theta = Math.random() * Math.PI * 2;
      const phi = (Math.random() - 0.5) * Math.PI * 0.85;
      const shell = 0.55 + Math.pow(Math.random(), 0.7) * 1.35;
      const dipoleR = shell * Math.cos(phi) * Math.cos(phi);

      cloudPos[i * 3] = dipoleR * Math.cos(theta) * 1.48;
      cloudPos[i * 3 + 1] =
        dipoleR * Math.sin(phi) * 0.52 + (Math.random() - 0.5) * 0.14;
      cloudPos[i * 3 + 2] = dipoleR * Math.sin(theta) * 1.05;

      cloudSeeds[i * 3] = Math.random() * Math.PI * 2;
      cloudSeeds[i * 3 + 1] = 0.5 + Math.random() * 1.1;
      cloudSeeds[i * 3 + 2] = Math.random();
      cloudBand[i] = i % 20;
    }

    const cloudGeo = new THREE.BufferGeometry();
    cloudGeo.setAttribute("position", new THREE.BufferAttribute(cloudPos, 3));
    cloudGeo.setAttribute("aSeed", new THREE.BufferAttribute(cloudSeeds, 3));
    cloudGeo.setAttribute("aBand", new THREE.BufferAttribute(cloudBand, 1));

    const cloudUniforms = {
      uTime: { value: 0 },
      uAudio: { value: 0 },
      uVoiceHigh: { value: 0 },
      uSpeaking: { value: 0 },
      uMouse: { value: new THREE.Vector2(0, 0) },
      uHover: { value: 0 },
      uPulse: { value: 0 },
      uPixelRatio: { value: pixelRatio },
    };

    const cloudMat = new THREE.ShaderMaterial({
      uniforms: cloudUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute vec3 aSeed;
        attribute float aBand;

        uniform float uTime;
        uniform float uAudio;
        uniform float uVoiceHigh;
        uniform float uSpeaking;
        uniform vec2 uMouse;
        uniform float uHover;
        uniform float uPulse;
        uniform float uPixelRatio;

        varying float vEnergy;
        varying float vTint;

        // Smooth divergence-free trigonometric curl-noise approximation
        vec3 curlFlow(vec3 p, float t) {
          float s1 = sin(p.y * 2.7 + t);
          float c1 = cos(p.z * 2.5 - t * 0.85);
          float s2 = sin(p.z * 2.6 - t * 0.9);
          float c2 = cos(p.x * 2.4 + t * 1.1);
          float s3 = sin(p.x * 2.8 + t * 0.7);
          float c3 = cos(p.y * 2.3 - t);
          return vec3(c1 - s2, c2 - s3, c3 - s1);
        }

        void main() {
          float talkDrive = max(uAudio, uSpeaking * 0.45);
          float t = uTime * (0.65 + talkDrive * 1.35) + aSeed.x;
          vec3 p = position;

          float rNorm = length(p.xz);

          // Helical rising vortex swirl accelerated by voice rhythm
          float vortexCycle = fract(aSeed.z + uTime * (0.14 + talkDrive * 0.62));
          float spiralSpeed = 0.28 + talkDrive * 2.25 + uSpeaking * 0.85;
          float ang = uTime * spiralSpeed * (0.65 + aSeed.z * 0.7) + (1.4 - min(1.3, rNorm)) * talkDrive * 1.65;
          float ca = cos(ang);
          float sa = sin(ang);
          p.xz = mat2(ca, -sa, sa, ca) * p.xz;

          // Subtle vortex funnel tightening + vocal beat breathing
          float funnel = 1.0 - talkDrive * 0.22 * exp(-rNorm * 0.85) + sin(uTime * 8.4 + aSeed.x) * uAudio * 0.14;
          p.xz *= funnel;

          // Curl noise turbulence driven by voice audio
          vec3 curl = curlFlow(p * 1.25, t * 0.85);
          p += curl * (0.12 + talkDrive * 0.36 + uVoiceHigh * 0.25 + uPulse * 0.24);

          // Upward rising vortex plume & rhythmic sound waves surging under the head
          float waveLift = sin(rNorm * 5.2 - uTime * 9.2 + aBand * 0.35) * (0.04 + talkDrive * 0.26);
          float upwardPlume = vortexCycle * (talkDrive * 0.48 + uSpeaking * 0.18) * exp(-rNorm * 0.55);
          p.y += waveLift + upwardPlume + talkDrive * 0.14 * exp(-rNorm * 0.9);

          // Interactive cursor magnetic attract/repel field
          vec2 cursorWorld = vec2(uMouse.x * 1.85, -uMouse.y * 0.65);
          vec2 diff = p.xy - cursorWorld;
          float distM = length(diff);
          vec2 dirM = distM > 0.001 ? diff / distM : vec2(0.0, 1.0);
          float repel = exp(-distM * distM * 2.6) * (0.15 + uHover * 0.55 + uPulse * 0.65);
          p.xy += dirM * repel;
          p.z += exp(-distM * distM * 2.2) * (uHover * 0.36);

          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;

          float depthScale = 4.2 / max(1.2, -mv.z);
          gl_PointSize = clamp(aSeed.y * (2.5 + talkDrive * 3.1 + uPulse * 1.9) * uPixelRatio * depthScale * 0.64, 0.8, 16.0);

          vEnergy = clamp(0.24 + talkDrive * 0.72 + uSpeaking * 0.16 + uPulse * 0.45 + exp(-distM * 1.4) * uHover * 0.35, 0.0, 1.0);
          vTint = aSeed.z;
        }
      `,
      fragmentShader: /* glsl */ `
        varying float vEnergy;
        varying float vTint;

        void main() {
          vec2 c = gl_PointCoord - vec2(0.5);
          float d = length(c);
          if (d > 0.5) discard;

          float glow = smoothstep(0.5, 0.04, d);

          // Pure crimson + fiery ember magnetic flux sparks (ZERO pink, ZERO white)
          vec3 darkCrimson = vec3(0.42, 0.02, 0.03);
          vec3 pureCrimson = vec3(1.0, 0.07, 0.11);
          vec3 emberPeak = vec3(1.0, 0.32, 0.14);

          vec3 col = mix(darkCrimson, pureCrimson, smoothstep(0.15, 0.80, vEnergy));
          col = mix(col, emberPeak, smoothstep(0.84, 1.0, vTint * 0.65 + vEnergy * 0.45));

          gl_FragColor = vec4(col, glow * clamp(0.22 + vEnergy * 0.68, 0.08, 0.88));
        }
      `,
    });

    const magneticCloud = new THREE.Points(cloudGeo, cloudMat);
    magneticCloud.position.set(0, -1.04, 0.05);
    magneticCloud.frustumCulled = false;
    rootRig.add(magneticCloud);

    // ------------------------------------------------------------------
    // 3. OPTIONAL CUSTOM .GLB CONTAINER (Active only if user loads a .GLB)
    // ------------------------------------------------------------------
    const customGlbSlot = new THREE.Group();
    customGlbSlot.position.set(0, 0.14, 0.45);
    customGlbSlot.visible = false;
    rootRig.add(customGlbSlot);

    // Direct crisp rendering without UnrealBloomPass washout
    let ownedTexture: THREE.Texture | null = null;
    let activeMixer: THREE.AnimationMixer | null = null;
    let glbLoadToken = 0;
    const gltfLoader = new GLTFLoader();

    const setTextureSource = (
      tex: THREE.Texture,
      aspect: number,
      ownsTexture: boolean
    ) => {
      if (ownedTexture && ownedTexture !== tex) {
        ownedTexture.dispose();
      }
      ownedTexture = ownsTexture ? tex : null;
      headUniforms.uMap.value = tex;
      headUniforms.uTexAspect.value = aspect;
      headEcho.uniforms.uMap.value = tex;
      headEcho.uniforms.uTexAspect.value = aspect;
    };

    const loadCustomGlb = (url: string | null) => {
      glbLoadToken += 1;
      const myToken = glbLoadToken;
      if (activeMixer) {
        activeMixer.stopAllAction();
        activeMixer = null;
      }
      while (customGlbSlot.children.length > 0) {
        const child = customGlbSlot.children[0];
        customGlbSlot.remove(child);
        disposeObject3D(child);
      }
      if (!url) return;

      gltfLoader.load(
        url,
        (gltf) => {
          if (myToken !== glbLoadToken) {
            disposeObject3D(gltf.scene);
            return;
          }
          const model = gltf.scene;
          const box = new THREE.Box3().setFromObject(model);
          const center = box.getCenter(new THREE.Vector3());
          const size = box.getSize(new THREE.Vector3());
          const maxDim = Math.max(0.001, size.x, size.y, size.z);
          model.position.sub(center);
          model.scale.setScalar(1.42 / maxDim);
          model.traverse((node) => {
            const mesh = node as THREE.Mesh;
            if (mesh.isMesh && mesh.material) {
              const mats = Array.isArray(mesh.material)
                ? mesh.material
                : [mesh.material];
              for (const m of mats) {
                if ("envMapIntensity" in m) {
                  (m as THREE.MeshStandardMaterial).envMapIntensity = 1.25;
                }
              }
            }
          });
          customGlbSlot.add(model);

          if (gltf.animations && gltf.animations.length > 0) {
            activeMixer = new THREE.AnimationMixer(model);
            for (const clip of gltf.animations) {
              activeMixer.clipAction(clip).play();
            }
          }
        },
        undefined,
        () => {
          // Ignore malformed GLB upload silently
        }
      );
    };

    let isContextLost = false;
    const onLost = (e: Event) => {
      e.preventDefault();
      isContextLost = true;
      setWebglFailed(true);
      if (threeRef.current) threeRef.current.isContextLost = true;
    };
    const onRestored = () => {
      isContextLost = false;
      setWebglFailed(false);
      if (threeRef.current) threeRef.current.isContextLost = false;
    };
    renderer.domElement.addEventListener("webglcontextlost", onLost);
    renderer.domElement.addEventListener("webglcontextrestored", onRestored);

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(260, Math.round(entry.contentRect.width));
        const h = Math.max(300, Math.round(entry.contentRect.height));
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
      }
    });
    resizeObserver.observe(stageEl);

    const disposeAll = () => {
      glbLoadToken += 1;
      resizeObserver.disconnect();
      videoEl.removeEventListener("loadedmetadata", syncVideoAspect);
      renderer.domElement.removeEventListener("webglcontextlost", onLost);
      renderer.domElement.removeEventListener(
        "webglcontextrestored",
        onRestored
      );

      if (activeMixer) {
        activeMixer.stopAllAction();
        activeMixer = null;
      }
      while (customGlbSlot.children.length > 0) {
        const child = customGlbSlot.children[0];
        customGlbSlot.remove(child);
        disposeObject3D(child);
      }
      headGeo.dispose();
      headMat.dispose();
      headEcho.dispose();
      sideGlitchWings.dispose();
      cloudGeo.dispose();
      cloudMat.dispose();
      videoTex.dispose();
      ownedTexture?.dispose();
      envTarget.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
    };

    threeRef.current = {
      renderer,
      scene,
      camera,
      rootRig,
      headMesh,
      headUniforms,
      headPhysics: {
        count: shardCount,
        homeXY,
        offsets,
        vertOffsets,
        velocities,
        seeds,
        offsetAttr,
      },
      magneticCloud,
      cloudUniforms,
      headEcho,
      sideGlitchWings,
      customGlbSlot,
      setTextureSource,
      loadCustomGlb,
      updateAnimationMixer: (dt: number) => activeMixer?.update(dt),
      isSoftwareGl,
      isContextLost,
      disposeAll,
    };

    return () => {
      threeRef.current?.disposeAll();
      threeRef.current = null;
    };
  }, []);

  // Sync custom portrait image or default Video 53 texture into the 3D Depth Head
  useEffect(() => {
    const three = threeRef.current;
    const videoEl = headVideoRef.current;
    if (!three || !videoEl) return;

    if (showCustomTexture && customSilhouetteDataUrl) {
      const img = new Image();
      img.onload = () => {
        const tex = new THREE.Texture(img);
        tex.colorSpace = THREE.NoColorSpace;
        tex.minFilter = THREE.LinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.needsUpdate = true;
        const aspect =
          img.naturalWidth > 0 && img.naturalHeight > 0
            ? img.naturalWidth / img.naturalHeight
            : 1;
        three.setTextureSource(tex, aspect, true);
      };
      img.src = customSilhouetteDataUrl;
      return;
    }

    const vTex = new THREE.VideoTexture(videoEl);
    vTex.colorSpace = THREE.NoColorSpace;
    vTex.minFilter = THREE.LinearFilter;
    vTex.magFilter = THREE.LinearFilter;
    vTex.generateMipmaps = false;
    const aspect =
      videoEl.videoWidth > 0 && videoEl.videoHeight > 0
        ? videoEl.videoWidth / videoEl.videoHeight
        : 0.78;
    three.setTextureSource(vTex, aspect, true);
  }, [showCustomTexture, customSilhouetteDataUrl]);

  // Sync optional custom .GLB asset visibility
  useEffect(() => {
    const three = threeRef.current;
    if (!three) return;

    if (visorMode === "custom_glb" && customGlbUrl) {
      three.customGlbSlot.visible = true;
      three.loadCustomGlb(customGlbUrl);
      return;
    }

    three.customGlbSlot.visible = false;
    three.loadCustomGlb(null);
  }, [visorMode, customGlbUrl]);

  // MediaPipe Hand Tracking Camera Setup
  useEffect(() => {
    let cancelled = false;
    const setupCamera = async () => {
      const needsCamera = handTrackingEnabled || cameraVisionActive;
      if (!needsCamera) {
        if (streamRef.current) {
          streamRef.current.getTracks().forEach((t) => t.stop());
          streamRef.current = null;
        }
        setCameraReady(false);
        engineRef.current.reset();
        setHudOverlayStatus({
          gestureLabel: "TRACKING OFF",
          handDetected: false,
          pinchScale: 1,
          pinchRatio: 1,
          desktopPaused: false,
        });
        onTrackingStatusChange?.({
          loading: false,
          ready: false,
          error: null,
          handDetected: false,
          gestureLabel: "TRACKING OFF",
          pinchScale: 1,
          pinchRatio: 1,
          desktopPaused: false,
          rawAnchor: null,
        });
        return;
      }

      if (handTrackingEnabled) {
        onTrackingStatusChange?.({
          loading: true,
          ready: false,
          error: null,
          handDetected: false,
          gestureLabel: "CALIBRATING OPTICS...",
          pinchScale: 1,
          pinchRatio: 1,
          desktopPaused: false,
          rawAnchor: null,
        });
      }

      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error("Webcam API unavailable in this browser context.");
        }
        let stream = streamRef.current;
        const streamLive =
          stream &&
          stream.getVideoTracks().some((t) => t.readyState === "live");
        if (!streamLive) {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { width: 640, height: 480, facingMode: "user" },
            audio: false,
          });
          if (cancelled) {
            stream.getTracks().forEach((t) => t.stop());
            return;
          }
          streamRef.current = stream;
          if (camVideoRef.current) {
            camVideoRef.current.srcObject = stream;
            await camVideoRef.current.play();
          }
        }
        if (handTrackingEnabled && !landmarkerRef.current) {
          landmarkerRef.current = await createHandLandmarker();
        }
        if (cancelled) return;
        setCameraReady(true);
        if (handTrackingEnabled) {
          onTrackingStatusChange?.({
            loading: false,
            ready: true,
            error: null,
            handDetected: false,
            gestureLabel: "AWAITING HAND",
            pinchScale: 1,
            pinchRatio: 1,
            desktopPaused: false,
            rawAnchor: null,
          });
        }
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Webcam tracking failed.";
        setCameraReady(false);
        onTrackingStatusChange?.({
          loading: false,
          ready: false,
          error: message,
          handDetected: false,
          gestureLabel: "OPTICS ERROR",
          pinchScale: 1,
          pinchRatio: 1,
          desktopPaused: false,
          rawAnchor: null,
        });
      }
    };

    void setupCamera();
    return () => {
      cancelled = true;
    };
  }, [handTrackingEnabled, cameraVisionActive, onTrackingStatusChange]);

  useEffect(() => {
    if (!captureCameraFrameRef) return;
    captureCameraFrameRef.current = async (): Promise<string | null> => {
      const drawFromVideo = (vid: HTMLVideoElement): string | null => {
        if (vid.readyState < 2 || vid.videoWidth <= 0 || vid.videoHeight <= 0) {
          return null;
        }
        const w = Math.min(640, vid.videoWidth);
        const h = Math.round((vid.videoHeight / vid.videoWidth) * w);
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) return null;
        ctx.drawImage(vid, 0, 0, w, h);
        const dataUrl = canvas.toDataURL("image/jpeg", 0.84);
        return dataUrl.split(",")[1] || null;
      };

      const liveVid = camVideoRef.current;
      if (liveVid && liveVid.readyState >= 2) {
        const captured = drawFromVideo(liveVid);
        if (captured) return captured;
      }

      if (!navigator.mediaDevices?.getUserMedia) return null;
      let tmpStream: MediaStream | null = null;
      try {
        tmpStream = await navigator.mediaDevices.getUserMedia({
          video: { width: 640, height: 480, facingMode: "user" },
          audio: false,
        });
        const tmpVid = document.createElement("video");
        tmpVid.playsInline = true;
        tmpVid.muted = true;
        tmpVid.srcObject = tmpStream;
        await tmpVid.play();
        await new Promise((r) => setTimeout(r, 220));
        return drawFromVideo(tmpVid);
      } catch {
        return null;
      } finally {
        tmpStream?.getTracks().forEach((t) => t.stop());
      }
    };

    return () => {
      if (captureCameraFrameRef) {
        captureCameraFrameRef.current = null;
      }
    };
  }, [captureCameraFrameRef]);

  // Animation + Spring-Damper Scatter Physics Loop
  useEffect(() => {
    const stageEl = stageRef.current;
    if (!stageEl) return;

    const prefersReducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    let rafId = 0;
    let timerId = 0;
    let stopped = false;
    let lastNow = performance.now();
    let simTime = 0;
    let smoothLevel = 0;
    let smoothVoiceHigh = 0;
    let smoothSpeaking = 0;
    let smoothPx = 0;
    let smoothPy = 0;
    let smoothYawRad = 0;
    let smoothPitchRad = 0;
    let prevCursorLocalX = 0;
    let prevCursorLocalY = 0;
    let hasPrevCursor = false;
    let lastVideoTime = -1;
    let lastUiLabel = "";
    let lastUiDetected = false;
    let lastUiScale = 1;
    let lastUiPinchRatio = 1;
    let lastUiPaused = false;

    const overlayCanvas = overlayCanvasRef.current;
    const overlayCtx = overlayCanvas?.getContext("2d") ?? null;

    const scheduleNext = (softGl: boolean) => {
      if (stopped) return;
      if (softGl) {
        timerId = window.setTimeout(() => {
          rafId = requestAnimationFrame(tick);
        }, 32);
      } else {
        rafId = requestAnimationFrame(tick);
      }
    };

    const tick = (nowMs: number) => {
      if (stopped) return;
      const dt = Math.min(0.04, Math.max(0.001, (nowMs - lastNow) / 1000));
      lastNow = nowMs;

      // MediaPipe Hand Tracking inference
      const camVideo = camVideoRef.current;
      const landmarker = landmarkerRef.current;
      if (
        handEnabledRef.current &&
        landmarker &&
        camVideo &&
        camVideo.readyState >= 2 &&
        camVideo.currentTime !== lastVideoTime
      ) {
        lastVideoTime = camVideo.currentTime;
        try {
          const result = landmarker.detectForVideo(camVideo, nowMs);
          const frame = engineRef.current.process(
            result.landmarks ?? [],
            nowMs,
            controlModeRef.current
          );
          latestFrameRef.current = frame;

          if (frame.triggeredAction) {
            cyberAudioFx.playLock();
            gestureActionRef.current(frame.triggeredAction);
          }

          if (
            controlModeRef.current === "desktop" &&
            macConnectedRef.current &&
            frame.desktopEvents.length > 0
          ) {
            for (const ev of frame.desktopEvents) {
              sendAirControlEvent(ev);
            }
          }

          if (
            frame.gestureLabel !== lastUiLabel ||
            frame.handDetected !== lastUiDetected ||
            frame.desktopPaused !== lastUiPaused ||
            Math.abs(frame.pinchScale - lastUiScale) >= 0.04 ||
            Math.abs(frame.pinchRatio - lastUiPinchRatio) >= 0.05
          ) {
            lastUiLabel = frame.gestureLabel;
            lastUiDetected = frame.handDetected;
            lastUiScale = frame.pinchScale;
            lastUiPinchRatio = frame.pinchRatio;
            lastUiPaused = frame.desktopPaused;
            setHudOverlayStatus({
              gestureLabel: frame.gestureLabel,
              handDetected: frame.handDetected,
              pinchScale: frame.pinchScale,
              pinchRatio: frame.pinchRatio,
              desktopPaused: frame.desktopPaused,
            });
            statusCallbackRef.current?.({
              loading: false,
              ready: true,
              error: null,
              handDetected: frame.handDetected,
              gestureLabel: frame.gestureLabel,
              pinchScale: frame.pinchScale,
              pinchRatio: frame.pinchRatio,
              desktopPaused: frame.desktopPaused,
              rawAnchor: frame.rawAnchor,
            });
          }
        } catch {
          // Ignore transient webcam errors
        }
      }

      const handFrame = latestFrameRef.current;
      const currentState = stateRef.current;
      const rawIn = getInputLevel();
      const rawOut = getOutputLevel();
      const freqBins = getFrequencyBins();

      let voiceHighAvg = 0;
      if (freqBins.length > 0) {
        const half = Math.max(1, Math.floor(freqBins.length * 0.5));
        let sumH = 0;
        for (let b = half; b < freqBins.length; b++) {
          sumH += freqBins[b] ?? 0;
        }
        voiceHighAvg = sumH / Math.max(1, freqBins.length - half);
      }

      const isSpeakingNow = currentState === "speaking" || rawOut > 0.035;
      const speechFloor = isSpeakingNow
        ? 0.38 +
          0.3 * Math.abs(Math.sin(simTime * 8.4)) +
          0.16 * Math.abs(Math.sin(simTime * 15.2))
        : currentState === "executing"
          ? 0.2
          : currentState === "listening"
            ? 0.06
            : 0;
      const targetAudio = Math.max(rawIn, rawOut, speechFloor);
      smoothLevel = THREE.MathUtils.damp(smoothLevel, targetAudio, 9, dt);
      smoothVoiceHigh = THREE.MathUtils.damp(
        smoothVoiceHigh,
        Math.max(voiceHighAvg, smoothLevel * 0.58),
        10,
        dt
      );
      smoothSpeaking = THREE.MathUtils.damp(
        smoothSpeaking,
        isSpeakingNow ? 1 : 0,
        10,
        dt
      );
      pulseRef.current = THREE.MathUtils.damp(pulseRef.current, 0, 4.2, dt);

      simTime += prefersReducedMotion ? 0 : dt * (1 + smoothLevel * 0.55);

      const localMouse = localMouseRef.current;
      const handActive = handEnabledRef.current && handFrame.handDetected;
      const cursorActive = handActive || localMouse.active;

      const targetPx = handActive
        ? handFrame.tiltX
        : localMouse.active
          ? localMouse.x
          : pointerTargetRef.current.x;
      const targetPy = handActive
        ? handFrame.tiltY
        : localMouse.active
          ? localMouse.y
          : pointerTargetRef.current.y;

      smoothPx = THREE.MathUtils.damp(smoothPx, targetPx, 8, dt);
      smoothPy = THREE.MathUtils.damp(smoothPy, targetPy, 8, dt);

      const voiceCadencePitch =
        !prefersReducedMotion &&
        (smoothLevel > 0.02 || currentState === "speaking")
          ? Math.sin(simTime * 8.2) * smoothLevel * 0.048
          : 0;
      const voiceCadenceYaw =
        !prefersReducedMotion &&
        (smoothLevel > 0.02 || currentState === "speaking")
          ? Math.cos(simTime * 4.6) * smoothLevel * 0.036
          : 0;

      const drag = dragOrbitRef.current;
      const autoYaw = prefersReducedMotion
        ? 0
        : Math.sin(simTime * 0.52) * 0.16 + Math.sin(simTime * 0.23) * 0.06;
      const autoPitch = prefersReducedMotion
        ? 0
        : Math.sin(simTime * 0.41) * 0.048;
      const autoRoll = prefersReducedMotion
        ? 0
        : Math.sin(simTime * 0.37) * 0.024;

      const desiredYawRad =
        drag.yawOffset * 0.88 +
        autoYaw +
        smoothPx * (localMouse.active ? 0.42 : 0.2) +
        voiceCadenceYaw;
      const desiredPitchRad =
        drag.pitchOffset * 0.55 +
        autoPitch +
        smoothPy * (localMouse.active ? 0.24 : 0.12) +
        voiceCadencePitch;

      smoothYawRad = THREE.MathUtils.damp(smoothYawRad, desiredYawRad, 7.5, dt);
      smoothPitchRad = THREE.MathUtils.damp(
        smoothPitchRad,
        desiredPitchRad,
        7.5,
        dt
      );

      const zoomScale =
        controlModeRef.current === "hud" && handEnabledRef.current
          ? THREE.MathUtils.clamp(handFrame.pinchScale, 0.88, 1.24)
          : 1 + smoothLevel * 0.065 + pulseRef.current * 0.04;
      const floatY = prefersReducedMotion
        ? 0
        : Math.sin(simTime * 1.15) * 0.032;

      const three = threeRef.current;
      let usedSoftGl = false;
      if (three && !three.isContextLost) {
        usedSoftGl = three.isSoftwareGl;

        const hoverVal = THREE.MathUtils.damp(
          three.headUniforms.uHover.value,
          cursorActive ? 1 : 0,
          9,
          dt
        );
        three.headUniforms.uHover.value = hoverVal;
        three.headUniforms.uTime.value = simTime;
        three.headUniforms.uAudio.value = smoothLevel;
        three.headUniforms.uVoiceHigh.value = smoothVoiceHigh;
        three.headUniforms.uPulse.value = pulseRef.current;

        // Cursor projection in head-local XY coordinates
        const cursorLocalX =
          (handActive ? handFrame.tiltX : localMouse.x) * 2.15;
        const cursorLocalY =
          -(handActive ? handFrame.tiltY : localMouse.y) * 1.55 - 0.24;
        three.headUniforms.uMouseLocal.value.set(cursorLocalX, cursorLocalY);

        let cursorSpeed = 0;
        if (cursorActive) {
          if (hasPrevCursor) {
            const dxC = cursorLocalX - prevCursorLocalX;
            const dyC = cursorLocalY - prevCursorLocalY;
            cursorSpeed = Math.min(8.5, Math.hypot(dxC, dyC) / dt);
          }
          prevCursorLocalX = cursorLocalX;
          prevCursorLocalY = cursorLocalY;
          hasPrevCursor = true;
        } else {
          hasPrevCursor = false;
        }

        // --------------------------------------------------------------
        // CPU Spring-Damper 3D Shard Shatter & Smooth Reassembly
        // --------------------------------------------------------------
        const phys = three.headPhysics;
        const stiffness = 34.0;
        const damping = 0.855;
        const scatterRadius = 0.78;
        const scatterRadiusSq = scatterRadius * scatterRadius;
        const clickBlastActive = clickLocalRef.current.active;
        const clickX = clickLocalRef.current.x;
        const clickY = clickLocalRef.current.y;
        clickLocalRef.current.active = false;

        const {
          count,
          homeXY,
          offsets,
          vertOffsets,
          velocities,
          seeds,
          offsetAttr,
        } = phys;
        let anyNonZero = false;

        for (let i = 0; i < count; i++) {
          const i2 = i * 2;
          const i3 = i * 3;

          const hx = homeXY[i2];
          const hy = homeXY[i2 + 1];

          let ox = offsets[i3];
          let oy = offsets[i3 + 1];
          let oz = offsets[i3 + 2];

          let vx = velocities[i3];
          let vy = velocities[i3 + 1];
          let vz = velocities[i3 + 2];

          // Cursor repulsion & tangential 3D shard shatter impulse
          if (cursorActive && !prefersReducedMotion) {
            const rx = hx + ox - cursorLocalX;
            const ry = hy + oy - cursorLocalY;
            const distSq = rx * rx + ry * ry;
            if (distSq < scatterRadiusSq) {
              const dist = Math.sqrt(distSq) + 0.001;
              const falloff = 1.0 - dist / scatterRadius;
              const invD = 1.0 / dist;
              const impulse =
                falloff *
                falloff *
                (0.24 + cursorSpeed * 0.42 + (drag.isDragging ? 0.35 : 0));
              const spin = seeds[i3 + 2];

              vx += (rx * invD * impulse - ry * invD * spin * 0.09) * (dt * 60);
              vy += (ry * invD * impulse + rx * invD * spin * 0.09) * (dt * 60);
              vz +=
                impulse *
                (0.75 + Math.abs(spin) * 0.65) *
                (spin >= 0 ? 1 : -1) *
                (dt * 60);
            }
          }

          // Click shockwave shatter burst
          if (clickBlastActive && !prefersReducedMotion) {
            const bx = hx - clickX;
            const by = hy - clickY;
            const bDistSq = bx * bx + by * by;
            if (bDistSq < 1.65) {
              const bDist = Math.sqrt(bDistSq) + 0.01;
              const falloff = 1.0 - bDist / 1.28;
              const blast = falloff * falloff * 5.2;
              const spin = seeds[i3 + 2];
              vx += (bx / bDist) * blast;
              vy += (by / bDist) * blast;
              vz += (0.8 + Math.abs(spin)) * blast * (spin > 0 ? 1 : -1);
            }
          }

          if (
            Math.abs(ox) > 0.0005 ||
            Math.abs(oy) > 0.0005 ||
            Math.abs(oz) > 0.0005 ||
            Math.abs(vx) > 0.0005 ||
            Math.abs(vy) > 0.0005 ||
            Math.abs(vz) > 0.0005
          ) {
            vx = (vx - ox * stiffness * dt) * damping;
            vy = (vy - oy * stiffness * dt) * damping;
            vz = (vz - oz * stiffness * dt) * damping;

            ox += vx * dt;
            oy += vy * dt;
            oz += vz * dt;

            offsets[i3] = ox;
            offsets[i3 + 1] = oy;
            offsets[i3 + 2] = oz;
            velocities[i3] = vx;
            velocities[i3 + 1] = vy;
            velocities[i3 + 2] = vz;

            const baseV = i * 18;
            for (let k = 0; k < 6; k++) {
              const vi = baseV + k * 3;
              vertOffsets[vi] = ox;
              vertOffsets[vi + 1] = oy;
              vertOffsets[vi + 2] = oz;
            }
            anyNonZero = true;
          } else if (ox !== 0 || oy !== 0 || oz !== 0) {
            offsets[i3] = 0;
            offsets[i3 + 1] = 0;
            offsets[i3 + 2] = 0;
            velocities[i3] = 0;
            velocities[i3 + 1] = 0;
            velocities[i3 + 2] = 0;

            const baseV = i * 18;
            for (let k = 0; k < 6; k++) {
              const vi = baseV + k * 3;
              vertOffsets[vi] = 0;
              vertOffsets[vi + 1] = 0;
              vertOffsets[vi + 2] = 0;
            }
            anyNonZero = true;
          }
        }

        if (anyNonZero) {
          offsetAttr.needsUpdate = true;
        }

        // Camera & Root Rig Parallax
        three.camera.position.x = THREE.MathUtils.damp(
          three.camera.position.x,
          smoothPx * (localMouse.active ? 0.16 : 0.06),
          6,
          dt
        );
        three.camera.position.y = THREE.MathUtils.damp(
          three.camera.position.y,
          -0.06 - smoothPy * (localMouse.active ? 0.1 : 0.04),
          6,
          dt
        );
        three.camera.lookAt(0, -0.05, 0);

        three.rootRig.rotation.y = smoothYawRad;
        three.rootRig.rotation.x = smoothPitchRad;
        three.rootRig.rotation.z = autoRoll;
        three.rootRig.position.y = floatY;
        three.rootRig.scale.setScalar(zoomScale);

        // Volumetric 4-layer 3D Head Echo & Outer Perimeter Particle Uniforms
        three.headEcho.uniforms.uTime.value = simTime;
        three.headEcho.uniforms.uAudio.value = smoothLevel;
        three.headEcho.uniforms.uVoiceHigh.value = smoothVoiceHigh;
        three.headEcho.uniforms.uPulse.value = pulseRef.current;
        three.headEcho.uniforms.uHover.value = hoverVal;
        three.headEcho.uniforms.uMouseLocal.value.set(cursorLocalX, cursorLocalY);

        // Flanking 3D Glitch Wings Uniforms + Independent Depth Parallax
        const wingStateBoost =
          currentState === "error"
            ? 0.68
            : currentState === "speaking" || currentState === "executing"
              ? 0.58
              : currentState === "thinking" || currentState === "connecting"
                ? 0.42
                : currentState === "listening"
                  ? 0.28
                  : 0.2;
        three.sideGlitchWings.uniforms.uTime.value = simTime;
        three.sideGlitchWings.uniforms.uAudio.value = smoothLevel;
        three.sideGlitchWings.uniforms.uVoiceHigh.value = smoothVoiceHigh;
        three.sideGlitchWings.uniforms.uPulse.value = pulseRef.current;
        three.sideGlitchWings.uniforms.uStateBoost.value = THREE.MathUtils.damp(
          three.sideGlitchWings.uniforms.uStateBoost.value,
          wingStateBoost,
          8,
          dt
        );
        three.sideGlitchWings.group.rotation.y = smoothYawRad * 0.36;
        three.sideGlitchWings.group.rotation.x = smoothPitchRad * 0.32;
        three.sideGlitchWings.group.position.y = floatY * 0.6;

        // Magnetic Curl-Noise Cloud Uniforms
        three.cloudUniforms.uTime.value = simTime;
        three.cloudUniforms.uAudio.value = smoothLevel;
        three.cloudUniforms.uVoiceHigh.value = smoothVoiceHigh;
        three.cloudUniforms.uSpeaking.value = smoothSpeaking;
        three.cloudUniforms.uMouse.value.set(smoothPx, smoothPy);
        three.cloudUniforms.uHover.value = hoverVal;
        three.cloudUniforms.uPulse.value = pulseRef.current;

        three.updateAnimationMixer(dt);
        three.renderer.render(three.scene, three.camera);
      }

      if (overlayCanvas && overlayCtx) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const w = stageEl.clientWidth || 620;
        const h = stageEl.clientHeight || 560;
        if (overlayCanvas.width !== w * dpr || overlayCanvas.height !== h * dpr) {
          overlayCanvas.width = w * dpr;
          overlayCanvas.height = h * dpr;
        }
        overlayCtx.save();
        overlayCtx.scale(dpr, dpr);
        overlayCtx.clearRect(0, 0, w, h);

        drawSideGlitchFlanks({
          ctx: overlayCtx,
          width: w,
          height: h,
          timeSec: simTime,
          audioLevel: smoothLevel,
          voiceHigh: smoothVoiceHigh,
          pulse: pulseRef.current,
          coreState: currentState,
          freqBins,
          pipActive:
            (handEnabledRef.current || camVisionRef.current) &&
            camViewModeRef.current === "pip",
          reducedMotion: prefersReducedMotion,
        });

        if (handEnabledRef.current) {
          if (controlModeRef.current === "desktop") {
            drawAirMouseZoneOverlay(
              overlayCtx,
              w,
              h,
              airConfigRef.current.zoneBox,
              handFrame.desktopPaused
            );
          }

          if (handFrame.landmarks.length > 0) {
            drawHandSkeletonOverlay(
              overlayCtx,
              w,
              h,
              handFrame.landmarks,
              handFrame.isPinching ||
                handFrame.holdProgress > 0 ||
                handFrame.gesture === "drag"
            );
          }

          if (controlModeRef.current === "desktop" && handFrame.pointer) {
            const rx = handFrame.pointer.x * w;
            const ry = handFrame.pointer.y * h;
            overlayCtx.beginPath();
            overlayCtx.rect(rx - 9, ry - 9, 18, 18);
            overlayCtx.strokeStyle =
              handFrame.gesture === "drag" || handFrame.isPinching
                ? "#FF1E2D"
                : "#E8222E";
            overlayCtx.lineWidth = 1.6;
            overlayCtx.stroke();

            overlayCtx.beginPath();
            overlayCtx.moveTo(rx - 14, ry);
            overlayCtx.lineTo(rx + 14, ry);
            overlayCtx.moveTo(rx, ry - 14);
            overlayCtx.lineTo(rx, ry + 14);
            overlayCtx.strokeStyle = "rgba(255,30,45,0.55)";
            overlayCtx.lineWidth = 1;
            overlayCtx.stroke();
          }

          if (handFrame.holdProgress > 0) {
            overlayCtx.beginPath();
            overlayCtx.arc(
              w / 2,
              h / 2,
              58,
              -Math.PI / 2,
              -Math.PI / 2 + Math.PI * 2 * handFrame.holdProgress
            );
            overlayCtx.strokeStyle = "#FF1E2D";
            overlayCtx.lineWidth = 2.5;
            overlayCtx.stroke();
          }
        }
        overlayCtx.restore();
      }

      // Live mirrored Picture-in-Picture self-view monitor
      const pipCanvas = pipCanvasRef.current;
      if (
        pipCanvas &&
        (handEnabledRef.current || camVisionRef.current) &&
        camViewModeRef.current === "pip" &&
        camVideo &&
        camVideo.readyState >= 2
      ) {
        const pipCtx = pipCanvas.getContext("2d");
        if (pipCtx) {
          const dpr = Math.min(window.devicePixelRatio || 1, 2);
          const pw = pipCanvas.clientWidth || 208;
          const ph = pipCanvas.clientHeight || 156;
          if (
            pipCanvas.width !== Math.round(pw * dpr) ||
            pipCanvas.height !== Math.round(ph * dpr)
          ) {
            pipCanvas.width = Math.round(pw * dpr);
            pipCanvas.height = Math.round(ph * dpr);
          }

          pipCtx.save();
          pipCtx.scale(dpr, dpr);
          pipCtx.clearRect(0, 0, pw, ph);

          pipCtx.save();
          pipCtx.translate(pw, 0);
          pipCtx.scale(-1, 1);
          pipCtx.drawImage(camVideo, 0, 0, pw, ph);
          pipCtx.restore();

          pipCtx.fillStyle = "rgba(4, 4, 6, 0.2)";
          pipCtx.fillRect(0, 0, pw, ph);

          if (controlModeRef.current === "desktop") {
            drawAirMouseZoneOverlay(
              pipCtx,
              pw,
              ph,
              airConfigRef.current.zoneBox,
              handFrame.desktopPaused
            );
          }

          if (handFrame.landmarks.length > 0) {
            drawHandSkeletonOverlay(
              pipCtx,
              pw,
              ph,
              handFrame.landmarks,
              handFrame.isPinching ||
                handFrame.holdProgress > 0 ||
                handFrame.gesture === "drag"
            );
          }

          if (controlModeRef.current === "desktop" && handFrame.pointer) {
            const px = handFrame.pointer.x * pw;
            const py = handFrame.pointer.y * ph;
            pipCtx.beginPath();
            pipCtx.arc(px, py, 5, 0, Math.PI * 2);
            pipCtx.strokeStyle = handFrame.isPinching ? "#FF1E2D" : "#E8222E";
            pipCtx.lineWidth = 1.6;
            pipCtx.stroke();
          }

          pipCtx.restore();
        }
      }

      scheduleNext(usedSoftGl);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      stopped = true;
      cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
    };
  }, [getInputLevel, getOutputLevel, getFrequencyBins, pointerTargetRef]);

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button")) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      const u = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      const v = Math.max(
        0,
        Math.min(1, (e.clientY - rect.top) / rect.height)
      );
      clickLocalRef.current = {
        x: (u - 0.5) * 4.3,
        y: -(v - 0.5) * 3.1 - 0.24,
        active: true,
      };
    }
    pulseRef.current = 1.0;
    cyberAudioFx.playLock();

    const drag = dragOrbitRef.current;
    drag.isDragging = true;
    drag.startX = e.clientX;
    drag.startY = e.clientY;
    drag.baseYaw = drag.yawOffset;
    drag.basePitch = drag.pitchOffset;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const u = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const v = Math.max(
      0,
      Math.min(1, 1 - (e.clientY - rect.top) / rect.height)
    );
    const nx = (u - 0.5) * 2;
    const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    localMouseRef.current = {
      x: Math.max(-1, Math.min(1, nx)),
      y: Math.max(-1, Math.min(1, ny)),
      uvX: u,
      uvY: v,
      active: true,
    };

    const drag = dragOrbitRef.current;
    if (drag.isDragging) {
      const dx = (e.clientX - drag.startX) / rect.width;
      const dy = (e.clientY - drag.startY) / rect.height;
      drag.yawOffset = THREE.MathUtils.clamp(
        drag.baseYaw + dx * 1.65,
        -1.35,
        1.35
      );
      drag.pitchOffset = THREE.MathUtils.clamp(
        drag.basePitch + dy * 1.1,
        -0.6,
        0.6
      );
    }
  };

  const handleStagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragOrbitRef.current;
    if (drag.isDragging) {
      drag.isDragging = false;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore if already released
      }
    }
  };

  const handleStagePointerLeave = () => {
    localMouseRef.current.active = false;
    dragOrbitRef.current.isDragging = false;
  };

  const handleStageDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button")) return;
    dragOrbitRef.current.yawOffset = 0;
    dragOrbitRef.current.pitchOffset = 0;
    clickLocalRef.current = { x: 0, y: 0, active: true };
    pulseRef.current = 1.0;
    cyberAudioFx.playClick();
  };

  return (
    <div
      ref={stageRef}
      onPointerDown={handleStagePointerDown}
      onPointerMove={handleStagePointerMove}
      onPointerUp={handleStagePointerUp}
      onPointerCancel={handleStagePointerUp}
      onPointerLeave={handleStagePointerLeave}
      onDoubleClick={handleStageDoubleClick}
      className={`relative w-full overflow-hidden select-none bg-[#040406] cursor-grab active:cursor-grabbing ${
        showcaseMode
          ? "h-[calc(100vh-180px)] min-h-[390px] max-h-[620px]"
          : "h-[345px] sm:h-[390px] lg:h-[435px]"
      }`}
    >
      {/* Subtle Crimson Core Depth Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[1]"
        style={{
          background:
            state === "speaking" || state === "executing"
              ? "radial-gradient(ellipse 72% 56% at 50% 44%, rgba(255,30,45,0.12) 0%, rgba(255,30,45,0.025) 40%, rgba(4,4,6,0) 74%)"
              : "radial-gradient(ellipse 72% 56% at 50% 44%, rgba(255,30,45,0.07) 0%, rgba(255,30,45,0.015) 38%, rgba(4,4,6,0) 72%)",
        }}
      />

      {/* MediaPipe Hand Tracking Webcam Feed */}
      <video
        ref={camVideoRef}
        playsInline
        muted
        className={`pointer-events-none absolute inset-0 z-[2] w-full h-full object-cover scale-x-[-1] transition-opacity duration-300 ${
          handTrackingEnabled && cameraReady
            ? camViewMode === "overlay"
              ? "opacity-50 contrast-110"
              : "opacity-10 grayscale contrast-125"
            : "opacity-0"
        }`}
      />

      {/* Video 53 Source Element (Feeds Three.js 3D Depth Particle Head; Visible only on WebGL Fail) */}
      <video
        ref={headVideoRef}
        src={VIDEO_53_SRC}
        autoPlay
        loop
        muted
        playsInline
        crossOrigin="anonymous"
        className={
          webglFailed
            ? "pointer-events-none absolute inset-0 z-[6] m-auto max-h-[80%] max-w-[80%] object-contain mix-blend-screen"
            : "pointer-events-none absolute h-px w-px opacity-0"
        }
      />

      {/* WebGL Stage: 3D Depth Particle Head + Magnetic Curl-Noise Cloud */}
      <div
        ref={webglMountRef}
        aria-label="3D Video 53 Depth Particle Head & Magnetic Cloud Stage"
        className="pointer-events-none absolute inset-0 z-[10]"
      />

      {/* Hand Skeleton + Air Mouse Calibration Box Overlay Canvas */}
      <canvas
        ref={overlayCanvasRef}
        className="pointer-events-none absolute inset-0 z-[15] w-full h-full"
      />

      {/* Clean Vignette Framing */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[18] shadow-[inset_0_0_95px_rgba(4,4,6,0.92)]"
      />

      {/* Top-Left Core State Badge with Physical 3D Dome LED */}
      <div className="pointer-events-none absolute left-4 top-4 z-30 flex items-center gap-2 font-mono text-[11px] leading-tight">
        <span className="led-3d-bezel h-3.5 w-3.5">
          <span
            className={`led-3d-dome h-2 w-2 ${
              state === "error" || state === "executing"
                ? "led-3d-dome-amber"
                : "led-3d-dome-crimson"
            }`}
          />
        </span>
        <p className="font-semibold tracking-[0.18em] text-[#FF1E2D]">
          &gt;{STATE_LABELS[state]}
        </p>
      </div>

      {/* Top-Right: Streamlined Air Mouse Tuning & Visual Studio */}
      <div className="absolute right-4 top-4 z-30 flex items-center gap-2">
        {onOpenAirMouseTuning && (
          <button
            type="button"
            onClick={() => {
              cyberAudioFx.playClick();
              onOpenAirMouseTuning();
            }}
            className="cyber-lock cyber-chamfer-sm pointer-events-auto flex items-center gap-1.5 border border-[#24242D] bg-[#0A0A0E]/95 hover:border-[#FF1E2D] text-[#962A34] hover:text-[#E8222E] px-2.5 py-1.5 font-mono text-[11px] font-semibold transition-all cursor-pointer"
          >
            <Crosshair className="h-3.5 w-3.5 text-[#FF1E2D]" />
            <span>AIR TUNING</span>
          </button>
        )}

        {onOpenStudio && (
          <button
            type="button"
            onClick={() => {
              cyberAudioFx.playClick();
              onOpenStudio();
            }}
            className="cyber-lock cyber-chamfer-sm pointer-events-auto flex items-center gap-2 border border-[#2D1015] bg-[#0A0A0E] hover:bg-[#FF1E2D] text-[#E8222E] hover:text-[#040406] px-3 py-1.5 font-mono text-[11px] font-bold transition-all cursor-pointer"
          >
            <Sliders className="h-3.5 w-3.5" />
            <span>STUDIO</span>
          </button>
        )}
      </div>

      {/* Live Picture-in-Picture Operator Self-View Monitor */}
      {(handTrackingEnabled || cameraVisionActive) && camViewMode === "pip" && (
        <div className="pointer-events-auto absolute right-4 bottom-4 z-30 w-44 sm:w-56 border border-[#FF1E2D]/80 bg-[#040406]/95 shadow-[0_0_24px_rgba(255,30,45,0.22)] overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#24242D] bg-[#0A0A0E] px-2 py-1 font-mono text-[9px]">
            <div className="flex items-center gap-1.5 text-[#E8222E] tracking-wider">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  cameraReady ? "bg-[#FF1E2D]" : "bg-[#962A34]"
                }`}
              />
              <span>
                {cameraVisionActive ? "OPTICAL VISION" : "OPERATOR CAM"}
              </span>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  cyberAudioFx.playClick();
                  setCamViewMode("overlay");
                }}
                className="px-1.5 py-0.5 border border-[#24242D] hover:border-[#FF1E2D] text-[#962A34] hover:text-[#E8222E] transition-colors cursor-pointer"
                title="Expand camera behind hologram"
              >
                STAGE
              </button>
              <button
                type="button"
                onClick={() => {
                  cyberAudioFx.playClick();
                  setCamViewMode("minimal");
                }}
                className="px-1.5 py-0.5 border border-[#24242D] hover:border-[#FF1E2D] text-[#962A34] hover:text-[#FF1E2D] transition-colors cursor-pointer"
                title="Minimize camera monitor"
              >
                MIN
              </button>
            </div>
          </div>

          <div className="relative aspect-[4/3] w-full bg-[#040406]">
            <canvas ref={pipCanvasRef} className="block w-full h-full" />
            {!cameraReady && (
              <div className="absolute inset-0 flex items-center justify-center font-mono text-[10px] tracking-wider text-[#962A34]">
                CALIBRATING CAM...
              </div>
            )}
          </div>
        </div>
      )}

      {handTrackingEnabled && (
        <div className="absolute left-4 bottom-3 z-30 flex flex-wrap items-center gap-2 font-mono text-[11px]">
          <div className="pointer-events-none flex items-center gap-3 border border-[#24242D] bg-[#0A0A0E]/95 px-3 py-1">
            <span
              className={
                hudOverlayStatus.desktopPaused
                  ? "text-[#E8222E]"
                  : hudOverlayStatus.handDetected
                    ? "text-[#FF1E2D]"
                    : "text-[#962A34]"
              }
            >
              {controlMode === "desktop" ? "AIR MOUSE" : "HUD OPTICS"} ·{" "}
              {hudOverlayStatus.gestureLabel}
            </span>
            <span className="text-[#962A34] tabular-nums">
              {controlMode === "desktop"
                ? macConnected
                  ? `PINCH ${hudOverlayStatus.pinchRatio.toFixed(2)}`
                  : "PREVIEW"
                : `${hudOverlayStatus.pinchScale.toFixed(2)}x`}
            </span>
          </div>

          <button
            type="button"
            onClick={() => {
              cyberAudioFx.playClick();
              setCamViewMode((prev) =>
                prev === "pip"
                  ? "overlay"
                  : prev === "overlay"
                    ? "minimal"
                    : "pip"
              );
            }}
            className="cyber-lock pointer-events-auto flex items-center gap-1.5 border border-[#24242D] bg-[#0A0A0E]/95 hover:border-[#FF1E2D] px-2.5 py-1 text-[10px] font-bold text-[#E8222E] hover:text-[#FF1E2D] transition-colors cursor-pointer"
            title="Cycle self-view camera mode (PiP / Full Stage / Minimal)"
          >
            {camViewMode === "overlay" ? (
              <Eye className="h-3 w-3 text-[#FF1E2D]" />
            ) : (
              <Camera className="h-3 w-3 text-[#FF1E2D]" />
            )}
            <span>
              CAM:{" "}
              {camViewMode === "pip"
                ? "PIP"
                : camViewMode === "overlay"
                  ? "STAGE"
                  : "MIN"}
            </span>
          </button>
        </div>
      )}
    </div>
  );
}
