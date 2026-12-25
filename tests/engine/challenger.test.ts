import { describe, expect, it } from 'vitest';
import {
  BUILDING_IDS,
  BUILDINGS,
  MAX_HISTORY_ITEMS,
  TECH_IDS,
  UNIT_IDS,
  createInitialGameState,
  deserializeSnapshot,
  dispatchCommand,
  getFactionVillages,
  getPlayerVillages,
  getVillageBuildingPop,
  getVillagePopUsed,
  getWarehouseCap,
  nextRandom,
  serializeSnapshot,
  stepTicks,
  type BuildingId,
  type GameCommand,
  type GameState,
  type MissionType,
  type ResourceType,
  type UnitId,
} from '../../src/engine';

function assertStateInvariants(state: GameState, context: string): void {
  expect(Number.isFinite(state.tick), `${context}: tick finite`).toBe(true);
  expect(state.tick, `${context}: tick >= 0`).toBeGreaterThanOrEqual(0);
  expect(Number.isFinite(state.rngState), `${context}: rngState finite`).toBe(true);
  expect(state.reports.length, `${context}: reports bounded`).toBeLessThanOrEqual(
    MAX_HISTORY_ITEMS
  );
  expect(state.chronicle.length, `${context}: chronicle bounded`).toBeLessThanOrEqual(
    MAX_HISTORY_ITEMS
  );

  for (const [fId, f] of Object.entries(state.factions)) {
    expect(Number.isFinite(f.coins), `${context}: faction ${fId} coins finite`).toBe(true);
    expect(f.coins, `${context}: faction ${fId} coins >= 0`).toBeGreaterThanOrEqual(0);
    if (f.activeResearch) {
      expect(Number.isFinite(f.activeResearch.progressTicks)).toBe(true);
      expect(Number.isFinite(f.activeResearch.totalTicks)).toBe(true);
    }
  }

  for (const [vId, v] of Object.entries(state.villages)) {
    expect(
      Number.isInteger(v.x) && v.x >= 0 && v.x < state.mapWidth,
      `${context}: village ${vId} x bounds`
    ).toBe(true);
    expect(
      Number.isInteger(v.y) && v.y >= 0 && v.y < state.mapHeight,
      `${context}: village ${vId} y bounds`
    ).toBe(true);

    const cap = getWarehouseCap(v.buildings.warehouse);
    for (const r of ['wood', 'clay', 'iron'] as const) {
      const val = v.resources[r];
      expect(Number.isFinite(val), `${context}: village ${vId} ${r}=${val} finite`).toBe(true);
      expect(val, `${context}: village ${vId} ${r}=${val} >= 0`).toBeGreaterThanOrEqual(0);
      expect(val, `${context}: village ${vId} ${r}=${val} <= cap ${cap}`).toBeLessThanOrEqual(
        cap
      );
    }

    expect(Number.isFinite(v.loyalty), `${context}: village ${vId} loyalty finite`).toBe(true);
    expect(v.loyalty).toBeGreaterThanOrEqual(0);
    expect(v.loyalty).toBeLessThanOrEqual(100);

    const popUsed = getVillagePopUsed(state, vId);
    expect(Number.isFinite(popUsed), `${context}: village ${vId} popUsed finite`).toBe(true);
    expect(popUsed, `${context}: village ${vId} popUsed >= 0`).toBeGreaterThanOrEqual(0);

    for (const b of BUILDING_IDS) {
      const lv = v.buildings[b];
      expect(Number.isInteger(lv)).toBe(true);
      expect(lv).toBeGreaterThanOrEqual(0);
      expect(lv).toBeLessThanOrEqual(BUILDINGS[b].maxLevel);
    }

    for (const u of UNIT_IDS) {
      const cnt = v.garrison[u];
      expect(Number.isInteger(cnt)).toBe(true);
      expect(cnt).toBeGreaterThanOrEqual(0);
    }
  }

  for (const m of state.marches) {
    expect(Number.isInteger(m.targetX) && m.targetX >= 0 && m.targetX < state.mapWidth).toBe(
      true
    );
    expect(Number.isInteger(m.targetY) && m.targetY >= 0 && m.targetY < state.mapHeight).toBe(
      true
    );
    expect(Number.isFinite(m.departureTick)).toBe(true);
    expect(Number.isFinite(m.arrivalTick)).toBe(true);
    expect(Number.isFinite(m.returnTick)).toBe(true);
    for (const r of ['wood', 'clay', 'iron'] as const) {
      expect(Number.isFinite(m.cargo[r])).toBe(true);
      expect(m.cargo[r]).toBeGreaterThanOrEqual(0);
    }
    for (const u of UNIT_IDS) {
      const cnt = m.units[u] ?? 0;
      expect(Number.isInteger(cnt) && cnt >= 0).toBe(true);
    }
  }
}

describe('Gate 2 Challenger Stress & Combat Invariants', () => {
  it('fuzz stress: 20 seeds x 400 ticks with valid & invalid commands preserves all state invariants', () => {
    for (let s = 0; s < 20; s++) {
      let state = createInitialGameState(`challenger-fuzz-${s}`);
      let fuzzRng = 1000 + s * 97;
      const rand = () => {
        const r = nextRandom(fuzzRng);
        fuzzRng = r.nextState;
        return r.value;
      };

      for (let t = 0; t < 400; t++) {
        if (t % 10 === 0 && state.status === 'playing') {
          const v = getPlayerVillages(state)[0];
          if (v) {
            const adjX = v.x + 1 < 24 ? v.x + 1 : v.x - 1;
            const invalidPool: GameCommand[] = [
              { type: 'TRAIN_UNITS', villageId: v.id, unitId: 'spearman', count: -5 },
              { type: 'TRAIN_UNITS', villageId: v.id, unitId: 'spearman', count: 0 },
              { type: 'TRAIN_UNITS', villageId: v.id, unitId: 'spearman', count: Number.NaN },
              {
                type: 'TRAIN_UNITS',
                villageId: v.id,
                unitId: 'spearman',
                count: Number.POSITIVE_INFINITY,
              },
              { type: 'MINT_COIN', villageId: v.id, count: -2 },
              { type: 'MINT_COIN', villageId: v.id, count: Number.NaN },
              { type: 'MARKET_TRADE', villageId: v.id, sellResource: 'wood', buyResource: 'clay', amount: -50 },
              { type: 'MARKET_TRADE', villageId: v.id, sellResource: 'wood', buyResource: 'clay', amount: Number.NaN },
              { type: 'MARKET_TRADE', villageId: v.id, sellResource: 'wood', buyResource: 'wood', amount: 10 },
              { type: 'RENAME_VILLAGE', villageId: v.id, name: '' },
              { type: 'CANCEL_BUILDING', villageId: v.id, queueIndex: -1 },
              { type: 'CANCEL_BUILDING', villageId: v.id, queueIndex: 99 },
              { type: 'CANCEL_TRAINING', villageId: v.id, facility: 'barracks', queueIndex: -1 },
              { type: 'DISPATCH_MARCH', originVillageId: v.id, targetX: v.x, targetY: v.y, mission: 'attack', units: { spearman: 1 } },
              { type: 'DISPATCH_MARCH', originVillageId: v.id, targetX: -1, targetY: 25, mission: 'scout', units: { scout: 1 } },
              { type: 'DISPATCH_MARCH', originVillageId: v.id, targetX: Number.NaN, targetY: 5, mission: 'scout', units: { scout: 1 } },
              { type: 'DISPATCH_MARCH', originVillageId: v.id, targetX: 1.5, targetY: 2.5, mission: 'settle', units: { settler: 1 } },
              { type: 'DISPATCH_MARCH', originVillageId: v.id, targetX: adjX, targetY: v.y, mission: 'attack', units: {} },
              { type: 'DISPATCH_MARCH', originVillageId: v.id, targetX: adjX, targetY: v.y, mission: 'attack', units: { spearman: -1 } },
              { type: 'DISPATCH_MARCH', originVillageId: v.id, targetX: adjX, targetY: v.y, mission: 'attack', units: { spearman: Number.NaN } },
              { type: 'DISPATCH_MARCH', originVillageId: v.id, targetX: adjX, targetY: v.y, mission: 'attack', units: { spearman: 1.5 } },
              { type: 'DISPATCH_MARCH', originVillageId: '', targetX: 5, targetY: 5, mission: 'scout', units: { scout: 1 } },
            ];

            for (let k = 0; k < 4; k++) {
              const cmd = invalidPool[(t / 10 * 4 + k) % invalidPool.length];
              const res = dispatchCommand(state, cmd);
              expect(res.ok).toBe(false);
              state = res.state;
            }

            // Double-cancel probe
            const bIdx = Math.floor(rand() * BUILDING_IDS.length);
            const qRes = dispatchCommand(state, {
              type: 'QUEUE_BUILDING',
              villageId: v.id,
              buildingId: BUILDING_IDS[bIdx],
            });
            state = qRes.state;
            if (qRes.ok && state.villages[v.id].buildQueue.length === 1) {
              const c1 = dispatchCommand(state, { type: 'CANCEL_BUILDING', villageId: v.id, queueIndex: 0 });
              state = c1.state;
              const c2 = dispatchCommand(state, { type: 'CANCEL_BUILDING', villageId: v.id, queueIndex: 0 });
              state = c2.state;
              expect(c1.ok).toBe(true);
              expect(c2.ok).toBe(false);
            }

            // Random valid-ish command
            const rChoice = Math.floor(rand() * 6);
            if (rChoice === 0) {
              const b = BUILDING_IDS[Math.floor(rand() * BUILDING_IDS.length)];
              state = dispatchCommand(state, { type: 'QUEUE_BUILDING', villageId: v.id, buildingId: b }).state;
            } else if (rChoice === 1) {
              const u = UNIT_IDS[Math.floor(rand() * UNIT_IDS.length)];
              state = dispatchCommand(state, {
                type: 'TRAIN_UNITS',
                villageId: v.id,
                unitId: u,
                count: 1 + Math.floor(rand() * 4),
              }).state;
            } else if (rChoice === 2) {
              const tech = TECH_IDS[Math.floor(rand() * TECH_IDS.length)];
              state = dispatchCommand(state, { type: 'START_RESEARCH', villageId: v.id, techId: tech }).state;
            } else if (rChoice === 3) {
              const tx = Math.floor(rand() * 24);
              const ty = Math.floor(rand() * 24);
              const missions: MissionType[] = ['scout', 'expedition', 'settle', 'raid', 'attack'];
              const mission = missions[Math.floor(rand() * missions.length)];
              state = dispatchCommand(state, {
                type: 'DISPATCH_MARCH',
                originVillageId: v.id,
                targetX: tx,
                targetY: ty,
                mission,
                units: { spearman: 2, scout: 1, settler: 1 },
              }).state;
            } else if (rChoice === 4) {
              state = dispatchCommand(state, {
                type: 'MARKET_TRADE',
                villageId: v.id,
                sellResource: 'wood',
                buyResource: 'iron',
                amount: 30,
              }).state;
            } else {
              const policies = ['balanced', 'extraction', 'bastion', 'muster'] as const;
              state = dispatchCommand(state, {
                type: 'SET_POLICY',
                villageId: v.id,
                policy: policies[Math.floor(rand() * policies.length)],
              }).state;
            }
          }
        }

        state = stepTicks(state, 1).state;
        if (t % 20 === 0 || t === 399) {
          assertStateInvariants(state, `seed=${s} tick=${t}`);
        }
      }
    }
  }, 30_000);

  it('simultaneous multi-wave noblemen (oversnobling) triggers friendly_return without friendly fire', () => {
    let state = createInitialGameState('oversnobling-regression');
    const pv = getPlayerVillages(state)[0];
    const target = Object.values(state.villages).find((v) => v.ownerId === 'faction_barbarian')!;
    state.villages[target.id].loyalty = 20;
    state.villages[target.id].garrison = {
      spearman: 0, swordsman: 0, axeman: 0, scout: 0,
      light_cavalry: 0, heavy_cavalry: 0, ram: 0, catapult: 0, nobleman: 0, settler: 0,
    };
    state.villages[target.id].buildings.wall = 0;
    state.visibility[target.y * state.mapWidth + target.x] = 'visible';
    state.exploredMemory[`${target.x},${target.y}`] = {
      x: target.x, y: target.y, villageId: target.id, ownerId: target.ownerId,
      villageName: target.name, approxLevel: 1, lastSeenTick: 0, hasRuin: false, ruinVisited: false,
    };
    state.villages[pv.id].garrison.nobleman = 3;
    state.villages[pv.id].garrison.axeman = 60;

    for (let i = 0; i < 3; i++) {
      const res = dispatchCommand(state, {
        type: 'DISPATCH_MARCH',
        originVillageId: pv.id,
        targetX: target.x,
        targetY: target.y,
        mission: 'conquer',
        units: { axeman: 20, nobleman: 1 },
      });
      expect(res.ok).toBe(true);
      state = res.state;
    }

    const arrivalTick = state.marches[0].arrivalTick;
    state = stepTicks(state, arrivalTick).state;

    expect(state.villages[target.id].ownerId).toBe(state.playerFactionId);
    expect(state.villages[target.id].loyalty).toBe(25);
    expect(state.villages[target.id].garrison.axeman).toBe(20);
    expect(state.villages[target.id].garrison.nobleman).toBe(0);

    const friendlyReports = state.reports.filter(
      (r) => r.kind === 'battle' && r.outcome === 'friendly_return'
    );
    expect(friendlyReports.length).toBe(2);

    state = stepTicks(state, arrivalTick + 2).state;
    expect(state.villages[pv.id].garrison.nobleman).toBe(2);
    expect(state.villages[pv.id].garrison.axeman).toBe(40);
    assertStateInvariants(state, 'oversnobling');
  });

  it('catapults never drop HQ/Farm/Warehouse below Lv1 and wall siege handles empty garrison + Lv10 wall', () => {
    const base = createInitialGameState('siege-edge-cases');
    const pv = getPlayerVillages(base)[0];
    const barb = Object.values(base.villages).find((v) => v.ownerId === 'faction_barbarian')!;
    base.visibility[barb.y * base.mapWidth + barb.x] = 'visible';
    base.exploredMemory[`${barb.x},${barb.y}`] = {
      x: barb.x, y: barb.y, villageId: barb.id, ownerId: barb.ownerId,
      villageName: barb.name, approxLevel: 1, lastSeenTick: 0, hasRuin: false, ruinVisited: false,
    };

    for (const targetB of ['headquarters', 'farm', 'warehouse'] as BuildingId[]) {
      const s = deserializeSnapshot(serializeSnapshot(base));
      s.villages[barb.id].buildings[targetB] = 1;
      s.villages[barb.id].buildings.wall = 0;
      s.villages[barb.id].garrison = {
        spearman: 0, swordsman: 0, axeman: 0, scout: 0,
        light_cavalry: 0, heavy_cavalry: 0, ram: 0, catapult: 0, nobleman: 0, settler: 0,
      };
      s.factions[s.playerFactionId].completedTechs.push('siege_engineering');
      s.villages[pv.id].garrison.catapult = 100;
      s.villages[pv.id].garrison.axeman = 20;

      const d = dispatchCommand(s, {
        type: 'DISPATCH_MARCH',
        originVillageId: pv.id,
        targetX: barb.x,
        targetY: barb.y,
        mission: 'siege',
        units: { axeman: 20, catapult: 100 },
        catapultTarget: targetB,
      });
      expect(d.ok).toBe(true);
      const after = stepTicks(d.state, d.state.marches[0].arrivalTick).state;
      expect(after.villages[barb.id].buildings[targetB]).toBe(1);
    }

    const runWall = (rams: number) => {
      const s = deserializeSnapshot(serializeSnapshot(base));
      s.villages[barb.id].buildings.wall = 10;
      s.villages[barb.id].garrison = {
        spearman: 0, swordsman: 0, axeman: 0, scout: 0,
        light_cavalry: 0, heavy_cavalry: 0, ram: 0, catapult: 0, nobleman: 0, settler: 0,
      };
      s.villages[pv.id].garrison.axeman = 30;
      s.villages[pv.id].garrison.ram = rams;
      const units: Partial<Record<UnitId, number>> =
        rams > 0 ? { axeman: 30, ram: rams } : { axeman: 30 };
      const d = dispatchCommand(s, {
        type: 'DISPATCH_MARCH',
        originVillageId: pv.id,
        targetX: barb.x,
        targetY: barb.y,
        mission: 'attack',
        units,
      });
      expect(d.ok).toBe(true);
      const after = stepTicks(d.state, d.state.marches[0].arrivalTick).state;
      return after.reports.find((r) => r.kind === 'battle');
    };

    const r0 = runWall(0);
    const r20 = runWall(20);
    expect(r0?.kind).toBe('battle');
    expect(r20?.kind).toBe('battle');
    if (r0?.kind === 'battle' && r20?.kind === 'battle') {
      expect(r0.wallAfter).toBe(10);
      expect(r20.wallAfter).toBeLessThan(10);
      expect(r20.attackerLost.axeman ?? 0).toBeLessThanOrEqual(r0.attackerLost.axeman ?? 0);
    }
  });

  it('serializeSnapshot -> deserializeSnapshot mid-build/mid-research/mid-march is deterministic', () => {
    let state = createInitialGameState('mid-flight-roundtrip');
    const pv = getPlayerVillages(state)[0];
    state = dispatchCommand(state, { type: 'QUEUE_BUILDING', villageId: pv.id, buildingId: 'timberCamp' }).state;
    state = dispatchCommand(state, { type: 'TRAIN_UNITS', villageId: pv.id, unitId: 'spearman', count: 4 }).state;
    state = dispatchCommand(state, { type: 'START_RESEARCH', villageId: pv.id, techId: 'cartography' }).state;
    const ruin = state.tiles.find((t) => t.terrain === 'ancient_ruins')!;
    state = dispatchCommand(state, {
      type: 'DISPATCH_MARCH',
      originVillageId: pv.id,
      targetX: ruin.x,
      targetY: ruin.y,
      mission: 'expedition',
      units: { spearman: 4 },
    }).state;

    state = stepTicks(state, 3).state;
    const restored = deserializeSnapshot(serializeSnapshot(state, 123456));
    const a = stepTicks(state, 80).state;
    const b = stepTicks(restored, 80).state;
    expect(serializeSnapshot(a, 999)).toBe(serializeSnapshot(b, 999));
  });
});

describe('Gate 2 Challenger Regression Tests (Discovered Bugs)', () => {
  it('BUG-1: caravan DISPATCH_MARCH must reject negative or non-finite resource amounts', () => {
    let state = createInitialGameState('bug-caravan-neg');
    const pv = getPlayerVillages(state)[0];
    state.villages[pv.id].buildings.market = 3;
    const cap = getWarehouseCap(state.villages[pv.id].buildings.warehouse);
    state.villages[pv.id].resources = { wood: cap - 10, clay: 500, iron: 500 };

    const targetTile = state.tiles.find(
      (t) =>
        (t.x !== pv.x || t.y !== pv.y) &&
        Math.hypot(t.x - pv.x, t.y - pv.y) <= 2 &&
        t.terrain !== 'water' &&
        t.terrain !== 'ancient_ruins' &&
        !t.villageId
    )!;
    const settleRes = dispatchCommand(state, {
      type: 'DISPATCH_MARCH',
      originVillageId: pv.id,
      targetX: targetTile.x,
      targetY: targetTile.y,
      mission: 'settle',
      units: { settler: 1 },
    });
    state = stepTicks(settleRes.state, settleRes.state.marches[0].arrivalTick).state;
    const [origin, dest] = getPlayerVillages(state);

    const negRes = dispatchCommand(state, {
      type: 'DISPATCH_MARCH',
      originVillageId: origin.id,
      targetX: dest.x,
      targetY: dest.y,
      mission: 'caravan',
      units: {},
      caravanResources: { wood: -200, clay: 300, iron: 0 },
    });
    expect(negRes.ok).toBe(false);
    expect(negRes.state.villages[origin.id].resources.wood).toBeLessThanOrEqual(
      getWarehouseCap(negRes.state.villages[origin.id].buildings.warehouse)
    );
  });

  it('BUG-2: MARKET_TRADE must reject invalid resource keys without corrupting resources or minting free clay', () => {
    const state = createInitialGameState('bug-market-key');
    const pv = getPlayerVillages(state)[0];
    state.villages[pv.id].buildings.market = 1;
    const clayBefore = state.villages[pv.id].resources.clay;

    const res = dispatchCommand(state, {
      type: 'MARKET_TRADE',
      villageId: pv.id,
      sellResource: 'invalid' as ResourceType,
      buyResource: 'clay',
      amount: 100,
    });
    expect(res.ok).toBe(false);
    expect(res.state.villages[pv.id].resources.clay).toBe(clayBefore);
    expect('invalid' in res.state.villages[pv.id].resources).toBe(false);
  });

  it('BUG-3: getVillagePopUsed must not charge conqueror for previous owner in-flight marches', () => {
    let state = createInitialGameState('bug-ghost-pop');
    const pv = getPlayerVillages(state)[0];
    const plainsTile = state.tiles.find(
      (t) =>
        (t.x !== pv.x || t.y !== pv.y) &&
        Math.hypot(t.x - pv.x, t.y - pv.y) <= 2 &&
        t.terrain !== 'water' &&
        t.terrain !== 'ancient_ruins' &&
        !t.villageId
    )!;
    const settleRes = dispatchCommand(state, {
      type: 'DISPATCH_MARCH',
      originVillageId: pv.id,
      targetX: plainsTile.x,
      targetY: plainsTile.y,
      mission: 'settle',
      units: { settler: 1 },
    });
    state = stepTicks(settleRes.state, settleRes.state.marches[0].arrivalTick).state;
    const [origin] = getPlayerVillages(state);

    const farBarb = Object.values(state.villages)
      .filter((v) => v.ownerId === 'faction_barbarian')
      .sort(
        (a, b) =>
          Math.hypot(b.x - origin.x, b.y - origin.y) -
          Math.hypot(a.x - origin.x, a.y - origin.y)
      )[0];
    state.visibility[farBarb.y * state.mapWidth + farBarb.x] = 'visible';
    state.exploredMemory[`${farBarb.x},${farBarb.y}`] = {
      x: farBarb.x, y: farBarb.y, villageId: farBarb.id, ownerId: farBarb.ownerId,
      villageName: farBarb.name, approxLevel: 1, lastSeenTick: state.tick, hasRuin: false, ruinVisited: false,
    };
    state.villages[farBarb.id].garrison = {
      spearman: 0, swordsman: 0, axeman: 0, scout: 0,
      light_cavalry: 0, heavy_cavalry: 0, ram: 0, catapult: 0, nobleman: 0, settler: 0,
    };
    state.villages[farBarb.id].buildings.wall = 0;

    state.villages[origin.id].garrison.spearman = 80;
    state.villages[origin.id].garrison.ram = 1;
    state = dispatchCommand(state, {
      type: 'DISPATCH_MARCH',
      originVillageId: origin.id,
      targetX: farBarb.x,
      targetY: farBarb.y,
      mission: 'raid',
      units: { spearman: 80, ram: 1 },
    }).state;

    const vaneVillage = getFactionVillages(state, 'faction_vane')[0];
    state.villages[origin.id].loyalty = 1;
    state.villages[origin.id].garrison = {
      spearman: 0, swordsman: 0, axeman: 0, scout: 0,
      light_cavalry: 0, heavy_cavalry: 0, ram: 0, catapult: 0, nobleman: 0, settler: 0,
    };
    state.villages[origin.id].buildings.wall = 0;
    state.villages[vaneVillage.id].garrison.axeman = 50;
    state.villages[vaneVillage.id].garrison.nobleman = 1;

    state = dispatchCommand(state, {
      type: 'DISPATCH_MARCH',
      originVillageId: vaneVillage.id,
      targetX: origin.x,
      targetY: origin.y,
      mission: 'conquer',
      units: { axeman: 50, nobleman: 1 },
    }).state;
    const vaneMarch = state.marches.find(
      (m) => m.factionId === 'faction_vane' && m.mission === 'conquer'
    )!;
    state = stepTicks(state, vaneMarch.arrivalTick - state.tick).state;
    expect(state.villages[origin.id].ownerId).toBe('faction_vane');

    const conquered = state.villages[origin.id];
    const expectedVanePop =
      getVillageBuildingPop(conquered.buildings) + conquered.garrison.axeman;
    expect(getVillagePopUsed(state, origin.id)).toBe(expectedVanePop);
  });

  it('BUG-4: deserializeSnapshot must reject non-finite or non-numeric village resources', () => {
    const state = createInitialGameState('bug-snapshot-validation');
    const raw = JSON.parse(serializeSnapshot(state));
    raw.data.villages.vil_1.resources.wood = 'not_a_number';
    expect(() => deserializeSnapshot(JSON.stringify(raw))).toThrow();
  });
});
