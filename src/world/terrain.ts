import * as THREE from 'three';
import type { CharacterId, SurfaceType, ZoneId } from './contracts';

export interface ObstacleCircle {
  x: number;
  z: number;
  r: number;
  /** Obstacle height above ground so Moth can fly cleanly over roofs/walls */
  height?: number;
  label?: string;
  /** Optional workshop/pier id allowing Mouse (`0.20m` radius) through its miniature doorway corridor */
  mouseDoorId?: string;
}

export interface BridgeSpan {
  id: string;
  x: number;
  z: number;
  halfLength: number;
  halfWidth: number;
  deckBaseY: number;
  archRise: number;
  surface: SurfaceType;
}

export interface MouseDoorCorridor {
  id: string;
  /** Doorway threshold `[x, z]` */
  doorX: number;
  doorZ: number;
  /** Cozy interior pocket center `[x, z]` */
  interiorX: number;
  interiorZ: number;
  /** Corridor half-width (`~0.55m`) & pocket radius (`~1.25m`) accessible strictly to `'mouse'` */
  corridorRadius: number;
  interiorRadius: number;
  floorY: number;
}

export const LAKESIDE_WATER_LEVEL = -1.2;

export const STARGAZER_CLIFF = {
  x: 17.5,
  z: -107.0,
  topY: 9.5,
  plateauRadius: 4.1,
  baseRadius: 7.4,
} as const;

// Continuous 5-Zone Northward Spine (`Z = +11` -> `Z = -166`)
export const MAIN_PATH_PTS: ReadonlyArray<readonly [number, number]> = [
  [0.0, 11.2],
  [0.0, 8.0],     // Spawn & Zone 1 LOVE arrival
  [-0.2, 5.2],    // Passes Carved Spawn Signboard at [-2.15, 5.5]
  [1.2, 0.2],
  [3.5, -5.4],
  [4.4, -9.6],    // Passes Open-Shutter Bakery at [8.8, -9.5]
  [1.8, -14.8],   // Cobble spur junction to Oak Waterwheel Mill
  [2.4, -21.5],   // Crosses Village Wooden Footbridge #1 over Babbling Brook!
  [1.1, -26.5],
  [0.0, -31.0],   // Zone 2 CREATION arrival
  [-1.1, -37.8],  // Passes 01 MediaForge MoE Foundry [-6.8, -38.0] & Pip perch [-4.8, -36.5]
  [0.9, -46.8],   // Passes 02 Odyssey Dispatch Pavilion [5.8, -47.0]
  [-0.9, -55.8],  // Passes 03 Sentinel Pose-Chime Arch [-6.4, -56.0]
  [0.9, -64.8],   // Passes 04 Traffic PSA 4-Channel Sluice [6.0, -65.0]
  [-0.8, -73.8],  // Passes 05 Geosmin Apothecary Scale [-6.2, -74.0]
  [0.8, -82.8],   // Passes 06 OceanXAI Sounding Pool [6.4, -83.0]
  [1.5, -91.5],   // Zone 3 CURIOSITY arrival (Lumi perch at [5.4, 1.8, -93.5])
  [0.5, -98.5],   // Crosses Pattern Garden Footbridge #2 beside Weeping-Willow Loom!
  [-0.7, -104.5], // Passes Foundation Mouse-Door Backstage [-5.4, -104.5]
  [0.0, -110.8],
  [0.0, -115.5],  // Stone Arch Gear Gate [0.0, -115.5] (with open bypass path on +X!)
  [0.0, -121.0],  // Zone 4 EDUCATION arrival (Scholar's Terrace)
  [-0.6, -125.0], // Passes VNR VJIET Pavilion [-6.2, -125.0]
  [0.6, -133.0],  // Passes Sri Chaitanya Pavilion [6.2, -133.0]
  [-0.5, -140.5], // Passes Jeevadan High School Pavilion [-5.8, -140.5]
  [0.0, -148.0],  // Zone 5 CONNECT arrival (Pastel Dusk Lakeside)
  [0.0, -155.0],  // Crosses Arched Stone Bridge over Pastel Lakeside!
  [0.8, -161.2],  // North shore dusk cottage path
  [3.4, -165.5],
];

// Permanently open Sunlit Wildflower Bypass Footpath beside the Three-Gear Stone Arch (`Z = -115.5`)
export const WANDERER_DETOUR_PTS: ReadonlyArray<readonly [number, number]> = [
  [0.0, -110.8],
  [4.4, -112.8],
  [5.4, -115.5],
  [4.2, -118.4],
  [0.0, -121.0],
];

// Cobble spur leading to Oak Waterwheel & Sluice Lever overlook
export const MILL_SPUR_PTS: ReadonlyArray<readonly [number, number]> = [
  [1.8, -14.8],
  [-2.2, -16.0],
  [-5.8, -17.0],
  [-9.2, -17.8],
];

// Continuous crystal mountain brook & stream flowing into the Pastel Lakeside (`Z = -151`)
export const BROOK_PTS: ReadonlyArray<readonly [number, number]> = [
  [-22.0, -22.5],
  [-14.2, -20.4],
  [-9.4, -19.6],   // Splash pool beneath Oak Waterwheel paddles
  [-3.4, -20.6],
  [2.4, -21.5],    // Flows under Village Wooden Footbridge #1
  [9.2, -23.5],
  [11.8, -32.5],
  [11.4, -47.0],
  [10.6, -57.5],
  [8.9, -65.0],    // Feeds Traffic PSA 4-channel pebble sluice
  [10.2, -74.0],
  [8.4, -83.0],    // Deepens beside OceanXAI sounding pool
  [8.6, -92.5],
  [4.8, -98.0],    // Powers Weeping-Willow Water-Loom paddlewheel
  [0.5, -98.5],    // Flows under Pattern Garden Wooden Footbridge #2
  [-5.8, -99.8],
  [-11.8, -104.5],
  [-12.6, -118.0],
  [-12.2, -134.0],
  [-9.5, -145.5],
  [-4.2, -151.2],  // Empties gently into Pastel Lakeside basin!
];

export const BRIDGE_CENTER = { x: 2.4, z: -21.5, halfLength: 2.35, halfWidth: 1.55 };

export const BRIDGE_SPANS: ReadonlyArray<BridgeSpan> = [
  {
    id: 'village-footbridge',
    x: 2.4,
    z: -21.5,
    halfLength: 2.35,
    halfWidth: 1.55,
    deckBaseY: 0.76,
    archRise: 0.28,
    surface: 'wood',
  },
  {
    id: 'pattern-garden-footbridge',
    x: 0.5,
    z: -98.5,
    halfLength: 2.45,
    halfWidth: 1.60,
    deckBaseY: 1.28,
    archRise: 0.30,
    surface: 'wood',
  },
  {
    id: 'lakeside-stone-bridge',
    x: 0.0,
    z: -155.0,
    halfLength: 4.55,
    halfWidth: 1.72,
    deckBaseY: 0.32,
    archRise: 1.52, // Crown reaches ~1.84m matching lakeside_bridge.glb!
    surface: 'cobble',
  },
];

export const LANDMARK_COORDS = {
  spawn: { x: 0.0, z: 8.0, yaw: Math.PI },
  trailheadSign: { x: -2.15, z: 5.5, rotY: 0.36 },
  bakery: { x: 8.8, z: -9.5, rotY: -0.72 },
  waterwheelMill: { x: -11.8, z: -19.8, rotY: 0.16 },
  sluiceStandSpot: { x: -9.2, z: -17.8 },
  mediaforge: { x: -6.8, z: -38.0, rotY: 0.38 },
  odyssey: { x: 5.8, z: -47.0, rotY: -0.42 },
  sentinel: { x: -6.4, z: -56.0, rotY: 0.36 },
  trafficPsa: { x: 6.0, z: -65.0, rotY: -0.38 },
  geosmin: { x: -6.2, z: -74.0, rotY: 0.36 },
  oceanxai: { x: 6.4, z: -83.0, rotY: -0.44 },
  willowLoom: { x: 4.8, z: -98.0, rotY: -0.28 },
  mouseBackstage: { x: -5.4, z: -104.5, rotY: 0.42 },
  stargazerOrrery: { x: STARGAZER_CLIFF.x, z: STARGAZER_CLIFF.z, rotY: -0.52 },
  stoneGate: { x: 0.0, z: -115.5, rotY: 0.0 },
  vnrVjiet: { x: -6.2, z: -125.0, rotY: 0.38 },
  sriChaitanya: { x: 6.2, z: -133.0, rotY: -0.38 },
  jeevadanSchool: { x: -5.8, z: -140.5, rotY: 0.36 },
  lakesideBridge: { x: 0.0, z: -155.0, rotY: 0.0 },
  lanternPostbox: { x: 2.25, z: -150.1, rotY: -0.45 },
} as const;

let stoneGateDoorsOpen = true;

export function setStoneGateDoorsOpen(open: boolean): void {
  stoneGateDoorsOpen = open;
}

export function isStoneGateDoorsOpen(): boolean {
  return stoneGateDoorsOpen;
}

export function zoneAtZ(z: number): ZoneId {
  if (z >= -27.0) return 'love';
  if (z >= -89.0) return 'creation';
  if (z >= -119.0) return 'curiosity';
  if (z >= -145.0) return 'education';
  return 'connect';
}

function distToPolyline(
  x: number,
  z: number,
  pts: ReadonlyArray<readonly [number, number]>
): { dist: number; tAlong: number; closestX: number; closestZ: number } {
  let minD2 = Infinity;
  let bestT = 0;
  let bestX = pts[0][0];
  let bestZ = pts[0][1];
  const segCount = pts.length - 1;

  for (let i = 0; i < segCount; i++) {
    const ax = pts[i][0];
    const az = pts[i][1];
    const bx = pts[i + 1][0];
    const bz = pts[i + 1][1];
    const abx = bx - ax;
    const abz = bz - az;
    const len2 = abx * abx + abz * abz + 1e-8;
    const t = Math.max(0, Math.min(1, ((x - ax) * abx + (z - az) * abz) / len2));
    const cx = ax + abx * t;
    const cz = az + abz * t;
    const dx = x - cx;
    const dz = z - cz;
    const d2 = dx * dx + dz * dz;
    if (d2 < minD2) {
      minD2 = d2;
      bestT = (i + t) / segCount;
      bestX = cx;
      bestZ = cz;
    }
  }
  return { dist: Math.sqrt(minD2), tAlong: bestT, closestX: bestX, closestZ: bestZ };
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Water surface elevation slopes gently from the Village Waterwheel (`+0.72m`)
 * along the Workshop Stream & Willow Loom (`+0.34m`) into the Pastel Lakeside (`-1.20m`).
 */
export function sampleBrookWaterLevel(x: number, z = -20.5): number {
  if (z > -25.0) {
    return 0.72 - (x + 10.0) * 0.018;
  }
  if (z > -102.0) {
    const t = smoothstep(-25.0, -102.0, z);
    return THREE.MathUtils.lerp(0.50, 0.34, t);
  }
  const tLake = smoothstep(-102.0, -151.0, z);
  return THREE.MathUtils.lerp(0.34, LAKESIDE_WATER_LEVEL, tLake);
}

/**
 * Analytical lake basin mask (`0` on dry land, `1` in open Pastel Lakeside water `Z < -150`).
 * Leaves the South Shore (`Z > -150.4`), North Dusk Cottage Peninsula (`Z < -159.4, X in [-6, +18]`),
 * and Bridge Abutments dry!
 */
export function sampleLakeBasinMask(x: number, z: number): number {
  if (z > -148.5) return 0;

  // Channel narrows under the Arched Stone Bridge (`Z = -150.5 .. -159.5`)
  const northChannel = smoothstep(-149.8, -152.2, z);

  // North Dusk Cottage Peninsula (`Z = -159.5 .. -172.5, X = -5.5 .. +22.0`) rises softly out of the lake!
  const penX = (x - 6.8) / 11.8;
  const penZ = (z + 165.2) / 6.4;
  const peninsulaDry = Math.exp(-(penX * penX + penZ * penZ) * 1.35);

  // Bridge south & north stone abutments
  const southAbut = Math.exp(-(Math.pow(x / 3.4, 2) + Math.pow((z + 150.4) / 2.2, 2)));
  const northAbut = Math.exp(-(Math.pow(x / 3.4, 2) + Math.pow((z + 159.6) / 2.2, 2)));

  // Far western scenic dusk island (`[-19, -163]`, matching left horizon of `06 - World C`!)
  const islX = (x + 19.5) / 6.2;
  const islZ = (z + 163.5) / 5.2;
  const westIslandDry = Math.exp(-(islX * islX + islZ * islZ) * 1.5);

  const dryKeep = Math.max(peninsulaDry, southAbut * 0.92, northAbut * 0.92, westIslandDry);
  return THREE.MathUtils.clamp(northChannel - dryKeep * 1.12, 0, 1);
}

const FLAT_PADS: ReadonlyArray<{ x: number; z: number; innerR: number; outerR: number; targetY: number }> = [
  { x: 0.0, z: 7.2, innerR: 2.8, outerR: 6.5, targetY: 0.08 },      // Spawn & Trailhead Sign
  { x: 8.8, z: -9.5, innerR: 3.1, outerR: 7.0, targetY: 0.56 },     // Bakery
  { x: -11.4, z: -19.4, innerR: 3.0, outerR: 8.4, targetY: 1.52 },  // Waterwheel Mill
  { x: -6.8, z: -38.0, innerR: 3.4, outerR: 7.2, targetY: 1.10 },   // 01 MediaForge
  { x: 5.8, z: -47.0, innerR: 3.2, outerR: 6.8, targetY: 1.18 },    // 02 Odyssey
  { x: -6.4, z: -56.0, innerR: 3.2, outerR: 6.8, targetY: 1.24 },   // 03 Sentinel
  { x: 6.0, z: -65.0, innerR: 3.1, outerR: 6.4, targetY: 0.92 },    // 04 Traffic PSA (streamside)
  { x: -6.2, z: -74.0, innerR: 3.2, outerR: 6.8, targetY: 1.32 },   // 05 Geosmin
  { x: 6.4, z: -83.0, innerR: 2.6, outerR: 5.6, targetY: 0.86 },    // 06 OceanXAI Sounding Dock
  { x: 4.8, z: -98.0, innerR: 2.8, outerR: 5.8, targetY: 0.95 },    // Willow Loom bank
  { x: -5.4, z: -104.5, innerR: 2.8, outerR: 6.0, targetY: 1.48 },  // Mouse Backstage Workshop
  { x: 0.0, z: -115.5, innerR: 3.6, outerR: 7.8, targetY: 1.85 },   // Stone Arch Gate
  { x: -6.2, z: -125.0, innerR: 3.4, outerR: 7.2, targetY: 2.38 },  // VNR VJIET Pavilion
  { x: 6.2, z: -133.0, innerR: 3.4, outerR: 7.2, targetY: 2.42 },   // Sri Chaitanya Pavilion
  { x: -5.8, z: -140.5, innerR: 3.4, outerR: 7.2, targetY: 2.15 },  // Jeevadan Pavilion
  { x: 0.0, z: -149.8, innerR: 2.8, outerR: 6.2, targetY: 0.30 },   // South Lakeside Bridge approach
  { x: 0.0, z: -160.2, innerR: 2.6, outerR: 5.8, targetY: 0.34 },   // North Lakeside Bridge landing
  { x: 6.8, z: -162.8, innerR: 3.2, outerR: 6.8, targetY: 0.72 },   // Dusk Lakeside Cottages terrace
  { x: 13.4, z: -159.5, innerR: 2.8, outerR: 5.8, targetY: 0.95 },  // East Dusk Cottage knoll
];

/**
 * Continuous analytical heightfield across all 5 zones (`X in [-40, +42], Z in [+18, -178]`).
 */
export function sampleTerrainHeight(x: number, z: number): number {
  // 1. Longitudinal 5-zone elevation profile:
  //    LOVE (0 -> 1.1m) -> CREATION (1.1 -> 1.35m) -> CURIOSITY (1.4 -> 1.85m) ->
  //    EDUCATION Scholar's Terrace (2.35m) -> CONNECT Pastel Lakeside shoreline (+0.25m / -2.2m basin)
  let h = 0.0;
  if (z >= -28.0) {
    h = Math.max(0, (-z + 6.0) * 0.034);
  } else if (z >= -90.0) {
    const t = smoothstep(-28.0, -90.0, z);
    h = THREE.MathUtils.lerp(1.15, 1.38, t);
  } else if (z >= -118.0) {
    const t = smoothstep(-90.0, -118.0, z);
    h = THREE.MathUtils.lerp(1.38, 1.88, t);
  } else if (z >= -143.0) {
    // Elevated sunlit Scholar's Courtyard Terrace (`y ~ 2.35m`)
    const up = smoothstep(-118.0, -123.5, z);
    const down = smoothstep(-138.5, -145.5, z);
    h = THREE.MathUtils.lerp(1.88, 2.38, up) * (1.0 - down * 0.62);
  } else {
    const tShore = smoothstep(-143.0, -150.0, z);
    h = THREE.MathUtils.lerp(1.42, 0.28, tShore);
  }

  // 2. Soft rolling valley cradle along east/west flanks (gentler in open Zone 5 Lakeside!)
  const lakeFade = 1.0 - smoothstep(-142.0, -154.0, z);
  const flank = Math.max(0, (Math.abs(x) - 12.5) / 22.0);
  h += flank * flank * 3.1 * (0.28 + 0.72 * lakeFade);

  // 3. Organic watercolor meadow undulations
  h +=
    0.22 * Math.sin(x * 0.11 + 0.5) * Math.cos(z * 0.085 - 0.3) +
    0.11 * Math.sin(x * 0.22 - z * 0.16);

  // 4. Signature terraced agricultural green hill in Zone 1/2 northwest (`[-24, -29]`, from `04 - World A`)
  const tx = (x + 25.0) / 13.5;
  const tz = (z + 29.0) / 15.0;
  const terraceMask = Math.exp(-(tx * tx + tz * tz));
  if (terraceMask > 0.015) {
    const rawRise = terraceMask * 5.1;
    const steps = Math.floor(rawRise * 1.35) / 1.35 + 0.35 * ((rawRise * 1.35) % 1.0);
    h += 0.55 * rawRise + 0.45 * steps;
  }

  // 5. Terraced contour hill west of Pattern Garden (`[-23, -96]`, matching `05 - World B` left hills!)
  const gx = (x + 23.5) / 13.0;
  const gz = (z + 96.0) / 15.5;
  const gardenHillMask = Math.exp(-(gx * gx + gz * gz));
  if (gardenHillMask > 0.015) {
    const rawG = gardenHillMask * 4.8;
    const gSteps = Math.floor(rawG * 1.4) / 1.4 + 0.32 * ((rawG * 1.4) % 1.0);
    h += 0.5 * rawG + 0.5 * gSteps;
  }

  // 6. Smooth landmark foundation pads
  for (const pad of FLAT_PADS) {
    if (Math.abs(z - pad.z) > pad.outerR + 1.0 || Math.abs(x - pad.x) > pad.outerR + 1.0) continue;
    const d = Math.hypot(x - pad.x, z - pad.z);
    if (d < pad.outerR) {
      const w = 1.0 - smoothstep(pad.innerR, pad.outerR, d);
      h = h * (1.0 - w) + pad.targetY * w;
    }
  }

  // 7. High Eastern Stargazer Cliff (`[17.5, +9.5m, -107.0]` for Moth Girl flight!)
  const cliffDist = Math.hypot(x - STARGAZER_CLIFF.x, z - STARGAZER_CLIFF.z);
  if (cliffDist < STARGAZER_CLIFF.baseRadius + 2.5) {
    const cliffPlateau = 1.0 - smoothstep(STARGAZER_CLIFF.plateauRadius - 0.3, STARGAZER_CLIFF.baseRadius, cliffDist);
    const crag = 0.16 * Math.sin(x * 1.4 + z * 1.1) * (1.0 - (cliffDist < STARGAZER_CLIFF.plateauRadius ? 1.0 : 0.0));
    h = Math.max(h, THREE.MathUtils.lerp(h, STARGAZER_CLIFF.topY + crag, cliffPlateau));
  }

  // 8. Subtle stamped earthen/cobble path depression
  const dMain = distToPolyline(x, z, MAIN_PATH_PTS).dist;
  const dSpur = distToPolyline(x, z, MILL_SPUR_PTS).dist;
  const dDetour = distToPolyline(x, z, WANDERER_DETOUR_PTS).dist;
  const pathMask = Math.max(
    1.0 - smoothstep(1.3, 2.6, dMain),
    1.0 - smoothstep(1.0, 2.2, dSpur),
    1.0 - smoothstep(1.0, 2.1, dDetour)
  );
  h -= 0.065 * pathMask;

  // 9. Carved Babbling Brook & Stream channel + deep OceanXAI turquoise sounding pool (`[8.4, -83.0]`)
  if (z > -152.5) {
    const brook = distToPolyline(x, z, BROOK_PTS);
    const oceanPoolDist = Math.hypot(x - 8.4, z - (-83.0));
    const poolExtraWidth = 1.6 * Math.exp(-Math.pow(oceanPoolDist / 3.8, 2));
    const brookChannel = 1.0 - smoothstep(1.1 + poolExtraWidth * 0.6, 2.85 + poolExtraWidth, brook.dist);
    if (brookChannel > 0.001) {
      const waterSurface = sampleBrookWaterLevel(brook.closestX, brook.closestZ);
      const extraDepth = 1.45 * Math.exp(-Math.pow(oceanPoolDist / 2.9, 2));
      const bedTarget = waterSurface - 0.54 - extraDepth;
      h = h * (1.0 - brookChannel) + Math.min(h, bedTarget) * brookChannel;
    }
  }

  // 10. Expansive Pastel Lakeside Basin (`y = -1.20m` water surface, bed down to `-2.35m`)
  const lakeMask = sampleLakeBasinMask(x, z);
  if (lakeMask > 0.001) {
    const lakeBed = LAKESIDE_WATER_LEVEL - 0.95 - 0.35 * lakeMask;
    h = THREE.MathUtils.lerp(h, lakeBed, lakeMask);
  }

  return h;
}

/**
 * Exact walkable deck elevation including all 3 bridges, Lakeside piers, and Pier Mouse-Door stepping stones!
 */
export function sampleWalkableHeight(x: number, z: number): number {
  const ground = sampleTerrainHeight(x, z);

  for (const br of BRIDGE_SPANS) {
    const dx = Math.abs(x - br.x);
    const dz = Math.abs(z - br.z);
    if (dx <= br.halfWidth && dz <= br.halfLength) {
      const u = dz / br.halfLength;
      const archDeck = br.deckBaseY + br.archRise * Math.max(0, 1.0 - u * u);
      const blend = 1.0 - smoothstep(0.84, 1.0, u);
      return Math.max(ground, ground * (1.0 - blend) + archDeck * blend);
    }
  }

  // Lakeside Wooden Boat Piers (`06 - World C` left & right docks)
  if (Math.abs(x - (-4.8)) <= 1.25 && Math.abs(z - (-151.8)) <= 2.1) {
    return Math.max(ground, LAKESIDE_WATER_LEVEL + 0.34);
  }
  if (Math.abs(x - 5.2) <= 1.25 && Math.abs(z - (-152.2)) <= 2.1) {
    return Math.max(ground, LAKESIDE_WATER_LEVEL + 0.34);
  }

  // Stepping-stone path along east bridge abutment leading right to `MousePierDoor` (`[1.65, -154.2]`)!
  if (x >= 1.15 && x <= 3.7 && z <= -150.6 && z >= -155.4) {
    return Math.max(ground, LAKESIDE_WATER_LEVEL + 0.14);
  }

  return ground;
}

export function isOnFootbridge(x: number, z: number): boolean {
  for (const br of BRIDGE_SPANS) {
    if (br.surface === 'wood' && Math.abs(x - br.x) <= br.halfWidth && Math.abs(z - br.z) <= br.halfLength) {
      return true;
    }
  }
  return false;
}

export function isOnStoneBridge(x: number, z: number): boolean {
  const br = BRIDGE_SPANS[2];
  return Math.abs(x - br.x) <= br.halfWidth && Math.abs(z - br.z) <= br.halfLength;
}

export function isOnAnyBridge(x: number, z: number): BridgeSpan | null {
  for (const br of BRIDGE_SPANS) {
    if (Math.abs(x - br.x) <= br.halfWidth && Math.abs(z - br.z) <= br.halfLength) {
      return br;
    }
  }
  return null;
}

export function sampleSurfaceType(x: number, z: number): SurfaceType {
  const br = isOnAnyBridge(x, z);
  if (br) return br.surface;

  if (
    (Math.abs(x - (-4.8)) <= 1.25 && Math.abs(z - (-151.8)) <= 2.1) ||
    (Math.abs(x - 5.2) <= 1.25 && Math.abs(z - (-152.2)) <= 2.1)
  ) {
    return 'wood';
  }

  if (Math.hypot(x - STARGAZER_CLIFF.x, z - STARGAZER_CLIFF.z) < STARGAZER_CLIFF.plateauRadius) {
    return 'stone';
  }

  const dSpur = distToPolyline(x, z, MILL_SPUR_PTS).dist;
  if (dSpur < 1.65) return 'cobble';

  const dMain = distToPolyline(x, z, MAIN_PATH_PTS).dist;
  const dDetour = distToPolyline(x, z, WANDERER_DETOUR_PTS).dist;
  if (dMain < 1.85 || dDetour < 1.45) {
    // Scholar's Terrace & Lakeside approach feature cobble flagstones
    return z < -118.0 ? 'cobble' : 'earth';
  }

  if (sampleLakeBasinMask(x, z) > 0.35) return 'water';
  return 'grass';
}

export function sampleNearestBrookPoint(x: number, z: number): { x: number; y: number; z: number; dist: number } {
  if (z < -150.0) {
    const lx = THREE.MathUtils.clamp(x, -18, 18);
    const lz = THREE.MathUtils.clamp(z, -170, -151);
    return {
      x: lx,
      y: LAKESIDE_WATER_LEVEL,
      z: lz,
      dist: Math.max(0, 1.0 - sampleLakeBasinMask(x, z)) * 4.0,
    };
  }
  const res = distToPolyline(x, z, BROOK_PTS);
  return {
    x: res.closestX,
    y: sampleBrookWaterLevel(res.closestX, res.closestZ),
    z: res.closestZ,
    dist: res.dist,
  };
}

export function sampleTerrainNormal(x: number, z: number, out = new THREE.Vector3()): THREE.Vector3 {
  const eps = 0.28;
  const hL = sampleWalkableHeight(x - eps, z);
  const hR = sampleWalkableHeight(x + eps, z);
  const hD = sampleWalkableHeight(x, z - eps);
  const hU = sampleWalkableHeight(x, z + eps);
  return out.set(hL - hR, 2.0 * eps, hD - hU).normalize();
}

/**
 * Miniature `0.45m` foundation doorway corridors & cozy backstage clue rooms accessible ONLY to `'mouse'`.
 */
export const MOUSE_DOOR_CORRIDORS: ReadonlyArray<MouseDoorCorridor> = [
  {
    id: 'bakery-mouse',
    doorX: 6.7,
    doorZ: -9.0,
    interiorX: 8.5,
    interiorZ: -9.5,
    corridorRadius: 0.62,
    interiorRadius: 1.35,
    floorY: 0.56,
  },
  {
    id: 'mill-mouse',
    doorX: -10.2,
    doorZ: -18.8,
    interiorX: -11.9,
    interiorZ: -20.2,
    corridorRadius: 0.62,
    interiorRadius: 1.35,
    floorY: 1.52,
  },
  {
    id: 'mediaforge-mouse',
    doorX: -4.4,
    doorZ: -37.2,
    interiorX: -6.6,
    interiorZ: -38.0,
    corridorRadius: 0.65,
    interiorRadius: 1.45,
    floorY: 1.10,
  },
  {
    id: 'odyssey-mouse',
    doorX: 3.6,
    doorZ: -46.4,
    interiorX: 5.7,
    interiorZ: -47.0,
    corridorRadius: 0.65,
    interiorRadius: 1.35,
    floorY: 1.18,
  },
  {
    id: 'geosmin-mouse',
    doorX: -4.0,
    doorZ: -73.4,
    interiorX: -6.1,
    interiorZ: -74.0,
    corridorRadius: 0.65,
    interiorRadius: 1.35,
    floorY: 1.32,
  },
  {
    id: 'willow-loom-mouse',
    doorX: 3.1,
    doorZ: -97.4,
    interiorX: 4.8,
    interiorZ: -98.0,
    corridorRadius: 0.65,
    interiorRadius: 1.30,
    floorY: 0.95,
  },
  {
    id: 'backstage-mouse',
    doorX: -3.4,
    doorZ: -104.2,
    interiorX: -5.4,
    interiorZ: -104.5,
    corridorRadius: 0.72,
    interiorRadius: 1.55,
    floorY: 1.48,
  },
  {
    id: 'bridge-pier-mouse',
    doorX: 1.95,
    doorZ: -152.9,
    interiorX: 0.72,
    interiorZ: -152.9,
    corridorRadius: 0.72,
    interiorRadius: 1.25,
    floorY: LAKESIDE_WATER_LEVEL + 0.14,
  },
];

function isInsideMouseCorridor(x: number, z: number, doorId: string): boolean {
  const c = MOUSE_DOOR_CORRIDORS.find((m) => m.id === doorId);
  if (!c) return false;
  if (Math.hypot(x - c.interiorX, z - c.interiorZ) <= c.interiorRadius) return true;
  const seg = distToPolyline(x, z, [
    [c.doorX, c.doorZ],
    [c.interiorX, c.interiorZ],
  ]);
  return seg.dist <= c.corridorRadius;
}

export const WORLD_OBSTACLES: ReadonlyArray<ObstacleCircle> = [
  // Zone 1: LOVE
  { x: -2.15, z: 5.5, r: 0.58, height: 2.2, label: 'trailhead-sign' },
  { x: 8.8, z: -9.5, r: 2.85, height: 4.6, label: 'bakery', mouseDoorId: 'bakery-mouse' },
  { x: 14.8, z: -13.4, r: 2.30, height: 4.2, label: 'round-cottage' },
  { x: -12.1, z: -20.2, r: 2.65, height: 4.5, label: 'millhouse', mouseDoorId: 'mill-mouse' },
  { x: -9.4, z: -19.6, r: 1.38, height: 3.4, label: 'waterwheel-splash' },
  { x: -17.8, z: -26.5, r: 2.20, height: 4.2, label: 'hillside-cottage' },

  // Zone 2: CREATION (6 Verified Open Workshops — generous front approach, solid back/core hull)
  { x: -6.8, z: -38.0, r: 2.65, height: 4.4, label: 'mediaforge', mouseDoorId: 'mediaforge-mouse' },
  { x: 5.8, z: -47.0, r: 2.45, height: 4.0, label: 'odyssey', mouseDoorId: 'odyssey-mouse' },
  { x: -6.4, z: -56.0, r: 2.25, height: 3.8, label: 'sentinel' },
  { x: 6.0, z: -65.0, r: 2.25, height: 2.6, label: 'traffic-psa' },
  { x: -6.2, z: -74.0, r: 2.35, height: 3.9, label: 'geosmin', mouseDoorId: 'geosmin-mouse' },
  { x: 6.4, z: -83.0, r: 2.15, height: 3.2, label: 'oceanxai' },

  // Zone 3: CURIOSITY
  { x: 5.0, z: -98.0, r: 2.25, height: 4.4, label: 'willow-loom', mouseDoorId: 'willow-loom-mouse' },
  { x: -5.4, z: -104.5, r: 2.25, height: 3.6, label: 'mouse-backstage', mouseDoorId: 'backstage-mouse' },
  // Stone Arch Gate pillars (leaves center arch open when doors open, AND leaves +X bypass wide open!)
  { x: -2.15, z: -115.5, r: 0.78, height: 4.2, label: 'stone-gate-pillar-w' },
  { x: 2.15, z: -115.5, r: 0.78, height: 4.2, label: 'stone-gate-pillar-e' },
  { x: -4.6, z: -115.3, r: 1.45, height: 1.8, label: 'stone-gate-wall-w' },

  // Zone 4: EDUCATION (3 Open Courtyard Pavilions)
  { x: -6.2, z: -125.0, r: 2.45, height: 4.5, label: 'vnr-vjiet' },
  { x: 6.2, z: -133.0, r: 2.45, height: 4.5, label: 'sri-chaitanya' },
  { x: -5.8, z: -140.5, r: 2.45, height: 4.5, label: 'jeevadan-school' },

  // Zone 5: CONNECT (Pastel Dusk Lakeside Postbox & Background Dusk Cottages)
  { x: 2.25, z: -150.1, r: 0.52, height: 2.2, label: 'lantern-postbox' },
  { x: 5.8, z: -162.8, r: 2.35, height: 4.6, label: 'lakeside-cottage-a' },
  { x: 13.4, z: -159.5, r: 2.35, height: 4.8, label: 'lakeside-cottage-b' },
  { x: 9.8, z: -167.2, r: 2.20, height: 4.4, label: 'lakeside-cottage-c' },
];

/**
 * Character-aware world collision solver supporting:
 *  - `'boy'` (`r = 0.42m`): ground walk across all 5 zones & bridges
 *  - `'moth'` (`r = 0.32m`): true 3D flight bypassing ground/water barriers when airborne (`currentY > ground + 1.45m`) and landing on `y = +9.5m` Stargazer Cliff
 *  - `'mouse'` (`r = 0.20m`): slips through `0.45m` miniature foundation doors & Lakeside Bridge Pier mouse-door!
 */
export function resolveWorldCollisions(
  pos: THREE.Vector3,
  radius = 0.42,
  character: CharacterId = 'boy',
  currentY?: number
): void {
  const isMoth = character === 'moth';
  const isMouse = character === 'mouse' || radius <= 0.26;
  const groundY = sampleWalkableHeight(pos.x, pos.z);
  const altY = currentY ?? pos.y;
  const airborne = isMoth && altY > groundY + 1.45;

  // 1. Valley perimeter bounds across all 5 zones (`Z = +13.5 .. -171.5`)
  const minX = isMoth ? -31.0 : -26.5;
  const maxX = isMoth ? 31.0 : 27.5;
  const minZ = isMoth ? -172.5 : -169.5;
  const maxZ = 13.0;
  if (pos.x < minX) pos.x = minX;
  if (pos.x > maxX) pos.x = maxX;
  if (pos.z < minZ) pos.z = minZ;
  if (pos.z > maxZ) pos.z = maxZ;

  // 2. High Eastern Stargazer Cliff wall (`y = +9.5m`) — requires Moth flight to reach!
  if (!isMoth || altY < STARGAZER_CLIFF.topY - 2.2) {
    const cdx = pos.x - STARGAZER_CLIFF.x;
    const cdz = pos.z - STARGAZER_CLIFF.z;
    const cd = Math.hypot(cdx, cdz);
    const cliffWallR = STARGAZER_CLIFF.baseRadius - 0.35 + radius;
    if (cd < cliffWallR) {
      const safeD = Math.max(cd, 1e-4);
      pos.x = STARGAZER_CLIFF.x + (cdx / safeD) * cliffWallR;
      pos.z = STARGAZER_CLIFF.z + (cdz / safeD) * cliffWallR;
    }
  }

  // 3. Closed Stone Arch Gate double oak doors (`[0, -115.5]`) when in single-gear stall mode
  //    (Wanderer's bypass path at `x ~ +5.2` remains 100% open!)
  if (!stoneGateDoorsOpen && !airborne) {
    const gdx = pos.x - 0.0;
    const gdz = pos.z - (-115.5);
    const minG = 1.45 + radius;
    if (gdx * gdx + gdz * gdz < minG * minG) {
      const gd = Math.max(Math.hypot(gdx, gdz), 1e-4);
      pos.x = (gdx / gd) * minG;
      pos.z = -115.5 + (gdz / gd) * minG;
    }
  }

  // 4. Landmark obstacle circles (with Mouse-Door exemptions & Moth rooftop clearance!)
  for (const obs of WORLD_OBSTACLES) {
    if (isMoth && altY > groundY + (obs.height ?? 4.2) * 0.78) continue;
    if (isMouse && obs.mouseDoorId && isInsideMouseCorridor(pos.x, pos.z, obs.mouseDoorId)) {
      continue;
    }
    const dx = pos.x - obs.x;
    const dz = pos.z - obs.z;
    const minDist = obs.r + radius;
    const d2 = dx * dx + dz * dz;
    if (d2 < minDist * minDist) {
      const d = Math.max(Math.sqrt(d2), 1e-4);
      const push = minDist - d;
      pos.x += (dx / d) * push;
      pos.z += (dz / d) * push;
    }
  }

  if (airborne) return;

  // 5. Bridge handrails & stream/lake water boundaries for grounded movement
  const activeBridge = isOnAnyBridge(pos.x, pos.z);
  if (activeBridge) {
    // Allow Mouse to step off the east side of the Lakeside Stone Bridge onto the pier stepping stones!
    const onPierMouseSteps =
      isMouse &&
      altY < 0.25 &&
      activeBridge.id === 'lakeside-stone-bridge' &&
      pos.z <= -151.0 &&
      pos.z >= -155.2 &&
      pos.x > 0;
    if (!onPierMouseSteps) {
      const railLimit = activeBridge.halfWidth - Math.max(0.18, radius * 0.6);
      pos.x = THREE.MathUtils.clamp(pos.x, activeBridge.x - railLimit, activeBridge.x + railLimit);
    }
    return;
  }

  // Allow Mouse inside the Lakeside Bridge Pier Mouse-Door & stepping stones!
  if (isMouse && isInsideMouseCorridor(pos.x, pos.z, 'bridge-pier-mouse')) {
    return;
  }
  if (isMouse && pos.x >= 1.15 && pos.x <= 3.65 && pos.z <= -150.5 && pos.z >= -155.2) {
    return;
  }

  // Allow walking out onto the two Lakeside Wooden Boat Piers
  if (
    (Math.abs(pos.x - (-4.8)) <= 1.1 && Math.abs(pos.z - (-151.8)) <= 2.0) ||
    (Math.abs(pos.x - 5.2) <= 1.1 && Math.abs(pos.z - (-152.2)) <= 2.0)
  ) {
    return;
  }

  // Stream bank barrier (`Z > -150.5`) unless entering one of the bridges
  if (pos.z > -150.5) {
    const nearBridge1 = Math.abs(pos.x - BRIDGE_SPANS[0].x) <= BRIDGE_SPANS[0].halfWidth - 0.15 && Math.abs(pos.z - BRIDGE_SPANS[0].z) <= BRIDGE_SPANS[0].halfLength + 0.6;
    const nearBridge2 = Math.abs(pos.x - BRIDGE_SPANS[1].x) <= BRIDGE_SPANS[1].halfWidth - 0.15 && Math.abs(pos.z - BRIDGE_SPANS[1].z) <= BRIDGE_SPANS[1].halfLength + 0.6;
    if (!nearBridge1 && !nearBridge2) {
      const brook = distToPolyline(pos.x, pos.z, BROOK_PTS);
      const safeBankDist = 1.65;
      if (brook.dist < safeBankDist) {
        const dx = pos.x - brook.closestX;
        const dz = pos.z - brook.closestZ;
        const d = Math.max(Math.hypot(dx, dz), 1e-4);
        pos.x = brook.closestX + (dx / d) * safeBankDist;
        pos.z = brook.closestZ + (dz / d) * safeBankDist;
      }
    }
  } else {
    // Pastel Lakeside shoreline barrier: gently nudge grounded player back up onto dry shore if wading too deep
    const h = sampleTerrainHeight(pos.x, pos.z);
    if (h < LAKESIDE_WATER_LEVEL + 0.08) {
      const eps = 0.6;
      const gx = sampleTerrainHeight(pos.x + eps, pos.z) - sampleTerrainHeight(pos.x - eps, pos.z);
      const gz = sampleTerrainHeight(pos.x, pos.z + eps) - sampleTerrainHeight(pos.x, pos.z - eps);
      const gl = Math.hypot(gx, gz);
      if (gl > 1e-4) {
        pos.x += (gx / gl) * 0.35;
        pos.z += (gz / gl) * 0.35;
      } else {
        pos.z += 0.35;
      }
    }
  }
}

/**
 * Builds the continuous 5-zone sculpted vertex-colored watercolor terrain mesh (`96 x 216` grid = `41,472` tris, 1 draw call!).
 */
export function createSculptedTerrainGeometry(): THREE.BufferGeometry {
  const minX = -38;
  const maxX = 40;
  const minZ = -176;
  const maxZ = 16;
  const segX = 96;
  const segZ = 216;

  const geom = new THREE.PlaneGeometry(maxX - minX, maxZ - minZ, segX, segZ);
  geom.rotateX(-Math.PI / 2);
  geom.translate(0.5 * (minX + maxX), 0, 0.5 * (minZ + maxZ));

  const pos = geom.attributes.position as THREE.BufferAttribute;
  const count = pos.count;
  const colors = new Float32Array(count * 3);

  const cGrassSun = new THREE.Color('#9AB472');
  const cGrassDeep = new THREE.Color('#6D8B58');
  const cGrassDusk = new THREE.Color('#839D6E');
  const cTerraceGold = new THREE.Color('#C4BA74');
  const cCliffStone = new THREE.Color('#C6BEB0');
  const cEarthPath = new THREE.Color('#E3BE82');
  const cEarthEdge = new THREE.Color('#C2955E');
  const cCobble = new THREE.Color('#C4B9A6');
  const cBrookBed = new THREE.Color('#5A7B79');
  const cLakeSand = new THREE.Color('#D5C4AE');
  const cLakeBed = new THREE.Color('#6D7896');
  const tmp = new THREE.Color();

  for (let i = 0; i < count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = sampleTerrainHeight(x, z);
    pos.setY(i, y);

    const mottle =
      0.5 +
      0.28 * Math.sin(x * 0.35 + z * 0.27) +
      0.22 * Math.cos(x * 0.79 - z * 0.57);

    tmp.copy(cGrassSun).lerp(cGrassDeep, THREE.MathUtils.clamp(mottle * 0.72, 0, 1));

    // Gentle sage-meadow shift toward Pastel Lakeside
    const duskShore = smoothstep(-132.0, -155.0, z);
    if (duskShore > 0.01) {
      tmp.lerp(cGrassDusk, duskShore * 0.35);
    }

    // Golden-sage bands on terraced hills (`LOVE` & `CURIOSITY`)
    const tx1 = (x + 25.0) / 14.0;
    const tz1 = (z + 29.0) / 15.0;
    const tx2 = (x + 23.5) / 13.5;
    const tz2 = (z + 96.0) / 15.5;
    const tMask = Math.max(Math.exp(-(tx1 * tx1 + tz1 * tz1)), Math.exp(-(tx2 * tx2 + tz2 * tz2)));
    if (tMask > 0.08) {
      const band = 0.5 + 0.5 * Math.sin(y * 4.2);
      tmp.lerp(cTerraceGold, tMask * band * 0.48);
    }

    // Stargazer Cliff warm limestone walls & mossy crest
    const cliffD = Math.hypot(x - STARGAZER_CLIFF.x, z - STARGAZER_CLIFF.z);
    if (cliffD < STARGAZER_CLIFF.baseRadius + 1.2) {
      const slopeMask = smoothstep(STARGAZER_CLIFF.plateauRadius - 0.6, STARGAZER_CLIFF.plateauRadius + 0.8, cliffD)
        * (1.0 - smoothstep(STARGAZER_CLIFF.baseRadius - 0.5, STARGAZER_CLIFF.baseRadius + 1.0, cliffD));
      tmp.lerp(cCliffStone, slopeMask * 0.82);
      if (cliffD <= STARGAZER_CLIFF.plateauRadius) {
        tmp.lerp(cTerraceGold, 0.28);
      }
    }

    // Earthen winding path & Wanderer's Bypass Footpath
    const dMain = distToPolyline(x, z, MAIN_PATH_PTS).dist;
    const dDetour = distToPolyline(x, z, WANDERER_DETOUR_PTS).dist;
    const dPath = Math.min(dMain, dDetour);
    if (dPath < 2.55) {
      const wCenter = 1.0 - smoothstep(1.0, 2.45, dPath);
      const wRim = smoothstep(0.75, 1.55, dPath) * (1.0 - smoothstep(1.55, 2.55, dPath));
      tmp.lerp(cEarthEdge, wRim * 0.62);
      tmp.lerp(cEarthPath, wCenter * 0.92);
      // Flagstone cobble wash in Scholar's Courtyard & Lakeside approach
      if (z < -118.0) {
        const stonePatch = 0.5 + 0.5 * Math.sin(x * 3.1) * Math.cos(z * 3.1);
        tmp.lerp(cCobble, wCenter * smoothstep(-116.0, -123.0, z) * (0.35 + 0.35 * stonePatch));
      }
    }

    // Cobble spur to Waterwheel Mill
    const dSpur = distToPolyline(x, z, MILL_SPUR_PTS).dist;
    if (dSpur < 2.25) {
      const wSpur = 1.0 - smoothstep(0.85, 2.15, dSpur);
      const stonePatch = 0.5 + 0.5 * Math.sin(x * 3.4) * Math.cos(z * 3.4);
      tmp.lerp(cEarthPath, wSpur * 0.62);
      tmp.lerp(cCobble, wSpur * (0.45 + 0.38 * stonePatch));
    }

    // Wet pebble streambed along Babbling Brook & OceanXAI pool
    if (z > -152.0) {
      const dBrook = distToPolyline(x, z, BROOK_PTS).dist;
      const oceanD = Math.hypot(x - 8.4, z - (-83.0));
      const extraW = 1.6 * Math.exp(-Math.pow(oceanD / 3.8, 2));
      if (dBrook < 2.75 + extraW) {
        const wBrook = 1.0 - smoothstep(1.15 + extraW * 0.5, 2.7 + extraW, dBrook);
        tmp.lerp(cBrookBed, wBrook * 0.88);
      }
    }

    // Pastel Lakeside sandy-pebble shoreline & twilight basin bed
    if (z < -147.0) {
      const shoreBand = 1.0 - smoothstep(0.05, 0.65, Math.abs(y - LAKESIDE_WATER_LEVEL));
      tmp.lerp(cLakeSand, shoreBand * 0.55);
      if (y < LAKESIDE_WATER_LEVEL) {
        const depthT = smoothstep(LAKESIDE_WATER_LEVEL, LAKESIDE_WATER_LEVEL - 1.1, y);
        tmp.lerp(cLakeBed, depthT * 0.88);
      }
    }

    colors[i * 3 + 0] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }

  geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geom.computeVertexNormals();
  geom.computeBoundingSphere();
  return geom;
}
