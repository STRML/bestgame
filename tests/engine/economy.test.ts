import { describe, expect, it } from 'vitest';
import {
  MAX_BUILD_QUEUE,
  getBuildingCost,
  getBuildingTime,
  getMarketRate,
  getProductionPerTick,
  getWarehouseCap,
} from '../../src/engine/constants';
import {
  dispatchCommand,
  getPlayerVillages,
  getTileAt,
  getVillageEffectivePopCap,
  getVillagePopUsed,
  getVillageQueuedBuildingPop,
  stepTicks,
} from '../../src/engine/simulation';
import { createInitialGameState } from '../../src/engine/worldGen';

describe('Economy, Queues, Population & Market Invariants', () => {
  it('applies terrain and policy modifiers to resource production and caps at warehouseCap', () => {
    let state = createInitialGameState('econ-prod-1');
    const cap = getPlayerVillages(state)[0];
    const tile = getTileAt(state, cap.x, cap.y)!;

    // Force forest terrain on capital tile to verify +25% wood modifier
    tile.terrain = 'forest';
    cap.buildings.timberCamp = 3;
    cap.buildings.clayPit = 3;
    cap.buildings.ironMine = 3;
    cap.policy = 'balanced';

    const balancedProd = getProductionPerTick(cap, 'forest');
    expect(balancedProd.wood).toBeCloseTo(balancedProd.clay * 1.25, 6);
    expect(balancedProd.clay).toBeCloseTo(balancedProd.iron, 6);

    // Extraction policy: +25% over balanced
    let res = dispatchCommand(state, {
      type: 'SET_POLICY',
      villageId: cap.id,
      policy: 'extraction',
    });
    expect(res.ok).toBe(true);
    state = res.state;
    const extProd = getProductionPerTick(state.villages[cap.id], 'forest');
    expect(extProd.wood).toBeCloseTo(balancedProd.wood * 1.25, 6);
    expect(extProd.clay).toBeCloseTo(balancedProd.clay * 1.25, 6);

    // Bastion policy: -10% (0.9x)
    res = dispatchCommand(state, {
      type: 'SET_POLICY',
      villageId: cap.id,
      policy: 'bastion',
    });
    state = res.state;
    const bastionProd = getProductionPerTick(state.villages[cap.id], 'forest');
    expect(bastionProd.clay).toBeCloseTo(balancedProd.clay * 0.9, 6);

    // Oasis terrain: +20% all yields
    const oasisProd = getProductionPerTick(
      { ...state.villages[cap.id], policy: 'balanced' },
      'oasis'
    );
    expect(oasisProd.clay).toBeCloseTo(balancedProd.clay * 1.2, 6);

    // Warehouse cap never exceeded across ticks
    const whCap = getWarehouseCap(state.villages[cap.id].buildings.warehouse);
    state.villages[cap.id].resources = { wood: whCap - 1, clay: whCap - 1, iron: whCap - 1 };
    state = stepTicks(state, 5).state;
    const after = state.villages[cap.id].resources;
    expect(after.wood).toBe(whCap);
    expect(after.clay).toBe(whCap);
    expect(after.iron).toBe(whCap);
  });

  it('enforces MAX_BUILD_QUEUE (3), HQ build-time scaling, and 90%/100% cancel refunds', () => {
    let state = createInitialGameState('econ-queue-2');
    const cap = getPlayerVillages(state)[0];
    state.villages[cap.id].buildings.warehouse = 8;
    state.villages[cap.id].buildings.farm = 8;
    state.villages[cap.id].resources = { wood: 5000, clay: 5000, iron: 5000 };

    // HQ build-time scaling check
    const lv4TimeAtHq2 = getBuildingTime('academy', 4, 2, false);
    const lv4TimeAtHq10 = getBuildingTime('academy', 4, 10, false);
    const lv4TimeWithCodex = getBuildingTime('academy', 4, 10, true);
    expect(lv4TimeAtHq10).toBeLessThan(lv4TimeAtHq2);
    expect(lv4TimeWithCodex).toBeLessThanOrEqual(lv4TimeAtHq10);

    // Queue 3 items (MAX_BUILD_QUEUE = 3)
    for (let i = 0; i < MAX_BUILD_QUEUE; i++) {
      const q = dispatchCommand(state, {
        type: 'QUEUE_BUILDING',
        villageId: cap.id,
        buildingId: 'timberCamp',
      });
      expect(q.ok).toBe(true);
      state = q.state;
    }
    expect(state.villages[cap.id].buildQueue).toHaveLength(MAX_BUILD_QUEUE);

    // 4th item rejected without altering queue or resources
    const resBefore4th = { ...state.villages[cap.id].resources };
    const fourth = dispatchCommand(state, {
      type: 'QUEUE_BUILDING',
      villageId: cap.id,
      buildingId: 'clayPit',
    });
    expect(fourth.ok).toBe(false);
    expect(state.villages[cap.id].buildQueue).toHaveLength(MAX_BUILD_QUEUE);
    expect(state.villages[cap.id].resources).toEqual(resBefore4th);

    // Cancel unstarted queued item (index 2) -> 100% refund
    const unstartedCost = state.villages[cap.id].buildQueue[2].costPaid;
    const beforeCancelUnstarted = { ...state.villages[cap.id].resources };
    const cancelUnstarted = dispatchCommand(state, {
      type: 'CANCEL_BUILDING',
      villageId: cap.id,
      queueIndex: 2,
    });
    expect(cancelUnstarted.ok).toBe(true);
    state = cancelUnstarted.state;
    expect(state.villages[cap.id].resources).toEqual({
      wood: beforeCancelUnstarted.wood + unstartedCost.wood,
      clay: beforeCancelUnstarted.clay + unstartedCost.clay,
      iron: beforeCancelUnstarted.iron + unstartedCost.iron,
    });

    // Cancel active head (index 0) -> 90% refund on started Lv3 + 100% of (Lv4 - Lv3) cascade refund
    const activeCost = state.villages[cap.id].buildQueue[0].costPaid;
    const oldNextCost = state.villages[cap.id].buildQueue[1].costPaid;
    const beforeCancelActive = { ...state.villages[cap.id].resources };
    const cancelActive = dispatchCommand(state, {
      type: 'CANCEL_BUILDING',
      villageId: cap.id,
      queueIndex: 0,
    });
    expect(cancelActive.ok).toBe(true);
    state = cancelActive.state;

    // Cascaded remaining item is now targetLevel 3
    expect(state.villages[cap.id].buildQueue).toHaveLength(1);
    expect(state.villages[cap.id].buildQueue[0].buildingId).toBe('timberCamp');
    expect(state.villages[cap.id].buildQueue[0].targetLevel).toBe(3);

    const newNextCost = state.villages[cap.id].buildQueue[0].costPaid;
    expect(state.villages[cap.id].resources).toEqual({
      wood:
        beforeCancelActive.wood +
        Math.floor(activeCost.wood * 0.9) +
        (oldNextCost.wood - newNextCost.wood),
      clay:
        beforeCancelActive.clay +
        Math.floor(activeCost.clay * 0.9) +
        (oldNextCost.clay - newNextCost.clay),
      iron:
        beforeCancelActive.iron +
        Math.floor(activeCost.iron * 0.9) +
        (oldNextCost.iron - newNextCost.iron),
    });
    expect(state.villages[cap.id].resources).toEqual({
      wood: 4904,
      clay: 4923,
      iron: 4942,
    });

    // Step ticks through completion: timberCamp finishes at Lv3 (never skipping to Lv4)
    state = stepTicks(state, 20).state;
    expect(state.villages[cap.id].buildQueue).toHaveLength(0);
    expect(state.villages[cap.id].buildings.timberCamp).toBe(3);

    // Queueing another timberCamp targets Lv4 (no duplicate targetLevel)
    const queueLv4 = dispatchCommand(state, {
      type: 'QUEUE_BUILDING',
      villageId: cap.id,
      buildingId: 'timberCamp',
    });
    expect(queueLv4.ok).toBe(true);
    expect(queueLv4.state.villages[cap.id].buildQueue[0].targetLevel).toBe(4);
  });

  it('tracks population across buildings, garrison, training, and marches, and prevents soft-lock', () => {
    let state = createInitialGameState('econ-pop-3');
    const cap = getPlayerVillages(state)[0];
    state.villages[cap.id].resources = { wood: 4000, clay: 4000, iron: 4000 };

    const initialPop = getVillagePopUsed(state, cap.id);
    // Train 5 spearmen (pop 1 each)
    const trainRes = dispatchCommand(state, {
      type: 'TRAIN_UNITS',
      villageId: cap.id,
      unitId: 'spearman',
      count: 5,
    });
    expect(trainRes.ok).toBe(true);
    state = trainRes.state;
    expect(getVillagePopUsed(state, cap.id)).toBe(initialPop + 5);

    // Step until training completes; pop should stay conserved (train queue -> garrison)
    state = stepTicks(state, 15).state;
    expect(state.villages[cap.id].trainQueues.barracks).toHaveLength(0);
    expect(getVillagePopUsed(state, cap.id)).toBe(initialPop + 5);

    // Dispatch a march from origin -> popUsed still counts origin marches
    const ruinTile = state.tiles.find(
      (t) => t.terrain === 'ancient_ruins' && Math.hypot(t.x - 11, t.y - 11) <= 5
    )!;
    const marchRes = dispatchCommand(state, {
      type: 'DISPATCH_MARCH',
      originVillageId: cap.id,
      targetX: ruinTile.x,
      targetY: ruinTile.y,
      mission: 'expedition',
      units: { spearman: 4 },
    });
    expect(marchRes.ok).toBe(true);
    state = marchRes.state;
    expect(getVillagePopUsed(state, cap.id)).toBe(initialPop + 5);

    // Force popUsed >= popCap to test anti-soft-lock invariant
    const popCap = getVillageEffectivePopCap(state, state.villages[cap.id]);
    state.villages[cap.id].garrison.spearman += popCap + 50;
    const overPop = getVillagePopUsed(state, cap.id);
    expect(overPop).toBeGreaterThanOrEqual(popCap);

    // Pop-costing buildings and unit training MUST be blocked
    const blockedBarracks = dispatchCommand(state, {
      type: 'QUEUE_BUILDING',
      villageId: cap.id,
      buildingId: 'barracks',
    });
    expect(blockedBarracks.ok).toBe(false);

    const blockedTrain = dispatchCommand(state, {
      type: 'TRAIN_UNITS',
      villageId: cap.id,
      unitId: 'spearman',
      count: 1,
    });
    expect(blockedTrain.ok).toBe(false);

    // Anti-soft-lock: Farm and Warehouse upgrades MUST STILL SUCCEED when popUsed >= popCap!
    const farmUpgrade = dispatchCommand(state, {
      type: 'QUEUE_BUILDING',
      villageId: cap.id,
      buildingId: 'farm',
    });
    expect(farmUpgrade.ok).toBe(true);
    state = farmUpgrade.state;

    const whUpgrade = dispatchCommand(state, {
      type: 'QUEUE_BUILDING',
      villageId: cap.id,
      buildingId: 'warehouse',
    });
    expect(whUpgrade.ok).toBe(true);
    state = whUpgrade.state;

    expect(getVillageQueuedBuildingPop(state.villages[cap.id])).toBe(0);
    const farmCost = getBuildingCost('farm', state.villages[cap.id].buildings.farm + 1);
    expect(farmCost.wood).toBeGreaterThan(0);
  });

  it('enforces Market trade rates (0.85 default vs 0.92 logistics) and Caravan conservation', () => {
    let state = createInitialGameState('econ-market-4');
    const cap = getPlayerVillages(state)[0];
    state.villages[cap.id].buildings.market = 3;
    state.villages[cap.id].buildings.warehouse = 10;
    state.villages[cap.id].resources = { wood: 2000, clay: 500, iron: 500 };

    // Default market rate 0.85
    expect(getMarketRate(false)).toBe(0.85);
    expect(getMarketRate(true)).toBe(0.92);

    const trade1 = dispatchCommand(state, {
      type: 'MARKET_TRADE',
      villageId: cap.id,
      sellResource: 'wood',
      buyResource: 'clay',
      amount: 1000,
    });
    expect(trade1.ok).toBe(true);
    state = trade1.state;
    expect(state.villages[cap.id].resources.wood).toBe(1000);
    expect(state.villages[cap.id].resources.clay).toBe(500 + 850);

    // With logistics tech -> 0.92
    state.factions.faction_player.completedTechs.push('logistics');
    const trade2 = dispatchCommand(state, {
      type: 'MARKET_TRADE',
      villageId: cap.id,
      sellResource: 'wood',
      buyResource: 'iron',
      amount: 500,
    });
    expect(trade2.ok).toBe(true);
    state = trade2.state;
    expect(state.villages[cap.id].resources.wood).toBe(500);
    expect(state.villages[cap.id].resources.iron).toBe(500 + 460);

    // Settle a second friendly village at (12, 11) to test inter-village Caravan conservation
    const settleRes = dispatchCommand(state, {
      type: 'DISPATCH_MARCH',
      originVillageId: cap.id,
      targetX: 12,
      targetY: 11,
      mission: 'settle',
      units: { settler: 1 },
    });
    expect(settleRes.ok).toBe(true);
    state = settleRes.state;
    state = stepTicks(state, 5).state;

    const playerVillages = getPlayerVillages(state);
    expect(playerVillages).toHaveLength(2);
    const origin = playerVillages.find((v) => v.id === cap.id)!;
    const outpost = playerVillages.find((v) => v.id !== cap.id)!;
    outpost.buildings.warehouse = 5;

    // Zero out production during caravan flight by recording exact resources before/after minus production
    origin.buildings.timberCamp = 0;
    origin.buildings.clayPit = 0;
    origin.buildings.ironMine = 0;
    outpost.buildings.timberCamp = 0;
    outpost.buildings.clayPit = 0;
    outpost.buildings.ironMine = 0;

    origin.resources = { wood: 1200, clay: 1000, iron: 800 };
    outpost.resources = { wood: 100, clay: 100, iron: 100 };

    // Exceeding caravan capacity is rejected
    const overCap = dispatchCommand(state, {
      type: 'DISPATCH_MARCH',
      originVillageId: origin.id,
      targetX: outpost.x,
      targetY: outpost.y,
      mission: 'caravan',
      units: {},
      caravanResources: { wood: 1000, clay: 1000, iron: 1000 },
    });
    expect(overCap.ok).toBe(false);

    // Valid caravan dispatch preserves exact resource sum across origin + cargo + outpost
    const cargo = { wood: 300, clay: 200, iron: 150 };
    const totalBefore = {
      wood: origin.resources.wood + outpost.resources.wood,
      clay: origin.resources.clay + outpost.resources.clay,
      iron: origin.resources.iron + outpost.resources.iron,
    };

    const carRes = dispatchCommand(state, {
      type: 'DISPATCH_MARCH',
      originVillageId: origin.id,
      targetX: outpost.x,
      targetY: outpost.y,
      mission: 'caravan',
      units: {},
      caravanResources: cargo,
    });
    expect(carRes.ok).toBe(true);
    state = carRes.state;

    // Origin deducted immediately
    expect(state.villages[origin.id].resources).toEqual({ wood: 900, clay: 800, iron: 650 });

    // Step until caravan arrives
    state = stepTicks(state, 5).state;
    expect(state.marches.filter((m) => m.mission === 'caravan')).toHaveLength(0);

    const totalAfter = {
      wood: state.villages[origin.id].resources.wood + state.villages[outpost.id].resources.wood,
      clay: state.villages[origin.id].resources.clay + state.villages[outpost.id].resources.clay,
      iron: state.villages[origin.id].resources.iron + state.villages[outpost.id].resources.iron,
    };
    expect(totalAfter).toEqual(totalBefore);
  });
});
