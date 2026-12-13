import * as THREE from "three";

export interface VolumetricHeadEchoHandle {
  points: THREE.Points;
  uniforms: {
    uMap: { value: THREE.Texture | null };
    uTime: { value: number };
    uAudio: { value: number };
    uVoiceHigh: { value: number };
    uPulse: { value: number };
    uHover: { value: number };
    uTexAspect: { value: number };
    uPlaneAspect: { value: number };
    uPixelRatio: { value: number };
    uMouseLocal: { value: THREE.Vector2 };
  };
  dispose: () => void;
}

export interface Side3DGlitchWingsHandle {
  group: THREE.Group;
  uniforms: {
    uTime: { value: number };
    uAudio: { value: number };
    uVoiceHigh: { value: number };
    uPulse: { value: number };
    uStateBoost: { value: number };
    uPixelRatio: { value: number };
  };
  dispose: () => void;
}

/**
 * Multi-depth 3D volumetric holographic particle echo behind the primary sculpted head mesh.
 * Eliminates the "flat card" look when orbiting or viewing from oblique angles.
 */
export function createVolumetricHeadEcho(
  bustW: number,
  bustH: number,
  isSoftwareGl: boolean,
  pixelRatio: number
): VolumetricHeadEchoHandle {
  const cols = isSoftwareGl ? 36 : 54;
  const rows = cols;
  const layers = 4;
  const total = cols * rows * layers;

  const positions = new Float32Array(total * 3);
  const uvs = new Float32Array(total * 2);
  const layerAttr = new Float32Array(total * 2); // [layerNorm 0..1, seed]

  let ptr = 0;
  for (let l = 0; l < layers; l++) {
    const layerNorm = l / Math.max(1, layers - 1); // 0 (front-mid) -> 1 (deep back)
    const layerScale = 1.0 - layerNorm * 0.14;
    for (let r = 0; r < rows; r++) {
      const v = (r + 0.5) / rows;
      const y = (v - 0.5) * bustH * layerScale;
      for (let c = 0; c < cols; c++) {
        const u = (c + 0.5) / cols;
        const x = (u - 0.5) * bustW * layerScale;

        const i3 = ptr * 3;
        const i2 = ptr * 2;
        positions[i3] = x;
        positions[i3 + 1] = y;
        positions[i3 + 2] = 0;

        uvs[i2] = u;
        uvs[i2 + 1] = v;

        layerAttr[i2] = layerNorm;
        layerAttr[i2 + 1] = Math.random();
        ptr++;
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("aUv", new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute("aLayer", new THREE.BufferAttribute(layerAttr, 2));

  const uniforms = {
    uMap: { value: null as THREE.Texture | null },
    uTime: { value: 0 },
    uAudio: { value: 0 },
    uVoiceHigh: { value: 0 },
    uPulse: { value: 0 },
    uHover: { value: 0 },
    uTexAspect: { value: 0.78 },
    uPlaneAspect: { value: bustW / bustH },
    uPixelRatio: { value: pixelRatio },
    uMouseLocal: { value: new THREE.Vector2(0, 0) },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute vec2 aUv;
      attribute vec2 aLayer;

      uniform sampler2D uMap;
      uniform float uTime;
      uniform float uAudio;
      uniform float uVoiceHigh;
      uniform float uPulse;
      uniform float uHover;
      uniform float uTexAspect;
      uniform float uPlaneAspect;
      uniform float uPixelRatio;
      uniform vec2 uMouseLocal;

      varying float vAlpha;
      varying float vLayer;
      varying float vGlitch;
      varying float vRimSeed;

      vec2 fitAspectUv(vec2 rawUv) {
        vec2 uv = rawUv - 0.5;
        if (uTexAspect > uPlaneAspect) {
          uv.y *= uTexAspect / uPlaneAspect;
        } else {
          uv.x *= uPlaneAspect / uTexAspect;
        }
        return uv + 0.5;
      }

      float hash11(float p) {
        return fract(sin(p * 127.1) * 43758.5453123);
      }

      void main() {
        vec2 mappedUv = fitAspectUv(aUv);
        vLayer = aLayer.x;
        vRimSeed = aLayer.y;

        if (mappedUv.x < 0.02 || mappedUv.x > 0.98 || mappedUv.y < 0.02 || mappedUv.y > 0.98) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          gl_PointSize = 0.0;
          vAlpha = 0.0;
          vGlitch = 0.0;
          return;
        }

        vec3 texSample = texture2D(uMap, clamp(mappedUv, 0.0, 1.0)).rgb;
        float rawLuma = dot(texSample, vec3(0.299, 0.587, 0.114));

        vec2 relUv = aUv - 0.5;
        float rDist = length(relUv);
        float outerBand = smoothstep(0.24, 0.44, rDist);
        float radialFade = 1.0 - smoothstep(0.42, 0.51, rDist + (aLayer.y - 0.5) * 0.08);
        float mask = smoothstep(0.03, 0.13, rawLuma) * radialFade;

        if (mask < 0.04) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          gl_PointSize = 0.0;
          vAlpha = 0.0;
          vGlitch = 0.0;
          return;
        }

        // Smooth volumetric 3D cranial back-shell behind the crisp central face
        vec2 headNorm = (aUv - vec2(0.5, 0.53)) * vec2(1.42, 1.18);
        float r2 = dot(headNorm, headNorm);
        float dome = pow(max(0.0, 1.0 - min(1.0, r2 * 0.72)), 1.35);
        float frontSurfaceZ = dome * 0.28 - 0.10;
        float rearDepth = frontSurfaceZ - (0.14 + aLayer.x * 0.36);

        vec3 p = position;
        p.z = rearDepth;

        // Cursor field proximity for outer edge particle scatter
        float dMouse = distance(p.xy, uMouseLocal);
        float mouseEdgeField = exp(-dMouse * dMouse * 2.1) * uHover;

        // Outer circular boundary particles break free radially & drift outward with voice and cursor
        vec2 outDir = rDist > 0.001 ? relUv / rDist : vec2(0.0, 1.0);
        float travelCycle = fract(aLayer.y + uTime * (0.22 + uAudio * 0.55 + uPulse * 0.45));
        float disperseStrength = outerBand * (0.09 + uAudio * 0.28 + uVoiceHigh * 0.14 + uPulse * 0.34 + mouseEdgeField * 0.26);
        float radialOut = disperseStrength * (0.35 + travelCycle * 1.15);

        p.xy += outDir * radialOut;
        p.x += (hash11(aLayer.y * 91.3 + floor(uTime * 8.0) * 0.2) - 0.5) * outerBand * (0.035 + uAudio * 0.08 + mouseEdgeField * 0.06);
        p.y += sin(uTime * 1.8 + aLayer.y * 6.28) * outerBand * 0.03;
        p.z += (aLayer.y - 0.5) * outerBand * (0.14 + uAudio * 0.22 + mouseEdgeField * 0.18);

        // Keep central back-layers tucked neatly behind the sharp face
        float centerTaper = mix(0.92 - aLayer.x * 0.05, 1.02 + uAudio * 0.06, outerBand);
        p.xy *= centerTaper;

        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;

        float depthScale = 4.2 / max(1.3, -mv.z);
        float edgeSizeBoost = outerBand * (0.85 + uAudio * 0.95 + mouseEdgeField * 0.8);
        gl_PointSize = clamp((1.05 + (1.0 - aLayer.x) * 0.55 + edgeSizeBoost) * uPixelRatio * depthScale * 0.58, 1.0, 5.2);

        float edgeFadeCycle = mix(1.0, 1.0 - travelCycle * 0.72, outerBand);
        float baseVis = mix(0.08 - aLayer.x * 0.04, 0.28 + uAudio * 0.26 + mouseEdgeField * 0.24 + uPulse * 0.22, outerBand);
        vAlpha = mask * baseVis * edgeFadeCycle;
        vGlitch = outerBand * clamp(0.25 + uAudio * 0.65 + mouseEdgeField * 0.6 + uPulse * 0.5, 0.0, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vAlpha;
      varying float vLayer;
      varying float vGlitch;
      varying float vRimSeed;

      void main() {
        if (vAlpha < 0.02) discard;
        // Crisp square cyber-pixel profile for dispersed edge particles
        vec2 c = abs(gl_PointCoord - 0.5);
        if (max(c.x, c.y) > 0.45) discard;

        vec3 deepRed = vec3(0.32, 0.02, 0.04);
        vec3 crimson = vec3(0.88, 0.08, 0.14);
        vec3 ember = vec3(1.0, 0.34, 0.18);
        vec3 platinum = vec3(0.88, 0.92, 0.96);

        vec3 col = mix(crimson, deepRed, vLayer * 0.65);
        col = mix(col, ember, vGlitch * 0.62);
        col = mix(col, platinum, smoothstep(0.84, 1.0, vRimSeed) * vGlitch * 0.75);
        gl_FragColor = vec4(col, clamp(vAlpha, 0.0, 0.58));
      }
    `,
  });

  const points = new THREE.Points(geo, mat);
  points.position.set(0, 0.24, 0);
  points.frustumCulled = false;

  return {
    points,
    uniforms,
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}

/**
 * Subtle 3D holographic micro-voxel dust flanking the outer left & right margins of the stage.
 * Preserves the sleek, minimal aesthetic without bulky 3D boxes or targeting rails.
 */
export function createSide3DGlitchWings(
  isSoftwareGl: boolean,
  pixelRatio: number
): Side3DGlitchWingsHandle {
  const group = new THREE.Group();

  const uniforms = {
    uTime: { value: 0 },
    uAudio: { value: 0 },
    uVoiceHigh: { value: 0 },
    uPulse: { value: 0 },
    uStateBoost: { value: 0.18 },
    uPixelRatio: { value: pixelRatio },
  };

  // 3D Volumetric Glitch Micro-Voxel Dust Cloud on Outer Flanks
  const dustCount = isSoftwareGl ? 280 : 620;
  const dustPos = new Float32Array(dustCount * 3);
  const dustSeed = new Float32Array(dustCount * 4);

  for (let i = 0; i < dustCount; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const xDist = 1.48 + Math.pow(Math.random(), 0.8) * 1.32;
    const yPos = -0.88 + Math.random() * 2.15;
    const zPos = -0.85 + Math.random() * 1.35;

    dustPos[i * 3] = side * xDist;
    dustPos[i * 3 + 1] = yPos;
    dustPos[i * 3 + 2] = zPos;

    dustSeed[i * 4] = Math.random();
    dustSeed[i * 4 + 1] = side;
    dustSeed[i * 4 + 2] = 0.55 + Math.random() * 1.1;
    dustSeed[i * 4 + 3] = Math.random();
  }

  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute("position", new THREE.BufferAttribute(dustPos, 3));
  dustGeo.setAttribute("aDustSeed", new THREE.BufferAttribute(dustSeed, 4));

  const dustMat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute vec4 aDustSeed;

      uniform float uTime;
      uniform float uAudio;
      uniform float uVoiceHigh;
      uniform float uPulse;
      uniform float uStateBoost;
      uniform float uPixelRatio;

      varying float vAlpha;
      varying float vTint;

      float hash11(float p) {
        return fract(sin(p * 127.1 + 73.1) * 43758.5453123);
      }

      void main() {
        float energy = clamp(uStateBoost + uAudio * 0.85 + uVoiceHigh * 0.35 + uPulse * 0.75, 0.08, 1.0);
        float qClk = floor(uTime * 13.0);
        float burst = step(0.56 - energy * 0.28, hash11(floor(uTime * 2.8) + aDustSeed.y * 5.0));

        vec3 p = position;
        // Organic Z-axis holographic drift + subtle stepped digital X-jitter
        p.z += sin(uTime * 1.1 + aDustSeed.x * 6.28) * 0.1;
        p.y += cos(uTime * 0.8 + aDustSeed.w * 6.28) * 0.035;
        float rowSnap = (hash11(floor(p.y * 14.0) + qClk) - 0.5) * (0.09 + energy * 0.18) * burst;
        p.x += rowSnap;

        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;

        float depthScale = 4.2 / max(1.1, -mv.z);
        gl_PointSize = clamp(aDustSeed.z * (1.45 + energy * 1.35) * uPixelRatio * depthScale * 0.58, 1.0, 6.5);

        vAlpha = (0.14 + energy * 0.34 + burst * 0.16) * step(0.24, hash11(aDustSeed.x * 31.0 + qClk * 0.5));
        vTint = aDustSeed.w;
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vAlpha;
      varying float vTint;

      void main() {
        if (vAlpha < 0.02) discard;
        // Crisp square cyber-pixel profile
        vec2 c = abs(gl_PointCoord - 0.5);
        if (max(c.x, c.y) > 0.46) discard;

        vec3 crimson = vec3(1.0, 0.12, 0.18);
        vec3 ember = vec3(1.0, 0.36, 0.18);
        vec3 platinum = vec3(0.88, 0.92, 0.96);

        vec3 col = mix(crimson, ember, smoothstep(0.55, 0.88, vTint));
        col = mix(col, platinum, smoothstep(0.9, 1.0, vTint));
        gl_FragColor = vec4(col, clamp(vAlpha, 0.0, 0.62));
      }
    `,
  });

  const dustPoints = new THREE.Points(dustGeo, dustMat);
  dustPoints.frustumCulled = false;
  group.add(dustPoints);

  return {
    group,
    uniforms,
    dispose: () => {
      dustGeo.dispose();
      dustMat.dispose();
    },
  };
}
