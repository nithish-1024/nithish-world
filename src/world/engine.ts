import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { FAST_TRAVEL_TARGETS } from '../data/portfolio';
import {
  ASSET_MANIFEST,
  type ActiveMechanismUIState,
  type CharacterFlightInput,
  type CharacterId,
  type DiscoveryId,
  type LandmarkId,
  type MechanismSpotDescriptor,
  type MechanismsSystemHandle,
  type MouseDoorPortal,
  type ProjectedMarker,
  type SoloCharacterSystemHandle,
  type WorldCallbacks,
  type WorldEngineController,
  type WorldSoundscapePort,
  type ZoneId,
} from './contracts';
import {
  createSculptedTerrainGeometry,
  sampleNearestBrookPoint,
  sampleTerrainHeight,
  sampleWalkableHeight,
  zoneAtZ,
} from './terrain';
import {
  applyWatercolorShader,
  createWatercolorSkyMaterial,
  updateValleyAtmosphere,
} from './shaders';
import { buildLivingScenery, type LivingSceneryHandle } from './scenery';
import { buildValleyMechanisms, getSluiceBoostState } from './mechanisms';
import { CHARACTER_CAMERA_PROFILES, loadSoloCharacters } from './characters';

export type { DiscoveryId, ProjectedMarker, WorldCallbacks };

interface SavedExplorationState {
  character: CharacterId;
  pos: THREE.Vector3;
  yaw: number;
  orbitYaw: number;
  orbitPitch: number;
  zoomDist: number;
  restorePosOnClose: boolean;
}

interface FastTravelGlide {
  active: boolean;
  progress: number;
  duration: number;
  fromPos: THREE.Vector3;
  toPos: THREE.Vector3;
  toYaw: number;
}

function shortestAngle(from: number, to: number): number {
  let d = ((to - from + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export class ValleyWorldEngine implements WorldEngineController {
  private canvas: HTMLCanvasElement;
  private callbacks: WorldCallbacks;
  public soundscape: WorldSoundscapePort;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private skyDome: THREE.Mesh;
  private skyMat: THREE.ShaderMaterial;
  private hemiLight: THREE.HemisphereLight;
  private sunLight: THREE.DirectionalLight;
  private terrainMesh: THREE.Mesh;

  private scenery: LivingSceneryHandle | null = null;
  private mechanisms: MechanismsSystemHandle | null = null;
  private characters: SoloCharacterSystemHandle | null = null;

  private activeMechanismId: LandmarkId | null = null;
  private savedState: SavedExplorationState | null = null;
  private currentZone: ZoneId = 'love';
  private insideMouseDoorId: string | null = null;
  private mouseLanternWarm = true;

  private fastTravel: FastTravelGlide = {
    active: false,
    progress: 1,
    duration: 0.85,
    fromPos: new THREE.Vector3(),
    toPos: new THREE.Vector3(),
    toYaw: Math.PI,
  };

  // Entrance & third-person camera state
  private introProgress = 0;
  private introDone = false;
  private reducedMotion = false;

  private orbitYaw = 0; // 0 = looking -Z North along the valley
  private orbitPitch = 0.185;
  private zoomDist = CHARACTER_CAMERA_PROFILES.boy.dist;
  private targetZoomDist = CHARACTER_CAMERA_PROFILES.boy.dist;

  private camPos = new THREE.Vector3(0, 6.4, 15.8);
  private camLookAt = new THREE.Vector3(0, 1.8, -4.0);
  private dragIdleTimer = 99;

  // Input state
  private keys = new Set<string>();
  private dpadVec = new THREE.Vector2(0, 0);
  private verticalPedalInput = 0;
  private isDragging = false;
  private dragDistance = 0;
  private pointerDownPos = new THREE.Vector2();
  private prevPointerPos = new THREE.Vector2();
  private hasMovedNotified = false;

  // Loop & adaptive DPR safeguard for 60 FPS on RTX 3050 6GB / laptops
  private rafId = 0;
  private lastTime = performance.now();
  private elapsedTime = 0;
  private paused = false;
  private disposed = false;
  private fpsSamples: number[] = [];
  private lowDprApplied = false;

  private raycaster = new THREE.Raycaster();
  private ndc = new THREE.Vector2();

  // Reusable scratch vectors (zero per-frame GC churn)
  private tmpActivePos = new THREE.Vector3();
  private tmpLookGoal = new THREE.Vector3();
  private tmpCamFwd = new THREE.Vector3();
  private tmpProj = new THREE.Vector3();
  private tmpMoveVec = new THREE.Vector2();
  private tmpFlightInput: CharacterFlightInput = {
    moveDir: { x: 0, y: 0 },
    vertical: 0,
    brisk: false,
  };

  constructor(
    canvas: HTMLCanvasElement,
    callbacks: WorldCallbacks,
    soundscape: WorldSoundscapePort
  ) {
    this.canvas = canvas;
    this.callbacks = callbacks;
    this.soundscape = soundscape;
    this.reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    if (this.reducedMotion) {
      this.introProgress = 1;
      this.introDone = true;
    }

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#FAF2DC');
    this.scene.fog = new THREE.FogExp2('#F6EFE0', 0.0056);

    // Extended far plane (280m) & dynamic near plane so the 190m 5-zone valley and 0.45m mouse-doors never clip
    this.camera = new THREE.PerspectiveCamera(
      CHARACTER_CAMERA_PROFILES.boy.fov,
      window.innerWidth / Math.max(1, window.innerHeight),
      CHARACTER_CAMERA_PROFILES.boy.near,
      280
    );
    this.camera.position.copy(this.camPos);

    // Camera-centered Watercolor Sky Dome (radius 235m, tracks camera every frame)
    this.skyMat = createWatercolorSkyMaterial();
    this.skyDome = new THREE.Mesh(new THREE.SphereGeometry(235, 24, 16), this.skyMat);
    this.skyDome.name = 'SkyDome';
    this.skyDome.frustumCulled = false;
    this.scene.add(this.skyDome);

    // Hemisphere + Directional Sun Light (shadow box translates dynamically with player along the 190m valley)
    this.hemiLight = new THREE.HemisphereLight('#FFF6E3', '#7E8299', 0.92);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#FFF0D2', 1.48);
    this.sunLight.position.set(-18, 28, 20);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 4;
    this.sunLight.shadow.camera.far = 105;
    const shadowHalf = 34;
    this.sunLight.shadow.camera.left = -shadowHalf;
    this.sunLight.shadow.camera.right = shadowHalf;
    this.sunLight.shadow.camera.top = shadowHalf;
    this.sunLight.shadow.camera.bottom = -shadowHalf;
    this.sunLight.shadow.bias = -0.0004;
    this.sunLight.target.position.set(0, 0, 2);
    this.scene.add(this.sunLight, this.sunLight.target);

    // Continuous 5-zone sculpted vertex-colored terrain (1 draw call)
    const terrainGeom = createSculptedTerrainGeometry();
    this.terrainMesh = new THREE.Mesh(
      terrainGeom,
      new THREE.MeshLambertMaterial({ vertexColors: true })
    );
    this.terrainMesh.name = 'FiveZoneValleyTerrain';
    this.terrainMesh.receiveShadow = true;
    this.scene.add(this.terrainMesh);

    this.bindEvents();
    void this.initWorldAssets();
  }

  private async initWorldAssets(): Promise<void> {
    const texLoader = new THREE.TextureLoader();
    const gltfLoader = new GLTFLoader();

    let paperTex: THREE.Texture | null = null;
    try {
      paperTex = await texLoader.loadAsync(ASSET_MANIFEST.paperGrainTexture);
      paperTex.wrapS = THREE.RepeatWrapping;
      paperTex.wrapT = THREE.RepeatWrapping;
      paperTex.colorSpace = THREE.SRGBColorSpace;
    } catch {
      paperTex = null;
    }

    if (this.disposed) return;

    this.terrainMesh.material = applyWatercolorShader(
      new THREE.MeshLambertMaterial({ vertexColors: true }),
      paperTex,
      { pigmentBleed: 0.15, paperStrength: 0.08 }
    );

    this.scenery = buildLivingScenery(paperTex);
    this.scene.add(this.scenery.group);

    const [characters, mechanisms] = await Promise.all([
      loadSoloCharacters(gltfLoader, paperTex),
      buildValleyMechanisms(gltfLoader, paperTex),
    ]);

    if (this.disposed) return;

    this.characters = characters;
    this.mechanisms = mechanisms;
    this.scene.add(characters.group, mechanisms.group);

    const startPos = characters.getActivePosition(this.tmpActivePos);
    updateValleyAtmosphere(startPos.z, 0, {
      scene: this.scene,
      skyMat: this.skyMat,
      hemiLight: this.hemiLight,
      sunLight: this.sunLight,
      waterMats: [this.scenery.waterMat, this.scenery.lakeWaterMat],
      playerPos: startPos,
    });

    this.callbacks.onZoneChange?.(zoneAtZ(startPos.z));
    this.callbacks.onCharacterChange?.(characters.getActiveCharacter());
    this.callbacks.onReady();

    this.lastTime = performance.now();
    this.loop();
  }

  public completeEntranceImmediately(): void {
    this.soundscape.unlock();
    this.introProgress = 1;
    this.introDone = true;
  }

  public setDpadInput(x: number, y: number): void {
    this.soundscape.unlock();
    this.dpadVec.set(x, y);
  }

  public setVerticalFlightInput(vertical: number): void {
    this.soundscape.unlock();
    this.verticalPedalInput = THREE.MathUtils.clamp(vertical, -1, 1);
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    this.soundscape.setPaused(paused);
    if (!paused) {
      this.lastTime = performance.now();
    }
  }

  public getActiveCharacter(): CharacterId {
    return this.characters?.getActiveCharacter() ?? 'boy';
  }

  public switchCharacter(id: CharacterId, options?: { summonNearCurrent?: boolean }): void {
    if (!this.characters) return;
    this.soundscape.unlock();
    this.completeEntranceImmediately();

    const prevId = this.characters.getActiveCharacter();
    const wasInspectingId = this.activeMechanismId;
    const exitedPortal = this.insideMouseDoorId ? this.exitActiveMouseDoor() : null;

    // If switching perspective from inside an active mechanism bar (e.g. clicking "0.45m Mouse-Door · Switch to Mouse"
    // or "Aerial Perch · Switch to Moth"), exit mechanism framing and summon right at the matching doorway/perch!
    let summonPos: THREE.Vector3 | undefined;
    let summonYaw: number | undefined;

    if (options?.summonNearCurrent) {
      if (exitedPortal && id !== 'mouse') {
        const curPos = this.characters.getActivePosition().clone();
        const groundY = sampleWalkableHeight(curPos.x, curPos.z);
        summonPos = new THREE.Vector3(
          curPos.x,
          id === 'moth' ? groundY + 1.45 : groundY,
          curPos.z
        );
        summonYaw = this.characters.getActiveYaw();
      } else if (wasInspectingId && id === 'mouse' && this.mechanisms) {
        const portal = this.mechanisms.mouseDoors.find((md) => md.parentLandmarkId === wasInspectingId);
        if (portal) {
          summonPos = new THREE.Vector3(
            portal.entrancePos[0],
            portal.entrancePos[1],
            portal.entrancePos[2]
          );
          summonYaw = Math.atan2(
            portal.interiorPos[0] - portal.entrancePos[0],
            portal.interiorPos[2] - portal.entrancePos[2]
          );
        }
      }

      if (!summonPos) {
        const curPos = this.characters.getActivePosition().clone();
        const groundY = sampleWalkableHeight(curPos.x, curPos.z);
        summonPos = new THREE.Vector3(
          curPos.x + (id === 'mouse' ? 0.55 : 0.0),
          id === 'moth' ? Math.max(curPos.y, groundY + 1.45) : groundY,
          curPos.z + (id === 'mouse' ? 0.55 : 0.0)
        );
        summonYaw = this.characters.getActiveYaw();
      }

      if (wasInspectingId) {
        this.savedState = null;
        this.activeMechanismId = null;
        this.soundscape.setInspectionFocus(false);
        this.callbacks.onMechanismChange(null);
      }
    } else if (wasInspectingId) {
      this.closeMechanism();
    }

    if (prevId === id && !summonPos) return;

    this.fastTravel.active = false;
    this.characters.setActiveCharacter(id, summonPos ? { summonPos, summonYaw } : undefined);

    const nextProfile = CHARACTER_CAMERA_PROFILES[id];
    this.targetZoomDist = nextProfile.dist;
    this.orbitYaw = this.characters.getActiveYaw() - Math.PI;
    this.orbitPitch = id === 'mouse' ? 0.14 : id === 'moth' ? 0.22 : 0.185;
    this.dragIdleTimer = 99;

    this.soundscape.playCharacterSwitch?.(id);
    this.notifyMoved();
    this.callbacks.onCharacterChange?.(id);
  }

  public flyToZone(zone: ZoneId): void {
    if (!this.characters) return;
    this.soundscape.unlock();
    this.completeEntranceImmediately();

    if (this.activeMechanismId || this.insideMouseDoorId) {
      this.savedState = null;
      this.activeMechanismId = null;
      this.insideMouseDoorId = null;
      this.soundscape.setInspectionFocus(false);
      this.callbacks.onMechanismChange(null);
    }

    const target = FAST_TRAVEL_TARGETS[zone];
    const activeChar = this.characters.getActiveCharacter();
    const baseGroundY = sampleWalkableHeight(target.arrivalPos[0], target.arrivalPos[2]);
    const destY = activeChar === 'moth' ? baseGroundY + 1.55 : baseGroundY;

    this.fastTravel.fromPos.copy(this.characters.getActivePosition());
    this.fastTravel.toPos.set(target.arrivalPos[0], destY, target.arrivalPos[2]);
    this.fastTravel.toYaw = target.arrivalYaw;
    this.fastTravel.progress = 0;
    this.fastTravel.active = true;

    this.characters.setWalkTarget(null);
    this.orbitYaw = target.arrivalYaw - Math.PI;
    this.dragIdleTimer = 99;

    this.soundscape.playLumiFlutter();
    this.notifyMoved();

    if (this.currentZone !== zone) {
      this.currentZone = zone;
      this.callbacks.onZoneChange?.(zone);
    }
  }

  public openMechanism(id: LandmarkId): void {
    if (!this.characters || !this.mechanisms) return;
    this.soundscape.unlock();
    this.completeEntranceImmediately();
    this.fastTravel.active = false;

    const spot = this.mechanisms.spots.find((s) => s.id === id);
    if (!spot) return;

    const curPos = this.characters.getActivePosition();
    const distToSpot = Math.hypot(curPos.x - spot.worldPos.x, curPos.z - spot.worldPos.z);
    const wasNear = distToSpot <= 14.0;

    if (!this.activeMechanismId) {
      this.savedState = {
        character: this.characters.getActiveCharacter(),
        pos: curPos.clone(),
        yaw: this.characters.getActiveYaw(),
        orbitYaw: this.orbitYaw,
        orbitPitch: this.orbitPitch,
        zoomDist: this.zoomDist,
        restorePosOnClose: wasNear,
      };
    }

    // If jumping to a mechanism from far away (e.g. Quick Index -> Operate in 3D), place character at its stand spot
    if (!wasNear && spot.standPos) {
      const charId = this.characters.getActiveCharacter();
      const standPos = spot.standPos.clone();
      if (spot.aerialOnly && charId !== 'moth') {
        this.characters.setActiveCharacter('moth', {
          summonPos: standPos.clone().add(new THREE.Vector3(0, 0.85, 0)),
          summonYaw: spot.standYaw ?? Math.PI,
          instant: true,
        });
        this.targetZoomDist = CHARACTER_CAMERA_PROFILES.moth.dist;
        this.callbacks.onCharacterChange?.('moth');
      } else {
        this.characters.setPositionAndYaw(standPos, spot.standYaw ?? Math.PI);
      }
      this.orbitYaw = (spot.standYaw ?? Math.PI) - Math.PI;
    }

    this.characters.setWalkTarget(null);
    this.characters.triggerInteractPose('inspect');
    this.activeMechanismId = id;

    this.soundscape.setInspectionFocus(true);
    this.soundscape.playLumiFlutter();

    const nextZone = spot.zone;
    if (nextZone !== this.currentZone) {
      this.currentZone = nextZone;
      this.callbacks.onZoneChange?.(nextZone);
    }

    this.callbacks.onMechanismChange(this.mechanisms.getUIState(id));
  }

  /** Alias preserved for ergonomic compatibility */
  public openDiscovery(id: LandmarkId): void {
    this.openMechanism(id);
  }

  public closeMechanism(): void {
    if (!this.activeMechanismId && this.insideMouseDoorId) {
      this.exitActiveMouseDoor();
      return;
    }
    if (!this.activeMechanismId) return;
    if (this.savedState && this.characters) {
      if (
        this.savedState.restorePosOnClose &&
        this.characters.getActiveCharacter() === this.savedState.character
      ) {
        this.characters.setPositionAndYaw(this.savedState.pos, this.savedState.yaw);
        this.orbitYaw = this.savedState.orbitYaw;
        this.orbitPitch = this.savedState.orbitPitch;
        this.targetZoomDist = this.savedState.zoomDist;
      }
      this.savedState = null;
    }
    this.activeMechanismId = null;
    this.soundscape.setInspectionFocus(false);
    this.callbacks.onMechanismChange(null);
  }

  /** Alias preserved for ergonomic compatibility */
  public closeDiscovery(): void {
    this.closeMechanism();
  }

  private buildMouseDoorUIState(
    portal: MouseDoorPortal,
    lanternWarm: boolean
  ): ActiveMechanismUIState {
    const parentUI = this.mechanisms?.getUIState(portal.parentLandmarkId);
    return {
      id: portal.parentLandmarkId,
      zone: parentUI?.zone ?? this.currentZone,
      eyebrow: '0.45m Backstage Mouse-Door · Honest Clue',
      title: portal.label,
      liveStatusLine: lanternWarm
        ? portal.honestBackstageNote
        : `${portal.honestBackstageNote} (Clue lantern hushed — press 2 to warm the alcove.)`,
      specs: parentUI?.specs,
      actions: [
        {
          id: 'exit-mouse-door',
          shortcutKey: '1',
          label: 'Step Outside Mouse-Door',
          soundCue: 'mouse-door-squeak',
        },
        {
          id: 'warm-mouse-lantern',
          shortcutKey: '2',
          label: lanternWarm ? 'Clue Lantern Glowing' : 'Warm Clue Lantern',
          active: lanternWarm,
          soundCue: 'lakeside-lantern',
        },
        {
          id: 'switch-boy-outside',
          shortcutKey: '3',
          label: 'Switch to Boy (1.25m)',
          soundCue: 'relay-key-pass',
        },
      ],
    };
  }

  private exitActiveMouseDoor(): MouseDoorPortal | null {
    if (!this.insideMouseDoorId || !this.mechanisms || !this.characters) return null;
    const portal =
      this.mechanisms.mouseDoors.find((md) => md.id === this.insideMouseDoorId) ?? null;
    this.insideMouseDoorId = null;

    if (portal) {
      const outDx = portal.entrancePos[0] - portal.interiorPos[0];
      const outDz = portal.entrancePos[2] - portal.interiorPos[2];
      const len = Math.max(Math.hypot(outDx, outDz), 1e-4);
      const nx = outDx / len;
      const nz = outDz / len;
      const exitX = portal.entrancePos[0] + nx * 0.48;
      const exitZ = portal.entrancePos[2] + nz * 0.48;
      const exitY = sampleWalkableHeight(exitX, exitZ);
      const outYaw = Math.atan2(nx, nz);

      this.characters.setWalkTarget(null);
      this.characters.setPositionAndYaw(new THREE.Vector3(exitX, exitY, exitZ), outYaw);
      this.orbitYaw = outYaw - Math.PI;
      this.soundscape.playMechanismCue('mouse-door-squeak');
    }

    if (!this.activeMechanismId) {
      this.callbacks.onMechanismChange(null);
    }
    return portal;
  }

  public triggerMechanismAction(landmarkId: LandmarkId, actionId: string): void {
    if (!this.mechanisms || !this.characters) return;
    this.soundscape.unlock();

    // Handle 0.45m Backstage Mouse-Door interior actions cleanly
    if (actionId === 'exit-mouse-door') {
      this.exitActiveMouseDoor();
      return;
    }
    if (actionId === 'warm-mouse-lantern' && this.insideMouseDoorId) {
      const portal = this.mechanisms.mouseDoors.find((md) => md.id === this.insideMouseDoorId);
      if (portal) {
        this.mouseLanternWarm = !this.mouseLanternWarm;
        this.mechanisms.triggerAction('mouse-backstage', 'lantern-clue');
        this.soundscape.playMechanismCue('lakeside-lantern');
        this.callbacks.onMechanismChange(
          this.buildMouseDoorUIState(portal, this.mouseLanternWarm)
        );
      }
      return;
    }
    if (actionId === 'switch-boy-outside') {
      this.switchCharacter('boy', { summonNearCurrent: true });
      return;
    }

    // Special perspective-handoff actions wired directly into live solo character modes
    if (landmarkId === 'mouse-backstage' && actionId === 'switch-mouse-here') {
      const res = this.mechanisms.triggerAction(landmarkId, actionId);
      if (res.soundCue) this.soundscape.playMechanismCue(res.soundCue);
      this.switchCharacter('mouse', { summonNearCurrent: true });
      return;
    }

    if (landmarkId === 'village-sign' && actionId === 'switch-moth-preview') {
      const res = this.mechanisms.triggerAction(landmarkId, actionId);
      if (res.soundCue) this.soundscape.playMechanismCue(res.soundCue);
      this.switchCharacter('moth', { summonNearCurrent: true });
      return;
    }

    const result = this.mechanisms.triggerAction(landmarkId, actionId);

    // Trigger expressive physical character gesture matching the mechanism action
    if (actionId === 'stamp-approval') {
      this.characters.triggerInteractPose('stamp');
    } else if (actionId === 'ring-school-bell' || actionId === 'ring-postbox') {
      this.characters.triggerInteractPose('bell');
    } else {
      this.characters.triggerInteractPose('lever');
    }

    if (landmarkId === 'waterwheel' && actionId === 'toggle-sluice') {
      const isOpen = result.actions.some((a) => a.id === 'toggle-sluice' && a.active);
      this.soundscape.setSluiceOpen(isOpen);
    } else if (result.soundCue) {
      this.soundscape.playMechanismCue(result.soundCue);
    }

    if (this.activeMechanismId === landmarkId) {
      this.callbacks.onMechanismChange(this.mechanisms.getUIState(landmarkId));
    }
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.onResize);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    this.canvas.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    this.canvas.addEventListener('wheel', this.onWheel, { passive: false });
  }

  private onResize = (): void => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  };

  private onWindowBlur = (): void => {
    this.keys.clear();
    this.dpadVec.set(0, 0);
    this.verticalPedalInput = 0;
    this.isDragging = false;
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    const targetEl = e.target as HTMLElement | null;
    if (
      targetEl &&
      (targetEl.tagName === 'INPUT' ||
        targetEl.tagName === 'TEXTAREA' ||
        targetEl.isContentEditable)
    ) {
      return;
    }

    this.soundscape.unlock();
    const code = e.code;

    if (!this.introDone && (code === 'Enter' || code === 'Space')) {
      this.completeEntranceImmediately();
    }

    // KEY_DISAMBIGUATION_RULE:
    // 1. When inspecting a mechanism, Esc returns to trail and 1/2/3 trigger physical 3D mechanism actions!
    if (this.activeMechanismId && this.mechanisms) {
      if (code === 'Escape') {
        e.preventDefault();
        this.closeMechanism();
        return;
      }

      const shortcut: '1' | '2' | '3' | null =
        code === 'Digit1' || code === 'Numpad1'
          ? '1'
          : code === 'Digit2' || code === 'Numpad2'
            ? '2'
            : code === 'Digit3' || code === 'Numpad3'
              ? '3'
              : null;

      if (shortcut && !e.repeat) {
        const ui = this.mechanisms.getUIState(this.activeMechanismId);
        const match = ui.actions.find((a) => a.shortcutKey === shortcut);
        if (match) {
          e.preventDefault();
          this.triggerMechanismAction(this.activeMechanismId, match.id);
        }
        return;
      }
    } else if (this.insideMouseDoorId && this.mechanisms && !e.repeat) {
      // 1b. Inside a 0.45m Mouse-Door clue room: Esc/1 steps outside, 2 toggles clue lantern, 3 switches to Boy!
      const portal = this.mechanisms.mouseDoors.find((md) => md.id === this.insideMouseDoorId);
      if (code === 'Escape' || code === 'Digit1' || code === 'Numpad1') {
        e.preventDefault();
        this.exitActiveMouseDoor();
        return;
      }
      if ((code === 'Digit2' || code === 'Numpad2') && portal) {
        e.preventDefault();
        this.triggerMechanismAction(portal.parentLandmarkId, 'warm-mouse-lantern');
        return;
      }
      if ((code === 'Digit3' || code === 'Numpad3') && portal) {
        e.preventDefault();
        this.triggerMechanismAction(portal.parentLandmarkId, 'switch-boy-outside');
        return;
      }
    } else if (!e.repeat) {
      // 2. When exploring freely, 1/2/3 switch solo active character (`boy | moth | mouse`)!
      if (code === 'Digit1' || code === 'Numpad1') {
        e.preventDefault();
        this.switchCharacter('boy');
        return;
      }
      if (code === 'Digit2' || code === 'Numpad2') {
        e.preventDefault();
        this.switchCharacter('moth');
        return;
      }
      if (code === 'Digit3' || code === 'Numpad3') {
        e.preventDefault();
        this.switchCharacter('mouse');
        return;
      }

      if (code === 'KeyE' && this.characters) {
        // Priority A: Pass-the-Key Relay handoff if standing beside a resting companion!
        const relayedTo = this.characters.triggerRelayPassIfNear();
        if (relayedTo) {
          e.preventDefault();
          this.soundscape.playMechanismCue('relay-key-pass');
          this.targetZoomDist = CHARACTER_CAMERA_PROFILES[relayedTo].dist;
          this.orbitPitch = relayedTo === 'mouse' ? 0.14 : relayedTo === 'moth' ? 0.22 : 0.185;
          this.callbacks.onCharacterChange?.(relayedTo);
          return;
        }

        // Priority B: If Pip (`mouse`) is right beside a 0.45m foundation/pier mouse-door, step inside its clue diorama!
        if (this.characters.getActiveCharacter() === 'mouse' && this.mechanisms) {
          const curPos = this.characters.getActivePosition(this.tmpActivePos);
          const nearDoor = this.mechanisms.mouseDoors.find(
            (md) =>
              Math.hypot(curPos.x - md.entrancePos[0], curPos.z - md.entrancePos[2]) < 2.35
          );
          if (nearDoor) {
            e.preventDefault();
            const inYaw = Math.atan2(
              nearDoor.interiorPos[0] - nearDoor.entrancePos[0],
              nearDoor.interiorPos[2] - nearDoor.entrancePos[2]
            );
            this.characters.setWalkTarget(null);
            this.characters.setPositionAndYaw(
              new THREE.Vector3(
                nearDoor.interiorPos[0],
                nearDoor.interiorPos[1],
                nearDoor.interiorPos[2]
              ),
              inYaw
            );
            return;
          }
        }

        // Priority C: Frame & operate nearest live 3D mechanism!
        const nearSpot = this.findNearestInteractiveSpot();
        if (nearSpot) {
          e.preventDefault();
          this.openMechanism(nearSpot.id);
          return;
        }
      }
    }

    if (code === 'Space' && this.getActiveCharacter() === 'moth') {
      e.preventDefault();
    }

    this.keys.add(code);
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private onPointerDown = (e: PointerEvent): void => {
    this.soundscape.unlock();
    if (e.button !== 0) return;
    this.isDragging = true;
    this.dragDistance = 0;
    this.pointerDownPos.set(e.clientX, e.clientY);
    this.prevPointerPos.set(e.clientX, e.clientY);
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.isDragging) {
      this.updateHoverCursor(e.clientX, e.clientY);
      return;
    }
    const dx = e.clientX - this.prevPointerPos.x;
    const dy = e.clientY - this.prevPointerPos.y;
    this.prevPointerPos.set(e.clientX, e.clientY);
    this.dragDistance += Math.hypot(dx, dy);

    if (!this.activeMechanismId && this.dragDistance > 4) {
      this.orbitYaw -= dx * 0.0065;
      const minPitch = this.getActiveCharacter() === 'mouse' ? 0.06 : 0.09;
      this.orbitPitch = THREE.MathUtils.clamp(this.orbitPitch + dy * 0.0052, minPitch, 0.92);
      this.dragIdleTimer = 0;
    }
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (!this.isDragging) return;
    this.isDragging = false;

    if (this.dragDistance < 7 && !this.paused) {
      this.handleCanvasTap(e.clientX, e.clientY);
    }
  };

  private onWheel = (e: WheelEvent): void => {
    if (this.activeMechanismId) return;
    e.preventDefault();
    this.soundscape.unlock();
    const profile =
      this.characters?.getCameraProfile(this.getActiveCharacter()) ??
      CHARACTER_CAMERA_PROFILES.boy;
    this.targetZoomDist = THREE.MathUtils.clamp(
      this.targetZoomDist + e.deltaY * 0.0042,
      profile.minDist,
      profile.maxDist
    );
  };

  private updateHoverCursor(clientX: number, clientY: number): void {
    if (this.activeMechanismId || !this.mechanisms || this.mechanisms.spots.length === 0) {
      this.canvas.style.cursor = 'grab';
      return;
    }
    const rect = this.canvas.getBoundingClientRect();
    this.ndc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(this.ndc, this.camera);
    const hits = this.raycaster.intersectObjects(
      this.mechanisms.spots.map((s) => s.hitMesh),
      false
    );
    this.canvas.style.cursor = hits.length > 0 ? 'pointer' : 'grab';
  }

  private handleCanvasTap(clientX: number, clientY: number): void {
    if (this.activeMechanismId || !this.characters || !this.mechanisms) return;
    const rect = this.canvas.getBoundingClientRect();
    this.ndc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(this.ndc, this.camera);

    // 1. Check diegetic 3D mechanism medallions first
    const spotHits = this.raycaster.intersectObjects(
      this.mechanisms.spots.map((s) => s.hitMesh),
      false
    );
    if (spotHits.length > 0) {
      const hitObj = spotHits[0].object;
      const found = this.mechanisms.spots.find((s) => s.hitMesh === hitObj);
      if (found) {
        this.openMechanism(found.id);
        return;
      }
    }

    // 2. Click-on-ground steering across the entire 5-zone valley (`Z = +14 .. -170`)
    const groundHits = this.raycaster.intersectObject(this.terrainMesh, false);
    if (groundHits.length > 0) {
      const pt = groundHits[0].point;
      if (pt.x > -30.0 && pt.x < 32.0 && pt.z > -170.0 && pt.z < 14.0) {
        const wy = sampleWalkableHeight(pt.x, pt.z);
        this.fastTravel.active = false;
        this.characters.setWalkTarget(new THREE.Vector3(pt.x, wy, pt.z));
        this.scenery?.triggerGroundRipple(pt.x, wy, pt.z);
        this.soundscape.playGroundRippleTap();
        this.notifyMoved();
      }
    }
  }

  private notifyMoved(): void {
    if (!this.hasMovedNotified) {
      this.hasMovedNotified = true;
      this.callbacks.onFirstMove();
    }
  }

  private findNearestInteractiveSpot(maxOverride?: number): MechanismSpotDescriptor | null {
    if (!this.characters || !this.mechanisms) return null;
    const pos = this.characters.getActivePosition(this.tmpActivePos);
    const activeChar = this.characters.getActiveCharacter();

    let best: MechanismSpotDescriptor | null = null;
    let bestD = Infinity;

    for (const sp of this.mechanisms.spots) {
      if (sp.mouseOnly && activeChar !== 'mouse') continue;
      const limit = maxOverride ?? sp.interactRadius ?? 5.8;
      const dy = Math.abs(sp.worldPos.y - (pos.y + 1.4));
      if (sp.aerialOnly && dy > 4.8 && activeChar !== 'moth') continue;
      const d = Math.hypot(sp.worldPos.x - pos.x, sp.worldPos.z - pos.z);
      const d3 = sp.aerialOnly ? Math.hypot(d, Math.max(0, dy - 1.5)) : d;
      if (d3 < limit && d3 < bestD) {
        bestD = d3;
        best = sp;
      }
    }
    return best;
  }

  private findActiveMouseDoorInterior(pos: THREE.Vector3): MouseDoorPortal | null {
    if (!this.mechanisms || this.getActiveCharacter() !== 'mouse') return null;
    for (const portal of this.mechanisms.mouseDoors) {
      const d = Math.hypot(pos.x - portal.interiorPos[0], pos.z - portal.interiorPos[2]);
      if (d < 1.38) {
        return portal;
      }
    }
    return null;
  }

  private computeFlightInput(): CharacterFlightInput {
    const out = this.tmpFlightInput;
    if (this.activeMechanismId || this.fastTravel.active) {
      out.moveDir.x = 0;
      out.moveDir.y = 0;
      out.vertical = 0;
      out.brisk = false;
      return out;
    }

    let rightInput = this.dpadVec.x;
    let forwardInput = this.dpadVec.y;

    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) forwardInput += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) forwardInput -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) rightInput += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) rightInput -= 1;

    const activeChar = this.getActiveCharacter();
    let vertical = 0;
    let brisk = false;

    if (activeChar === 'moth') {
      // Per #42/#43: in Moth flight, Space/R is strictly ascend (+1) and Shift/C/F is strictly descend (-1),
      // with crisp 7.6 m/s cruise glide (brisk = false so Shift never dives+boosts simultaneously!)
      if (this.keys.has('Space') || this.keys.has('KeyR')) vertical += 1;
      if (
        this.keys.has('ShiftLeft') ||
        this.keys.has('ShiftRight') ||
        this.keys.has('KeyC') ||
        this.keys.has('KeyF')
      ) {
        vertical -= 1;
      }
      vertical = THREE.MathUtils.clamp(vertical + this.verticalPedalInput, -1, 1);
      brisk = false;
    } else {
      brisk = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    }

    const horizMag = Math.hypot(rightInput, forwardInput);
    if (horizMag > 0.04 || Math.abs(vertical) > 0.04) {
      this.notifyMoved();
    }

    if (horizMag < 0.04) {
      out.moveDir.x = 0;
      out.moveDir.y = 0;
    } else {
      const sinY = Math.sin(this.orbitYaw);
      const cosY = Math.cos(this.orbitYaw);
      const fwdX = -sinY;
      const fwdZ = -cosY;
      const rgtX = cosY;
      const rgtZ = -sinY;
      out.moveDir.x = fwdX * forwardInput + rgtX * rightInput;
      out.moveDir.y = fwdZ * forwardInput + rgtZ * rightInput;
    }

    out.vertical = vertical;
    out.brisk = brisk;
    return out;
  }

  private loop = (): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.loop);

    const now = performance.now();
    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    if (this.paused) return;

    const dt = Math.min(rawDt, 0.05);
    this.elapsedTime += dt;

    // Adaptive DPR safeguard for 60 FPS target on RTX 3050 / integrated GPUs
    if (!this.lowDprApplied && rawDt > 0.001) {
      this.fpsSamples.push(1 / rawDt);
      if (this.fpsSamples.length > 90) {
        const avg = this.fpsSamples.reduce((a, b) => a + b, 0) / this.fpsSamples.length;
        if (avg < 47) {
          this.renderer.setPixelRatio(1.0);
          this.lowDprApplied = true;
        }
        this.fpsSamples.length = 0;
      }
    }

    if (!this.introDone) {
      this.introProgress = Math.min(1, this.introProgress + dt / 3.2);
      if (this.introProgress >= 1) this.introDone = true;
    }

    const sluiceBoost = getSluiceBoostState();
    this.scenery?.update(this.elapsedTime, dt, sluiceBoost);

    if (this.characters && this.mechanisms) {
      // Smooth Fast-Travel Valley Glide when triggered via top-right zone pills
      if (this.fastTravel.active) {
        this.fastTravel.progress = Math.min(
          1,
          this.fastTravel.progress + dt / this.fastTravel.duration
        );
        const u = this.fastTravel.progress;
        const ease = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
        const gx = THREE.MathUtils.lerp(this.fastTravel.fromPos.x, this.fastTravel.toPos.x, ease);
        const gz = THREE.MathUtils.lerp(this.fastTravel.fromPos.z, this.fastTravel.toPos.z, ease);
        const arcLift = Math.sin(u * Math.PI) * 2.4;
        const gy =
          THREE.MathUtils.lerp(this.fastTravel.fromPos.y, this.fastTravel.toPos.y, ease) + arcLift;
        this.tmpActivePos.set(gx, gy, gz);
        this.characters.setPositionAndYaw(this.tmpActivePos, this.fastTravel.toYaw);
        if (this.fastTravel.progress >= 1) {
          this.fastTravel.active = false;
        }
      }

      const input = this.computeFlightInput();
      const nearSpot = this.findNearestInteractiveSpot(7.2);
      this.characters.update(
        dt,
        this.elapsedTime,
        input,
        nearSpot ? nearSpot.worldPos : null,
        this.soundscape
      );

      const playerPos = this.characters.getActivePosition(this.tmpActivePos);
      const activeChar = this.characters.getActiveCharacter();

      // Hide only the currently inspected mechanism's floating medallion so view is crystal-clear
      for (const sp of this.mechanisms.spots) {
        if (sp.medallionMesh) {
          sp.medallionMesh.visible = this.activeMechanismId !== sp.id;
        }
      }

      this.mechanisms.update(this.elapsedTime, dt, activeChar, playerPos);

      // Update live 5-zone atmosphere (Golden Morning -> Warm Afternoon -> Pastel Dusk) & sun shadow frustum
      updateValleyAtmosphere(playerPos.z, dt, {
        scene: this.scene,
        skyMat: this.skyMat,
        hemiLight: this.hemiLight,
        sunLight: this.sunLight,
        waterMats: this.scenery
          ? [this.scenery.waterMat, this.scenery.lakeWaterMat]
          : undefined,
        playerPos,
      });

      const detectedZone = zoneAtZ(playerPos.z);
      if (!this.activeMechanismId && detectedZone !== this.currentZone) {
        this.currentZone = detectedZone;
        this.callbacks.onZoneChange?.(detectedZone);
      }

      // Gentle auto-realign camera behind travel direction after 1.5s without pointer drag
      this.dragIdleTimer += dt;
      this.tmpMoveVec.set(input.moveDir.x, input.moveDir.y);
      if (
        !this.isDragging &&
        !this.activeMechanismId &&
        !this.characters.isTransitioningSwitch() &&
        this.tmpMoveVec.lengthSq() > 0.1 &&
        this.dragIdleTimer > 1.5
      ) {
        const desiredOrbit = this.characters.getActiveYaw() - Math.PI;
        this.orbitYaw += shortestAngle(this.orbitYaw, desiredOrbit) * Math.min(1, 1.45 * dt);
      }

      this.updateCamera(dt, playerPos);
      this.projectMarkers(playerPos, activeChar);
    }

    // Keep SkyDome centered on camera so no horizon seam or clipping ever occurs across 190m
    this.skyDome.position.copy(this.camera.position);
    this.renderer.render(this.scene, this.camera);
  };

  private updateCamera(dt: number, playerPos: THREE.Vector3): void {
    if (!this.characters) return;

    // Sync per-character FOV & near plane smoothly (`near = 0.08` in Mouse mode prevents 0.45m doorway clipping!)
    const profile = this.characters.getCameraProfile();
    if (
      Math.abs(this.camera.fov - profile.fov) > 0.05 ||
      Math.abs(this.camera.near - profile.near) > 0.004
    ) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, profile.fov, Math.min(1, 8 * dt));
      this.camera.near = profile.near;
      this.camera.updateProjectionMatrix();
    }

    // 1. Curated Live 3D Mechanism Framing (keeps >85% of viewport focused on moving physical parts!)
    if (this.activeMechanismId && this.mechanisms) {
      const spot = this.mechanisms.spots.find((s) => s.id === this.activeMechanismId);
      if (spot) {
        const k = Math.min(1, 4.6 * dt);
        this.camPos.lerp(spot.inspectCamPos, k);
        this.camLookAt.lerp(spot.inspectLookAt, k);
        this.camera.position.copy(this.camPos);
        this.camera.lookAt(this.camLookAt);
        this.syncAudioListener(dt, playerPos.z);
        return;
      }
    }

    // 2. Cozy Backstage Diorama Framing when Pip (`mouse`) scurries inside a 0.45m foundation/pier mouse-door!
    const mousePortal = this.findActiveMouseDoorInterior(playerPos);
    if (mousePortal) {
      if (this.insideMouseDoorId !== mousePortal.id) {
        this.insideMouseDoorId = mousePortal.id;
        this.mouseLanternWarm = true;
        this.soundscape.playMechanismCue('mouse-door-squeak');
        this.soundscape.playPipMonocleChime();
        this.callbacks.onMechanismChange(this.buildMouseDoorUIState(mousePortal, true));
      }
      const k = Math.min(1, 6.0 * dt);
      this.tmpLookGoal.set(
        mousePortal.interiorCamPos[0],
        mousePortal.interiorCamPos[1],
        mousePortal.interiorCamPos[2]
      );
      this.camPos.lerp(this.tmpLookGoal, k);
      this.tmpLookGoal.set(
        mousePortal.interiorLookAt[0],
        mousePortal.interiorLookAt[1],
        mousePortal.interiorLookAt[2]
      );
      this.camLookAt.lerp(this.tmpLookGoal, k);
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLookAt);
      this.syncAudioListener(dt, playerPos.z);
      return;
    } else if (this.insideMouseDoorId !== null) {
      this.insideMouseDoorId = null;
      if (!this.activeMechanismId) {
        this.callbacks.onMechanismChange(null);
      }
    }

    // 3. Standard Solo Character Follow Camera (Grounded Boy / Aerial Moth / 0.37m Mouse-Eye)
    this.targetZoomDist = THREE.MathUtils.clamp(
      this.targetZoomDist,
      profile.minDist,
      profile.maxDist
    );
    this.zoomDist += (this.targetZoomDist - this.zoomDist) * Math.min(1, 7.5 * dt);

    const introEase = 1 - Math.pow(1 - this.introProgress, 3);
    const extraDist = (1 - introEase) * 6.4;
    const extraHeight = (1 - introEase) * 3.6;

    const dist = this.zoomDist + extraDist;
    const horizDist = dist * Math.cos(this.orbitPitch);
    const vertDist = dist * Math.sin(this.orbitPitch) + extraHeight;

    const anchorY = playerPos.y + profile.eyeHeight * 0.65;
    const goalX = playerPos.x + Math.sin(this.orbitYaw) * horizDist;
    const goalZ = playerPos.z + Math.cos(this.orbitYaw) * horizDist;
    let goalY = anchorY + vertDist;

    // Character-aware terrain ground clearance (`0.17m` for Mouse so camera genuinely drops into tall grass!)
    const groundAtCam = sampleTerrainHeight(goalX, goalZ);
    const midGround = sampleTerrainHeight(0.5 * (goalX + playerPos.x), 0.5 * (goalZ + playerPos.z));
    const minClear = profile.groundClearance;
    goalY = Math.max(goalY, groundAtCam + minClear, midGround + minClear * 0.85);

    const springK = Math.min(1, 7.6 * dt);
    this.camPos.x += (goalX - this.camPos.x) * springK;
    this.camPos.y += (goalY - this.camPos.y) * springK;
    this.camPos.z += (goalZ - this.camPos.z) * springK;

    const fwdLookX = -Math.sin(this.orbitYaw) * profile.lookAhead;
    const fwdLookZ = -Math.cos(this.orbitYaw) * profile.lookAhead - (1 - introEase) * 4.2;
    this.tmpLookGoal.set(
      playerPos.x + fwdLookX,
      playerPos.y + profile.eyeHeight,
      playerPos.z + fwdLookZ
    );
    this.camLookAt.lerp(this.tmpLookGoal, Math.min(1, 9.2 * dt));

    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLookAt);
    this.syncAudioListener(dt, playerPos.z);
  }

  private syncAudioListener(dt: number, playerZ: number): void {
    this.camera.getWorldDirection(this.tmpCamFwd);
    const brookPt = sampleNearestBrookPoint(this.camPos.x, this.camPos.z);
    this.soundscape.updateListener(dt, this.camPos, this.tmpCamFwd, brookPt, playerZ);
  }

  private projectMarkers(playerPos: THREE.Vector3, activeChar: CharacterId): void {
    if (!this.mechanisms || !this.characters) return;

    const w = window.innerWidth;
    const h = window.innerHeight;
    const projected: ProjectedMarker[] = [];
    let nearestSpot: ProjectedMarker | null = null;
    let nearestDist = Infinity;

    for (const sp of this.mechanisms.spots) {
      const dx = sp.worldPos.x - playerPos.x;
      const dz = sp.worldPos.z - playerPos.z;
      const dy = Math.abs(sp.worldPos.y - (playerPos.y + 1.4));
      const dPlanar = Math.hypot(dx, dz);
      const dEffective = sp.aerialOnly ? Math.hypot(dPlanar, Math.max(0, dy - 1.5)) : dPlanar;
      const nearRadius = sp.interactRadius ?? 5.8;
      const canTriggerHere =
        (!sp.mouseOnly || activeChar === 'mouse') &&
        (!sp.aerialOnly || activeChar === 'moth' || dy <= 4.5);
      const nearPlayer = canTriggerHere && dEffective < nearRadius;

      this.tmpProj.copy(sp.worldPos).add(new THREE.Vector3(0, 0.42, 0));
      this.tmpProj.project(this.camera);
      const inFront = this.tmpProj.z > 0 && this.tmpProj.z < 1;
      const sx = (this.tmpProj.x * 0.5 + 0.5) * w;
      const sy = (-this.tmpProj.y * 0.5 + 0.5) * h;
      const onScreen = inFront && sx > 36 && sx < w - 36 && sy > 48 && sy < h - 48;

      const marker: ProjectedMarker = {
        id: sp.id,
        zone: sp.zone,
        label: sp.label,
        screenX: sx,
        screenY: sy,
        visible: onScreen && dPlanar < 24.0 && !this.activeMechanismId && !this.insideMouseDoorId,
        nearPlayer,
        distance: dEffective,
        mouseOnly: sp.mouseOnly,
        aerialOnly: sp.aerialOnly,
      };

      projected.push(marker);

      if (nearPlayer && dEffective < nearestDist) {
        nearestDist = dEffective;
        nearestSpot = marker;
      }
    }

    const relayPrompt =
      this.activeMechanismId || this.insideMouseDoorId
        ? null
        : this.characters.getNearbyRelayPrompt();

    this.callbacks.onMarkersUpdate(projected, nearestSpot, relayPrompt);
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    this.canvas.removeEventListener('wheel', this.onWheel);
    this.renderer.dispose();
  }
}
