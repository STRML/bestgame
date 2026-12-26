import { BUILDING_IDS, UNIT_IDS } from '../engine/constants';
import type { BuildingId, TerrainType, UnitId } from '../engine/types';
import type { SettlementSprite } from './settlementSprites';
import type { Sprite } from './spriteAtlas';

export type SettlementKey = 'tier1' | 'tier2' | 'tier3' | 'barbarian' | 'ruins_active' | 'ruins_visited';

export const FOREST_SPRITE_KEYS = [
  'pine_tall',
  'pine_cluster',
  'oak_broad',
  'oak_cluster',
  'mixed_copse',
  'edge_bush',
] as const;

export type ForestSpriteKey = (typeof FOREST_SPRITE_KEYS)[number];

const ROOT = `${import.meta.env.BASE_URL ?? '/'}sprites`;
const TERRAINS: TerrainType[] = [
  'plains', 'forest', 'clay_basin', 'iron_ridge', 'oasis', 'hills', 'water', 'ancient_ruins',
];
const SETTLEMENTS: SettlementKey[] = ['tier1', 'tier2', 'tier3', 'barbarian', 'ruins_active', 'ruins_visited'];

export const VILLAGE_VALLEY_URL = `${ROOT}/village-valley.webp`;
export const getBuildingSpriteUrl = (id: BuildingId) => `${ROOT}/buildings/${id}.webp`;
export const getUnitSpriteUrl = (id: UnitId) => `${ROOT}/units/${id}.webp`;
export const getTerrainSpriteUrl = (terrain: TerrainType) => `${ROOT}/terrain/${terrain}.webp`;
export const getSettlementSpriteUrl = (key: SettlementKey) => `${ROOT}/settlements/${key}.webp`;
export const getForestSpriteUrl = (key: ForestSpriteKey) => `${ROOT}/forest/${key}.webp`;

export function settlementKey({ hq, barbarian }: Pick<SettlementSprite, 'hq' | 'barbarian'>): SettlementKey {
  if (barbarian) return 'barbarian';
  return hq < 3 ? 'tier1' : hq < 6 ? 'tier2' : 'tier3';
}

export function paintedSpriteUrl(sprite: Sprite): string {
  switch (sprite.kind) {
    case 'terrain': return getTerrainSpriteUrl(sprite.id);
    case 'unit': return getUnitSpriteUrl(sprite.id);
    case 'building': return getBuildingSpriteUrl(sprite.id);
    case 'settlement': return getSettlementSpriteUrl(settlementKey(sprite));
  }
}

const images = new Map<string, HTMLImageElement>();
const failedUrls = new Set<string>();
const listeners = new Set<() => void>();
let notifyQueued = false;

function notify() {
  if (notifyQueued) return;
  notifyQueued = true;
  queueMicrotask(() => {
    notifyQueued = false;
    for (const cb of listeners) cb();
  });
}

function ensurePaintedImage(url: string): HTMLImageElement | null {
  if (typeof Image === 'undefined') return null;
  let img = images.get(url);
  if (!img) {
    img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      failedUrls.delete(url);
      notify();
    };
    img.onerror = () => {
      failedUrls.add(url);
      notify();
    };
    img.src = url;
    images.set(url, img);
  }
  return img;
}

/** The decoded image for a painted asset, or null while it loads (callers fall back to procedural art). */
export function paintedImage(url: string): HTMLImageElement | null {
  const img = ensurePaintedImage(url);
  if (!img) return null;
  return img.complete && img.naturalWidth > 0 ? img : null;
}

export type PaintedImageStatus = 'unavailable' | 'loading' | 'loaded' | 'error';

/** Load status for a painted asset, distinguishing in-flight decode from terminal load failure. */
export function paintedImageStatus(url: string): PaintedImageStatus {
  const img = ensurePaintedImage(url);
  if (!img) return 'unavailable';
  if (img.complete) {
    return img.naturalWidth > 0 ? 'loaded' : 'error';
  }
  return failedUrls.has(url) ? 'error' : 'loading';
}

export function subscribePaintedSprites(cb: () => void): () => void {
  listeners.add(cb);
  return () => { listeners.delete(cb); };
}

export function preloadPaintedSprites() {
  const urls = [
    VILLAGE_VALLEY_URL,
    ...TERRAINS.map(getTerrainSpriteUrl),
    ...FOREST_SPRITE_KEYS.map(getForestSpriteUrl),
    ...SETTLEMENTS.map(getSettlementSpriteUrl),
    ...UNIT_IDS.map(getUnitSpriteUrl),
    ...BUILDING_IDS.map(getBuildingSpriteUrl),
  ];
  for (const url of urls) paintedImage(url);
}
