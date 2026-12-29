# NIKKOOO'S WORLD — FINAL CREATIVE DIRECTION & ENGINEERING MASTER SPEC

**Orchestrator Synthesis of Phase Zero 8-Agent Creative Swarm**  
*(Converged from independent Round-1 proposals + Round-2 peer critique across `story-architect`, `world-designer`, `art-director`, `char-director`, `ixd-director`, `editorial-dir`, `atmos-director`, and `tech-critic`.)*

---

## 1. Why This Winning Direction Was Chosen (Disagreements Resolved)

1. **Winning Storyline — *"The Mechanism of Care"*, Unified by *The Flow of Water*:**
   - *Alternatives Rejected:* Pure cartography (*The Shifting Map* — risked feeling passive/observational) and pure weaving (*The Weaver's Tapestry* — worked for Pattern Garden alone, weaker for Sentinel/OceanXAI).
   - *Why It Wins:* Following a single living mountain brook from the Village Waterwheel (**HEART**) through the Stone Gate & Water-Loom (**CURIOSITY**) down to the river delta installations (**CREATION**: Sentinel, OceanXAI, Odyssey, Traffic PSA) and out to the Pastel Dusk Lake (**CONNECT**) binds all three `final/` world plates (`04`, `05`, `06`) into **one unbroken physical valley** where every AI/ML project is experienced first as a warm, tangible wood-brass-and-water mechanism before opening optional concise engineering notes.
2. **Coordinate & Elevation Harmonization (Resolved Between `world-designer` & `ixd-director`):**
   - Canonical world axis flows **South (`Z = +8`) to North (`Z = -125`)** at `1 unit = 1 meter`.
   - Heart Waterwheel sits at `[-12.0, 1.6, -20.0]` connected by a gentle cobble spur (`[-6, 0.8, -17] -> [-10.5, 1.5, -19.5]`) so the trio walks smoothly right up to the wooden sluice lever with zero steep cliff popping.
3. **3D Asset & Shader Architecture Without Local Blender (Validated by `tech-critic`):**
   - Since standalone Blender is not installed on this Windows 11 laptop, raw Three.js primitives (`BoxGeometry`/`ConeGeometry` with plastic `MeshStandardMaterial`) are **strictly banned**.
   - Instead, Python (`numpy` + `scipy` parametric lathes, cubic Bezier lofts, Catmull-Clark subdivision, Simplex displacement + `PIL` 2048x2048 cold-press watercolor & ink UV texture atlases) compiles **real binary glTF 2.0 (`.glb`) models** paired with custom GLSL **3-band watercolor pigment-bleed + inverted-hull/Sobel dark-pencil (`#2C221E`) linework + screen-space cold-press paper grain**.
4. **Epistemic Truth & Zero-Slop Copy (Enforced by `editorial-dir` & `tech-critic`):**
   - Only verified facts from local repositories are stated. `https://github.com/nithish-1024` is the canonical verified link; editable contact slots live in `src/data/portfolio.ts` without fabricated URLs, fake metrics, or quantum-advantage claims.

---

## 2. Story Beats & Continuous Spatial Map (`1 unit = 1m`)

```
[Z = +4]   Player Spawn — Trailhead Signpost (HEART: Winding Village, Golden Morning)
   │        ├── [ +8.5, 0.4, -10.0]  Thatched Bakery Cottage (warm bread window, curling smoke)
   │        └── [-12.0, 1.6, -20.0]  Oak Waterwheel & Brook Millhouse (HEART VERTICAL SLICE DISCOVERY)
[Z = -34]  Stone Arch Gate Gear Puzzle [ +16.0, 1.8, -34.0] + sunlit Wanderer's Footpath bypass
   │        └── [+24.0, 1.0, -48.0]  Weeping Willow, Footbridge & Water-Powered Thread Loom (CURIOSITY)
[Z = -65]  CREATION GROVE (Along the widening stream)
   │        ├── [+22.0, 0.8, -65.0]  01 Sentinel — Woven Willow & Brass Chime Safety Archway
   │        ├── [+14.0, 0.3, -76.0]  02 OceanXAI — Tethered Brass & Glass Depth-Sounding Stream Buoy
   │        ├── [ +8.0, 0.2, -86.0]  03 Odyssey — Crossroads Signpost & Carved Topographical Route Table
   │        └── [ +3.0, 0.0, -96.0]  04 Traffic PSA — Four-Channel Sluice & Pebble Queue Dispatcher
[Z = -115] Pastel Lakeside Arched Stone Bridge & Pier Lantern [0.0, -0.5, -115.0] (CONNECT Finale)
```

### Heart Vertical Slice Scope (Phase 1 Deliverable Gate)
- **Playable Bounds:** `X in [-26, +28]`, `Z in [+10, -38]` (softly bounded by dry-stone walls, wildflower banks, brook bank, and terraced hills—zero invisible boxy walls).
- **Landmarks Built in Slice:** Trailhead Welcome Post (`[0, 0, 2]`), Winding Earthen/Cobble Path & Spur, Thatched Bakery Cottage (`[8.5, 0.4, -10]`), Turning Oak Waterwheel & Interactive Sluice Lever (`[-12, 1.6, -20]`), Babbling Brook & Wooden Foot-Planks, and the Stone Arch Gate Threshold (`[16, 1.8, -34]`) previewing the path onward to Curiosity.

---

## 3. Palette, Material Samples & Custom GLSL Shaders

| Surface / Element | Base Wash Hex | Shadow / Edge Bleed | Ink Line Hex | Material / Shader Treatment |
| :--- | :--- | :--- | :--- | :--- |
| **Cold-Press Paper Sky/Fog** | `#FAF5EA` | `#EAD9BE` (horizon) | — | Warm golden-hour sky dome + exponential height/distance haze |
| **Earthen & Cobble Path** | `#E5C185` | `#B88B58` | `#3D3531` | Stamped footpath depression + hand-painted cobble clusters |
| **Meadow & Terraced Hills** | `#95AE6E` | `#627C52` | `#353B2C` | Vertex-blended watercolor mottling + `InstancedMesh` grass/buttercups |
| **Cottage Plaster & Thatch** | `#F3E7D3` / `#C98A4B` | `#9E6B43` | `#2C221E` | Soft Catmull-Clark rounded walls, sagging mossy thatch roof |
| **Brook Water** | `#7AA19F` | `#4E7478` | `#FAF7F2` (foam) | Dual Gerstner ripple vertex wave + shoreline foam rings |
| **Niko (Boy Lead, 1.00m)** | Jacket `#3B5B7E`, Beanie `#DE9E36` | Coral Pocket `#DE7063`, Boots `#526346` | `#2C221E` | Articulated `.glb` rig: beanie, curls, chore coat, pencil/awl, patchwork pants, backpack |
| **Pip (Mouse, 0.42m)** | Sage Fur `#76A094`, Belly `#F3E9D2` | Spots `#D26744` / `#E9A83B` | `#2C221E` | Pear-shaped `.glb` rig: notched leaf ear, twig-brass monocle, mossy wind-up stone |
| **Lumi (Moth Girl, 0.48m)** | Plum Cape `#7B5873`, Wings `#ECA457` | Wing Trim `#5C788D`, Boots `#C56E32` | `#2C221E` | Winged `.glb` rig: feathery antennae, eyespot moth cape, cream satchel, glowing brass key |

**Custom Shader Stack:**
1. **Watercolor Toon Diffuse:** 3-band soft `smoothstep` ramp with warm sunlight tint (`#FFF4DE`), cool lilac-slate shadow bounce (`#7A768E`), and subtle procedural noise terminator pigment-bleed.
2. **Dark-Pencil Linework:** Inverted-hull back-face extrusion (`#2C221E`, distance-clamped `1.5–2.2px` equivalent with subtle graphite alpha tooth) on characters & hero props, paired with baked dark-pencil UV seam detailing in the `2048x2048` PIL watercolor atlases.
3. **Tactile Paper Grain:** Subtle `512x512` seamless cold-press paper fiber overlay (`mix <= 0.055`) across viewport so the entire 3D world feels painted on archival paper.

---

## 4. Protagonist Motion, Trio Formation & Companion Behaviors

- **Formation Around Niko (`[0, 0, 0]` local frame):**
  - **Niko (Player Lead):** Direct camera-relative steering (`max 2.8 m/s`, `accel 14 m/s²`, `decel 18 m/s²`, smooth quaternion turn `12 rad/s`, slope pitch `±15°`). Animated 2-beat walk cycle, arm/boot swing, curious head-turn toward nearby landmarks, and tinker crouch on activation.
  - **Pip (Ground Flanker at `[+0.58m, 0, -0.42m]`):** Critically damped spring follower; bouncy quadruped hop-scamper when moving; rises onto hind paws and angles his brass monocle toward any interactable within `4.5m` (projecting a soft warm sunlight glint).
  - **Lumi (Aerial Flanker at `[-0.48m, +0.82m, -0.32m]`):** Buoyant harmonic hover (`1.6Hz` sine bob + `8Hz` soft wing-cape flutter); glides ahead toward hovered/nearby landmarks, casting a warm `1.6m` amber lantern light pool from her brass skeleton key.

---

## 5. Third-Person Camera, Controls & Meraia-Clean UI

- **Third-Person Follow Camera:** Default offset `(0, 3.6m, 6.2m)` behind/above trio centroid (`0.72 Niko + 0.14 Pip + 0.14 Lumi`), `FOV 42°`, critically damped spring (`omega = 6.2`).
- **Controls:**
  - `WASD` / `Arrow Keys` — smooth camera-relative walking (`Shift` gentle brisk trot).
  - `Pointer Drag` — 360° orbit yaw + clamped pitch (`14°–56°`), softly realigning behind travel direction after `1.4s` of walking.
  - `Mouse Wheel` — smooth camera distance zoom (`4.2m–10.5m`).
  - `Click on Ground` — steers trio to point with a delicate expanding sepia watercolor ring (`500ms`).
  - `Touch / Mobile` — Meraia-style subtle bottom-right translucent D-pad + drag-to-look (auto-hides during landmark inspection).
- **Camera & World Collisions:** Analytical/mesh heightfield ground clamping + soft obstacle repulsion spheres/capsules around cottage, waterwheel, stone walls, and brook channel + camera line-of-sight push-in so nothing clips underground or through walls.
- **Meraia-Level Minimal UI Chrome:**
  - **Top-Left:** `Nikkooo` in custom `NikkoooPencil` hand-drawn display font (`24px`).
  - **Top-Right:** Two `38px` hairline circular buttons (**Audio Mute/Unmute**, **Pause World**) + one quiet translucent paper pill: **`Work · Story · Connect`** (opens a whisper-clean, non-blocking index sheet so non-explorers can read Story, all 4 verified Flagship Projects with GitHub links, or Connect immediately from anywhere without losing world coordinates).
  - **Discovery Inspection:** Clicking the Waterwheel marker (or pressing `E` nearby) stores exact player/camera state, glides camera (`1.0s` cubic-bezier) to frame the turning oak wheel & sluice lever while **keeping the live 3D valley running behind**, triggers a `350ms` WebAudio low-pass focus breath, lets the visitor pull the wooden sluice lever to speed up the wheel & open the mill sketchbook, and restores exact coordinates on `Back to path` or `Esc`.

---

## 6. Typography & Audio Specifications

- **Custom Hand-Drawn Display Font (`tools/compile_pencil_font.py`):**
  - Built with Python `fontTools` (`TTGlyphPen` + `woff2`), generating `public/fonts/NikkoooPencil-Regular.woff2` & `.ttf` across `A–Z`, `a–z`, `0–9`, and punctuation (`.,!?;:'"-()↗·/&`).
  - Crafted from multi-point calligraphic/pencil-nib stroke skeletons with tapered terminals, subtle deterministic graphite edge organicism, clean kerning/advance widths, and strict browser readability audit; paired with clean accessible humanist body typography (`Georgia` / system humanist sans-serif fallback, zero external CDN dependencies!).
- **Original Procedural WebAudio Engine (`src/audio/soundscape.ts`):**
  - Zero external copyrighted audio files; 100% native WebAudio synthesis unlocked cleanly on first gesture with persistent mute toggle.
  - Includes surface-aware footsteps (earth, cobble, wood plank, grass), HRTF 3D spatialized waterwheel splash + wooden axle creak, babbling brook, gentle meadow breeze, Pip monocle chime, Lumi wing flutter, sluice lever wooden clunk, and `350ms` inspection low-pass filter breath.

---

## 7. Performance & Accessibility Feasibility (`RTX 3050 6 GB / 16 GB RAM`)

- `< 60` draw calls and `< 85,000` triangles in Heart Vertical Slice (`InstancedMesh` for all grass blades, wildflowers, cobbles, fence posts, and chimney smoke puffs).
- `DPR` capped at `min(window.devicePixelRatio, 1.75)` with adaptive downgrade to `1.0` if FPS dips `< 48` over a 1.5s rolling window.
- Zero external CDN requests (100% offline/localhost deterministic assets — immune to host clock TLS issues).
- Full keyboard `Tab` focus support (`Work · Story · Connect` + `Focus Waterwheel Discovery`) and `prefers-reduced-motion` compliance.
