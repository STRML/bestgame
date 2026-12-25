import { describe, expect, it } from 'vitest';
import { MAP_SIZE, TERRAIN_DEFS } from '../../src/engine/constants';
import { dispatchCommand, getPlayerVillages, stepTicks } from '../../src/engine/simulation';
import { serializeSnapshot } from '../../src/engine/storage';
import type { GameState } from '../../src/engine/types';
import { createInitialGameState } from '../../src/engine/worldGen';

function countReachableFrom(state: GameState, startX: number, startY: number): number {
  const { mapWidth, mapHeight, tiles } = state;
  const startIdx = startY * mapWidth + startX;
  if (!TERRAIN_DEFS[tiles[startIdx].terrain].passable) return 0;

  const visited = new Set<number>([startIdx]);
  const queue: number[] = [startIdx];
  let head = 0;
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  while (head < queue.length) {
    const idx = queue[head++];
    const cx = idx % mapWidth;
    const cy = Math.floor(idx / mapWidth);
    for (const [dx, dy] of dirs) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || nx >= mapWidth || ny < 0 || ny >= mapHeight) continue;
      const nIdx = ny * mapWidth + nx;
      if (visited.has(nIdx)) continue;
      if (!TERRAIN_DEFS[tiles[nIdx].terrain].passable) continue;
      visited.add(nIdx);
      queue.push(nIdx);
    }
  }
  return visited.size;
}

describe('Determinism & World Generation Invariants', () => {
  const testSeeds = [
    'crown-and-palisade',
    'alpha-campaign',
    'iron-ridge-42',
    'obsidian-vellum',
    'seed-9999',
    'winter-keep',
    '  whitespace-seed  ',
    '',
  ];

  it.each(testSeeds)('enforces worldGen map, spawn, AI, barbarian, and ruin invariants for seed %j', (seed) => {
    const state = createInitialGameState(seed);

    expect(state.mapWidth).toBe(MAP_SIZE);
    expect(state.mapHeight).toBe(MAP_SIZE);
    expect(state.tiles).toHaveLength(MAP_SIZE * MAP_SIZE);
    expect(state.visibility).toHaveLength(MAP_SIZE * MAP_SIZE);

    // 1. Player capital at (11, 11) with starter buildings & garrison
    const playerVillages = getPlayerVillages(state);
    expect(playerVillages).toHaveLength(1);
    const capital = playerVillages[0];
    expect(capital.x).toBe(11);
    expect(capital.y).toBe(11);
    expect(capital.isCapital).toBe(true);
    expect(capital.garrison.spearman).toBe(12);
    expect(capital.garrison.scout).toBe(3);
    expect(capital.garrison.settler).toBe(1);

    // 2. BFS >= 75% map connectivity from (11, 11)
    const reachableCount = countReachableFrom(state, 11, 11);
    expect(reachableCount).toBeGreaterThanOrEqual(Math.ceil(MAP_SIZE * MAP_SIZE * 0.75));

    // 3. At least one Turn-1 settleable tile within distance 1..2 of (11, 11)
    const nearSettleable = state.tiles.filter((t) => {
      const d = Math.hypot(t.x - 11, t.y - 11);
      return (
        d >= 1 &&
        d <= 2 &&
        TERRAIN_DEFS[t.terrain].settleable &&
        t.villageId === null &&
        t.ruinSite === null
      );
    });
    expect(nearSettleable.length).toBeGreaterThanOrEqual(1);

    // 4. 6 ancient_ruins total, at least one within distance 3..5 of (11, 11)
    const ruins = state.tiles.filter((t) => t.terrain === 'ancient_ruins' && t.ruinSite !== null);
    expect(ruins).toHaveLength(6);
    const nearRuins = ruins.filter((t) => {
      const d = Math.hypot(t.x - 11, t.y - 11);
      return d >= 3 && d <= 5;
    });
    expect(nearRuins.length).toBeGreaterThanOrEqual(1);

    // 5. Three rival AI houses placed >= 7 tiles from player capital
    const aiHouseIds = ['faction_vane', 'faction_mirelle', 'faction_thorne'] as const;
    for (const fId of aiHouseIds) {
      const houseVillages = Object.values(state.villages).filter((v) => v.ownerId === fId);
      expect(houseVillages.length).toBeGreaterThanOrEqual(1);
      for (const v of houseVillages) {
        expect(Math.hypot(v.x - 11, v.y - 11)).toBeGreaterThanOrEqual(7);
      }
    }

    // 6. Seven barbarian holds
    const barbVillages = Object.values(state.villages).filter(
      (v) => v.ownerId === 'faction_barbarian'
    );
    expect(barbVillages).toHaveLength(7);
  });

  it('produces byte-identical snapshots across independent runs with mixed commands and 60 ticks', () => {
    const fixedTimestamp = 1735147753000;

    function runCampaign(seed: string): string {
      let state = createInitialGameState(seed);
      const cap = getPlayerVillages(state)[0];

      // Queue a building
      const buildRes = dispatchCommand(state, {
        type: 'QUEUE_BUILDING',
        villageId: cap.id,
        buildingId: 'timberCamp',
      });
      expect(buildRes.ok).toBe(true);
      state = buildRes.state;

      // Change policy
      const polRes = dispatchCommand(state, {
        type: 'SET_POLICY',
        villageId: cap.id,
        policy: 'extraction',
      });
      expect(polRes.ok).toBe(true);
      state = polRes.state;

      // Train troops
      const trainRes = dispatchCommand(state, {
        type: 'TRAIN_UNITS',
        villageId: cap.id,
        unitId: 'spearman',
        count: 2,
      });
      expect(trainRes.ok).toBe(true);
      state = trainRes.state;

      // Start research
      const techRes = dispatchCommand(state, {
        type: 'START_RESEARCH',
        villageId: cap.id,
        techId: 'cartography',
      });
      expect(techRes.ok).toBe(true);
      state = techRes.state;

      // Dispatch settler to guaranteed (12, 11) and scouts to nearest ruin
      const settleRes = dispatchCommand(state, {
        type: 'DISPATCH_MARCH',
        originVillageId: cap.id,
        targetX: 12,
        targetY: 11,
        mission: 'settle',
        units: { settler: 1, spearman: 2 },
      });
      expect(settleRes.ok).toBe(true);
      state = settleRes.state;

      const ruinTile = state.tiles.find(
        (t) => t.terrain === 'ancient_ruins' && Math.hypot(t.x - 11, t.y - 11) <= 5
      )!;
      const expRes = dispatchCommand(state, {
        type: 'DISPATCH_MARCH',
        originVillageId: cap.id,
        targetX: ruinTile.x,
        targetY: ruinTile.y,
        mission: 'expedition',
        units: { scout: 2, spearman: 4 },
      });
      expect(expRes.ok).toBe(true);
      state = expRes.state;

      // Step 30 ticks, issue another command, step 30 more ticks (60 total)
      state = stepTicks(state, 30).state;
      const q2 = dispatchCommand(state, {
        type: 'QUEUE_BUILDING',
        villageId: cap.id,
        buildingId: 'clayPit',
      });
      if (q2.ok) state = q2.state;
      state = stepTicks(state, 30).state;

      expect(state.tick).toBe(60);
      return serializeSnapshot(state, fixedTimestamp);
    }

    const runA = runCampaign('determinism-seed-77');
    const runB = runCampaign('determinism-seed-77');
    expect(runA).toBe(runB);

    // Distinct seeds should diverge
    const runC = runCampaign('determinism-seed-78');
    expect(runA).not.toBe(runC);
  });
});
