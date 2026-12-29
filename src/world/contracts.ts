import type * as THREE from 'three';

/**
 * Canonical 5-Zone Northward Valley Flow (`Z = +14` north to `Z = -168`):
 *  1. `love`      (`Z = +14 .. -26`)  — LOVE · The Winding Village (Spawn Signboard, Open Hearth Bakery, Oak Waterwheel)
 *  2. `creation`  (`Z = -28 .. -88`)  — Six Verified Interactive 3D Workshops (MediaForge, Odyssey, Sentinel, Traffic PSA, Geosmin, OceanXAI)
 *  3. `curiosity` (`Z = -90 .. -118`) — Radha's 5 Observations as Physical Play (Willow Loom, Stone Gear Gate, Mouse Backstage, Cliff Orrery)
 *  4. `education` (`Z = -120 .. -144`) — Scholar's Terrace (VNR VJIET 2nd Yr 2nd Sem + PatchPath, Sri Chaitanya Miyapur, Jeevadan High School)
 *  5. `connect`   (`Z = -146 .. -168`) — Pastel Dusk Lakeside (Arched Stone Bridge + Pier Mouse-Door, Rowboats, Lantern Postbox)
 */
export type ZoneId = 'love' | 'creation' | 'curiosity' | 'education' | 'connect';

/**
 * Solo Switchable Protagonists — ONLY ONE character moves at a time!
 *  - `boy`   (`1`): The Builder — walks trails, opens doors, pulls heavy levers (`eyeHeight ~ 1.25m`).
 *  - `moth`  (`2`): Lumi · The Dreamer — true 3D flight (`Space/R` ascend up to `22m`, `Shift/C` swoop) to rooftops & Stargazer Cliff!
 *  - `mouse` (`3`): Pip · The Detective — true `0.35m` mouse-scale perspective in tall grass; enters `0.45m` miniature mouse-doors!
 */
export type CharacterId = 'boy' | 'moth' | 'mouse';
export type ActiveCharacterMode = CharacterId;

export type SurfaceType = 'earth' | 'cobble' | 'wood' | 'grass' | 'stone' | 'water';

/**
 * Key Disambiguation Rule:
 *  - When `activeMechanism === null` (free exploration), keys `1` / `2` / `3` switch solo character (`boy | moth | mouse`).
 *  - When `activeMechanism !== null` (framing a live 3D mechanism), keys `1` / `2` / `3` trigger that mechanism's physical 3D toy actions!
 */
export const KEY_DISAMBIGUATION_RULE = 'character-when-free_action-when-inspecting' as const;

export type LandmarkId =
  // Zone 1: LOVE · The Winding Village (Z = +14..-26)
  | 'village-sign'
  | 'bakery'
  | 'waterwheel'
  // Zone 2: CREATION · 6 Verified Workshops (Z = -28..-88)
  | 'mediaforge'
  | 'odyssey'
  | 'sentinel'
  | 'traffic-psa'
  | 'geosmin'
  | 'oceanxai'
  // Zone 3: CURIOSITY · Radha's 5 Observations as Physical Play (Z = -90..-118)
  | 'willow-loom'
  | 'stone-gate'
  | 'mouse-backstage'
  | 'stargazer-orrery'
  // Zone 4: EDUCATION · Scholar's Terrace (Z = -120..-144)
  | 'vnr-vjiet'
  | 'sri-chaitanya'
  | 'jeevadan-school'
  // Zone 5: CONNECT · Pastel Dusk Lakeside (Z = -146..-168)
  | 'lakeside-bridge';

/** Alias preserved for clean ergonomic imports */
export type DiscoveryId = LandmarkId;

export type MechanismSoundId =
  | 'sluice-lever'
  | 'hearth-crackle'
  | 'sign-knock'
  | 'moe-bellows'
  | 'moe-token-route'
  | 'moe-peft-swap'
  | 'odyssey-reroute'
  | 'odyssey-stamp'
  | 'sentinel-false-alarm'
  | 'sentinel-ccd-clear'
  | 'traffic-jam'
  | 'traffic-green-wave'
  | 'traffic-quantum-null'
  | 'geosmin-scale-tip'
  | 'geosmin-safety-latch'
  | 'ocean-winch-dive'
  | 'ocean-sonar-ping'
  | 'loom-tangle'
  | 'loom-verified-chord'
  | 'gate-gear-slip'
  | 'gate-trio-open'
  | 'orrery-spin'
  | 'truss-load-test'
  | 'polyhedra-spin'
  | 'school-bell-ring'
  | 'lakeside-lantern'
  | 'postbox-chime'
  | 'relay-key-pass'
  | 'mouse-door-squeak';

export interface CharacterFlightInput {
  /** Camera-relative world XZ movement wish (`x` = world X, `y` = world Z) */
  moveDir: { x: number; y: number };
  /**
   * Vertical flight command in `[-1, +1]`:
   *  - `+1`: ascend (`Space` / `KeyR`)
   *  - `-1`: descend (`ShiftLeft` / `ShiftRight` / `KeyC` / `KeyF`)
   * NOTE (`#42`): In `moth` mode, `Shift` is strictly descend-only (`brisk = false`, `7.6 m/s` cruise glide)!
   */
  vertical: number;
  /** Brisk trot (`boy`) or dart (`mouse`) modifier — always `false` in `moth` mode so `Shift` never dives+boosts! */
  brisk: boolean;
}

/**
 * Canonical GLB paths & animatable child node names (`#41`) shared between `asset-sculptor`, `world-zones`, and `engine.ts`.
 */
export const ASSET_MANIFEST = {
  characters: {
    boy: '/assets/niko.glb',
    mouse: '/assets/pip.glb',
    moth: '/assets/lumi.glb',
  },
  landmarks: {
    trailheadSign: '/assets/trailhead_sign.glb',
    bakeryCottage: '/assets/bakery_cottage.glb',
    waterwheelMill: '/assets/waterwheel_mill.glb',
    moeFoundry: '/assets/moe_foundry.glb',
    willowLoom: '/assets/willow_loom.glb',
    stoneGate: '/assets/stone_gate.glb',
    scholarPavilion: '/assets/scholar_pavilion.glb',
    lakesideBridge: '/assets/lakeside_bridge.glb',
  },
  paperGrainTexture: '/assets/textures/paper_grain.png',
} as const;

export interface CharacterCameraProfile {
  dist: number;
  minDist: number;
  maxDist: number;
  eyeHeight: number;
  lookAhead: number;
  /** Minimum camera clearance above terrain (`0.16–0.18m` for `mouse` so `0.35m` eye-height stays low in clover!) */
  groundClearance: number;
  fov: number;
  /** Frustum near plane (`0.08` for `mouse` so `0.45m` miniature mouse-doors never clip!) */
  near: number;
}

export interface CharacterDescriptor {
  id: CharacterId;
  keyShortcut: '1' | '2' | '3';
  name: string;
  shortName: string;
  mindAspect: string;
  modeBadge: string;
  controlHint: string;
  homePerch: readonly [number, number, number];
}

export interface RelayPromptState {
  targetCharacter: CharacterId;
  characterName: string;
  label: string;
  distance: number;
}

export interface FastTravelTarget {
  id: ZoneId;
  label: string;
  navLabel: string;
  subtitle: string;
  zRange: readonly [number, number];
  /** World `[x, y, z]` arrival coordinates (`y` auto-snaps to walkable/flight height in engine) */
  arrivalPos: readonly [number, number, number];
  arrivalYaw: number;
  recommendedCharacter?: CharacterId;
}

export interface MechanismActionPill {
  id: string;
  shortcutKey: '1' | '2' | '3';
  label: string;
  active?: boolean;
  soundCue?: MechanismSoundId;
}

export interface MechanismSpecsDrawerData {
  codename: string;
  domain: string;
  verifiedSummary: string;
  honestBoundary: string;
  tags: readonly string[];
  links: ReadonlyArray<{ label: string; href: string }>;
}

/**
 * Compact bottom Tactile Action Bar payload — ZERO side-panel info essays on `E`!
 * Keeps >84% of the live 3D mechanism unobstructed while physical 3D parts animate.
 */
export interface ActiveMechanismUIState {
  id: LandmarkId;
  zone: ZoneId;
  eyebrow: string;
  title: string;
  /** 1–2 crisp human sentences updating live as the visitor triggers physical 3D actions */
  liveStatusLine: string;
  /** 2–3 physical interactive 3D toy actions playable via click or keys `1` / `2` / `3` */
  actions: ReadonlyArray<MechanismActionPill>;
  /** Discreet opt-in engineering specs & verified links — ONLY opened if visitor explicitly clicks toggle */
  specs?: MechanismSpecsDrawerData;
  hasMouseDoor?: boolean;
  requiresMothFlight?: boolean;
}

export interface MechanismActionResult {
  liveStatusLine: string;
  actions: ReadonlyArray<MechanismActionPill>;
  soundCue?: MechanismSoundId;
}

export interface MouseDoorPortal {
  id: string;
  parentLandmarkId: LandmarkId;
  /** World `[x, y, z]` outside the `0.45m` miniature arched doorway */
  entrancePos: readonly [number, number, number];
  /** World `[x, y, z]` inside the cozy lit backstage clue diorama */
  interiorPos: readonly [number, number, number];
  interiorCamPos: readonly [number, number, number];
  interiorLookAt: readonly [number, number, number];
  /** Physical arch clearance (`0.45` meters — only `mouse` can enter!) */
  doorHeight: number;
  label: string;
  honestBackstageNote: string;
}

export interface MechanismSpotDescriptor {
  id: LandmarkId;
  zone: ZoneId;
  label: string;
  worldPos: THREE.Vector3;
  inspectCamPos: THREE.Vector3;
  inspectLookAt: THREE.Vector3;
  standPos?: THREE.Vector3;
  standYaw?: number;
  hitMesh: THREE.Object3D;
  medallionMesh?: THREE.Object3D;
  interactRadius?: number;
  mouseOnly?: boolean;
  aerialOnly?: boolean;
}

export interface ProjectedMarker {
  id: LandmarkId;
  zone: ZoneId;
  label: string;
  screenX: number;
  screenY: number;
  visible: boolean;
  nearPlayer: boolean;
  distance: number;
  mouseOnly?: boolean;
  aerialOnly?: boolean;
}

export interface MechanismsSystemHandle {
  group: THREE.Group;
  spots: ReadonlyArray<MechanismSpotDescriptor>;
  mouseDoors: ReadonlyArray<MouseDoorPortal>;
  getUIState: (id: LandmarkId) => ActiveMechanismUIState;
  triggerAction: (id: LandmarkId, actionId: string) => MechanismActionResult;
  update: (time: number, dt: number, activeCharacter: CharacterId, playerPos: THREE.Vector3) => void;
}

export interface WorldSoundscapePort {
  isMuted: () => boolean;
  toggleMute: () => boolean;
  setPaused: (paused: boolean) => void;
  unlock: () => void;
  setInspectionFocus: (focused: boolean) => void;
  setSluiceOpen: (open: boolean) => void;
  playFootstep: (surface: SurfaceType, brisk?: boolean, character?: CharacterId) => void;
  playPipMonocleChime: () => void;
  playLumiFlutter: () => void;
  playGroundRippleTap: () => void;
  playMechanismCue: (cue: MechanismSoundId) => void;
  updateFlightAudio?: (altitudeAboveGround: number, speed: number, isMothActive: boolean) => void;
  playCharacterSwitch?: (to: CharacterId) => void;
  updateListener: (
    dt: number,
    camPos: { x: number; y: number; z: number },
    camForward: { x: number; y: number; z: number },
    nearestBrookPoint: { x: number; y: number; z: number },
    playerZ?: number
  ) => void;
}

export interface SoloCharacterSystemHandle {
  group: THREE.Group;
  getActiveCharacter: () => CharacterId;
  setActiveCharacter: (
    id: CharacterId,
    options?: { summonPos?: THREE.Vector3; summonYaw?: number; instant?: boolean }
  ) => void;
  getActivePosition: (out?: THREE.Vector3) => THREE.Vector3;
  getActiveYaw: () => number;
  getCameraProfile: (id?: CharacterId) => CharacterCameraProfile;
  isTransitioningSwitch: () => boolean;
  setWalkTarget: (target: THREE.Vector3 | null) => void;
  triggerInteractPose: (kind?: 'lever' | 'stamp' | 'bell' | 'inspect') => void;
  getNearbyRelayPrompt: () => RelayPromptState | null;
  triggerRelayPassIfNear: () => CharacterId | null;
  setPositionAndYaw: (pos: THREE.Vector3, yaw: number, id?: CharacterId) => void;
  update: (
    dt: number,
    time: number,
    input: CharacterFlightInput,
    nearestSpotPos: THREE.Vector3 | null,
    soundscape: WorldSoundscapePort
  ) => void;
}

export interface WorldCallbacks {
  onReady: () => void;
  onFirstMove: () => void;
  onZoneChange?: (zone: ZoneId) => void;
  onCharacterChange?: (character: CharacterId) => void;
  onMechanismChange: (mechanism: ActiveMechanismUIState | null) => void;
  onMarkersUpdate: (
    markers: ProjectedMarker[],
    nearestSpot: ProjectedMarker | null,
    relayPrompt: RelayPromptState | null
  ) => void;
}

export interface WorldEngineController {
  completeEntranceImmediately: () => void;
  setPaused: (paused: boolean) => void;
  setDpadInput: (x: number, y: number) => void;
  setVerticalFlightInput: (vertical: number) => void;
  switchCharacter: (id: CharacterId, options?: { summonNearCurrent?: boolean }) => void;
  getActiveCharacter: () => CharacterId;
  flyToZone: (zone: ZoneId) => void;
  openMechanism: (id: LandmarkId) => void;
  closeMechanism: () => void;
  triggerMechanismAction: (landmarkId: LandmarkId, actionId: string) => void;
  dispose: () => void;
}
