<div align="center">

<a href="https://strml.github.io/bestgame/">
  <img src="docs/readme-assets/hero-poster.jpg" alt="CROWN & PALISADE - Explore. Expand. Exploit. Exterminate." width="100%" />
</a>

<br />

<img src="docs/readme-assets/marquee-ticker.svg" alt="Crown & Palisade live vitals ticker" width="100%" />

<br />
<br />

[![Play Live](https://img.shields.io/badge/PLAY_LIVE-strml.github.io%2Fbestgame-d49a35?style=for-the-badge&labelColor=131923)](https://strml.github.io/bestgame/)
[![TypeScript](https://img.shields.io/badge/TypeScript-Strict_0_Errors-2bd9ff?style=for-the-badge&logo=typescript&logoColor=0c1016&labelColor=131923)](#under-the-hood)
[![Vitest](https://img.shields.io/badge/Vitest-53%2F53_Passing-34a876?style=for-the-badge&logo=vitest&logoColor=0c1016&labelColor=131923)](#play-in-20-seconds)
[![Sprites](https://img.shields.io/badge/Sprites-39_Painted_WebP_%2B_Fallback-f3c86b?style=for-the-badge&labelColor=131923)](#royal-arsenal)
[![Zero Network](https://img.shields.io/badge/Runtime_Requests-0_External-5eead4?style=for-the-badge&labelColor=131923)](#how-the-engine-works)
[![Playwright E2E](https://img.shields.io/badge/Playwright_E2E-1280_%26_390_Clean-a87ce6?style=for-the-badge&labelColor=131923)](#play-in-20-seconds)

<h3>A deterministic browser 4X strategy simulation inspired by Tribal Wars 2 - real-time-with-pause marches, sunlit 14-plot village dioramas, blended painted continents, 5-phase siege combat, and zero backend.</h3>

<p>
  <a href="https://strml.github.io/bestgame/"><b>Play Live</b></a> ·
  <a href="#live-in-action"><b>Live Capture</b></a> ·
  <a href="#play-in-20-seconds"><b>Quick Start</b></a> ·
  <a href="#the-four-4x-pillars"><b>4X Pillars</b></a> ·
  <a href="#rival-houses"><b>Rival Houses</b></a> ·
  <a href="#royal-arsenal"><b>14 Buildings &amp; 10 Units</b></a> ·
  <a href="#how-the-engine-works"><b>Architecture</b></a> ·
  <a href="#controls-and-saves"><b>Controls &amp; Saves</b></a>
</p>

</div>

---

Open **`https://strml.github.io/bestgame/`**, roll a shareable `#seed=` continent, and start expanding from a single Level 2 palisade into a multi-village kingdom. Every tile on the `24x24` world blends across 8 biomes on a `2304x2304` offscreen canvas (`96px/tile`) with organic shorelines and feathered 3-tier fog of war. Inside each village, 14 hand-painted structures sit directly on a sunlit medieval valley clearing. Under the hood, `src/engine/` is 100% pure TypeScript with zero DOM imports, seeded PRNG determinism (`mulberry32` + FNV-1a), procedural Web Audio synthesis, and zero external network calls at runtime.

<div align="center">
  <img src="docs/readme-assets/divider-palisade.svg" alt="" width="100%" />
</div>

<a id="live-in-action"></a>

## Live in Action (Real Browser Capture)

Expedition dispatch on `#seed=e2e-warroom-1`, live portrait march medallions crossing the blended continent, sunlit 14-plot village diorama upgrades, Muster unit cards, Cartography research, and expanded fog-of-war recon revealing Barbarian Strongholds:

<div align="center">
  <img src="docs/readme-assets/live-gameplay.gif" alt="Live Crown & Palisade gameplay capture showing blended continent map, marching expedition medallion, sunlit village diorama, and doctrine research" width="96%" />
  <br />
  <sub><b>Actual headless Chrome capture</b> against the built <code>dist/</code> bundle (<code>0</code> console errors, <code>0</code> external requests): 96px/tile blended terrain, 39 hand-painted WebP sprites, and procedural Web Audio cues.</sub>
</div>

<br />

<details open>
<summary><b>High-DPI Stills: Blended Continent Map &amp; Sunlit Village Diorama</b></summary>
<br />
<div align="center">
  <img src="docs/readme-assets/live-continent-map.jpg" alt="Blended Continent Map with active marches, Barbarian Strongholds, and Tactical Inspector" width="96%" />
  <br />
  <sub><b>Continent Map (Tick 24, post-Cartography):</b> domain-warped shorelines, feathered fog of war, 1.24x isometric settlements, active Raid/Expedition medallions, and Tactical Inspector.</sub>
  <br /><br />
  <img src="docs/readme-assets/live-village-diorama.jpg" alt="Sunlit 14-plot Village Precinct diorama with active construction queue and building cards" width="96%" />
  <br />
  <sub><b>Village Precinct Diorama:</b> 14 clickable transparent buildings placed on valley landmarks, active <code>Timber Camp Lv3</code> build queue, and painted Construction cards.</sub>
</div>
</details>

<div align="center">
  <img src="docs/readme-assets/divider-palisade.svg" alt="" width="100%" />
</div>

<a id="play-in-20-seconds"></a>

## Play in 20 Seconds

Play directly in your browser at **[strml.github.io/bestgame](https://strml.github.io/bestgame/)**, or run it locally:

```bash
npm ci
npm run dev
```

<table>
  <tr>
    <th align="left">What you want</th>
    <th align="left">Command</th>
  </tr>
  <tr>
    <td><b>Run local dev server (Vite HMR)</b></td>
    <td><code>npm run dev</code></td>
  </tr>
  <tr>
    <td><b>Typecheck strict TypeScript</b></td>
    <td><code>npm run typecheck</code></td>
  </tr>
  <tr>
    <td><b>Run deterministic engine + sprite tests (53 tests)</b></td>
    <td><code>npm test</code></td>
  </tr>
  <tr>
    <td><b>Build self-contained static bundle (<code>dist/</code>)</b></td>
    <td><code>npm run build</code></td>
  </tr>
  <tr>
    <td><b>Preview production build at <code>127.0.0.1:4173</code></b></td>
    <td><code>npm run preview</code></td>
  </tr>
  <tr>
    <td><b>Run headless Playwright E2E against <code>dist/</code></b></td>
    <td><code>npm run test:e2e</code></td>
  </tr>
</table>

<div align="center">
  <img src="docs/readme-assets/divider-palisade.svg" alt="" width="100%" />
</div>

<a id="the-four-4x-pillars"></a>

## The Four 4X Pillars

<div align="center">
  <img src="docs/readme-assets/pillars-quad.jpg" alt="Explore, Expand, Exploit, Exterminate - the four 4X pillars of Crown & Palisade" width="100%" />
</div>

<br />

<table>
  <thead>
    <tr>
      <th width="16%">Pillar</th>
      <th width="84%">What Actually Happens In-Game</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td><b>1. eXplore</b></td>
      <td><code>24x24</code> seeded continent across 8 biomes (<code>Plains</code>, <code>Forest</code>, <code>Clay Basin</code>, <code>Iron Ridge</code>, <code>Oasis</code>, <code>Hills</code>, <code>Water</code>, <code>Ancient Ruins</code>) behind 3-tier Fog of War (<code>unexplored</code> / <code>explored</code> memory / <code>visible</code>). Expand sight with Watchtowers and <b>Cartography</b>, run <b>Scout</b> stealth duels for exact garrison/building <code>EspionageReport</code> intel, and send expeditions into 6 one-shot <b>Ancient Ruins</b> for 4 empire-wide passive Relics (<i>Astrolabe of Dawn</i>, <i>Banner of Iron</i>, <i>Sovereign Seal</i>, <i>Masons' Codex</i>), sunken vaults, or warden ambushes.</td>
    </tr>
    <tr>
      <td><b>2. eXpand</b></td>
      <td>Two distinct expansion paths: send <b>Settlers</b> with escort troops to found fresh Level 1 villages on any passable frontier tile, or mint cumulative <b>Gold Coins</b> in the Royal Academy (<code>n * (n + 1) / 2</code> coins per Nobleman) and march <b>Noblemen</b> to hammer enemy <b>Loyalty</b> from <code>100</code> down to <code>0</code> for immediate annexation. Connect your holdings with Market <b>Supply Caravans</b> and friendly <b>Reinforce</b> transfers.</td>
    </tr>
    <tr>
      <td><b>3. eXploit</b></td>
      <td>Develop 14 Tribal Wars structures with a 3-slot build queue (<code>90%</code> refund on active cancel, <code>100%</code> on queued items) alongside 4 parallel training queues (<code>Barracks</code>, <code>Stable</code>, <code>Workshop</code>, <code>Academy</code>). Tune every holding with 4 specialization <b>Policies</b> (<code>Balanced Charter</code>, <code>Extraction Mandate</code>, <code>Bastion Vigil</code>, <code>Grand Muster</code>), trade surpluses on the Market, and research 8 technologies across 4 Doctrine branches (<i>Reconnaissance</i>, <i>Economy</i>, <i>Warfare</i>, <i>Imperialism</i>).</td>
    </tr>
    <tr>
      <td><b>4. eXterminate</b></td>
      <td>Command 10 unit types across distance-based marching vectors and 5-phase siege combat: Scout duels, <b>Ram</b> wall breaches, weighted Infantry/Cavalry clashes with Wall/Terrain/Smithy/Policy/Relic modifiers, <b>Catapult</b> structural demolition, carry-capped plunder, and <b>Nobleman</b> loyalty drops. Win by controlling <code>&gt;= 55%</code> of non-barbarian villages (minimum 6 holdings) or wiping out all 3 AI Houses, then continue in <b>Endless Play</b> if you want to paint the whole map.</td>
    </tr>
  </tbody>
</table>

<div align="center">
  <img src="docs/readme-assets/divider-palisade.svg" alt="" width="100%" />
</div>

<a id="rival-houses"></a>

## Rival Houses & Barbarian Holds

Every world spawns 3 active AI Rival Houses (deciding every 4 ticks using the exact same economy, build queues, and march rules as the player) plus 7 neutral Barbarian Strongholds to raid or annex:

<div align="center">
  <img src="docs/readme-assets/houses-versus.jpg" alt="Crownlands vs House Vane, House Mirelle, House Thorne, and Barbarian Clans" width="100%" />
</div>

<br />

| Faction | Archetype | Banner | Behavior |
|---|---|---|---|
| **Crownlands** | Player Sovereign | Gold `#d49a35` | Starts at `Highwatch` (HQ 2, Timber/Clay/Iron/Farm 2, Barracks/Warehouse 1) with 12 Spearmen, 3 Scouts, and 1 Settler. |
| **House Vane** | Warlord | Crimson `#dc4a4a` | Pushes Barracks, Stables, Workshops, and offensive Axeman/Cavalry/Siege stacks early; probes weakened borders aggressively. |
| **House Mirelle** | Merchant | Emerald `#34a876` | Maximizes extraction, Market, Warehouse, and Smithy upgrades, building fortified walls and heavy defensive garrisons. |
| **House Thorne** | Expansionist | Violet `#a87ce6` | Rushes Settlers, Academy coins, and Watchtowers to grab frontier tiles and undefended Barbarian Holds fast. |
| **Barbarian Clans** | 7 Strongholds | Iron `#8ea3b8` | Static fortified holds with early garrisons and plunderable stockpiles - ideal first raid targets and mid-game annexation stepping stones. |

<div align="center">
  <img src="docs/readme-assets/divider-palisade.svg" alt="" width="100%" />
</div>

<a id="royal-arsenal"></a>

## Royal Arsenal (14 Buildings & 10 Units)

Every icon below is rendered directly from the real in-game `public/sprites/` WebP assets (39 files, ~494 KB total), backed by Codex 6.3 Astra's deterministic procedural pixel-art forge in `src/sprites/` as an instant zero-latency fallback:

<div align="center">
  <img src="docs/readme-assets/arsenal-showcase.jpg" alt="All 14 village structures and 10 medieval combat and imperial units from live game sprites" width="100%" />
</div>

<br />

<details>
<summary><b>Full Unit Stat Table (All 10 Units)</b></summary>

| Unit | Facility | Off | Def Inf | Def Cav | Speed | Carry | Pop | Role |
|---|---|---:|---:|---:|---:|---:|---:|---|
| **Spearman** | Barracks | `10` | `15` | `45` | `0.45` | `25` | `1` | Anti-cavalry levy & early raider |
| **Swordsman** | Barracks | `25` | `50` | `20` | `0.40` | `15` | `1` | Heavy anti-infantry garrison core |
| **Axeman** | Barracks | `45` | `12` | `8` | `0.45` | `10` | `1` | High-offense shock infantry |
| **Scout** | Stable | `2` | `5` | `5` | `0.90` | `0` | `2` | Fast fog recon & espionage duels |
| **Light Cavalry** | Stable | `130` | `30` | `40` | `0.80` | `80` | `4` | Rapid plunder & mobile strike |
| **Heavy Cavalry** | Stable | `150` | `180` | `180` | `0.65` | `50` | `6` | Armored elite offense/defense anchor |
| **Battering Ram** | Workshop | `15` | `20` | `50` | `0.30` | `0` | `5` | Breaches enemy Wall levels before clash |
| **Catapult** | Workshop | `60` | `40` | `40` | `0.28` | `0` | `8` | Demolishes targeted enemy structures |
| **Nobleman** | Academy | `30` | `40` | `40` | `0.25` | `0` | `25` | Drops Loyalty `20-35` (`+5` Heraldic Law) to annex |
| **Settler** | Academy | `0` | `10` | `10` | `0.35` | `0` | `15` | Founds a new Lv1 village on passable tiles |

</details>

<div align="center">
  <img src="docs/readme-assets/divider-palisade.svg" alt="" width="100%" />
</div>

<a id="how-the-engine-works"></a>

## How the Engine Works

The simulation core (`src/engine/`) never imports `window`, `document`, React, or Canvas. Every action flows through pure command dispatch (`stepSimulation`), so a `#seed=` URL or exported `SnapshotEnvelope v1` JSON replays bit-for-bit deterministically.

<div align="center">
  <img src="docs/readme-assets/arch-engine-shell.svg" alt="Dual-Fortress Architecture: Pure Deterministic Engine vs War-Room Client and Hybrid Sprite Forge" width="100%" />
</div>

<br />

### 5-Phase Siege & Loyalty Conquest Gauntlet

Every combat march runs sequentially through `resolveBattle()` in `src/engine/combat.ts` with seeded PRNG rolls, wall-breach math before the main clash, structure demolition targeting, carry-capped plunder, and oversnobling/origin-capture guards:

<div align="center">
  <img src="docs/readme-assets/combat-pipeline.svg" alt="5-Phase Siege and Conquest Gauntlet" width="100%" />
</div>

<br />

### Deterministic Simulation Tick Loop

<div align="center">
  <img src="docs/readme-assets/tick-cycle-radar.svg" alt="4-Phase Deterministic Simulation Tick Loop" width="100%" />
</div>

<div align="center">
  <img src="docs/readme-assets/divider-palisade.svg" alt="" width="100%" />
</div>

<a id="controls-and-saves"></a>

## Controls, Saves & Seeds

Press `?` anywhere in-game to open the live cheat sheet:

| Shortcut | Action |
|---|---|
| `Space` | Pause / Resume simulation |
| `1` / `2` / `3` / `4` | Set simulation speed (`1x`, `2x`, `5x`, `10x`) |
| `+10t` button | Step 10 ticks immediately (works while paused) |
| `M` / `V` / `R` / `T` / `E` | Switch view (`Map`, `Village`, `Reports`, `Tech`, `Empire`) |
| `Tab` | Cycle active owned village |
| `Cmd+S` / `Ctrl+S` | Quick save to `localStorage` autosave |
| `Esc` | Close active modal / drawer or clear tile selection |
| `?` | Toggle Keyboard Shortcuts modal |

- **Shareable Seeds:** Campaigns sync to `#seed=<world-seed>` in the URL hash. Click the `#seed` pill in the top bar to copy a shareable link.
- **Autosave & 12 Named Slots:** Debounced autosave (`bestgame:autosave:v1`), 3 quick slots, up to 12 named slots (`bestgame:slots:v1`), plus validated `.json` export and drag-and-drop import.
- **Zero-Asset Web Audio + Still Mode:** Procedural oscillator SFX synthesized locally (no audio files fetched), plus mute and reduced-motion ("Still Mode") toggles in the top bar.

<a id="under-the-hood"></a>

<details>
<summary><b>Repository Layout &amp; Verification Suite</b></summary>

```text
public/
  CNAME                 Custom domain (bestgame.strml.net) copied into dist/
  sprites/              39 hand-painted WebP sprites (village-valley, 14 buildings,
                        8 terrains, 6 settlements/ruins, 10 unit portraits)
src/
  engine/               Pure deterministic simulation (ZERO DOM/React imports):
                        types, constants, rng, worldGen, combat, ai, simulation, storage
  sprites/              Hybrid loader (paintedSprites.ts) + procedural pixel-art
                        fallback atlas (pixelDraw, terrain/building/settlement/unitSprites)
  canvas/               96px/tile domain-warped terrainBlender.ts, High-DPI mapRenderer.ts,
                        blended minimapRenderer.ts
  audio/                Procedural Web Audio synthesizer
  state/                React store (autosave, URL #seed sync, tick loop) & Action Registry
  styles/               Obsidian & Vellum tokens + Tailwind v4 theme
  ui/                   TopBar, NavRail, MapWorkspace, InspectorDrawer, VillageView,
                        ReportsView, TechView, EmpireView, Modals, ErrorBoundary
tests/
  engine/               38 deterministic economy, explore, combat, AI, storage & fuzz tests
  sprites/              15 procedural atlas + terrain-blender & partial-404 resilience tests
  e2e/playthrough.mjs   Headless Playwright full-4X E2E & responsive overflow check
.github/workflows/
  deploy.yml            GitHub Actions CI -> GitHub Pages deploy to bestgame.strml.net
```

See [`DEPLOY.md`](DEPLOY.md) for GitHub Pages DNS (`CNAME` `bestgame -> strml.github.io`), Caddy, Nginx, and static hosting instructions.

</details>

<br />

<div align="center">
  <a href="https://strml.github.io/bestgame/">
    <img src="docs/readme-assets/footer-banner.svg" alt="CROWN & PALISADE - Play on GitHub Pages" width="100%" />
  </a>
</div>
