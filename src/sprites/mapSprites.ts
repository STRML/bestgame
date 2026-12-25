import { FACTION_PALETTE, UNIT_IDS } from '../engine/constants';
import type { ArmyMarch, ExploredVillageSnapshot, FactionId, GameState, Tile, UnitId, Village } from '../engine/types';
import type { SettlementSprite } from './settlementSprites';
import type { TerrainSprite } from './terrainSprites';

export function factionColor(state: GameState, id: FactionId) {
  return state.factions[id]?.color ?? FACTION_PALETTE[id]?.color ?? '#d49a35';
}

export function terrainSprite(tile: Tile, visited: boolean, phase = 0): TerrainSprite {
  const h = Math.imul(tile.x, 374761393) ^ Math.imul(tile.y, 668265263);
  const variant = ((h ^ (h >>> 13)) >>> 0) % 3;
  return { kind: 'terrain', id: tile.terrain, variant, visited, frame: (phase + variant) % 3 };
}

export function settlementSprite(state: GameState, v: Village): SettlementSprite {
  return {
    kind: 'settlement', hq: v.buildings.headquarters, wall: v.buildings.wall,
    capital: v.isCapital, barbarian: v.ownerId === 'faction_barbarian',
    color: factionColor(state, v.ownerId),
  };
}

export function memorySprite(state: GameState, mem: ExploredVillageSnapshot): SettlementSprite | null {
  if (!mem.villageId || !mem.ownerId) return null;
  return {
    kind: 'settlement', ghost: true, hq: mem.approxLevel,
    barbarian: mem.ownerId === 'faction_barbarian', color: factionColor(state, mem.ownerId),
  };
}

const combat: UnitId[] = ['spearman', 'swordsman', 'axeman', 'light_cavalry', 'heavy_cavalry'];

export function leadUnit({ mission, units }: Pick<ArmyMarch, 'mission' | 'units'>): UnitId {
  switch (mission) {
    case 'caravan':
    case 'settle': return 'settler';
    case 'conquer': return 'nobleman';
    case 'scout': return 'scout';
    case 'siege':
      if (units.catapult) return 'catapult';
      if (units.ram) return 'ram';
      break;
  }
  const dominant = combat.reduce((best, id) => (units[id] ?? 0) > (units[best] ?? 0) ? id : best);
  return units[dominant] ? dominant : UNIT_IDS.find(id => units[id]) ?? 'spearman';
}
