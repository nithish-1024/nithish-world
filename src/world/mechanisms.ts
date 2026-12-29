import * as THREE from 'three';
import type { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  ASSET_MANIFEST,
  type ActiveMechanismUIState,
  type CharacterId,
  type LandmarkId,
  type MechanismActionPill,
  type MechanismActionResult,
  type MechanismSoundId,
  type MechanismSpotDescriptor,
  type MechanismsSystemHandle,
  type MouseDoorPortal,
  type ZoneId,
} from './contracts';
import { getDefaultMechanismState } from '../data/portfolio';
import {
  LAKESIDE_WATER_LEVEL,
  LANDMARK_COORDS,
  STARGAZER_CLIFF,
  sampleBrookWaterLevel,
  sampleTerrainHeight,
  sampleWalkableHeight,
  setStoneGateDoorsOpen,
} from './terrain';
import { applyWatercolorShader, attachPencilOutlines } from './shaders';
import { notifyLakesideScenery } from './scenery';

let currentSluiceBoost = 0.0;

export function getSluiceBoostState(): number {
  return currentSluiceBoost;
}

interface ColoredPartSpec {
  geom: THREE.BufferGeometry;
  color: string;
  matrix: THREE.Matrix4;
}

function makeMatrix(
  pos: [number, number, number],
  rot: [number, number, number] = [0, 0, 0],
  scale: [number, number, number] = [1, 1, 1]
): THREE.Matrix4 {
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rot[0], rot[1], rot[2]));
  m.compose(new THREE.Vector3(pos[0], pos[1], pos[2]), q, new THREE.Vector3(scale[0], scale[1], scale[2]));
  return m;
}

function mergeColoredParts(parts: ReadonlyArray<ColoredPartSpec>): THREE.BufferGeometry {
  let totalVerts = 0;
  let totalIndices = 0;

  const prepared = parts.map((p) => {
    const g = p.geom.clone();
    g.applyMatrix4(p.matrix);
    const pos = g.attributes.position as THREE.BufferAttribute;
    if (!g.attributes.normal) g.computeVertexNormals();
    const nrm = g.attributes.normal as THREE.BufferAttribute;
    const idx = g.getIndex();
    const indexCount = idx ? idx.count : pos.count;
    totalVerts += pos.count;
    totalIndices += indexCount;
    return { pos, nrm, idx, color: new THREE.Color(p.color), vertCount: pos.count, indexCount };
  });

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const colors = new Float32Array(totalVerts * 3);
  const indices = new Uint32Array(totalIndices);

  let vCursor = 0;
  let iCursor = 0;

  for (const item of prepared) {
    for (let i = 0; i < item.vertCount; i++) {
      const o = (vCursor + i) * 3;
      positions[o + 0] = item.pos.getX(i);
      positions[o + 1] = item.pos.getY(i);
      positions[o + 2] = item.pos.getZ(i);
      normals[o + 0] = item.nrm.getX(i);
      normals[o + 1] = item.nrm.getY(i);
      normals[o + 2] = item.nrm.getZ(i);
      colors[o + 0] = item.color.r;
      colors[o + 1] = item.color.g;
      colors[o + 2] = item.color.b;
    }
    if (item.idx) {
      for (let i = 0; i < item.indexCount; i++) {
        indices[iCursor + i] = vCursor + item.idx.getX(i);
      }
    } else {
      for (let i = 0; i < item.indexCount; i++) {
        indices[iCursor + i] = vCursor + i;
      }
    }
    vCursor += item.vertCount;
    iCursor += item.indexCount;
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  merged.setIndex(new THREE.BufferAttribute(indices, 1));
  merged.computeBoundingSphere();
  return merged;
}

async function safeLoadGLB(loader: GLTFLoader, url: string): Promise<THREE.Group | null> {
  try {
    const gltf = await loader.loadAsync(url);
    return gltf.scene;
  } catch {
    return null;
  }
}

function styleLandmarkGLB(root: THREE.Object3D, paperTex: THREE.Texture | null, outlineThickness = 0.010): void {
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
        color: map ? '#FFFFFF' : oldMat?.color ?? '#E8DEC8',
        side: oldMat?.side ?? THREE.FrontSide,
      }),
      paperTex,
      { pigmentBleed: 0.15, paperStrength: 0.07 }
    );
  });
  attachPencilOutlines(root, outlineThickness);
}

const SIGN_ATLAS_ROWS: ReadonlyArray<{ title: string; sub: string }> = [
  { title: 'The Winding Village', sub: 'LOVE · Nithish’s Living Valley' },
  { title: 'Projects · Curiosity · Study · Lake ↑', sub: '1 Boy · 2 Moth Flight · 3 Mouse View' },
  { title: 'Open-Shutter Village Bakery', sub: 'Warm Morning Hearth & Sourdough' },
  { title: 'Oak Waterwheel & Millhouse', sub: 'Twelve-Paddle Flume & Spur Gears' },
  { title: '01 · MediaForge MoE Foundry', sub: 'JSON · Math · Code · Vision · CV 0.022 (6GB)' },
  { title: '02 · Odyssey Travel Dispatch', sub: '5-City Relief Map & SHA-256 Stamp' },
  { title: '03 · Sentinel Pose-Chime Arch', sub: '2D Limb-Segment CCD & BEV Polygon' },
  { title: '04 · Traffic PSA Pebble Sluice', sub: '25% Probes (-10.7% P95) · 0 Quantum Gain' },
  { title: '05 · Geosmin Apothecary Scale', sub: 'Two-Pan Brass Balance & Safety Hold' },
  { title: '06 · OceanXAI Sounding Buoy', sub: '7 Satellite Fields -> 15 Thermocline Depths' },
  { title: 'HOLD — UNABLE TO ASSESS', sub: 'Missing Renal / Allergy History Guardrail' },
  { title: 'Weeping-Willow Water-Loom', sub: 'One Tested Gate At A Time' },
  { title: 'Three-Gear Stone Arch Gate', sub: 'Builder · Blind Critic · Verifier (+ Open Path ->)' },
  { title: 'Foundation Mouse-Door (0.45m)', sub: 'Switch to 3 · Mouse to Inspect Edge Cases' },
  { title: 'Cliffside Stargazer Orrery', sub: 'Argon 4 · PathPilot · Aerial Perch y = +9.5m' },
  { title: 'VNR VJIET · Hyderabad', sub: 'B.Tech CSE-DS (2nd Yr 2nd Sem) · PatchPath' },
  { title: 'Sri Chaitanya Mihira Bhavan', sub: 'Miyapur · Intermediate MPC & Geometry' },
  { title: 'Jeevadan High School · Kamareddy', sub: 'Early Foundations · Courtyard Brass Bell' },
  { title: 'Lantern Postbox · Connect', sub: 'github.com/nithish-1024 · LinkedIn' },
  { title: '0 Quantum Advantage (320 Runs)', sub: '65-Param Classical MLP Matches VQC / QAOA' },
];

/**
 * Generates a single 2048x2048 crisp hand-lettered Carved Honey-Oak Signboard Atlas (`#2C221E` dark-pencil ink
 * with warm chisel bevel highlight) so all 20 3D wooden signs render in 1–2 draw calls with zero blank wood!
 */
function createSignboardAtlasTexture(): THREE.CanvasTexture {
  const W = 2048;
  const H = 2048;
  const cols = 2;
  const colW = W / cols; // 1024px wide x 192px tall (~5.33:1 aspect ratio matching wooden planks!)
  const rowH = 192;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  // Base warm honey-oak watercolor wash
  ctx.fillStyle = '#CFA06B';
  ctx.fillRect(0, 0, W, H);

  for (let idx = 0; idx < SIGN_ATLAS_ROWS.length; idx++) {
    const c = idx % cols;
    const r = Math.floor(idx / cols);
    const x0 = c * colW;
    const y0 = r * rowH;
    const isHazard = idx === 10;
    const grad = ctx.createLinearGradient(0, y0, 0, y0 + rowH);
    if (isHazard) {
      grad.addColorStop(0, '#E2A478');
      grad.addColorStop(0.5, '#D58C60');
      grad.addColorStop(1, '#BE754B');
    } else {
      grad.addColorStop(0, '#E6CFA2');
      grad.addColorStop(0.5, '#D7B57E');
      grad.addColorStop(1, '#C19960');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(x0 + 8, y0 + 6, colW - 16, rowH - 12);

    // Subtle organic woodgrain fibers
    ctx.strokeStyle = 'rgba(112, 74, 42, 0.16)';
    ctx.lineWidth = 2.2;
    for (let g = 0; g < 7; g++) {
      const gy = y0 + 22 + g * 24;
      ctx.beginPath();
      ctx.moveTo(x0 + 18, gy);
      ctx.bezierCurveTo(
        x0 + colW * 0.33,
        gy + ((g % 2) * 7 - 3.5),
        x0 + colW * 0.66,
        gy - ((g % 2) * 6 - 3),
        x0 + colW - 18,
        gy
      );
      ctx.stroke();
    }

    // Hand-drawn dark-pencil border & brass corner rivets
    ctx.strokeStyle = '#35261E';
    ctx.lineWidth = 5;
    ctx.strokeRect(x0 + 16, y0 + 14, colW - 32, rowH - 28);

    ctx.fillStyle = '#DFB252';
    for (const rx of [x0 + 38, x0 + colW - 38]) {
      for (const ry of [y0 + 36, y0 + rowH - 36]) {
        ctx.beginPath();
        ctx.arc(rx, ry, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    const { title, sub } = SIGN_ATLAS_ROWS[idx];
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Chisel sunlight bevel + `#241B17` dark-pencil ink lettering (natural wide proportion!)
    ctx.font = '700 50px "NikkoooPencil", Georgia, "Times New Roman", serif';
    ctx.fillStyle = 'rgba(255, 249, 232, 0.72)';
    ctx.fillText(title, x0 + colW * 0.5, y0 + 76, colW - 96);
    ctx.fillStyle = '#241B17';
    ctx.fillText(title, x0 + colW * 0.5, y0 + 73, colW - 96);

    ctx.font = '600 28px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#43322A';
    ctx.fillText(sub, x0 + colW * 0.5, y0 + 134, colW - 96);
  }

  // Bottom pure woodgrain bevel strip (`y = 1940..2048`)
  ctx.fillStyle = '#A87B4C';
  ctx.fillRect(0, 1940, W, 108);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds a double-sided 3D carved wooden plank mapped to `rowIndex` of `SignboardAtlas`,
 * with both front (`+Z`) and back (`-Z`) reading upright left-to-right and proud of any post/board!
 */
function createCarvedSignPlankGeometry(
  rowIndex: number,
  width: number,
  height: number,
  depth = 0.044
): THREE.BufferGeometry {
  const W = 2048;
  const H = 2048;
  const col = rowIndex % 2;
  const row = Math.floor(rowIndex / 2);
  const colW = 1024;
  const rowH = 192;
  const yTopPx = row * rowH + 10;
  const yBotPx = (row + 1) * rowH - 10;
  const vTop = 1.0 - yTopPx / H;
  const vBot = 1.0 - yBotPx / H;
  const uLeft = (col * colW + 12) / W;
  const uRight = ((col + 1) * colW - 12) / W;

  const remapPlaneUV = (geom: THREE.BufferGeometry, u0: number, u1: number, v0: number, v1: number) => {
    const uv = geom.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) {
      const u = uv.getX(i);
      const v = uv.getY(i);
      uv.setXY(i, THREE.MathUtils.lerp(u0, u1, u), THREE.MathUtils.lerp(v0, v1, v));
    }
  };

  const front = new THREE.PlaneGeometry(width, height);
  remapPlaneUV(front, uLeft, uRight, vBot, vTop);
  front.translate(0, 0, depth * 0.5);

  const back = new THREE.PlaneGeometry(width, height);
  remapPlaneUV(back, uLeft, uRight, vBot, vTop);
  back.rotateY(Math.PI);
  back.translate(0, 0, -depth * 0.5);

  // Side bevel box mapped to bottom woodgrain strip (`y = 2006..2042`)
  const rim = new THREE.BoxGeometry(width * 0.992, height * 0.992, depth * 0.92);
  remapPlaneUV(rim, 0.1, 0.9, 1.0 - 2042 / H, 1.0 - 2006 / H);

  const geos = [front, back, rim];
  let totalV = 0;
  let totalI = 0;
  for (const g of geos) {
    totalV += g.attributes.position.count;
    totalI += g.getIndex()!.count;
  }
  const pos = new Float32Array(totalV * 3);
  const nrm = new Float32Array(totalV * 3);
  const uvs = new Float32Array(totalV * 2);
  const idx = new Uint32Array(totalI);
  let vc = 0;
  let ic = 0;
  for (const g of geos) {
    const gp = g.attributes.position as THREE.BufferAttribute;
    const gn = g.attributes.normal as THREE.BufferAttribute;
    const gu = g.attributes.uv as THREE.BufferAttribute;
    const gi = g.getIndex()!;
    for (let i = 0; i < gp.count; i++) {
      pos[(vc + i) * 3 + 0] = gp.getX(i);
      pos[(vc + i) * 3 + 1] = gp.getY(i);
      pos[(vc + i) * 3 + 2] = gp.getZ(i);
      nrm[(vc + i) * 3 + 0] = gn.getX(i);
      nrm[(vc + i) * 3 + 1] = gn.getY(i);
      nrm[(vc + i) * 3 + 2] = gn.getZ(i);
      uvs[(vc + i) * 2 + 0] = gu.getX(i);
      uvs[(vc + i) * 2 + 1] = gu.getY(i);
    }
    for (let i = 0; i < gi.count; i++) {
      idx[ic + i] = vc + gi.getX(i);
    }
    vc += gp.count;
    ic += gi.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  out.computeBoundingSphere();
  return out;
}

function mergeUVGeometries(items: ReadonlyArray<{ geom: THREE.BufferGeometry; matrix: THREE.Matrix4 }>): THREE.BufferGeometry {
  let totalV = 0;
  let totalI = 0;
  const clones = items.map((it) => {
    const g = it.geom.clone();
    g.applyMatrix4(it.matrix);
    totalV += g.attributes.position.count;
    totalI += g.getIndex()!.count;
    return g;
  });
  const pos = new Float32Array(totalV * 3);
  const nrm = new Float32Array(totalV * 3);
  const uvs = new Float32Array(totalV * 2);
  const idx = new Uint32Array(totalI);
  let vc = 0;
  let ic = 0;
  for (const g of clones) {
    const gp = g.attributes.position as THREE.BufferAttribute;
    const gn = g.attributes.normal as THREE.BufferAttribute;
    const gu = g.attributes.uv as THREE.BufferAttribute;
    const gi = g.getIndex()!;
    for (let i = 0; i < gp.count; i++) {
      pos[(vc + i) * 3 + 0] = gp.getX(i);
      pos[(vc + i) * 3 + 1] = gp.getY(i);
      pos[(vc + i) * 3 + 2] = gp.getZ(i);
      nrm[(vc + i) * 3 + 0] = gn.getX(i);
      nrm[(vc + i) * 3 + 1] = gn.getY(i);
      nrm[(vc + i) * 3 + 2] = gn.getZ(i);
      uvs[(vc + i) * 2 + 0] = gu.getX(i);
      uvs[(vc + i) * 2 + 1] = gu.getY(i);
    }
    for (let i = 0; i < gi.count; i++) {
      idx[ic + i] = vc + gi.getX(i);
    }
    vc += gp.count;
    ic += gi.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  out.computeBoundingSphere();
  return out;
}

/**
 * Appends a `0.45m` miniature arched wooden Mouse-Door + cozy lit interior backstage clue room!
 */
function appendMouseDoorDiorama(
  archParts: ColoredPartSpec[],
  glowParts: ColoredPartSpec[],
  doorX: number,
  doorZ: number,
  interiorX: number,
  interiorZ: number,
  floorY: number
): MouseDoorPortal['interiorCamPos'] {
  const faceYaw = Math.atan2(doorX - interiorX, doorZ - interiorZ);
  const doorRoot = makeMatrix([doorX, floorY, doorZ], [0, faceYaw, 0]);
  const roomRoot = makeMatrix([interiorX, floorY, interiorZ], [0, faceYaw, 0]);

  const stoneFrame = new THREE.TorusGeometry(0.24, 0.055, 7, 14, Math.PI);

  // 0.45m stone arch threshold + swung-ajar miniature oak mouse door + brass knob!
  archParts.push({ geom: stoneFrame, color: '#BFB6A6', matrix: doorRoot.clone().multiply(makeMatrix([0, 0.22, 0])) });
  archParts.push({
    geom: new THREE.BoxGeometry(0.11, 0.24, 0.11),
    color: '#BFB6A6',
    matrix: doorRoot.clone().multiply(makeMatrix([-0.24, 0.12, 0])),
  });
  archParts.push({
    geom: new THREE.BoxGeometry(0.11, 0.24, 0.11),
    color: '#BFB6A6',
    matrix: doorRoot.clone().multiply(makeMatrix([0.24, 0.12, 0])),
  });
  archParts.push({
    geom: new THREE.BoxGeometry(0.32, 0.42, 0.035),
    color: '#8B5A36',
    matrix: doorRoot.clone().multiply(makeMatrix([-0.16, 0.21, -0.08], [0, 1.05, 0])),
  });

  // Cozy lit backstage room inside: miniature oak workbench, discarded brass gear, ledger scroll & warm lantern!
  archParts.push({
    geom: new THREE.CylinderGeometry(1.05, 1.05, 0.05, 14),
    color: '#B89368',
    matrix: roomRoot.clone().multiply(makeMatrix([0, 0.025, 0])),
  });
  archParts.push({
    geom: new THREE.BoxGeometry(0.56, 0.22, 0.34),
    color: '#9A6B43',
    matrix: roomRoot.clone().multiply(makeMatrix([0, 0.13, -0.25])),
  });
  archParts.push({
    geom: new THREE.TorusGeometry(0.11, 0.028, 6, 10),
    color: '#DFB04B',
    matrix: roomRoot.clone().multiply(makeMatrix([-0.16, 0.26, -0.24], [Math.PI / 2, 0.2, 0])),
  });
  archParts.push({
    geom: new THREE.BoxGeometry(0.24, 0.03, 0.18),
    color: '#FAF3E3',
    matrix: roomRoot.clone().multiply(makeMatrix([0.12, 0.255, -0.24], [0, -0.25, 0])),
  });
  glowParts.push({
    geom: new THREE.SphereGeometry(0.085, 10, 8),
    color: '#FFE082',
    matrix: roomRoot.clone().multiply(makeMatrix([0.0, 0.42, -0.18])),
  });
  glowParts.push({
    geom: new THREE.PlaneGeometry(0.36, 0.40),
    color: '#FFD97D',
    matrix: doorRoot.clone().multiply(makeMatrix([0, 0.21, -0.06])),
  });

  const camWorld = new THREE.Vector3(0, 0.36, 0.65).applyMatrix4(roomRoot);
  return [camWorld.x, camWorld.y, camWorld.z];
}

function appendOpenPavilionShell(
  parts: ColoredPartSpec[],
  glowParts: ColoredPartSpec[],
  root: THREE.Matrix4,
  roofHex: string,
  width = 4.4,
  depth = 3.4,
  wallBack = true
): void {
  const local = (p: [number, number, number], r: [number, number, number] = [0, 0, 0], s: [number, number, number] = [1, 1, 1]) =>
    root.clone().multiply(makeMatrix(p, r, s));
  const box = new THREE.BoxGeometry(1, 1, 1);
  const colGeom = new THREE.CylinderGeometry(0.11, 0.13, 2.35, 8);

  // Stone plinth + honey-oak floorboards
  parts.push({ geom: box, color: '#C6BEB0', matrix: local([0, 0.10, 0], [0, 0, 0], [width, 0.28, depth]) });
  parts.push({ geom: box, color: '#B48458', matrix: local([0, 0.25, 0], [0, 0, 0], [width - 0.2, 0.06, depth - 0.2]) });

  // 4 corner timber columns — completely open front & side archways!
  const hx = width * 0.44;
  const hz = depth * 0.42;
  for (const sx of [-hx, hx]) {
    for (const sz of [-hz, hz]) {
      parts.push({ geom: colGeom, color: '#8A5D3B', matrix: local([sx, 1.42, sz]) });
    }
  }

  // Swung-wide front oak saloon/workshop doors inviting inspection!
  parts.push({ geom: box, color: '#94633E', matrix: local([-hx - 0.18, 1.15, hz + 0.24], [0, 0.65, 0], [0.68, 1.72, 0.07]) });
  parts.push({ geom: box, color: '#94633E', matrix: local([hx + 0.18, 1.15, hz + 0.24], [0, -0.65, 0], [0.68, 1.72, 0.07]) });

  if (wallBack) {
    parts.push({ geom: box, color: '#FBF2DF', matrix: local([0, 1.38, -hz], [0, 0, 0], [width - 0.35, 2.15, 0.16]) });
  }

  // Pitched watercolor gable roof + eave beam
  parts.push({ geom: box, color: '#8A5D3B', matrix: local([0, 2.58, 0], [0, 0, 0], [width + 0.2, 0.14, depth + 0.2]) });
  const roofCone = new THREE.ConeGeometry(Math.max(width, depth) * 0.68, 1.35, 4);
  parts.push({ geom: roofCone, color: roofHex, matrix: local([0, 3.28, 0], [0, Math.PI / 4, 0], [1.08, 1.0, 0.88]) });

  // Warm hanging interior brass lantern
  glowParts.push({ geom: new THREE.SphereGeometry(0.14, 10, 8), color: '#FFE084', matrix: local([0, 2.34, 0.15]) });
}

export async function buildValleyMechanisms(
  loader: GLTFLoader,
  paperTex: THREE.Texture | null
): Promise<MechanismsSystemHandle> {
  const group = new THREE.Group();
  group.name = 'ValleyInteractiveMechanisms';

  const sharedColoredMat = applyWatercolorShader(
    new THREE.MeshLambertMaterial({ vertexColors: true }),
    paperTex,
    { pigmentBleed: 0.14, paperStrength: 0.07 }
  );
  const sharedGlowMat = applyWatercolorShader(
    new THREE.MeshLambertMaterial({ vertexColors: true }),
    paperTex,
    { warmEmissiveBoost: 0.48 }
  );
  // Instance-color friendly materials (no `vertexColors: true` requirement, so uncolored BufferGeometries never turn black!)
  const sharedInstanceGlowMat = new THREE.MeshBasicMaterial({ color: '#FFFFFF' });
  const sharedInstanceLitMat = applyWatercolorShader(
    new THREE.MeshLambertMaterial({ color: '#FFFFFF' }),
    paperTex,
    { pigmentBleed: 0.14, paperStrength: 0.07 }
  );

  // Signboard Canvas Atlas shared across ALL 20 carved wooden signs & plaques!
  const signAtlasTex = createSignboardAtlasTexture();
  const signAtlasMat = applyWatercolorShader(
    new THREE.MeshLambertMaterial({
      map: signAtlasTex,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
    }),
    paperTex,
    { warmEmissiveBoost: 0.06 }
  );

  // Load all 8 hero landmark GLBs in parallel (with graceful null fallback if any is absent)
  const [
    signGltf,
    bakeryGltf,
    millGltf,
    foundryGltf,
    loomGltf,
    gateGltf,
    pavilionGltf,
    bridgeGltf,
  ] = await Promise.all([
    safeLoadGLB(loader, ASSET_MANIFEST.landmarks.trailheadSign),
    safeLoadGLB(loader, ASSET_MANIFEST.landmarks.bakeryCottage),
    safeLoadGLB(loader, ASSET_MANIFEST.landmarks.waterwheelMill),
    safeLoadGLB(loader, ASSET_MANIFEST.landmarks.moeFoundry),
    safeLoadGLB(loader, ASSET_MANIFEST.landmarks.willowLoom),
    safeLoadGLB(loader, ASSET_MANIFEST.landmarks.stoneGate),
    safeLoadGLB(loader, ASSET_MANIFEST.landmarks.scholarPavilion),
    safeLoadGLB(loader, ASSET_MANIFEST.landmarks.lakesideBridge),
  ]);

  const staticShellParts: ColoredPartSpec[] = [];
  const staticGlowParts: ColoredPartSpec[] = [];
  const signPlankItems: Array<{ geom: THREE.BufferGeometry; matrix: THREE.Matrix4 }> = [];

  const placeLandmarkSign = (
    rowIndex: number,
    worldPos: [number, number, number],
    rotY: number,
    width = 2.15,
    height = 0.34
  ) => {
    signPlankItems.push({
      geom: createCarvedSignPlankGeometry(rowIndex, width, height, 0.045),
      matrix: makeMatrix(worldPos, [0, rotY, 0]),
    });
  };

  // ============================================================================
  // 1. ZONE 1 `LOVE` — Spawn Signboard, Open-Shutter Bakery & Oak Waterwheel
  // ============================================================================
  const signCoord = LANDMARK_COORDS.trailheadSign;
  const signY = sampleTerrainHeight(signCoord.x, signCoord.z);
  const signRoot = signGltf ?? new THREE.Group();
  if (signGltf) styleLandmarkGLB(signRoot, paperTex, 0.009);
  signRoot.position.set(signCoord.x, signY, signCoord.z);
  signRoot.rotation.y = signCoord.rotY;
  group.add(signRoot);

  // Mount crisp 3D Carved Wooden Plank Signs +0.020m proud on BOTH front & back of `trailhead_sign.glb`!
  const spawnTopHolder = new THREE.Group();
  spawnTopHolder.rotation.y = (-14 * Math.PI) / 180;
  const spawnTopPlank = new THREE.Mesh(createCarvedSignPlankGeometry(0, 1.24, 0.34, 0.124), signAtlasMat);
  spawnTopPlank.position.set(0.40, 1.74, 0.09);
  spawnTopPlank.userData.skipOutline = true;
  spawnTopHolder.add(spawnTopPlank);

  const spawnBotHolder = new THREE.Group();
  spawnBotHolder.rotation.y = (18 * Math.PI) / 180;
  const spawnBotPlank = new THREE.Mesh(createCarvedSignPlankGeometry(1, 1.18, 0.32, 0.124), signAtlasMat);
  spawnBotPlank.position.set(-0.33, 1.37, 0.09);
  spawnBotPlank.userData.skipOutline = true;
  spawnBotHolder.add(spawnBotPlank);

  const signCompassVane = new THREE.Mesh(
    mergeColoredParts([
      { geom: new THREE.CylinderGeometry(0.03, 0.03, 0.28, 7), color: '#DFB04B', matrix: makeMatrix([0, 0.14, 0]) },
      { geom: new THREE.ConeGeometry(0.08, 0.26, 6), color: '#E8B84E', matrix: makeMatrix([0, 0.26, -0.06], [-Math.PI / 2, 0, 0]) },
    ]),
    sharedColoredMat
  );
  signCompassVane.position.set(0.02, 2.08, -0.02);
  signCompassVane.userData.skipOutline = true;
  signRoot.add(spawnTopHolder, spawnBotHolder, signCompassVane);

  // Bakery Cottage (`bakery_cottage.glb` + hinged shutter & glowing hearth ember mesh)
  const bCoord = LANDMARK_COORDS.bakery;
  const bakeryY = sampleTerrainHeight(bCoord.x, bCoord.z);
  const bakeryRoot = bakeryGltf ?? new THREE.Group();
  if (bakeryGltf) styleLandmarkGLB(bakeryRoot, paperTex, 0.010);
  bakeryRoot.position.set(bCoord.x, bakeryY, bCoord.z);
  bakeryRoot.rotation.y = bCoord.rotY;
  group.add(bakeryRoot);

  let bakeryShutter: THREE.Object3D | null = bakeryRoot.getObjectByName('BakeryShutter') ?? null;
  if (!bakeryShutter) {
    const sh = new THREE.Mesh(
      mergeColoredParts([{ geom: new THREE.BoxGeometry(0.52, 0.96, 0.06), color: '#8C5C38', matrix: makeMatrix([-0.26, 0, 0]) }]),
      sharedColoredMat
    );
    sh.position.set(1.52, 1.52, 2.04);
    sh.userData.skipOutline = true;
    bakeryRoot.add(sh);
    bakeryShutter = sh;
  }
  const bakeryEmberCore = new THREE.Mesh(
    mergeColoredParts([{ geom: new THREE.SphereGeometry(0.28, 10, 8), color: '#FFB84D', matrix: makeMatrix([0, 0, 0]) }]),
    sharedGlowMat
  );
  bakeryEmberCore.position.set(0.85, 1.32, 1.82);
  bakeryEmberCore.userData.skipOutline = true;
  bakeryRoot.add(bakeryEmberCore);
  placeLandmarkSign(2, [bCoord.x - 2.2, bakeryY + 1.85, bCoord.z + 1.9], bCoord.rotY + 0.55, 1.75, 0.30);

  // Oak Waterwheel & Millhouse (`waterwheel_mill.glb`)
  const mCoord = LANDMARK_COORDS.waterwheelMill;
  const millY = sampleTerrainHeight(mCoord.x, mCoord.z);
  const millRoot = millGltf ?? new THREE.Group();
  if (millGltf) styleLandmarkGLB(millRoot, paperTex, 0.010);
  millRoot.position.set(mCoord.x, millY, mCoord.z);
  millRoot.rotation.y = mCoord.rotY;
  group.add(millRoot);

  const wheelPivot = millRoot.getObjectByName('WheelPivot') ?? null;
  const millGearA = millRoot.getObjectByName('GearA') ?? null;
  const millGearB = millRoot.getObjectByName('GearB') ?? null;
  const millHatch = millRoot.getObjectByName('MillHatch') ?? null;
  const sluiceLever = millRoot.getObjectByName('SluiceLever') ?? null;
  placeLandmarkSign(3, [LANDMARK_COORDS.sluiceStandSpot.x + 0.6, millY + 1.45, LANDMARK_COORDS.sluiceStandSpot.z - 0.9], 0.25, 1.75, 0.30);

  // ============================================================================
  // 2. ZONE 2 `CREATION` — Six Verified Interactive 3D Workshops (`Z = -28..-88`)
  // ============================================================================

  // --- 01. MediaForge (`moe_foundry.glb` + 4 Furnaces, Router Chute, Token Orbs, PEFT Plate & 6GB VRAM Bar) ---
  const mfCoord = LANDMARK_COORDS.mediaforge;
  const mfY = sampleTerrainHeight(mfCoord.x, mfCoord.z);
  const mfRoot = new THREE.Group();
  mfRoot.position.set(mfCoord.x, mfY, mfCoord.z);
  mfRoot.rotation.y = mfCoord.rotY;
  group.add(mfRoot);

  if (foundryGltf) {
    styleLandmarkGLB(foundryGltf, paperTex, 0.010);
    mfRoot.add(foundryGltf);
  } else {
    appendOpenPavilionShell(staticShellParts, staticGlowParts, makeMatrix([mfCoord.x, mfY, mfCoord.z], [0, mfCoord.rotY, 0]), '#C9724C', 5.2, 3.6);
  }
  placeLandmarkSign(4, [mfCoord.x + Math.sin(mfCoord.rotY) * 1.9, mfY + 2.88, mfCoord.z + Math.cos(mfCoord.rotY) * 1.9], mfCoord.rotY, 2.35, 0.34);

  // 4 Glowing Expert Hearths (`JSON`, `Math`, `Code`, `Vision`), Overhead Router Chute, PEFT Plate & 6GB VRAM Bar
  const mfHearths: THREE.Mesh[] = [];
  const hearthColors = ['#FF9D42', '#FFD04D', '#62C8B8', '#E97768'];
  for (let i = 0; i < 4; i++) {
    const hx = -1.65 + i * 1.10;
    const flame = new THREE.Mesh(
      mergeColoredParts([{ geom: new THREE.ConeGeometry(0.24, 0.52, 8), color: hearthColors[i], matrix: makeMatrix([0, 0.26, 0]) }]),
      sharedGlowMat
    );
    flame.position.set(hx, 0.52, -0.35);
    flame.userData.skipOutline = true;
    mfRoot.add(flame);
    mfHearths.push(flame);
  }

  const mfRouterChute = foundryGltf?.getObjectByName('RouterChute') ?? (() => {
    const chute = new THREE.Mesh(
      mergeColoredParts([
        { geom: new THREE.BoxGeometry(0.36, 0.16, 1.35), color: '#DFB04B', matrix: makeMatrix([0, -0.1, 0.45], [0.38, 0, 0]) },
        { geom: new THREE.CylinderGeometry(0.18, 0.14, 0.28, 10), color: '#8A5D3B', matrix: makeMatrix([0, 0.12, 0]) },
      ]),
      sharedColoredMat
    );
    chute.position.set(0, 2.05, -0.65);
    chute.userData.skipOutline = true;
    mfRoot.add(chute);
    return chute;
  })();

  const mfPeftPlate = foundryGltf?.getObjectByName('AdapterSlot') ?? (() => {
    const plate = new THREE.Mesh(
      mergeColoredParts([
        { geom: new THREE.BoxGeometry(0.95, 0.26, 0.14), color: '#5DA69E', matrix: makeMatrix([-0.48, 0, 0]) },
        { geom: new THREE.BoxGeometry(0.95, 0.26, 0.14), color: '#E4A84A', matrix: makeMatrix([0.48, 0, 0]) },
      ]),
      sharedColoredMat
    );
    plate.position.set(0, 2.38, 0.55);
    plate.userData.skipOutline = true;
    mfRoot.add(plate);
    return plate;
  })();

  // Physical 6GB RTX 3050 VRAM Mercury Column Bar on right post
  const mfVramBar = new THREE.Mesh(
    mergeColoredParts([{ geom: new THREE.CylinderGeometry(0.09, 0.09, 1.35, 10), color: '#6BD49C', matrix: makeMatrix([0, 0.675, 0]) }]),
    sharedGlowMat
  );
  mfVramBar.position.set(2.25, 0.55, 0.95);
  mfVramBar.userData.skipOutline = true;
  mfRoot.add(mfVramBar);

  const moeTokenCount = 12;
  const moeTokenInst = new THREE.InstancedMesh(new THREE.SphereGeometry(0.10, 10, 8), sharedInstanceGlowMat, moeTokenCount);
  for (let i = 0; i < moeTokenCount; i++) {
    moeTokenInst.setColorAt(i, new THREE.Color(hearthColors[i % 4]));
  }
  if (moeTokenInst.instanceColor) moeTokenInst.instanceColor.needsUpdate = true;
  mfRoot.add(moeTokenInst);

  // --- 02. Odyssey (Open Dispatch Pavilion, 5-City Relief Table, 3 Carriages, Storm Vane & SHA-256 Brass Stamp) ---
  const odCoord = LANDMARK_COORDS.odyssey;
  const odY = sampleTerrainHeight(odCoord.x, odCoord.z);
  const odWorldMat = makeMatrix([odCoord.x, odY, odCoord.z], [0, odCoord.rotY, 0]);
  appendOpenPavilionShell(staticShellParts, staticGlowParts, odWorldMat, '#D4835A', 4.6, 3.5);
  // Sculpted 5-City India Relief Table inside Odyssey
  staticShellParts.push({
    geom: new THREE.BoxGeometry(2.4, 0.72, 1.55),
    color: '#9A6B43',
    matrix: odWorldMat.clone().multiply(makeMatrix([0, 0.62, 0.05])),
  });
  staticShellParts.push({
    geom: new THREE.BoxGeometry(2.22, 0.09, 1.38),
    color: '#A5BE7E',
    matrix: odWorldMat.clone().multiply(makeMatrix([0, 1.01, 0.05])),
  });
  for (const [cx, cz] of [[-0.75, -0.35], [0.0, -0.42], [0.78, -0.28], [-0.45, 0.35], [0.55, 0.38]]) {
    staticShellParts.push({
      geom: new THREE.ConeGeometry(0.11, 0.22, 7),
      color: '#DFB04B',
      matrix: odWorldMat.clone().multiply(makeMatrix([cx, 1.15, cz])),
    });
  }
  placeLandmarkSign(5, [odCoord.x + Math.sin(odCoord.rotY) * 1.85, odY + 2.86, odCoord.z + Math.cos(odCoord.rotY) * 1.85], odCoord.rotY, 2.25, 0.34);

  const odRoot = new THREE.Group();
  odRoot.position.set(odCoord.x, odY, odCoord.z);
  odRoot.rotation.y = odCoord.rotY;
  group.add(odRoot);

  const carriageGeom = mergeColoredParts([
    { geom: new THREE.BoxGeometry(0.22, 0.12, 0.14), color: '#E07D62', matrix: makeMatrix([0, 0.08, 0]) },
    { geom: new THREE.CylinderGeometry(0.04, 0.04, 0.16, 8), color: '#4A372B', matrix: makeMatrix([-0.06, 0.04, 0], [Math.PI / 2, 0, 0]) },
    { geom: new THREE.CylinderGeometry(0.04, 0.04, 0.16, 8), color: '#4A372B', matrix: makeMatrix([0.06, 0.04, 0], [Math.PI / 2, 0, 0]) },
  ]);
  const odCarriages = [0, 1, 2].map(() => {
    const m = new THREE.Mesh(carriageGeom, sharedColoredMat);
    m.userData.skipOutline = true;
    odRoot.add(m);
    return m;
  });

  const odStormCloud = new THREE.Mesh(
    mergeColoredParts([
      { geom: new THREE.IcosahedronGeometry(0.22, 1), color: '#7A869E', matrix: makeMatrix([0, 0, 0], [0, 0, 0], [1.3, 0.75, 0.9]) },
      { geom: new THREE.ConeGeometry(0.06, 0.22, 4), color: '#FFD25A', matrix: makeMatrix([0, -0.20, 0], [Math.PI, 0, 0]) },
    ]),
    sharedColoredMat
  );
  odStormCloud.position.set(0.0, 1.62, -0.42);
  odStormCloud.userData.skipOutline = true;
  odRoot.add(odStormCloud);

  const odBrassStamp = new THREE.Mesh(
    mergeColoredParts([
      { geom: new THREE.CylinderGeometry(0.22, 0.24, 0.10, 14), color: '#E6B74E', matrix: makeMatrix([0, 0.05, 0]) },
      { geom: new THREE.CylinderGeometry(0.06, 0.08, 0.34, 10), color: '#8A5836', matrix: makeMatrix([0, 0.26, 0]) },
      { geom: new THREE.SphereGeometry(0.09, 10, 8), color: '#8A5836', matrix: makeMatrix([0, 0.45, 0]) },
    ]),
    sharedColoredMat
  );
  odBrassStamp.position.set(0.82, 1.52, 0.38);
  odBrassStamp.userData.skipOutline = true;
  odRoot.add(odBrassStamp);

  const odAccessRamp = new THREE.Mesh(
    mergeColoredParts([
      { geom: new THREE.BoxGeometry(0.75, 0.05, 0.18), color: '#65C490', matrix: makeMatrix([-0.25, 0, 0], [0, 0.35, 0]) },
      { geom: new THREE.BoxGeometry(0.75, 0.05, 0.18), color: '#65C490', matrix: makeMatrix([0.35, 0, 0.25], [0, -0.42, 0]) },
    ]),
    sharedGlowMat
  );
  odAccessRamp.position.set(0, 1.07, 0.05);
  odAccessRamp.visible = false;
  odAccessRamp.userData.skipOutline = true;
  odRoot.add(odAccessRamp);

  // --- 03. Sentinel (Willow & 5 Brass Chimes Archway, Articulated Wooden Mannequin, Coarse Box vs 2D Limb CCD) ---
  const snCoord = LANDMARK_COORDS.sentinel;
  const snY = sampleTerrainHeight(snCoord.x, snCoord.z);
  const snWorldMat = makeMatrix([snCoord.x, snY, snCoord.z], [0, snCoord.rotY, 0]);
  appendOpenPavilionShell(staticShellParts, staticGlowParts, snWorldMat, '#8AA868', 4.4, 3.4, false);
  placeLandmarkSign(6, [snCoord.x + Math.sin(snCoord.rotY) * 1.8, snY + 2.86, snCoord.z + Math.cos(snCoord.rotY) * 1.8], snCoord.rotY, 2.25, 0.34);

  const snRoot = new THREE.Group();
  snRoot.position.set(snCoord.x, snY, snCoord.z);
  snRoot.rotation.y = snCoord.rotY;
  group.add(snRoot);

  // Articulated wooden mannequin torso + pivoting arm
  const mannequinBase = new THREE.Mesh(
    mergeColoredParts([
      { geom: new THREE.CylinderGeometry(0.08, 0.12, 0.85, 8), color: '#9D6E45', matrix: makeMatrix([0, 0.72, 0]) },
      { geom: new THREE.CapsuleGeometry(0.18, 0.45, 5, 10), color: '#CFA372', matrix: makeMatrix([0, 1.32, 0]) },
      { geom: new THREE.SphereGeometry(0.14, 10, 8), color: '#DEC8A4', matrix: makeMatrix([0, 1.82, 0]) },
    ]),
    sharedColoredMat
  );
  mannequinBase.position.set(-0.78, 0.28, 0.10);
  mannequinBase.userData.skipOutline = true;
  snRoot.add(mannequinBase);

  const snArmPivot = new THREE.Group();
  snArmPivot.position.set(-0.62, 1.72, 0.10);
  const snArmMesh = new THREE.Mesh(
    mergeColoredParts([
      { geom: new THREE.CapsuleGeometry(0.06, 0.48, 4, 8), color: '#D7AE7E', matrix: makeMatrix([0.28, 0, 0], [0, 0, Math.PI / 2]) },
      { geom: new THREE.CapsuleGeometry(0.052, 0.44, 4, 8), color: '#E2BE92', matrix: makeMatrix([0.76, 0.04, 0], [0, 0, Math.PI / 2 - 0.15]) },
      { geom: new THREE.SphereGeometry(0.075, 8, 8), color: '#62D49C', matrix: makeMatrix([1.04, 0.08, 0]) },
    ]),
    sharedColoredMat
  );
  snArmMesh.userData.skipOutline = true;
  snArmPivot.add(snArmMesh);
  snRoot.add(snArmPivot);

  // Coarse Axis-Aligned Bounding Box (visible in Coarse mode!) vs Floor BEV Homography Polygon
  const snCoarseBox = new THREE.Mesh(
    new THREE.BoxGeometry(1.48, 1.95, 1.05),
    new THREE.MeshBasicMaterial({ color: '#F0784A', wireframe: true, transparent: true, opacity: 0.85 })
  );
  snCoarseBox.position.set(-0.42, 1.25, 0.10);
  snCoarseBox.visible = false;
  snCoarseBox.userData.skipOutline = true;
  snRoot.add(snCoarseBox);

  const snBevPolygon = new THREE.Mesh(
    mergeColoredParts([
      { geom: new THREE.RingGeometry(0.55, 0.88, 6), color: '#58C9A2', matrix: makeMatrix([0.55, 0.30, 0.12], [-Math.PI / 2, 0, 0]) },
    ]),
    sharedGlowMat
  );
  snBevPolygon.userData.skipOutline = true;
  snRoot.add(snBevPolygon);

  const snChimes = [-0.6, -0.2, 0.2, 0.6].map((cx) => {
    const ch = new THREE.Mesh(
      mergeColoredParts([{ geom: new THREE.CylinderGeometry(0.045, 0.055, 0.54, 8), color: '#E8BC52', matrix: makeMatrix([0, -0.27, 0]) }]),
      sharedGlowMat
    );
    ch.position.set(cx + 0.35, 2.48, 0.25);
    ch.userData.skipOutline = true;
    snRoot.add(ch);
    return ch;
  });

  // --- 04. Traffic PSA (4-Channel Pebble Sluice, 28 Rolling Pebbles, Blindspot Hood, Probes & Quantum Null Dial) ---
  const trCoord = LANDMARK_COORDS.trafficPsa;
  const trY = sampleTerrainHeight(trCoord.x, trCoord.z);
  const trWorldMat = makeMatrix([trCoord.x, trY, trCoord.z], [0, trCoord.rotY, 0]);
  // 4-channel wooden cross-sluice table
  staticShellParts.push({ geom: new THREE.BoxGeometry(3.8, 0.22, 0.82), color: '#996A42', matrix: trWorldMat.clone().multiply(makeMatrix([0, 0.55, 0])) });
  staticShellParts.push({ geom: new THREE.BoxGeometry(0.82, 0.22, 3.8), color: '#996A42', matrix: trWorldMat.clone().multiply(makeMatrix([0, 0.55, 0])) });
  staticShellParts.push({ geom: new THREE.CylinderGeometry(0.14, 0.18, 0.55, 8), color: '#BFB6A6', matrix: trWorldMat.clone().multiply(makeMatrix([-1.4, 0.25, 0])) });
  staticShellParts.push({ geom: new THREE.CylinderGeometry(0.14, 0.18, 0.55, 8), color: '#BFB6A6', matrix: trWorldMat.clone().multiply(makeMatrix([1.4, 0.25, 0])) });
  placeLandmarkSign(7, [trCoord.x + Math.sin(trCoord.rotY) * 1.9, trY + 2.25, trCoord.z + Math.cos(trCoord.rotY) * 1.9], trCoord.rotY, 2.35, 0.34);

  const trRoot = new THREE.Group();
  trRoot.position.set(trCoord.x, trY, trCoord.z);
  trRoot.rotation.y = trCoord.rotY;
  group.add(trRoot);

  const pebbleCount = 28;
  const trPebbleInst = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.085, 1), sharedInstanceLitMat, pebbleCount);
  const pebblePalette = ['#E67F65', '#F0C24F', '#65B2AC', '#FAF2DF'];
  for (let i = 0; i < pebbleCount; i++) {
    trPebbleInst.setColorAt(i, new THREE.Color(pebblePalette[i % 4]));
  }
  if (trPebbleInst.instanceColor) trPebbleInst.instanceColor.needsUpdate = true;
  trRoot.add(trPebbleInst);

  const trBlindspotHood = new THREE.Mesh(
    mergeColoredParts([{ geom: new THREE.CylinderGeometry(1.1, 1.35, 0.32, 16, 1, true), color: '#6E5B52', matrix: makeMatrix([0, 0, 0]) }]),
    sharedColoredMat
  );
  trBlindspotHood.position.set(0, 1.45, 0);
  trBlindspotHood.visible = false;
  trBlindspotHood.userData.skipOutline = true;
  trRoot.add(trBlindspotHood);

  const trProbes = new THREE.Mesh(
    mergeColoredParts([
      { geom: new THREE.CylinderGeometry(0.05, 0.05, 0.45, 7), color: '#64D29A', matrix: makeMatrix([-1.55, 0.9, 0]) },
      { geom: new THREE.CylinderGeometry(0.05, 0.05, 0.45, 7), color: '#64D29A', matrix: makeMatrix([1.55, 0.9, 0]) },
      { geom: new THREE.CylinderGeometry(0.05, 0.05, 0.45, 7), color: '#64D29A', matrix: makeMatrix([0, 0.9, -1.55]) },
      { geom: new THREE.CylinderGeometry(0.05, 0.05, 0.45, 7), color: '#64D29A', matrix: makeMatrix([0, 0.9, 1.55]) },
    ]),
    sharedGlowMat
  );
  trProbes.userData.skipOutline = true;
  trRoot.add(trProbes);

  const trQuantumPlaque = new THREE.Mesh(createCarvedSignPlankGeometry(19, 1.65, 0.28, 0.042), signAtlasMat);
  trQuantumPlaque.position.set(0, 1.52, -1.25);
  trQuantumPlaque.visible = false;
  trQuantumPlaque.userData.skipOutline = true;
  trRoot.add(trQuantumPlaque);

  // --- 05. Geosmin (Open Apothecary Counter, Pivoting Two-Pan Brass Scale & Dropping Safety Shield) ---
  const gmCoord = LANDMARK_COORDS.geosmin;
  const gmY = sampleTerrainHeight(gmCoord.x, gmCoord.z);
  const gmWorldMat = makeMatrix([gmCoord.x, gmY, gmCoord.z], [0, gmCoord.rotY, 0]);
  appendOpenPavilionShell(staticShellParts, staticGlowParts, gmWorldMat, '#7DA38C', 4.4, 3.4);
  staticShellParts.push({ geom: new THREE.BoxGeometry(2.5, 0.82, 0.78), color: '#94653E', matrix: gmWorldMat.clone().multiply(makeMatrix([0, 0.66, 0.15])) });
  staticShellParts.push({ geom: new THREE.CylinderGeometry(0.07, 0.11, 0.92, 10), color: '#DFB04B', matrix: gmWorldMat.clone().multiply(makeMatrix([0, 1.52, 0.15])) });
  placeLandmarkSign(8, [gmCoord.x + Math.sin(gmCoord.rotY) * 1.8, gmY + 2.86, gmCoord.z + Math.cos(gmCoord.rotY) * 1.8], gmCoord.rotY, 2.25, 0.34);

  const gmRoot = new THREE.Group();
  gmRoot.position.set(gmCoord.x, gmY, gmCoord.z);
  gmRoot.rotation.y = gmCoord.rotY;
  group.add(gmRoot);

  const gmScaleBeam = new THREE.Group();
  gmScaleBeam.position.set(0, 1.94, 0.15);
  const beamBar = new THREE.Mesh(
    mergeColoredParts([{ geom: new THREE.BoxGeometry(1.56, 0.06, 0.06), color: '#E6B74E', matrix: makeMatrix([0, 0, 0]) }]),
    sharedColoredMat
  );
  beamBar.userData.skipOutline = true;
  gmScaleBeam.add(beamBar);

  const panGeom = mergeColoredParts([
    { geom: new THREE.CylinderGeometry(0.26, 0.22, 0.05, 14), color: '#E8BC52', matrix: makeMatrix([0, -0.45, 0]) },
    { geom: new THREE.CylinderGeometry(0.015, 0.015, 0.45, 5), color: '#C89B3C', matrix: makeMatrix([-0.16, -0.22, 0]) },
    { geom: new THREE.CylinderGeometry(0.015, 0.015, 0.45, 5), color: '#C89B3C', matrix: makeMatrix([0.16, -0.22, 0]) },
    { geom: new THREE.CylinderGeometry(0.06, 0.06, 0.18, 8), color: '#6CC4B8', matrix: makeMatrix([0, -0.34, 0]) },
  ]);
  const gmPanL = new THREE.Mesh(panGeom, sharedColoredMat);
  gmPanL.position.set(-0.72, 0, 0);
  gmPanL.userData.skipOutline = true;
  const gmPanR = new THREE.Mesh(panGeom, sharedColoredMat);
  gmPanR.position.set(0.72, 0, 0);
  gmPanR.userData.skipOutline = true;
  gmScaleBeam.add(gmPanL, gmPanR);
  gmRoot.add(gmScaleBeam);

  // Carved Wooden `"HOLD — UNABLE TO ASSESS"` Safety Shield that drops decisively when labs are missing!
  const gmSafetyShield = new THREE.Mesh(createCarvedSignPlankGeometry(10, 1.82, 0.36, 0.052), signAtlasMat);
  gmSafetyShield.position.set(0, 2.38, 0.62);
  gmSafetyShield.userData.skipOutline = true;
  gmRoot.add(gmSafetyShield);

  // --- 06. OceanXAI (Sounding Dock, 15-Depth Brass Winch, Bobbing Glass Buoy & 15 Underwater Thermocline Rings) ---
  const oxCoord = LANDMARK_COORDS.oceanxai;
  const oxY = sampleTerrainHeight(oxCoord.x, oxCoord.z);
  const oxWorldMat = makeMatrix([oxCoord.x, oxY, oxCoord.z], [0, oxCoord.rotY, 0]);
  staticShellParts.push({ geom: new THREE.BoxGeometry(2.6, 0.16, 3.2), color: '#9E7048', matrix: oxWorldMat.clone().multiply(makeMatrix([0.65, 0.22, 0])) });
  staticShellParts.push({ geom: new THREE.BoxGeometry(0.18, 1.15, 0.18), color: '#845836', matrix: oxWorldMat.clone().multiply(makeMatrix([0.95, 0.78, 0.65])) });
  staticShellParts.push({ geom: new THREE.BoxGeometry(0.18, 1.15, 0.18), color: '#845836', matrix: oxWorldMat.clone().multiply(makeMatrix([0.95, 0.78, -0.65])) });
  placeLandmarkSign(9, [oxCoord.x - 0.6, oxY + 2.15, oxCoord.z + 1.1], oxCoord.rotY, 2.25, 0.34);

  const oxRoot = new THREE.Group();
  oxRoot.position.set(oxCoord.x, oxY, oxCoord.z);
  oxRoot.rotation.y = oxCoord.rotY;
  group.add(oxRoot);

  const oxWinchDrum = new THREE.Mesh(
    mergeColoredParts([
      { geom: new THREE.CylinderGeometry(0.22, 0.22, 1.05, 12), color: '#DFB04B', matrix: makeMatrix([0, 0, 0], [Math.PI / 2, 0, 0]) },
      { geom: new THREE.BoxGeometry(0.08, 0.48, 0.08), color: '#8A5A36', matrix: makeMatrix([0, 0.20, 0.62]) },
    ]),
    sharedColoredMat
  );
  oxWinchDrum.position.set(0.95, 1.24, 0);
  oxWinchDrum.userData.skipOutline = true;
  oxRoot.add(oxWinchDrum);

  const poolWorldX = 8.4;
  const poolWorldZ = -83.0;
  const poolWaterY = sampleBrookWaterLevel(poolWorldX, poolWorldZ);

  const oxBuoy = new THREE.Mesh(
    mergeColoredParts([
      { geom: new THREE.SphereGeometry(0.28, 14, 12), color: '#7FE3DF', matrix: makeMatrix([0, 0, 0]) },
      { geom: new THREE.TorusGeometry(0.30, 0.045, 8, 16), color: '#E6B74E', matrix: makeMatrix([0, 0, 0], [Math.PI / 2, 0, 0]) },
      { geom: new THREE.ConeGeometry(0.10, 0.32, 8), color: '#FFE082', matrix: makeMatrix([0, 0.34, 0]) },
    ]),
    sharedGlowMat
  );
  oxBuoy.position.set(poolWorldX, poolWaterY, poolWorldZ);
  oxBuoy.userData.skipOutline = true;
  group.add(oxBuoy);

  const oxRingCount = 15;
  const oxRingGeom = new THREE.TorusGeometry(0.72, 0.032, 7, 20);
  oxRingGeom.rotateX(Math.PI / 2);
  const oxRingInst = new THREE.InstancedMesh(oxRingGeom, sharedInstanceGlowMat, oxRingCount);
  const cSurfWarm = new THREE.Color('#FFAD66');
  const cMidTeal = new THREE.Color('#58D4C6');
  const cDeepBlue = new THREE.Color('#5A8BE8');
  const ringColTmp = new THREE.Color();
  for (let i = 0; i < oxRingCount; i++) {
    const t = i / (oxRingCount - 1);
    if (t < 0.5) ringColTmp.copy(cSurfWarm).lerp(cMidTeal, t * 2);
    else ringColTmp.copy(cMidTeal).lerp(cDeepBlue, (t - 0.5) * 2);
    oxRingInst.setColorAt(i, ringColTmp);
  }
  if (oxRingInst.instanceColor) oxRingInst.instanceColor.needsUpdate = true;
  group.add(oxRingInst);

  // ============================================================================
  // 3. ZONE 3 `CURIOSITY` — Willow Loom, Stone Gate, Mouse Backstage & Cliff Orrery
  // ============================================================================

  // --- Willow Water-Loom (`willow_loom.glb` + 5 Colorful Yarn Spans + Woven Bridge Runner!) ---
  const wlCoord = LANDMARK_COORDS.willowLoom;
  const wlY = sampleTerrainHeight(wlCoord.x, wlCoord.z);
  const wlRoot = new THREE.Group();
  wlRoot.position.set(wlCoord.x, wlY, wlCoord.z);
  wlRoot.rotation.y = wlCoord.rotY;
  group.add(wlRoot);

  if (loomGltf) {
    styleLandmarkGLB(loomGltf, paperTex, 0.010);
    wlRoot.add(loomGltf);
  } else {
    appendOpenPavilionShell(staticShellParts, staticGlowParts, makeMatrix([wlCoord.x, wlY, wlCoord.z], [0, wlCoord.rotY, 0]), '#98B46E', 3.8, 3.2, false);
  }
  placeLandmarkSign(11, [wlCoord.x - 1.4, wlY + 2.55, wlCoord.z + 1.5], wlCoord.rotY, 2.20, 0.32);

  const loomPaddle = loomGltf?.getObjectByName('LoomPaddleWheel') ?? null;
  const loomRoller = loomGltf?.getObjectByName('WarpRollerTop') ?? null;
  const loomBeater = loomGltf?.getObjectByName('BeaterFrame') ?? null;

  // 5 Colorful Tensioned Yarn Ribbons stretching from Willow Loom toward the stream posts (`05 - World B`)
  const yarnColors = ['#E87A64', '#F0C351', '#5FB2AC', '#96BA6B', '#FAF0DC'];
  const yarnGeom = new THREE.CylinderGeometry(0.022, 0.022, 3.2, 6);
  yarnGeom.rotateZ(Math.PI / 2);
  const wlYarns = yarnColors.map((hex, idx) => {
    const m = new THREE.Mesh(
      mergeColoredParts([{ geom: yarnGeom, color: hex, matrix: makeMatrix([0, 0, 0]) }]),
      sharedGlowMat
    );
    m.position.set(-1.6, 1.05 - idx * 0.06, -0.5 + idx * 0.25);
    m.userData.skipOutline = true;
    wlRoot.add(m);
    return m;
  });

  // Glowing Woven Patterned Runner unfurling across Pattern Garden Footbridge #2 (`[0.5, y, -98.5]`)!
  const wlWovenRunner = new THREE.Mesh(
    mergeColoredParts([
      { geom: new THREE.BoxGeometry(1.15, 0.03, 4.2), color: '#E8836B', matrix: makeMatrix([0, 0, 0]) },
      { geom: new THREE.BoxGeometry(0.75, 0.035, 4.18), color: '#F2C95A', matrix: makeMatrix([0, 0.004, 0]) },
      { geom: new THREE.BoxGeometry(0.32, 0.04, 4.16), color: '#5EB4AE', matrix: makeMatrix([0, 0.008, 0]) },
    ]),
    sharedGlowMat
  );
  wlWovenRunner.position.set(0.5, 1.59, -98.5);
  wlWovenRunner.userData.skipOutline = true;
  group.add(wlWovenRunner);

  // --- Three-Gear Stone Arch Gate (`stone_gate.glb` + 3rd Verifier Gear + Swinging Double Oak Doors!) ---
  const sgCoord = LANDMARK_COORDS.stoneGate;
  const sgY = sampleTerrainHeight(sgCoord.x, sgCoord.z);
  const sgRoot = gateGltf ?? new THREE.Group();
  if (gateGltf) styleLandmarkGLB(sgRoot, paperTex, 0.011);
  sgRoot.position.set(sgCoord.x, sgY, sgCoord.z);
  sgRoot.rotation.y = sgCoord.rotY;
  group.add(sgRoot);
  placeLandmarkSign(12, [sgCoord.x + 3.9, sgY + 2.05, sgCoord.z + 0.65], -0.22, 2.35, 0.34);

  const gateGearA = sgRoot.getObjectByName('GateGearA') ?? null;
  const gateGearB = sgRoot.getObjectByName('GateGearB') ?? null;
  const gateGearC = new THREE.Mesh(
    mergeColoredParts([
      { geom: new THREE.TorusGeometry(0.28, 0.06, 8, 14), color: '#64C99E', matrix: makeMatrix([0, 0, 0]) },
      { geom: new THREE.CylinderGeometry(0.12, 0.12, 0.12, 10), color: '#DFB04B', matrix: makeMatrix([0, 0, 0], [Math.PI / 2, 0, 0]) },
    ]),
    sharedGlowMat
  );
  gateGearC.position.set(0.02, 1.98, 0.24);
  gateGearC.userData.skipOutline = true;
  sgRoot.add(gateGearC);

  // Hinged exterior double oak doors flanking the stone arch
  const gateDoorGeom = mergeColoredParts([
    { geom: new THREE.BoxGeometry(0.84, 2.55, 0.09), color: '#8A5A36', matrix: makeMatrix([0.42, 1.28, 0]) },
    { geom: new THREE.BoxGeometry(0.76, 0.10, 0.12), color: '#5A4336', matrix: makeMatrix([0.42, 0.65, 0]) },
    { geom: new THREE.BoxGeometry(0.76, 0.10, 0.12), color: '#5A4336', matrix: makeMatrix([0.42, 1.95, 0]) },
  ]);
  const sgDoorL = new THREE.Mesh(gateDoorGeom, sharedColoredMat);
  sgDoorL.position.set(-1.55, 0.05, 0.28);
  sgDoorL.userData.skipOutline = true;
  const sgDoorR = new THREE.Mesh(gateDoorGeom, sharedColoredMat);
  sgDoorR.scale.x = -1;
  sgDoorR.position.set(1.55, 0.05, 0.28);
  sgDoorR.userData.skipOutline = true;
  sgRoot.add(sgDoorL, sgDoorR);

  // --- Foundation Mouse-Door & Cutaway Backstage Cabin (`[-5.4, y, -104.5]`) ---
  const mbCoord = LANDMARK_COORDS.mouseBackstage;
  const mbY = sampleTerrainHeight(mbCoord.x, mbCoord.z);
  const mbWorldMat = makeMatrix([mbCoord.x, mbY, mbCoord.z], [0, mbCoord.rotY, 0]);
  appendOpenPavilionShell(staticShellParts, staticGlowParts, mbWorldMat, '#A48D6E', 3.8, 3.2);
  placeLandmarkSign(13, [mbCoord.x + Math.sin(mbCoord.rotY) * 1.7, mbY + 2.75, mbCoord.z + Math.cos(mbCoord.rotY) * 1.7], mbCoord.rotY, 2.20, 0.32);

  const mbTurntable = new THREE.Mesh(
    mergeColoredParts([
      { geom: new THREE.CylinderGeometry(0.72, 0.78, 0.10, 16), color: '#9E6E44', matrix: makeMatrix([0, 0.05, 0]) },
      { geom: new THREE.TorusGeometry(0.24, 0.05, 6, 9), color: '#D4765C', matrix: makeMatrix([-0.24, 0.24, 0], [0.4, 0.3, 0]) },
      { geom: new THREE.BoxGeometry(0.28, 0.28, 0.28), color: '#7898A8', matrix: makeMatrix([0.24, 0.24, 0.1], [0, 0.5, 0]) },
      { geom: new THREE.SphereGeometry(0.13, 10, 8), color: '#FFE285', matrix: makeMatrix([0, 0.36, -0.15]) },
    ]),
    sharedGlowMat
  );
  mbTurntable.position.set(mbCoord.x, mbY + 0.32, mbCoord.z);
  mbTurntable.userData.skipOutline = true;
  group.add(mbTurntable);

  // --- High Cliffside Brass Stargazer Orrery (`[17.5, +9.5m, -107.0]` — Moth Flight Perch!) ---
  const orCoord = LANDMARK_COORDS.stargazerOrrery;
  const orY = sampleTerrainHeight(orCoord.x, orCoord.z);
  const orWorldMat = makeMatrix([orCoord.x, orY, orCoord.z], [0, orCoord.rotY, 0]);
  staticShellParts.push({ geom: new THREE.CylinderGeometry(1.65, 1.95, 0.32, 18), color: '#C8BFB2', matrix: orWorldMat.clone().multiply(makeMatrix([0, 0.16, 0])) });
  staticShellParts.push({ geom: new THREE.CylinderGeometry(0.24, 0.36, 1.05, 12), color: '#B4AA9B', matrix: orWorldMat.clone().multiply(makeMatrix([0, 0.82, 0])) });
  placeLandmarkSign(14, [orCoord.x - 1.5, orY + 1.15, orCoord.z + 1.4], orCoord.rotY, 2.15, 0.32);

  const orRoot = new THREE.Group();
  orRoot.position.set(orCoord.x, orY + 1.85, orCoord.z);
  orRoot.rotation.y = orCoord.rotY;
  group.add(orRoot);

  const orRingArgon = new THREE.Mesh(
    mergeColoredParts([{ geom: new THREE.TorusGeometry(0.92, 0.048, 8, 28), color: '#E8BC52', matrix: makeMatrix([0, 0, 0]) }]),
    sharedGlowMat
  );
  orRingArgon.userData.skipOutline = true;
  const orRingPilot = new THREE.Mesh(
    mergeColoredParts([
      { geom: new THREE.TorusGeometry(0.66, 0.040, 8, 24), color: '#68D0C4', matrix: makeMatrix([0, 0, 0]) },
      { geom: new THREE.CylinderGeometry(0.04, 0.065, 0.92, 8), color: '#DFB04B', matrix: makeMatrix([0, 0, 0], [Math.PI / 2, 0, 0.35]) },
    ]),
    sharedGlowMat
  );
  orRingPilot.userData.skipOutline = true;
  const orCoreSun = new THREE.Mesh(
    mergeColoredParts([{ geom: new THREE.SphereGeometry(0.18, 12, 10), color: '#FFE07D', matrix: makeMatrix([0, 0, 0]) }]),
    sharedGlowMat
  );
  orCoreSun.userData.skipOutline = true;
  orRoot.add(orRingArgon, orRingPilot, orCoreSun);

  // ============================================================================
  // 4. ZONE 4 `EDUCATION` — 3 Scholar's Terrace Pavilions (`Z = -120..-144`)
  // ============================================================================
  const spawnPavilion = (coord: { x: number; z: number; rotY: number }, signRow: number, fallbackRoof: string): THREE.Group => {
    const py = sampleTerrainHeight(coord.x, coord.z);
    const root = new THREE.Group();
    root.position.set(coord.x, py, coord.z);
    root.rotation.y = coord.rotY;
    group.add(root);
    if (pavilionGltf) {
      const inst = pavilionGltf.clone(true);
      styleLandmarkGLB(inst, paperTex, 0.010);
      root.add(inst);
    } else {
      appendOpenPavilionShell(staticShellParts, staticGlowParts, makeMatrix([coord.x, py, coord.z], [0, coord.rotY, 0]), fallbackRoof, 4.8, 3.8, false);
      staticShellParts.push({
        geom: new THREE.BoxGeometry(2.2, 0.78, 1.05),
        color: '#9A6B43',
        matrix: makeMatrix([coord.x, py, coord.z], [0, coord.rotY, 0]).multiply(makeMatrix([0, 0.64, 0])),
      });
    }
    placeLandmarkSign(
      signRow,
      [coord.x + Math.sin(coord.rotY) * 2.05, py + 2.95, coord.z + Math.cos(coord.rotY) * 2.05],
      coord.rotY,
      2.55,
      0.36
    );
    return root;
  };

  // 01. VNR VJIET (`B.Tech CSE-DS, 2nd Yr 2nd Sem` + Interactive `PatchPath Universal` Truss & Breadboard)
  const vnrRoot = spawnPavilion(LANDMARK_COORDS.vnrVjiet, 15, '#D27D56');
  const vnrTruss = new THREE.Mesh(
    mergeColoredParts([
      { geom: new THREE.BoxGeometry(1.35, 0.055, 0.24), color: '#C89B5E', matrix: makeMatrix([0, 0, 0]) },
      { geom: new THREE.BoxGeometry(0.95, 0.05, 0.22), color: '#C89B5E', matrix: makeMatrix([0, 0.34, 0]) },
      { geom: new THREE.BoxGeometry(0.05, 0.42, 0.20), color: '#A57544', matrix: makeMatrix([-0.42, 0.17, 0], [0, 0, -0.52]) },
      { geom: new THREE.BoxGeometry(0.05, 0.42, 0.20), color: '#A57544', matrix: makeMatrix([0.42, 0.17, 0], [0, 0, 0.52]) },
      { geom: new THREE.BoxGeometry(0.05, 0.38, 0.20), color: '#64CD9A', matrix: makeMatrix([-0.15, 0.17, 0], [0, 0, 0.42]) },
      { geom: new THREE.BoxGeometry(0.05, 0.38, 0.20), color: '#64CD9A', matrix: makeMatrix([0.15, 0.17, 0], [0, 0, -0.42]) },
    ]),
    sharedGlowMat
  );
  vnrTruss.position.set(-0.38, 1.06, 0.05);
  vnrTruss.userData.skipOutline = true;
  const vnrWeight = new THREE.Mesh(
    mergeColoredParts([{ geom: new THREE.CylinderGeometry(0.14, 0.17, 0.20, 12), color: '#DFB04B', matrix: makeMatrix([0, 0.10, 0]) }]),
    sharedColoredMat
  );
  vnrWeight.position.set(-0.38, 1.56, 0.05);
  vnrWeight.userData.skipOutline = true;
  const vnrBreadboard = new THREE.Mesh(
    mergeColoredParts([
      { geom: new THREE.BoxGeometry(0.68, 0.05, 0.46), color: '#2E6E5E', matrix: makeMatrix([0, 0, 0]) },
      { geom: new THREE.SphereGeometry(0.055, 8, 8), color: '#FFE270', matrix: makeMatrix([-0.18, 0.05, 0]) },
      { geom: new THREE.SphereGeometry(0.055, 8, 8), color: '#62E3C4', matrix: makeMatrix([0.0, 0.05, 0.08]) },
      { geom: new THREE.SphereGeometry(0.055, 8, 8), color: '#FF9868', matrix: makeMatrix([0.18, 0.05, -0.06]) },
    ]),
    sharedGlowMat
  );
  vnrBreadboard.position.set(0.58, 1.08, 0.12);
  vnrBreadboard.userData.skipOutline = true;
  vnrRoot.add(vnrTruss, vnrWeight, vnrBreadboard);

  // 02. Sri Chaitanya Mihira Bhavan, Miyapur (Spinning Brass Polyhedra & Equilibrium Math Beam)
  const sriRoot = spawnPavilion(LANDMARK_COORDS.sriChaitanya, 16, '#88A66E');
  const sriPolyhedra = new THREE.Mesh(
    mergeColoredParts([
      { geom: new THREE.IcosahedronGeometry(0.28, 0), color: '#E8BC52', matrix: makeMatrix([0, 0, 0]) },
      { geom: new THREE.TorusGeometry(0.38, 0.028, 7, 20), color: '#6AC4BA', matrix: makeMatrix([0, 0, 0], [0.6, 0.4, 0]) },
    ]),
    sharedGlowMat
  );
  sriPolyhedra.position.set(-0.42, 1.48, 0.05);
  sriPolyhedra.userData.skipOutline = true;
  const sriBeam = new THREE.Mesh(
    mergeColoredParts([
      { geom: new THREE.BoxGeometry(1.12, 0.05, 0.08), color: '#DFB04B', matrix: makeMatrix([0, 0, 0]) },
      { geom: new THREE.BoxGeometry(0.14, 0.14, 0.14), color: '#E27D62', matrix: makeMatrix([-0.38, 0.09, 0]) },
      { geom: new THREE.BoxGeometry(0.14, 0.14, 0.14), color: '#62C89B', matrix: makeMatrix([0.38, 0.09, 0]) },
    ]),
    sharedColoredMat
  );
  sriBeam.position.set(0.45, 1.32, 0.08);
  sriBeam.userData.skipOutline = true;
  sriRoot.add(sriPolyhedra, sriBeam);

  // 03. Jeevadan High School, Kamareddy (Swinging Courtyard Brass Bell & Spinning Painted Globe)
  const jvRoot = spawnPavilion(LANDMARK_COORDS.jeevadanSchool, 17, '#C98A5B');
  const jvBellPivot = jvRoot.getObjectByName('PavilionBell') ?? (() => {
    const bell = new THREE.Mesh(
      mergeColoredParts([
        { geom: new THREE.CylinderGeometry(0.10, 0.28, 0.38, 14), color: '#EAB94C', matrix: makeMatrix([0, -0.22, 0]) },
        { geom: new THREE.SphereGeometry(0.075, 8, 8), color: '#9E6E38', matrix: makeMatrix([0, -0.44, 0]) },
      ]),
      sharedGlowMat
    );
    bell.position.set(0, 2.52, 1.25);
    bell.userData.skipOutline = true;
    jvRoot.add(bell);
    return bell;
  })();
  const jvGlobe = new THREE.Mesh(
    mergeColoredParts([
      { geom: new THREE.SphereGeometry(0.28, 14, 12), color: '#6EB2B8', matrix: makeMatrix([0, 0, 0]) },
      { geom: new THREE.IcosahedronGeometry(0.286, 1), color: '#8BB46E', matrix: makeMatrix([0, 0, 0], [0.4, 0.8, 0], [0.96, 0.82, 0.92]) },
      { geom: new THREE.TorusGeometry(0.34, 0.025, 6, 18), color: '#DFB04B', matrix: makeMatrix([0, 0, 0], [0, Math.PI / 2, 0.41]) },
    ]),
    sharedColoredMat
  );
  jvGlobe.position.set(0.0, 1.44, 0.08);
  jvGlobe.userData.skipOutline = true;
  jvRoot.add(jvGlobe);

  // ============================================================================
  // 5. ZONE 5 `CONNECT` — Pastel Dusk Lakeside Bridge, Rowboats & Lantern Postbox
  // ============================================================================
  const lbCoord = LANDMARK_COORDS.lakesideBridge;
  const lbRoot = bridgeGltf ?? new THREE.Group();
  if (bridgeGltf) {
    styleLandmarkGLB(lbRoot, paperTex, 0.011);
    lbRoot.updateMatrixWorld(true);
    let localCrownY = -Infinity;
    const tmpV = new THREE.Vector3();
    lbRoot.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (!m.isMesh || m.name.endsWith('_PencilInk')) return;
      const posAttr = m.geometry?.attributes?.position as THREE.BufferAttribute | undefined;
      if (!posAttr) return;
      for (let i = 0; i < posAttr.count; i++) {
        tmpV.fromBufferAttribute(posAttr, i).applyMatrix4(m.matrixWorld);
        if (Math.abs(tmpV.x) < 0.65 && Math.abs(tmpV.z) < 0.65 && tmpV.y > localCrownY) {
          localCrownY = tmpV.y;
        }
      }
    });
    const targetWorldCrownY = 0.32 + 1.52; // Matches BRIDGE_SPANS[2] (+1.84m) in terrain.ts!
    const bridgeBaseY = Number.isFinite(localCrownY) ? targetWorldCrownY - localCrownY : 0.02;
    lbRoot.position.set(lbCoord.x, bridgeBaseY, lbCoord.z);
  } else {
    // Sculpted arched cobble stone bridge fallback matching `06 - World C`
    const bMat = makeMatrix([lbCoord.x, 0, lbCoord.z]);
    for (let i = 0; i < 15; i++) {
      const u = (i / 14) * 2 - 1;
      const bz = u * 4.4;
      const by = 0.28 + 1.52 * Math.max(0, 1 - u * u);
      staticShellParts.push({ geom: new THREE.BoxGeometry(3.35, 0.36, 0.72), color: '#BFB7AC', matrix: bMat.clone().multiply(makeMatrix([0, by, bz])) });
      staticShellParts.push({ geom: new THREE.BoxGeometry(0.28, 0.58, 0.72), color: '#CCC4B8', matrix: bMat.clone().multiply(makeMatrix([-1.55, by + 0.38, bz])) });
      staticShellParts.push({ geom: new THREE.BoxGeometry(0.28, 0.58, 0.72), color: '#CCC4B8', matrix: bMat.clone().multiply(makeMatrix([1.55, by + 0.38, bz])) });
    }
  }
  const bridgePierDoor = lbRoot.getObjectByName('MousePierDoor') ?? null;
  const bridgeIronLantern = lbRoot.getObjectByName('BridgeLantern') ?? null;
  if (bridgePierDoor) {
    bridgePierDoor.rotation.y = 0.68; // Invitingly ajar for 3 · Mouse!
  }
  group.add(lbRoot);

  // Lightable Dusk Bridge & Pier Lantern Orbs
  const duskLanternMeshes = [
    [1.68, 1.48, -153.5],
    [-1.68, 1.75, -155.0],
    [-4.8, LAKESIDE_WATER_LEVEL + 1.05, -153.4],
    [5.2, LAKESIDE_WATER_LEVEL + 1.05, -153.8],
  ].map(([lx, ly, lz]) => {
    const m = new THREE.Mesh(
      mergeColoredParts([
        { geom: new THREE.CylinderGeometry(0.04, 0.05, 0.65, 6), color: '#4A3D38', matrix: makeMatrix([0, -0.32, 0]) },
        { geom: new THREE.SphereGeometry(0.14, 10, 8), color: '#FFE082', matrix: makeMatrix([0, 0.05, 0]) },
      ]),
      sharedGlowMat
    );
    m.position.set(lx, ly, lz);
    m.userData.skipOutline = true;
    group.add(m);
    return m;
  });

  // 2 Bobbing Wooden Rowboats moored beside the west & east piers (`06 - World C`!)
  const boatGeom = mergeColoredParts([
    { geom: new THREE.CylinderGeometry(0.55, 0.38, 1.85, 10), color: '#A47248', matrix: makeMatrix([0, 0.12, 0], [Math.PI / 2, 0, 0], [1.0, 1.0, 0.42]) },
    { geom: new THREE.BoxGeometry(0.76, 0.06, 0.24), color: '#8A5B36', matrix: makeMatrix([0, 0.22, 0]) },
  ]);
  const rowboatEast = new THREE.Mesh(boatGeom, sharedColoredMat);
  rowboatEast.position.set(6.5, LAKESIDE_WATER_LEVEL + 0.02, -153.2);
  rowboatEast.rotation.y = 0.48;
  rowboatEast.userData.skipOutline = true;
  const rowboatWest = new THREE.Mesh(boatGeom, sharedColoredMat);
  rowboatWest.position.set(-6.2, LAKESIDE_WATER_LEVEL + 0.02, -152.9);
  rowboatWest.rotation.y = -0.52;
  rowboatWest.userData.skipOutline = true;
  group.add(rowboatEast, rowboatWest);

  // Carved Oak & Brass Lantern Postbox (`[2.25, y, -150.1]`)
  const pbCoord = LANDMARK_COORDS.lanternPostbox;
  const pbY = sampleTerrainHeight(pbCoord.x, pbCoord.z);
  const pbMat = makeMatrix([pbCoord.x, pbY, pbCoord.z], [0, pbCoord.rotY, 0]);
  staticShellParts.push({ geom: new THREE.CylinderGeometry(0.09, 0.12, 1.15, 8), color: '#8A5B36', matrix: pbMat.clone().multiply(makeMatrix([0, 0.55, 0])) });
  staticShellParts.push({ geom: new THREE.BoxGeometry(0.54, 0.44, 0.68), color: '#B47E52', matrix: pbMat.clone().multiply(makeMatrix([0, 1.28, 0])) });
  staticGlowParts.push({ geom: new THREE.BoxGeometry(0.32, 0.18, 0.08), color: '#FAF4E6', matrix: pbMat.clone().multiply(makeMatrix([0, 1.26, 0.33])) });
  placeLandmarkSign(18, [pbCoord.x, pbY + 1.76, pbCoord.z], pbCoord.rotY, 1.55, 0.28);

  const pbFlag = new THREE.Mesh(
    mergeColoredParts([
      { geom: new THREE.BoxGeometry(0.04, 0.34, 0.04), color: '#DFB04B', matrix: makeMatrix([0, 0.17, 0]) },
      { geom: new THREE.BoxGeometry(0.04, 0.14, 0.20), color: '#E4785E', matrix: makeMatrix([0, 0.28, 0.08]) },
    ]),
    sharedGlowMat
  );
  pbFlag.position.set(pbCoord.x + 0.28, pbY + 1.32, pbCoord.z);
  pbFlag.rotation.x = 1.2;
  pbFlag.userData.skipOutline = true;
  group.add(pbFlag);

  // ============================================================================
  // 6. ALL 8 MINIATURE `0.45m` MOUSE-DOORS & BACKSTAGE DIORAMAS + MERGED SHELLS
  // ============================================================================
  const mouseDoorConfigs: Array<{
    id: string;
    parent: LandmarkId;
    door: [number, number];
    room: [number, number];
    floorY: number;
    label: string;
    note: string;
  }> = [
    {
      id: 'bakery-mouse',
      parent: 'bakery',
      door: [6.7, -9.0],
      room: [8.5, -9.5],
      floorY: 0.56,
      label: 'Bakery Hearth Cellar (0.45m)',
      note: 'Warm sourdough starter jars rest beside hand-measured hydration logs.',
    },
    {
      id: 'mill-mouse',
      parent: 'waterwheel',
      door: [-10.2, -18.8],
      room: [-11.9, -20.2],
      floorY: 1.52,
      label: 'Under-Mill Gear Nook (0.45m)',
      note: 'Count every tooth by eye before trusting downstream torque.',
    },
    {
      id: 'mediaforge-mouse',
      parent: 'mediaforge',
      door: [-4.4, -37.2],
      room: [-6.6, -38.0],
      floorY: 1.10,
      label: 'MediaForge Zero-Masking Graveyard',
      note: 'Dense zero-masking saved 0 MB VRAM on RTX 3050; only physical FFN tensor slicing cut memory.',
    },
    {
      id: 'odyssey-mouse',
      parent: 'odyssey',
      door: [3.6, -46.4],
      room: [5.7, -47.0],
      floorY: 1.18,
      label: 'Odyssey SYN-07 Catalog Vault',
      note: 'Strictly synthetic India/SYN-07 schedules — zero live GDS or payment API calls.',
    },
    {
      id: 'geosmin-mouse',
      parent: 'geosmin',
      door: [-4.0, -73.4],
      room: [-6.1, -74.0],
      floorY: 1.32,
      label: 'Geosmin Abstention Ledger',
      note: '20 synthetic safety scenarios: abstaining on missing labs beats confident guessing.',
    },
    {
      id: 'willow-loom-mouse',
      parent: 'willow-loom',
      door: [3.1, -97.4],
      room: [4.8, -98.0],
      floorY: 0.95,
      label: 'Under-Loom Tension Nook',
      note: 'Changing five unverified variables at once hides which thread snapped.',
    },
    {
      id: 'backstage-mouse',
      parent: 'mouse-backstage',
      door: [-3.4, -104.2],
      room: [-5.4, -104.5],
      floorY: 1.48,
      label: 'Pip’s Backstage Prototype Room',
      note: 'Every discarded hypothesis and negative result stays preserved underneath the floorboards.',
    },
    {
      id: 'bridge-pier-mouse',
      parent: 'lakeside-bridge',
      door: [1.95, -152.9],
      room: [0.72, -152.9],
      floorY: LAKESIDE_WATER_LEVEL + 0.14,
      label: 'Stone Bridge Pier Mouse-Door (0.45m)',
      note: 'Cozy lantern-lit stone abutment hidden right beside the stepping stones of Pastel Lakeside!',
    },
  ];

  const mouseDoors: MouseDoorPortal[] = mouseDoorConfigs.map((cfg) => {
    const camPos = appendMouseDoorDiorama(
      staticShellParts,
      staticGlowParts,
      cfg.door[0],
      cfg.door[1],
      cfg.room[0],
      cfg.room[1],
      cfg.floorY
    );
    return {
      id: cfg.id,
      parentLandmarkId: cfg.parent,
      entrancePos: [cfg.door[0], cfg.floorY, cfg.door[1]],
      interiorPos: [cfg.room[0], cfg.floorY, cfg.room[1]],
      interiorCamPos: camPos,
      interiorLookAt: [cfg.room[0], cfg.floorY + 0.24, cfg.room[1]],
      doorHeight: 0.45,
      label: cfg.label,
      honestBackstageNote: cfg.note,
    };
  });

  // Finalize single merged Workshop/Pavilion/Mouse-Room static shell (1 Mesh + 1 Outline = 2 draw calls!)
  const mergedWorkshopsMesh = new THREE.Mesh(mergeColoredParts(staticShellParts), sharedColoredMat);
  mergedWorkshopsMesh.name = 'CustomWorkshopsAndMouseRooms';
  mergedWorkshopsMesh.castShadow = true;
  mergedWorkshopsMesh.receiveShadow = true;
  attachPencilOutlines(mergedWorkshopsMesh, 0.009);
  group.add(mergedWorkshopsMesh);

  const mergedGlowMesh = new THREE.Mesh(mergeColoredParts(staticGlowParts), sharedGlowMat);
  mergedGlowMesh.name = 'WorkshopLanternCores';
  mergedGlowMesh.userData.skipOutline = true;
  group.add(mergedGlowMesh);

  const mergedSignsMesh = new THREE.Mesh(mergeUVGeometries(signPlankItems), signAtlasMat);
  mergedSignsMesh.name = 'ValleyCarvedSignboards';
  mergedSignsMesh.userData.skipOutline = true;
  mergedSignsMesh.castShadow = true;
  group.add(mergedSignsMesh);

  // Two reusable warm PointLights dynamically tracking the 2 nearest landmarks to the player!
  const nearLightA = new THREE.PointLight('#FFB960', 1.45, 9.5, 1.6);
  const nearLightB = new THREE.PointLight('#FFD07A', 1.25, 8.5, 1.6);
  group.add(nearLightA, nearLightB);

  // ============================================================================
  // 7. DIEGETIC MEDALLIONS (1 InstancedMesh = 1 Draw Call!) & 17 SPOT DESCRIPTORS
  // ============================================================================
  const frontCam = (cx: number, cy: number, cz: number, rotY: number, dist = 5.6, h = 2.25, lookH = 1.45) => {
    const fx = Math.sin(rotY);
    const fz = Math.cos(rotY);
    return {
      camPos: new THREE.Vector3(cx + fx * dist, cy + h, cz + fz * dist),
      lookAt: new THREE.Vector3(cx, cy + lookH, cz),
      standPos: new THREE.Vector3(cx + fx * 3.1, sampleWalkableHeight(cx + fx * 3.1, cz + fz * 3.1), cz + fz * 3.1),
      standYaw: rotY + Math.PI,
    };
  };

  const spotSpecs: Array<{
    id: LandmarkId;
    zone: ZoneId;
    label: string;
    pos: THREE.Vector3;
    camPos: THREE.Vector3;
    lookAt: THREE.Vector3;
    standPos?: THREE.Vector3;
    standYaw?: number;
    mouseOnly?: boolean;
    aerialOnly?: boolean;
  }> = [
    {
      id: 'village-sign',
      zone: 'love',
      label: 'Trailhead Sign',
      pos: new THREE.Vector3(signCoord.x + 0.02, signY + 2.52, signCoord.z + 0.02),
      camPos: new THREE.Vector3(signCoord.x + 1.25, signY + 1.75, signCoord.z + 2.95),
      lookAt: new THREE.Vector3(signCoord.x + 0.05, signY + 1.55, signCoord.z),
      standPos: new THREE.Vector3(0.0, sampleWalkableHeight(0.0, 6.8), 6.8),
      standYaw: Math.PI + 0.35,
    },
    {
      id: 'bakery',
      zone: 'love',
      label: 'Open Hearth Bakery',
      pos: new THREE.Vector3(bCoord.x - 1.75, bakeryY + 2.15, bCoord.z + 0.95),
      camPos: new THREE.Vector3(bCoord.x - 5.2, bakeryY + 2.35, bCoord.z + 2.85),
      lookAt: new THREE.Vector3(bCoord.x - 0.3, bakeryY + 1.48, bCoord.z + 0.2),
      standPos: new THREE.Vector3(5.2, sampleWalkableHeight(5.2, -9.2), -9.2),
      standYaw: -1.2,
    },
    {
      id: 'waterwheel',
      zone: 'love',
      label: 'Oak Waterwheel',
      pos: new THREE.Vector3(-9.5, millY + 2.05, -18.0),
      camPos: new THREE.Vector3(-5.8, millY + 2.55, -12.8),
      lookAt: new THREE.Vector3(-10.6, millY + 1.65, -19.6),
      standPos: new THREE.Vector3(LANDMARK_COORDS.sluiceStandSpot.x, sampleWalkableHeight(LANDMARK_COORDS.sluiceStandSpot.x, LANDMARK_COORDS.sluiceStandSpot.z), LANDMARK_COORDS.sluiceStandSpot.z),
      standYaw: Math.atan2(-2.2, -2.0),
    },
    ...([
      ['mediaforge', '01 · MediaForge MoE', mfCoord, mfY],
      ['odyssey', '02 · Odyssey Dispatch', odCoord, odY],
      ['sentinel', '03 · Sentinel CCD', snCoord, snY],
      ['traffic-psa', '04 · Traffic PSA Sluice', trCoord, trY],
      ['geosmin', '05 · Geosmin Scale', gmCoord, gmY],
      ['oceanxai', '06 · OceanXAI Buoy', oxCoord, oxY],
    ] as const).map(([id, label, c, y]) => {
      const f = frontCam(c.x, y, c.z, c.rotY, id === 'oceanxai' ? 6.2 : 5.6, 2.35, id === 'oceanxai' ? 0.65 : 1.38);
      return {
        id,
        zone: 'creation' as ZoneId,
        label,
        pos: new THREE.Vector3(c.x + Math.sin(c.rotY) * 1.95, y + 2.25, c.z + Math.cos(c.rotY) * 1.95),
        camPos: id === 'oceanxai' ? new THREE.Vector3(c.x - 2.4, y + 2.65, c.z + 5.2) : f.camPos,
        lookAt: id === 'oceanxai' ? new THREE.Vector3(poolWorldX - 0.6, poolWaterY + 0.15, poolWorldZ) : f.lookAt,
        standPos: f.standPos,
        standYaw: f.standYaw,
      };
    }),
    (() => {
      const f = frontCam(wlCoord.x, wlY, wlCoord.z, wlCoord.rotY, 5.8, 2.45, 1.25);
      return {
        id: 'willow-loom' as LandmarkId,
        zone: 'curiosity' as ZoneId,
        label: 'Willow Water-Loom',
        pos: new THREE.Vector3(wlCoord.x - 1.1, wlY + 2.25, wlCoord.z + 1.5),
        camPos: new THREE.Vector3(0.4, wlY + 2.75, wlCoord.z + 5.4),
        lookAt: new THREE.Vector3(wlCoord.x - 1.2, wlY + 1.15, wlCoord.z - 0.2),
        standPos: f.standPos,
        standYaw: f.standYaw,
      };
    })(),
    {
      id: 'stone-gate',
      zone: 'curiosity',
      label: 'Three-Gear Stone Gate',
      pos: new THREE.Vector3(sgCoord.x, sgY + 2.55, sgCoord.z + 1.85),
      camPos: new THREE.Vector3(sgCoord.x + 0.6, sgY + 2.45, sgCoord.z + 6.8),
      lookAt: new THREE.Vector3(sgCoord.x, sgY + 1.65, sgCoord.z),
      standPos: new THREE.Vector3(0.0, sampleWalkableHeight(0.0, sgCoord.z + 3.6), sgCoord.z + 3.6),
      standYaw: Math.PI,
    },
    (() => {
      const f = frontCam(mbCoord.x, mbY, mbCoord.z, mbCoord.rotY, 4.8, 1.85, 0.85);
      return {
        id: 'mouse-backstage' as LandmarkId,
        zone: 'curiosity' as ZoneId,
        label: 'Mouse Backstage (0.45m)',
        pos: new THREE.Vector3(mbCoord.x + Math.sin(mbCoord.rotY) * 1.8, mbY + 1.45, mbCoord.z + Math.cos(mbCoord.rotY) * 1.8),
        camPos: f.camPos,
        lookAt: f.lookAt,
        standPos: f.standPos,
        standYaw: f.standYaw,
      };
    })(),
    {
      id: 'stargazer-orrery',
      zone: 'curiosity',
      label: 'Stargazer Cliff Orrery',
      pos: new THREE.Vector3(orCoord.x, STARGAZER_CLIFF.topY + 2.85, orCoord.z),
      camPos: new THREE.Vector3(orCoord.x - 3.6, STARGAZER_CLIFF.topY + 2.65, orCoord.z + 4.4),
      lookAt: new THREE.Vector3(orCoord.x, STARGAZER_CLIFF.topY + 1.75, orCoord.z),
      standPos: new THREE.Vector3(orCoord.x - 1.8, STARGAZER_CLIFF.topY, orCoord.z + 1.8),
      standYaw: -0.65,
      aerialOnly: true,
    },
    ...([
      ['vnr-vjiet', 'VNR VJIET · CSE-DS', LANDMARK_COORDS.vnrVjiet],
      ['sri-chaitanya', 'Sri Chaitanya · Miyapur', LANDMARK_COORDS.sriChaitanya],
      ['jeevadan-school', 'Jeevadan High School', LANDMARK_COORDS.jeevadanSchool],
    ] as const).map(([id, label, c]) => {
      const py = sampleTerrainHeight(c.x, c.z);
      const f = frontCam(c.x, py, c.z, c.rotY, 5.8, 2.35, 1.45);
      return {
        id,
        zone: 'education' as ZoneId,
        label,
        pos: new THREE.Vector3(c.x + Math.sin(c.rotY) * 2.1, py + 2.25, c.z + Math.cos(c.rotY) * 2.1),
        camPos: f.camPos,
        lookAt: f.lookAt,
        standPos: f.standPos,
        standYaw: f.standYaw,
      };
    }),
    {
      id: 'lakeside-bridge',
      zone: 'connect',
      label: 'Pastel Lakeside & Postbox',
      pos: new THREE.Vector3(1.65, pbY + 2.25, -150.8),
      camPos: new THREE.Vector3(-2.4, pbY + 2.75, -146.2),
      lookAt: new THREE.Vector3(1.2, pbY + 1.05, -154.2),
      standPos: new THREE.Vector3(0.4, sampleWalkableHeight(0.4, -149.2), -149.2),
      standYaw: Math.PI,
    },
  ];

  const medallionGeom = mergeColoredParts([
    { geom: new THREE.CylinderGeometry(0.22, 0.22, 0.05, 16), color: '#8D613C', matrix: makeMatrix([0, 0, 0], [Math.PI / 2, 0, 0]) },
    { geom: new THREE.TorusGeometry(0.225, 0.024, 8, 20), color: '#E8B84E', matrix: makeMatrix([0, 0, 0]) },
    { geom: new THREE.OctahedronGeometry(0.085, 0), color: '#FFE084', matrix: makeMatrix([0, 0, 0]) },
  ]);
  const medallionInst = new THREE.InstancedMesh(medallionGeom, sharedGlowMat, spotSpecs.length);
  group.add(medallionInst);

  const hitSphereGeom = new THREE.SphereGeometry(0.85, 8, 8);
  const hitSphereMat = new THREE.MeshBasicMaterial({ visible: false });

  const spots: MechanismSpotDescriptor[] = spotSpecs.map((sp) => {
    const hitMesh = new THREE.Mesh(hitSphereGeom, hitSphereMat);
    hitMesh.position.copy(sp.pos);
    hitMesh.userData.skipOutline = true;
    group.add(hitMesh);

    const anchor = new THREE.Object3D();
    anchor.position.copy(sp.pos);
    group.add(anchor);

    return {
      id: sp.id,
      zone: sp.zone,
      label: sp.label,
      worldPos: sp.pos.clone(),
      inspectCamPos: sp.camPos,
      inspectLookAt: sp.lookAt,
      standPos: sp.standPos,
      standYaw: sp.standYaw,
      hitMesh,
      medallionMesh: anchor,
      interactRadius: sp.aerialOnly ? 6.5 : 5.8,
      mouseOnly: sp.mouseOnly,
      aerialOnly: sp.aerialOnly,
    };
  });

  // ============================================================================
  // 8. LIVE PHYSICAL MECHANISM STATES & `triggerAction(id, actionId)`
  // ============================================================================
  const uiStates = new Map<LandmarkId, ActiveMechanismUIState>();
  for (const sp of spots) {
    uiStates.set(sp.id, getDefaultMechanismState(sp.id));
  }

  let signCompassSpin = 0;
  let bakeryShutterOpen = true;
  let bakeryHearthBoost = 0;
  let sluiceOpen = false;
  let sluiceAnim = 0;
  let millHatchOpen = false;
  let millHatchAnim = 0;

  let moeBalanced = true;
  let moeSlicedPeft = false;
  let moeBatchBurst = 1.0;

  let odStormActive = false;
  let odStampDrop = 0;
  let odStepFree = false;

  let snReachPhase = 1; // 0 = neutral, 1 = near-boundary lean, 2 = true polygon entry
  let snUseCcd = true;
  let snShowBev = true;

  let trMode: 'probes' | 'blindspot' | 'quantum' = 'probes';
  let gmMode: 'verified' | 'missing' | 'zero' = 'zero';

  let oxDiveTarget = 0.72;
  let oxDiveAnim = 0.72;
  let oxCleanHoldout = true;

  let wlSnarled = false;
  let wlWeaveProgress = 1.0;

  let sgTrioMeshed = true;
  let sgDoorAnim = 1.0;
  setStoneGateDoorsOpen(true);

  let mbSpinSpeed = 0.8;
  let orFastSpin = true;
  let orAlignTarget = 0.42;

  let vnrWeightDrop = 1.0;
  let vnrPulseBoost = 0.5;
  let sriFastSpin = true;
  let sriBeamBalanced = true;
  let jvBellSwing = 0.0;
  let jvGlobeSpeed = 0.65;

  let lbLanternsLit = true;
  let lbBoatRock = 0.0;
  let pbChimePulse = 0.0;

  const updateUI = (
    id: LandmarkId,
    liveStatusLine: string,
    activeIds: ReadonlyArray<string>,
    soundCue?: MechanismSoundId
  ): MechanismActionResult => {
    const prev = uiStates.get(id) ?? getDefaultMechanismState(id);
    const actions: MechanismActionPill[] = prev.actions.map((a) => ({
      ...a,
      active: activeIds.includes(a.id),
    }));
    const next: ActiveMechanismUIState = { ...prev, liveStatusLine, actions };
    uiStates.set(id, next);
    return { liveStatusLine, actions, soundCue };
  };

  const triggerAction = (id: LandmarkId, actionId: string): MechanismActionResult => {
    switch (id) {
      case 'village-sign': {
        signCompassSpin = 2.4;
        if (actionId === 'switch-moth-preview') {
          return updateUI(id, 'Press 2 anytime to unfold Lumi’s moth wings and soar up to the y = +9.5m Stargazer Cliff!', ['switch-moth-preview'], 'relay-key-pass');
        }
        return updateUI(id, 'Brass arrow points north along the stream: 6 Living Workshops right ahead, then Curiosity, Study & Dusk Lake.', ['point-projects'], 'sign-knock');
      }
      case 'bakery': {
        if (actionId === 'toggle-shutter') {
          bakeryShutterOpen = !bakeryShutterOpen;
          return updateUI(
            id,
            bakeryShutterOpen
              ? 'Oak bakery shutter swings wide — crusty morning loaves warm the village lane.'
              : 'Oak shutter latched gently to hold the morning oven heat.',
            bakeryShutterOpen ? ['toggle-shutter'] : [],
            'sign-knock'
          );
        }
        bakeryHearthBoost = 1.6;
        return updateUI(id, 'Brick-oven embers flare amber — sourdough steam curls out beneath the linen awning!', bakeryShutterOpen ? ['toggle-shutter', 'stoke-hearth'] : ['stoke-hearth'], 'hearth-crackle');
      }
      case 'waterwheel': {
        if (actionId === 'toggle-sluice') {
          sluiceOpen = !sluiceOpen;
          return updateUI(
            id,
            sluiceOpen
              ? 'Sluice gate pulled wide! Meltwater surges down the oak flume, doubling the 12-paddle wheel & spur gear cadence.'
              : 'Sluice lever eased back — the oak waterwheel settles to an unhurried morning rhythm.',
            [...(sluiceOpen ? ['toggle-sluice'] : []), ...(millHatchOpen ? ['toggle-hatch'] : [])],
            'sluice-lever'
          );
        }
        millHatchOpen = !millHatchOpen;
        return updateUI(
          id,
          millHatchOpen
            ? 'Millhouse inspection hatch swings open, revealing the hand-pegged brass-and-oak gear train inside!'
            : 'Millhouse inspection hatch tucked neatly closed.',
          [...(sluiceOpen ? ['toggle-sluice'] : []), ...(millHatchOpen ? ['toggle-hatch'] : [])],
          'sign-knock'
        );
      }
      case 'mediaforge': {
        if (actionId === 'toggle-balance') {
          moeBalanced = !moeBalanced;
          moeBatchBurst = 1.4;
          return updateUI(
            id,
            moeBalanced
              ? 'Balanced Top-2-of-4 routing active (Load CV 0.022) — tokens spread cleanly across JSON, Math, Code & Vision hearths (255.76 vs 271.74 dense PPL)!'
              : 'Collapsed routing! Chute jams onto Hearth #0 while 3 expert furnaces starve cold.',
            ['route-tokens', ...(moeBalanced ? ['toggle-balance'] : []), ...(moeSlicedPeft ? ['swap-peft'] : [])],
            'moe-bellows'
          );
        }
        if (actionId === 'swap-peft') {
          moeSlicedPeft = !moeSlicedPeft;
          return updateUI(
            id,
            moeSlicedPeft
              ? 'PEFT adapter hot-swapped in 24.32ms + structured FFN sliced (3072 -> 2176) — RTX 3050 6GB VRAM bar drops cleanly (3813 MB QLoRA)!'
              : 'Baseline unsliced plate loaded — note in Mouse room below: dense zero-masking saved 0 MB VRAM.',
            ['route-tokens', ...(moeBalanced ? ['toggle-balance'] : []), ...(moeSlicedPeft ? ['swap-peft'] : [])],
            'moe-peft-swap'
          );
        }
        moeBatchBurst = 1.8;
        return updateUI(
          id,
          'Fresh token batch launched down the overhead Top-2 router chute into the active expert hearths!',
          ['route-tokens', ...(moeBalanced ? ['toggle-balance'] : []), ...(moeSlicedPeft ? ['swap-peft'] : [])],
          'moe-token-route'
        );
      }
      case 'odyssey': {
        if (actionId === 'trigger-storm') {
          odStormActive = !odStormActive;
          return updateUI(
            id,
            odStormActive
              ? 'Monsoon transfer delay triggered! Deterministic SQLite recovery (EC-01..EC-10) switches carriages onto the verified dry corridor.'
              : 'Clear skies restored across all 5 synthetic Indian catalog cities; direct rail & air arcs resumed.',
            [...(odStormActive ? ['trigger-storm'] : []), ...(odStepFree ? ['toggle-access'] : [])],
            'odyssey-reroute'
          );
        }
        if (actionId === 'stamp-approval') {
          odStampDrop = 1.0;
          return updateUI(
            id,
            'SHA-256 Human Approval Stamp dropped! Itinerary locked with deterministic INR/km math and explicit agent sign-off.',
            ['stamp-approval', ...(odStormActive ? ['trigger-storm'] : []), ...(odStepFree ? ['toggle-access'] : [])],
            'odyssey-stamp'
          );
        }
        odStepFree = !odStepFree;
        return updateUI(
          id,
          odStepFree
            ? 'Step-free accessibility filter engaged — emerald level-boarding ramps raised across every transfer stop.'
            : 'Standard synthetic SYN-07 transfer catalog active.',
          [...(odStormActive ? ['trigger-storm'] : []), ...(odStepFree ? ['toggle-access'] : [])],
          'sign-knock'
        );
      }
      case 'sentinel': {
        if (actionId === 'swing-limb') {
          snReachPhase = (snReachPhase + 1) % 3;
          const desc =
            snReachPhase === 1
              ? snUseCcd
                ? 'Mannequin leans near boundary without crossing — 2D Limb-Segment CCD stays calm with zero false alarm!'
                : 'Mannequin leans safely outside, yet the Coarse Bounding Box clips the hazard zone and triggers a noisy false alarm!'
              : snReachPhase === 2
                ? 'Hand segment genuinely crosses the BEV floor polygon — brass safety chimes ring right on time!'
                : 'Mannequin arm retracted to neutral workshop stance.';
          return updateUI(
            id,
            desc,
            ['swing-limb', ...(snUseCcd ? ['toggle-ccd'] : []), ...(snShowBev ? ['toggle-bev'] : [])],
            snReachPhase === 1 && !snUseCcd ? 'sentinel-false-alarm' : 'sentinel-ccd-clear'
          );
        }
        if (actionId === 'toggle-ccd') {
          snUseCcd = !snUseCcd;
          if (snReachPhase === 0) snReachPhase = 1;
          return updateUI(
            id,
            snUseCcd
              ? 'Exact 2D Limb-Segment CCD (17 body + 21 hand joints) active — harmless near-boundary lean no longer false-rings chimes!'
              : 'Coarse Axis-Aligned Box active — watch how elbow/shadow overhang false-alarms the brass chimes!',
            [...(snUseCcd ? ['toggle-ccd'] : []), ...(snShowBev ? ['toggle-bev'] : [])],
            snUseCcd ? 'sentinel-ccd-clear' : 'sentinel-false-alarm'
          );
        }
        snShowBev = !snShowBev;
        return updateUI(
          id,
          snShowBev
            ? '3x3 Bird’s-Eye-View ground homography polygon illuminated on the workshop floor.'
            : 'Floor BEV polygon dimmed to inspect raw wooden mannequin posture.',
          [...(snUseCcd ? ['toggle-ccd'] : []), ...(snShowBev ? ['toggle-bev'] : [])],
          'sign-knock'
        );
      }
      case 'traffic-psa': {
        if (actionId === 'blindspot-55m') {
          trMode = 'blindspot';
          return updateUI(
            id,
            '55m camera blindspot hood lowered — upstream spillback goes unseen and side-channel pebbles pile into a long tail-wait jam!',
            ['blindspot-55m'],
            'traffic-jam'
          );
        }
        if (actionId === 'quantum-compare') {
          trMode = 'quantum';
          return updateUI(
            id,
            'Honest Null Result across 320 SUMO runs: lightweight 65-param classical controller matches/beats VQC, QAOA & quantum kernels!',
            ['quantum-compare'],
            'traffic-quantum-null'
          );
        }
        trMode = 'probes';
        return updateUI(
          id,
          '25% upstream probe floats + residual feedback clear worst-road P95 wait by -10.7% (-20.34s), with a candid +6.13s main-stream tradeoff.',
          ['upstream-probes'],
          'traffic-green-wave'
        );
      }
      case 'geosmin': {
        if (actionId === 'test-missing-labs') {
          gmMode = 'missing';
          return updateUI(
            id,
            'Renal/allergy history missing! Safety latch drops the carved "HOLD — UNABLE TO ASSESS" shield instead of guessing.',
            ['test-missing-labs'],
            'geosmin-safety-latch'
          );
        }
        if (actionId === 'weigh-complete') {
          gmMode = 'verified';
          return updateUI(
            id,
            'Complete regimen & lab context verified across deterministic rules — two-pan brass scale settles into calm equilibrium.',
            ['weigh-complete'],
            'geosmin-scale-tip'
          );
        }
        gmMode = 'zero';
        return updateUI(id, 'Safety shield raised and two-pan brass apothecary balance re-zeroed.', ['reset-scale'], 'sign-knock');
      }
      case 'oceanxai': {
        if (actionId === 'toggle-holdout') {
          oxCleanHoldout = !oxCleanHoldout;
          return updateUI(
            id,
            oxCleanHoldout
              ? 'Strict spatial-temporal ARGO float holdouts enforced — neighbor leakage purged across all 15 depth horizons!'
              : 'Leaky random split shown: nearby space-time neighbors bleed together and artificially inflate subsurface scores.',
            [...(oxDiveTarget > 0.2 ? ['winch-dive'] : []), ...(oxCleanHoldout ? ['toggle-holdout'] : [])],
            'ocean-sonar-ping'
          );
        }
        if (actionId === 'surface-buoy') {
          oxDiveTarget = 0.0;
          return updateUI(id, 'Brass winch reeled in — sounding glass buoy bobs back up to the sunlit stream surface.', [], 'sluice-lever');
        }
        oxDiveTarget = oxDiveTarget > 0.85 ? 0.45 : 1.0;
        return updateUI(
          id,
          'Brass winch cranked! Sounding buoy dives through 15 glowing thermocline depth rings reconstructed from 7 satellite fields.',
          ['winch-dive', ...(oxCleanHoldout ? ['toggle-holdout'] : [])],
          'ocean-winch-dive'
        );
      }
      case 'willow-loom': {
        if (actionId === 'all-five-chutes') {
          wlSnarled = true;
          return updateUI(
            id,
            'All 5 chutes dumped at once! Impatience shakes the willow frame and snarls coral, mustard & teal threads out of phase.',
            ['all-five-chutes'],
            'loom-tangle'
          );
        }
        wlSnarled = false;
        return updateUI(
          id,
          'Verified one gate at a time — threads hum in harmonic tension and weave a warm patterned runner across the footbridge!',
          ['verified-step'],
          'loom-verified-chord'
        );
      }
      case 'stone-gate': {
        if (actionId === 'single-gear') {
          sgTrioMeshed = false;
          setStoneGateDoorsOpen(false);
          return updateUI(
            id,
            'Lone default gear spins and slips under the arch’s weight — oak doors stall (though the wildflower footpath stays wide open!).',
            ['single-gear'],
            'gate-gear-slip'
          );
        }
        sgTrioMeshed = true;
        setStoneGateDoorsOpen(true);
        return updateUI(
          id,
          'Builder + Blind Critic + Verifier gears mesh in counter-rotating lockstep — double oak gate doors swing wide open!',
          ['trio-gears'],
          'gate-trio-open'
        );
      }
      case 'mouse-backstage': {
        mbSpinSpeed = actionId === 'lantern-clue' ? 2.2 : 1.5;
        return updateUI(
          id,
          'Backstage clue lantern warmed! Press Esc then 3 (Mouse) to scurry right inside 0.45m foundation arches across the valley.',
          [actionId],
          actionId === 'lantern-clue' ? 'lakeside-lantern' : 'mouse-door-squeak'
        );
      }
      case 'stargazer-orrery': {
        if (actionId === 'align-pathpilot') {
          orAlignTarget = orAlignTarget > 0.6 ? 0.18 : 0.88;
          return updateUI(
            id,
            'PathPilot brass sighting ring aligned toward the northern dusk horizon — open questions kept in clear view.',
            ['align-pathpilot', ...(orFastSpin ? ['spin-argon'] : [])],
            'orrery-spin'
          );
        }
        orFastSpin = !orFastSpin;
        return updateUI(
          id,
          orFastSpin
            ? 'Argon 4 nested brass armillary rings spinning high on the y = +9.5m Stargazer Cliff!'
            : 'Orrery rings slowed to gentle sidereal drift.',
          orFastSpin ? ['spin-argon'] : [],
          'orrery-spin'
        );
      }
      case 'vnr-vjiet': {
        if (actionId === 'pulse-circuit-bench') {
          vnrPulseBoost = 1.8;
          return updateUI(
            id,
            'Breadboard traces pulsed! Signal waves race beside the PatchPath Universal truss at VNR VJIET (CSE-DS, 2nd Yr 2nd Sem).',
            ['pulse-circuit-bench', ...(vnrWeightDrop > 0.5 ? ['test-patchpath-truss'] : [])],
            'moe-peft-swap'
          );
        }
        vnrWeightDrop = vnrWeightDrop > 0.5 ? 0.0 : 1.0;
        return updateUI(
          id,
          vnrWeightDrop > 0.5
            ? 'Test weight dropped onto PatchPath Universal wooden Warren truss — diagonal members flex elastically and share the load!'
            : 'Brass test weight hoisted above the PatchPath truss, ready for the next load drop.',
          vnrWeightDrop > 0.5 ? ['test-patchpath-truss'] : [],
          'truss-load-test'
        );
      }
      case 'sri-chaitanya': {
        if (actionId === 'balance-beam') {
          sriBeamBalanced = !sriBeamBalanced;
          return updateUI(
            id,
            sriBeamBalanced
              ? 'Counterweights equilibrated dead-center on the Miyapur mechanics beam — algebra checked by physical geometry!'
              : 'Counterweight shifted off-center so you can watch restoring torque tip the brass beam.',
            [...(sriFastSpin ? ['spin-polyhedra'] : []), ...(sriBeamBalanced ? ['balance-beam'] : [])],
            'geosmin-scale-tip'
          );
        }
        sriFastSpin = !sriFastSpin;
        return updateUI(
          id,
          sriFastSpin
            ? 'Brass icosahedron & gimbal ring spinning briskly inside the Sri Chaitanya Mihira Bhavan pavilion!'
            : 'Polyhedra settled into calm geometric poise.',
          [...(sriFastSpin ? ['spin-polyhedra'] : []), ...(sriBeamBalanced ? ['balance-beam'] : [])],
          'polyhedra-spin'
        );
      }
      case 'jeevadan-school': {
        if (actionId === 'ring-school-bell') {
          jvBellSwing = 1.6;
          return updateUI(
            id,
            'Courtyard brass bell rings clearly across Scholar’s Terrace — honoring early roots at Jeevadan High School, Kamareddy!',
            ['ring-school-bell'],
            'school-bell-ring'
          );
        }
        jvGlobeSpeed = jvGlobeSpeed > 1.2 ? 0.55 : 2.6;
        return updateUI(
          id,
          'Painted wooden courtyard globe whirs smoothly on its tilted brass meridian arc!',
          ['spin-globe'],
          'polyhedra-spin'
        );
      }
      case 'lakeside-bridge': {
        if (actionId === 'light-dusk-lanterns') {
          lbLanternsLit = !lbLanternsLit;
          notifyLakesideScenery({ type: 'lanterns', lit: lbLanternsLit });
          return updateUI(
            id,
            lbLanternsLit
              ? 'Warm amber bridge & pier lanterns lit — golden reflections shimmer across the pastel dusk lake!'
              : 'Bridge lanterns hushed so lavender-peach twilight fills the calm water.',
            lbLanternsLit ? ['light-dusk-lanterns'] : [],
            'lakeside-lantern'
          );
        }
        if (actionId === 'nudge-rowboat') {
          lbBoatRock = 1.5;
          notifyLakesideScenery({ type: 'ripple', x: 6.5, z: -153.2 });
          return updateUI(
            id,
            'Expanding watercolor ripples glide from the timber dock, rocking the moored wooden rowboats gently!',
            [...(lbLanternsLit ? ['light-dusk-lanterns'] : []), 'nudge-rowboat'],
            'sluice-lever'
          );
        }
        pbChimePulse = 1.4;
        return updateUI(
          id,
          'Lantern Postbox flag raised! Click "Notes & GitHub ↗" right here to open Nithish’s verified GitHub & LinkedIn.',
          [...(lbLanternsLit ? ['light-dusk-lanterns'] : []), 'ring-postbox'],
          'postbox-chime'
        );
      }
    }
  };

  // ============================================================================
  // 9. 60-FPS LIVE KINEMATICS UPDATE LOOP (ZERO PER-FRAME ALLOCATIONS!)
  // ============================================================================
  const dummy = new THREE.Object3D();

  const update = (time: number, dt: number, _activeCharacter: CharacterId, playerPos: THREE.Vector3): void => {
    // 1. Medallion gentle bob & spin
    for (let i = 0; i < spots.length; i++) {
      const sp = spots[i];
      const bobY = sp.worldPos.y + Math.sin(time * 2.1 + i * 1.1) * 0.08;
      dummy.position.set(sp.worldPos.x, bobY, sp.worldPos.z);
      dummy.rotation.set(0, Math.sin(time * 0.9 + i) * 0.4, 0);
      const vis = sp.medallionMesh?.visible !== false;
      dummy.scale.setScalar(vis ? 1.0 : 0.0001);
      dummy.updateMatrix();
      medallionInst.setMatrixAt(i, dummy.matrix);
    }
    medallionInst.instanceMatrix.needsUpdate = true;

    // 2. Move the 2 warm PointLights to the 2 nearest landmarks to the player!
    let bestA = 0;
    let bestB = 1;
    let dA = Infinity;
    let dB = Infinity;
    for (let i = 0; i < spots.length; i++) {
      const d = playerPos.distanceToSquared(spots[i].worldPos);
      if (d < dA) {
        dB = dA;
        bestB = bestA;
        dA = d;
        bestA = i;
      } else if (d < dB) {
        dB = d;
        bestB = i;
      }
    }
    nearLightA.position.copy(spots[bestA].worldPos).y += 0.35;
    nearLightB.position.copy(spots[bestB].worldPos).y += 0.35;

    // 3. Zone 1 LOVE: Sign Vane, Bakery Shutter/Embers & Oak Waterwheel
    if (signCompassSpin > 0.01) {
      signCompassVane.rotation.y += signCompassSpin * 4.5 * dt;
      signCompassSpin = Math.max(0, signCompassSpin - dt * 1.4);
    }
    if (bakeryShutter) {
      const targetRot = bakeryShutterOpen ? -1.25 : -0.12;
      bakeryShutter.rotation.y = THREE.MathUtils.lerp(bakeryShutter.rotation.y, targetRot, Math.min(1, 6 * dt));
    }
    bakeryHearthBoost = Math.max(0, bakeryHearthBoost - dt * 0.9);
    bakeryEmberCore.scale.setScalar(0.92 + Math.sin(time * 7.0) * 0.08 + bakeryHearthBoost * 0.28);

    sluiceAnim = THREE.MathUtils.lerp(sluiceAnim, sluiceOpen ? 1.0 : 0.0, Math.min(1, 4.0 * dt));
    currentSluiceBoost = sluiceAnim;
    millHatchAnim = THREE.MathUtils.lerp(millHatchAnim, millHatchOpen ? 1.0 : 0.0, Math.min(1, 5.2 * dt));
    const wheelOmega = 0.72 + sluiceAnim * 1.55;
    if (wheelPivot) wheelPivot.rotation.z -= wheelOmega * dt;
    if (millGearA) millGearA.rotation.z -= wheelOmega * 1.35 * dt;
    if (millGearB) millGearB.rotation.z += wheelOmega * 1.80 * dt;
    if (millHatch) millHatch.rotation.y = -millHatchAnim * 1.85;
    if (sluiceLever) sluiceLever.rotation.x = -0.38 + sluiceAnim * 0.84;

    // 4. Zone 2 CREATION: MediaForge, Odyssey, Sentinel, Traffic PSA, Geosmin, OceanXAI
    moeBatchBurst = Math.max(1.0, moeBatchBurst - dt * 0.6);
    mfRouterChute.rotation.y = moeBalanced ? Math.sin(time * 3.1) * 0.58 : -0.62;
    const targetPeftX = moeSlicedPeft ? -0.45 : 0.45;
    mfPeftPlate.position.x = THREE.MathUtils.lerp(mfPeftPlate.position.x, targetPeftX, Math.min(1, 16 * dt)); // crisp 24ms snap!
    const targetVramScaleY = moeSlicedPeft ? 0.63 : 0.96; // 3.81GB / 6GB vs full!
    mfVramBar.scale.y = THREE.MathUtils.lerp(mfVramBar.scale.y, targetVramScaleY, Math.min(1, 8 * dt));

    for (let i = 0; i < 4; i++) {
      const activeH = moeBalanced ? 1.0 : i === 0 ? 1.65 : 0.22;
      const pulse = activeH * (0.88 + 0.18 * Math.sin(time * 8.5 + i * 1.7));
      mfHearths[i].scale.set(1.0, pulse, 1.0);
    }
    for (let i = 0; i < moeTokenCount; i++) {
      const u = (time * 0.85 * moeBatchBurst + i / moeTokenCount) % 1.0;
      const targetIdx = moeBalanced ? i % 4 : 0;
      const tx = THREE.MathUtils.lerp(0, -1.65 + targetIdx * 1.10, u);
      const ty = THREE.MathUtils.lerp(2.05, 0.72, u * u);
      const tz = THREE.MathUtils.lerp(-0.55, -0.35, u);
      dummy.position.set(tx, ty, tz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(0.85 + 0.25 * Math.sin(u * Math.PI));
      dummy.updateMatrix();
      moeTokenInst.setMatrixAt(i, dummy.matrix);
    }
    moeTokenInst.instanceMatrix.needsUpdate = true;

    // Odyssey carriages, storm cloud & SHA-256 stamp
    odStormCloud.visible = odStormActive;
    odStormCloud.position.y = 1.62 + Math.sin(time * 3.4) * 0.06;
    odAccessRamp.visible = odStepFree;
    if (odStampDrop > 0.001) {
      odStampDrop = Math.max(0, odStampDrop - dt * 1.8);
    }
    const stampArc = Math.sin(odStampDrop * Math.PI);
    odBrassStamp.position.y = 1.52 - stampArc * 0.42;

    for (let i = 0; i < odCarriages.length; i++) {
      const p = (time * 0.38 + i / 3) % 1.0;
      const angle = p * Math.PI * 2;
      const rx = 0.72;
      const rz = odStormActive ? 0.28 : 0.38;
      const zShift = odStormActive ? 0.18 : 0.0;
      odCarriages[i].position.set(Math.cos(angle) * rx, 1.06, Math.sin(angle) * rz + zShift);
      odCarriages[i].rotation.y = -angle;
    }

    // Sentinel mannequin arm, Coarse Box & brass chimes
    const targetArmZ = snReachPhase === 0 ? -0.95 : snReachPhase === 1 ? -0.28 : 0.12;
    snArmPivot.rotation.z = THREE.MathUtils.lerp(snArmPivot.rotation.z, targetArmZ, Math.min(1, 6.5 * dt));
    snCoarseBox.visible = !snUseCcd;
    snBevPolygon.visible = snShowBev;
    const sentinelRinging = snReachPhase === 2 || (snReachPhase === 1 && !snUseCcd);
    for (let i = 0; i < snChimes.length; i++) {
      snChimes[i].rotation.z = sentinelRinging ? Math.sin(time * 18.0 + i * 1.4) * 0.22 : Math.sin(time * 1.6 + i) * 0.025;
    }

    // Traffic PSA 28 rolling pebbles
    trBlindspotHood.visible = trMode === 'blindspot';
    trProbes.visible = trMode === 'probes';
    trQuantumPlaque.visible = trMode === 'quantum';
    for (let i = 0; i < pebbleCount; i++) {
      const lane = i % 4;
      const slot = Math.floor(i / 4) / 7;
      let distAlong = ((time * (trMode === 'blindspot' && lane % 2 === 1 ? 0.06 : 0.48) + slot) % 1.0) * 3.4 - 1.7;
      if (trMode === 'blindspot' && lane % 2 === 1) {
        // Visible side-channel queue pileup behind closed gate!
        distAlong = -1.65 + slot * 1.15 + Math.sin(time * 6 + i) * 0.015;
      }
      const px = lane < 2 ? distAlong * (lane === 0 ? 1 : -1) : (lane === 2 ? -0.14 : 0.14);
      const pz = lane >= 2 ? distAlong * (lane === 2 ? 1 : -1) : (lane === 0 ? -0.14 : 0.14);
      dummy.position.set(px, 0.72, pz);
      dummy.rotation.set(time * 3.0, i, 0);
      dummy.scale.setScalar(1.0);
      dummy.updateMatrix();
      trPebbleInst.setMatrixAt(i, dummy.matrix);
    }
    trPebbleInst.instanceMatrix.needsUpdate = true;

    // Geosmin Two-Pan Scale (keeping pans upright!) & Dropping Safety Shield
    const targetTilt = gmMode === 'verified' ? Math.sin(time * 1.8) * 0.03 : gmMode === 'missing' ? 0.36 : 0.0;
    gmScaleBeam.rotation.z = THREE.MathUtils.lerp(gmScaleBeam.rotation.z, targetTilt, Math.min(1, 5.5 * dt));
    gmPanL.rotation.z = -gmScaleBeam.rotation.z;
    gmPanR.rotation.z = -gmScaleBeam.rotation.z;
    const targetShieldY = gmMode === 'missing' ? 1.34 : 2.38;
    gmSafetyShield.position.y = THREE.MathUtils.lerp(gmSafetyShield.position.y, targetShieldY, Math.min(1, 9.0 * dt));

    // OceanXAI Winch, Diving Buoy & 15 Underwater Thermocline Depth Rings
    oxDiveAnim = THREE.MathUtils.lerp(oxDiveAnim, oxDiveTarget, Math.min(1, 3.2 * dt));
    oxWinchDrum.rotation.z = oxDiveAnim * Math.PI * 6.0;
    oxBuoy.position.y = poolWaterY - oxDiveAnim * 1.45 + Math.sin(time * 2.4) * 0.04;
    for (let i = 0; i < oxRingCount; i++) {
      const depthFrac = (i + 1) / oxRingCount;
      const revealed = depthFrac <= oxDiveAnim + 0.08;
      const jitterX = oxCleanHoldout ? 0 : Math.sin(time * 7.0 + i * 2.1) * 0.18;
      dummy.position.set(poolWorldX + jitterX, poolWaterY - depthFrac * 1.55, poolWorldZ);
      dummy.rotation.set(0, time * 0.5 + i * 0.2, 0);
      const sc = revealed ? (1.05 - depthFrac * 0.38) : 0.001;
      dummy.scale.setScalar(sc);
      dummy.updateMatrix();
      oxRingInst.setMatrixAt(i, dummy.matrix);
    }
    oxRingInst.instanceMatrix.needsUpdate = true;

    // 5. Zone 3 CURIOSITY: Willow Loom, Stone Arch Gate, Mouse Backstage & Stargazer Orrery
    const loomSpeed = wlSnarled ? Math.sin(time * 16.0) * 2.2 : 1.6;
    if (loomPaddle) loomPaddle.rotation.z -= 1.5 * dt;
    if (loomRoller) loomRoller.rotation.x += loomSpeed * dt;
    if (loomBeater) loomBeater.rotation.x = wlSnarled ? Math.sin(time * 19.0) * 0.22 : Math.sin(time * 4.2) * 0.14;

    wlWeaveProgress = THREE.MathUtils.lerp(wlWeaveProgress, wlSnarled ? 0.08 : 1.0, Math.min(1, 3.5 * dt));
    wlWovenRunner.scale.z = Math.max(0.05, wlWeaveProgress);
    for (let i = 0; i < wlYarns.length; i++) {
      wlYarns[i].rotation.x = wlSnarled ? Math.sin(time * 17.0 + i * 2.1) * 0.24 : Math.sin(time * 2.8 + i * 0.5) * 0.02;
      wlYarns[i].position.y = 1.05 - i * 0.06 + (wlSnarled ? Math.cos(time * 15.0 + i) * 0.09 : 0);
    }

    sgDoorAnim = THREE.MathUtils.lerp(sgDoorAnim, sgTrioMeshed ? 1.0 : 0.08, Math.min(1, 4.2 * dt));
    sgDoorL.rotation.y = -sgDoorAnim * 1.38;
    sgDoorR.rotation.y = sgDoorAnim * 1.38;
    gateGearC.position.y = THREE.MathUtils.lerp(gateGearC.position.y, sgTrioMeshed ? 1.62 : 2.12, Math.min(1, 6.0 * dt));
    if (sgTrioMeshed) {
      if (gateGearA) gateGearA.rotation.z += 0.85 * dt;
      if (gateGearB) gateGearB.rotation.z -= 1.05 * dt;
      gateGearC.rotation.z += 1.25 * dt;
    } else {
      if (gateGearA) gateGearA.rotation.z += (2.8 + Math.sin(time * 24.0) * 2.2) * dt;
    }

    mbTurntable.rotation.y += mbSpinSpeed * dt;
    const orSpeed = orFastSpin ? 1.15 : 0.22;
    orRingArgon.rotation.y += orSpeed * dt;
    orRingArgon.rotation.x = 0.35 + Math.sin(time * 0.7) * 0.12;
    orRingPilot.rotation.z = THREE.MathUtils.lerp(orRingPilot.rotation.z, orAlignTarget, Math.min(1, 3.5 * dt));
    orRingPilot.rotation.y -= orSpeed * 0.75 * dt;

    // 6. Zone 4 EDUCATION: VNR VJIET Truss/Breadboard, Sri Chaitanya Polyhedra/Beam, Jeevadan Bell/Globe
    const targetWeightY = vnrWeightDrop > 0.5 ? 1.36 : 1.72;
    vnrWeight.position.y = THREE.MathUtils.lerp(vnrWeight.position.y, targetWeightY, Math.min(1, 7.5 * dt));
    const trussSquash = vnrWeightDrop > 0.5 ? 0.88 + Math.sin(time * 5.0) * 0.02 : 1.0;
    vnrTruss.scale.set(1.0 + (1.0 - trussSquash) * 0.35, trussSquash, 1.0);
    vnrPulseBoost = Math.max(0.35, vnrPulseBoost - dt * 0.6);
    vnrBreadboard.scale.y = 1.0 + Math.sin(time * 9.0) * 0.12 * vnrPulseBoost;

    const polySpd = sriFastSpin ? 1.45 : 0.28;
    sriPolyhedra.rotation.y += polySpd * dt;
    sriPolyhedra.rotation.x += polySpd * 0.62 * dt;
    const targetSriTilt = sriBeamBalanced ? 0.0 : Math.sin(time * 2.4) * 0.24 + 0.14;
    sriBeam.rotation.z = THREE.MathUtils.lerp(sriBeam.rotation.z, targetSriTilt, Math.min(1, 5.0 * dt));

    if (jvBellSwing > 0.005) {
      jvBellSwing = Math.max(0, jvBellSwing - dt * 0.55);
    }
    jvBellPivot.rotation.z = Math.sin(time * 7.8) * 0.42 * jvBellSwing;
    jvGlobe.rotation.y += jvGlobeSpeed * dt;
    jvGlobeSpeed = THREE.MathUtils.lerp(jvGlobeSpeed, 0.55, Math.min(1, 0.8 * dt));

    // 7. Zone 5 CONNECT: Pastel Lakeside Lanterns, Rowboats & Postbox Flag
    if (bridgeIronLantern) {
      bridgeIronLantern.rotation.z = Math.sin(time * 1.6) * 0.05;
    }
    for (const lm of duskLanternMeshes) {
      lm.scale.setScalar(lbLanternsLit ? 1.0 + Math.sin(time * 3.5) * 0.04 : 0.65);
    }
    if (lbBoatRock > 0.005) {
      lbBoatRock = Math.max(0, lbBoatRock - dt * 0.42);
    }
    const rockAmp = 0.04 + lbBoatRock * 0.11;
    rowboatEast.rotation.z = Math.sin(time * 2.2) * rockAmp;
    rowboatEast.position.y = LAKESIDE_WATER_LEVEL + 0.02 + Math.cos(time * 1.9) * 0.03 * (1 + lbBoatRock);
    rowboatWest.rotation.z = Math.cos(time * 2.0) * 0.04;

    if (pbChimePulse > 0.005) {
      pbChimePulse = Math.max(0, pbChimePulse - dt * 0.65);
    }
    pbFlag.rotation.x = THREE.MathUtils.lerp(pbFlag.rotation.x, pbChimePulse > 0.1 ? 0.0 : 1.15, Math.min(1, 8.0 * dt));
  };

  return {
    group,
    spots,
    mouseDoors,
    getUIState: (id: LandmarkId) => uiStates.get(id) ?? getDefaultMechanismState(id),
    triggerAction,
    update,
  };
}
