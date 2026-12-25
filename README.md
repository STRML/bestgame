# CROWN & PALISADE

A deterministic, browser-based **4X Strategy Simulation** inspired by **Tribal Wars Online**, uniting real-time-with-pause tactical marches, village infrastructure queues, doctrine research, fog-of-war reconnaissance, and rival noble AI houses in a self-contained static web app targeting `bestgame.strml.net`.

---

## The 4X Pillars

### 1. eXplore: Fog of War, Scouts & Ancient Ruins
- **24x24 Deterministic World:** Procedurally generated from a shareable world seed with guaranteed connectivity, varied terrain modifiers (`Fertile Plains`, `Timberland Forest`, `Clay Basin`, `Iron Ridge`, `Verdant Oasis`, `Highland Hills`, `Deep Water`), and 6 `Ancient Ruins`.
- **3-Tier Fog of War:** Tiles transition through `unexplored`, `explored` (retaining last-known settlement intel), and `visible` (active village Watchtower & marching army sight radius).
- **Scout Espionage:** Dispatch `Scout` units to run stealth recon duels against defender scouts and walls, returning `EspionageReport` snapshots of exact resources, building levels, garrison counts, and Loyalty.
- **Ruin Expeditions:** Send expeditions to unvisited `Ancient Ruins` to uncover empire-wide passive **Relics** (*Astrolabe of Dawn*, *Banner of Iron*, *Sovereign Seal*, *Masons' Codex*), **Sunken Vaults**, **Forgotten Treatises**, or **Warden Ambushes**.

### 2. eXpand: Settlers, Noble Conquest & Multi-Village Empire
- **Frontier Settlement:** Dispatch `Settler` units to any passable, unoccupied, non-ruin tile to found a new Lv1 village with optional garrison escort.
- **Tribal Wars Noble Conquest:** Mint **Gold Coins** in the **Academy** (`n * (n + 1) / 2` cumulative coins per Nobleman) and lead victorious assaults with `Nobleman` units to drive target **Loyalty** (`100 -> 0`). Dropping Loyalty to `0` annexes the village immediately.
- **Empire Logistics:** Switch seamlessly across holdings, dispatch Market **Supply Caravans**, and transfer garrison reinforcements between friendly villages.

### 3. eXploit: Infrastructure, Queues, Market, Policies & Doctrine
- **14 Village Buildings:** `Headquarters`, `Timber Camp`, `Clay Pit`, `Iron Mine`, `Warehouse`, `Farmstead`, `Barracks`, `Stable`, `Workshop`, `Smithy`, `Academy`, `Market`, `Wall`, and `Watchtower`.
- **Dual Queues & Policies:** Queue up to 3 construction upgrades per village (`90%` refund on active cancel, `100%` on pending items) while running parallel recruitment queues across Barracks, Stable, Workshop, and Academy. Specialize each village with **Policies** (`Balanced Charter`, `Extraction Mandate`, `Bastion Vigil`, `Grand Muster`).
- **Empire Doctrine Tree:** Research 8 technologies across 4 branches (*Reconnaissance*, *Economy*, *Warfare*, *Imperialism*), from `Cartography` and `Crop Rotation` to `Siege Engineering` and `Heraldic Law`.

### 4. eXterminate: Multi-Phase Siege Combat, AI Houses & Victory
- **10 Unit Types:** `Spearman`, `Swordsman`, `Axeman`, `Scout`, `Light Cavalry`, `Heavy Cavalry`, `Ram`, `Catapult`, `Nobleman`, and `Settler`.
- **Multi-Phase Resolution:** Battles resolve sequentially through Scout duels, **Ram** wall breaches, weighted Infantry/Cavalry combat with terrain/wall/smithy/policy modifiers, **Catapult** structural demolition, capacity-limited plunder, and **Nobleman** loyalty drops.
- **Active Rivals & Victory:** Compete against 3 distinct AI Rival Houses (**House Vane** *Warlord*, **House Mirelle** *Merchant*, **House Thorne** *Expansionist*) and 7 **Barbarian Strongholds**. Claim Sovereignty by controlling `>= 55%` of non-barbarian villages (minimum `6` player villages) or eliminating all rival AI houses, then optionally continue in **Endless Play**.

---

## Controls, Saves & Seeds

### Simulation & Navigation Shortcuts
Press `?` in-game to open the live shortcut sheet:

| Key | Action |
|---|---|
| `Space` | Pause / Resume simulation |
| `1` / `2` / `3` / `4` | Set speed (`1x`, `2x`, `5x`, `10x`) |
| `M` / `V` / `R` / `T` / `E` | Switch view (`Map`, `Village`, `Reports`, `Tech`, `Empire`) |
| `Tab` | Cycle to next owned village |
| `Esc` | Close active modal or clear tile selection |
| `Cmd+S` / `Ctrl+S` | Quick save to autosave storage |
| `?` | Toggle Keyboard Shortcuts overlay |

Top-bar controls also include `+10t` manual tactical stepping (works even while paused) and audio/reduced-motion ("Still Mode") toggles.

### Seeds, Autosave & Snapshots
- **Shareable URL Seeds:** Campaigns sync to `#seed=<world-seed>` in the URL hash; click the `#seed` pill in the top bar to copy a shareable campaign link.
- **Autosave & Named Slots:** Progress autosaves to `localStorage` (`bestgame:autosave:v1`), alongside 3 quick slots and up to 12 named campaign slots (`bestgame:slots:v1`).
- **JSON Export & Import:** Export full campaign snapshots as `.json` files and restore them via the Campaign modal or by dragging and dropping a `.json` file directly onto the window.

---

## Architecture

```text
src/
├── engine/      # Pure deterministic simulation (ZERO DOM, React, or window imports)
│                # types, constants, mulberry32 rng, worldGen, combat, ai, simulation, storage
├── canvas/      # High-DPI Canvas 2D Continent Map & Minimap renderers + hit-testing
├── audio/       # Procedural Web Audio synthesizer (zero external audio files)
├── state/       # React store (autosave, URL #seed sync, tick loop) & Action Registry
├── styles/      # Obsidian & Vellum CSS design tokens + Tailwind v4 theme
└── ui/          # War-Room React views (TopBar, NavRail, MapWorkspace, InspectorDrawer,
                 # VillageView, ReportsView, TechView, EmpireView, Modals, ErrorBoundary)
```

---

## Scripts

```bash
npm install        # Install dependencies
npm run dev        # Start Vite dev server
npm run typecheck  # Run TypeScript compiler checks (tsc --noEmit)
npm test           # Run Vitest deterministic engine & invariant test suite
npm run build      # Build self-contained production bundle into dist/
npm run preview    # Serve dist/ locally at http://127.0.0.1:4173
npm run test:e2e   # Run headless Playwright E2E verification against served dist/
```

## Deployment

See [`DEPLOY.md`](DEPLOY.md) for full GitHub Pages (`bestgame.strml.net`), DNS, Caddy, Nginx, and local production verification instructions.
