import * as THREE from 'three';
import type { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { CHARACTER_ROSTER } from '../data/portfolio';
import {
  ASSET_MANIFEST,
  type CharacterCameraProfile,
  type CharacterFlightInput,
  type CharacterId,
  type RelayPromptState,
  type SoloCharacterSystemHandle,
  type SurfaceType,
  type WorldSoundscapePort,
} from './contracts';
import {
  MOUSE_DOOR_CORRIDORS,
  WORLD_OBSTACLES,
  resolveWorldCollisions,
  sampleSurfaceType,
  sampleTerrainNormal,
  sampleWalkableHeight,
} from './terrain';
import { applyWatercolorShader, attachPencilOutlines } from './shaders';

/**
 * Distinct 3rd-person camera & frustum profiles for each solo protagonist:
 *  - `boy`:   Human-scale grounded builder perspective (`dist 6.2m`, `eyeHeight 1.25m`).
 *  - `moth`:  Sweeping aerial glider vista (`dist 5.4m`, `fov 48`, climbs up to `y = 22m`).
 *  - `mouse`: True `0.37m` mouse-eye perspective (`dist 2.1m`, `groundClearance 0.17m`, `near 0.08`
 *             so wildflowers tower overhead and `0.45m` miniature mouse-doors never clip!).
 */
export const CHARACTER_CAMERA_PROFILES: Readonly<Record<CharacterId, CharacterCameraProfile>> = {
  boy: {
    dist: 6.2,
    minDist: 3.6,
    maxDist: 10.5,
    eyeHeight: 1.25,
    lookAhead: 2.25,
    groundClearance: 0.65,
    fov: 42,
    near: 0.2,
  },
  moth: {
    dist: 5.4,
    minDist: 3.0,
    maxDist: 11.5,
    eyeHeight: 0.58,
    lookAhead: 2.65,
    groundClearance: 0.45,
    fov: 48,
    near: 0.16,
  },
  mouse: {
    dist: 2.1,
    minDist: 1.2,
    maxDist: 3.8,
    eyeHeight: 0.37,
    lookAhead: 1.05,
    groundClearance: 0.17,
    fov: 46,
    near: 0.08,
  },
};

const SWITCH_DURATION = 0.75; // Smooth 0.75s parabolic camera & Brass Key relay arc
const RELAY_PROMPT_RADIUS = 3.6;

// Locomotion & flight tuning constants
const BOY_WALK_SPEED = 4.4;
const BOY_TROT_SPEED = 7.0;
const BOY_COLLISION_RADIUS = 0.42;

const MOTH_GLIDE_SPEED = 7.6; // Per #42/#43: crisp 7.6 m/s cruise glide; Shift is strictly descend-only
const MOTH_ASCEND_SPEED = 5.2;
const MOTH_DESCEND_SPEED = 5.2;
const MOTH_MAX_ALTITUDE = 22.0;
const MOTH_COLLISION_RADIUS = 0.28;

const MOUSE_SCURRY_SPEED = 5.2;
const MOUSE_DART_SPEED = 8.0;
const MOUSE_COLLISION_RADIUS = 0.20; // Enters 0.45m miniature arched mouse-doors exclusively

type InteractPoseKind = 'lever' | 'stamp' | 'bell' | 'inspect';

interface InteractAnimState {
  kind: InteractPoseKind;
  timer: number;
  duration: number;
}

interface SoloActorRuntime {
  id: CharacterId;
  root: THREE.Object3D;
  shadow: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  yaw: number;
  rollBank: number;
  pitchTilt: number;
  stridePhase: number;
  lastFootCycle: number;
  footCooldown: number;
  hasCustomPlacement: boolean;
  greetingWaveMix: number;
  interact: InteractAnimState | null;
}

/**
 * Samples Lumi's (`moth`) landing/perch support elevation across all 5 zones,
 * including terrain, bridges, the `y = +9.5m` Stargazer Cliff Orrery, and building rooftops
 * from `WORLD_OBSTACLES` when approaching from above!
 */
function sampleMothSupportFloor(x: number, z: number, currentY: number): number {
  let floorY = sampleWalkableHeight(x, z);
  for (let i = 0; i < WORLD_OBSTACLES.length; i++) {
    const obs = WORLD_OBSTACLES[i];
    const h = obs.height ?? 0;
    if (h < 3.0) continue;
    const roofRadius = obs.r * 0.84;
    const dx = x - obs.x;
    const dz = z - obs.z;
    if (dx * dx + dz * dz <= roofRadius * roofRadius) {
      const roofY = sampleWalkableHeight(obs.x, obs.z) + h * 0.86;
      if (currentY >= roofY - 0.48) {
        floorY = Math.max(floorY, roofY);
      }
    }
  }
  return floorY;
}

/**
 * Samples Pip's (`mouse`) exact ground/foundation floor height, preserving subterranean/under-arch
 * `MOUSE_DOOR_CORRIDORS` (such as `bridge-pier-mouse` at `y = -1.06m` underneath the `y = +1.84m`
 * Lakeside Stone Bridge deck so Pip never snaps up onto the overhead bridge!).
 */
function sampleMouseFloorHeight(x: number, z: number, currentY: number): number {
  for (let i = 0; i < MOUSE_DOOR_CORRIDORS.length; i++) {
    const c = MOUSE_DOOR_CORRIDORS[i];
    if (Math.abs(currentY - c.floorY) > 0.95) continue;
    if (Math.hypot(x - c.interiorX, z - c.interiorZ) <= c.interiorRadius + 0.12) {
      return c.floorY;
    }
    const abx = c.interiorX - c.doorX;
    const abz = c.interiorZ - c.doorZ;
    const len2 = abx * abx + abz * abz + 1e-8;
    const t = Math.max(0, Math.min(1, ((x - c.doorX) * abx + (z - c.doorZ) * abz) / len2));
    const d = Math.hypot(x - (c.doorX + abx * t), z - (c.doorZ + abz * t));
    if (d <= c.corridorRadius + 0.12) {
      return c.floorY;
    }
  }
  return sampleWalkableHeight(x, z);
}

function shortestAngleDiff(from: number, to: number): number {
  let diff = ((to - from + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

function easeInOutCubic(t: number): number {
  const u = THREE.MathUtils.clamp(t, 0, 1);
  return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
}

function lerpCameraProfile(
  a: CharacterCameraProfile,
  b: CharacterCameraProfile,
  t: number,
  out: CharacterCameraProfile
): CharacterCameraProfile {
  out.dist = THREE.MathUtils.lerp(a.dist, b.dist, t);
  out.minDist = THREE.MathUtils.lerp(a.minDist, b.minDist, t);
  out.maxDist = THREE.MathUtils.lerp(a.maxDist, b.maxDist, t);
  out.eyeHeight = THREE.MathUtils.lerp(a.eyeHeight, b.eyeHeight, t);
  out.lookAhead = THREE.MathUtils.lerp(a.lookAhead, b.lookAhead, t);
  out.groundClearance = THREE.MathUtils.lerp(a.groundClearance, b.groundClearance, t);
  out.fov = THREE.MathUtils.lerp(a.fov, b.fov, t);
  out.near = THREE.MathUtils.lerp(a.near, b.near, t);
  return out;
}

function createSoftContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  grad.addColorStop(0.0, 'rgba(46, 36, 30, 0.44)');
  grad.addColorStop(0.55, 'rgba(54, 44, 38, 0.20)');
  grad.addColorStop(1.0, 'rgba(54, 44, 38, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function createWarmGlintTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
  grad.addColorStop(0.0, 'rgba(255, 250, 224, 0.96)');
  grad.addColorStop(0.36, 'rgba(255, 218, 128, 0.58)');
  grad.addColorStop(1.0, 'rgba(255, 198, 96, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function mergeIndexedParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let totalVerts = 0;
  let totalIndices = 0;
  const normalized = parts.map((g) => (g.index ? g : g.toNonIndexed()));

  for (const g of normalized) {
    totalVerts += g.attributes.position.count;
    totalIndices += g.index ? g.index.count : g.attributes.position.count;
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const indices = new Uint16Array(totalIndices);

  let vOffset = 0;
  let iOffset = 0;

  for (const g of normalized) {
    const posAttr = g.attributes.position;
    if (!g.attributes.normal) g.computeVertexNormals();
    const normAttr = g.attributes.normal;

    for (let i = 0; i < posAttr.count; i++) {
      positions[(vOffset + i) * 3 + 0] = posAttr.getX(i);
      positions[(vOffset + i) * 3 + 1] = posAttr.getY(i);
      positions[(vOffset + i) * 3 + 2] = posAttr.getZ(i);
      normals[(vOffset + i) * 3 + 0] = normAttr.getX(i);
      normals[(vOffset + i) * 3 + 1] = normAttr.getY(i);
      normals[(vOffset + i) * 3 + 2] = normAttr.getZ(i);
    }

    if (g.index) {
      for (let i = 0; i < g.index.count; i++) {
        indices[iOffset + i] = g.index.getX(i) + vOffset;
      }
      iOffset += g.index.count;
    } else {
      for (let i = 0; i < posAttr.count; i++) {
        indices[iOffset + i] = vOffset + i;
      }
      iOffset += posAttr.count;
    }
    vOffset += posAttr.count;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setIndex(new THREE.BufferAttribute(indices, 1));
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Single-draw-call sculpted Brass Relay Key + warm golden aura sprite
 * for the Idea 1 + Idea 2 Pass-the-Key Relay handoff & 0.75s switch arc!
 */
function createBrassRelayKeyProp(
  paperTex: THREE.Texture | null,
  glintTex: THREE.Texture
): { group: THREE.Group; mesh: THREE.Mesh; halo: THREE.Sprite } {
  const group = new THREE.Group();
  group.name = 'BrassRelayKey';

  const bow = new THREE.TorusGeometry(0.055, 0.014, 8, 18);
  bow.translate(0, 0, -0.065);

  const collar = new THREE.CylinderGeometry(0.017, 0.017, 0.018, 10);
  collar.rotateX(Math.PI / 2);
  collar.translate(0, 0, -0.008);

  const shaft = new THREE.CylinderGeometry(0.010, 0.010, 0.125, 10);
  shaft.rotateX(Math.PI / 2);
  shaft.translate(0, 0, 0.055);

  const bitA = new THREE.BoxGeometry(0.012, 0.036, 0.022);
  bitA.translate(0, -0.020, 0.095);

  const bitB = new THREE.BoxGeometry(0.012, 0.024, 0.014);
  bitB.translate(0, -0.014, 0.068);

  const keyGeom = mergeIndexedParts([bow, collar, shaft, bitA, bitB]);
  const brassMat = applyWatercolorShader(
    new THREE.MeshLambertMaterial({ color: '#F2C14E' }),
    paperTex,
    { warmEmissiveBoost: 0.24 }
  );

  const mesh = new THREE.Mesh(keyGeom, brassMat);
  mesh.userData.skipOutline = true;
  mesh.castShadow = false;
  group.add(mesh);

  const haloMat = new THREE.SpriteMaterial({
    map: glintTex,
    transparent: true,
    opacity: 0.65,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const halo = new THREE.Sprite(haloMat);
  halo.scale.setScalar(0.34);
  group.add(halo);

  return { group, mesh, halo };
}

function styleCharacterGLB(
  root: THREE.Object3D,
  paperTex: THREE.Texture | null,
  outlineThickness: number
): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const oldMat = mesh.material as THREE.MeshStandardMaterial;
    const map = oldMat?.map ?? null;
    if (map) {
      map.colorSpace = THREE.SRGBColorSpace;
      map.anisotropy = 4;
    }
    mesh.material = applyWatercolorShader(
      new THREE.MeshLambertMaterial({
        map,
        side: oldMat?.side ?? THREE.FrontSide,
      }),
      paperTex,
      { pigmentBleed: 0.12, paperStrength: 0.06 }
    );
  });
  attachPencilOutlines(root, outlineThickness);
}

/**
 * Loads all 3 sculpted watercolor protagonists (`boy`, `moth`, `mouse`) and enforces the
 * Strict Solo Active Character Rule: ONLY ONE character moves at a time while the other two
 * rest at scenic relay perches with warm idle breathing, player look-tracking, waving,
 * and Pass-the-Key Relay handoffs.
 */
export async function loadSoloCharacters(
  loader: GLTFLoader,
  paperTex: THREE.Texture | null
): Promise<SoloCharacterSystemHandle> {
  const [nikoGltf, pipGltf, lumiGltf] = await Promise.all([
    loader.loadAsync(ASSET_MANIFEST.characters.boy),
    loader.loadAsync(ASSET_MANIFEST.characters.mouse),
    loader.loadAsync(ASSET_MANIFEST.characters.moth),
  ]);

  const group = new THREE.Group();
  group.name = 'SoloCharacters';

  const nikoRoot = nikoGltf.scene;
  const pipRoot = pipGltf.scene;
  const lumiRoot = lumiGltf.scene;

  styleCharacterGLB(nikoRoot, paperTex, 0.0068);
  styleCharacterGLB(pipRoot, paperTex, 0.0050);
  styleCharacterGLB(lumiRoot, paperTex, 0.0052);

  group.add(nikoRoot, pipRoot, lumiRoot);

  // Soft oval ground contact shadows under each companion (skipOutline, no shadow casting)
  const shadowTex = createSoftContactShadowTexture();
  const makeShadow = (rx: number, rz: number) => {
    const g = new THREE.PlaneGeometry(rx * 2, rz * 2);
    g.rotateX(-Math.PI / 2);
    const m = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    const mesh = new THREE.Mesh(g, m);
    mesh.userData.skipOutline = true;
    mesh.renderOrder = 1;
    group.add(mesh);
    return mesh;
  };
  const nikoShadow = makeShadow(0.36, 0.32);
  const pipShadow = makeShadow(0.23, 0.21);
  const lumiShadow = makeShadow(0.24, 0.22);

  // Single warm amber lantern-key PointLight (conserves Three.js fragment light loop budget!)
  const lumiLanternLight = new THREE.PointLight('#FFB958', 1.12, 6.2, 1.55);
  lumiLanternLight.position.set(0, 0.24, 0.18);
  lumiRoot.add(lumiLanternLight);

  // Shared warm glint texture for Pip's brass monocle & the Relay Key aura
  const glintTex = createWarmGlintTexture();
  const glintMat = new THREE.SpriteMaterial({
    map: glintTex,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const pipMonocleGlint = new THREE.Sprite(glintMat);
  pipMonocleGlint.scale.setScalar(0.17);

  const relayKey = createBrassRelayKeyProp(paperTex, glintTex);
  group.add(relayKey.group);

  // Cache articulated child pivot nodes for Boy (`niko.glb`)
  const nTorso = nikoRoot.getObjectByName('Torso');
  const nHead = nikoRoot.getObjectByName('Head');
  const nBackpack = nikoRoot.getObjectByName('Backpack');
  const nArmL = nikoRoot.getObjectByName('ArmL');
  const nArmR = nikoRoot.getObjectByName('ArmR');
  const nLegL = nikoRoot.getObjectByName('LegL');
  const nLegR = nikoRoot.getObjectByName('LegR');
  const nTorsoBaseY = nTorso ? nTorso.position.y : 0.4;

  // Cache articulated child pivot nodes for Mouse (`pip.glb`)
  const pBody = pipRoot.getObjectByName('Body');
  const pHead = pipRoot.getObjectByName('Head');
  const pEarL = pipRoot.getObjectByName('EarL');
  const pEarR = pipRoot.getObjectByName('EarR');
  const pTail = pipRoot.getObjectByName('Tail');
  const pKeyStone = pipRoot.getObjectByName('KeyStone');
  const pBodyBaseY = pBody ? pBody.position.y : 0.04;
  if (pHead) {
    pipMonocleGlint.position.set(-0.05, 0.08, 0.11);
    pHead.add(pipMonocleGlint);
  }

  // Cache articulated child pivot nodes for Moth (`lumi.glb`)
  const lBody = lumiRoot.getObjectByName('Body');
  const lHead = lumiRoot.getObjectByName('Head');
  const lAntL = lumiRoot.getObjectByName('AntennaL');
  const lAntR = lumiRoot.getObjectByName('AntennaR');
  const lWingL = lumiRoot.getObjectByName('WingL');
  const lWingR = lumiRoot.getObjectByName('WingR');
  const lKeyLantern = lumiRoot.getObjectByName('KeyLantern');
  const lBodyBaseY = lBody ? lBody.position.y : 0.14;

  // Initial scenic home perches from CHARACTER_ROSTER
  const boyHome = CHARACTER_ROSTER.boy.homePerch;
  const mothHome = CHARACTER_ROSTER.moth.homePerch;
  const mouseHome = CHARACTER_ROSTER.mouse.homePerch;

  const boyStartY = sampleWalkableHeight(boyHome[0], boyHome[2]);
  const mothFloorY = sampleWalkableHeight(mothHome[0], mothHome[2]);
  const mothStartY = Math.max(mothHome[1], mothFloorY + 1.35);
  const mouseStartY = sampleWalkableHeight(mouseHome[0], mouseHome[2]);

  const actors: Record<CharacterId, SoloActorRuntime> = {
    boy: {
      id: 'boy',
      root: nikoRoot,
      shadow: nikoShadow,
      pos: new THREE.Vector3(boyHome[0], boyStartY, boyHome[2]),
      vel: new THREE.Vector3(),
      yaw: Math.PI, // Facing north (-Z) toward "The Winding Village" signboard & workshops
      rollBank: 0,
      pitchTilt: 0,
      stridePhase: 0,
      lastFootCycle: 0,
      footCooldown: 0,
      hasCustomPlacement: false,
      greetingWaveMix: 0,
      interact: null,
    },
    moth: {
      id: 'moth',
      root: lumiRoot,
      shadow: lumiShadow,
      pos: new THREE.Vector3(mothHome[0], mothStartY, mothHome[2]),
      vel: new THREE.Vector3(),
      yaw: -0.35, // Facing south-west toward approaching trail at Pattern Garden River Arch
      rollBank: 0,
      pitchTilt: 0,
      stridePhase: 0,
      lastFootCycle: 0,
      footCooldown: 0,
      hasCustomPlacement: false,
      greetingWaveMix: 0,
      interact: null,
    },
    mouse: {
      id: 'mouse',
      root: pipRoot,
      shadow: pipShadow,
      pos: new THREE.Vector3(mouseHome[0], mouseStartY, mouseHome[2]),
      vel: new THREE.Vector3(),
      yaw: 0.45, // Facing south-east toward approaching workshop lane
      rollBank: 0,
      pitchTilt: 0,
      stridePhase: 0,
      lastFootCycle: 0,
      footCooldown: 0,
      hasCustomPlacement: false,
      greetingWaveMix: 0,
      interact: null,
    },
  };

  // Moth-specific flight state
  let mothHoverAnchorY = mothStartY;
  let mothPerched = false;
  let pendingFlightAudioSilence = false;

  // Pip-specific clue monocle chime cooldown
  let pipChimeCooldown = 0;
  let pipWasPeering = false;
  let pipAtBridgeRelay = false;

  // Solo active character & 0.75s switch transition state
  let activeId: CharacterId = 'boy';
  let walkTarget: THREE.Vector3 | null = null;
  let nearbyRelayPrompt: RelayPromptState | null = null;
  let lastSoundscape: WorldSoundscapePort | null = null;

  let switchProgress = 1.0;
  const switchFromPos = actors.boy.pos.clone();
  let switchFromYaw = actors.boy.yaw;
  const switchFromProfile: CharacterCameraProfile = { ...CHARACTER_CAMERA_PROFILES.boy };
  const blendedProfile: CharacterCameraProfile = { ...CHARACTER_CAMERA_PROFILES.boy };
  const switchKeyFromWorld = new THREE.Vector3();

  // Reusable scratch vectors to avoid per-frame GC allocations
  const upVec = new THREE.Vector3(0, 1, 0);
  const tmpNormal = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const tmpKeyAnchor = new THREE.Vector3();
  const tmpKeyDest = new THREE.Vector3();

  const syncRootTransform = (actor: SoloActorRuntime) => {
    actor.root.position.copy(actor.pos);
    actor.root.rotation.order = 'YXZ';
    actor.root.rotation.set(actor.pitchTilt, actor.yaw, actor.rollBank);
  };

  syncRootTransform(actors.boy);
  syncRootTransform(actors.moth);
  syncRootTransform(actors.mouse);

  const getKeyHoldWorldPos = (id: CharacterId, out: THREE.Vector3): THREE.Vector3 => {
    const a = actors[id];
    const sinY = Math.sin(a.yaw);
    const cosY = Math.cos(a.yaw);
    if (id === 'boy') {
      return out.set(a.pos.x - cosY * 0.16 + sinY * 0.22, a.pos.y + 0.56, a.pos.z + sinY * 0.16 + cosY * 0.22);
    }
    if (id === 'moth') {
      return out.set(a.pos.x + sinY * 0.15, a.pos.y + 0.24, a.pos.z + cosY * 0.15);
    }
    return out.set(a.pos.x + sinY * 0.13, a.pos.y + 0.17, a.pos.z + cosY * 0.13);
  };

  const placeShadow = (
    shadow: THREE.Mesh,
    x: number,
    z: number,
    charY: number,
    groundRefY: number,
    baseScale = 1.0
  ) => {
    const heightAboveGround = Math.max(0, charY - groundRefY);
    shadow.position.set(x, groundRefY + 0.022, z);
    sampleTerrainNormal(x, z, tmpNormal);
    tmpQuat.setFromUnitVectors(upVec, tmpNormal);
    shadow.quaternion.copy(tmpQuat);
    shadow.rotateX(-Math.PI / 2);
    const fade = THREE.MathUtils.clamp(1.0 - heightAboveGround * 0.065, 0.16, 1.0);
    const spread = 1.0 + Math.min(0.65, heightAboveGround * 0.04);
    shadow.scale.setScalar(baseScale * spread);
    (shadow.material as THREE.MeshBasicMaterial).opacity = fade * 0.92;
  };

  const computeBlendedPosition = (out: THREE.Vector3): THREE.Vector3 => {
    const targetPos = actors[activeId].pos;
    if (switchProgress >= 1.0) {
      return out.copy(targetPos);
    }
    const ease = easeInOutCubic(switchProgress);
    out.lerpVectors(switchFromPos, targetPos, ease);
    const horizDist = Math.hypot(targetPos.x - switchFromPos.x, targetPos.z - switchFromPos.z);
    const arcLift = THREE.MathUtils.clamp(horizDist * 0.14, 0.30, 6.2) * 4.0 * switchProgress * (1.0 - switchProgress);
    out.y += arcLift;
    return out;
  };

  const computeBlendedYaw = (): number => {
    const targetYaw = actors[activeId].yaw;
    if (switchProgress >= 1.0) return targetYaw;
    const ease = easeInOutCubic(switchProgress);
    return switchFromYaw + shortestAngleDiff(switchFromYaw, targetYaw) * ease;
  };

  const computeBlendedProfile = (): CharacterCameraProfile => {
    const targetProfile = CHARACTER_CAMERA_PROFILES[activeId];
    if (switchProgress >= 1.0) return targetProfile;
    const ease = easeInOutCubic(switchProgress);
    return lerpCameraProfile(switchFromProfile, targetProfile, ease, blendedProfile);
  };

  const performCharacterSwitch = (
    nextId: CharacterId,
    options?: { summonPos?: THREE.Vector3; summonYaw?: number; instant?: boolean },
    viaRelay = false
  ) => {
    const targetActor = actors[nextId];

    if (options?.summonPos) {
      const sp = options.summonPos;
      if (nextId === 'moth') {
        const floorY = sampleWalkableHeight(sp.x, sp.z);
        const flyY = Math.max(sp.y, floorY + 1.35);
        targetActor.pos.set(sp.x, flyY, sp.z);
        mothHoverAnchorY = flyY;
        mothPerched = false;
      } else if (nextId === 'mouse') {
        const floorY = sampleMouseFloorHeight(sp.x, sp.z, sp.y);
        const groundSnapY = Math.abs(sp.y) < 0.001 ? floorY : sp.y;
        targetActor.pos.set(sp.x, groundSnapY, sp.z);
      } else {
        const floorY = sampleWalkableHeight(sp.x, sp.z);
        const groundSnapY = Math.abs(sp.y) < 0.001 ? floorY : sp.y;
        targetActor.pos.set(sp.x, groundSnapY, sp.z);
      }
      if (options.summonYaw !== undefined) {
        targetActor.yaw = options.summonYaw;
      }
      targetActor.vel.set(0, 0, 0);
      targetActor.hasCustomPlacement = true;
      syncRootTransform(targetActor);
    }

    if (nextId === activeId) {
      walkTarget = null;
      if (options?.instant) switchProgress = 1.0;
      return;
    }

    // Capture smooth departure state from current blended camera focus
    computeBlendedPosition(switchFromPos);
    switchFromYaw = computeBlendedYaw();
    const curProf = computeBlendedProfile();
    Object.assign(switchFromProfile, curProf);
    getKeyHoldWorldPos(activeId, switchKeyFromWorld);

    // Cleanly park outgoing character right where they stand (ZERO pack-following!)
    const prevActor = actors[activeId];
    prevActor.vel.set(0, 0, 0);
    prevActor.interact = { kind: 'inspect', timer: 0, duration: 0.62 };
    if (activeId === 'moth') {
      pendingFlightAudioSilence = true;
    }

    activeId = nextId;
    targetActor.hasCustomPlacement = true;
    targetActor.vel.set(0, 0, 0);
    targetActor.interact = { kind: 'inspect', timer: 0, duration: 0.65 };
    walkTarget = null;
    nearbyRelayPrompt = null;

    if (nextId === 'moth') {
      const floorY = sampleMothSupportFloor(targetActor.pos.x, targetActor.pos.z, targetActor.pos.y);
      if (targetActor.pos.y < floorY + 0.55) {
        targetActor.pos.y = floorY + 1.25;
      }
      mothHoverAnchorY = targetActor.pos.y;
      mothPerched = false;
      lastSoundscape?.playLumiFlutter();
    } else if (nextId === 'mouse') {
      lastSoundscape?.playPipMonocleChime();
    }

    if (viaRelay) {
      lastSoundscape?.playMechanismCue('relay-key-pass');
    }
    lastSoundscape?.playCharacterSwitch?.(nextId);

    switchProgress = options?.instant ? 1.0 : 0.0;
  };

  return {
    group,

    getActiveCharacter() {
      return activeId;
    },

    setActiveCharacter(id, options) {
      performCharacterSwitch(id, options, false);
    },

    getActivePosition(out = new THREE.Vector3()) {
      return computeBlendedPosition(out);
    },

    getActiveYaw() {
      return computeBlendedYaw();
    },

    getCameraProfile(id?: CharacterId) {
      if (id !== undefined) {
        return CHARACTER_CAMERA_PROFILES[id];
      }
      return computeBlendedProfile();
    },

    isTransitioningSwitch() {
      return switchProgress < 1.0;
    },

    setWalkTarget(target: THREE.Vector3 | null) {
      walkTarget = target ? target.clone() : null;
    },

    triggerInteractPose(kind: InteractPoseKind = 'lever') {
      const dur = kind === 'bell' ? 0.78 : kind === 'lever' ? 0.70 : 0.58;
      actors[activeId].interact = { kind, timer: 0, duration: dur };
    },

    getNearbyRelayPrompt() {
      return nearbyRelayPrompt;
    },

    triggerRelayPassIfNear() {
      if (!nearbyRelayPrompt || switchProgress < 1.0) return null;
      const nextId = nearbyRelayPrompt.targetCharacter;
      performCharacterSwitch(nextId, { instant: false }, true);
      return nextId;
    },

    setPositionAndYaw(pos: THREE.Vector3, yaw: number, id?: CharacterId) {
      const targetId = id ?? activeId;
      const actor = actors[targetId];
      actor.pos.copy(pos);
      if (targetId === 'moth') {
        const floorY = sampleMothSupportFloor(pos.x, pos.z, pos.y);
        if (actor.pos.y < floorY + 0.15) {
          actor.pos.y = floorY + 1.25;
        }
        mothHoverAnchorY = actor.pos.y;
        mothPerched = false;
      }
      actor.yaw = yaw;
      actor.vel.set(0, 0, 0);
      actor.hasCustomPlacement = true;
      syncRootTransform(actor);
      if (targetId === activeId) {
        walkTarget = null;
        switchProgress = 1.0;
      }
    },

    update(
      dt: number,
      time: number,
      input: CharacterFlightInput,
      nearestSpotPos: THREE.Vector3 | null,
      soundscape: WorldSoundscapePort
    ) {
      lastSoundscape = soundscape;

      if (pendingFlightAudioSilence && activeId !== 'moth') {
        soundscape.updateFlightAudio?.(0, 0, false);
        pendingFlightAudioSilence = false;
      }

      // Advance 0.75s smooth parabolic switch arc
      if (switchProgress < 1.0) {
        switchProgress = Math.min(1.0, switchProgress + dt / SWITCH_DURATION);
      }

      // Scenic lakeside relay placement for Pip if player hasn't manually piloted Mouse yet:
      // Keeps Pip waiting at Workshop Mouse-Arch [-4.8, -36.5] in Creation, and ahead on the dry
      // South-East Lakeside Bridge Pier approach [2.55, -149.8] when exploring Connect (>65m off-camera!)
      const activeActor = actors[activeId];
      if (activeId !== 'mouse' && !actors.mouse.hasCustomPlacement) {
        if (!pipAtBridgeRelay && activeActor.pos.z < -136.0) {
          const bridgeApproachY = sampleWalkableHeight(2.55, -149.8);
          actors.mouse.pos.set(2.55, bridgeApproachY, -149.8);
          actors.mouse.yaw = -0.45;
          pipAtBridgeRelay = true;
          syncRootTransform(actors.mouse);
        } else if (pipAtBridgeRelay && activeActor.pos.z > -76.0) {
          const workshopY = sampleWalkableHeight(mouseHome[0], mouseHome[2]);
          actors.mouse.pos.set(mouseHome[0], workshopY, mouseHome[2]);
          actors.mouse.yaw = 0.45;
          pipAtBridgeRelay = false;
          syncRootTransform(actors.mouse);
        }
      }

      // Resolve steering wish for ONLY the active character (manual input cancels click-to-walk)
      let steerX = input.moveDir.x;
      let steerZ = input.moveDir.y;
      const manualLen = Math.hypot(steerX, steerZ);
      const hasVerticalCmd = activeId === 'moth' && Math.abs(input.vertical) > 0.05;

      if (manualLen > 0.04 || hasVerticalCmd) {
        walkTarget = null;
        if (manualLen > 1e-4) {
          const clampMag = Math.min(1.0, manualLen);
          steerX = (steerX / manualLen) * clampMag;
          steerZ = (steerZ / manualLen) * clampMag;
        }
      } else if (walkTarget) {
        const dx = walkTarget.x - activeActor.pos.x;
        const dz = walkTarget.z - activeActor.pos.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 0.30) {
          walkTarget = null;
        } else {
          steerX = dx / dist;
          steerZ = dz / dist;
        }
      }

      // =======================================================================
      // 1. UPDATE ACTIVE SOLO CHARACTER LOCOMOTION / 3D FLIGHT
      // =======================================================================
      if (activeId === 'boy') {
        const boy = actors.boy;
        const maxSpeed = input.brisk ? BOY_TROT_SPEED : BOY_WALK_SPEED;
        const targetVx = steerX * maxSpeed;
        const targetVz = steerZ * maxSpeed;
        const accel = Math.hypot(steerX, steerZ) > 0.02 ? 15.0 : 19.5;
        boy.vel.x += (targetVx - boy.vel.x) * Math.min(1, accel * dt);
        boy.vel.z += (targetVz - boy.vel.z) * Math.min(1, accel * dt);

        const speed = Math.hypot(boy.vel.x, boy.vel.z);
        if (speed > 0.03) {
          boy.pos.x += boy.vel.x * dt;
          boy.pos.z += boy.vel.z * dt;
          resolveWorldCollisions(boy.pos, BOY_COLLISION_RADIUS, 'boy', boy.pos.y);
          boy.hasCustomPlacement = true;
        }
        boy.pos.y = sampleWalkableHeight(boy.pos.x, boy.pos.z);

        let targetBank = 0;
        if (speed > 0.14) {
          const wantYaw = Math.atan2(boy.vel.x, boy.vel.z);
          const diff = shortestAngleDiff(boy.yaw, wantYaw);
          boy.yaw += diff * Math.min(1, 12.0 * dt);
          targetBank = THREE.MathUtils.clamp(-diff * 0.20, -0.13, 0.13);
        }
        boy.rollBank += (targetBank - boy.rollBank) * Math.min(1, 10.0 * dt);
        boy.pitchTilt = 0;
      } else if (activeId === 'moth') {
        // MODE 2 — Lumi (`moth`): Genuine 3D flight up to y = 22m, Shift/C/F descend-only (#42)
        const moth = actors.moth;
        const targetVx = steerX * MOTH_GLIDE_SPEED;
        const targetVz = steerZ * MOTH_GLIDE_SPEED;
        const horizRate = Math.hypot(steerX, steerZ) > 0.02 ? 10.2 : 6.8;
        moth.vel.x += (targetVx - moth.vel.x) * Math.min(1, horizRate * dt);
        moth.vel.z += (targetVz - moth.vel.z) * Math.min(1, horizRate * dt);

        const vertCmd = THREE.MathUtils.clamp(input.vertical, -1, 1);
        if (vertCmd > 0.05) {
          if (mothPerched) {
            mothPerched = false;
            soundscape.playLumiFlutter();
          }
          const ceilingEase = THREE.MathUtils.clamp((MOTH_MAX_ALTITUDE - mothHoverAnchorY) / 2.2, 0.0, 1.0);
          const wantVy = vertCmd * MOTH_ASCEND_SPEED * ceilingEase;
          moth.vel.y += (wantVy - moth.vel.y) * Math.min(1, 8.8 * dt);
        } else if (vertCmd < -0.05) {
          const wantVy = vertCmd * MOTH_DESCEND_SPEED;
          moth.vel.y += (wantVy - moth.vel.y) * Math.min(1, 9.2 * dt);
        } else {
          // Smooth vertical air-cushion settle into auto-hover
          moth.vel.y += (0 - moth.vel.y) * Math.min(1, 8.4 * dt);
        }

        const horizSpeed = Math.hypot(moth.vel.x, moth.vel.z);
        if (horizSpeed > 0.02 || Math.abs(moth.vel.y) > 0.02) {
          moth.pos.x += moth.vel.x * dt;
          moth.pos.z += moth.vel.z * dt;
          mothHoverAnchorY += moth.vel.y * dt;
          moth.hasCustomPlacement = true;
        }

        // Height-aware 3D collision: enforces Stargazer Cliff wall below topY - 2.2m (requiring
        // true ascent!) while flying cleanly over streams, lakes, gates & rooftops when above them!
        resolveWorldCollisions(moth.pos, MOTH_COLLISION_RADIUS, 'moth', mothHoverAnchorY);

        const supportFloorY = sampleMothSupportFloor(moth.pos.x, moth.pos.z, mothHoverAnchorY);
        const groundY = sampleWalkableHeight(moth.pos.x, moth.pos.z);

        // Rooftop / Stargazer Cliff landing & auto-hover floor protection
        if (vertCmd < -0.05 && mothHoverAnchorY <= supportFloorY + 0.14) {
          if (horizSpeed < 2.2) {
            mothPerched = true;
            mothHoverAnchorY = supportFloorY + 0.03;
            moth.vel.y = 0;
          } else {
            // Skim gracefully just above water/meadow when gliding fast horizontally
            mothPerched = false;
            mothHoverAnchorY = Math.max(mothHoverAnchorY, supportFloorY + 0.42);
            moth.vel.y = Math.max(0, moth.vel.y);
          }
        } else if (mothPerched) {
          // Lift gracefully back into hover if gliding off a roof/cliff edge or accelerating
          if (supportFloorY < mothHoverAnchorY - 0.48 || horizSpeed > 2.6) {
            mothPerched = false;
            mothHoverAnchorY = Math.max(mothHoverAnchorY, supportFloorY + 0.65);
          } else {
            mothHoverAnchorY = supportFloorY + 0.03;
          }
        } else {
          const minHoverY = supportFloorY + 0.62;
          if (mothHoverAnchorY < minHoverY) {
            mothHoverAnchorY += (minHoverY - mothHoverAnchorY) * Math.min(1, 9.5 * dt);
            if (moth.vel.y < 0) moth.vel.y = 0;
          }
        }

        mothHoverAnchorY = Math.min(MOTH_MAX_ALTITUDE, mothHoverAnchorY);
        const hoverBob = mothPerched ? 0 : Math.sin(time * Math.PI * 2 * 0.88) * 0.095;
        moth.pos.y = mothHoverAnchorY + hoverBob;

        // Expressive 3D banking roll into turns + climb/swoop pitch!
        let targetRoll = 0;
        if (horizSpeed > 0.12) {
          const wantYaw = Math.atan2(moth.vel.x, moth.vel.z);
          const diff = shortestAngleDiff(moth.yaw, wantYaw);
          moth.yaw += diff * Math.min(1, 9.2 * dt);
          targetRoll = THREE.MathUtils.clamp(-diff * 0.34, -0.36, 0.36);
        }
        const targetPitch = THREE.MathUtils.clamp(
          horizSpeed * 0.026 - moth.vel.y * 0.045,
          -0.24,
          0.28
        );
        moth.rollBank += (targetRoll - moth.rollBank) * Math.min(1, 8.5 * dt);
        moth.pitchTilt += (targetPitch - moth.pitchTilt) * Math.min(1, 8.5 * dt);

        const speed3D = Math.hypot(horizSpeed, moth.vel.y);
        soundscape.updateFlightAudio?.(Math.max(0, moth.pos.y - groundY), speed3D, true);
      } else {
        // MODE 3 — Pip (`mouse`): Snappy scurry/dart + tiny 0.20m collision hull for 0.45m mouse-doors!
        const mouse = actors.mouse;
        const maxSpeed = input.brisk ? MOUSE_DART_SPEED : MOUSE_SCURRY_SPEED;
        const targetVx = steerX * maxSpeed;
        const targetVz = steerZ * maxSpeed;
        const accel = Math.hypot(steerX, steerZ) > 0.02 ? 24.0 : 28.0;
        mouse.vel.x += (targetVx - mouse.vel.x) * Math.min(1, accel * dt);
        mouse.vel.z += (targetVz - mouse.vel.z) * Math.min(1, accel * dt);

        const speed = Math.hypot(mouse.vel.x, mouse.vel.z);
        if (speed > 0.03) {
          mouse.pos.x += mouse.vel.x * dt;
          mouse.pos.z += mouse.vel.z * dt;
          resolveWorldCollisions(mouse.pos, MOUSE_COLLISION_RADIUS, 'mouse', mouse.pos.y);
          mouse.hasCustomPlacement = true;
        }

        const speedNorm = THREE.MathUtils.clamp(speed / MOUSE_SCURRY_SPEED, 0, 1.55);
        if (speedNorm > 0.06) {
          mouse.stridePhase += dt * (15.5 + speedNorm * 6.5);
        } else {
          mouse.stridePhase += dt * 2.0;
        }
        const hopY = speed > 0.22 ? Math.abs(Math.sin(mouse.stridePhase)) * 0.048 * Math.min(1.25, speedNorm) : 0;
        const mouseFloorY = sampleMouseFloorHeight(mouse.pos.x, mouse.pos.z, mouse.pos.y);
        mouse.pos.y = mouseFloorY + hopY;

        let targetBank = 0;
        if (speed > 0.12) {
          const wantYaw = Math.atan2(mouse.vel.x, mouse.vel.z);
          const diff = shortestAngleDiff(mouse.yaw, wantYaw);
          mouse.yaw += diff * Math.min(1, 18.0 * dt);
          targetBank = THREE.MathUtils.clamp(-diff * 0.22, -0.16, 0.16);
        }
        mouse.rollBank += (targetBank - mouse.rollBank) * Math.min(1, 14.0 * dt);
        mouse.pitchTilt = 0;
      }

      // =======================================================================
      // 2. STATIONED COMPANION IDLE ANCHORING & PASS-THE-KEY RELAY DETECTION
      // =======================================================================
      let bestRelayId: CharacterId | null = null;
      let bestRelayDist = RELAY_PROMPT_RADIUS;

      const allIds: readonly CharacterId[] = ['boy', 'moth', 'mouse'];
      for (let i = 0; i < allIds.length; i++) {
        const cid = allIds[i];
        const actor = actors[cid];

        // Advance any active physical reach/stamp/bell/handoff gesture
        if (actor.interact) {
          actor.interact.timer += dt;
          if (actor.interact.timer >= actor.interact.duration) {
            actor.interact = null;
          }
        }

        if (cid === activeId) {
          actor.greetingWaveMix = Math.max(0, actor.greetingWaveMix - dt * 5.0);
          continue;
        }

        // Stationed companion stays firmly at their perch (NEVER follows in a pack!)
        if (cid === 'moth') {
          const floorY = sampleMothSupportFloor(actor.pos.x, actor.pos.z, mothHoverAnchorY);
          const idleHoverBase = mothPerched ? floorY + 0.03 : Math.max(mothHoverAnchorY, floorY + 1.15);
          const idleBob = mothPerched ? 0 : Math.sin(time * 2.15 + 0.7) * 0.10;
          actor.pos.y = idleHoverBase + idleBob;
          actor.rollBank *= Math.max(0, 1 - 6.0 * dt);
          actor.pitchTilt *= Math.max(0, 1 - 6.0 * dt);
        } else if (cid === 'mouse') {
          actor.pos.y = sampleMouseFloorHeight(actor.pos.x, actor.pos.z, actor.pos.y);
          actor.rollBank *= Math.max(0, 1 - 8.0 * dt);
          actor.pitchTilt = 0;
        } else {
          actor.pos.y = sampleWalkableHeight(actor.pos.x, actor.pos.z);
          actor.rollBank *= Math.max(0, 1 - 8.0 * dt);
          actor.pitchTilt = 0;
        }

        // Check proximity to active player for warm turn-to-greet, waving & Pass-the-Key Relay!
        const dx = activeActor.pos.x - actor.pos.x;
        const dz = activeActor.pos.z - actor.pos.z;
        const dy = activeActor.pos.y - actor.pos.y;
        const horizDist = Math.hypot(dx, dz);
        const dist3D = Math.hypot(horizDist, dy * 0.65);

        if (horizDist < 7.8) {
          const faceYaw = Math.atan2(dx, dz);
          actor.yaw += shortestAngleDiff(actor.yaw, faceYaw) * Math.min(1, 5.2 * dt);
        }

        const wantWave = horizDist < 5.6 ? 1.0 : 0.0;
        actor.greetingWaveMix += (wantWave - actor.greetingWaveMix) * Math.min(1, 5.5 * dt);

        if (switchProgress >= 1.0 && dist3D < bestRelayDist) {
          bestRelayDist = dist3D;
          bestRelayId = cid;
        }
      }

      if (bestRelayId) {
        const desc = CHARACTER_ROSTER[bestRelayId];
        nearbyRelayPrompt = {
          targetCharacter: bestRelayId,
          characterName: desc.name,
          label: `Pass Brass Key to ${desc.shortName} · ${desc.modeBadge}`,
          distance: bestRelayDist,
        };
      } else {
        nearbyRelayPrompt = null;
      }

      // =======================================================================
      // 3. ARTICULATED SKELETAL KINEMATICS FOR ALL 3 PROTAGONISTS
      // =======================================================================

      // --- A. BOY (`niko.glb`) Kinematics ---
      {
        const boy = actors.boy;
        const isBoyActive = activeId === 'boy';
        const boySpeed = isBoyActive ? Math.hypot(boy.vel.x, boy.vel.z) : 0;
        const speedNorm = THREE.MathUtils.clamp(boySpeed / BOY_WALK_SPEED, 0, 1.5);

        if (isBoyActive && speedNorm > 0.06) {
          boy.stridePhase += dt * (7.8 + speedNorm * 3.8);
          const halfCycle = Math.floor(boy.stridePhase / Math.PI);
          if (halfCycle !== boy.lastFootCycle) {
            boy.lastFootCycle = halfCycle;
            const surf: SurfaceType = sampleSurfaceType(boy.pos.x, boy.pos.z);
            soundscape.playFootstep(surf, input.brisk, 'boy');
          }
        } else {
          boy.stridePhase += dt * 1.5;
        }

        const stride = isBoyActive ? Math.sin(boy.stridePhase) * 0.58 * Math.min(1.2, speedNorm) : 0;
        const bounce = isBoyActive ? Math.abs(Math.sin(boy.stridePhase)) * 0.036 * Math.min(1.25, speedNorm) : 0;
        const breath = Math.sin(time * 2.1) * 0.009;

        // Crouch / lever-reach / stamp / bell-pull overlay
        let crouchDip = 0;
        let torsoPitch = speedNorm * 0.075;
        let armLReach = -stride * 0.78;
        let armRReach = stride * 0.65 - 0.18;
        let armLWaveZ = 0;

        if (boy.interact) {
          const p = Math.sin((boy.interact.timer / boy.interact.duration) * Math.PI);
          if (boy.interact.kind === 'lever') {
            crouchDip = -0.075 * p;
            torsoPitch += 0.26 * p;
            armLReach = -1.15 * p;
            armRReach = -1.28 * p;
          } else if (boy.interact.kind === 'stamp') {
            crouchDip = -0.055 * p;
            torsoPitch += 0.18 * p;
            armLReach = -0.95 * p;
            armRReach = -1.05 * p;
          } else if (boy.interact.kind === 'bell') {
            crouchDip = 0.02 * p;
            torsoPitch -= 0.10 * p;
            armRReach = -2.25 * p;
            armLReach = -0.55 * p;
          } else {
            crouchDip = -0.03 * p;
            torsoPitch += 0.12 * p;
            armRReach = -0.92 * p;
          }
        } else if (!isBoyActive && boy.greetingWaveMix > 0.02) {
          const w = boy.greetingWaveMix;
          armLReach = THREE.MathUtils.lerp(armLReach, -2.28, w);
          armLWaveZ = (0.28 + Math.sin(time * 7.6) * 0.26) * w;
        }

        if (nLegL) nLegL.rotation.x = stride - crouchDip * 2.2;
        if (nLegR) nLegR.rotation.x = -stride - crouchDip * 2.2;
        if (nArmL) {
          nArmL.rotation.x = armLReach;
          nArmL.rotation.z = armLWaveZ;
        }
        if (nArmR) {
          nArmR.rotation.x = armRReach;
        }
        if (nTorso) {
          nTorso.position.y = nTorsoBaseY + bounce + breath + crouchDip;
          nTorso.rotation.x = torsoPitch;
          nTorso.rotation.y = Math.sin(boy.stridePhase) * 0.065 * speedNorm;
        }
        if (nBackpack) {
          nBackpack.rotation.x = -Math.abs(Math.sin(boy.stridePhase)) * 0.065 * speedNorm;
        }

        // Head look tracking (active looks toward nearest mechanism/relay; stationed looks at player)
        let wantHeadYaw = 0;
        let wantHeadPitch = 0;
        const lookTarget = isBoyActive ? nearestSpotPos : activeActor.pos;
        if (lookTarget) {
          const dx = lookTarget.x - boy.pos.x;
          const dz = lookTarget.z - boy.pos.z;
          const d = Math.hypot(dx, dz);
          if (d < 8.5 && d > 0.1) {
            const rel = shortestAngleDiff(boy.yaw, Math.atan2(dx, dz));
            if (Math.abs(rel) < 1.45) {
              wantHeadYaw = THREE.MathUtils.clamp(rel * 0.58, -0.54, 0.54);
              wantHeadPitch = THREE.MathUtils.clamp(-(lookTarget.y - boy.pos.y) * 0.08, -0.26, 0.16);
            }
          }
        }
        if (nHead) {
          nHead.rotation.y += (wantHeadYaw - nHead.rotation.y) * Math.min(1, 6.5 * dt);
          nHead.rotation.x += (wantHeadPitch + Math.sin(time * 1.7) * 0.024 - nHead.rotation.x) * Math.min(1, 6.5 * dt);
        }
        syncRootTransform(boy);
      }

      // --- B. MOTH (`lumi.glb`) 6-Hz Wing-Flap & Lantern Flight Kinematics ---
      {
        const moth = actors.moth;
        const isMothActive = activeId === 'moth';
        const horizSpeed = isMothActive ? Math.hypot(moth.vel.x, moth.vel.z) : 0;
        const climbVel = isMothActive ? moth.vel.y : 0;

        // 6-Hz hover cadence, accelerating on climb, sweeping wide in downward swoops!
        let wingHz = 6.0;
        let flapBase = 0.30;
        let flapAmp = 0.28;
        let wingDihedralZ = 0;

        if (mothPerched && horizSpeed < 0.25) {
          wingHz = 2.1;
          flapBase = 0.20;
          flapAmp = 0.08;
        } else if (isMothActive && climbVel < -0.8) {
          // Graceful glider swoop
          wingHz = 3.8;
          flapBase = 0.16;
          flapAmp = 0.09;
          wingDihedralZ = 0.14;
        } else if (isMothActive && climbVel > 0.6) {
          wingHz = 8.4;
          flapBase = 0.38;
          flapAmp = 0.36;
        } else if (!isMothActive && moth.greetingWaveMix > 0.1) {
          wingHz = 6.8;
          flapBase = 0.34;
          flapAmp = 0.30;
        } else {
          wingHz = 6.0 + Math.min(2.2, horizSpeed * 0.28);
        }

        moth.stridePhase += dt * wingHz * Math.PI * 2;
        const flap = flapBase + flapAmp * Math.sin(moth.stridePhase);

        let interactBoost = 0;
        if (moth.interact) {
          interactBoost = Math.sin((moth.interact.timer / moth.interact.duration) * Math.PI);
        }

        if (lWingL) {
          lWingL.rotation.y = -(flap + interactBoost * 0.22);
          lWingL.rotation.z = wingDihedralZ;
        }
        if (lWingR) {
          lWingR.rotation.y = flap + interactBoost * 0.22;
          lWingR.rotation.z = -wingDihedralZ;
        }
        if (lAntL) {
          lAntL.rotation.z = Math.sin(time * 3.6) * 0.09;
          lAntL.rotation.x = -Math.min(0.22, horizSpeed * 0.03);
        }
        if (lAntR) {
          lAntR.rotation.z = -Math.sin(time * 3.6 + 0.5) * 0.09;
          lAntR.rotation.x = -Math.min(0.22, horizSpeed * 0.03);
        }
        if (lBody) {
          lBody.position.y = lBodyBaseY + interactBoost * 0.04;
          lBody.rotation.z = Math.sin(time * 2.1) * 0.04;
        }
        if (lKeyLantern) {
          lKeyLantern.rotation.x = interactBoost * 0.25 + Math.sin(time * 2.8) * 0.05;
        }

        let lHeadYaw = 0;
        if (!isMothActive && moth.greetingWaveMix > 0.05) {
          const dx = activeActor.pos.x - moth.pos.x;
          const dz = activeActor.pos.z - moth.pos.z;
          const rel = shortestAngleDiff(moth.yaw, Math.atan2(dx, dz));
          lHeadYaw = THREE.MathUtils.clamp(rel * 0.45, -0.45, 0.45);
        }
        if (lHead) {
          lHead.rotation.y += (lHeadYaw - lHead.rotation.y) * Math.min(1, 6.5 * dt);
          lHead.rotation.x = -0.06 + Math.sin(time * 2.5) * 0.035 - climbVel * 0.02;
        }

        const nearSpot =
          nearestSpotPos !== null &&
          Math.hypot(nearestSpotPos.x - moth.pos.x, nearestSpotPos.z - moth.pos.z) < 6.5;
        lumiLanternLight.intensity =
          (isMothActive ? 1.28 : 0.92) +
          (nearSpot ? 0.28 : 0) +
          interactBoost * 0.45 +
          0.14 * Math.sin(time * 4.8);

        syncRootTransform(moth);
      }

      // --- C. MOUSE (`pip.glb`) Scurry, S-Tail Sway & Brass Monocle Glint ---
      {
        const mouse = actors.mouse;
        const isMouseActive = activeId === 'mouse';
        const mSpeed = isMouseActive ? Math.hypot(mouse.vel.x, mouse.vel.z) : 0;
        const speedNorm = THREE.MathUtils.clamp(mSpeed / MOUSE_SCURRY_SPEED, 0, 1.55);

        mouse.footCooldown = Math.max(0, mouse.footCooldown - dt);
        if (isMouseActive && mSpeed > 0.32 && mouse.footCooldown <= 0) {
          const surf: SurfaceType = sampleSurfaceType(mouse.pos.x, mouse.pos.z);
          soundscape.playFootstep(surf, input.brisk, 'mouse');
          mouse.footCooldown = input.brisk ? 0.135 : 0.175;
        }

        const nearClue =
          nearestSpotPos !== null &&
          Math.hypot(nearestSpotPos.x - mouse.pos.x, nearestSpotPos.z - mouse.pos.z) < 7.2;

        let interactLift = 0;
        if (mouse.interact) {
          interactLift = Math.sin((mouse.interact.timer / mouse.interact.duration) * Math.PI);
        }

        const greetHop = !isMouseActive && mouse.greetingWaveMix > 0.1
          ? Math.abs(Math.sin(time * 5.8)) * 0.026 * mouse.greetingWaveMix
          : 0;

        if (pBody) {
          const scurryTilt = isMouseActive && mSpeed > 0.25 ? 0.16 * Math.min(1.2, speedNorm) : 0;
          const peerTilt = nearClue && mSpeed < 0.3 ? -0.14 : 0;
          const targetBodyX = scurryTilt + peerTilt - interactLift * 0.24;
          pBody.rotation.x += (targetBodyX - pBody.rotation.x) * Math.min(1, 9.0 * dt);
          pBody.position.y = pBodyBaseY + greetHop + interactLift * 0.035;
        }
        if (pEarL) {
          pEarL.rotation.z = Math.sin(time * 3.4) * 0.08 + interactLift * 0.18;
        }
        if (pEarR) {
          const perk = nearClue || mouse.greetingWaveMix > 0.2 ? 0.18 : 0.08;
          pEarR.rotation.z = -Math.sin(time * 4.1 + 0.7) * perk - interactLift * 0.18;
        }
        if (pTail) {
          const tailFreq = isMouseActive && mSpeed > 0.2 ? 11.5 : 4.2;
          const tailAmp = isMouseActive && mSpeed > 0.2 ? 0.34 : 0.20;
          pTail.rotation.y = Math.sin(time * tailFreq) * tailAmp - mouse.rollBank * 1.4;
          pTail.rotation.x = Math.cos(time * (tailFreq * 0.5)) * 0.08;
        }
        if (pKeyStone) {
          pKeyStone.rotation.z = Math.sin(time * 3.2) * 0.06;
        }

        let pHeadYaw = 0;
        const pLook = isMouseActive ? nearestSpotPos : activeActor.pos;
        if (pLook) {
          const dx = pLook.x - mouse.pos.x;
          const dz = pLook.z - mouse.pos.z;
          const d = Math.hypot(dx, dz);
          if (d < 7.5 && d > 0.08) {
            const rel = shortestAngleDiff(mouse.yaw, Math.atan2(dx, dz));
            if (Math.abs(rel) < 1.4) {
              pHeadYaw = THREE.MathUtils.clamp(rel * 0.52, -0.48, 0.48);
            }
          }
        }
        if (pHead) {
          pHead.rotation.y += (pHeadYaw - pHead.rotation.y) * Math.min(1, 8.0 * dt);
        }

        // Brass monocle glint toward hidden clues & mouse-doors!
        pipChimeCooldown = Math.max(0, pipChimeCooldown - dt);
        const showGlint = (isMouseActive && nearClue) || interactLift > 0.1 || mouse.greetingWaveMix > 0.35;
        if (showGlint) {
          glintMat.opacity = 0.58 + 0.38 * Math.sin(time * 6.2);
          if (isMouseActive && nearClue && !pipWasPeering && pipChimeCooldown <= 0) {
            soundscape.playPipMonocleChime();
            pipChimeCooldown = 6.5;
          }
          pipWasPeering = true;
        } else {
          glintMat.opacity *= Math.max(0, 1 - 6.5 * dt);
          pipWasPeering = false;
        }

        syncRootTransform(mouse);
      }

      // =======================================================================
      // 4. BRASS RELAY KEY EMBLEM & GROUND CONTACT SHADOWS
      // =======================================================================
      getKeyHoldWorldPos(activeId, tmpKeyDest);
      if (switchProgress < 1.0) {
        // Visibly arc the glowing Brass Relay Key between companions during switch/handoff!
        const ease = easeInOutCubic(switchProgress);
        tmpKeyAnchor.lerpVectors(switchKeyFromWorld, tmpKeyDest, ease);
        const dKey = switchKeyFromWorld.distanceTo(tmpKeyDest);
        tmpKeyAnchor.y += THREE.MathUtils.clamp(dKey * 0.16, 0.42, 4.8) * 4.0 * switchProgress * (1.0 - switchProgress);

        relayKey.group.visible = true;
        relayKey.mesh.visible = true;
        relayKey.group.position.copy(tmpKeyAnchor);
        relayKey.group.rotation.set(0.35, time * 5.5 + ease * Math.PI * 2, 0.25);
        (relayKey.halo.material as THREE.SpriteMaterial).opacity = 0.88;
        relayKey.halo.scale.setScalar(0.42);
      } else if (nearbyRelayPrompt) {
        // Hover glowing Relay Key invitation between active player and stationed companion!
        const mate = actors[nearbyRelayPrompt.targetCharacter];
        getKeyHoldWorldPos(nearbyRelayPrompt.targetCharacter, tmpKeyAnchor);
        tmpKeyAnchor.y += 0.24 + Math.sin(time * 3.6) * 0.05;
        relayKey.group.visible = true;
        relayKey.mesh.visible = nearbyRelayPrompt.targetCharacter !== 'moth';
        relayKey.group.position.copy(tmpKeyAnchor);
        relayKey.group.rotation.set(0.28, mate.yaw + Math.sin(time * 2.2) * 0.45, 0.18);
        (relayKey.halo.material as THREE.SpriteMaterial).opacity = 0.72 + 0.22 * Math.sin(time * 5.2);
        relayKey.halo.scale.setScalar(0.36);
      } else {
        // Subtle warm key-bearer glint on active protagonist (mesh hidden when Lumi/Pip already hold sculpted key)
        relayKey.group.visible = activeId === 'boy';
        relayKey.mesh.visible = activeId === 'boy';
        relayKey.group.position.copy(tmpKeyDest);
        relayKey.group.rotation.set(0.4, activeActor.yaw + 0.5, 0.3);
        (relayKey.halo.material as THREE.SpriteMaterial).opacity = 0.36 + 0.12 * Math.sin(time * 3.1);
        relayKey.halo.scale.setScalar(0.22);
      }

      const boyGroundY = sampleWalkableHeight(actors.boy.pos.x, actors.boy.pos.z);
      const mothShadowY = sampleMothSupportFloor(actors.moth.pos.x, actors.moth.pos.z, actors.moth.pos.y);
      const mouseGroundY = sampleMouseFloorHeight(actors.mouse.pos.x, actors.mouse.pos.z, actors.mouse.pos.y);

      placeShadow(actors.boy.shadow, actors.boy.pos.x, actors.boy.pos.z, actors.boy.pos.y, boyGroundY, 1.0);
      placeShadow(actors.moth.shadow, actors.moth.pos.x, actors.moth.pos.z, actors.moth.pos.y, mothShadowY, 1.0);
      placeShadow(actors.mouse.shadow, actors.mouse.pos.x, actors.mouse.pos.z, actors.mouse.pos.y, mouseGroundY, 1.0);
    },
  };
}
