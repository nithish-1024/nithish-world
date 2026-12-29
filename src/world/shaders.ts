import * as THREE from 'three';

export interface ValleyAtmosphereTargets {
  scene?: THREE.Scene;
  skyMat?: THREE.ShaderMaterial | null;
  hemiLight?: THREE.HemisphereLight | null;
  sunLight?: THREE.DirectionalLight | null;
  waterMats?: ReadonlyArray<THREE.ShaderMaterial | null | undefined>;
  playerPos?: THREE.Vector3 | null;
}

interface AtmosphereStop {
  zenith: THREE.Color;
  midSky: THREE.Color;
  horizon: THREE.Color;
  sunGlow: THREE.Color;
  fogColor: THREE.Color;
  fogDensity: number;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  hemiIntensity: number;
  sunColor: THREE.Color;
  sunIntensity: number;
  sunDir: THREE.Vector3;
  waterShallow: THREE.Color;
  waterDeep: THREE.Color;
}

const ATMO_MORNING: AtmosphereStop = {
  zenith: new THREE.Color('#C4DCE7'),
  midSky: new THREE.Color('#E3F0EC'),
  horizon: new THREE.Color('#FDF2D8'),
  sunGlow: new THREE.Color('#FFF6DF'),
  fogColor: new THREE.Color('#F6EFE0'),
  fogDensity: 0.0056,
  hemiSky: new THREE.Color('#FFF6E3'),
  hemiGround: new THREE.Color('#7E8299'),
  hemiIntensity: 0.92,
  sunColor: new THREE.Color('#FFF0D2'),
  sunIntensity: 1.48,
  sunDir: new THREE.Vector3(-0.38, 0.44, 0.28).normalize(),
  waterShallow: new THREE.Color('#97C4BE'),
  waterDeep: new THREE.Color('#5E8F94'),
};

const ATMO_AFTERNOON: AtmosphereStop = {
  zenith: new THREE.Color('#BDD2E4'),
  midSky: new THREE.Color('#E8E8DF'),
  horizon: new THREE.Color('#FCE5C0'),
  sunGlow: new THREE.Color('#FFEAC0'),
  fogColor: new THREE.Color('#F4E8D5'),
  fogDensity: 0.0054,
  hemiSky: new THREE.Color('#FFF0D6'),
  hemiGround: new THREE.Color('#807E96'),
  hemiIntensity: 0.90,
  sunColor: new THREE.Color('#FFE4B8'),
  sunIntensity: 1.40,
  sunDir: new THREE.Vector3(-0.46, 0.36, -0.18).normalize(),
  waterShallow: new THREE.Color('#93BFB9'),
  waterDeep: new THREE.Color('#578892'),
};

const ATMO_PASTEL_DUSK: AtmosphereStop = {
  zenith: new THREE.Color('#C6C5E2'),
  midSky: new THREE.Color('#E4D2DF'),
  horizon: new THREE.Color('#FAD9C2'),
  sunGlow: new THREE.Color('#FFE4C6'),
  fogColor: new THREE.Color('#ECDDD9'),
  fogDensity: 0.0050,
  hemiSky: new THREE.Color('#F4DFDF'),
  hemiGround: new THREE.Color('#74728E'),
  hemiIntensity: 0.88,
  sunColor: new THREE.Color('#FFD7B4'),
  sunIntensity: 1.16,
  sunDir: new THREE.Vector3(-0.42, 0.22, -0.88).normalize(),
  waterShallow: new THREE.Color('#D3C4DA'),
  waterDeep: new THREE.Color('#8B94B6'),
};

// Shared live uniforms so all BackSide pencil outlines & water ribbons track Z-atmosphere automatically
const SHARED_FOG_COLOR = new THREE.Color('#F6EFE0');
const SHARED_FOG_DENSITY = { value: 0.0056 };
const SHARED_DUSK_BLEND = { value: 0.0 };

const outlineMaterialCache = new Map<string, THREE.ShaderMaterial>();
const registeredWaterMaterials = new Set<THREE.ShaderMaterial>();
let registeredSkyMaterial: THREE.ShaderMaterial | null = null;

function smoothstep01(edge0: number, edge1: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Upgrades any MeshLambertMaterial with our custom GLSL 3-band Watercolor Pigment-Bleed +
 * Warm Sunlight / Cool Lilac Sky Bounce + Cold-Press Paper Grain!
 */
export function applyWatercolorShader(
  material: THREE.MeshLambertMaterial,
  paperTex: THREE.Texture | null,
  options: {
    pigmentBleed?: number;
    paperStrength?: number;
    warmEmissiveBoost?: number;
  } = {}
): THREE.MeshLambertMaterial {
  const pigmentBleed = options.pigmentBleed ?? 0.12;
  const paperStrength = options.paperStrength ?? 0.06;
  const warmBoost = options.warmEmissiveBoost ?? 0.0;

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uPaperTex = { value: paperTex };
    shader.uniforms.uPigmentBleed = { value: pigmentBleed };
    shader.uniforms.uPaperStrength = { value: paperStrength };
    shader.uniforms.uWarmBoost = { value: warmBoost };
    shader.uniforms.uDuskTint = SHARED_DUSK_BLEND;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vWorldPosWC;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
         vec4 wcWorldPosition = vec4( transformed, 1.0 );
         #ifdef USE_INSTANCING
           wcWorldPosition = instanceMatrix * wcWorldPosition;
         #endif
         wcWorldPosition = modelMatrix * wcWorldPosition;
         vWorldPosWC = wcWorldPosition.xyz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform sampler2D uPaperTex;
         uniform float uPigmentBleed;
         uniform float uPaperStrength;
         uniform float uWarmBoost;
         uniform float uDuskTint;
         varying vec3 vWorldPosWC;

         float wcHash(vec2 p) {
           return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
         }
         float wcNoise(vec2 p) {
           vec2 i = floor(p);
           vec2 f = fract(p);
           vec2 u = f * f * (3.0 - 2.0 * f);
           return mix(
             mix(wcHash(i + vec2(0.0, 0.0)), wcHash(i + vec2(1.0, 0.0)), u.x),
             mix(wcHash(i + vec2(0.0, 1.0)), wcHash(i + vec2(1.0, 1.0)), u.x),
             u.y
           );
         }`
      )
      .replace(
        '#include <opaque_fragment>',
        `
        float bleedN = (wcNoise(vWorldPosWC.xz * 2.4 + vWorldPosWC.xy * 1.6) - 0.5) * uPigmentBleed;
        float lum = dot(outgoingLight, vec3(0.299, 0.587, 0.114));
        float baseLum = max(dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114)), 0.08);
        float lightRatio = clamp((lum / baseLum) * 0.62 + bleedN, 0.0, 1.4);

        // Luminous 3-band storybook watercolor ramp:
        float bShadow = smoothstep(0.22, 0.50, lightRatio);
        float bSun = smoothstep(0.64, 0.94, lightRatio);
        float terminatorRing = exp(-pow((lightRatio - 0.48) / 0.10, 2.0));

        vec3 shadowTint = mix(vec3(0.74, 0.76, 0.85), vec3(0.76, 0.72, 0.88), uDuskTint * 0.65);
        vec3 sunTint = mix(vec3(1.18, 1.14, 1.05), vec3(1.16, 1.08, 1.06), uDuskTint * 0.65);

        vec3 shadowWash = diffuseColor.rgb * shadowTint;
        vec3 midWash = diffuseColor.rgb * vec3(1.03, 1.01, 0.98);
        vec3 sunWash = diffuseColor.rgb * sunTint + vec3(0.030, 0.022, 0.014);

        vec3 wcColor = mix(shadowWash, midWash, bShadow);
        wcColor = mix(wcColor, sunWash, bSun);
        wcColor *= (1.0 - 0.055 * terminatorRing);
        wcColor += diffuseColor.rgb * uWarmBoost;

        vec2 paperUV = gl_FragCoord.xy / 380.0;
        vec3 paperSample = texture2D(uPaperTex, paperUV).rgb;
        float fiber = (paperSample.r - 0.94) * uPaperStrength * 4.0;
        wcColor = clamp(wcColor + fiber, 0.0, 1.22);

        outgoingLight = wcColor;
        #include <opaque_fragment>
        `
      );
  };
  material.customProgramCacheKey = () => `wc3_${pigmentBleed}_${paperStrength}_${warmBoost}`;
  return material;
}

/**
 * Crisp, distance-clamped Dark-Pencil Ink Outline material (`#352924`)
 * cached by thickness/opacity so all outlines share compiled shaders and live Z-fog!
 */
export function createPencilOutlineMaterial(thickness = 0.007, opacity = 0.78): THREE.ShaderMaterial {
  const key = `${thickness.toFixed(4)}_${opacity.toFixed(3)}`;
  const cached = outlineMaterialCache.get(key);
  if (cached) return cached;

  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    uniforms: {
      uInkColor: { value: new THREE.Color('#352924') },
      uThickness: { value: thickness },
      uOpacity: { value: opacity },
      uFogColor: { value: SHARED_FOG_COLOR },
      uFogDensity: SHARED_FOG_DENSITY,
    },
    vertexShader: `
      uniform float uThickness;
      varying float vCamDist;
      void main() {
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vCamDist = -mvPos.z;
        float scale = clamp(vCamDist * 0.125, 0.48, 1.65);
        vec3 extruded = position + normalize(normal) * (uThickness * scale);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(extruded, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uInkColor;
      uniform float uOpacity;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      varying float vCamDist;
      void main() {
        float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vCamDist * vCamDist);
        vec3 col = mix(uInkColor, uFogColor, clamp(fogFactor, 0.0, 0.92));
        float distFade = 1.0 - smoothstep(32.0, 62.0, vCamDist);
        if (distFade <= 0.005) discard;
        gl_FragColor = vec4(col, uOpacity * distFade);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  outlineMaterialCache.set(key, mat);
  return mat;
}

/**
 * Attaches inverted-hull dark-pencil outlines strictly to primary outward-wound hero meshes.
 * Skips any node or ancestor marked `userData.skipOutline === true`, `InstancedMesh`, and existing outlines
 * to stay comfortably below the `< 95` draw-call budget on RTX 3050 6GB.
 */
export function attachPencilOutlines(root: THREE.Object3D, thickness = 0.007, opacity = 0.78): void {
  const outlineMat = createPencilOutlineMaterial(thickness, opacity);
  const targets: THREE.Mesh[] = [];

  const collect = (obj: THREE.Object3D): void => {
    if (obj.userData?.skipOutline === true) return;
    if (obj.name.endsWith('_PencilInk')) return;
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh && !(mesh as THREE.InstancedMesh).isInstancedMesh) {
      const hasAlready = mesh.children.some((c) => c.name.endsWith('_PencilInk'));
      const vertCount = mesh.geometry?.attributes?.position?.count ?? 0;
      if (!hasAlready && vertCount >= 16) {
        targets.push(mesh);
      }
    }
    for (const child of obj.children) {
      collect(child);
    }
  };
  collect(root);

  for (const mesh of targets) {
    const outline = new THREE.Mesh(mesh.geometry, outlineMat);
    outline.name = `${mesh.name}_PencilInk`;
    outline.userData.skipOutline = true;
    outline.castShadow = false;
    outline.receiveShadow = false;
    mesh.add(outline);
  }
}

/**
 * Sunlit Crystal-Aqua Gerstner-rippling Babbling Brook & Stream water shader with white-ink foam rings!
 */
export function createBrookWaterMaterial(): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uSluiceBoost: { value: 0 },
      uShallowColor: { value: new THREE.Color('#97C4BE') },
      uDeepColor: { value: new THREE.Color('#5E8F94') },
      uFoamColor: { value: new THREE.Color('#FCF9F0') },
      uFogColor: { value: SHARED_FOG_COLOR },
      uFogDensity: SHARED_FOG_DENSITY,
      uWheelSplashPos: { value: new THREE.Vector3(-9.4, 0.72, -19.6) },
      uLoomSplashPos: { value: new THREE.Vector3(5.2, 0.25, -98.5) },
    },
    vertexShader: `
      uniform float uTime;
      uniform float uSluiceBoost;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying float vCamDist;

      void main() {
        vUv = uv;
        vec3 pos = position;
        float flow = uTime * (1.8 + uSluiceBoost * 1.35);
        float w1 = sin(pos.x * 1.9 + flow) * cos(pos.z * 2.1 - flow * 0.7) * 0.026;
        float w2 = sin(pos.x * 3.5 - flow * 1.2 + pos.z * 1.6) * 0.013;
        pos.y += w1 + w2;

        vec4 world = modelMatrix * vec4(pos, 1.0);
        vWorldPos = world.xyz;
        vec4 mv = viewMatrix * world;
        vCamDist = -mv.z;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uSluiceBoost;
      uniform vec3 uShallowColor;
      uniform vec3 uDeepColor;
      uniform vec3 uFoamColor;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform vec3 uWheelSplashPos;
      uniform vec3 uLoomSplashPos;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying float vCamDist;

      void main() {
        float bankDist = abs(vUv.y - 0.5) * 2.0;
        float flowT = uTime * (0.65 + uSluiceBoost * 0.50);

        vec3 water = mix(uDeepColor, uShallowColor, smoothstep(0.12, 0.92, bankDist));

        float ribbon = sin((vUv.x * 26.0 - flowT * 4.2) + sin(vUv.y * 9.0) * 1.4);
        float streak = smoothstep(0.82, 0.96, ribbon) * (1.0 - bankDist * 0.65);

        float shoreWave = 0.06 * sin(vUv.x * 38.0 - flowT * 3.0);
        float shoreFoam = smoothstep(0.76 + shoreWave, 0.94 + shoreWave, bankDist);

        float splashD = length(vWorldPos.xz - uWheelSplashPos.xz);
        float ringWave = sin(splashD * 5.0 - uTime * (4.2 + uSluiceBoost * 3.0));
        float wheelFoam = smoothstep(0.42, 0.92, ringWave) * (1.0 - smoothstep(0.6, 3.6 + uSluiceBoost * 1.2, splashD));
        float splashCore = 1.0 - smoothstep(0.2, 1.25 + uSluiceBoost * 0.45, splashD);

        float loomD = length(vWorldPos.xz - uLoomSplashPos.xz);
        float loomFoam = smoothstep(0.45, 0.92, sin(loomD * 5.4 - uTime * 4.0)) * (1.0 - smoothstep(0.5, 3.0, loomD));

        float foamMask = clamp(shoreFoam * 0.85 + streak * 0.48 + wheelFoam * 0.88 + splashCore * 0.92 + loomFoam * 0.72, 0.0, 1.0);
        vec3 col = mix(water, uFoamColor, foamMask);

        float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vCamDist * vCamDist);
        col = mix(col, uFogColor, clamp(fogFactor, 0.0, 0.92));

        float alpha = mix(0.86, 0.97, foamMask) * (1.0 - smoothstep(0.92, 1.0, bankDist));
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  registeredWaterMaterials.add(mat);
  return mat;
}

/**
 * Calm Reflective Pastel Dusk Lakeside water shader (`y = -1.20m` in Zone 5 `CONNECT`),
 * faithfully matching `06 - World C - Pastel Lakeside.jpg` with lavender-peach sky gradients,
 * warm golden window/lantern shimmer columns, and interactive rowboat ripples!
 */
export function createLakesideWaterMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uLanternGlow: { value: 1.0 },
      uRippleOrigin: { value: new THREE.Vector2(6.5, -153.2) },
      uRippleAge: { value: 99.0 },
      uPeachHorizon: { value: new THREE.Color('#F8D8C2') },
      uLavenderMid: { value: new THREE.Color('#CEC4DF') },
      uDeepTwilight: { value: new THREE.Color('#8692B5') },
      uWarmReflect: { value: new THREE.Color('#FFE094') },
      uFoamColor: { value: new THREE.Color('#FBF5EE') },
      uFogColor: { value: SHARED_FOG_COLOR },
      uFogDensity: SHARED_FOG_DENSITY,
    },
    vertexShader: `
      uniform float uTime;
      varying vec3 vWorldPos;
      varying float vCamDist;
      varying vec2 vUv;

      void main() {
        vUv = uv;
        vec3 pos = position;
        float gentle = sin(pos.x * 0.85 + uTime * 1.05) * cos(pos.z * 0.95 - uTime * 0.82) * 0.018;
        pos.y += gentle;
        vec4 world = modelMatrix * vec4(pos, 1.0);
        vWorldPos = world.xyz;
        vec4 mv = viewMatrix * world;
        vCamDist = -mv.z;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uLanternGlow;
      uniform vec2 uRippleOrigin;
      uniform float uRippleAge;
      uniform vec3 uPeachHorizon;
      uniform vec3 uLavenderMid;
      uniform vec3 uDeepTwilight;
      uniform vec3 uWarmReflect;
      uniform vec3 uFoamColor;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      varying vec3 vWorldPos;
      varying float vCamDist;
      varying vec2 vUv;

      void main() {
        float shimmerWave = sin(vWorldPos.z * 5.8 + uTime * 2.1 + sin(vWorldPos.x * 2.3) * 1.5);
        float northFactor = smoothstep(-149.0, -172.0, vWorldPos.z);
        float westGlow = smoothstep(16.0, -18.0, vWorldPos.x);

        vec3 baseLake = mix(uDeepTwilight, uLavenderMid, 0.45 + 0.35 * northFactor);
        baseLake = mix(baseLake, uPeachHorizon, (0.28 + 0.38 * westGlow) * (0.65 + 0.25 * shimmerWave));

        // Warm golden shimmer columns beneath bridge lantern & lakeside dusk cottages!
        float dBridge = length((vWorldPos.xz - vec2(1.4, -154.6)) * vec2(0.85, 0.35));
        float dCotA = length((vWorldPos.xz - vec2(6.2, -160.5)) * vec2(0.65, 0.28));
        float dCotB = length((vWorldPos.xz - vec2(12.8, -158.0)) * vec2(0.65, 0.28));
        float warmStreak = (
          exp(-dBridge * dBridge * 0.55) +
          exp(-dCotA * dCotA * 0.42) +
          exp(-dCotB * dCotB * 0.42)
        ) * (0.58 + 0.42 * sin(vWorldPos.z * 14.0 - uTime * 3.4));
        vec3 col = mix(baseLake, uWarmReflect, clamp(warmStreak * 0.68 * uLanternGlow, 0.0, 0.78));

        // Interactive expanding ripple rings around rowboat / dock
        if (uRippleAge < 4.5) {
          float rd = length(vWorldPos.xz - uRippleOrigin);
          float front = uRippleAge * 2.6;
          float ring = exp(-pow((rd - front) / 0.42, 2.0)) * sin((rd - front) * 12.0);
          float fade = 1.0 - uRippleAge / 4.5;
          col = mix(col, uFoamColor, clamp(abs(ring) * fade * 0.75, 0.0, 0.75));
        }

        // Delicate watercolor ink ripple lines
        float inkLine = smoothstep(0.955, 0.995, sin(vWorldPos.z * 7.2 + sin(vWorldPos.x * 1.8 + uTime * 0.7) * 2.2));
        col = mix(col, uFoamColor, inkLine * 0.28);

        float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vCamDist * vCamDist);
        col = mix(col, uFogColor, clamp(fogFactor, 0.0, 0.90));

        gl_FragColor = vec4(col, 0.93);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

/**
 * Watercolor Sky Dome supporting smooth Z-driven progression from Golden Morning ->
 * Warm Amber Afternoon -> Lavender-Peach Pastel Dusk!
 */
export function createWatercolorSkyMaterial(): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uZenith: { value: ATMO_MORNING.zenith.clone() },
      uMidSky: { value: ATMO_MORNING.midSky.clone() },
      uHorizon: { value: ATMO_MORNING.horizon.clone() },
      uWarmSunGlow: { value: ATMO_MORNING.sunGlow.clone() },
      uSunDir: { value: ATMO_MORNING.sunDir.clone() },
      uDuskBlend: SHARED_DUSK_BLEND,
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uZenith;
      uniform vec3 uMidSky;
      uniform vec3 uHorizon;
      uniform vec3 uWarmSunGlow;
      uniform vec3 uSunDir;
      uniform float uDuskBlend;
      varying vec3 vDir;

      float skyHash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float skyNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(skyHash(i), skyHash(i + vec2(1.0, 0.0)), u.x),
          mix(skyHash(i + vec2(0.0, 1.0)), skyHash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y, 0.0, 1.0);

        vec3 sky = mix(uHorizon, uMidSky, smoothstep(0.02, 0.26, h));
        sky = mix(sky, uZenith, smoothstep(0.24, 0.70, h));

        // Soft painted watercolor cloud wisps tinted peach-rose at dusk
        vec2 cloudUV = d.xz / (h + 0.26) * 1.65;
        float c1 = skyNoise(cloudUV * 1.4 + vec2(2.1, -0.8));
        float c2 = skyNoise(cloudUV * 2.9 - vec2(1.3, 1.7));
        float cloud = smoothstep(0.52, 0.82, c1 * 0.68 + c2 * 0.32)
          * smoothstep(0.05, 0.26, h)
          * (1.0 - smoothstep(0.62, 0.95, h));
        vec3 cloudCol = mix(vec3(0.99, 0.97, 0.93), vec3(0.99, 0.91, 0.89), uDuskBlend);
        sky = mix(sky, cloudCol, cloud * 0.48);

        // Warm morning or low pastel-peach dusk horizon sun glow
        float sunAmt = max(dot(d, uSunDir), 0.0);
        sky = mix(sky, uWarmSunGlow, pow(sunAmt, mix(5.0, 3.6, uDuskBlend)) * mix(0.45, 0.56, uDuskBlend));

        gl_FragColor = vec4(sky, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  registeredSkyMaterial = mat;
  return mat;
}

const _tmpZenith = new THREE.Color();
const _tmpMid = new THREE.Color();
const _tmpHorizon = new THREE.Color();
const _tmpGlow = new THREE.Color();
const _tmpFog = new THREE.Color();
const _tmpHemiSky = new THREE.Color();
const _tmpHemiGround = new THREE.Color();
const _tmpSunCol = new THREE.Color();
const _tmpSunDir = new THREE.Vector3();
const _tmpShallow = new THREE.Color();
const _tmpDeep = new THREE.Color();

/**
 * Smoothly updates sky dome, exponential fog, BackSide ink outlines, water shaders, and directional sun
 * as the active character travels north:
 *  - `Z > -75`: Golden Morning (`04 - World A - Winding Village.jpg`)
 *  - `Z = -75..-128`: Warm Amber Afternoon (`05 - World B - Pattern Garden.jpg`)
 *  - `Z < -132`: Lavender-Peach Pastel Dusk (`06 - World C - Pastel Lakeside.jpg`)
 */
export function updateValleyAtmosphere(
  z: number,
  dt: number,
  targets: ValleyAtmosphereTargets = {}
): void {
  const tAfternoon = smoothstep01(-62.0, -106.0, z);
  const tDusk = smoothstep01(-118.0, -146.0, z);

  _tmpZenith.copy(ATMO_MORNING.zenith).lerp(ATMO_AFTERNOON.zenith, tAfternoon).lerp(ATMO_PASTEL_DUSK.zenith, tDusk);
  _tmpMid.copy(ATMO_MORNING.midSky).lerp(ATMO_AFTERNOON.midSky, tAfternoon).lerp(ATMO_PASTEL_DUSK.midSky, tDusk);
  _tmpHorizon.copy(ATMO_MORNING.horizon).lerp(ATMO_AFTERNOON.horizon, tAfternoon).lerp(ATMO_PASTEL_DUSK.horizon, tDusk);
  _tmpGlow.copy(ATMO_MORNING.sunGlow).lerp(ATMO_AFTERNOON.sunGlow, tAfternoon).lerp(ATMO_PASTEL_DUSK.sunGlow, tDusk);
  _tmpFog.copy(ATMO_MORNING.fogColor).lerp(ATMO_AFTERNOON.fogColor, tAfternoon).lerp(ATMO_PASTEL_DUSK.fogColor, tDusk);
  _tmpHemiSky.copy(ATMO_MORNING.hemiSky).lerp(ATMO_AFTERNOON.hemiSky, tAfternoon).lerp(ATMO_PASTEL_DUSK.hemiSky, tDusk);
  _tmpHemiGround.copy(ATMO_MORNING.hemiGround).lerp(ATMO_AFTERNOON.hemiGround, tAfternoon).lerp(ATMO_PASTEL_DUSK.hemiGround, tDusk);
  _tmpSunCol.copy(ATMO_MORNING.sunColor).lerp(ATMO_AFTERNOON.sunColor, tAfternoon).lerp(ATMO_PASTEL_DUSK.sunColor, tDusk);
  _tmpShallow.copy(ATMO_MORNING.waterShallow).lerp(ATMO_AFTERNOON.waterShallow, tAfternoon).lerp(ATMO_PASTEL_DUSK.waterShallow, tDusk);
  _tmpDeep.copy(ATMO_MORNING.waterDeep).lerp(ATMO_AFTERNOON.waterDeep, tAfternoon).lerp(ATMO_PASTEL_DUSK.waterDeep, tDusk);

  _tmpSunDir
    .copy(ATMO_MORNING.sunDir)
    .lerp(ATMO_AFTERNOON.sunDir, tAfternoon)
    .lerp(ATMO_PASTEL_DUSK.sunDir, tDusk)
    .normalize();

  const targetDensity = THREE.MathUtils.lerp(
    THREE.MathUtils.lerp(ATMO_MORNING.fogDensity, ATMO_AFTERNOON.fogDensity, tAfternoon),
    ATMO_PASTEL_DUSK.fogDensity,
    tDusk
  );
  const targetHemiInt = THREE.MathUtils.lerp(
    THREE.MathUtils.lerp(ATMO_MORNING.hemiIntensity, ATMO_AFTERNOON.hemiIntensity, tAfternoon),
    ATMO_PASTEL_DUSK.hemiIntensity,
    tDusk
  );
  const targetSunInt = THREE.MathUtils.lerp(
    THREE.MathUtils.lerp(ATMO_MORNING.sunIntensity, ATMO_AFTERNOON.sunIntensity, tAfternoon),
    ATMO_PASTEL_DUSK.sunIntensity,
    tDusk
  );

  const alpha = dt > 0 ? Math.min(1, dt * 3.2) : 1.0;

  SHARED_FOG_COLOR.lerp(_tmpFog, alpha);
  SHARED_FOG_DENSITY.value = THREE.MathUtils.lerp(SHARED_FOG_DENSITY.value, targetDensity, alpha);
  SHARED_DUSK_BLEND.value = THREE.MathUtils.lerp(SHARED_DUSK_BLEND.value, tDusk, alpha);

  const skyMat = targets.skyMat ?? registeredSkyMaterial;
  if (skyMat) {
    (skyMat.uniforms.uZenith.value as THREE.Color).lerp(_tmpZenith, alpha);
    (skyMat.uniforms.uMidSky.value as THREE.Color).lerp(_tmpMid, alpha);
    (skyMat.uniforms.uHorizon.value as THREE.Color).lerp(_tmpHorizon, alpha);
    (skyMat.uniforms.uWarmSunGlow.value as THREE.Color).lerp(_tmpGlow, alpha);
    (skyMat.uniforms.uSunDir.value as THREE.Vector3).lerp(_tmpSunDir, alpha).normalize();
  }

  if (targets.scene) {
    if (targets.scene.background instanceof THREE.Color) {
      targets.scene.background.lerp(_tmpHorizon, alpha);
    }
    const fog = targets.scene.fog as THREE.FogExp2 | null;
    if (fog && 'density' in fog) {
      fog.color.copy(SHARED_FOG_COLOR);
      fog.density = SHARED_FOG_DENSITY.value;
    }
  }

  if (targets.hemiLight) {
    targets.hemiLight.color.lerp(_tmpHemiSky, alpha);
    targets.hemiLight.groundColor.lerp(_tmpHemiGround, alpha);
    targets.hemiLight.intensity = THREE.MathUtils.lerp(targets.hemiLight.intensity, targetHemiInt, alpha);
  }

  if (targets.sunLight) {
    targets.sunLight.color.lerp(_tmpSunCol, alpha);
    targets.sunLight.intensity = THREE.MathUtils.lerp(targets.sunLight.intensity, targetSunInt, alpha);
    if (targets.playerPos) {
      const anchorX = THREE.MathUtils.clamp(targets.playerPos.x, -16, 16);
      const anchorZ = targets.playerPos.z - 6.0;
      targets.sunLight.target.position.set(anchorX, 0, anchorZ);
      targets.sunLight.position.set(
        anchorX + _tmpSunDir.x * 42.0,
        Math.max(16.0, _tmpSunDir.y * 54.0),
        anchorZ + _tmpSunDir.z * 42.0
      );
      targets.sunLight.target.updateMatrixWorld();
    }
  }

  const allWaters = new Set<THREE.ShaderMaterial>(registeredWaterMaterials);
  if (targets.waterMats) {
    for (const wm of targets.waterMats) {
      if (wm) allWaters.add(wm);
    }
  }
  for (const wm of allWaters) {
    if (wm.uniforms.uShallowColor?.value instanceof THREE.Color) {
      wm.uniforms.uShallowColor.value.lerp(_tmpShallow, alpha);
    }
    if (wm.uniforms.uDeepColor?.value instanceof THREE.Color) {
      wm.uniforms.uDeepColor.value.lerp(_tmpDeep, alpha);
    }
  }
}
