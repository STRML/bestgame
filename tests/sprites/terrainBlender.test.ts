import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TERRAIN_DEFS, createInitialGameState, type GameState, type TerrainType, type Tile } from '../../src/engine';
import {
  FOG_PIXELS_PER_TILE,
  TERRAIN_PIXELS_PER_TILE,
  evaluateFogAt,
  fbm2,
  generateForestPlacements,
  getBlendedTerrainCanvas,
  getFogOverlayCanvas,
  resetTerrainBlendCache,
  sampleTileField,
  smoothstep,
  valueNoise2D,
} from '../../src/canvas/terrainBlender';
import { FOREST_SPRITE_KEYS } from '../../src/sprites';

describe('terrainBlender math and invariants', () => {
  it('keeps value noise and fBm deterministic and bounded', () => {
    for (let y = -2; y <= 10; y += 0.7) {
      for (let x = -2; x <= 10; x += 0.7) {
        const n = valueNoise2D(x, y, 42);
        expect(n).toBeGreaterThanOrEqual(0);
        expect(n).toBeLessThanOrEqual(1);
        expect(n).toBe(valueNoise2D(x, y, 42));

        const f = fbm2(x, y, 42);
        expect(f).toBeGreaterThanOrEqual(-1);
        expect(f).toBeLessThanOrEqual(1);
        expect(f).toBe(fbm2(x, y, 42));
      }
    }
    expect(smoothstep(0.2, 0.8, 0.2)).toBe(0);
    expect(smoothstep(0.2, 0.8, 0.8)).toBe(1);
    expect(smoothstep(0.2, 0.8, 0.5)).toBeCloseTo(0.5, 5);
  });

  it('merges adjacent same-biome tiles seamlessly and clamps cleanly at map borders', () => {
    const w = 4;
    const h = 4;
    const grid = new Float32Array(w * h);
    // Two adjacent tiles (1,1) and (2,1) belong to the same biome
    grid[1 * w + 1] = 1;
    grid[1 * w + 2] = 1;

    // Continuous 1.0 across the shared boundary x = 2.0, y = 1.5
    expect(sampleTileField(grid, w, h, 1.5, 1.5)).toBe(1);
    expect(sampleTileField(grid, w, h, 2.0, 1.5)).toBe(1);
    expect(sampleTileField(grid, w, h, 2.5, 1.5)).toBe(1);

    // Smooth midpoint across contrasting boundary (1,1) -> (1,2)
    expect(sampleTileField(grid, w, h, 1.5, 2.0)).toBeCloseTo(0.5, 5);
    expect(sampleTileField(grid, w, h, 1.5, 2.5)).toBe(0);

    // Out-of-bounds clamping never produces NaN
    const borderVal = sampleTileField(grid, w, h, -5, 99);
    expect(Number.isFinite(borderVal)).toBe(true);
    expect(borderVal).toBe(0);

    // Corner tile clamped outward stays 1.0 up to continent frame edge
    grid[0] = 1;
    expect(sampleTileField(grid, w, h, 0.0, 0.0)).toBe(1);
  });

  it('feathers fog-of-war smoothly without leaking terrain inside unexplored tiles', () => {
    const w = 7;
    const h = 7;
    const revealed = new Float32Array(w * h);
    const visible = new Float32Array(w * h);

    // Build a concentric test: outer ring unexplored, middle ring explored, inner 3x3 visible
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = y * w + x;
        const inner = x >= 2 && x <= 4 && y >= 2 && y <= 4;
        const mid = x >= 1 && x <= 5 && y >= 1 && y <= 5;
        revealed[idx] = mid ? 1 : 0;
        visible[idx] = inner ? 1 : 0;
      }
    }

    // Center of visible core is completely clear
    const centerFog = evaluateFogAt(revealed, visible, w, h, 3.5, 3.5);
    expect(centerFog.shroudAlpha).toBe(0);
    expect(centerFog.exploredAlpha).toBe(0);

    // Every unexplored tile center stays 100% opaque shroud
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (revealed[y * w + x] === 0) {
          const f = evaluateFogAt(revealed, visible, w, h, x + 0.5, y + 0.5);
          expect(f.shroudAlpha).toBe(1);
        }
      }
    }

    // Even a single isolated unexplored tile surrounded by visible tiles stays fully concealed at center
    const isolatedRev = new Float32Array(9).fill(1);
    const isolatedVis = new Float32Array(9).fill(1);
    isolatedRev[4] = 0;
    isolatedVis[4] = 0;
    const hiddenCenter = evaluateFogAt(isolatedRev, isolatedVis, 3, 3, 1.5, 1.5);
    expect(hiddenCenter.shroudAlpha).toBe(1);

    // Frontier fringe inside a revealed tile adjacent to unexplored has partial feathering (0 < alpha < 1)
    let sawFeather = false;
    for (let t = 0.05; t <= 0.45; t += 0.05) {
      const f = evaluateFogAt(revealed, visible, w, h, 1 + t, 3.5);
      if (f.shroudAlpha > 0.05 && f.shroudAlpha < 0.95) {
        sawFeather = true;
      }
    }
    expect(sawFeather).toBe(true);
  });
});

describe('terrainBlender caching, headless safety, and assets', () => {
  afterEach(() => {
    resetTerrainBlendCache();
    vi.unstubAllGlobals();
  });

  it('returns null safely without document and handles empty maps', () => {
    const state = createInitialGameState('blend-headless-seed');
    expect(getBlendedTerrainCanvas(state)).toBeNull();
    expect(getFogOverlayCanvas(state)).toBeNull();

    const empty = { ...state, mapWidth: 0, mapHeight: 0, tiles: [], visibility: [] };
    expect(getBlendedTerrainCanvas(empty)).toBeNull();
    expect(getFogOverlayCanvas(empty)).toBeNull();
  });

  it('caches and invalidates fog overlay canvas across visibility updates', () => {
    const state = createInitialGameState('blend-fog-cache');
    const created: Array<{ width: number; height: number; putCount: number }> = [];

    vi.stubGlobal('document', {
      createElement: () => {
        const entry = { width: 0, height: 0, putCount: 0 };
        created.push(entry);
        return {
          get width() {
            return entry.width;
          },
          set width(v: number) {
            entry.width = v;
          },
          get height() {
            return entry.height;
          },
          set height(v: number) {
            entry.height = v;
          },
          getContext: () => ({
            createImageData: (w: number, h: number) => ({
              width: w,
              height: h,
              data: new Uint8ClampedArray(w * h * 4),
            }),
            putImageData: () => {
              entry.putCount++;
            },
          }),
        };
      },
    });

    const first = getFogOverlayCanvas(state);
    expect(first).not.toBeNull();
    expect(created).toHaveLength(1);
    expect(created[0]).toMatchObject({
      width: state.mapWidth * FOG_PIXELS_PER_TILE,
      height: state.mapHeight * FOG_PIXELS_PER_TILE,
      putCount: 1,
    });

    // Second call with identical visibility reuses cache without recomputing
    const second = getFogOverlayCanvas(state);
    expect(second).toBe(first);
    expect(created[0].putCount).toBe(1);

    // Mutating visibility invalidates cache and repaints into the reused canvas
    const nextVis = [...state.visibility];
    nextVis[0] = nextVis[0] === 'visible' ? 'unexplored' : 'visible';
    const third = getFogOverlayCanvas({ ...state, visibility: nextVis });
    expect(third).toBe(first);
    expect(created[0].putCount).toBe(2);
    expect(TERRAIN_PIXELS_PER_TILE).toBeGreaterThanOrEqual(64);
  });

  it('blends seamlessly with mocked textures, survives a single-asset 404, and keeps focal landmarks off adjacent lakes', () => {
    const base = createInitialGameState('blend-pixel-splat');
    // Build a compact 5x5 map with water next to oasis, forest, iron_ridge, clay_basin, hills, and ancient_ruins
    const w = 5;
    const h = 5;
    const tiles = base.tiles.slice(0, w * h).map((t, idx) => ({
      ...t,
      x: idx % w,
      y: Math.floor(idx / w),
      terrain: 'plains' as TerrainType,
    }));
    tiles[1 * w + 1].terrain = 'water';
    tiles[1 * w + 2].terrain = 'oasis';
    tiles[1 * w + 3].terrain = 'forest';
    tiles[2 * w + 1].terrain = 'iron_ridge';
    tiles[2 * w + 2].terrain = 'ancient_ruins';
    tiles[2 * w + 3].terrain = 'clay_basin';
    tiles[3 * w + 2].terrain = 'hills';

    const state = {
      ...base,
      mapWidth: w,
      mapHeight: h,
      tiles,
      visibility: new Array(w * h).fill('visible') as GameState['visibility'],
    };

    const colorByTerrain: Record<string, [number, number, number]> = {
      plains: [110, 128, 60],
      forest: [50, 90, 40],
      hills: [135, 140, 70],
      clay_basin: [175, 115, 70],
      iron_ridge: [120, 112, 100],
      water: [52, 130, 170],
      oasis: [35, 185, 195],
      ancient_ruins: [185, 180, 155],
    };

    type MockImg = {
      src: string;
      decoding: string;
      complete: boolean;
      naturalWidth: number;
      naturalHeight: number;
      width: number;
      height: number;
      onload: (() => void) | null;
      onerror: (() => void) | null;
      rgb: [number, number, number];
    };
    const mockImages: MockImg[] = [];

    class FakeImage {
      decoding = 'async';
      complete = false;
      naturalWidth = 0;
      naturalHeight = 0;
      width = 0;
      height = 0;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      rgb: [number, number, number] = [100, 100, 100];
      private _src = '';
      get src() {
        return this._src;
      }
      set src(url: string) {
        this._src = url;
        const match = url.match(/\/terrain\/([a-z_]+)\.webp$/);
        if (match && colorByTerrain[match[1]]) {
          this.rgb = colorByTerrain[match[1]];
        }
        mockImages.push(this);
      }
    }

    let lastImageData: { width: number; height: number; data: Uint8ClampedArray } | null = null;
    let putCount = 0;

    vi.stubGlobal('Image', FakeImage);
    vi.stubGlobal('document', {
      createElement: () => {
        let cw = 0;
        let ch = 0;
        let drawnRgb: [number, number, number] = [0, 0, 0];
        return {
          get width() {
            return cw;
          },
          set width(v: number) {
            cw = v;
          },
          get height() {
            return ch;
          },
          set height(v: number) {
            ch = v;
          },
          getContext: () => ({
            drawImage: (img: MockImg) => {
              drawnRgb = img.rgb;
            },
            getImageData: (_x: number, _y: number, gw: number, gh: number) => {
              const data = new Uint8ClampedArray(gw * gh * 4);
              for (let i = 0; i < data.length; i += 4) {
                data[i] = drawnRgb[0];
                data[i + 1] = drawnRgb[1];
                data[i + 2] = drawnRgb[2];
                data[i + 3] = 255;
              }
              return { width: gw, height: gh, data };
            },
            createImageData: (gw: number, gh: number) => ({
              width: gw,
              height: gh,
              data: new Uint8ClampedArray(gw * gh * 4),
            }),
            putImageData: (imgData: { width: number; height: number; data: Uint8ClampedArray }) => {
              lastImageData = imgData;
              putCount++;
            },
          }),
        };
      },
    });

    // 1. While sprites are still loading, returns null instead of thrashing partial bakes
    expect(getBlendedTerrainCanvas(state)).toBeNull();
    expect(putCount).toBe(0);

    // 2. Simulate 7 sprites loaded and water.webp failing with 404 -> still blends seamlessly!
    for (const img of mockImages) {
      img.complete = true;
      if (img.src.endsWith('/water.webp')) {
        img.naturalWidth = 0;
        img.naturalHeight = 0;
        img.onerror?.();
      } else {
        img.naturalWidth = 8;
        img.naturalHeight = 8;
        img.width = 8;
        img.height = 8;
        img.onload?.();
      }
    }
    const partialCanvas = getBlendedTerrainCanvas(state);
    expect(partialCanvas).not.toBeNull();
    expect(putCount).toBe(1);
    expect(lastImageData).not.toBeNull();
    expect(lastImageData!.width).toBe(w * TERRAIN_PIXELS_PER_TILE);
    expect(lastImageData!.height).toBe(h * TERRAIN_PIXELS_PER_TILE);

    // 3. Once water.webp loads, cache key updates and re-bakes with all 8 textures
    const waterImg = mockImages.find((m) => m.src.endsWith('/water.webp'))!;
    waterImg.naturalWidth = 8;
    waterImg.naturalHeight = 8;
    waterImg.width = 8;
    waterImg.height = 8;
    waterImg.onload?.();

    const fullCanvas = getBlendedTerrainCanvas(state);
    expect(fullCanvas).toBe(partialCanvas);
    expect(putCount).toBe(2);

    // Repeating call with identical state reuses cache
    expect(getBlendedTerrainCanvas(state)).toBe(fullCanvas);
    expect(putCount).toBe(2);

    // Verify water center (1.5, 1.5) stays strongly blue-dominant (not overwritten by adjacent oasis)
    const ppt = TERRAIN_PIXELS_PER_TILE;
    const waterPx = Math.floor(1.5 * ppt);
    const waterPy = Math.floor(1.5 * ppt);
    const wIdx = (waterPy * lastImageData!.width + waterPx) * 4;
    const wr = lastImageData!.data[wIdx];
    const wb = lastImageData!.data[wIdx + 2];
    expect(wb).toBeGreaterThan(wr + 40);

    // Verify oasis center (2.5, 1.5) renders aqua-teal spring distinct from meadow
    const oasisPx = Math.floor(2.5 * ppt);
    const oasisPy = Math.floor(1.5 * ppt);
    const oIdx = (oasisPy * lastImageData!.width + oasisPx) * 4;
    expect(lastImageData!.data[oIdx + 2]).toBeGreaterThan(140);
  });

  it('ships valid non-empty WebP terrain sprites for every terrain type', () => {
    const root = path.resolve(process.cwd(), 'public/sprites/terrain');
    for (const terrain of Object.keys(TERRAIN_DEFS) as TerrainType[]) {
      const file = path.join(root, `${terrain}.webp`);
      expect(fs.existsSync(file), `Missing terrain sprite ${file}`).toBe(true);
      const buf = fs.readFileSync(file);
      expect(buf.length).toBeGreaterThan(1000);
      expect(buf.subarray(0, 4).toString('ascii')).toBe('RIFF');
      expect(buf.subarray(8, 12).toString('ascii')).toBe('WEBP');
    }
  });

  it('ships valid non-empty WebP forest tree sprites and scatters y-sorted groves clearing villages & lakes', () => {
    const forestDir = path.resolve(process.cwd(), 'public/sprites/forest');
    for (const key of FOREST_SPRITE_KEYS) {
      const file = path.join(forestDir, `${key}.webp`);
      expect(fs.existsSync(file), `Missing forest sprite ${file}`).toBe(true);
      const buf = fs.readFileSync(file);
      expect(buf.length).toBeGreaterThan(1000);
      expect(buf.subarray(0, 4).toString('ascii')).toBe('RIFF');
      expect(buf.subarray(8, 12).toString('ascii')).toBe('WEBP');
    }

    const w = 6;
    const h = 6;
    const tiles: Tile[] = [];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let terrain: TerrainType = 'forest';
        if (x === 0 || y === 0) terrain = 'plains';
        if (x === 4 && y === 4) terrain = 'water';
        tiles.push({
          x,
          y,
          terrain,
          villageId: x === 2 && y === 2 ? 'v_clearing' : null,
          ruinSite: null,
        });
      }
    }

    const gForest = new Float32Array(tiles.map((t) => (t.terrain === 'forest' ? 1 : 0)));
    const gWater = new Float32Array(tiles.map((t) => (t.terrain === 'water' ? 1 : 0)));
    const gIron = new Float32Array(tiles.length);
    const mask = new Uint8Array(tiles.length).fill(4);

    const trees = generateForestPlacements(tiles, w, h, gForest, gWater, gIron, mask);
    expect(trees.length).toBeGreaterThan(20);
    for (let i = 1; i < trees.length; i++) {
      expect(trees[i].wy).toBeGreaterThanOrEqual(trees[i - 1].wy);
    }
    for (const t of trees) {
      expect(Math.hypot(t.wx - 2.5, t.wy - 2.5)).toBeGreaterThanOrEqual(0.57);
      expect(Math.hypot(t.wx - 4.5, t.wy - 4.5)).toBeGreaterThan(0.35);
    }
  });
});
