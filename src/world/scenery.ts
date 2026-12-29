import * as THREE from 'three';
import {
  BRIDGE_SPANS,
  BROOK_PTS,
  LAKESIDE_WATER_LEVEL,
  LANDMARK_COORDS,
  MAIN_PATH_PTS,
  WORLD_OBSTACLES,
  sampleBrookWaterLevel,
  sampleLakeBasinMask,
  sampleNearestBrookPoint,
  sampleSurfaceType,
  sampleTerrainHeight,
} from './terrain';
import {
  applyWatercolorShader,
  attachPencilOutlines,
  createBrookWaterMaterial,
  createLakesideWaterMaterial,
} from './shaders';

export interface LivingSceneryHandle {
  group: THREE.Group;
  waterMat: THREE.ShaderMaterial;
  lakeWaterMat: THREE.ShaderMaterial;
  triggerGroundRipple: (x: number, y: number, z: number) => void;
  triggerLakeRipple: (x: number, z: number) => void;
  setLakesideLanternsLit: (lit: boolean) => void;
  update: (time: number, dt: number, sluiceBoost: number) => void;
}

let activeLakeWaterMat: THREE.ShaderMaterial | null = null;
let activeLakeRippleAge = 99.0;

/**
 * Allows `mechanisms.ts` (`lakeside-bridge` actions) to directly trigger water reflections & rowboat ripples!
 */
export function notifyLakesideScenery(
  event: { type: 'lanterns'; lit: boolean } | { type: 'ripple'; x: number; z: number }
): void {
  if (!activeLakeWaterMat) return;
  if (event.type === 'lanterns') {
    activeLakeWaterMat.uniforms.uLanternGlow.value = event.lit ? 1.0 : 0.18;
  } else {
    (activeLakeWaterMat.uniforms.uRippleOrigin.value as THREE.Vector2).set(event.x, event.z);
    activeLakeRippleAge = 0.0;
    activeLakeWaterMat.uniforms.uRippleAge.value = 0.0;
  }
}

function seededRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

interface ColoredPartSpec {
  geom: THREE.BufferGeometry;
  color: string;
  matrix: THREE.Matrix4;
}

/**
 * Merges static multi-part architectural geometry into a single vertex-colored BufferGeometry (1 draw call!).
 */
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

function createBrookRibbonGeometry(): THREE.BufferGeometry {
  const curvePts = BROOK_PTS.map(([x, z]) => new THREE.Vector3(x, sampleBrookWaterLevel(x, z), z));
  const curve = new THREE.CatmullRomCurve3(curvePts);
  const segsU = 220;
  const halfWidth = 1.66;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segsU; i++) {
    const u = i / segsU;
    const pt = curve.getPoint(u);
    const tan = curve.getTangent(u);
    const sideX = -tan.z;
    const sideZ = tan.x;
    const len = Math.hypot(sideX, sideZ) || 1;
    const nx = (sideX / len) * halfWidth;
    const nz = (sideZ / len) * halfWidth;

    const wheelPond = 0.58 * Math.exp(-Math.pow(Math.hypot(pt.x - (-9.4), pt.z - (-19.6)) / 3.8, 2.0));
    const oceanPond = 1.05 * Math.exp(-Math.pow(Math.hypot(pt.x - 8.4, pt.z - (-83.0)) / 3.9, 2.0));
    const loomPond = 0.35 * Math.exp(-Math.pow(Math.hypot(pt.x - 4.8, pt.z - (-98.0)) / 3.4, 2.0));
    const lakeMouth = 0.75 * Math.exp(-Math.pow((pt.z - (-151.2)) / 3.5, 2.0));
    const pondScale = 1.0 + wheelPond + oceanPond + loomPond + lakeMouth;

    const y = sampleBrookWaterLevel(pt.x, pt.z);
    positions.push(pt.x - nx * pondScale, y, pt.z - nz * pondScale);
    positions.push(pt.x + nx * pondScale, y, pt.z + nz * pondScale);
    uvs.push(u * 16.0, 0.0);
    uvs.push(u * 16.0, 1.0);

    if (i < segsU) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  geom.computeBoundingSphere();
  return geom;
}

function createSunlitGrassClusterGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  const cBase = new THREE.Color('#83A459');
  const cMid = new THREE.Color('#9EBE69');
  const cTip = new THREE.Color('#C5DA82');
  const tmp = new THREE.Color();

  const blades = [
    { rx: -0.06, rz: 0.02, angle: 0.2, lean: 0.13, h: 0.27, w: 0.052 },
    { rx: 0.06, rz: -0.03, angle: 1.5, lean: 0.15, h: 0.24, w: 0.048 },
    { rx: -0.02, rz: -0.06, angle: 2.8, lean: 0.14, h: 0.29, w: 0.054 },
    { rx: 0.05, rz: 0.05, angle: 4.1, lean: 0.16, h: 0.22, w: 0.046 },
    { rx: 0.0, rz: 0.0, angle: 5.3, lean: 0.11, h: 0.26, w: 0.050 },
  ];

  let vOffset = 0;
  for (const b of blades) {
    const ca = Math.cos(b.angle);
    const sa = Math.sin(b.angle);
    const levels = [0.0, 0.5, 1.0];
    for (let i = 0; i < levels.length; i++) {
      const t = levels[i];
      const halfW = b.w * (1.0 - t * 0.78);
      const y = b.h * t;
      const bend = b.lean * t * t;
      const lx1 = b.rx - halfW * sa + bend * ca;
      const lz1 = b.rz + halfW * ca + bend * sa;
      const lx2 = b.rx + halfW * sa + bend * ca;
      const lz2 = b.rz - halfW * ca + bend * sa;
      positions.push(lx1, y, lz1, lx2, y, lz2);
      normals.push(0, 1, 0, 0, 1, 0);

      if (t < 0.2) tmp.copy(cBase);
      else if (t < 0.7) tmp.copy(cMid);
      else tmp.copy(cTip);
      colors.push(tmp.r, tmp.g, tmp.b, tmp.r, tmp.g, tmp.b);
    }
    indices.push(
      vOffset + 0, vOffset + 1, vOffset + 3,
      vOffset + 0, vOffset + 3, vOffset + 2,
      vOffset + 2, vOffset + 3, vOffset + 5,
      vOffset + 2, vOffset + 5, vOffset + 4
    );
    vOffset += 6;
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geom.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geom.setIndex(indices);
  geom.computeBoundingSphere();
  return geom;
}

function createWildflowerGeometry(): THREE.BufferGeometry {
  const positions: number[] = [0, 0.23, 0];
  const normals: number[] = [0, 1, 0];
  const indices: number[] = [];

  const petals = 6;
  for (let i = 0; i < petals; i++) {
    const a0 = (i / petals) * Math.PI * 2;
    const a1 = ((i + 0.48) / petals) * Math.PI * 2;
    const a2 = ((i + 0.95) / petals) * Math.PI * 2;
    const r = 0.135;
    const baseIdx = positions.length / 3;
    positions.push(
      Math.cos(a0) * r * 0.68, 0.245, Math.sin(a0) * r * 0.68,
      Math.cos(a1) * r, 0.268, Math.sin(a1) * r,
      Math.cos(a2) * r * 0.68, 0.245, Math.sin(a2) * r * 0.68
    );
    normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
    indices.push(0, baseIdx + 1, baseIdx, 0, baseIdx + 2, baseIdx + 1);
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geom.setIndex(indices);
  geom.computeBoundingSphere();
  return geom;
}

/**
 * Cattail reed & velvety brown seed-head cluster (`06 - World C - Pastel Lakeside.jpg` foreground!).
 */
function createCattailClusterGeometry(): THREE.BufferGeometry {
  const parts: ColoredPartSpec[] = [];
  const stalkGeom = new THREE.CylinderGeometry(0.016, 0.022, 1.35, 5);
  stalkGeom.translate(0, 0.675, 0);
  const headGeom = new THREE.CapsuleGeometry(0.042, 0.26, 4, 7);
  headGeom.translate(0, 1.12, 0);
  const leafGeom = new THREE.ConeGeometry(0.045, 1.05, 4);
  leafGeom.scale(1.0, 1.0, 0.25);
  leafGeom.translate(0, 0.52, 0);

  const offsets: Array<[number, number, number, number]> = [
    [0.0, 0.0, 0.06, 1.0],
    [0.14, 0.09, -0.08, 0.88],
    [-0.12, 0.06, 0.09, 0.94],
  ];
  for (const [ox, oz, tilt, sc] of offsets) {
    parts.push({
      geom: stalkGeom,
      color: '#6E8E58',
      matrix: makeMatrix([ox, 0, oz], [tilt * 0.5, 0, tilt], [sc, sc, sc]),
    });
    parts.push({
      geom: headGeom,
      color: '#6E462C',
      matrix: makeMatrix([ox, 0, oz], [tilt * 0.5, 0, tilt], [sc, sc, sc]),
    });
    parts.push({
      geom: leafGeom,
      color: '#7E9D62',
      matrix: makeMatrix([ox + 0.04, 0, oz], [0.14, ox * 4.0, tilt + 0.18], [sc, sc, sc]),
    });
  }
  return mergeColoredParts(parts);
}

/**
 * Cascading Weeping-Willow frond curtain (`05 - World B - Pattern Garden.jpg`!).
 */
function createWillowFrondGeometry(): THREE.BufferGeometry {
  const parts: ColoredPartSpec[] = [];
  const strand = new THREE.ConeGeometry(0.16, 2.25, 5);
  strand.scale(1.0, 1.0, 0.35);
  strand.translate(0, -1.1, 0);
  parts.push({ geom: strand, color: '#9DBB6D', matrix: makeMatrix([0, 0, 0], [0.06, 0, 0.05]) });
  parts.push({ geom: strand, color: '#B7CC79', matrix: makeMatrix([0.14, -0.15, 0.08], [-0.05, 0.6, -0.06], [0.85, 0.92, 0.85]) });
  return mergeColoredParts(parts);
}

function createOrganicPuffGeometry(detail = 2, squashY = 0.76, irregularity = 0.14): THREE.BufferGeometry {
  const geom = new THREE.IcosahedronGeometry(1.0, detail);
  const pos = geom.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n =
      1.0 +
      irregularity * Math.sin(x * 3.1 + y * 2.4) * Math.cos(z * 2.7 - x * 1.8) +
      irregularity * 0.5 * Math.cos(y * 4.3 + z * 3.5);
    pos.setXYZ(i, x * n, y * n * squashY, z * n);
  }
  geom.computeVertexNormals();
  geom.computeBoundingSphere();
  return geom;
}

/**
 * Appends a curved wooden footbridge's planks, posts, and curved handrails into `parts`.
 */
function appendWoodenFootbridgeParts(
  parts: ColoredPartSpec[],
  cx: number,
  cz: number,
  halfLength: number,
  halfWidth: number,
  deckBaseY: number,
  archRise: number
): void {
  const plankGeom = createOrganicPuffGeometry(1, 0.16, 0.05);
  const numPlanks = 11;
  for (let i = 0; i < numPlanks; i++) {
    const u = (i / (numPlanks - 1)) * 2 - 1;
    const z = cz + u * (halfLength - 0.16);
    const archY = deckBaseY - 0.02 + archRise * Math.max(0, 1.0 - u * u);
    parts.push({
      geom: plankGeom,
      color: i % 2 === 0 ? '#A8774E' : '#9E6E46',
      matrix: makeMatrix([cx, archY, z], [0, 0, 0], [halfWidth * 0.96, 0.34, 0.22]),
    });
  }

  const postGeom = new THREE.CylinderGeometry(0.062, 0.075, 0.90, 7);
  for (const side of [-1, 1]) {
    const rx = cx + side * (halfWidth - 0.14);
    const railPts: THREE.Vector3[] = [];
    for (const u of [-0.92, -0.32, 0.32, 0.92]) {
      const rz = cz + u * halfLength;
      const ry = deckBaseY - 0.02 + archRise * Math.max(0, 1.0 - u * u);
      parts.push({
        geom: postGeom,
        color: '#8F623E',
        matrix: makeMatrix([rx, ry + 0.42, rz]),
      });
      railPts.push(new THREE.Vector3(rx, ry + 0.84, rz));
    }
    const railCurve = new THREE.CatmullRomCurve3(railPts);
    const railTube = new THREE.TubeGeometry(railCurve, 14, 0.046, 6, false);
    parts.push({
      geom: railTube,
      color: '#8F623E',
      matrix: new THREE.Matrix4(),
    });
  }
}

/**
 * Appends a cozy Storybook Dusk Lakeside Cottage (`06 - World C - Pastel Lakeside.jpg`!) with warm glowing windows.
 */
function appendLakesideDuskCottageParts(
  parts: ColoredPartSpec[],
  glowParts: ColoredPartSpec[],
  cx: number,
  cz: number,
  rotY: number,
  roofHex: string,
  hasBalcony: boolean
): [number, number, number] {
  const cy = sampleTerrainHeight(cx, cz);
  const root = new THREE.Matrix4().compose(
    new THREE.Vector3(cx, cy, cz),
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY),
    new THREE.Vector3(1, 1, 1)
  );
  const local = (pos: [number, number, number], rot: [number, number, number] = [0, 0, 0], sc: [number, number, number] = [1, 1, 1]) =>
    root.clone().multiply(makeMatrix(pos, rot, sc));

  const box = new THREE.BoxGeometry(1, 1, 1);
  const cyl = new THREE.CylinderGeometry(0.22, 0.26, 1.2, 8);
  const roofCone = new THREE.ConeGeometry(2.65, 1.95, 4);

  // Stone foundation & warm cream plaster walls
  parts.push({ geom: box, color: '#C5BCB2', matrix: local([0, 0.22, 0], [0, 0, 0], [3.8, 0.65, 3.2]) });
  parts.push({ geom: box, color: '#F6ECDC', matrix: local([0, 1.48, 0], [0, 0, 0], [3.5, 2.05, 2.95]) });
  // Pitched storybook cottage roof + stone chimney
  parts.push({ geom: roofCone, color: roofHex, matrix: local([0, 3.25, 0], [0, Math.PI / 4, 0], [1.12, 1.0, 0.96]) });
  parts.push({ geom: cyl, color: '#C8BFB5', matrix: local([0.95, 3.85, -0.35]) });
  // Arched wooden front door & timber trim
  parts.push({ geom: box, color: '#8C5E3C', matrix: local([0, 1.02, 1.50], [0, 0, 0], [0.76, 1.38, 0.10]) });

  if (hasBalcony) {
    // Timber lake-overlook deck (`06 - World C` center cottage!)
    parts.push({ geom: box, color: '#996B45', matrix: local([-1.85, 0.55, 0.65], [0, 0, 0], [1.65, 0.12, 2.1]) });
    parts.push({ geom: box, color: '#8A5D3B', matrix: local([-2.58, 0.95, 0.65], [0, 0, 0], [0.08, 0.72, 2.05]) });
  }

  // Warm golden glowing windows reflected in the dusk lake!
  glowParts.push({ geom: box, color: '#FFE28A', matrix: local([-0.98, 1.52, 1.50], [0, 0, 0], [0.58, 0.66, 0.09]) });
  glowParts.push({ geom: box, color: '#FFE28A', matrix: local([0.98, 1.52, 1.50], [0, 0, 0], [0.58, 0.66, 0.09]) });
  glowParts.push({ geom: box, color: '#FFE28A', matrix: local([0, 2.68, 1.15], [0, 0, 0], [0.48, 0.52, 0.12]) });
  glowParts.push({ geom: box, color: '#FFD978', matrix: local([-1.77, 1.48, 0.0], [0, 0, 0], [0.09, 0.64, 0.58]) });

  const chimWorld = new THREE.Vector3(0.95, 4.48, -0.35).applyMatrix4(root);
  return [chimWorld.x, chimWorld.y, chimWorld.z];
}

/**
 * Appends a planked wooden boat dock (`06 - World C` foreground & shore piers).
 */
function appendLakesidePierParts(parts: ColoredPartSpec[], px: number, pz: number, rotY = 0): void {
  const deckY = LAKESIDE_WATER_LEVEL + 0.32;
  const root = makeMatrix([px, deckY, pz], [0, rotY, 0]);
  const plank = new THREE.BoxGeometry(2.1, 0.09, 0.34);
  const post = new THREE.CylinderGeometry(0.08, 0.09, 1.25, 7);

  for (let i = 0; i < 9; i++) {
    const oz = -1.6 + i * 0.40;
    parts.push({
      geom: plank,
      color: i % 2 === 0 ? '#A5764E' : '#966842',
      matrix: root.clone().multiply(makeMatrix([0, 0, oz])),
    });
  }
  for (const sx of [-0.88, 0.88]) {
    for (const sz of [-1.5, 0.0, 1.5]) {
      parts.push({
        geom: post,
        color: '#7C5335',
        matrix: root.clone().multiply(makeMatrix([sx, -0.25, sz])),
      });
    }
  }
}

export function buildLivingScenery(paperTex: THREE.Texture | null): LivingSceneryHandle {
  const group = new THREE.Group();
  group.name = 'LivingScenery';
  const rand = seededRandom(20261229);

  // 1. Continuous Babbling Brook & Stream Water Ribbon (`Z = -20` -> `Z = -151`)
  const waterMat = createBrookWaterMaterial();
  const waterMesh = new THREE.Mesh(createBrookRibbonGeometry(), waterMat);
  waterMesh.name = 'BabblingBrook';
  waterMesh.userData.skipOutline = true;
  waterMesh.renderOrder = 2;
  group.add(waterMesh);

  // 2. Calm Reflective Pastel Dusk Lakeside Basin (`Z = -148.5 .. -177.5`, `y = -1.20m`)
  const lakeWaterMat = createLakesideWaterMaterial();
  activeLakeWaterMat = lakeWaterMat;
  const lakeGeom = new THREE.PlaneGeometry(78, 30, 38, 22);
  lakeGeom.rotateX(-Math.PI / 2);
  lakeGeom.translate(0, LAKESIDE_WATER_LEVEL, -163.0);
  const lakeMesh = new THREE.Mesh(lakeGeom, lakeWaterMat);
  lakeMesh.name = 'PastelLakesideWater';
  lakeMesh.userData.skipOutline = true;
  lakeMesh.renderOrder = 2;
  group.add(lakeMesh);

  // 3. Merged Multi-Zone Scenic Architecture (Footbridges #1 & #2, Village Cottages, 3 Dusk Lakeside Cottages & Boat Piers!)
  const archParts: ColoredPartSpec[] = [];
  const glowParts: ColoredPartSpec[] = [];

  // Footbridge #1 (Village Brook) & Footbridge #2 (Pattern Garden Willow Loom)
  for (const br of [BRIDGE_SPANS[0], BRIDGE_SPANS[1]]) {
    appendWoodenFootbridgeParts(archParts, br.x, br.z, br.halfLength, br.halfWidth, br.deckBaseY, br.archRise);
  }

  // Zone 1 Round Terracotta Neighbor Cottage (`[14.8, y, -13.4]`, `04 - World A`)
  const rcX = 14.8;
  const rcZ = -13.4;
  const rcY = sampleTerrainHeight(rcX, rcZ);
  archParts.push({
    geom: new THREE.CylinderGeometry(2.15, 2.3, 0.7, 18),
    color: '#CCC3B2',
    matrix: makeMatrix([rcX, rcY + 0.05, rcZ]),
  });
  archParts.push({
    geom: new THREE.CylinderGeometry(1.98, 2.08, 2.25, 20),
    color: '#FBF2DF',
    matrix: makeMatrix([rcX, rcY + 1.42, rcZ]),
  });
  const roofPts = [
    new THREE.Vector2(0.01, 1.65),
    new THREE.Vector2(0.85, 1.12),
    new THREE.Vector2(1.75, 0.45),
    new THREE.Vector2(2.48, 0.05),
    new THREE.Vector2(2.38, -0.08),
  ];
  archParts.push({
    geom: new THREE.LatheGeometry(roofPts, 20),
    color: '#D67F54',
    matrix: makeMatrix([rcX, rcY + 2.45, rcZ]),
  });
  archParts.push({
    geom: new THREE.CylinderGeometry(0.45, 0.45, 1.45, 10),
    color: '#94653F',
    matrix: makeMatrix([rcX - 1.35, rcY + 0.95, rcZ + 1.42], [0, -0.65, 0], [1, 1, 0.22]),
  });
  glowParts.push({
    geom: new THREE.BoxGeometry(0.62, 0.68, 0.14),
    color: '#FFE59E',
    matrix: makeMatrix([rcX - 1.82, rcY + 1.55, rcZ + 0.65], [0, -1.15, 0]),
  });

  // Zone 1 Mossy Hillside Cottage (`[-17.8, y, -26.5]`)
  const hcX = -17.8;
  const hcZ = -26.5;
  const hcY = sampleTerrainHeight(hcX, hcZ);
  const hcRoot = makeMatrix([hcX, hcY, hcZ], [0, 0.42, 0]);
  archParts.push({
    geom: createOrganicPuffGeometry(1, 0.35, 0.05),
    color: '#CCC3B2',
    matrix: hcRoot.clone().multiply(makeMatrix([0, 0.1, 0], [0, 0, 0], [2.2, 1.1, 1.85])),
  });
  archParts.push({
    geom: createOrganicPuffGeometry(2, 0.85, 0.04),
    color: '#FBF2DF',
    matrix: hcRoot.clone().multiply(makeMatrix([0, 1.35, 0], [0, 0, 0], [1.95, 1.45, 1.65])),
  });
  archParts.push({
    geom: new THREE.ConeGeometry(2.55, 1.65, 4),
    color: '#8CA462',
    matrix: hcRoot.clone().multiply(makeMatrix([0, 2.95, 0], [0, Math.PI / 4, 0], [1.08, 1.0, 0.92])),
  });
  glowParts.push({
    geom: new THREE.BoxGeometry(0.65, 0.65, 0.14),
    color: '#FFE59E',
    matrix: hcRoot.clone().multiply(makeMatrix([0, 1.42, 1.58])),
  });

  // Zone 5 Pastel Dusk Lakeside Cottages & Wooden Boat Piers (`06 - World C - Pastel Lakeside.jpg`!)
  const duskChimneys: Array<[number, number, number]> = [
    appendLakesideDuskCottageParts(archParts, glowParts, 5.8, -162.8, -0.38, '#C87B65', true),
    appendLakesideDuskCottageParts(archParts, glowParts, 13.4, -159.5, -0.68, '#BA6C5E', false),
    appendLakesideDuskCottageParts(archParts, glowParts, 9.8, -167.2, -0.22, '#CFA07E', false),
  ];
  appendLakesidePierParts(archParts, -4.8, -151.8, 0.12);
  appendLakesidePierParts(archParts, 5.2, -152.2, -0.15);

  const staticArchMat = applyWatercolorShader(
    new THREE.MeshLambertMaterial({ vertexColors: true }),
    paperTex,
    { pigmentBleed: 0.14, paperStrength: 0.07 }
  );
  const staticArchMesh = new THREE.Mesh(mergeColoredParts(archParts), staticArchMat);
  staticArchMesh.name = 'ScenicVillageAndLakesideStructures';
  staticArchMesh.castShadow = true;
  staticArchMesh.receiveShadow = true;
  attachPencilOutlines(staticArchMesh, 0.009);
  group.add(staticArchMesh);

  const glowWindowMat = applyWatercolorShader(
    new THREE.MeshLambertMaterial({ vertexColors: true }),
    paperTex,
    { warmEmissiveBoost: 0.42 }
  );
  const glowWindowMesh = new THREE.Mesh(mergeColoredParts(glowParts), glowWindowMat);
  glowWindowMesh.name = 'WarmCottageWindows';
  glowWindowMesh.userData.skipOutline = true;
  group.add(glowWindowMesh);

  // 4. Fluttering Pastel Laundry Line between Bakery & Round Cottage (`04 - World A`)
  const bY = sampleTerrainHeight(LANDMARK_COORDS.bakery.x, LANDMARK_COORDS.bakery.z);
  const pA = new THREE.Vector3(LANDMARK_COORDS.bakery.x + 1.75, bY + 2.52, LANDMARK_COORDS.bakery.z - 0.80);
  const pB = new THREE.Vector3(rcX - 1.50, rcY + 2.45, rcZ + 0.90);
  const pMid = pA.clone().lerp(pB, 0.5).add(new THREE.Vector3(0, -0.34, 0));
  const ropeCurve = new THREE.CatmullRomCurve3([pA, pMid, pB]);
  const ropeMesh = new THREE.Mesh(
    new THREE.TubeGeometry(ropeCurve, 14, 0.015, 5, false),
    new THREE.MeshBasicMaterial({ color: '#5A473B' })
  );
  ropeMesh.userData.skipOutline = true;
  group.add(ropeMesh);

  const clothColors = ['#FAF5E8', '#E98D7B', '#98B8CE', '#F0C36D', '#FAF5E8'];
  const clothGeom = new THREE.PlaneGeometry(0.42, 0.52, 1, 2);
  clothGeom.translate(0, -0.26, 0);
  const clothMat = applyWatercolorShader(
    new THREE.MeshLambertMaterial({ color: '#FFFFFF', side: THREE.DoubleSide }),
    paperTex,
    { warmEmissiveBoost: 0.08 }
  );
  const clothInst = new THREE.InstancedMesh(clothGeom, clothMat, clothColors.length);
  const clothAnchors: Array<{ pos: THREE.Vector3; baseYaw: number }> = [];
  const baseYawLaundry = Math.atan2(pB.x - pA.x, pB.z - pA.z) + Math.PI / 2;
  clothColors.forEach((hex, i) => {
    const t = 0.18 + (i / (clothColors.length - 1)) * 0.64;
    clothAnchors.push({ pos: ropeCurve.getPoint(t), baseYaw: baseYawLaundry });
    clothInst.setColorAt(i, new THREE.Color(hex));
  });
  if (clothInst.instanceColor) clothInst.instanceColor.needsUpdate = true;
  group.add(clothInst);

  // 5. Layered Distant Misty Hills framing the entire 190m valley (1 merged draw call!)
  const hillParts: ColoredPartSpec[] = [];
  const hillGeom = createOrganicPuffGeometry(2, 0.42, 0.09);
  const hillSpecs: Array<[number, number, number, number, string]> = [
    [-42, 18, 17, 9, '#B4C9AC'],
    [42, 18, 17, 9, '#9AB583'],
    [-48, -22, 19, 12, '#9AB583'],
    [48, -24, 19, 12, '#B4C9AC'],
    [-50, -64, 21, 13, '#B4C9AC'],
    [50, -66, 20, 12, '#9AB583'],
    [-48, -108, 22, 14, '#9AB583'],
    [50, -110, 21, 13, '#B4C9AC'],
    [-46, -148, 20, 11, '#B8BDD0'],
    [46, -148, 20, 11, '#B8BDD0'],
    [-26, -184, 26, 10, '#C4BFD8'],
    [8, -188, 30, 11, '#C9C2DA'],
    [38, -182, 22, 10, '#BEB9D2'],
  ];
  for (const [hx, hz, sx, sy, col] of hillSpecs) {
    hillParts.push({
      geom: hillGeom,
      color: col,
      matrix: makeMatrix([hx, -1.4, hz], [0, 0, 0], [sx, sy, sx * 0.72]),
    });
  }
  const hillsMesh = new THREE.Mesh(
    mergeColoredParts(hillParts),
    applyWatercolorShader(new THREE.MeshLambertMaterial({ vertexColors: true }), paperTex, { warmEmissiveBoost: 0.10 })
  );
  hillsMesh.name = 'DistantMistyHills';
  hillsMesh.userData.skipOutline = true;
  group.add(hillsMesh);

  const dummy = new THREE.Object3D();
  const tmpColor = new THREE.Color();

  const isNearBuilding = (x: number, z: number, pad = 3.1): boolean => {
    for (const obs of WORLD_OBSTACLES) {
      if (Math.hypot(x - obs.x, z - obs.z) < obs.r + pad * 0.35) return true;
    }
    return false;
  };

  // 6. Soft Sunlit Watercolor Meadow Grass Clusters across all 5 zones (`InstancedMesh`, 1 draw call!)
  const grassCount = 1550;
  const grassGeom = createSunlitGrassClusterGeometry();
  const grassTimeUniform = { value: 0 };
  const grassMat = applyWatercolorShader(
    new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }),
    paperTex,
    { pigmentBleed: 0.10, warmEmissiveBoost: 0.11 }
  );
  const baseCompile = grassMat.onBeforeCompile;
  grassMat.onBeforeCompile = (shader, renderer) => {
    baseCompile(shader, renderer);
    shader.uniforms.uWindTime = grassTimeUniform;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uWindTime;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         #ifdef USE_INSTANCING
           vec3 instPos = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
           float sway = sin(uWindTime * 1.9 + instPos.x * 0.42 + instPos.z * 0.35) * 0.075;
           transformed.x += sway * (position.y * 2.4);
           transformed.z += sway * 0.45 * (position.y * 2.4);
         #endif`
      );
  };
  const grassInst = new THREE.InstancedMesh(grassGeom, grassMat, grassCount);
  const cTintSun = new THREE.Color('#FFFFFF');
  const cTintWarm = new THREE.Color('#F6F8DF');
  const cTintSage = new THREE.Color('#E3EEDB');

  let placedGrass = 0;
  let attempts = 0;
  while (placedGrass < grassCount && attempts < 11000) {
    attempts++;
    const gx = (rand() - 0.5) * 58;
    const gz = 12.0 - rand() * 182.0;
    if (sampleSurfaceType(gx, gz) !== 'grass') continue;
    const gy = sampleTerrainHeight(gx, gz);
    if (gy < LAKESIDE_WATER_LEVEL + 0.18) continue;
    if (gz > -150.5 && sampleNearestBrookPoint(gx, gz).dist < 1.85) continue;
    if (isNearBuilding(gx, gz, 2.2)) continue;

    const clumpField = Math.sin(gx * 0.46 + 0.7) * Math.cos(gz * 0.42 - 0.4);
    if (clumpField < -0.22 && rand() > 0.25) continue;

    dummy.position.set(gx, gy - 0.025, gz);
    dummy.rotation.set(0, rand() * Math.PI * 2, 0);
    const sc = 0.85 + rand() * 0.68;
    dummy.scale.set(sc * 1.15, sc * (0.78 + rand() * 0.36), sc * 1.15);
    dummy.updateMatrix();
    grassInst.setMatrixAt(placedGrass, dummy.matrix);

    const tCol = rand();
    if (tCol < 0.45) tmpColor.copy(cTintSun);
    else if (tCol < 0.78) tmpColor.copy(cTintWarm);
    else tmpColor.copy(cTintSage);
    grassInst.setColorAt(placedGrass, tmpColor);
    placedGrass++;
  }
  grassInst.count = placedGrass;
  grassInst.instanceMatrix.needsUpdate = true;
  if (grassInst.instanceColor) grassInst.instanceColor.needsUpdate = true;
  group.add(grassInst);

  // 7. Wildflower Clusters across all 5 zones (`InstancedMesh`, 1 draw call!)
  const flowerCount = 640;
  const flowerGeom = createWildflowerGeometry();
  const flowerMat = applyWatercolorShader(
    new THREE.MeshLambertMaterial({ color: '#FFFFFF', side: THREE.DoubleSide }),
    paperTex,
    { warmEmissiveBoost: 0.18 }
  );
  const flowerInst = new THREE.InstancedMesh(flowerGeom, flowerMat, flowerCount);
  const cButtercup = new THREE.Color('#FAD043');
  const cDaisy = new THREE.Color('#FFFDF6');
  const cCoral = new THREE.Color('#F08B75');
  const cLavender = new THREE.Color('#D4B6EC');

  let placedFlowers = 0;
  attempts = 0;
  while (placedFlowers < flowerCount && attempts < 7000) {
    attempts++;
    const fx = (rand() - 0.5) * 52;
    const fz = 11.0 - rand() * 179.0;
    if (sampleSurfaceType(fx, fz) !== 'grass') continue;
    const fy = sampleTerrainHeight(fx, fz);
    if (fy < LAKESIDE_WATER_LEVEL + 0.22) continue;
    if (fz > -150.5 && sampleNearestBrookPoint(fx, fz).dist < 1.8) continue;
    if (isNearBuilding(fx, fz, 2.0)) continue;

    dummy.position.set(fx, fy - 0.015, fz);
    dummy.rotation.set((rand() - 0.5) * 0.16, rand() * Math.PI * 2, (rand() - 0.5) * 0.16);
    dummy.scale.setScalar(0.92 + rand() * 0.68);
    dummy.updateMatrix();
    flowerInst.setMatrixAt(placedFlowers, dummy.matrix);

    const rF = rand();
    if (fz < -138 && rF > 0.62) tmpColor.copy(cLavender);
    else if (rF < 0.54) tmpColor.copy(cButtercup);
    else if (rF < 0.88) tmpColor.copy(cDaisy);
    else tmpColor.copy(cCoral);
    flowerInst.setColorAt(placedFlowers, tmpColor);
    placedFlowers++;
  }
  flowerInst.count = placedFlowers;
  flowerInst.instanceMatrix.needsUpdate = true;
  if (flowerInst.instanceColor) flowerInst.instanceColor.needsUpdate = true;
  group.add(flowerInst);

  // 8. Broadleaf, Weeping-Willow & Lakeside Trees across all 5 zones (`trunkInst` + `canopyInst` = 2 draw calls!)
  const treeCoords: Array<[number, number, number, 'broad' | 'willow' | 'dusk']> = [
    // Zone 1 LOVE
    [-8.5, 4.2, 1.2, 'broad'],
    [-14.5, -2.5, 1.35, 'broad'],
    [-18.0, -10.5, 1.25, 'broad'],
    [13.8, 3.2, 1.25, 'broad'],
    [18.2, -4.5, 1.35, 'broad'],
    [20.2, -16.2, 1.3, 'broad'],
    [-20.5, -18.5, 1.2, 'broad'],
    [-22.5, -28.0, 1.35, 'broad'],
    // Zone 2 CREATION
    [-14.5, -34.0, 1.3, 'broad'],
    [16.5, -39.0, 1.35, 'broad'],
    [-15.2, -49.0, 1.28, 'broad'],
    [16.0, -56.0, 1.32, 'broad'],
    [-15.0, -66.0, 1.3, 'broad'],
    [16.2, -73.0, 1.35, 'broad'],
    [-14.5, -83.0, 1.28, 'broad'],
    [15.8, -87.0, 1.25, 'willow'],
    // Zone 3 CURIOSITY (Grand Weeping Willow right beside Willow Loom per `05 - World B`!)
    [8.6, -100.2, 1.65, 'willow'],
    [-8.8, -95.5, 1.35, 'willow'],
    [-13.5, -109.0, 1.3, 'broad'],
    [11.2, -116.5, 1.28, 'broad'],
    // Zone 4 EDUCATION (Scholar's Courtyard shade trees)
    [-13.8, -124.0, 1.35, 'broad'],
    [13.8, -126.5, 1.32, 'broad'],
    [-13.5, -135.5, 1.3, 'broad'],
    [13.5, -141.0, 1.32, 'broad'],
    // Zone 5 CONNECT (Pastel Dusk Lakeside trees & western island grove per `06 - World C`!)
    [2.6, -162.5, 1.35, 'willow'],
    [9.4, -160.2, 1.32, 'dusk'],
    [17.2, -162.0, 1.38, 'dusk'],
    [14.2, -168.0, 1.3, 'dusk'],
    [-18.2, -162.0, 1.4, 'dusk'],
    [-21.5, -164.5, 1.3, 'dusk'],
    [-16.0, -165.0, 1.22, 'dusk'],
  ];

  const trunkGeom = new THREE.CylinderGeometry(0.16, 0.30, 2.4, 8);
  trunkGeom.translate(0, 1.15, 0);
  const trunkMat = applyWatercolorShader(new THREE.MeshLambertMaterial({ color: '#8B6547' }), paperTex);
  const trunkInst = new THREE.InstancedMesh(trunkGeom, trunkMat, treeCoords.length);
  trunkInst.castShadow = true;
  trunkInst.receiveShadow = true;

  const canopyGeom = createOrganicPuffGeometry(2, 0.78, 0.13);
  const canopyMat = applyWatercolorShader(
    new THREE.MeshLambertMaterial({ color: '#FFFFFF' }),
    paperTex,
    { pigmentBleed: 0.18, warmEmissiveBoost: 0.05 }
  );
  const canopyInst = new THREE.InstancedMesh(canopyGeom, canopyMat, treeCoords.length * 3);
  canopyInst.castShadow = true;
  canopyInst.receiveShadow = true;

  const cLeafSun = new THREE.Color('#95B76A');
  const cLeafSage = new THREE.Color('#75995D');
  const cLeafGold = new THREE.Color('#B5C873');
  const cLeafWillow = new THREE.Color('#A8C472');
  const cLeafDusk = new THREE.Color('#839B88');

  const willowFrondAnchors: Array<[number, number, number, number]> = [];
  let canopyIdx = 0;

  treeCoords.forEach(([tx, tz, sc, kind], idx) => {
    const ty = sampleTerrainHeight(tx, tz);
    dummy.position.set(tx, ty - 0.15, tz);
    dummy.rotation.set((rand() - 0.5) * 0.08, rand() * Math.PI * 2, (rand() - 0.5) * 0.08);
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(idx, dummy.matrix);

    const colA = kind === 'willow' ? cLeafWillow : kind === 'dusk' ? cLeafDusk : cLeafSun;
    const colB = kind === 'dusk' ? cLeafSage : cLeafSage;
    const colC = kind === 'willow' ? cLeafGold : kind === 'dusk' ? cLeafSun : cLeafGold;

    const puffs: Array<[number, number, number, number, THREE.Color]> = [
      [0.0, 2.6 * sc, 0.0, 1.48 * sc, colA],
      [-0.68 * sc, 2.18 * sc, 0.42 * sc, 1.08 * sc, colB],
      [0.65 * sc, 2.25 * sc, -0.38 * sc, 1.12 * sc, colC],
    ];
    for (const [ox, oy, oz, rScale, col] of puffs) {
      dummy.position.set(tx + ox, ty + oy, tz + oz);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      dummy.scale.setScalar(rScale);
      dummy.updateMatrix();
      canopyInst.setMatrixAt(canopyIdx, dummy.matrix);
      canopyInst.setColorAt(canopyIdx, col);
      canopyIdx++;
    }

    if (kind === 'willow') {
      for (let w = 0; w < 8; w++) {
        const ang = (w / 8) * Math.PI * 2 + rand() * 0.3;
        const r = 1.25 * sc;
        willowFrondAnchors.push([tx + Math.cos(ang) * r, ty + 2.45 * sc, tz + Math.sin(ang) * r, ang]);
      }
    }
  });
  trunkInst.instanceMatrix.needsUpdate = true;
  canopyInst.count = canopyIdx;
  canopyInst.instanceMatrix.needsUpdate = true;
  if (canopyInst.instanceColor) canopyInst.instanceColor.needsUpdate = true;
  group.add(trunkInst, canopyInst);

  // 9. Cascading Weeping-Willow Fronds & Swaying Lakeside Cattails (`InstancedMesh`, wind-swayed!)
  const willowGeom = createWillowFrondGeometry();
  const willowMat = applyWatercolorShader(
    new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }),
    paperTex,
    { warmEmissiveBoost: 0.08 }
  );
  const willowInst = new THREE.InstancedMesh(willowGeom, willowMat, willowFrondAnchors.length);
  willowFrondAnchors.forEach(([wx, wy, wz, ang], i) => {
    dummy.position.set(wx, wy, wz);
    dummy.rotation.set(0, ang, 0);
    dummy.scale.setScalar(0.95 + (i % 3) * 0.12);
    dummy.updateMatrix();
    willowInst.setMatrixAt(i, dummy.matrix);
  });
  willowInst.instanceMatrix.needsUpdate = true;
  group.add(willowInst);

  // Swaying Lakeside Cattail Reeds framing the Pastel Lakeside foreground (`06 - World C`!)
  const cattailSpots: Array<[number, number]> = [
    [-2.8, -149.4], [-3.5, -150.2], [-6.5, -150.8], [-7.4, -151.6], [-8.8, -150.5],
    [3.8, -149.8], [7.2, -151.0], [8.1, -151.8], [9.4, -151.2], [11.0, -152.2],
    [-2.8, -159.4], [2.9, -159.2], [4.2, -158.6], [-15.2, -160.8], [-14.4, -162.2],
    // Also a few streamside reeds in Pattern Garden (`05 - World B`)
    [2.6, -96.8], [-2.2, -99.6], [7.2, -84.2], [6.2, -81.2],
  ];
  const cattailGeom = createCattailClusterGeometry();
  const cattailInst = new THREE.InstancedMesh(cattailGeom, willowMat, cattailSpots.length);
  cattailSpots.forEach(([cx, cz], i) => {
    const cy = Math.max(LAKESIDE_WATER_LEVEL - 0.08, sampleTerrainHeight(cx, cz) - 0.04);
    dummy.position.set(cx, cy, cz);
    dummy.rotation.set(0, rand() * Math.PI * 2, 0);
    dummy.scale.setScalar(0.9 + rand() * 0.32);
    dummy.updateMatrix();
    cattailInst.setMatrixAt(i, dummy.matrix);
  });
  cattailInst.instanceMatrix.needsUpdate = true;
  group.add(cattailInst);

  // 10. Mossy Stream Boulders, Pier Mouse-Door Stepping Stones & Path Cobbles (`InstancedMesh`, 1 draw call!)
  const stoneCoords: Array<[number, number, number, boolean]> = [
    [-2.4, -3.2, 0.36, false], [-2.1, -4.0, 0.34, false], [-1.6, -4.8, 0.35, false],
    [6.8, -13.5, 0.38, false], [5.4, -14.8, 0.35, false],
    [-8.2, -19.2, 0.52, false], [-6.2, -21.9, 0.62, false], [6.4, -22.8, 0.58, false],
    [9.8, -63.5, 0.54, false], [9.6, -81.5, 0.58, false], [6.8, -96.5, 0.52, false],
    [-2.8, -99.8, 0.55, false], [13.2, -104.5, 0.75, false], [14.0, -109.5, 0.82, false],
    // Stepping stones leading along East Bridge Pier right to `MousePierDoor` (`06 - World C`!)
    [2.95, -151.2, 0.38, true],
    [2.65, -151.9, 0.36, true],
    [2.38, -152.6, 0.38, true],
    [2.12, -153.3, 0.36, true],
    [1.82, -153.9, 0.38, true],
  ];
  const cobbleCount = 95;
  const rockGeom = createOrganicPuffGeometry(1, 0.64, 0.16);
  const rockMat = applyWatercolorShader(
    new THREE.MeshLambertMaterial({ color: '#CEC6B5' }),
    paperTex,
    { pigmentBleed: 0.14 }
  );
  const rockInst = new THREE.InstancedMesh(rockGeom, rockMat, stoneCoords.length + cobbleCount);
  rockInst.receiveShadow = true;

  let rIdx = 0;
  for (const [rx, rz, rScale, isStepStone] of stoneCoords) {
    const ry = isStepStone ? LAKESIDE_WATER_LEVEL + 0.04 : sampleTerrainHeight(rx, rz) + rScale * 0.20;
    dummy.position.set(rx, ry, rz);
    dummy.rotation.set(0, rand() * Math.PI * 2, 0);
    dummy.scale.set(rScale * 1.25, isStepStone ? 0.14 : rScale * 0.82, rScale * 1.05);
    dummy.updateMatrix();
    rockInst.setMatrixAt(rIdx++, dummy.matrix);
  }
  for (let i = 0; i < cobbleCount; i++) {
    const segIdx = Math.floor(rand() * (MAIN_PATH_PTS.length - 1));
    const t = rand();
    const px = THREE.MathUtils.lerp(MAIN_PATH_PTS[segIdx][0], MAIN_PATH_PTS[segIdx + 1][0], t) + (rand() - 0.5) * 2.1;
    const pz = THREE.MathUtils.lerp(MAIN_PATH_PTS[segIdx][1], MAIN_PATH_PTS[segIdx + 1][1], t) + (rand() - 0.5) * 1.4;
    if (sampleLakeBasinMask(px, pz) > 0.15) continue;
    const py = sampleTerrainHeight(px, pz);
    dummy.position.set(px, py - 0.015, pz);
    dummy.rotation.set(0, rand() * Math.PI * 2, 0);
    const cs = 0.18 + rand() * 0.19;
    dummy.scale.set(cs * 1.3, 0.055, cs);
    dummy.updateMatrix();
    rockInst.setMatrixAt(rIdx++, dummy.matrix);
  }
  rockInst.count = rIdx;
  rockInst.instanceMatrix.needsUpdate = true;
  group.add(rockInst);

  // 11. Rustic Wooden Split-Rail Fences across all 5 zones (`InstancedMesh`, 1 draw call!)
  const fenceSegs: Array<[number, number, number]> = [
    [5.6, -5.2, -0.35],
    [6.4, -7.1, -0.15],
    [-2.4, -8.5, 0.28],
    [-5.2, -15.4, 1.25],
    [4.2, -33.5, -0.12],
    [-4.2, -46.5, 0.15],
    [4.2, -56.0, -0.10],
    [-4.2, -65.0, 0.12],
    [4.2, -74.5, -0.12],
    [-3.8, -93.0, 0.22],
    [4.4, -122.0, -0.18],
    [-4.4, -132.5, 0.18],
    [6.8, -150.2, -0.42],
    [8.6, -151.1, -0.42],
    [3.8, -160.2, 0.32],
  ];
  const fencePostGeom = new THREE.CylinderGeometry(0.06, 0.075, 0.82, 7);
  fencePostGeom.translate(0, 0.38, 0);
  const fenceMat = applyWatercolorShader(new THREE.MeshLambertMaterial({ color: '#9D714B' }), paperTex);
  const fenceInst = new THREE.InstancedMesh(fencePostGeom, fenceMat, fenceSegs.length * 4);
  fenceInst.castShadow = true;
  let fIdx = 0;
  for (const [fx, fz, rotY] of fenceSegs) {
    const cosR = Math.cos(rotY);
    const sinR = Math.sin(rotY);
    for (const end of [-0.85, 0.85]) {
      const px = fx + end * sinR;
      const pz = fz + end * cosR;
      dummy.position.set(px, sampleTerrainHeight(px, pz) - 0.04, pz);
      dummy.rotation.set(0, rotY, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      fenceInst.setMatrixAt(fIdx++, dummy.matrix);
    }
    const fy = sampleTerrainHeight(fx, fz);
    for (const railY of [0.34, 0.62]) {
      dummy.position.set(fx, fy + railY, fz);
      dummy.rotation.set(Math.PI / 2, 0, -rotY);
      dummy.scale.set(0.65, 2.15, 0.65);
      dummy.updateMatrix();
      fenceInst.setMatrixAt(fIdx++, dummy.matrix);
    }
  }
  fenceInst.count = fIdx;
  fenceInst.instanceMatrix.needsUpdate = true;
  group.add(fenceInst);

  // 12. Curling Watercolor Chimney Smoke Puffs (Bakery + 3 Dusk Lakeside Cottages = 1 `InstancedMesh`!)
  const bRot = LANDMARK_COORDS.bakery.rotY;
  const chimSources: Array<[number, number, number]> = [
    [
      LANDMARK_COORDS.bakery.x + 1.38 * Math.cos(bRot) + (-0.45) * Math.sin(bRot),
      sampleTerrainHeight(LANDMARK_COORDS.bakery.x, LANDMARK_COORDS.bakery.z) + 4.78,
      LANDMARK_COORDS.bakery.z - 1.38 * Math.sin(bRot) + (-0.45) * Math.cos(bRot),
    ],
    ...duskChimneys,
  ];
  const puffsPerChimney = 8;
  const smokeTotal = chimSources.length * puffsPerChimney;
  const smokeGeom = createOrganicPuffGeometry(1, 0.88, 0.12);
  const smokeMat = new THREE.MeshBasicMaterial({
    color: '#FCF8EE',
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
  });
  const smokeInst = new THREE.InstancedMesh(smokeGeom, smokeMat, smokeTotal);
  group.add(smokeInst);

  // 13. Expanding Sepia-Ink Ground Click Ripple Ring
  const rippleGeom = new THREE.RingGeometry(0.18, 0.25, 32);
  rippleGeom.rotateX(-Math.PI / 2);
  const rippleMat = new THREE.MeshBasicMaterial({
    color: '#6E5340',
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const rippleMesh = new THREE.Mesh(rippleGeom, rippleMat);
  rippleMesh.userData.skipOutline = true;
  rippleMesh.visible = false;
  group.add(rippleMesh);

  let rippleAge = 99;

  return {
    group,
    waterMat,
    lakeWaterMat,
    triggerGroundRipple(x: number, y: number, z: number) {
      rippleMesh.position.set(x, y + 0.04, z);
      rippleMesh.scale.setScalar(0.35);
      rippleMesh.visible = true;
      rippleAge = 0;
    },
    triggerLakeRipple(x: number, z: number) {
      notifyLakesideScenery({ type: 'ripple', x, z });
    },
    setLakesideLanternsLit(lit: boolean) {
      notifyLakesideScenery({ type: 'lanterns', lit });
    },
    update(time: number, dt: number, sluiceBoost: number) {
      grassTimeUniform.value = time;
      waterMat.uniforms.uTime.value = time;
      waterMat.uniforms.uSluiceBoost.value = sluiceBoost;

      lakeWaterMat.uniforms.uTime.value = time;
      if (activeLakeRippleAge < 4.6) {
        activeLakeRippleAge += dt;
        lakeWaterMat.uniforms.uRippleAge.value = activeLakeRippleAge;
      }

      // Animate laundry line cloths
      for (let i = 0; i < clothAnchors.length; i++) {
        const a = clothAnchors[i];
        dummy.position.copy(a.pos);
        dummy.rotation.set(
          0.14 + Math.sin(time * 2.6 + i * 0.9) * 0.18,
          a.baseYaw,
          Math.cos(time * 1.9 + i * 1.2) * 0.06
        );
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        clothInst.setMatrixAt(i, dummy.matrix);
      }
      clothInst.instanceMatrix.needsUpdate = true;

      // Gentle breeze sway on weeping-willow fronds
      for (let i = 0; i < willowFrondAnchors.length; i++) {
        const [wx, wy, wz, ang] = willowFrondAnchors[i];
        dummy.position.set(wx, wy, wz);
        dummy.rotation.set(
          Math.sin(time * 1.4 + i * 0.7) * 0.10,
          ang,
          Math.cos(time * 1.2 + i * 0.5) * 0.08
        );
        dummy.scale.setScalar(0.95 + (i % 3) * 0.12);
        dummy.updateMatrix();
        willowInst.setMatrixAt(i, dummy.matrix);
      }
      willowInst.instanceMatrix.needsUpdate = true;

      // Curling chimney smoke across Bakery + Dusk Lakeside Cottages
      let sIdx = 0;
      for (let c = 0; c < chimSources.length; c++) {
        const [cx, cy, cz] = chimSources[c];
        for (let i = 0; i < puffsPerChimney; i++) {
          const phase = (time * 0.20 + i / puffsPerChimney + c * 0.27) % 1.0;
          const rise = phase * 4.4;
          const driftX = Math.sin(phase * 4.2 + i + c) * 0.32 + phase * 0.78;
          const driftZ = -phase * 0.55 + Math.cos(phase * 3.1 + i) * 0.22;
          const puffScale = (0.14 + phase * 0.38) * Math.sin(phase * Math.PI);
          dummy.position.set(cx + driftX, cy + rise, cz + driftZ);
          dummy.rotation.set(time * 0.25 + i, time * 0.18, 0);
          dummy.scale.setScalar(Math.max(0.001, puffScale));
          dummy.updateMatrix();
          smokeInst.setMatrixAt(sIdx++, dummy.matrix);
        }
      }
      smokeInst.instanceMatrix.needsUpdate = true;

      if (rippleAge < 0.55) {
        rippleAge += dt;
        const t = Math.min(1, rippleAge / 0.55);
        const ease = 1 - Math.pow(1 - t, 3);
        rippleMesh.scale.setScalar(0.4 + ease * 2.1);
        rippleMat.opacity = (1 - t) * 0.62;
        if (t >= 1) rippleMesh.visible = false;
      }
    },
  };
}
