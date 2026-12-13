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

      varying float vAlpha;
      varying float vLayer;
      varying float vGlitch;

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

        if (mappedUv.x < 0.02 || mappedUv.x > 0.98 || mappedUv.y < 0.02 || mappedUv.y > 0.98) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          gl_PointSize = 0.0;
          vAlpha = 0.0;
          vGlitch = 0.0;
          return;
        }

        vec3 texSample = texture2D(uMap, clamp(mappedUv, 0.0, 1.0)).rgb;
        float rawLuma = dot(texSample, vec3(0.299, 0.587, 0.114));
        float radialMask = 1.0 - smoothstep(0.39, 0.49, length(aUv - 0.5));
        float mask = smoothstep(0.04, 0.14, rawLuma) * radialMask;

        if (mask < 0.05) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          gl_PointSize = 0.0;
          vAlpha = 0.0;
          vGlitch = 0.0;
          return;
        }

        // Smooth volumetric 3D cranial back-shell strictly behind the front mesh
        vec2 headNorm = (aUv - vec2(0.5, 0.53)) * vec2(1.42, 1.18);
        float r2 = dot(headNorm, headNorm);
        float dome = pow(max(0.0, 1.0 - min(1.0, r2 * 0.78)), 1.35);
        float edgeWrap = smoothstep(0.28, 0.50, length(aUv - 0.5)) * 0.22;
        float frontSurfaceZ = dome * 0.38 - edgeWrap - 0.10;
        float rearDepth = frontSurfaceZ - (0.14 + aLayer.x * 0.46);

        vec3 p = position;
        p.z = rearDepth;

        // Subtle coherent holographic shimmer on rear layers (stays inside silhouette)
        float sliceBucket = floor(aUv.y * 24.0);
        float qClk = floor(uTime * 10.0);
        float sliceGate = step(0.90 - (uAudio * 0.10 + uPulse * 0.18), hash11(sliceBucket + qClk * 3.1));
        float sliceShift = (hash11(sliceBucket * 7.3 + qClk) - 0.5) * (0.035 + uAudio * 0.055 + uPulse * 0.09) * sliceGate;
        p.x += sliceShift * (0.3 + aLayer.x * 0.7);
        p.z += sin(aUv.y * 10.0 - uTime * 8.0) * (0.015 + uAudio * 0.03);

        // Taper rear cranium slightly inward so nothing spikes out past the face edges
        p.xy *= 1.0 - aLayer.x * 0.06 + uPulse * 0.04;

        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;

        float depthScale = 4.2 / max(1.3, -mv.z);
        gl_PointSize = clamp((1.35 + (1.0 - aLayer.x) * 0.85 + sliceGate * 0.8) * uPixelRatio * depthScale * 0.62, 1.0, 5.5);
        vAlpha = mask * (0.28 - aLayer.x * 0.14 + uAudio * 0.11 + sliceGate * 0.18 + uHover * 0.06);
        vGlitch = sliceGate;
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vAlpha;
      varying float vLayer;
      varying float vGlitch;

      void main() {
        if (vAlpha < 0.02) discard;
        vec2 c = gl_PointCoord - 0.5;
        float d = length(c);
        if (d > 0.5) discard;

        float core = smoothstep(0.5, 0.08, d);
        vec3 deepRed = vec3(0.75, 0.04, 0.09);
        vec3 crimson = vec3(1.0, 0.12, 0.18);
        vec3 ember = vec3(1.0, 0.38, 0.22);

        vec3 col = mix(crimson, deepRed, vLayer);
        col = mix(col, ember, vGlitch * 0.72);
        gl_FragColor = vec4(col, core * clamp(vAlpha, 0.0, 0.65));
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
 * True 3D holographic glitch wings flanking the left & right sides of the cybernetic head.
 * Combines instanced 3D glitch prism slices, 3D volumetric pixel dust, and 3D targeting rails.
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

  // ------------------------------------------------------------------
  // A. Instanced 3D Glitch Prism Shards (Left & Right Angled Wings)
  // ------------------------------------------------------------------
  const shardCount = isSoftwareGl ? 64 : 112;
  const baseBox = new THREE.BoxGeometry(1, 1, 1);
  const shardMat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute vec4 aGlitchSeed; // x: phase, y: side (-1/+1), z: laneFreq, w: tintPick

      uniform float uTime;
      uniform float uAudio;
      uniform float uVoiceHigh;
      uniform float uPulse;
      uniform float uStateBoost;

      varying float vEnergy;
      varying float vTint;
      varying float vEdge;

      float hash11(float p) {
        return fract(sin(p * 127.1 + 19.7) * 43758.5453123);
      }

      void main() {
        float energy = clamp(uStateBoost + uAudio * 0.95 + uVoiceHigh * 0.45 + uPulse * 0.9, 0.1, 1.0);
        float qClk = floor(uTime * (12.0 + energy * 10.0));
        float burst = step(0.46 - energy * 0.34, hash11(floor(uTime * 2.8) + aGlitchSeed.y * 9.0));
        float active = step(0.42 - burst * 0.32 - uPulse * 0.3, hash11(qClk * 3.7 + aGlitchSeed.x * 41.0));

        vec3 localPos = position;
        // Scale to zero when shard drops out (creates crisp digital stutter)
        localPos *= active;

        // Glitch horizontal X tear & 3D Z pop-out during bursts
        float tear = (hash11(qClk * 7.1 + aGlitchSeed.x * 23.0) - 0.5) * (0.28 + energy * 0.55) * burst;
        float zPop = (hash11(qClk * 5.3 + aGlitchSeed.x * 17.0) - 0.35) * (0.24 + energy * 0.35) * burst;

        // Audio-reactive length elongation along X
        localPos.x *= 1.0 + uAudio * 0.9 + burst * 0.65;

        #ifdef USE_INSTANCING
          vec4 instPos = instanceMatrix * vec4(localPos, 1.0);
        #else
          vec4 instPos = vec4(localPos, 1.0);
        #endif

        instPos.x += tear * aGlitchSeed.y * 0.5 + sin(uTime * 2.4 + aGlitchSeed.x * 6.28) * 0.025;
        instPos.z += zPop;

        gl_Position = projectionMatrix * modelViewMatrix * instPos;
        vEnergy = active * (0.35 + energy * 0.65);
        vTint = aGlitchSeed.w;
        vEdge = abs(position.z) + abs(position.y);
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vEnergy;
      varying float vTint;
      varying float vEdge;

      void main() {
        if (vEnergy < 0.02) discard;

        vec3 crimson = vec3(1.0, 0.11, 0.17);
        vec3 ember = vec3(1.0, 0.38, 0.18);
        vec3 platinum = vec3(0.88, 0.91, 0.96);

        vec3 col = mix(crimson, ember, smoothstep(0.45, 0.85, vTint));
        col = mix(col, platinum, smoothstep(0.86, 1.0, vTint));

        float rim = clamp(0.62 + vEdge * 0.35, 0.5, 1.0);
        gl_FragColor = vec4(col, clamp(vEnergy * rim * 0.72, 0.0, 0.88));
      }
    `,
  });

  const shardMesh = new THREE.InstancedMesh(baseBox, shardMat, shardCount);
  shardMesh.frustumCulled = false;

  const seedData = new Float32Array(shardCount * 4);
  const dummy = new THREE.Object3D();

  for (let i = 0; i < shardCount; i++) {
    const isLeft = i % 2 === 0;
    const side = isLeft ? -1 : 1;

    // 3D depth-layered positions wrapping smoothly around the left & right flanks (clear of head silhouette)
    const xDist = 1.62 + Math.random() * 1.06;
    const yPos = -0.82 + Math.random() * 2.12;
    const zPos = -0.78 + Math.random() * 1.32;

    dummy.position.set(side * xDist, yPos, zPos);
    // Angled inward like curved holographic cockpit wings
    dummy.rotation.set(
      (Math.random() - 0.5) * 0.14,
      side * (-0.34 - Math.random() * 0.25),
      (Math.random() - 0.5) * 0.05
    );
    const w = 0.08 + Math.random() * 0.36;
    const h = 0.012 + Math.random() * 0.032;
    const d = 0.015 + Math.random() * 0.055;
    dummy.scale.set(w, h, d);
    dummy.updateMatrix();
    shardMesh.setMatrixAt(i, dummy.matrix);

    seedData[i * 4] = Math.random();
    seedData[i * 4 + 1] = side;
    seedData[i * 4 + 2] = 0.5 + Math.random();
    seedData[i * 4 + 3] = Math.random();
  }
  shardMesh.instanceMatrix.needsUpdate = true;
  shardMesh.computeBoundingSphere();
  baseBox.setAttribute(
    "aGlitchSeed",
    new THREE.InstancedBufferAttribute(seedData, 4)
  );
  group.add(shardMesh);

  // ------------------------------------------------------------------
  // B. 3D Volumetric Glitch Micro-Voxel Dust Cloud on Both Flanks
  // ------------------------------------------------------------------
  const dustCount = isSoftwareGl ? 360 : 860;
  const dustPos = new Float32Array(dustCount * 3);
  const dustSeed = new Float32Array(dustCount * 4);

  for (let i = 0; i < dustCount; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const xDist = 1.32 + Math.pow(Math.random(), 0.78) * 1.45;
    const yPos = -0.95 + Math.random() * 2.3;
    const zPos = -0.95 + Math.random() * 1.55;

    dustPos[i * 3] = side * xDist;
    dustPos[i * 3 + 1] = yPos;
    dustPos[i * 3 + 2] = zPos;

    dustSeed[i * 4] = Math.random();
    dustSeed[i * 4 + 1] = side;
    dustSeed[i * 4 + 2] = 0.6 + Math.random() * 1.3;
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
        float energy = clamp(uStateBoost + uAudio * 0.9 + uVoiceHigh * 0.4 + uPulse * 0.85, 0.1, 1.0);
        float qClk = floor(uTime * 15.0);
        float burst = step(0.5 - energy * 0.32, hash11(floor(uTime * 3.1) + aDustSeed.y * 5.0));

        vec3 p = position;
        // Organic Z-axis holographic drift + stepped digital X-jitter
        p.z += sin(uTime * 1.3 + aDustSeed.x * 6.28) * 0.12;
        p.y += cos(uTime * 0.9 + aDustSeed.w * 6.28) * 0.04;
        float rowSnap = (hash11(floor(p.y * 14.0) + qClk) - 0.5) * (0.14 + energy * 0.28) * burst;
        p.x += rowSnap;

        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;

        float depthScale = 4.2 / max(1.1, -mv.z);
        gl_PointSize = clamp(aDustSeed.z * (1.7 + energy * 1.8) * uPixelRatio * depthScale * 0.65, 1.0, 9.0);

        vAlpha = (0.18 + energy * 0.45 + burst * 0.25) * step(0.18, hash11(aDustSeed.x * 31.0 + qClk * 0.5));
        vTint = aDustSeed.w;
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vAlpha;
      varying float vTint;

      void main() {
        if (vAlpha < 0.02) discard;
        // Crisp square cyber-pixel profile instead of blurry circles
        vec2 c = abs(gl_PointCoord - 0.5);
        if (max(c.x, c.y) > 0.46) discard;

        vec3 crimson = vec3(1.0, 0.12, 0.18);
        vec3 ember = vec3(1.0, 0.36, 0.18);
        vec3 platinum = vec3(0.88, 0.92, 0.96);

        vec3 col = mix(crimson, ember, smoothstep(0.55, 0.88, vTint));
        col = mix(col, platinum, smoothstep(0.9, 1.0, vTint));
        gl_FragColor = vec4(col, clamp(vAlpha, 0.0, 0.8));
      }
    `,
  });

  const dustPoints = new THREE.Points(dustGeo, dustMat);
  dustPoints.frustumCulled = false;
  group.add(dustPoints);

  // ------------------------------------------------------------------
  // C. True 3D Depth Targeting Rails & Multi-Plane Framing Brackets
  // ------------------------------------------------------------------
  const railVerts: number[] = [];
  for (const side of [-1, 1]) {
    for (const zPlane of [-0.42, 0.24]) {
      const xOuter = side * (zPlane > 0 ? 2.18 : 2.38);
      const xHook = xOuter - side * 0.24;
      const yTop = 1.08;
      const yBot = -0.68;

      // Vertical broken rail
      railVerts.push(xOuter, yTop, zPlane, xOuter, 0.32, zPlane);
      railVerts.push(xOuter, 0.08, zPlane, xOuter, yBot, zPlane);

      // Top & bottom angled 3D brackets
      railVerts.push(xOuter, yTop, zPlane, xHook, yTop, zPlane + 0.08);
      railVerts.push(xOuter, yBot, zPlane, xHook, yBot, zPlane + 0.08);

      // Depth-connecting struts between front and rear Z planes
      if (zPlane > 0) {
        railVerts.push(xOuter, yTop, zPlane, side * 2.38, yTop, -0.42);
        railVerts.push(xOuter, yBot, zPlane, side * 2.38, yBot, -0.42);
      }

      // Tick notches along rail
      for (let t = 0; t < 7; t++) {
        const ty = yBot + 0.16 + t * 0.24;
        const tickW = t % 2 === 0 ? 0.11 : 0.055;
        railVerts.push(xOuter, ty, zPlane, xOuter - side * tickW, ty, zPlane);
      }
    }
  }

  const railGeo = new THREE.BufferGeometry();
  railGeo.setAttribute(
    "position",
    new THREE.BufferAttribute(new Float32Array(railVerts), 3)
  );
  const railMat = new THREE.LineBasicMaterial({
    color: 0xff1e2d,
    transparent: true,
    opacity: 0.34,
  });
  const railLines = new THREE.LineSegments(railGeo, railMat);
  railLines.frustumCulled = false;
  group.add(railLines);

  return {
    group,
    uniforms,
    dispose: () => {
      baseBox.dispose();
      shardMat.dispose();
      dustGeo.dispose();
      dustMat.dispose();
      railGeo.dispose();
      railMat.dispose();
    },
  };
}
