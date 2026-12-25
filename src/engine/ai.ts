import {
  MAX_BUILD_QUEUE,
  TERRAIN_DEFS,
  getBuildingCost,
  getCoinMintCost,
  getProductionPerTick,
  getRequiredCoinsForNthNoble,
  getWarehouseCap,
  hasResources,
  meetsBuildingRequirements,
} from './constants';
import { randInt } from './rng';
import {
  dispatchCommand,
  getFactionNobleCount,
  getTileAt,
  getVillageEffectivePopCap,
  getVillagePopUsed,
  getVillageQueuedBuildingPop,
} from './simulation';
import type { BuildingId, Faction, FactionId, GameState, TechId, UnitId, Village } from './types';

function estimateArmyPower(units: Partial<Record<UnitId, number>>): number {
  return (
    (units.spearman ?? 0) * 12 +
    (units.swordsman ?? 0) * 28 +
    (units.axeman ?? 0) * 45 +
    (units.light_cavalry ?? 0) * 130 +
    (units.heavy_cavalry ?? 0) * 155 +
    (units.ram ?? 0) * 18 +
    (units.catapult ?? 0) * 60
  );
}

function pickAiTech(faction: Faction): TechId | null {
  const priorityByPersonality: Record<string, TechId[]> = {
    warlord: ['iron_forging', 'siege_engineering', 'barding', 'cartography', 'crop_rotation', 'logistics', 'heraldic_law'],
    merchant: ['crop_rotation', 'logistics', 'cartography', 'espionage_network', 'barding', 'iron_forging', 'heraldic_law'],
    expansionist: ['cartography', 'crop_rotation', 'logistics', 'heraldic_law', 'iron_forging', 'barding'],
  };
  const order = priorityByPersonality[faction.personality] ?? ['crop_rotation', 'iron_forging', 'cartography'];
  for (const techId of order) {
    if (faction.completedTechs.includes(techId)) continue;
    if (techId === 'espionage_network' && !faction.completedTechs.includes('cartography')) continue;
    if (techId === 'logistics' && !faction.completedTechs.includes('crop_rotation')) continue;
    if (techId === 'siege_engineering' && !faction.completedTechs.includes('iron_forging')) continue;
    return techId;
  }
  return null;
}

function pickAiBuilding(
  state: GameState,
  village: Village,
  personality: Faction['personality']
): BuildingId | null {
  const popUsed = getVillagePopUsed(state, village.id) + getVillageQueuedBuildingPop(village);
  const popCap = getVillageEffectivePopCap(state, village);
  if (
    popUsed / Math.max(1, popCap) >= 0.78 &&
    village.buildings.farm < 25 &&
    !village.buildQueue.some((q) => q.buildingId === 'farm')
  ) {
    return 'farm';
  }

  const whCap = getWarehouseCap(village.buildings.warehouse);
  if (
    Math.max(village.resources.wood, village.resources.clay, village.resources.iron) > whCap * 0.75 &&
    village.buildings.warehouse < 25 &&
    !village.buildQueue.some((q) => q.buildingId === 'warehouse')
  ) {
    return 'warehouse';
  }

  const b = village.buildings;
  const candidates: BuildingId[] = [];

  if (b.timberCamp <= b.clayPit && b.timberCamp <= b.ironMine && b.timberCamp < 10) {
    candidates.push('timberCamp');
  } else if (b.clayPit <= b.ironMine && b.clayPit < 10) {
    candidates.push('clayPit');
  } else if (b.ironMine < 10) {
    candidates.push('ironMine');
  }

  if (personality === 'warlord') {
    candidates.push('barracks', 'smithy', 'stable', 'headquarters', 'wall', 'workshop', 'market', 'academy');
  } else if (personality === 'merchant') {
    candidates.push('market', 'wall', 'smithy', 'watchtower', 'headquarters', 'barracks', 'stable', 'academy');
  } else {
    candidates.push('headquarters', 'market', 'smithy', 'barracks', 'academy', 'stable', 'wall');
  }

  for (const id of candidates) {
    const queued = village.buildQueue.filter((q) => q.buildingId === id).length;
    const targetLevel = b[id] + queued + 1;
    if (targetLevel > 12) continue;
    const def = {
      headquarters: { req: undefined, pop: 3 },
      timberCamp: { req: undefined, pop: 2 },
      clayPit: { req: undefined, pop: 2 },
      ironMine: { req: undefined, pop: 2 },
      warehouse: { req: undefined, pop: 0 },
      farm: { req: undefined, pop: 0 },
      barracks: { req: { headquarters: 1 }, pop: 3 },
      smithy: { req: { headquarters: 2, barracks: 1 }, pop: 4 },
      market: { req: { headquarters: 2, warehouse: 1 }, pop: 3 },
      wall: { req: { barracks: 1 }, pop: 1 },
      watchtower: { req: { headquarters: 2 }, pop: 2 },
      stable: { req: { barracks: 3, smithy: 2 }, pop: 4 },
      workshop: { req: { headquarters: 4, smithy: 3 }, pop: 5 },
      academy: { req: { headquarters: 5, smithy: 3, market: 2 }, pop: 8 },
    }[id];
    if (!meetsBuildingRequirements(b, def.req)) continue;
    if (def.pop > 0 && popUsed + def.pop > popCap) continue;
    const cost = getBuildingCost(id, targetLevel);
    if (hasResources(village.resources, cost)) {
      return id;
    }
  }
  return null;
}

export function runAiTurn(inputState: GameState): GameState {
  let state = inputState;

  const aiFactionIds: FactionId[] = ['faction_vane', 'faction_mirelle', 'faction_thorne'];
  for (const fId of aiFactionIds) {
    const faction = state.factions[fId];
    if (!faction || faction.eliminated) continue;

    const villages = Object.values(state.villages).filter((v) => v.ownerId === fId);
    if (villages.length === 0) continue;

    // 1. Research if idle
    if (!faction.activeResearch) {
      const nextTech = pickAiTech(faction);
      if (nextTech) {
        const res = dispatchCommand(state, {
          type: 'START_RESEARCH',
          villageId: villages[0].id,
          techId: nextTech,
        });
        if (res.ok) state = res.state;
      }
    }

    for (const v of villages) {
      const liveV = state.villages[v.id];
      if (!liveV) continue;

      // 2. Build infrastructure
      if (liveV.buildQueue.length < MAX_BUILD_QUEUE) {
        const buildTarget = pickAiBuilding(state, liveV, faction.personality);
        if (buildTarget) {
          const res = dispatchCommand(state, {
            type: 'QUEUE_BUILDING',
            villageId: liveV.id,
            buildingId: buildTarget,
          });
          if (res.ok) state = res.state;
        }
      }

      // 3. Mint coins or train Settlers/Noblemen if Academy built
      const afterBuildV = state.villages[v.id];
      if (!afterBuildV) continue;
      if (afterBuildV.buildings.academy >= 1 && afterBuildV.trainQueues.academy.length === 0) {
        const curFaction = state.factions[fId];
        const noblesCount = getFactionNobleCount(state, fId);
        const neededCoins = getRequiredCoinsForNthNoble(noblesCount + 1);
        if (curFaction.coins < neededCoins) {
          const coinCost = getCoinMintCost(curFaction.completedTechs.includes('heraldic_law'));
          if (hasResources(afterBuildV.resources, coinCost)) {
            const res = dispatchCommand(state, {
              type: 'MINT_COIN',
              villageId: afterBuildV.id,
              count: 1,
            });
            if (res.ok) state = res.state;
          }
        } else if (faction.personality === 'expansionist' && afterBuildV.garrison.settler === 0) {
          const res = dispatchCommand(state, {
            type: 'TRAIN_UNITS',
            villageId: afterBuildV.id,
            unitId: 'settler',
            count: 1,
          });
          if (res.ok) state = res.state;
        } else {
          const res = dispatchCommand(state, {
            type: 'TRAIN_UNITS',
            villageId: afterBuildV.id,
            unitId: 'nobleman',
            count: 1,
          });
          if (res.ok) state = res.state;
        }
      }

      // 4. Train combat troops
      const trainV = state.villages[v.id];
      if (!trainV) continue;
      if (trainV.buildings.barracks >= 1 && trainV.trainQueues.barracks.length < 2) {
        const unitToTrain: UnitId =
          faction.personality === 'warlord' && trainV.buildings.barracks >= 2 && trainV.buildings.smithy >= 1
            ? 'axeman'
            : trainV.buildings.smithy >= 1 && trainV.garrison.swordsman < 10
            ? 'swordsman'
            : 'spearman';
        const res = dispatchCommand(state, {
          type: 'TRAIN_UNITS',
          villageId: trainV.id,
          unitId: unitToTrain,
          count: 3,
        });
        if (res.ok) state = res.state;
      }
      if (trainV.buildings.stable >= 1 && trainV.trainQueues.stable.length === 0) {
        const cavUnit: UnitId = trainV.buildings.smithy >= 2 ? 'light_cavalry' : 'scout';
        const res = dispatchCommand(state, {
          type: 'TRAIN_UNITS',
          villageId: trainV.id,
          unitId: cavUnit,
          count: cavUnit === 'scout' ? 1 : 2,
        });
        if (res.ok) state = res.state;
      }

      // 5. Launch Settler / Expedition / Raid when garrison is ready
      const marchV = state.villages[v.id];
      if (!marchV) continue;
      const activeOutgoing = state.marches.filter(
        (m) => m.originVillageId === marchV.id && m.phase === 'outbound'
      ).length;
      if (activeOutgoing >= 2) continue;

      if (marchV.garrison.settler >= 1 && marchV.garrison.spearman >= 4) {
        // Look for nearby settleable tile within radius 4
        let settleTarget: { x: number; y: number } | null = null;
        for (let r = 2; r <= 4 && !settleTarget; r++) {
          for (let dy = -r; dy <= r && !settleTarget; dy++) {
            for (let dx = -r; dx <= r && !settleTarget; dx++) {
              const t = getTileAt(state, marchV.x + dx, marchV.y + dy);
              if (t && TERRAIN_DEFS[t.terrain].settleable && !t.villageId && !t.ruinSite) {
                settleTarget = { x: t.x, y: t.y };
              }
            }
          }
        }
        if (settleTarget) {
          const res = dispatchCommand(state, {
            type: 'DISPATCH_MARCH',
            originVillageId: marchV.id,
            targetX: settleTarget.x,
            targetY: settleTarget.y,
            mission: 'settle',
            units: { settler: 1, spearman: 4 },
          });
          if (res.ok) state = res.state;
          continue;
        }
      }

      // Raid nearest Barbarian or weaker neighbor if warlord/expansionist and enough troops
      const availableAttackPower = estimateArmyPower({
        axeman: marchV.garrison.axeman,
        light_cavalry: marchV.garrison.light_cavalry,
        spearman: Math.max(0, marchV.garrison.spearman - 6),
        swordsman: Math.max(0, marchV.garrison.swordsman - 3),
      });

      const threshold = faction.personality === 'warlord' ? 280 : 440;
      if (availableAttackPower >= threshold && state.tick >= 24) {
        const targets = Object.values(state.villages)
          .filter((other) => other.ownerId !== fId)
          .map((other) => ({
            village: other,
            dist: Math.hypot(other.x - marchV.x, other.y - marchV.y),
            defPower: estimateArmyPower(other.garrison) * (1 + other.buildings.wall * 0.15),
          }))
          .filter((entry) => entry.dist <= 11 && availableAttackPower > entry.defPower * 1.15)
          .sort((a, b) => a.dist - b.dist);

        if (targets.length > 0) {
          const pickIdx =
            targets.length > 1
              ? randInt(state.rngState, 0, Math.min(1, targets.length - 1))
              : { value: 0, nextState: state.rngState };
          state = { ...state, rngState: pickIdx.nextState };
          const target = targets[pickIdx.value].village;
          const sendUnits: Partial<Record<UnitId, number>> = {};
          if (marchV.garrison.axeman > 0) sendUnits.axeman = marchV.garrison.axeman;
          if (marchV.garrison.light_cavalry > 0) {
            sendUnits.light_cavalry = marchV.garrison.light_cavalry;
          }
          if (marchV.garrison.spearman > 6) sendUnits.spearman = marchV.garrison.spearman - 6;
          if (marchV.garrison.swordsman > 3) sendUnits.swordsman = marchV.garrison.swordsman - 3;
          if (marchV.garrison.nobleman > 0) sendUnits.nobleman = 1;

          const mission = (sendUnits.nobleman ?? 0) > 0 ? 'conquer' : 'raid';
          const res = dispatchCommand(state, {
            type: 'DISPATCH_MARCH',
            originVillageId: marchV.id,
            targetX: target.x,
            targetY: target.y,
            mission,
            units: sendUnits,
          });
          if (res.ok) state = res.state;
        }
      }
    }

    //Keep unused import lint happy if any helper used later
    void getProductionPerTick;
  }

  return state;
}
