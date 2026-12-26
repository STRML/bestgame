import {
  FOREST_SPRITE_KEYS,
  getForestSpriteUrl,
  getTerrainSpriteUrl,
  paintedImage,
  paintedImageStatus,
  type ForestSpriteKey,
} from '../sprites';
import type { GameState, TerrainType, Tile, VisibilityState } from '../engine/types';

export const TERRAIN_PIXELS_PER_TILE = 96;
export const FOG_PIXELS_PER_TILE = 12;

const MASK_CLAY = 1;
const MASK_HILLS = 2;
const MASK_FOREST = 4;
const MASK_IRON = 8;
const MASK_WATER = 16;

const FALLBACK_TERRAIN_RGB: Record<TerrainType, readonly [number, number, number]> = {
  plains: [116, 128, 66],
  forest: [64, 92, 48],
  clay_basin: [164, 118, 78],
  iron_ridge: [122, 114, 96],
  hills: [130, 134, 72],
  water: [72, 128, 152],
  oasis: [76, 140, 146],
  ancient_ruins: [148, 144, 122],
};

const TERRAIN_CODE: Record<TerrainType, string> = {
  plains: 'p',
  forest: 'f',
  clay_basin: 'c',
  iron_ridge: 'i',
  oasis: 'o',
  hills: 'h',
  water: 'w',
  ancient_ruins: 'a',
};

const CONTINUOUS_TERRAINS: readonly TerrainType[] = [
  'plains',
  'clay_basin',
  'hills',
  'forest',
  'iron_ridge',
  'water',
];

const ALL_TERRAINS: readonly TerrainType[] = [
  ...CONTINUOUS_TERRAINS,
  'oasis',
  'ancient_ruins',
];

/**
 * World-space repeat period (in tiles) for each continuous painted texture.
 * Non-integer multi-tile periods break any perception of a 1x1 stamp grid while
 * keeping trees, crags, hills, and clay pools proportional to settlement sprites.
 */
const TEXTURE_TILE_PERIOD: Record<TerrainType, number> = {
  plains: 2.6,
  forest: 2.9,
  hills: 2.8,
  clay_basin: 2.6,
  iron_ridge: 2.8,
  water: 2.9,
  oasis: 1,
  ancient_ruins: 1,
};

interface TexturePixels {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

export function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/** Deterministic integer hash mapped to [0, 1). */
export function hash2D(ix: number, iy: number, seed: number): number {
  let h = (Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(seed, 1442695041)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smooth 2D value noise in [0, 1] using quintic fade. */
export function valueNoise2D(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);

  const n00 = hash2D(ix, iy, seed);
  const n10 = hash2D(ix + 1, iy, seed);
  const n01 = hash2D(ix, iy + 1, seed);
  const n11 = hash2D(ix + 1, iy + 1, seed);

  const nx0 = n00 + (n10 - n00) * u;
  const nx1 = n01 + (n11 - n01) * u;
  return nx0 + (nx1 - nx0) * v;
}

/** Two-octave smooth fBm centered around 0 in roughly [-1, 1]. */
export function fbm2(x: number, y: number, seed: number): number {
  const n1 = valueNoise2D(x, y, seed) * 2 - 1;
  const n2 = valueNoise2D(x * 2.07 + 17.3, y * 2.07 - 9.1, seed + 31) * 2 - 1;
  return n1 * 0.68 + n2 * 0.32;
}

/**
 * Samples a tile-grid scalar field smoothly using tile centers `(tx + 0.5, ty + 0.5)`
 * as bilinear interpolation knots, clamping cleanly at continent borders.
 */
export function sampleTileField(
  grid: Float32Array,
  mapWidth: number,
  mapHeight: number,
  wx: number,
  wy: number
): number {
  const gx = wx - 0.5;
  const gy = wy - 0.5;
  const x0 = Math.floor(gx);
  const y0 = Math.floor(gy);
  const fx = gx - x0;
  const fy = gy - y0;

  // Slightly S-curved interpolation weights keep tile centers clean while curving edges organically
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);

  const cx0 = x0 < 0 ? 0 : x0 >= mapWidth ? mapWidth - 1 : x0;
  const cx1 = x0 + 1 < 0 ? 0 : x0 + 1 >= mapWidth ? mapWidth - 1 : x0 + 1;
  const cy0 = y0 < 0 ? 0 : y0 >= mapHeight ? mapHeight - 1 : y0;
  const cy1 = y0 + 1 < 0 ? 0 : y0 + 1 >= mapHeight ? mapHeight - 1 : y0 + 1;

  const v00 = grid[cy0 * mapWidth + cx0];
  const v10 = grid[cy0 * mapWidth + cx1];
  const v01 = grid[cy1 * mapWidth + cx0];
  const v11 = grid[cy1 * mapWidth + cx1];

  const vx0 = v00 + (v10 - v00) * sx;
  const vx1 = v01 + (v11 - v01) * sx;
  return vx0 + (vx1 - vx0) * sy;
}

/**
 * Computes fog-of-war shroud opacity (opaque dark cover over unexplored tiles)
 * and explored-memory veil opacity (warm sepia-slate tint over explored tiles).
 *
 * Shroud stays opaque across unexplored tiles and feathers strictly into the outer
 * fringe of adjacent revealed tiles so fog-of-war never leaks hidden terrain.
 */
export function evaluateFogAt(
  revealedGrid: Float32Array,
  visibleGrid: Float32Array,
  mapWidth: number,
  mapHeight: number,
  wx: number,
  wy: number
): { shroudAlpha: number; exploredAlpha: number } {
  const fRevealed = sampleTileField(revealedGrid, mapWidth, mapHeight, wx, wy);
  const mist = fbm2(wx * 2.15, wy * 2.15, 907);

  // Gently domain-warp active-vision edge so straight visible/explored borders flow organically
  const dwFx = fbm2(wx * 1.35 + 4.2, wy * 1.35 - 3.1, 919) * 0.14;
  const dwFy = fbm2(wx * 1.35 - 7.8, wy * 1.35 + 5.4, 947) * 0.14;
  const fVisible = sampleTileField(visibleGrid, mapWidth, mapHeight, wx + dwFx, wy + dwFy);

  // At unexplored center fRevealed = 0 -> shroud = 1.
  // On the exact border (fRevealed = 0.5) shroud stays >= 0.90 to prevent leakage,
  // then feathers organically over the outer ~30% rim of revealed frontier tiles.
  const shroudAlpha = 1 - smoothstep(0.49, 0.84, fRevealed + mist * 0.065);
  const clearFactor = smoothstep(0.24, 0.76, fVisible + mist * 0.085);
  const exploredAlpha = (1 - shroudAlpha) * (1 - clearFactor);
  return { shroudAlpha, exploredAlpha };
}

function buildOccupancyGrid(tiles: Tile[], terrain: TerrainType): Float32Array {
  const arr = new Float32Array(tiles.length);
  for (let i = 0; i < tiles.length; i++) {
    arr[i] = tiles[i].terrain === terrain ? 1 : 0;
  }
  return arr;
}

function terrainSignature(state: GameState): string {
  let sig = `${state.mapWidth}x${state.mapHeight}:`;
  for (let i = 0; i < state.tiles.length; i++) {
    const t = state.tiles[i];
    sig += TERRAIN_CODE[t.terrain];
    if (t.villageId) sig += '*';
  }
  return sig;
}

export interface ForestPlacement {
  wx: number;
  wy: number;
  sprite: ForestSpriteKey;
  sizeTiles: number;
  flipX: boolean;
}

const INTERIOR_FOREST_POOL: readonly ForestSpriteKey[] = [
  'mixed_copse',
  'pine_cluster',
  'oak_cluster',
  'pine_tall',
  'oak_broad',
  'mixed_copse',
  'pine_cluster',
  'oak_broad',
];

const EDGE_FOREST_POOL: readonly ForestSpriteKey[] = [
  'edge_bush',
  'pine_tall',
  'edge_bush',
  'oak_broad',
  'pine_cluster',
];

/**
 * Deterministically scatters y-sorted hand-painted medieval tree & grove sprites
 * across forest tiles, tapering organically at woodland borders and clearing space
 * around settlements, lakes, ruins, and oases so no trees are ever sliced in half.
 */
export function generateForestPlacements(
  tiles: Tile[],
  mapWidth: number,
  mapHeight: number,
  gForest: Float32Array,
  gWater: Float32Array,
  gIron: Float32Array,
  tileMask: Uint8Array
): ForestPlacement[] {
  const clearings: { x: number; y: number; rSq: number }[] = [];
  for (let i = 0; i < tiles.length; i++) {
    const t = tiles[i];
    if (t.villageId) {
      clearings.push({ x: t.x + 0.5, y: t.y + 0.5, rSq: 0.58 * 0.58 });
    } else if (t.terrain === 'ancient_ruins' || t.terrain === 'oasis') {
      clearings.push({ x: t.x + 0.5, y: t.y + 0.5, rSq: 0.48 * 0.48 });
    }
  }

  const placements: ForestPlacement[] = [];
  // 2x2 sub-cell jittered grid per tile (~3.5-4.0 trees/clusters per full forest tile)
  const subDiv = 2;
  const subStep = 1 / subDiv;

  for (let ty = 0; ty < mapHeight; ty++) {
    const row = ty * mapWidth;
    for (let tx = 0; tx < mapWidth; tx++) {
      if ((tileMask[row + tx] & MASK_FOREST) === 0) continue;

      for (let sy = 0; sy < subDiv; sy++) {
        for (let sx = 0; sx < subDiv; sx++) {
          const cellX = tx * subDiv + sx;
          const cellY = ty * subDiv + sy;
          const jx = 0.14 + hash2D(cellX, cellY, 1301) * 0.72;
          const jy = 0.14 + hash2D(cellX, cellY, 1409) * 0.72;
          const wx = tx + (sx + jx) * subStep;
          const wy = ty + (sy + jy) * subStep;

          // Keep tree canopies inside the continent frame
          if (wx < 0.22 || wx > mapWidth - 0.22 || wy < 0.34 || wy > mapHeight - 0.16) {
            continue;
          }

          const dwX = fbm2(wx * 1.45, wy * 1.45, 101) * 0.19;
          const dwY = fbm2(wx * 1.45 + 11.7, wy * 1.45 - 6.3, 211) * 0.19;
          const fForest = sampleTileField(gForest, mapWidth, mapHeight, wx + dwX, wy + dwY);
          if (fForest < 0.32) continue;

          // Keep trees out of water/wet sandy banks and steep iron cliffs
          const fWater = sampleTileField(gWater, mapWidth, mapHeight, wx + dwX * 1.15, wy + dwY * 1.15);
          if (fWater > 0.30) continue;
          const fIron = sampleTileField(gIron, mapWidth, mapHeight, wx + dwX, wy + dwY);
          if (fIron > 0.48) continue;

          // Keep clean organic clearings around settlements, ruins, and oases
          let inClearing = false;
          for (let ci = 0; ci < clearings.length; ci++) {
            const c = clearings[ci];
            const dx = wx - c.x;
            const dy = wy - c.y;
            if (dx * dx + dy * dy < c.rSq) {
              inClearing = true;
              break;
            }
          }
          if (inClearing) continue;

          const densityRoll = hash2D(cellX, cellY, 1511);
          const isEdge = fForest < 0.62;
          // Thin gracefully along woodland edges; keep interior lush and full
          const keepProb = isEdge ? smoothstep(0.30, 0.64, fForest) * 0.85 : 0.92;
          if (densityRoll > keepProb) continue;

          const speciesRoll = hash2D(cellX, cellY, 1607);
          const pool = isEdge ? EDGE_FOREST_POOL : INTERIOR_FOREST_POOL;
          const sprite = pool[Math.floor(speciesRoll * pool.length) % pool.length];

          const scaleRoll = hash2D(cellX, cellY, 1709);
          let sizeTiles: number;
          if (sprite === 'edge_bush') {
            sizeTiles = 0.48 + scaleRoll * 0.22;
          } else if (sprite === 'pine_tall') {
            sizeTiles = (isEdge ? 0.54 : 0.66) + scaleRoll * 0.24;
          } else if (sprite === 'oak_broad') {
            sizeTiles = (isEdge ? 0.56 : 0.68) + scaleRoll * 0.24;
          } else {
            // Multi-tree clusters (pine_cluster, oak_cluster, mixed_copse)
            sizeTiles = (isEdge ? 0.66 : 0.78) + scaleRoll * 0.26;
          }

          const flipX = hash2D(cellX, cellY, 1811) > 0.5;
          placements.push({ wx, wy, sprite, sizeTiles, flipX });
        }
      }
    }
  }

  // Painter's algorithm: northernmost trunks draw first so southern crowns overlap cleanly
  placements.sort((a, b) => a.wy - b.wy || a.wx - b.wx);
  return placements;
}

function visibilitySignature(visibility: VisibilityState[], w: number, h: number): string {
  let sig = `${w}x${h}:`;
  for (let i = 0; i < visibility.length; i++) {
    const v = visibility[i];
    sig += v === 'visible' ? '2' : v === 'explored' ? '1' : '0';
  }
  return sig;
}

const texturePixelCache = new WeakMap<HTMLImageElement, TexturePixels>();

function extractTexturePixels(img: HTMLImageElement): TexturePixels | null {
  const cached = texturePixelCache.get(img);
  if (cached) return cached;
  if (typeof document === 'undefined') return null;

  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  if (w <= 0 || h <= 0) return null;

  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;
  const entry: TexturePixels = { width: w, height: h, data };
  texturePixelCache.set(img, entry);
  return entry;
}

function sampleWrapped(
  tex: TexturePixels,
  u: number,
  v: number,
  out: [number, number, number]
): void {
  const w = tex.width;
  const h = tex.height;
  const d = tex.data;

  // Wrap u, v cleanly into [0, 1)
  const wu = ((u % 1) + 1) % 1;
  const wv = ((v % 1) + 1) % 1;
  const px = wu * w;
  const py = wv * h;
  const x0 = Math.floor(px) % w;
  const y0 = Math.floor(py) % h;
  const x1 = (x0 + 1) % w;
  const y1 = (y0 + 1) % h;
  const fx = px - Math.floor(px);
  const fy = py - Math.floor(py);

  const i00 = (y0 * w + x0) * 4;
  const i10 = (y0 * w + x1) * 4;
  const i01 = (y1 * w + x0) * 4;
  const i11 = (y1 * w + x1) * 4;

  const w00 = (1 - fx) * (1 - fy);
  const w10 = fx * (1 - fy);
  const w01 = (1 - fx) * fy;
  const w11 = fx * fy;

  out[0] = d[i00] * w00 + d[i10] * w10 + d[i01] * w01 + d[i11] * w11;
  out[1] = d[i00 + 1] * w00 + d[i10 + 1] * w10 + d[i01 + 1] * w01 + d[i11 + 1] * w11;
  out[2] = d[i00 + 2] * w00 + d[i10 + 2] * w10 + d[i01 + 2] * w01 + d[i11 + 2] * w11;
}

function sampleClamped(
  tex: TexturePixels,
  u: number,
  v: number,
  out: [number, number, number]
): void {
  const w = tex.width;
  const h = tex.height;
  const d = tex.data;

  const px = clamp01(u) * (w - 1);
  const py = clamp01(v) * (h - 1);
  const x0 = Math.floor(px);
  const y0 = Math.floor(py);
  const x1 = x0 + 1 < w ? x0 + 1 : w - 1;
  const y1 = y0 + 1 < h ? y0 + 1 : h - 1;
  const fx = px - x0;
  const fy = py - y0;

  const i00 = (y0 * w + x0) * 4;
  const i10 = (y0 * w + x1) * 4;
  const i01 = (y1 * w + x0) * 4;
  const i11 = (y1 * w + x1) * 4;

  const w00 = (1 - fx) * (1 - fy);
  const w10 = fx * (1 - fy);
  const w01 = (1 - fx) * fy;
  const w11 = fx * fy;

  out[0] = d[i00] * w00 + d[i10] * w10 + d[i01] * w01 + d[i11] * w11;
  out[1] = d[i00 + 1] * w00 + d[i10 + 1] * w10 + d[i01 + 1] * w01 + d[i11 + 1] * w11;
  out[2] = d[i00 + 2] * w00 + d[i10 + 2] * w10 + d[i01 + 2] * w01 + d[i11 + 2] * w11;
}

function makeSolidTexture(rgb: readonly [number, number, number]): TexturePixels {
  return {
    width: 1,
    height: 1,
    data: new Uint8ClampedArray([rgb[0], rgb[1], rgb[2], 255]),
  };
}

let cachedTerrainKey = '';
let cachedTerrainCanvas: HTMLCanvasElement | null = null;

/**
 * Returns a cached offscreen canvas holding the entire seamlessly-blended continent
 * terrain, or `null` while painted terrain sprites are still loading (or in SSR).
 * If a subset of terrain sprites fail to load over a flaky network, blends all loaded
 * sprites seamlessly and synthesizes harmonized base tones for any failed biome.
 */
export function getBlendedTerrainCanvas(state: GameState): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;

  const mapW = state.mapWidth;
  const mapH = state.mapHeight;
  if (mapW <= 0 || mapH <= 0 || state.tiles.length < mapW * mapH) return null;

  const textures: Partial<Record<TerrainType, TexturePixels>> = {};
  let loadedCount = 0;
  let loadedMask = 0;
  let anyLoading = false;

  for (let ti = 0; ti < ALL_TERRAINS.length; ti++) {
    const id = ALL_TERRAINS[ti];
    const url = getTerrainSpriteUrl(id);
    const status = paintedImageStatus(url);
    if (status === 'loading') {
      anyLoading = true;
      continue;
    }
    if (status === 'loaded') {
      const img = paintedImage(url);
      const pix = img ? extractTexturePixels(img) : null;
      if (pix) {
        textures[id] = pix;
        loadedCount++;
        loadedMask |= 1 << ti;
      }
    }
  }

  const forestImages: Partial<Record<ForestSpriteKey, HTMLImageElement>> = {};
  let forestMask = 0;
  for (let fi = 0; fi < FOREST_SPRITE_KEYS.length; fi++) {
    const fk = FOREST_SPRITE_KEYS[fi];
    const url = getForestSpriteUrl(fk);
    const status = paintedImageStatus(url);
    if (status === 'loading') {
      anyLoading = true;
      continue;
    }
    if (status === 'loaded') {
      const img = paintedImage(url);
      if (img) {
        forestImages[fk] = img;
        forestMask |= 1 << fi;
      }
    }
  }

  // Wait for in-flight sprites to finish settling (all terrain + forest sprites already kicked off above)
  if (anyLoading || loadedCount === 0) return null;

  const key = `${loadedMask}:${forestMask}:${terrainSignature(state)}`;
  if (cachedTerrainCanvas && cachedTerrainKey === key) {
    return cachedTerrainCanvas;
  }

  // Fill any failed continuous biome with a harmonized solid fallback so blending never collapses
  for (const id of CONTINUOUS_TERRAINS) {
    if (!textures[id]) {
      textures[id] = makeSolidTexture(FALLBACK_TERRAIN_RGB[id]);
    }
  }

  const ppt = TERRAIN_PIXELS_PER_TILE;
  const canvasW = mapW * ppt;
  const canvasH = mapH * ppt;

  const canvas = cachedTerrainCanvas ?? document.createElement('canvas');
  if (canvas.width !== canvasW || canvas.height !== canvasH) {
    canvas.width = canvasW;
    canvas.height = canvasH;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const imgData = ctx.createImageData(canvasW, canvasH);
  const out = imgData.data;

  const gClay = buildOccupancyGrid(state.tiles, 'clay_basin');
  const gHills = buildOccupancyGrid(state.tiles, 'hills');
  const gForest = buildOccupancyGrid(state.tiles, 'forest');
  const gIron = buildOccupancyGrid(state.tiles, 'iron_ridge');
  const gWater = buildOccupancyGrid(state.tiles, 'water');

  // Precompute 3x3 neighborhood biome presence bitmask per tile.
  // Because domain warp + NW shadow offset <= 0.36 tiles, pixels inside tile (tx, ty)
  // can only sample tile fields within [tx-1..tx+1, ty-1..ty+1].
  const tileMask = new Uint8Array(mapW * mapH);
  for (let ty = 0; ty < mapH; ty++) {
    for (let tx = 0; tx < mapW; tx++) {
      let m = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = ty + dy < 0 ? 0 : ty + dy >= mapH ? mapH - 1 : ty + dy;
        const row = ny * mapW;
        for (let dx = -1; dx <= 1; dx++) {
          const nx = tx + dx < 0 ? 0 : tx + dx >= mapW ? mapW - 1 : tx + dx;
          const ni = row + nx;
          if (gClay[ni] > 0) m |= MASK_CLAY;
          if (gHills[ni] > 0) m |= MASK_HILLS;
          if (gForest[ni] > 0) m |= MASK_FOREST;
          if (gIron[ni] > 0) m |= MASK_IRON;
          if (gWater[ni] > 0) m |= MASK_WATER;
        }
      }
      tileMask[ty * mapW + tx] = m;
    }
  }

  // Precompute smooth low-frequency noise fields at 1/4 resolution (4 px spacing)
  // for 16x fewer fbm2 evaluations with visually identical smooth domain warp & sunlight.
  const noiseStep = 4;
  const invNoiseStep = 1 / noiseStep;
  const nw = Math.floor(canvasW / noiseStep) + 2;
  const nh = Math.floor(canvasH / noiseStep) + 2;
  const dwXGrid = new Float32Array(nw * nh);
  const dwYGrid = new Float32Array(nw * nh);
  const mlGrid = new Float32Array(nw * nh);
  const invPpt = 1 / ppt;

  for (let ny = 0; ny < nh; ny++) {
    const wy = (ny * noiseStep + 0.5) * invPpt;
    const row = ny * nw;
    for (let nx = 0; nx < nw; nx++) {
      const wx = (nx * noiseStep + 0.5) * invPpt;
      const ni = row + nx;
      dwXGrid[ni] = fbm2(wx * 1.45, wy * 1.45, 101) * 0.19;
      dwYGrid[ni] = fbm2(wx * 1.45 + 11.7, wy * 1.45 - 6.3, 211) * 0.19;
      mlGrid[ni] = fbm2(wx * 0.24, wy * 0.24, 733);
    }
  }

  // Collect focal landmark tiles (oasis + ancient_ruins) for localized blending
  const focalTiles: Tile[] = [];
  for (let i = 0; i < state.tiles.length; i++) {
    const t = state.tiles[i];
    if (t.terrain === 'oasis' || t.terrain === 'ancient_ruins') {
      focalTiles.push(t);
    }
  }

  const tPlains = textures.plains!;
  const tClay = textures.clay_basin!;
  const tHills = textures.hills!;
  const tForest = textures.forest!;
  const tIron = textures.iron_ridge!;
  const tWater = textures.water!;

  const pPlains = 1 / TEXTURE_TILE_PERIOD.plains;
  const pClay = 1 / TEXTURE_TILE_PERIOD.clay_basin;
  const pHills = 1 / TEXTURE_TILE_PERIOD.hills;
  const pForest = 1 / TEXTURE_TILE_PERIOD.forest;
  const pIron = 1 / TEXTURE_TILE_PERIOD.iron_ridge;
  const pWater = 1 / TEXTURE_TILE_PERIOD.water;

  const sample: [number, number, number] = [0, 0, 0];

  // Base multi-layer terrain splatting pass
  for (let py = 0; py < canvasH; py++) {
    const wy = (py + 0.5) * invPpt;
    const ty = Math.floor(py * invPpt);
    const tyRow = ty * mapW;
    const ny0 = py >> 2;
    const fyN = (py - (ny0 << 2)) * invNoiseStep;
    const nRow0 = ny0 * nw;
    const nRow1 = nRow0 + nw;
    const rowOff = py * canvasW * 4;

    for (let px = 0; px < canvasW; px++) {
      const wx = (px + 0.5) * invPpt;
      const tx = Math.floor(px * invPpt);
      const nx0 = px >> 2;
      const fxN = (px - (nx0 << 2)) * invNoiseStep;

      const ni00 = nRow0 + nx0;
      const ni10 = ni00 + 1;
      const ni01 = nRow1 + nx0;
      const ni11 = ni01 + 1;
      const nw00 = (1 - fxN) * (1 - fyN);
      const nw10 = fxN * (1 - fyN);
      const nw01 = (1 - fxN) * fyN;
      const nw11 = fxN * fyN;

      const dwX =
        dwXGrid[ni00] * nw00 + dwXGrid[ni10] * nw10 + dwXGrid[ni01] * nw01 + dwXGrid[ni11] * nw11;
      const dwY =
        dwYGrid[ni00] * nw00 + dwYGrid[ni10] * nw10 + dwYGrid[ni01] * nw01 + dwYGrid[ni11] * nw11;
      const macroLight =
        mlGrid[ni00] * nw00 + mlGrid[ni10] * nw10 + mlGrid[ni01] * nw01 + mlGrid[ni11] * nw11;

      // 0. Continuous seamless meadow base
      sampleWrapped(tPlains, wx * pPlains, wy * pPlains, sample);
      let r = sample[0];
      let g = sample[1];
      let b = sample[2];

      const m = tileMask[tyRow + tx];
      if (m !== 0) {
        const swx = wx + dwX;
        const swy = wy + dwY;

        // Shared bilinear interpolation indices & weights at (swx, swy)
        const gx = swx - 0.5;
        const gy = swy - 0.5;
        const x0 = Math.floor(gx);
        const y0 = Math.floor(gy);
        const fx = gx - x0;
        const fy = gy - y0;
        const sx = fx * fx * (3 - 2 * fx);
        const sy = fy * fy * (3 - 2 * fy);
        const cx0 = x0 < 0 ? 0 : x0 >= mapW ? mapW - 1 : x0;
        const cx1 = x0 + 1 < 0 ? 0 : x0 + 1 >= mapW ? mapW - 1 : x0 + 1;
        const cy0 = y0 < 0 ? 0 : y0 >= mapH ? mapH - 1 : y0;
        const cy1 = y0 + 1 < 0 ? 0 : y0 + 1 >= mapH ? mapH - 1 : y0 + 1;
        const i00 = cy0 * mapW + cx0;
        const i10 = cy0 * mapW + cx1;
        const i01 = cy1 * mapW + cx0;
        const i11 = cy1 * mapW + cx1;
        const w00 = (1 - sx) * (1 - sy);
        const w10 = sx * (1 - sy);
        const w01 = (1 - sx) * sy;
        const w11 = sx * sy;

        // 1. Clay Basin layer
        if (m & MASK_CLAY) {
          const fClay = gClay[i00] * w00 + gClay[i10] * w10 + gClay[i01] * w01 + gClay[i11] * w11;
          if (fClay > 0.28) {
            const wClay = smoothstep(0.30, 0.64, fClay);
            sampleWrapped(tClay, wx * pClay, wy * pClay, sample);
            r += (sample[0] - r) * wClay;
            g += (sample[1] - g) * wClay;
            b += (sample[2] - b) * wClay;
            // Subtle damp-earth rim darkening where clay meets grass
            const rim = wClay * (1 - wClay) * 0.24;
            r *= 1 - rim * 0.28;
            g *= 1 - rim * 0.32;
            b *= 1 - rim * 0.36;
          }
        }

        // Lazily compute NW slope/shadow sample weights only when elevated biomes are nearby
        let ni00NW = 0;
        let ni10NW = 0;
        let ni01NW = 0;
        let ni11NW = 0;
        let nw00S = 0;
        let nw10S = 0;
        let nw01S = 0;
        let nw11S = 0;
        if (m & (MASK_HILLS | MASK_FOREST | MASK_IRON)) {
          const gxN = swx - 0.63;
          const gyN = swy - 0.63;
          const nx0S = Math.floor(gxN);
          const ny0S = Math.floor(gyN);
          const fxS = gxN - nx0S;
          const fyS = gyN - ny0S;
          const sxS = fxS * fxS * (3 - 2 * fxS);
          const syS = fyS * fyS * (3 - 2 * fyS);
          const ncx0 = nx0S < 0 ? 0 : nx0S >= mapW ? mapW - 1 : nx0S;
          const ncx1 = nx0S + 1 < 0 ? 0 : nx0S + 1 >= mapW ? mapW - 1 : nx0S + 1;
          const ncy0 = ny0S < 0 ? 0 : ny0S >= mapH ? mapH - 1 : ny0S;
          const ncy1 = ny0S + 1 < 0 ? 0 : ny0S + 1 >= mapH ? mapH - 1 : ny0S + 1;
          ni00NW = ncy0 * mapW + ncx0;
          ni10NW = ncy0 * mapW + ncx1;
          ni01NW = ncy1 * mapW + ncx0;
          ni11NW = ncy1 * mapW + ncx1;
          nw00S = (1 - sxS) * (1 - syS);
          nw10S = sxS * (1 - syS);
          nw01S = (1 - sxS) * syS;
          nw11S = sxS * syS;
        }

        // 2. Rolling Hills layer with gentle NW sunlit slope / SE shadow relief
        if (m & MASK_HILLS) {
          const fHills =
            gHills[i00] * w00 + gHills[i10] * w10 + gHills[i01] * w01 + gHills[i11] * w11;
          if (fHills > 0.26) {
            const wHills = smoothstep(0.28, 0.62, fHills);
            sampleWrapped(tHills, wx * pHills, wy * pHills, sample);
            const fHillsNW =
              gHills[ni00NW] * nw00S +
              gHills[ni10NW] * nw10S +
              gHills[ni01NW] * nw01S +
              gHills[ni11NW] * nw11S;
            const slope = (fHills - fHillsNW) * 0.28 * (1 - wHills * 0.5);
            const lightMult = 1 + slope;
            r += (sample[0] * lightMult - r) * wHills;
            g += (sample[1] * lightMult - g) * wHills;
            b += (sample[2] * (1 + slope * 0.85) - b) * wHills;
          }
        }

        // 3. Woodland Mossy Floor layer (organic dappled undergrowth; 3D trees stamped in Step 8)
        if (m & MASK_FOREST) {
          const fForest =
            gForest[i00] * w00 + gForest[i10] * w10 + gForest[i01] * w01 + gForest[i11] * w11;
          const fForestNW =
            gForest[ni00NW] * nw00S +
            gForest[ni10NW] * nw10S +
            gForest[ni01NW] * nw01S +
            gForest[ni11NW] * nw11S;
          if (fForest > 0.22 || fForestNW > 0.28) {
            const canopyEdge =
              fForest > 0.86 && fForestNW > 0.86 ? 0 : fbm2(wx * 4.1, wy * 4.1, 409) * 0.11;
            const wForest = smoothstep(0.28, 0.62, fForest + canopyEdge);

            // Soft ambient canopy shadow cast toward SE onto surrounding meadow
            const shadowMask =
              wForest >= 0.995
                ? 0
                : smoothstep(0.36, 0.68, fForestNW + canopyEdge * 0.6) * (1 - wForest);
            if (shadowMask > 0.005) {
              const sh = 1 - shadowMask * 0.18;
              r *= sh;
              g *= sh * 1.01;
              b *= sh * 0.98;
            }

            if (wForest > 0.005) {
              sampleWrapped(tForest, wx * pForest, wy * pForest, sample);
              r += (sample[0] - r) * wForest;
              g += (sample[1] - g) * wForest;
              b += (sample[2] - b) * wForest;
            }
          }
        }

        // 4. Iron Ridge mountain layer (SE cast shadow + warm scree skirt + craggy ridge)
        if (m & MASK_IRON) {
          const fIron =
            gIron[i00] * w00 + gIron[i10] * w10 + gIron[i01] * w01 + gIron[i11] * w11;
          const fIronNW =
            gIron[ni00NW] * nw00S +
            gIron[ni10NW] * nw10S +
            gIron[ni01NW] * nw01S +
            gIron[ni11NW] * nw11S;
          if (fIron > 0.18 || fIronNW > 0.26) {
            const rockEdge =
              fIron > 0.86 && fIronNW > 0.86 ? 0 : fbm2(wx * 3.8, wy * 3.8, 521) * 0.10;
            const wIron = smoothstep(0.34, 0.58, fIron + rockEdge);

            // Cast mountain shadow to SE
            const mShadow =
              wIron >= 0.995
                ? 0
                : smoothstep(0.35, 0.68, fIronNW + rockEdge * 0.5) * (1 - wIron);
            if (mShadow > 0.005) {
              const sh = 1 - mShadow * 0.26;
              r *= sh;
              g *= sh;
              b *= sh * 1.02;
            }

            // Subtle earthy gravel scree skirt between meadow and cliffs
            const wScree =
              wIron >= 0.995
                ? 0
                : smoothstep(0.20, 0.44, fIron + rockEdge * 0.5) * (1 - wIron) * 0.36;
            if (wScree > 0.005) {
              r += (132 - r) * wScree;
              g += (118 - g) * wScree;
              b += (92 - b) * wScree;
            }

            if (wIron > 0.005) {
              sampleWrapped(tIron, wx * pIron, wy * pIron, sample);
              const rim = (fIron - fIronNW) * 0.22;
              r += (sample[0] * (1 + rim) - r) * wIron;
              g += (sample[1] * (1 + rim * 0.95) - g) * wIron;
              b += (sample[2] * (1 + rim * 0.85) - b) * wIron;
            }
          }
        }

        // 5. Water & Painted Shoreline layer (sandy bank -> wet rim -> shallow aqua -> deep cerulean)
        if (m & MASK_WATER) {
          const fWater = sampleTileField(gWater, mapW, mapH, wx + dwX * 1.15, wy + dwY * 1.15);
          if (fWater > 0.24) {
            // Warm ochre riverbank / sandy beach matching village-valley.webp
            const bankMask = smoothstep(0.25, 0.44, fWater) * (1 - smoothstep(0.47, 0.55, fWater));
            if (bankMask > 0.005) {
              const wet = smoothstep(0.41, 0.49, fWater);
              const bankR = 176 - wet * 38;
              const bankG = 142 - wet * 32;
              const bankB = 96 - wet * 24;
              const strength = bankMask * 0.78;
              r += (bankR - r) * strength;
              g += (bankG - g) * strength;
              b += (bankB - b) * strength;
            }

            if (fWater > 0.45) {
              const wWater = smoothstep(0.455, 0.535, fWater);
              sampleWrapped(tWater, wx * pWater, wy * pWater, sample);

              // Shallow sunlit turquoise tint along coastline, deeper blue in lake interior
              const shallow = 1 - smoothstep(0.48, 0.74, fWater);
              const deep = smoothstep(0.74, 0.98, fWater);
              let wr = sample[0] * (1 - deep * 0.14) + shallow * 16;
              let wg = sample[1] * (1 - deep * 0.09) + shallow * 26;
              let wb = sample[2] * (1 - deep * 0.04) + shallow * 18;

              // Subtle pale shoreline water ripple right along the edge contour
              const foamDist = Math.abs(fWater - 0.505);
              if (foamDist < 0.045) {
                const foam = 1 - foamDist / 0.045;
                const foamAmt = foam * foam * 0.24;
                wr += (226 - wr) * foamAmt;
                wg += (240 - wg) * foamAmt;
                wb += (242 - wb) * foamAmt;
              }

              r += (wr - r) * wWater;
              g += (wg - g) * wWater;
              b += (wb - b) * wWater;
            }
          }
        }
      }

      // 6. Continent-wide macro sunlit/cloud-drift unity pass (unifies all biomes under one sky)
      const sunShift = 1 + macroLight * 0.055;
      const warmTint = macroLight > 0 ? macroLight * 4.5 : macroLight * 2.5;
      const idx = rowOff + px * 4;
      out[idx] = r * sunShift + warmTint;
      out[idx + 1] = g * sunShift + warmTint * 0.6;
      out[idx + 2] = b * sunShift - warmTint * 0.45;
      out[idx + 3] = 255;
    }
  }

  // 7. Localized focal biome pass: oasis springs & ancient ruin clearings feathered tightly
  // inside their tile footprint so baked grass margins never stamp over adjacent lakes or forests.
  for (const tile of focalTiles) {
    const tex = textures[tile.terrain];
    if (!tex) continue;
    const cx = tile.x + 0.5;
    const cy = tile.y + 0.5;
    const radiusTiles = 0.52;
    const innerEdge = tile.terrain === 'oasis' ? 0.28 : 0.31;
    const outerEdge = tile.terrain === 'oasis' ? 0.45 : 0.46;
    const span = 1.04;
    const invSpan = 1 / span;
    const tileHasNearbyWater = (tileMask[tile.y * mapW + tile.x] & MASK_WATER) !== 0;

    const minPx = Math.max(0, Math.floor((cx - radiusTiles) * ppt));
    const maxPx = Math.min(canvasW - 1, Math.ceil((cx + radiusTiles) * ppt));
    const minPy = Math.max(0, Math.floor((cy - radiusTiles) * ppt));
    const maxPy = Math.min(canvasH - 1, Math.ceil((cy + radiusTiles) * ppt));

    for (let py = minPy; py <= maxPy; py++) {
      const wy = (py + 0.5) * invPpt;
      const dy = wy - cy;
      const ny0 = py >> 2;
      const fyN = (py - (ny0 << 2)) * invNoiseStep;
      const nRow0 = ny0 * nw;
      const nRow1 = nRow0 + nw;
      const rowOff = py * canvasW * 4;

      for (let px = minPx; px <= maxPx; px++) {
        const wx = (px + 0.5) * invPpt;
        const dx = wx - cx;
        const dist = Math.hypot(dx, dy);
        if (dist >= radiusTiles) continue;

        const wobble = fbm2(wx * 3.1, wy * 3.1, 829) * 0.045;
        let alpha = 1 - smoothstep(innerEdge, outerEdge, dist + wobble);
        if (alpha <= 0.005) continue;

        const nx0 = px >> 2;
        const fxN = (px - (nx0 << 2)) * invNoiseStep;
        const ni00 = nRow0 + nx0;
        const ni10 = ni00 + 1;
        const ni01 = nRow1 + nx0;
        const ni11 = ni01 + 1;
        const nw00 = (1 - fxN) * (1 - fyN);
        const nw10 = fxN * (1 - fyN);
        const nw01 = (1 - fxN) * fyN;
        const nw11 = fxN * fyN;

        if (tileHasNearbyWater) {
          const dwX =
            dwXGrid[ni00] * nw00 +
            dwXGrid[ni10] * nw10 +
            dwXGrid[ni01] * nw01 +
            dwXGrid[ni11] * nw11;
          const dwY =
            dwYGrid[ni00] * nw00 +
            dwYGrid[ni10] * nw10 +
            dwYGrid[ni01] * nw01 +
            dwYGrid[ni11] * nw11;
          const fWater = sampleTileField(gWater, mapW, mapH, wx + dwX * 1.15, wy + dwY * 1.15);
          alpha *= 1 - smoothstep(0.44, 0.54, fWater);
          if (alpha <= 0.005) continue;
        }

        const u = dx * invSpan + 0.5;
        const v = dy * invSpan + 0.5;
        if (u < 0 || u > 1 || v < 0 || v > 1) continue;

        sampleClamped(tex, u, v, sample);
        const macroLight =
          mlGrid[ni00] * nw00 + mlGrid[ni10] * nw10 + mlGrid[ni01] * nw01 + mlGrid[ni11] * nw11;
        const sunShift = 1 + macroLight * 0.055;
        const warmTint = macroLight > 0 ? macroLight * 4.5 : macroLight * 2.5;
        const sr = sample[0] * sunShift + warmTint;
        const sg = sample[1] * sunShift + warmTint * 0.6;
        const sb = sample[2] * sunShift - warmTint * 0.45;

        const idx = rowOff + px * 4;
        out[idx] += (sr - out[idx]) * alpha;
        out[idx + 1] += (sg - out[idx + 1]) * alpha;
        out[idx + 2] += (sb - out[idx + 2]) * alpha;
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);

  // 8. Y-sorted hand-painted 3/4 isometric medieval tree & grove sprites on forest tiles
  if (forestMask !== 0) {
    const availableKeys = FOREST_SPRITE_KEYS.filter((k) => Boolean(forestImages[k]));
    if (availableKeys.length > 0) {
      const placements = generateForestPlacements(
        state.tiles,
        mapW,
        mapH,
        gForest,
        gWater,
        gIron,
        tileMask
      );

      const hasFull2D =
        typeof ctx.save === 'function' &&
        typeof ctx.restore === 'function' &&
        typeof ctx.createRadialGradient === 'function' &&
        typeof ctx.beginPath === 'function' &&
        typeof ctx.ellipse === 'function';

      if (hasFull2D) {
        ctx.save();
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';

        // Pass 8a: Soft ground cast shadows (offset SE to match upper-left golden sunlight)
        for (let i = 0; i < placements.length; i++) {
          const p = placements[i];
          const drawSize = p.sizeTiles * ppt;
          const ax = p.wx * ppt;
          const ay = p.wy * ppt;
          const rx = drawSize * (p.sprite === 'pine_tall' ? 0.26 : 0.35);
          const ry = drawSize * 0.14;
          const sx = ax + drawSize * 0.08;
          const sy = ay + drawSize * 0.015;
          const grad = ctx.createRadialGradient(sx, sy, 0, sx, sy, rx);
          grad.addColorStop(0, 'rgba(14, 24, 12, 0.34)');
          grad.addColorStop(0.65, 'rgba(14, 24, 12, 0.16)');
          grad.addColorStop(1, 'rgba(14, 24, 12, 0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.ellipse(sx, sy, rx, ry, 0, 0, Math.PI * 2);
          ctx.fill();
        }

        // Pass 8b: Y-sorted painterly tree/grove sprites bottom-anchored at 88% sprite height
        for (let i = 0; i < placements.length; i++) {
          const p = placements[i];
          const img = forestImages[p.sprite] ?? forestImages[availableKeys[i % availableKeys.length]];
          if (!img) continue;
          const drawSize = p.sizeTiles * ppt;
          const ax = p.wx * ppt;
          const ay = p.wy * ppt;
          const topY = ay - drawSize * 0.88;

          if (p.flipX && typeof ctx.translate === 'function' && typeof ctx.scale === 'function') {
            ctx.save();
            ctx.translate(ax, topY);
            ctx.scale(-1, 1);
            ctx.drawImage(img, -drawSize * 0.5, 0, drawSize, drawSize);
            ctx.restore();
          } else {
            ctx.drawImage(img, ax - drawSize * 0.5, topY, drawSize, drawSize);
          }
        }

        ctx.restore();
      } else {
        for (let i = 0; i < placements.length; i++) {
          const p = placements[i];
          const img = forestImages[p.sprite] ?? forestImages[availableKeys[i % availableKeys.length]];
          if (!img) continue;
          const drawSize = p.sizeTiles * ppt;
          ctx.drawImage(img, p.wx * ppt - drawSize * 0.5, p.wy * ppt - drawSize * 0.88, drawSize, drawSize);
        }
      }
    }
  }

  cachedTerrainKey = key;
  cachedTerrainCanvas = canvas;
  return canvas;
}

let cachedFogKey = '';
let cachedFogCanvas: HTMLCanvasElement | null = null;

/**
 * Returns a cached low-res smooth fog-of-war overlay canvas (`FOG_PIXELS_PER_TILE` per tile)
 * that smoothly feathers both the unexplored cartographic shroud and explored-memory veil.
 */
export function getFogOverlayCanvas(state: GameState): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;

  const mapW = state.mapWidth;
  const mapH = state.mapHeight;
  if (mapW <= 0 || mapH <= 0 || state.visibility.length < mapW * mapH) return null;

  const key = visibilitySignature(state.visibility, mapW, mapH);
  if (cachedFogCanvas && cachedFogKey === key) {
    return cachedFogCanvas;
  }

  const ppt = FOG_PIXELS_PER_TILE;
  const canvasW = mapW * ppt;
  const canvasH = mapH * ppt;
  const canvas = cachedFogCanvas ?? document.createElement('canvas');
  if (canvas.width !== canvasW || canvas.height !== canvasH) {
    canvas.width = canvasW;
    canvas.height = canvasH;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const revealedGrid = new Float32Array(state.visibility.length);
  const visibleGrid = new Float32Array(state.visibility.length);
  for (let i = 0; i < state.visibility.length; i++) {
    const v = state.visibility[i];
    revealedGrid[i] = v === 'unexplored' ? 0 : 1;
    visibleGrid[i] = v === 'visible' ? 1 : 0;
  }

  const imgData = ctx.createImageData(canvasW, canvasH);
  const out = imgData.data;
  const invPpt = 1 / ppt;

  for (let py = 0; py < canvasH; py++) {
    const wy = (py + 0.5) * invPpt;
    const rowOff = py * canvasW * 4;
    for (let px = 0; px < canvasW; px++) {
      const wx = (px + 0.5) * invPpt;
      const { shroudAlpha, exploredAlpha } = evaluateFogAt(
        revealedGrid,
        visibleGrid,
        mapW,
        mapH,
        wx,
        wy
      );

      // Composite explored sepia-slate memory veil underneath the dark abyssal shroud
      const memA = exploredAlpha * 0.62;
      const totalA = shroudAlpha + memA * (1 - shroudAlpha);
      const idx = rowOff + px * 4;
      if (totalA <= 0.002) {
        out[idx] = 0;
        out[idx + 1] = 0;
        out[idx + 2] = 0;
        out[idx + 3] = 0;
      } else {
        // Premultiplied blend of shroud (#0a0e14) over explored veil (#1b1d20 warm slate-sepia)
        const invT = 1 / totalA;
        const memW = memA * (1 - shroudAlpha);
        out[idx] = (10 * shroudAlpha + 30 * memW) * invT;
        out[idx + 1] = (14 * shroudAlpha + 29 * memW) * invT;
        out[idx + 2] = (20 * shroudAlpha + 27 * memW) * invT;
        out[idx + 3] = Math.round(clamp01(totalA) * 255);
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
  cachedFogKey = key;
  cachedFogCanvas = canvas;
  return canvas;
}

/** Clears cached offscreen canvases (useful for tests). */
export function resetTerrainBlendCache(): void {
  cachedTerrainKey = '';
  cachedTerrainCanvas = null;
  cachedFogKey = '';
  cachedFogCanvas = null;
}
