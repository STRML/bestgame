import {
  POLICY_DEFS,
  TERRAIN_DEFS,
  UNIT_IDS,
  UNITS,
  getArmyCarryCapacity,
} from './constants';
import { nextRandom, randInt } from './rng';
import type {
  BuildingId,
  ExpeditionSite,
  Faction,
  MissionType,
  RelicId,
  Resources,
  Tile,
  UnitId,
  Village,
} from './types';

export interface BattleResolution {
  outcome: 'attacker_win' | 'defender_win';
  attackerInitial: Partial<Record<UnitId, number>>;
  attackerLost: Partial<Record<UnitId, number>>;
  attackerRemaining: Partial<Record<UnitId, number>>;
  defenderInitial: Partial<Record<UnitId, number>>;
  defenderLost: Partial<Record<UnitId, number>>;
  defenderRemaining: Partial<Record<UnitId, number>>;
  wallBefore: number;
  wallAfter: number;
  damagedBuilding: { buildingId: BuildingId; before: number; after: number } | null;
  plunder: Resources;
  loyaltyBefore: number;
  loyaltyAfter: number;
  loyaltyDelta: number;
  conquered: boolean;
  nextRngState: number;
}

export interface ScoutResolution {
  success: boolean;
  scoutsSent: number;
  scoutsLost: number;
  scoutsReturned: number;
  defenderScoutsLost: number;
  nextRngState: number;
}

export interface RuinResolution {
  outcomeKind: 'relic' | 'vault' | 'treatise' | 'ambush' | 'already_looted';
  ambushWon: boolean;
  relicId?: RelicId;
  loot: Resources;
  techBoostFraction: number;
  unitsLost: Partial<Record<UnitId, number>>;
  unitsRemaining: Partial<Record<UnitId, number>>;
  nextRngState: number;
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function cloneUnitCounts(units: Partial<Record<UnitId, number>>): Partial<Record<UnitId, number>> {
  const out: Partial<Record<UnitId, number>> = {};
  for (const u of UNIT_IDS) {
    const c = units[u] ?? 0;
    if (c > 0) out[u] = c;
  }
  return out;
}

function sumUnits(units: Partial<Record<UnitId, number>>): number {
  let total = 0;
  for (const u of UNIT_IDS) {
    total += units[u] ?? 0;
  }
  return total;
}

function applyLossRatioWithSurvivor(
  initial: Partial<Record<UnitId, number>>,
  lossRatio: number,
  guaranteeOneSurvivor: boolean
): {
  remaining: Partial<Record<UnitId, number>>;
  lost: Partial<Record<UnitId, number>>;
} {
  const remaining: Partial<Record<UnitId, number>> = {};
  const lost: Partial<Record<UnitId, number>> = {};
  let totalInit = 0;
  let totalRem = 0;
  let largestUnit: UnitId | null = null;
  let largestCount = 0;

  for (const u of UNIT_IDS) {
    const count = initial[u] ?? 0;
    if (count <= 0) continue;
    totalInit += count;
    if (count > largestCount) {
      largestCount = count;
      largestUnit = u;
    }
    const uLost = clamp(Math.round(count * lossRatio), 0, count);
    const uRem = count - uLost;
    if (uLost > 0) lost[u] = uLost;
    if (uRem > 0) remaining[u] = uRem;
    totalRem += uRem;
  }

  if (guaranteeOneSurvivor && totalInit > 0 && totalRem === 0 && largestUnit !== null) {
    remaining[largestUnit] = 1;
    const initCount = initial[largestUnit] ?? 1;
    if (initCount - 1 > 0) {
      lost[largestUnit] = initCount - 1;
    } else {
      delete lost[largestUnit];
    }
  }

  return { remaining, lost };
}

export function resolveScoutMission(
  attackerUnits: Partial<Record<UnitId, number>>,
  defenderVillage: Village,
  attackerFaction: Faction,
  defenderFaction: Faction,
  rngState: number
): ScoutResolution {
  const scoutsSent = attackerUnits.scout ?? 0;
  const defenderScouts = defenderVillage.garrison.scout ?? 0;
  const wallLevel = defenderVillage.buildings.wall;

  if (scoutsSent <= 0) {
    return {
      success: false,
      scoutsSent: 0,
      scoutsLost: 0,
      scoutsReturned: 0,
      defenderScoutsLost: 0,
      nextRngState: rngState,
    };
  }

  const attEspMod = attackerFaction.completedTechs.includes('espionage_network') ? 1.35 : 1.0;
  const defEspMod = defenderFaction.completedTechs.includes('espionage_network') ? 1.35 : 1.0;

  const { value: roll, nextState } = nextRandom(rngState);
  const variance = 0.96 + roll * 0.08;

  const attScore = scoutsSent * 1.25 * attEspMod * variance;
  const defScore = defenderScouts * (1 + wallLevel * 0.05) * defEspMod;

  if (defenderScouts === 0 || attScore > defScore) {
    let scoutsLost = 0;
    let defenderScoutsLost = 0;
    if (defenderScouts > 0) {
      const ratio = clamp((defScore / Math.max(0.01, attScore)) * 0.55, 0, 0.85);
      scoutsLost = Math.min(scoutsSent - 1, Math.floor(scoutsSent * ratio));
      defenderScoutsLost = Math.floor(
        defenderScouts * clamp((attScore / (attScore + defScore)) * 0.5, 0.1, 0.65)
      );
    }
    return {
      success: true,
      scoutsSent,
      scoutsLost,
      scoutsReturned: scoutsSent - scoutsLost,
      defenderScoutsLost,
      nextRngState: nextState,
    };
  }

  const defenderScoutsLost = Math.floor(
    defenderScouts * clamp((attScore / Math.max(0.01, defScore)) * 0.4, 0, 0.5)
  );
  return {
    success: false,
    scoutsSent,
    scoutsLost: scoutsSent,
    scoutsReturned: 0,
    defenderScoutsLost,
    nextRngState: nextState,
  };
}

export function resolveBattle(
  attackerUnits: Partial<Record<UnitId, number>>,
  defenderVillage: Village,
  defenderTile: Tile,
  attackerFaction: Faction,
  defenderFaction: Faction,
  mission: MissionType,
  catapultTarget: BuildingId | undefined,
  rngState: number,
  attackerSmithyLevel = 0
): BattleResolution {
  let stateRng = rngState;
  const attackerInitial = cloneUnitCounts(attackerUnits);
  const defenderInitial = cloneUnitCounts(defenderVillage.garrison);
  const totalAttUnits = sumUnits(attackerInitial);
  const totalDefUnits = sumUnits(defenderInitial);

  // Phase 1: Ram Wall Siege
  const wallBefore = defenderVillage.buildings.wall;
  const rams = attackerInitial.ram ?? 0;
  const siegeMod = attackerFaction.completedTechs.includes('siege_engineering') ? 1.3 : 1.0;
  const ramPower = rams * 1.0 * siegeMod;
  const wallDrop =
    wallBefore > 0 && rams > 0
      ? Math.min(wallBefore, Math.floor(ramPower / (4 + wallBefore * 1.5)))
      : 0;
  const wallAfter = wallBefore - wallDrop;

  // Phase 2: Main Battle Clash
  let infOff = 0;
  let cavOff = 0;
  for (const u of UNIT_IDS) {
    const count = attackerInitial[u] ?? 0;
    if (count <= 0) continue;
    const def = UNITS[u];
    if (def.category === 'cavalry') {
      cavOff += count * def.offense;
    } else {
      infOff += count * def.offense;
    }
  }

  const techOffMod = attackerFaction.completedTechs.includes('iron_forging') ? 1.15 : 1.0;
  const relicOffMod = attackerFaction.relics.includes('banner_of_iron') ? 1.1 : 1.0;
  const attSmithyMod = 1 + attackerSmithyLevel * 0.04;

  const rawInfOff = infOff * techOffMod * relicOffMod * attSmithyMod;
  const rawCavOff = cavOff * techOffMod * relicOffMod * attSmithyMod;
  const totalRawOff = rawInfOff + rawCavOff;

  const luckRoll = nextRandom(stateRng);
  stateRng = luckRoll.nextState;
  const luckMod = 0.94 + luckRoll.value * 0.12;
  const attPower = totalRawOff * luckMod;

  const infShare = totalRawOff > 0 ? rawInfOff / totalRawOff : 0.5;
  const cavShare = totalRawOff > 0 ? rawCavOff / totalRawOff : 0.5;

  let weightedUnitDef = 0;
  for (const u of UNIT_IDS) {
    const count = defenderInitial[u] ?? 0;
    if (count <= 0) continue;
    const def = UNITS[u];
    weightedUnitDef += count * (def.defInf * infShare + def.defCav * cavShare);
  }

  const terrainBonus = TERRAIN_DEFS[defenderTile.terrain].defenseMod;
  const policyBonus = POLICY_DEFS[defenderVillage.policy].defenseMod;
  const defSmithyMod = 1 + defenderVillage.buildings.smithy * 0.04;
  const bardingMod = defenderFaction.completedTechs.includes('barding') ? 1.15 : 1.0;

  const defPower =
    (weightedUnitDef + 20 * wallAfter) *
    (1 + 0.05 * wallAfter) *
    terrainBonus *
    policyBonus *
    defSmithyMod *
    bardingMod;

  let attackerWon = false;
  let attackerRemaining: Partial<Record<UnitId, number>> = {};
  let attackerLost: Partial<Record<UnitId, number>> = {};
  let defenderRemaining: Partial<Record<UnitId, number>> = {};
  let defenderLost: Partial<Record<UnitId, number>> = {};

  if (totalAttUnits === 0) {
    attackerWon = false;
    defenderRemaining = cloneUnitCounts(defenderInitial);
  } else if (totalDefUnits === 0 && wallAfter === 0) {
    attackerWon = true;
    attackerRemaining = cloneUnitCounts(attackerInitial);
  } else if (attPower > defPower) {
    attackerWon = true;
    defenderLost = cloneUnitCounts(defenderInitial);
    const attLossRatio =
      defPower <= 0 ? 0 : clamp(Math.pow(defPower / attPower, 1.45), 0.02, 0.96);
    const res = applyLossRatioWithSurvivor(attackerInitial, attLossRatio, true);
    attackerRemaining = res.remaining;
    attackerLost = res.lost;
  } else {
    attackerWon = false;
    attackerLost = cloneUnitCounts(attackerInitial);
    if (totalDefUnits > 0) {
      const defLossRatio =
        attPower <= 0 ? 0 : clamp(Math.pow(attPower / defPower, 1.45), 0.02, 0.96);
      const res = applyLossRatioWithSurvivor(defenderInitial, defLossRatio, true);
      defenderRemaining = res.remaining;
      defenderLost = res.lost;
    }
  }

  // Phase 3: Catapult Strike
  let damagedBuilding: { buildingId: BuildingId; before: number; after: number } | null = null;
  const survivingCats = attackerRemaining.catapult ?? 0;
  if (attackerWon && survivingCats > 0) {
    let targetId: BuildingId = catapultTarget ?? 'barracks';
    if ((defenderVillage.buildings[targetId] ?? 0) <= 0) {
      targetId = 'headquarters';
    }
    const before = defenderVillage.buildings[targetId] ?? 0;
    const minLv =
      targetId === 'headquarters' || targetId === 'farm' || targetId === 'warehouse' ? 1 : 0;
    if (before > minLv) {
      const levelsDestroyed = Math.floor((survivingCats * siegeMod) / (3 + before * 1.2));
      const after = Math.max(minLv, before - levelsDestroyed);
      if (after < before) {
        damagedBuilding = { buildingId: targetId, before, after };
      }
    }
  }

  // Phase 4 & 5: Nobleman Loyalty & Annexation or Plunder
  const loyaltyBefore = defenderVillage.loyalty;
  let loyaltyAfter = loyaltyBefore;
  let loyaltyDelta = 0;
  let conquered = false;
  let plunder: Resources = { wood: 0, clay: 0, iron: 0 };

  if (attackerWon) {
    const survivingNobles = attackerRemaining.nobleman ?? 0;
    if (survivingNobles > 0 && (mission === 'conquer' || mission === 'attack')) {
      const baseDropRoll = randInt(stateRng, 20, 35);
      stateRng = baseDropRoll.nextState;
      let drop = baseDropRoll.value;
      if (attackerFaction.completedTechs.includes('heraldic_law')) {
        drop += 5;
      }
      if (attackerFaction.relics.includes('sovereign_seal')) {
        drop += Math.max(3, Math.round(baseDropRoll.value * 0.15));
      }
      loyaltyAfter = loyaltyBefore - drop;
      loyaltyDelta = drop;
      if (loyaltyAfter <= 0) {
        conquered = true;
        loyaltyAfter = 25;
        const leftNobles = survivingNobles - 1;
        if (leftNobles > 0) {
          attackerRemaining.nobleman = leftNobles;
        } else {
          delete attackerRemaining.nobleman;
        }
      }
    }

    if (!conquered && mission !== 'siege') {
      const hasLogistics = attackerFaction.completedTechs.includes('logistics');
      const cap = getArmyCarryCapacity(attackerRemaining, hasLogistics);
      if (cap > 0) {
        const availWood = Math.max(0, Math.floor(defenderVillage.resources.wood));
        const availClay = Math.max(0, Math.floor(defenderVillage.resources.clay));
        const availIron = Math.max(0, Math.floor(defenderVillage.resources.iron));
        const totalAvail = availWood + availClay + availIron;
        if (totalAvail > 0) {
          const takeRatio = Math.min(1, cap / totalAvail);
          let takeWood = Math.floor(availWood * takeRatio);
          let takeClay = Math.floor(availClay * takeRatio);
          let takeIron = Math.floor(availIron * takeRatio);
          // Distribute remainder up to cap cleanly
          let remainder = Math.min(cap, totalAvail) - (takeWood + takeClay + takeIron);
          if (remainder > 0 && availWood - takeWood > 0) {
            const add = Math.min(remainder, availWood - takeWood);
            takeWood += add;
            remainder -= add;
          }
          if (remainder > 0 && availClay - takeClay > 0) {
            const add = Math.min(remainder, availClay - takeClay);
            takeClay += add;
            remainder -= add;
          }
          if (remainder > 0 && availIron - takeIron > 0) {
            const add = Math.min(remainder, availIron - takeIron);
            takeIron += add;
          }
          plunder = { wood: takeWood, clay: takeClay, iron: takeIron };
        }
      }
    }
  }

  return {
    outcome: attackerWon ? 'attacker_win' : 'defender_win',
    attackerInitial,
    attackerLost,
    attackerRemaining,
    defenderInitial,
    defenderLost,
    defenderRemaining,
    wallBefore,
    wallAfter,
    damagedBuilding,
    plunder,
    loyaltyBefore,
    loyaltyAfter,
    loyaltyDelta,
    conquered,
    nextRngState: stateRng,
  };
}

export function resolveRuinExpedition(
  site: ExpeditionSite,
  units: Partial<Record<UnitId, number>>,
  faction: Faction,
  rngState: number
): RuinResolution {
  const initial = cloneUnitCounts(units);
  if (site.visited) {
    return {
      outcomeKind: 'already_looted',
      ambushWon: false,
      loot: { wood: 0, clay: 0, iron: 0 },
      techBoostFraction: 0,
      unitsLost: {},
      unitsRemaining: initial,
      nextRngState: rngState,
    };
  }

  let stateRng = rngState;

  if (site.kind === 'relic') {
    if (site.relicId && !faction.relics.includes(site.relicId)) {
      return {
        outcomeKind: 'relic',
        ambushWon: true,
        relicId: site.relicId,
        loot: { wood: 180, clay: 180, iron: 180 },
        techBoostFraction: 0,
        unitsLost: {},
        unitsRemaining: initial,
        nextRngState: stateRng,
      };
    }
    return {
      outcomeKind: 'vault',
      ambushWon: true,
      loot: { wood: 420, clay: 420, iron: 420 },
      techBoostFraction: 0,
      unitsLost: {},
      unitsRemaining: initial,
      nextRngState: stateRng,
    };
  }

  if (site.kind === 'vault') {
    const w = randInt(stateRng, 350, 600);
    stateRng = w.nextState;
    const c = randInt(stateRng, 350, 600);
    stateRng = c.nextState;
    const i = randInt(stateRng, 350, 600);
    stateRng = i.nextState;
    return {
      outcomeKind: 'vault',
      ambushWon: true,
      loot: { wood: w.value, clay: c.value, iron: i.value },
      techBoostFraction: 0,
      unitsLost: {},
      unitsRemaining: initial,
      nextRngState: stateRng,
    };
  }

  if (site.kind === 'treatise') {
    return {
      outcomeKind: 'treatise',
      ambushWon: true,
      loot: { wood: 160, clay: 160, iron: 160 },
      techBoostFraction: 0.5,
      unitsLost: {},
      unitsRemaining: initial,
      nextRngState: stateRng,
    };
  }

  // Ambush vs Ruin Wardens
  let attPower = 0;
  for (const u of UNIT_IDS) {
    const cnt = initial[u] ?? 0;
    if (cnt > 0) {
      attPower += cnt * UNITS[u].offense;
    }
  }
  const techOffMod = faction.completedTechs.includes('iron_forging') ? 1.15 : 1.0;
  const relicOffMod = faction.relics.includes('banner_of_iron') ? 1.1 : 1.0;
  attPower *= techOffMod * relicOffMod;

  const wardenPower = 85;
  if (attPower > wardenPower) {
    const lossRatio = clamp(Math.pow(wardenPower / attPower, 1.45), 0.04, 0.75);
    const { remaining, lost } = applyLossRatioWithSurvivor(initial, lossRatio, true);
    const rewardRelic =
      site.relicId && !faction.relics.includes(site.relicId) ? site.relicId : undefined;
    return {
      outcomeKind: 'ambush',
      ambushWon: true,
      relicId: rewardRelic,
      loot: { wood: 320, clay: 320, iron: 320 },
      techBoostFraction: 0,
      unitsLost: lost,
      unitsRemaining: remaining,
      nextRngState: stateRng,
    };
  }

  return {
    outcomeKind: 'ambush',
    ambushWon: false,
    loot: { wood: 0, clay: 0, iron: 0 },
    techBoostFraction: 0,
    unitsLost: initial,
    unitsRemaining: {},
    nextRngState: stateRng,
  };
}
