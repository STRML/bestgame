import { afterEach, describe, expect, it, vi } from 'vitest';
import { BUILDING_IDS, TERRAIN_DEFS, UNIT_IDS, type TerrainType } from '../../src/engine';
import { Pixels } from '../../src/sprites/pixelDraw';
import { forge, spriteCanvas, spriteUrl, type Sprite } from '../../src/sprites/spriteAtlas';
import { leadUnit, terrainSprite } from '../../src/sprites/mapSprites';

function check(sprite: Sprite) {
  const { size, data } = forge(sprite);
  expect(size).toBe(sprite.kind === 'unit' || sprite.kind === 'terrain' ? 32 : 48);
  expect(data).toHaveLength(size * size * 4);
  expect(data).toEqual(forge(sprite).data);
  const colors = new Uint32Array(data.buffer);
  expect(new Set(colors).size).toBeGreaterThan(5);
  const alpha = data.filter((_, i) => i % 4 === 3);
  if (sprite.kind === 'terrain') {
    expect(alpha.every(a => a === 255)).toBe(true);
  } else {
    expect(alpha[0]).toBe(0);
    expect(alpha.filter(a => a > 0).length).toBeGreaterThan(100);
  }
  return colors.join(',');
}

describe('checked pixel art', () => {
  it('rejects invalid pixels before they wrap onto another row or disappear', () => {
    const pixels = new Pixels(32);
    for (const n of [NaN, -1, 32, Infinity, 0.5]) {
      expect(() => pixels.dot(n, 1, 0xffffff)).toThrow(RangeError);
      expect(() => pixels.dot(1, n, 0xffffff)).toThrow(RangeError);
    }
    expect(() => pixels.dot(0, 0, NaN)).toThrow(RangeError);
  });

  it('covers every biome with distinct, opaque variants and animation frames', () => {
    const tiles = new Set<string>();
    for (const id of Object.keys(TERRAIN_DEFS) as TerrainType[]) {
      for (const variant of [0, 1, 2]) {
        const animated = ['ancient_ruins', 'oasis', 'water'].includes(id);
        for (let frame = 0; frame < (animated ? 3 : 1); frame++) {
          tiles.add(check({ kind: 'terrain', id, variant, frame }));
        }
        if (id === 'ancient_ruins') {
          const dormant = { kind: 'terrain', id, variant, visited: true } as const;
          tiles.add(check(dormant));
          expect(forge(dormant).data).toEqual(forge({ ...dormant, frame: 2 }).data);
        }
      }
    }
    expect(tiles.size).toBe(45);
  });

  it('keeps coordinate variants stable across time and freezes the last known ruin state', () => {
    const tile = { x: 7, y: 4, terrain: 'ancient_ruins', villageId: null, ruinSite: null } as const;
    const a = terrainSprite(tile, false, 0);
    const b = terrainSprite(tile, false, 1);
    expect(a.variant).toBe(b.variant);
    expect(forge(a).data).not.toEqual(forge(b).data);
    expect(forge(terrainSprite(tile, true, 1)).data).toEqual(forge(terrainSprite(tile, true, 2)).data);
  });

  it('distinguishes all troops and tints heraldry', () => {
    expect(new Set(UNIT_IDS.map(id => check({ kind: 'unit', id }))).size).toBe(10);
    expect(check({ kind: 'unit', id: 'spearman', color: '#dc4a4a' }))
      .not.toBe(check({ kind: 'unit', id: 'spearman', color: '#34a876' }));
  });

  it('distinguishes every plot and preserves construction marks over blueprints', () => {
    const plots = new Set<string>();
    for (const id of BUILDING_IDS) {
      for (const level of [0, 1]) {
        for (const queued of [false, true]) plots.add(check({ kind: 'building', id, level, queued }));
      }
    }
    expect(plots.size).toBe(56);
    expect(new Set([0, 1, 2, 3].map(frame => check({ kind: 'building', id: 'farm', level: 1, frame }))).size).toBe(4);
  });

  it('respects HQ and moat thresholds, capital, ghost, banner and raider states', () => {
    const village = { kind: 'settlement', hq: 1, color: '#34a876' } as const;
    const tiers = [1, 2, 3, 5, 6, 10].map(hq => check({ ...village, hq }));
    expect(tiers[0]).toBe(tiers[1]);
    expect(tiers[2]).toBe(tiers[3]);
    expect(tiers[4]).toBe(tiers[5]);
    expect(check({ ...village, wall: 2 })).toBe(tiers[0]);
    const flags = [{ wall: 3 }, { capital: true }, { ghost: true }, { barbarian: true }, { color: '#dc4a4a' }];
    expect(new Set([...tiers, ...flags.map(flag => check({ ...village, ...flag }))]).size).toBe(8);
  });
});

describe('map and image adapters', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('selects mission specialists and the most numerous combat troop ahead of escorts', () => {
    const units = { settler: 1, scout: 10, spearman: 3, axeman: 8, nobleman: 1, ram: 1 };
    for (const mission of ['attack', 'reinforce', 'raid'] as const) {
      expect(leadUnit({ mission, units })).toBe('axeman');
    }
    expect(leadUnit({ mission: 'siege', units })).toBe('ram');
    expect(leadUnit({ mission: 'siege', units: { ...units, catapult: 2 } })).toBe('catapult');
    expect(leadUnit({ mission: 'conquer', units })).toBe('nobleman');
    expect(leadUnit({ mission: 'caravan', units: {} })).toBe('settler');
    expect(leadUnit({ mission: 'settle', units })).toBe('settler');
    expect(leadUnit({ mission: 'scout', units })).toBe('scout');
    expect(leadUnit({ mission: 'expedition', units: { scout: 1 } })).toBe('scout');
  });

  it('can render without a document or a 2D context and retry later', () => {
    const sprite = { kind: 'unit', id: 'ram' } as const;
    expect(spriteUrl(sprite)).toBeNull();
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) });
    expect(spriteCanvas(sprite)).toBeNull();
    const putImageData = vi.fn();
    const toDataURL = vi.fn(() => 'data:image/png;base64,AA==');
    const ctx = { createImageData: () => ({ data: new Uint8ClampedArray(4096) }), putImageData };
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => ctx, toDataURL }) });
    const canvas = spriteCanvas(sprite);
    expect(canvas).toMatchObject({ width: 32, height: 32 });
    expect(toDataURL).not.toHaveBeenCalled();
    expect(spriteUrl(sprite)).toBe('data:image/png;base64,AA==');
    expect(spriteUrl({ ...sprite })).toBe(spriteUrl(sprite));
    expect(spriteCanvas(sprite)).toBe(canvas);
    expect(putImageData).toHaveBeenCalledOnce();
    expect(toDataURL).toHaveBeenCalledOnce();
  });
});
