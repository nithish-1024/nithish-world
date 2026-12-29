import type {
  CharacterId,
  MechanismSoundId,
  SurfaceType,
  WorldSoundscapePort,
} from '../world/contracts';

export type { SurfaceType } from '../world/contracts';

const MUTE_STORAGE_KEY = 'nithish-world:muted';

/**
 * 100% Procedural Spatial WebAudio Soundscape (`0 MB` audio downloads, `<= 4` HRTF PannerNodes).
 * Covers:
 *  - Character-aware foley: grounded Boy boots, Lumi Moth wing-flutter + altitude wind whoosh, rapid Mouse grass/pebble paws
 *  - Spatial valley emitters: babbling brook, LOVE Oak Waterwheel, Creation Foundry / Curiosity Loom, Pastel Dusk Lakeside
 *  - All 28 interactive 3D `MechanismSoundId` cues including genuine Karplus-Strong plucked loom strings,
 *    MediaForge bellows & token chimes, Sentinel brass chimes, Traffic PSA pebble sluice, Geosmin brass scale,
 *    OceanXAI underwater sonar ping, Jeevadan brass school bell, and Pastel Lakeside kalimba dusk shimmer.
 */
export class ValleySoundscape implements WorldSoundscapePort {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private focusFilter: BiquadFilterNode | null = null;

  // Strictly 4 HRTF PannerNodes (well under the 6-panner RTX/mobile budget)
  private brookPanner: PannerNode | null = null;
  private wheelPanner: PannerNode | null = null;
  private wheelSplashGain: GainNode | null = null;
  private workshopPanner: PannerNode | null = null;
  private workshopHumGain: GainNode | null = null;
  private lakesidePanner: PannerNode | null = null;
  private lakesideLapGain: GainNode | null = null;

  // Non-positional atmospheric & aerial flight layers
  private breezeGain: GainNode | null = null;
  private flightWindGain: GainNode | null = null;
  private flightWindFilter: BiquadFilterNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private muted: boolean = false;
  private paused: boolean = false;
  private unlocked: boolean = false;
  private sluiceBoost: number = 0; // 0 = normal, 1 = sluice open
  private wheelPhase: number = 0;
  private creakTimer: number = 2.4;

  // Moth flight & dusk lakeside ambient timers
  private mothActive: boolean = false;
  private mothAltitude: number = 0;
  private mothSpeed: number = 0;
  private mothWingTimer: number = 0;
  private duskShimmerTimer: number = 3.5;

  constructor() {
    try {
      this.muted = window.localStorage.getItem(MUTE_STORAGE_KEY) === '1';
    } catch {
      this.muted = false;
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    try {
      window.localStorage.setItem(MUTE_STORAGE_KEY, this.muted ? '1' : '0');
    } catch {
      // Ignore storage restriction
    }
    if (!this.muted) {
      this.unlock();
    }
    this.syncMasterGain();
    return this.muted;
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    this.syncMasterGain();
  }

  public unlock(): void {
    if (this.unlocked && this.ctx) {
      if (this.ctx.state === 'suspended' && !this.muted && !this.paused) {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    this.ctx = ctx;
    this.unlocked = true;

    // Inspection focus low-pass filter -> Master Gain -> Destination
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 16800;
    filter.Q.value = 0.55;
    this.focusFilter = filter;

    const master = ctx.createGain();
    master.gain.value = this.muted || this.paused ? 0.0001 : 0.62;
    this.masterGain = master;

    filter.connect(master);
    master.connect(ctx.destination);

    this.noiseBuffer = this.createPinkishNoiseBuffer(ctx, 3.0);
    this.setupAmbientLayers(ctx, filter);

    if (ctx.state === 'suspended' && !this.muted && !this.paused) {
      void this.ctx.resume();
    }
  }

  private createPinkishNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + white * 0.099046;
      b1 = 0.963 * b1 + white * 0.2965164;
      b2 = 0.57 * b2 + white * 1.0526913;
      data[i] = (b0 + b1 + b2 + white * 0.1848) * 0.16;
    }
    return buffer;
  }

  /**
   * Genuine Karplus-Strong physical string synthesis buffer for plucked Water-Loom threads.
   */
  private createKarplusStrongBuffer(
    ctx: AudioContext,
    freq: number,
    durationSec: number,
    damping: number,
    noisyAttack: number
  ): AudioBuffer {
    const sampleRate = ctx.sampleRate;
    const totalSamples = Math.max(256, Math.floor(sampleRate * durationSec));
    const buffer = ctx.createBuffer(1, totalSamples, sampleRate);
    const out = buffer.getChannelData(0);
    const period = Math.max(12, Math.round(sampleRate / Math.max(55, freq)));

    let prev = 0;
    for (let i = 0; i < Math.min(period, totalSamples); i++) {
      const raw = Math.random() * 2 - 1;
      // Blend crisp excitation with smoothed warm pluck
      prev = prev * (1 - noisyAttack) + raw * noisyAttack;
      out[i] = prev * 0.85;
    }

    for (let i = period; i < totalSamples; i++) {
      const a = out[i - period];
      const b = out[i - period + 1];
      out[i] = (a + b) * 0.5 * damping;
    }

    return buffer;
  }

  private createHrtfPanner(
    ctx: AudioContext,
    x: number,
    y: number,
    z: number,
    refDist = 5.0,
    maxDist = 48.0,
    rolloff = 1.12
  ): PannerNode {
    const panner = ctx.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = refDist;
    panner.maxDistance = maxDist;
    panner.rolloffFactor = rolloff;
    this.setNodePos(panner, x, y, z);
    return panner;
  }

  private setupAmbientLayers(ctx: AudioContext, destination: AudioNode): void {
    if (!this.noiseBuffer) return;

    // 1. Gentle Meadow Breeze (non-positional warm air)
    const breezeSrc = ctx.createBufferSource();
    breezeSrc.buffer = this.noiseBuffer;
    breezeSrc.loop = true;
    const breezeFilter = ctx.createBiquadFilter();
    breezeFilter.type = 'bandpass';
    breezeFilter.frequency.value = 410;
    breezeFilter.Q.value = 0.85;
    const breezeGain = ctx.createGain();
    breezeGain.gain.value = 0.052;
    breezeSrc.connect(breezeFilter);
    breezeFilter.connect(breezeGain);
    breezeGain.connect(destination);
    breezeSrc.start();
    this.breezeGain = breezeGain;

    // 2. Moth Aerial Wind Whoosh Layer (silent until Moth flies)
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = this.noiseBuffer;
    windSrc.loop = true;
    windSrc.playbackRate.value = 1.12;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 520;
    windFilter.Q.value = 1.25;
    const windGain = ctx.createGain();
    windGain.gain.value = 0.0001;
    windSrc.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(destination);
    windSrc.start();
    this.flightWindFilter = windFilter;
    this.flightWindGain = windGain;

    // Panner 1: Dynamic Valley Brook
    const brookSrc = ctx.createBufferSource();
    brookSrc.buffer = this.noiseBuffer;
    brookSrc.loop = true;
    brookSrc.playbackRate.value = 1.18;

    const brookFilter = ctx.createBiquadFilter();
    brookFilter.type = 'bandpass';
    brookFilter.frequency.value = 960;
    brookFilter.Q.value = 1.35;

    const brookLfo = ctx.createOscillator();
    brookLfo.frequency.value = 2.25;
    const brookLfoGain = ctx.createGain();
    brookLfoGain.gain.value = 250;
    brookLfo.connect(brookLfoGain);
    brookLfoGain.connect(brookFilter.frequency);
    brookLfo.start();

    const brookGain = ctx.createGain();
    brookGain.gain.value = 0.145;
    const brookPanner = this.createHrtfPanner(ctx, -5.5, 0.2, -17.5, 4.5, 44, 1.15);
    this.brookPanner = brookPanner;

    brookSrc.connect(brookFilter);
    brookFilter.connect(brookGain);
    brookGain.connect(brookPanner);
    brookPanner.connect(destination);
    brookSrc.start();

    // Panner 2: LOVE Oak Waterwheel Splash at [-12, 1.9, -20]
    const wheelSrc = ctx.createBufferSource();
    wheelSrc.buffer = this.noiseBuffer;
    wheelSrc.loop = true;
    wheelSrc.playbackRate.value = 0.86;

    const wheelFilter = ctx.createBiquadFilter();
    wheelFilter.type = 'bandpass';
    wheelFilter.frequency.value = 680;
    wheelFilter.Q.value = 1.05;

    const wheelSplashGain = ctx.createGain();
    wheelSplashGain.gain.value = 0.2;
    this.wheelSplashGain = wheelSplashGain;

    const wheelPanner = this.createHrtfPanner(ctx, -12.0, 1.9, -20.0, 5.0, 48, 1.1);
    this.wheelPanner = wheelPanner;

    wheelSrc.connect(wheelFilter);
    wheelFilter.connect(wheelSplashGain);
    wheelSplashGain.connect(wheelPanner);
    wheelPanner.connect(destination);
    wheelSrc.start();

    // Panner 3: Mid-Valley Creation Foundry / Curiosity Loom Anchor
    const workSrc = ctx.createBufferSource();
    workSrc.buffer = this.noiseBuffer;
    workSrc.loop = true;
    workSrc.playbackRate.value = 0.68;

    const workFilter = ctx.createBiquadFilter();
    workFilter.type = 'lowpass';
    workFilter.frequency.value = 340;
    workFilter.Q.value = 0.9;

    const workshopHumGain = ctx.createGain();
    workshopHumGain.gain.value = 0.08;
    this.workshopHumGain = workshopHumGain;

    const workshopPanner = this.createHrtfPanner(ctx, -7.0, 1.6, -36.0, 5.5, 42, 1.15);
    this.workshopPanner = workshopPanner;

    workSrc.connect(workFilter);
    workFilter.connect(workshopHumGain);
    workshopHumGain.connect(workshopPanner);
    workshopPanner.connect(destination);
    workSrc.start();

    // Panner 4: CONNECT Pastel Dusk Lakeside Lapping Water at [0, 0.4, -155]
    const lakeSrc = ctx.createBufferSource();
    lakeSrc.buffer = this.noiseBuffer;
    lakeSrc.loop = true;
    lakeSrc.playbackRate.value = 0.74;

    const lakeFilter = ctx.createBiquadFilter();
    lakeFilter.type = 'bandpass';
    lakeFilter.frequency.value = 540;
    lakeFilter.Q.value = 1.4;

    const lakesideLapGain = ctx.createGain();
    lakesideLapGain.gain.value = 0.0001;
    this.lakesideLapGain = lakesideLapGain;

    const lakesidePanner = this.createHrtfPanner(ctx, 0.0, 0.4, -155.0, 7.0, 52, 1.0);
    this.lakesidePanner = lakesidePanner;

    lakeSrc.connect(lakeFilter);
    lakeFilter.connect(lakesideLapGain);
    lakesideLapGain.connect(lakesidePanner);
    lakesidePanner.connect(destination);
    lakeSrc.start();
  }

  private setNodePos(panner: PannerNode, x: number, y: number, z: number): void {
    if (panner.positionX) {
      panner.positionX.value = x;
      panner.positionY.value = y;
      panner.positionZ.value = z;
    } else {
      panner.setPosition(x, y, z);
    }
  }

  private syncMasterGain(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const target = this.muted || this.paused ? 0.0001 : 0.62;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(target, now, 0.08);
  }

  /**
   * 350ms low-pass inspection focus breath when framing/leaving a live 3D mechanism.
   */
  public setInspectionFocus(focused: boolean): void {
    if (!this.ctx || !this.focusFilter) return;
    const now = this.ctx.currentTime;
    const targetFreq = focused ? 2850 : 16800;
    this.focusFilter.frequency.cancelScheduledValues(now);
    this.focusFilter.frequency.setValueAtTime(Math.max(200, this.focusFilter.frequency.value), now);
    this.focusFilter.frequency.exponentialRampToValueAtTime(targetFreq, now + 0.35);
  }

  public setSluiceOpen(open: boolean): void {
    this.sluiceBoost = open ? 1 : 0;
    this.playSluiceLeverClunk(open);
  }

  /**
   * Continuous Moth flight wind whoosh & altitude-aware wing flutter modulation.
   */
  public updateFlightAudio(
    altitudeAboveGround: number,
    speed: number,
    isMothActive: boolean
  ): void {
    this.mothActive = isMothActive;
    this.mothAltitude = Math.max(0, altitudeAboveGround);
    this.mothSpeed = Math.max(0, speed);

    if (!this.ctx || !this.flightWindGain || !this.flightWindFilter || this.muted || this.paused) {
      return;
    }

    const now = this.ctx.currentTime;
    const airborne = isMothActive && (altitudeAboveGround > 0.35 || speed > 0.6);
    if (airborne) {
      const altNorm = Math.min(1, altitudeAboveGround / 14);
      const speedNorm = Math.min(1, speed / 7.8);
      const targetGain = 0.016 + altNorm * 0.036 + speedNorm * 0.038;
      const targetFreq = 390 + altNorm * 310 + speedNorm * 360;
      this.flightWindGain.gain.setTargetAtTime(targetGain, now, 0.12);
      this.flightWindFilter.frequency.setTargetAtTime(targetFreq, now, 0.12);
    } else {
      this.flightWindGain.gain.setTargetAtTime(0.0001, now, 0.16);
      this.flightWindFilter.frequency.setTargetAtTime(380, now, 0.2);
    }
  }

  public playCharacterSwitch(to: CharacterId): void {
    if (!this.unlocked && !this.muted) this.unlock();
    if (!this.ctx || !this.focusFilter || this.muted || this.paused) return;

    const now = this.ctx.currentTime;
    if (to === 'moth') {
      // Airy ascending moth-lantern harmonic + soft flutter
      this.playToneSequence([440, 659.25, 880, 1108.73], 0.055, 'sine', 0.034, 0.32);
      this.playLumiFlutter();
    } else if (to === 'mouse') {
      // Playful tiny detective monocle glint + double paw tap
      this.playToneSequence([659.25, 987.77, 1479.98], 0.048, 'triangle', 0.032, 0.22);
      this.playFootstep('grass', true, 'mouse');
    } else {
      // Grounded warm brass compass chord for Nithish (Boy)
      this.playToneSequence([293.66, 440, 587.33], 0.06, 'triangle', 0.042, 0.28);
    }
    void now;
  }

  public updateListener(
    dt: number,
    camPos: { x: number; y: number; z: number },
    camForward: { x: number; y: number; z: number },
    nearestBrookPoint: { x: number; y: number; z: number },
    playerZ: number = 0
  ): void {
    if (!this.ctx || this.muted || this.paused || this.ctx.state !== 'running') return;

    const listener = this.ctx.listener;
    if (listener.positionX) {
      listener.positionX.value = camPos.x;
      listener.positionY.value = camPos.y;
      listener.positionZ.value = camPos.z;
      listener.forwardX.value = camForward.x;
      listener.forwardY.value = camForward.y;
      listener.forwardZ.value = camForward.z;
      listener.upX.value = 0;
      listener.upY.value = 1;
      listener.upZ.value = 0;
    } else {
      listener.setPosition(camPos.x, camPos.y, camPos.z);
      listener.setOrientation(camForward.x, camForward.y, camForward.z, 0, 1, 0);
    }

    if (this.brookPanner) {
      this.setNodePos(
        this.brookPanner,
        nearestBrookPoint.x,
        nearestBrookPoint.y,
        nearestBrookPoint.z
      );
    }

    // Dynamic zone occlusion & repositioning for mid-valley & lakeside emitters
    if (this.workshopPanner && this.workshopHumGain) {
      if (playerZ > -89) {
        this.setNodePos(this.workshopPanner, -7.0, 1.6, -36.0); // MediaForge Foundry hearth
        this.workshopHumGain.gain.value = playerZ < -20 ? 0.11 : 0.04;
      } else {
        this.setNodePos(this.workshopPanner, 4.5, 1.2, -96.0); // Willow Water-Loom flume
        this.workshopHumGain.gain.value = playerZ > -124 ? 0.1 : 0.02;
      }
    }

    // Zone 1 Waterwheel paddle splash (occluded past Zone 2)
    const rate = 2.2 + this.sluiceBoost * 2.1;
    this.wheelPhase += dt * rate;
    if (this.wheelSplashGain) {
      const regionFade = playerZ > -62 ? 1 : 0.08;
      const base = (0.19 + this.sluiceBoost * 0.14) * regionFade;
      const pulse = 0.06 * Math.sin(this.wheelPhase * Math.PI * 2) * regionFade;
      this.wheelSplashGain.gain.value = Math.max(0.001, base + pulse);
    }

    if (this.breezeGain) {
      this.breezeGain.gain.value = 0.046 + 0.015 * Math.sin(this.wheelPhase * 0.23);
    }

    if (playerZ > -52) {
      this.creakTimer -= dt * (1 + this.sluiceBoost * 0.7);
      if (this.creakTimer <= 0) {
        this.creakTimer = 3.4 + Math.random() * 2.5;
        this.playWheelWoodCreak();
      }
    }

    // Rhythmic soft moth wing-flutter while flying
    if (this.mothActive && (this.mothAltitude > 0.35 || this.mothSpeed > 0.8)) {
      const flapHz = 5.6 + Math.min(2.6, this.mothSpeed * 0.28 + (this.mothAltitude > 3 ? 0.6 : 0));
      this.mothWingTimer -= dt * flapHz;
      if (this.mothWingTimer <= 0) {
        this.mothWingTimer = 1;
        this.playSoftMothWingBeat();
      }
    }

    // Zone 5 Pastel Dusk Lakeside lapping water & ambient kalimba shimmer
    if (this.lakesideLapGain) {
      const lakePresence = playerZ < -126 ? Math.min(1, (-126 - playerZ) / 22) : 0;
      const wave = 0.04 * Math.sin(this.wheelPhase * 0.42);
      this.lakesideLapGain.gain.value = Math.max(0.0001, lakePresence * (0.14 + wave));

      if (lakePresence > 0.35) {
        this.duskShimmerTimer -= dt;
        if (this.duskShimmerTimer <= 0) {
          this.duskShimmerTimer = 4.2 + Math.random() * 3.8;
          const duskNotes = [349.23, 440.0, 523.25, 659.25, 783.99, 880.0]; // Fmaj9 pastel dusk pentatonic
          const pick = duskNotes[Math.floor(Math.random() * duskNotes.length)];
          this.playKalimbaNote(pick, 0.022 * lakePresence, this.lakesidePanner ?? this.focusFilter!);
        }
      }
    }
  }

  private playSoftMothWingBeat(): void {
    if (!this.ctx || !this.focusFilter || !this.noiseBuffer || this.muted || this.paused) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.playbackRate.value = 1.28 + Math.random() * 0.18;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 880 + Math.random() * 180;
    filter.Q.value = 2.1;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.022, now + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.095);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.focusFilter);
    src.start(now, Math.random() * 1.4, 0.11);
  }

  private playWheelWoodCreak(): void {
    if (!this.ctx || !this.wheelPanner || this.muted || this.paused) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = 'triangle';
    const baseF = 118 + Math.random() * 28 + this.sluiceBoost * 22;
    osc.frequency.setValueAtTime(baseF, now);
    osc.frequency.exponentialRampToValueAtTime(baseF * 0.82, now + 0.24);

    filter.type = 'bandpass';
    filter.frequency.value = 340;
    filter.Q.value = 3.2;

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.052, now + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.wheelPanner);
    osc.start(now);
    osc.stop(now + 0.28);
  }

  public playFootstep(
    surface: SurfaceType,
    brisk: boolean = false,
    character: CharacterId = 'boy'
  ): void {
    if (!this.ctx || !this.focusFilter || !this.noiseBuffer || this.muted || this.paused) return;

    if (character === 'moth') {
      this.playSoftMothWingBeat();
      return;
    }

    if (character === 'mouse') {
      this.playMousePaws(surface, brisk);
      return;
    }

    const now = this.ctx.currentTime;
    const volScale = brisk ? 1.15 : 0.88;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.playbackRate.value = 0.9 + Math.random() * 0.22;

    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    let freq = 620;
    let q = 1.4;
    let dur = 0.085;
    let amp = 0.08 * volScale;

    if (surface === 'cobble' || surface === 'stone') {
      freq = 1360 + Math.random() * 260;
      q = 2.6;
      dur = 0.058;
      amp = 0.092 * volScale;
    } else if (surface === 'wood') {
      freq = 360 + Math.random() * 80;
      q = 3.4;
      dur = 0.095;
      amp = 0.108 * volScale;
    } else if (surface === 'grass') {
      freq = 1850 + Math.random() * 320;
      q = 1.1;
      dur = 0.11;
      amp = 0.062 * volScale;
    } else if (surface === 'water') {
      freq = 1120 + Math.random() * 280;
      q = 1.8;
      dur = 0.125;
      amp = 0.085 * volScale;
    } else {
      freq = 580 + Math.random() * 130;
      q = 1.5;
      dur = 0.082;
      amp = 0.082 * volScale;
    }

    filter.type = 'bandpass';
    filter.frequency.value = freq;
    filter.Q.value = q;

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(amp, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.focusFilter);
    src.start(now, Math.random() * 1.5, dur + 0.03);

    if (surface === 'wood' || surface === 'cobble' || surface === 'stone') {
      const thud = this.ctx.createOscillator();
      const thudGain = this.ctx.createGain();
      thud.type = 'sine';
      thud.frequency.setValueAtTime(surface === 'wood' ? 132 : 198, now);
      thud.frequency.exponentialRampToValueAtTime(64, now + 0.055);
      thudGain.gain.setValueAtTime(0.044 * volScale, now);
      thudGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);
      thud.connect(thudGain);
      thudGain.connect(this.focusFilter);
      thud.start(now);
      thud.stop(now + 0.065);
    }
  }

  /**
   * Rapid tiny grass/pebble double-paw patter exclusive to `3 · Mouse` mode.
   */
  private playMousePaws(surface: SurfaceType, brisk: boolean): void {
    if (!this.ctx || !this.focusFilter || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const scale = brisk ? 1.12 : 0.85;

    for (let paw = 0; paw < 2; paw++) {
      const t0 = now + paw * (brisk ? 0.024 : 0.032);
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.playbackRate.value = 1.65 + Math.random() * 0.35;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value =
        surface === 'grass'
          ? 2650 + Math.random() * 450
          : surface === 'wood'
            ? 1420 + Math.random() * 240
            : 2150 + Math.random() * 380;
      filter.Q.value = 2.4;

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(0.038 * scale, t0 + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.036);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.focusFilter);
      src.start(t0, Math.random() * 1.6, 0.045);

      if (surface === 'cobble' || surface === 'stone' || surface === 'earth') {
        const pebble = this.ctx.createOscillator();
        const pGain = this.ctx.createGain();
        pebble.type = 'triangle';
        const pf = 1680 + Math.random() * 620;
        pebble.frequency.setValueAtTime(pf, t0);
        pebble.frequency.exponentialRampToValueAtTime(pf * 0.68, t0 + 0.022);
        pGain.gain.setValueAtTime(0.018 * scale, t0);
        pGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.025);
        pebble.connect(pGain);
        pGain.connect(this.focusFilter);
        pebble.start(t0);
        pebble.stop(t0 + 0.028);
      }
    }
  }

  public playPipMonocleChime(): void {
    if (!this.ctx || !this.focusFilter || this.muted || this.paused) return;
    this.playToneSequence([880, 1174.66], 0.075, 'sine', 0.036, 0.34);
  }

  public playLumiFlutter(): void {
    if (!this.ctx || !this.focusFilter || !this.noiseBuffer || this.muted || this.paused) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.playbackRate.value = 1.45;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1220;
    filter.Q.value = 2.0;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.035, now + 0.028);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.focusFilter);
    src.start(now, 0.2, 0.18);
  }

  public playSluiceLeverClunk(opening: boolean): void {
    if (!this.ctx || !this.focusFilter || this.muted || this.paused) return;
    const freqs = opening ? [168, 224, 336] : [290, 196, 142];
    const now = this.ctx.currentTime;
    freqs.forEach((f, idx) => {
      if (!this.ctx || !this.focusFilter) return;
      const t0 = now + idx * 0.062;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t0);
      osc.frequency.exponentialRampToValueAtTime(f * 0.62, t0 + 0.09);
      gain.gain.setValueAtTime(0.08, t0);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.11);
      osc.connect(gain);
      gain.connect(this.focusFilter);
      osc.start(t0);
      osc.stop(t0 + 0.12);
    });
  }

  public playGroundRippleTap(): void {
    if (!this.ctx || !this.focusFilter || this.muted || this.paused) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(523.25, now);
    osc.frequency.exponentialRampToValueAtTime(659.25, now + 0.12);
    gain.gain.setValueAtTime(0.028, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
    osc.connect(gain);
    gain.connect(this.focusFilter);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  /**
   * Exhaustive procedural synthesis for all 28 interactive 3D mechanism actions across Zones 1–5.
   */
  public playMechanismCue(cue: MechanismSoundId): void {
    if (!this.unlocked && !this.muted) this.unlock();
    if (!this.ctx || !this.focusFilter || this.muted || this.paused) return;

    const now = this.ctx.currentTime;

    switch (cue) {
      case 'sluice-lever': {
        this.sluiceBoost = this.sluiceBoost > 0.5 ? 0 : 1;
        this.playSluiceLeverClunk(this.sluiceBoost > 0.5);
        this.playFilteredNoiseBurst(680, 1.3, 0.28, 0.065);
        return;
      }

      case 'hearth-crackle': {
        this.playFilteredNoiseBurst(310, 0.9, 0.34, 0.07);
        for (let i = 0; i < 4; i++) {
          const delay = 0.03 + i * 0.065 + Math.random() * 0.025;
          this.playWoodKnock(1400 + Math.random() * 900, 0.028, 0.032, delay);
        }
        return;
      }

      case 'sign-knock': {
        this.playWoodKnock(215, 0.085, 0.075, 0);
        this.playWoodKnock(430, 0.055, 0.045, 0.035);
        return;
      }

      case 'moe-bellows': {
        // Deep leather furnace bellows breath + 4-hearth ember roar
        this.playSweptNoise(150, 620, 0.42, 0.095, 1.1);
        this.playToneSequence([146.83, 220.0], 0.09, 'triangle', 0.045, 0.32);
        return;
      }

      case 'moe-token-route': {
        // Top-2 Sparse MoE router chute tick + crystalline brass-token chime cascade
        this.playWoodKnock(920, 0.035, 0.04, 0);
        this.playToneSequence([587.33, 739.99, 880.0, 1174.66], 0.052, 'sine', 0.042, 0.28);
        return;
      }

      case 'moe-peft-swap': {
        // Crisp 24.3ms PEFT adapter plate slide + magnetic lock chime
        this.playSweptNoise(1800, 920, 0.09, 0.045, 2.8);
        this.playToneSequence([659.25, 987.77], 0.032, 'triangle', 0.048, 0.18);
        return;
      }

      case 'odyssey-reroute': {
        // Miniature wooden carriage track switch + route confirmation triad
        this.playWoodKnock(320, 0.05, 0.06, 0);
        this.playWoodKnock(480, 0.045, 0.05, 0.055);
        this.playToneSequence([523.25, 659.25, 783.99], 0.06, 'triangle', 0.036, 0.24);
        return;
      }

      case 'odyssey-stamp': {
        // Heavy Brass SHA-256 Approval Stamp impact + metallic ring
        const sub = this.ctx.createOscillator();
        const subGain = this.ctx.createGain();
        sub.type = 'sine';
        sub.frequency.setValueAtTime(118, now);
        sub.frequency.exponentialRampToValueAtTime(46, now + 0.14);
        subGain.gain.setValueAtTime(0.12, now);
        subGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
        sub.connect(subGain);
        subGain.connect(this.focusFilter);
        sub.start(now);
        sub.stop(now + 0.17);
        this.playBrassPartialCluster(1318.5, [1, 1.52, 2.38], 0.035, 0.42, 0.015);
        return;
      }

      case 'sentinel-false-alarm': {
        // Rattled coarse-box false alarm chime clatter
        this.playBrassPartialCluster(698.46, [1, 1.06, 1.41, 2.11], 0.045, 0.34, 0);
        this.playBrassPartialCluster(739.99, [1, 1.08, 1.73], 0.04, 0.32, 0.09);
        return;
      }

      case 'sentinel-ccd-clear': {
        // Pure resonant brass safety wind-chimes for exact 2D Limb-Segment CCD
        const chimeNotes = [659.25, 987.77, 1318.51, 1661.22]; // E5 B5 E6 G#6
        chimeNotes.forEach((f, idx) => {
          this.playBrassPartialCluster(f, [1, 2.0, 2.75], 0.028, 0.65, idx * 0.065);
        });
        return;
      }

      case 'traffic-jam': {
        // Tumbling pebbles piling up in 55m blindspot sluice
        const intervals = [0, 0.045, 0.085, 0.13, 0.19, 0.27];
        intervals.forEach((dtOffset, i) => {
          this.playWoodKnock(980 - i * 95, 0.042, 0.048, dtOffset);
        });
        return;
      }

      case 'traffic-green-wave': {
        // Water & pebble sluice rush clearing worst-road queue (-10.7% P95)
        this.playSweptNoise(480, 1450, 0.48, 0.085, 1.4);
        const waveNotes = [440, 554.37, 659.25, 880];
        waveNotes.forEach((f, i) => {
          this.playWoodKnock(1100 + i * 160, 0.035, 0.034, 0.04 + i * 0.055);
          this.playToneAt(f, now + 0.05 + i * 0.06, 'sine', 0.028, 0.24);
        });
        return;
      }

      case 'traffic-quantum-null': {
        // Brief phase shimmer settling onto steady, equal classical wooden parity ticks
        this.playSweptNoise(1600, 620, 0.18, 0.035, 3.0);
        this.playWoodKnock(440, 0.06, 0.065, 0.16);
        this.playWoodKnock(440, 0.06, 0.065, 0.32);
        return;
      }

      case 'geosmin-scale-tip': {
        // Delicate Two-Pan Brass Apothecary Scale clink & chain settle
        this.playBrassPartialCluster(2349.32, [1, 1.48, 2.19], 0.034, 0.46, 0);
        this.playBrassPartialCluster(1760.0, [1, 1.5], 0.024, 0.38, 0.11);
        return;
      }

      case 'geosmin-safety-latch': {
        // Explicit UNABLE_TO_ASSESS wooden safety shield drop-latch
        this.playWoodKnock(164, 0.11, 0.095, 0);
        this.playBrassPartialCluster(587.33, [1, 1.5], 0.036, 0.26, 0.055);
        return;
      }

      case 'ocean-winch-dive': {
        // 15-Depth Brass Winch pawl clicks + submerging water bubble filter
        for (let i = 0; i < 5; i++) {
          this.playWoodKnock(1250 + i * 70, 0.028, 0.04, i * 0.052);
        }
        this.playSweptNoise(1150, 260, 0.44, 0.065, 2.2);
        return;
      }

      case 'ocean-sonar-ping': {
        // Deep underwater OceanXAI ARGO sonar ping + decaying depth echoes
        const echoes = [
          { delay: 0, gain: 0.068 },
          { delay: 0.26, gain: 0.026 },
          { delay: 0.54, gain: 0.011 },
        ];
        echoes.forEach(({ delay, gain }) => {
          this.playToneAt(1046.5, now + delay, 'sine', gain, 0.42);
          this.playToneAt(523.25, now + delay + 0.01, 'sine', gain * 0.55, 0.48);
        });
        return;
      }

      case 'loom-tangle': {
        // Chaotic Karplus-Strong plucked loom threads snarling when all 5 chutes dump at once
        const snarlFreqs = [146.83, 155.56, 207.65, 220.0, 233.08];
        snarlFreqs.forEach((f, idx) => {
          this.playKarplusStrongPluck(f, 0.65, 0.986, 0.85, 0.86, 0.062, idx * 0.028);
        });
        this.playWoodKnock(240, 0.07, 0.06, 0.08);
        return;
      }

      case 'loom-verified-chord': {
        // Warm resonant D-major add9 Karplus-Strong woven chord (one verified gate at a time)
        const chordFreqs = [146.83, 220.0, 293.66, 329.63, 369.99, 440.0]; // D3 A3 D4 E4 F#4 A4
        chordFreqs.forEach((f, idx) => {
          this.playKarplusStrongPluck(f, 1.35, 0.994, 0.38, 1.0, 0.058, idx * 0.058);
        });
        return;
      }

      case 'gate-gear-slip': {
        // Lone gear tooth slip & metallic stall
        this.playWoodKnock(140, 0.09, 0.075, 0);
        this.playSweptNoise(980, 320, 0.22, 0.055, 3.4);
        return;
      }

      case 'gate-trio-open': {
        // Builder + Critic + Verifier 3-gear interlock + heavy oak gate swing
        this.playWoodKnock(260, 0.055, 0.06, 0);
        this.playWoodKnock(330, 0.055, 0.06, 0.09);
        this.playWoodKnock(415, 0.055, 0.065, 0.18);
        this.playToneSequence([293.66, 440.0, 587.33], 0.08, 'triangle', 0.045, 0.55);
        return;
      }

      case 'orrery-spin': {
        // High Cliff Brass Stargazer Orrery spinning harmonics
        this.playToneSequence([659.25, 987.77, 1318.51, 1479.98], 0.07, 'sine', 0.032, 0.52);
        return;
      }

      case 'truss-load-test': {
        // PatchPath wooden truss test-weight drop & taut timber hold
        this.playWoodKnock(148, 0.12, 0.095, 0);
        this.playKarplusStrongPluck(196.0, 0.55, 0.988, 0.32, 1.02, 0.05, 0.04);
        return;
      }

      case 'polyhedra-spin': {
        // Sri Chaitanya geometric brass polyhedra & globe spin
        this.playToneSequence([392.0, 587.33, 783.99], 0.062, 'triangle', 0.034, 0.32);
        return;
      }

      case 'school-bell-ring': {
        // Jeevadan High School courtyard cast-brass bell (double clapper strike + warm 2.1s ring)
        this.playBrassPartialCluster(739.99, [1, 1.5, 2.0, 2.74, 3.41], 0.052, 1.85, 0);
        this.playBrassPartialCluster(739.99, [1, 1.5, 2.0, 2.74], 0.034, 1.65, 0.24);
        return;
      }

      case 'lakeside-lantern': {
        // Pastel Lakeside lantern warm glow + 5-note kalimba dusk shimmer
        this.playFilteredNoiseBurst(520, 1.2, 0.22, 0.04);
        const kalimbaChord = [349.23, 440.0, 523.25, 659.25, 783.99]; // F4 A4 C5 E5 G5
        kalimbaChord.forEach((f, idx) => {
          this.playKalimbaNote(f, 0.038, this.focusFilter!, idx * 0.068);
        });
        return;
      }

      case 'postbox-chime': {
        // Brass postbox latch + warm two-note lakeside invitation bell + kalimba sparkle
        this.playWoodKnock(640, 0.04, 0.045, 0);
        this.playKalimbaNote(523.25, 0.046, this.focusFilter!, 0.04);
        this.playKalimbaNote(783.99, 0.048, this.focusFilter!, 0.13);
        this.playKalimbaNote(1046.5, 0.034, this.focusFilter!, 0.22);
        return;
      }

      case 'relay-key-pass': {
        // Pass-the-Key Relay brass lantern handoff shimmer
        this.playToneSequence([587.33, 880.0, 1174.66, 1479.98], 0.06, 'sine', 0.038, 0.42);
        return;
      }

      case 'mouse-door-squeak': {
        // Tiny 0.45m arched oak mouse-door hinge chirp + scamper paws
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(940, now);
        osc.frequency.exponentialRampToValueAtTime(1340, now + 0.065);
        osc.frequency.exponentialRampToValueAtTime(880, now + 0.13);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(0.03, now + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
        osc.connect(gain);
        gain.connect(this.focusFilter);
        osc.start(now);
        osc.stop(now + 0.15);
        this.playMousePaws('wood', true);
        return;
      }

      default: {
        const _exhaustive: never = cue;
        void _exhaustive;
      }
    }
  }

  private playKarplusStrongPluck(
    freq: number,
    durationSec: number,
    damping: number,
    noisyAttack: number,
    endBendRatio: number,
    peakGain: number,
    delaySec: number
  ): void {
    if (!this.ctx || !this.focusFilter) return;
    const t0 = this.ctx.currentTime + delaySec;
    const buf = this.createKarplusStrongBuffer(this.ctx, freq, durationSec, damping, noisyAttack);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.setValueAtTime(1.0, t0);
    if (Math.abs(endBendRatio - 1.0) > 0.005) {
      src.playbackRate.exponentialRampToValueAtTime(endBendRatio, t0 + 0.24);
    }

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(peakGain, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + durationSec);

    src.connect(gain);
    gain.connect(this.focusFilter);
    src.start(t0);
  }

  private playKalimbaNote(
    freq: number,
    peakGain: number,
    destination: AudioNode,
    delaySec: number = 0
  ): void {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + delaySec;

    // Warm resonant wooden-box fundamental
    const fund = this.ctx.createOscillator();
    const fundGain = this.ctx.createGain();
    fund.type = 'sine';
    fund.frequency.setValueAtTime(freq, t0);
    fundGain.gain.setValueAtTime(0.0001, t0);
    fundGain.gain.linearRampToValueAtTime(peakGain, t0 + 0.008);
    fundGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.05);
    fund.connect(fundGain);
    fundGain.connect(destination);
    fund.start(t0);
    fund.stop(t0 + 1.08);

    // Delicate metallic tine attack overtone (~2.96x)
    const tine = this.ctx.createOscillator();
    const tineGain = this.ctx.createGain();
    tine.type = 'sine';
    tine.frequency.setValueAtTime(freq * 2.96, t0);
    tineGain.gain.setValueAtTime(peakGain * 0.36, t0);
    tineGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.045);
    tine.connect(tineGain);
    tineGain.connect(destination);
    tine.start(t0);
    tine.stop(t0 + 0.05);
  }

  private playBrassPartialCluster(
    baseFreq: number,
    ratios: readonly number[],
    peakGain: number,
    decaySec: number,
    delaySec: number
  ): void {
    if (!this.ctx || !this.focusFilter) return;
    const t0 = this.ctx.currentTime + delaySec;
    ratios.forEach((ratio, idx) => {
      if (!this.ctx || !this.focusFilter) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(baseFreq * ratio, t0);
      const partialAmp = peakGain / (1 + idx * 0.85);
      const partialDecay = decaySec / (1 + idx * 0.35);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(partialAmp, t0 + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + partialDecay);
      osc.connect(gain);
      gain.connect(this.focusFilter);
      osc.start(t0);
      osc.stop(t0 + partialDecay + 0.02);
    });
  }

  private playWoodKnock(
    freq: number,
    durSec: number,
    peakGain: number,
    delaySec: number
  ): void {
    if (!this.ctx || !this.focusFilter) return;
    const t0 = this.ctx.currentTime + delaySec;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, t0);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.58, t0 + durSec);
    gain.gain.setValueAtTime(peakGain, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + durSec + 0.015);
    osc.connect(gain);
    gain.connect(this.focusFilter);
    osc.start(t0);
    osc.stop(t0 + durSec + 0.02);
  }

  private playFilteredNoiseBurst(
    freq: number,
    q: number,
    durSec: number,
    peakGain: number
  ): void {
    if (!this.ctx || !this.focusFilter || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.playbackRate.value = 0.95 + Math.random() * 0.15;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    filter.Q.value = q;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peakGain, now + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durSec);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.focusFilter);
    src.start(now, Math.random() * 1.2, durSec + 0.03);
  }

  private playSweptNoise(
    startFreq: number,
    endFreq: number,
    durSec: number,
    peakGain: number,
    q: number
  ): void {
    if (!this.ctx || !this.focusFilter || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = q;
    filter.frequency.setValueAtTime(startFreq, now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(60, endFreq), now + durSec);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peakGain, now + Math.min(0.06, durSec * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durSec);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.focusFilter);
    src.start(now, Math.random() * 1.0, durSec + 0.03);
  }

  private playToneSequence(
    freqs: readonly number[],
    stepSec: number,
    wave: OscillatorType,
    peakGain: number,
    decaySec: number
  ): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    freqs.forEach((f, idx) => {
      this.playToneAt(f, now + idx * stepSec, wave, peakGain, decaySec);
    });
  }

  private playToneAt(
    freq: number,
    t0: number,
    wave: OscillatorType,
    peakGain: number,
    decaySec: number
  ): void {
    if (!this.ctx || !this.focusFilter) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(freq, t0);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(peakGain, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + decaySec);
    osc.connect(gain);
    gain.connect(this.focusFilter);
    osc.start(t0);
    osc.stop(t0 + decaySec + 0.02);
  }
}
