import { paintBuilding, type BuildingSprite } from './buildingSprites';
import { paintSettlement, type SettlementSprite } from './settlementSprites';
import { paintTerrain, type TerrainSprite } from './terrainSprites';
import { paintUnit, type UnitSprite } from './unitSprites';

export type Sprite = TerrainSprite | UnitSprite | BuildingSprite | SettlementSprite;

export function forge(sprite: Sprite) {
  switch (sprite.kind) {
    case 'terrain': return paintTerrain(sprite);
    case 'settlement': return paintSettlement(sprite);
    case 'unit': return paintUnit(sprite);
    case 'building': return paintBuilding(sprite);
  }
}

function key(sprite: Sprite) {
  switch (sprite.kind) {
    case 'terrain': {
      const { id, variant, visited, frame } = sprite;
      const animated = id === 'water' || id === 'oasis' || id === 'ancient_ruins';
      const phase = id === 'ancient_ruins' && visited ? 'dark' : animated ? frame ?? 0 : 0;
      return `t:${id}:${variant}:${phase}`;
    }
    case 'unit': return `u:${sprite.id}:${sprite.color ?? ''}`;
    case 'building':
      return `b:${sprite.id}:${sprite.level > 0}:${!!sprite.queued}:${sprite.frame ?? 0}`;
    case 'settlement': {
      const { hq, wall = 0, barbarian, capital, color, ghost } = sprite;
      const tier = barbarian ? 0 : hq < 3 ? 1 : hq < 6 ? 2 : 3;
      return `s:${tier}:${wall >= 3}:${!!capital}:${color}:${!!ghost}`;
    }
  }
}

interface Entry { canvas: HTMLCanvasElement; url?: string }
const atlas = new Map<string, Entry>();

function lookup(sprite: Sprite): Entry | null {
  if (typeof document === 'undefined') return null;
  const id = key(sprite);
  const hit = atlas.get(id);
  if (hit) return hit;

  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = sprite.kind === 'unit' || sprite.kind === 'terrain' ? 32 : 48;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const { data, size } = forge(sprite);
  const image = ctx.createImageData(size, size);
  image.data.set(data);
  ctx.putImageData(image, 0, 0);
  const entry = { canvas };
  atlas.set(id, entry);
  return entry;
}

export function spriteCanvas(sprite: Sprite) {
  return lookup(sprite)?.canvas ?? null;
}

export function spriteUrl(sprite: Sprite) {
  const entry = lookup(sprite);
  if (!entry) return null;
  return entry.url ??= entry.canvas.toDataURL('image/png');
}
