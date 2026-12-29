import type {
  ActiveMechanismUIState,
  CharacterDescriptor,
  CharacterId,
  FastTravelTarget,
  LandmarkId,
  MechanismActionPill,
  MechanismSpecsDrawerData,
  ZoneId,
} from '../world/contracts';

export interface VerifiedProjectEntry {
  id: 'mediaforge' | 'odyssey' | 'sentinel' | 'traffic-psa' | 'geosmin' | 'oceanxai';
  number: string;
  title: string;
  codename: string;
  valleyMechanism: string;
  domain: string;
  defaultWhisper: string;
  verifiedSummary: string;
  honestLimitations: string;
  githubUrl: string;
  tags: readonly string[];
  defaultActions: ReadonlyArray<MechanismActionPill>;
}

export interface EducationMilestone {
  id: 'vnr-vjiet' | 'sri-chaitanya' | 'jeevadan-school';
  orderLabel: string;
  institution: string;
  location: string;
  program: string;
  periodLabel?: string;
  pavilionFeature: string;
  defaultWhisper: string;
  verifiedNote: string;
  defaultActions: ReadonlyArray<MechanismActionPill>;
}

export interface CuriosityContraption {
  id: 'willow-loom' | 'stone-gate' | 'mouse-backstage' | 'stargazer-orrery';
  eyebrow: string;
  title: string;
  observationPrinciple: string;
  defaultWhisper: string;
  honestNote: string;
  requiresMothFlight?: boolean;
  hasMouseDoor?: boolean;
  defaultActions: ReadonlyArray<MechanismActionPill>;
}

export const CREATOR_PROFILE = {
  name: 'Nithish',
  fullName: 'Nithish Kumar Jorrigala',
  regionBanner: 'LOVE · THE WINDING VILLAGE',
  role: 'B.Tech CSE (Data Science) · 2nd Year, 2nd Sem',
  institution: 'VNR VJIET, Hyderabad',
  location: 'Hyderabad, India',
  focus:
    'Building inspectable AI/ML systems from first principles — pairing exact geometry, spatiotemporal holdout discipline, and bounded deterministic guardrails with honest evaluation.',
  githubUrl: 'https://github.com/nithish-1024',
  githubDisplay: 'github.com/nithish-1024',
  linkedinUrl: 'https://www.linkedin.com/in/nithish-jorrigala-3611a9367/',
  linkedinDisplay: 'linkedin.com/in/nithish-jorrigala-3611a9367',
  welcomeTagline:
    'A walkable watercolor valley of living 3D mechanisms, three perspectives of thought, and candid engineering craft.',
  connectWhisper:
    'Lanterns warm the dusk stone bridge — drop a note or explore verified repositories and profile links.',
  connectLinks: [
    {
      label: 'GitHub',
      value: 'github.com/nithish-1024',
      href: 'https://github.com/nithish-1024',
    },
    {
      label: 'LinkedIn',
      value: 'linkedin.com/in/nithish-jorrigala-3611a9367',
      href: 'https://www.linkedin.com/in/nithish-jorrigala-3611a9367/',
    },
    {
      label: 'Campus & Base',
      value: 'VNR VJIET · B.Tech CSE (Data Science), 2nd Yr 2nd Sem · Hyderabad',
    },
  ],
} as const;

export const CHARACTER_ROSTER: Record<CharacterId, CharacterDescriptor> = {
  boy: {
    id: 'boy',
    keyShortcut: '1',
    name: 'Nithish · The Builder',
    shortName: 'Boy',
    mindAspect: 'Builder · Grounded Craft',
    modeBadge: 'Walk',
    controlHint: 'WASD walk · Shift trot · E test mechanisms · 1/2/3 switch',
    homePerch: [0.0, 0.0, 8.0],
  },
  moth: {
    id: 'moth',
    keyShortcut: '2',
    name: 'Lumi · Lantern Moth',
    shortName: 'Moth',
    mindAspect: 'Dreamer · Aerial Horizon',
    modeBadge: 'Fly (Space/Shift)',
    controlHint: 'WASD glide · Space/R ascend · Shift/C swoop · Land on roofs & Stargazer Cliff',
    homePerch: [5.4, 1.8, -93.5],
  },
  mouse: {
    id: 'mouse',
    keyShortcut: '3',
    name: 'Pip · Curious Mouse',
    shortName: 'Mouse',
    mindAspect: 'Detective · Edge-Case Hunter',
    modeBadge: 'Tiny View (0.35m)',
    controlHint: 'WASD scurry · Shift dart · Slip through 0.45m mouse-doors under workshops & bridge pier',
    homePerch: [-4.8, 0.0, -36.5],
  },
};

export const FAST_TRAVEL_TARGETS: Record<ZoneId, FastTravelTarget> = {
  love: {
    id: 'love',
    label: 'LOVE · The Winding Village',
    navLabel: 'Village',
    subtitle: 'Carved Trailhead Signboard, Open Hearth Bakery & Oak Waterwheel',
    zRange: [14, -26],
    arrivalPos: [0.0, 0.0, 8.0],
    arrivalYaw: Math.PI,
    recommendedCharacter: 'boy',
  },
  creation: {
    id: 'creation',
    label: 'CREATION · Six Living Workshops',
    navLabel: 'Projects',
    subtitle: 'MediaForge MoE, Odyssey, Sentinel, Traffic PSA, Geosmin & OceanXAI',
    zRange: [-28, -88],
    arrivalPos: [0.0, 0.0, -31.0],
    arrivalYaw: Math.PI,
    recommendedCharacter: 'boy',
  },
  curiosity: {
    id: 'curiosity',
    label: 'CURIOSITY · The Pattern Garden',
    navLabel: 'Curiosity',
    subtitle: 'Willow Water-Loom, Three-Gear Gate, Mouse Backstage & Stargazer Cliff',
    zRange: [-90, -118],
    arrivalPos: [1.5, 0.0, -91.5],
    arrivalYaw: Math.PI,
    recommendedCharacter: 'moth',
  },
  education: {
    id: 'education',
    label: 'EDUCATION · Scholar’s Terrace',
    navLabel: 'Study',
    subtitle: 'VNR VJIET (CSE-DS 2nd Yr 2nd Sem + PatchPath), Sri Chaitanya & Jeevadan',
    zRange: [-120, -144],
    arrivalPos: [0.0, 0.0, -121.0],
    arrivalYaw: Math.PI,
    recommendedCharacter: 'boy',
  },
  connect: {
    id: 'connect',
    label: 'CONNECT · Pastel Dusk Lakeside',
    navLabel: 'Connect',
    subtitle: 'Arched Stone Bridge, Pier Mouse-Door, Rowboats & Lantern Postbox',
    zRange: [-146, -168],
    arrivalPos: [0.0, 0.0, -148.0],
    arrivalYaw: Math.PI,
    recommendedCharacter: 'boy',
  },
};

export const ZONE_NAVIGATION_ORDER: readonly ZoneId[] = [
  'creation',
  'curiosity',
  'education',
  'connect',
] as const;

/**
 * Zone 2 (`Z = -28 .. -88`): All 6 Verified Interactive 3D Workshops — ZERO fabricated telemetry.
 */
export const VERIFIED_PROJECTS: readonly VerifiedProjectEntry[] = [
  {
    id: 'mediaforge',
    number: '01',
    title: 'MediaForge',
    codename: 'ForgeLab + ForgeCore · Sparse MoE & 6GB VRAM Systems',
    valleyMechanism: 'Four-Furnace Top-2 MoE Foundry & Overhead Router Chute',
    domain: 'Efficient LLM Systems, Sparse MoE Routing & Structured FFN Slicing',
    defaultWhisper:
      'Four expert hearths hum at 6GB VRAM — route a batch through the Top-2 chute (Load CV 0.022) or hot-swap PEFT adapter plates.',
    verifiedSummary:
      'Built across ForgeLab + ForgeCore on an RTX 3050 6GB (cuda:0) with 21 SQLite-tracked runs and 15/15 passing tests: Top-2-of-4 Sparse MoE (Load CV 0.022) beat active-matched dense (255.76 vs 271.74 PPL), PEFT adapters hot-swapped in 24.32ms, structured FFN slicing (3072 -> 2432/2176) cut real VRAM unlike dense zero-masking (0 MB saved), and Qwen3-1.7B (FL-001) QLoRA reached 16.35 PPL within 3813 MB VRAM.',
    honestLimitations:
      'Single-GPU (RTX 3050 6GB) local systems benchmark suite; small-scale scratch MoE perplexity comparisons validate routing/slicing mechanics rather than frontier-scale pretraining.',
    githubUrl: 'https://github.com/nithish-1024',
    tags: ['Top-2 Sparse MoE', 'RTX 3050 6GB', '24.32ms PEFT Swap', 'Structured FFN Slicing', 'Qwen3-1.7B QLoRA'],
    defaultActions: [
      { id: 'route-tokens', shortcutKey: '1', label: 'Route Top-2 Token Batch', active: true, soundCue: 'moe-token-route' },
      { id: 'toggle-balance', shortcutKey: '2', label: 'Toggle Balanced (CV 0.022) / Collapsed', soundCue: 'moe-bellows' },
      { id: 'swap-peft', shortcutKey: '3', label: 'Hot-Swap PEFT Plate (24.3ms)', soundCue: 'moe-peft-swap' },
    ],
  },
  {
    id: 'odyssey',
    number: '02',
    title: 'Odyssey',
    codename: 'Sprint + Voyage_TBO · Deterministic Travel Copilot & Disruption Desk',
    valleyMechanism: 'Five-City Carved Relief Map, Storm Reroute & Brass Approval Stamp',
    domain: 'Constrained Agent Workflows, Deterministic Math & Human-Gated State',
    defaultWhisper:
      'Miniature wooden carriages trace 5 Indian cities — trigger a storm transfer delay or drop the SHA-256 brass approval stamp.',
    verifiedSummary:
      'Pairs multilingual/structured trip intake with 100% deterministic INR/km schedule math, conditional accessibility filtering, SQLite state machines rehearsing EC-01–EC-10 delayed-transfer disruption recovery and idempotent retries, and an explicit SHA-256 human approval gate while confining optional local Qwen strictly to grounded draft ranking.',
    honestLimitations:
      'Operates strictly on synthetic India/SYN-07 benchmark catalogs and simulated supplier disruptions; zero live airline, GDS, hotel, or payment gateway connections.',
    githubUrl: 'https://github.com/nithish-1024',
    tags: ['Deterministic INR/km', 'EC-01..EC-10 Recovery', 'SHA-256 Approval Gate', 'SQLite State'],
    defaultActions: [
      { id: 'trigger-storm', shortcutKey: '1', label: 'Trigger Storm Transfer Delay', soundCue: 'odyssey-reroute' },
      { id: 'stamp-approval', shortcutKey: '2', label: 'Drop SHA-256 Brass Stamp', soundCue: 'odyssey-stamp' },
      { id: 'toggle-access', shortcutKey: '3', label: 'Toggle Step-Free Route Filter', soundCue: 'sign-knock' },
    ],
  },
  {
    id: 'sentinel',
    number: '03',
    title: 'Sentinel',
    codename: 'SentinelRT (Orbit) · Articulated Pose Safety Geometry',
    valleyMechanism: 'Woven Willow & Brass Pose-Chime Safety Archway',
    domain: 'Real-Time Computer Vision & 2D Segment-Polygon Collision Geometry',
    defaultWhisper:
      'Swing the wooden mannequin arm near the floor boundary — compare noisy coarse-box false alarms against exact 2D limb-segment CCD.',
    verifiedSummary:
      'Combines 17 body keypoints (YOLOv8-Pose) and 21 hand joints (MediaPipe) with exact 2D line-segment-to-polygon Continuous Collision Detection (CCD), 350ms velocity lookahead, REBA spine-angle checks, and a 3x3 Bird’s-Eye-View ground homography stabilized by an 8-frame dwell filter.',
    honestLimitations:
      'Built and tested as an interactive local webcam/OpenCV & FastAPI prototype; not independently certified against industrial IR light curtains or heavy multi-worker factory occlusion.',
    githubUrl: 'https://github.com/nithish-1024',
    tags: ['YOLOv8-Pose', 'MediaPipe 21-Joint', '2D Segment CCD', 'BEV Homography'],
    defaultActions: [
      { id: 'swing-limb', shortcutKey: '1', label: 'Swing Mannequin Reach', soundCue: 'sentinel-ccd-clear' },
      { id: 'toggle-ccd', shortcutKey: '2', label: 'Switch Coarse Box / Limb CCD', active: true, soundCue: 'sentinel-false-alarm' },
      { id: 'toggle-bev', shortcutKey: '3', label: 'Show BEV Floor Polygon', soundCue: 'sign-knock' },
    ],
  },
  {
    id: 'traffic-psa',
    number: '04',
    title: 'Traffic PSA',
    codename: 'Partial-Observability Signal Control & Tail-Wait Fairness',
    valleyMechanism: 'Four-Channel Stream Sluice & Rolling Pebble Queue Dispatcher',
    domain: 'SUMO Traffic Control Simulation & Honest Null Quantum Results',
    defaultWhisper:
      'Pebbles queue along four stream approaches — test the 55m camera blindspot vs 25% upstream probe feedback (-10.7% worst-road P95).',
    verifiedSummary:
      'Evaluated across 320 synthetic SUMO (1.29.0) runs: adding 25% upstream probes + end-of-green residual queue feedback cut worst-road P95 wait by -10.7% (-20.34s) and mean wait by -1.1% while candidly documenting a +6.13s main-road P95 tradeoff and an honest null quantum result where lightweight classical controllers matched or beat VQC/QAOA/QAE/quantum kernels.',
    honestLimitations:
      'Strictly synthetic SUMO simulation research — not deployed on physical Hyderabad signal controllers, zero QPU hardware runs, and zero claimed quantum advantage.',
    githubUrl: 'https://github.com/nithish-1024',
    tags: ['320 SUMO Runs', '-10.7% Worst P95', '+6.13s Tradeoff', 'Honest Null Quantum Result'],
    defaultActions: [
      { id: 'blindspot-55m', shortcutKey: '1', label: '55m Camera Blindspot Mode', soundCue: 'traffic-jam' },
      { id: 'upstream-probes', shortcutKey: '2', label: '25% Upstream Probe Feedback', active: true, soundCue: 'traffic-green-wave' },
      { id: 'quantum-compare', shortcutKey: '3', label: 'Compare Quantum vs Classical Gate', soundCue: 'traffic-quantum-null' },
    ],
  },
  {
    id: 'geosmin',
    number: '05',
    title: 'Geosmin',
    codename: 'Hackathrone · Deterministic Medication Safety & Guardrails',
    valleyMechanism: 'Two-Pan Brass Apothecary Scale & Wooden Safety Latch',
    domain: 'Deterministic Clinical Rule Verification & Abstention Guardrails',
    defaultWhisper:
      'Weigh a prescription vial on the brass scale — see how missing renal/allergy context drops the explicit UNABLE_TO_ASSESS safety shield.',
    verifiedSummary:
      'Deterministic medication interaction and contraindication verifier evaluated across 20 synthetic clinical scenarios, prioritizing hard UNABLE_TO_ASSESS abstention guardrails whenever critical patient history or lab inputs are missing rather than guessing.',
    honestLimitations:
      'Evaluated on 20 curated synthetic medication scenarios; an engineering safety-architecture prototype, never a clinical or medical prescribing device.',
    githubUrl: 'https://github.com/nithish-1024',
    tags: ['Deterministic Safety', 'UNABLE_TO_ASSESS Guardrail', '20 Synthetic Scenarios'],
    defaultActions: [
      { id: 'weigh-complete', shortcutKey: '1', label: 'Weigh Verified Regimen', soundCue: 'geosmin-scale-tip' },
      { id: 'test-missing-labs', shortcutKey: '2', label: 'Test Missing History (Safety Hold)', soundCue: 'geosmin-safety-latch' },
      { id: 'reset-scale', shortcutKey: '3', label: 'Re-Zero Brass Scale', soundCue: 'sign-knock' },
    ],
  },
  {
    id: 'oceanxai',
    number: '06',
    title: 'OceanXAI',
    codename: 'OceanEmbed · 15-Depth Subsurface Thermocline Reconstruction',
    valleyMechanism: 'Deep-Stream Glass Diving Buoy & 15-Depth Brass Winch',
    domain: 'Scientific ML, Satellite-to-Subsurface Inference & ARGO Holdouts',
    defaultWhisper:
      'Turn the brass winch to lower the glass sounding buoy through 15 glowing thermocline depth rings (7 surface satellite fields -> 15 depths).',
    verifiedSummary:
      'Reconstructs subsurface ocean temperature profiles across 15 depth horizons from 7 daily satellite surface fields (SST, SSH, wind, salinity, fluxes), enforcing strict spatial-temporal holdouts against in-situ ARGO float profiles and benchmarking against strong Ridge and climatology baselines.',
    honestLimitations:
      'Collaborative team research project; reported baseline vs sequence audit metrics (MAE 0.8337, RMSE 1.2578, R² 0.9729 on Ridge) require clean artifact reconciliation and fresh held-out reruns.',
    githubUrl: 'https://github.com/nithish-1024',
    tags: ['15 Depth Horizons', '7 Satellite Fields', 'ARGO Spatiotemporal Holdouts', 'Baseline Discipline'],
    defaultActions: [
      { id: 'winch-dive', shortcutKey: '1', label: 'Crank 15-Depth Winch', active: true, soundCue: 'ocean-winch-dive' },
      { id: 'toggle-holdout', shortcutKey: '2', label: 'Toggle Random Split vs ARGO Holdout', soundCue: 'ocean-sonar-ping' },
      { id: 'surface-buoy', shortcutKey: '3', label: 'Reel Buoy to Surface', soundCue: 'sluice-lever' },
    ],
  },
] as const;

/** Backwards-compatible export alias */
export const FLAGSHIP_PROJECTS = VERIFIED_PROJECTS;

/**
 * Zone 3 (`Z = -90 .. -118`): Radha's 5 Observations embodied as tactile physical play (ZERO essay cards!).
 */
export const CURIOSITY_CONTRAPTIONS: readonly CuriosityContraption[] = [
  {
    id: 'willow-loom',
    eyebrow: 'Curiosity · Pattern Garden',
    title: 'Weeping-Willow Water-Loom',
    observationPrinciple: 'Impatience tangles; one verified gate at a time weaves cleanly.',
    defaultWhisper:
      'Coral, mustard, and teal threads stretch across the stream — dump all 5 pebble chutes at once to watch impatience snarl, or verify one gate at a time.',
    honestNote:
      'Opening five unverified changes at once hides which assumption broke; stepping gate-by-gate turns stream energy into a clean woven bridge runner.',
    hasMouseDoor: true,
    defaultActions: [
      { id: 'all-five-chutes', shortcutKey: '1', label: 'Dump All 5 Chutes (Impatience Snarl)', soundCue: 'loom-tangle' },
      { id: 'verified-step', shortcutKey: '2', label: 'One Tested Gate At A Time', active: true, soundCue: 'loom-verified-chord' },
    ],
  },
  {
    id: 'stone-gate',
    eyebrow: 'Curiosity · Threshold Arch',
    title: 'Three-Gear Stone Arch & Open Footpath',
    observationPrinciple: 'Specialist + Blind Critic + Verifier mesh where a lone gear stalls.',
    defaultWhisper:
      'Drive a lone default gear to see it slip under load, or engage the Specialist + Blind Critic + Verifier trio to swing the oak doors wide.',
    honestNote:
      'A sunlit wildflower footpath stays permanently open beside the arch — rigorous verification is an invitation, never an artificial paywall.',
    defaultActions: [
      { id: 'single-gear', shortcutKey: '1', label: 'Drive Single Default Gear (Stall)', soundCue: 'gate-gear-slip' },
      { id: 'trio-gears', shortcutKey: '2', label: 'Engage Builder + Critic + Verifier Trio', active: true, soundCue: 'gate-trio-open' },
    ],
  },
  {
    id: 'mouse-backstage',
    eyebrow: 'Curiosity · 0.35m Mouse Perspective',
    title: 'Foundation Mouse-Door & Backstage Tunnels',
    observationPrinciple: 'Inspect broken assumptions underneath the polished floorboards.',
    defaultWhisper:
      'Switch to Pip (3 · Mouse) to scurry through 0.45m foundation arches where discarded prototypes, zero-masking myths, and edge cases live.',
    honestNote:
      'Every workshop hides a tiny lit clue room underneath showing what failed first — because honest engineering keeps its negative results visible.',
    hasMouseDoor: true,
    defaultActions: [
      { id: 'switch-mouse-here', shortcutKey: '1', label: 'Switch to Mouse (0.35m View)', soundCue: 'mouse-door-squeak' },
      { id: 'lantern-clue', shortcutKey: '2', label: 'Warm Backstage Clue Lantern', soundCue: 'lakeside-lantern' },
    ],
  },
  {
    id: 'stargazer-orrery',
    eyebrow: 'Curiosity · High Cliff Perch (y = +9.5m)',
    title: 'Cliffside Brass Stargazer Orrery',
    observationPrinciple: 'Long-horizon exploration (Argon 4 & PathPilot) from aerial perspective.',
    defaultWhisper:
      'Reachable on Lumi’s moth wings (2 · Moth, Space to ascend) — spin the nested brass rings charting Argon 4 and PathPilot horizons.',
    honestNote:
      'Early-stage exploratory horizons (Argon 4 & PathPilot) sit high on the open cliff as living questions rather than finished claims.',
    requiresMothFlight: true,
    defaultActions: [
      { id: 'spin-argon', shortcutKey: '1', label: 'Spin Argon 4 Brass Ring', active: true, soundCue: 'orrery-spin' },
      { id: 'align-pathpilot', shortcutKey: '2', label: 'Align PathPilot Sightline', soundCue: 'orrery-spin' },
    ],
  },
] as const;

/**
 * Zone 4 (`Z = -120 .. -144`): Scholar's Terrace AFTER Work & Thinking, ordered Present -> Foundations.
 */
export const EDUCATION_MILESTONES: readonly EducationMilestone[] = [
  {
    id: 'vnr-vjiet',
    orderLabel: '01 · Present Undergraduate Study',
    institution: 'VNR VJIET, Hyderabad',
    location: 'Bachupally, Hyderabad',
    program: 'B.Tech in Computer Science & Engineering (Data Science)',
    periodLabel: 'Present · 2nd Year, 2nd Semester',
    pavilionFeature: 'Interactive PatchPath Universal Wooden Truss & Circuit Bench',
    defaultWhisper:
      'VNR VJIET · B.Tech CSE (Data Science), 2nd Year 2nd Sem — drop the test weight on the PatchPath Universal truss or pulse the circuit breadboard.',
    verifiedNote:
      'Current 2nd-year, 2nd-semester undergraduate home where systems courses meet hands-on cross-domain tinkering like PatchPath Universal.',
    defaultActions: [
      { id: 'test-patchpath-truss', shortcutKey: '1', label: 'Load-Test PatchPath Truss', active: true, soundCue: 'truss-load-test' },
      { id: 'pulse-circuit-bench', shortcutKey: '2', label: 'Pulse Breadboard Trace', soundCue: 'moe-peft-swap' },
    ],
  },
  {
    id: 'sri-chaitanya',
    orderLabel: '02 · Intermediate Foundations',
    institution: 'Sri Chaitanya Mihira Bhavan, Miyapur',
    location: 'Miyapur, Hyderabad',
    program: 'Intermediate (MPC — Mathematics, Physics & Chemistry)',
    periodLabel: 'Intermediate · Miyapur',
    pavilionFeature: 'Spinning Brass Polyhedra & Equilibrium Math Balance',
    defaultWhisper:
      'Sri Chaitanya Mihira Bhavan, Miyapur — spin the brass icosahedron and balance the counterweight beam where geometric intuition took root.',
    verifiedNote:
      'Intensive mathematics, mechanics, and linear-algebra foundations in Miyapur that shaped a habit of checking equations by geometry.',
    defaultActions: [
      { id: 'spin-polyhedra', shortcutKey: '1', label: 'Spin Brass Polyhedra', active: true, soundCue: 'polyhedra-spin' },
      { id: 'balance-beam', shortcutKey: '2', label: 'Equilibrate Math Beam', soundCue: 'geosmin-scale-tip' },
    ],
  },
  {
    id: 'jeevadan-school',
    orderLabel: '03 · Early Schooling Roots',
    institution: 'Jeevadan High School, Kamareddy',
    location: 'Kamareddy, Telangana',
    program: 'High School Foundations',
    periodLabel: 'Schooling · Kamareddy',
    pavilionFeature: 'Ringable Courtyard Brass School Bell & Spinning Globe',
    defaultWhisper:
      'Jeevadan High School, Kamareddy — pull the braided rope to ring the courtyard brass bell or spin the painted wooden globe.',
    verifiedNote:
      'Where curiosity, notebooks, and taking everyday contraptions apart first began in Kamareddy.',
    defaultActions: [
      { id: 'ring-school-bell', shortcutKey: '1', label: 'Ring Courtyard Brass Bell', soundCue: 'school-bell-ring' },
      { id: 'spin-globe', shortcutKey: '2', label: 'Spin Painted Wooden Globe', soundCue: 'polyhedra-spin' },
    ],
  },
] as const;

/**
 * Zone 1 (`LOVE`) & Zone 5 (`CONNECT`) village/lakeside interactive landmarks.
 */
export const VILLAGE_AND_LAKESIDE_SPOTS: Record<
  'village-sign' | 'bakery' | 'waterwheel' | 'lakeside-bridge',
  Omit<ActiveMechanismUIState, 'actions'> & { actions: ReadonlyArray<MechanismActionPill> }
> = {
  'village-sign': {
    id: 'village-sign',
    zone: 'love',
    eyebrow: 'LOVE · The Winding Village',
    title: 'Carved Trailhead Signpost',
    liveStatusLine:
      'Hand-carved oak planks point north: Projects right ahead, then Curiosity, Scholar’s Terrace, and Pastel Dusk Lakeside.',
    actions: [
      { id: 'point-projects', shortcutKey: '1', label: 'Look North to Workshops', soundCue: 'sign-knock' },
      { id: 'switch-moth-preview', shortcutKey: '2', label: 'Preview Aerial Moth Flight', soundCue: 'relay-key-pass' },
    ],
  },
  bakery: {
    id: 'bakery',
    zone: 'love',
    eyebrow: 'LOVE · Morning Hearth',
    title: 'Open-Shutter Village Bakery',
    liveStatusLine:
      'Warm sourdough loaves cool beneath striped linen shutters — swing the hearth shutter wide or stoke the morning embers.',
    hasMouseDoor: true,
    actions: [
      { id: 'toggle-shutter', shortcutKey: '1', label: 'Swing Oak Bakery Shutter', active: true, soundCue: 'sign-knock' },
      { id: 'stoke-hearth', shortcutKey: '2', label: 'Stoke Warm Bread Hearth', soundCue: 'hearth-crackle' },
    ],
  },
  waterwheel: {
    id: 'waterwheel',
    zone: 'love',
    eyebrow: 'LOVE · Winding Brook',
    title: 'The Oak Waterwheel & Millhouse',
    liveStatusLine:
      'Clear brook water turns twelve hand-pegged oak paddles — pull the wooden sluice lever to double the flume rush and swing open the mill hatch.',
    hasMouseDoor: true,
    actions: [
      { id: 'toggle-sluice', shortcutKey: '1', label: 'Pull Wooden Sluice Lever', soundCue: 'sluice-lever' },
      { id: 'toggle-hatch', shortcutKey: '2', label: 'Peek Inside Mill Gear Hatch', soundCue: 'sign-knock' },
    ],
  },
  'lakeside-bridge': {
    id: 'lakeside-bridge',
    zone: 'connect',
    eyebrow: 'CONNECT · Pastel Dusk Lakeside',
    title: 'Arched Stone Bridge & Lantern Postbox',
    liveStatusLine:
      'Lavender-peach dusk settles over the lake — warm the bridge lanterns, nudge the wooden rowboat, or open Nithish’s GitHub & LinkedIn postbox.',
    hasMouseDoor: true,
    specs: {
      codename: 'Direct Links & Collaboration',
      domain: 'VNR VJIET · Hyderabad, India',
      verifiedSummary:
        'Open to systems/ML internships, research collaborations, and conversations around computer vision, efficient LLM routing, scientific ML, and reliable agent workflows.',
      honestBoundary:
        'Every link below points directly to Nithish Kumar Jorrigala’s verified GitHub and LinkedIn profiles.',
      tags: ['GitHub: nithish-1024', 'LinkedIn: nithish-jorrigala', 'Hyderabad, India'],
      links: [
        { label: 'GitHub · github.com/nithish-1024', href: 'https://github.com/nithish-1024' },
        {
          label: 'LinkedIn · Nithish Kumar Jorrigala',
          href: 'https://www.linkedin.com/in/nithish-jorrigala-3611a9367/',
        },
      ],
    },
    actions: [
      { id: 'light-dusk-lanterns', shortcutKey: '1', label: 'Light Bridge & Dock Lanterns', active: true, soundCue: 'lakeside-lantern' },
      { id: 'nudge-rowboat', shortcutKey: '2', label: 'Send Ripple to Rowboat', soundCue: 'sluice-lever' },
      { id: 'ring-postbox', shortcutKey: '3', label: 'Chime Lantern Postbox', soundCue: 'postbox-chime' },
    ],
  },
};

/**
 * Helper lookup returning default `ActiveMechanismUIState` for any `LandmarkId` across all 5 zones.
 */
export function getDefaultMechanismState(id: LandmarkId): ActiveMechanismUIState {
  if (id in VILLAGE_AND_LAKESIDE_SPOTS) {
    return VILLAGE_AND_LAKESIDE_SPOTS[id as keyof typeof VILLAGE_AND_LAKESIDE_SPOTS];
  }

  const proj = VERIFIED_PROJECTS.find((p) => p.id === id);
  if (proj) {
    const specs: MechanismSpecsDrawerData = {
      codename: proj.codename,
      domain: proj.domain,
      verifiedSummary: proj.verifiedSummary,
      honestBoundary: proj.honestLimitations,
      tags: proj.tags,
      links: [
        { label: 'GitHub · nithish-1024', href: proj.githubUrl },
        { label: 'LinkedIn · Nithish', href: CREATOR_PROFILE.linkedinUrl },
      ],
    };
    return {
      id: proj.id,
      zone: 'creation',
      eyebrow: `Workshop ${proj.number} · ${proj.domain.split('&')[0].trim()}`,
      title: `${proj.title} — ${proj.valleyMechanism}`,
      liveStatusLine: proj.defaultWhisper,
      actions: proj.defaultActions,
      specs,
      hasMouseDoor: true,
    };
  }

  const cur = CURIOSITY_CONTRAPTIONS.find((c) => c.id === id);
  if (cur) {
    return {
      id: cur.id,
      zone: 'curiosity',
      eyebrow: cur.eyebrow,
      title: cur.title,
      liveStatusLine: cur.defaultWhisper,
      actions: cur.defaultActions,
      hasMouseDoor: cur.hasMouseDoor,
      requiresMothFlight: cur.requiresMothFlight,
      specs: {
        codename: cur.observationPrinciple,
        domain: 'Engineering Observation & Verification Habit',
        verifiedSummary: cur.defaultWhisper,
        honestBoundary: cur.honestNote,
        tags: ['Physical Play', 'Verify Step-by-Step', 'Blind Critique'],
        links: [{ label: 'GitHub · nithish-1024', href: CREATOR_PROFILE.githubUrl }],
      },
    };
  }

  const edu = EDUCATION_MILESTONES.find((e) => e.id === id);
  if (edu) {
    return {
      id: edu.id,
      zone: 'education',
      eyebrow: `Scholar’s Terrace · ${edu.orderLabel}`,
      title: edu.institution,
      liveStatusLine: edu.defaultWhisper,
      actions: edu.defaultActions,
      specs: {
        codename: edu.periodLabel ? `${edu.program} (${edu.periodLabel})` : edu.program,
        domain: edu.location,
        verifiedSummary: `${edu.pavilionFeature}. ${edu.verifiedNote}`,
        honestBoundary: `Verified academic milestone: ${edu.institution}${edu.periodLabel ? ` — ${edu.periodLabel}` : ''}.`,
        tags: [...(edu.periodLabel ? [edu.periodLabel] : []), edu.location, edu.pavilionFeature],
        links: [
          { label: 'LinkedIn · Nithish Kumar Jorrigala', href: CREATOR_PROFILE.linkedinUrl },
          { label: 'GitHub · nithish-1024', href: CREATOR_PROFILE.githubUrl },
        ],
      },
    };
  }

  return VILLAGE_AND_LAKESIDE_SPOTS['village-sign'];
}
