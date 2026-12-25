import { runAiTurn } from './ai';
import { resolveBattle, resolveRuinExpedition, resolveScoutMission } from './combat';
import {
  AI_DECISION_INTERVAL,
  BUILDINGS,
  FACILITY_IDS,
  LOYALTY_REGEN_TICKS,
  MAP_SIZE,
  MAX_BUILD_QUEUE,
  MAX_HISTORY_ITEMS,
  RELICS,
  TECHS,
  TERRAIN_DEFS,
  UNIT_IDS,
  UNITS,
  addResourcesCapped,
  computeTravelTicks,
  createEmptyBuildingState,
  createEmptyGarrison,
  getArmyCarryCapacity,
  getArmyPop,
  getArmySlowestSpeed,
  getBuildingCost,
  getBuildingTime,
  getCaravanCapacity,
  getCoinMintCost,
  getFarmCap,
  getMarketRate,
  getProductionPerTick,
  getRequiredCoinsForNthNoble,
  getUnitTime,
  getVillageBuildingPop,
  getVisionRadius,
  getWarehouseCap,
  hasResources,
  meetsBuildingRequirements,
  subtractResources,
} from './constants';
import type {
  ArmyMarch,
  ChronicleEntry,
  FactionId,
  GameCommand,
  GameEvent,
  GameState,
  MissionType,
  ReportItem,
  ResourceType,
  Resources,
  Tile,
  UnitId,
  Village,
  VisibilityState,
} from './types';

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function tileIdx(x: number, y: number): number {
  return y * MAP_SIZE + x;
}

export function getTileAt(state: GameState, x: number, y: number): Tile | undefined {
  if (x < 0 || x >= state.mapWidth || y < 0 || y >= state.mapHeight) return undefined;
  return state.tiles[y * state.mapWidth + x];
}

export function getPlayerVillages(state: GameState): Village[] {
  return Object.values(state.villages).filter((v) => v.ownerId === state.playerFactionId);
}

export function getFactionVillages(state: GameState, factionId: FactionId): Village[] {
  return Object.values(state.villages).filter((v) => v.ownerId === factionId);
}

export function getFactionNobleCount(state: GameState, factionId: FactionId): number {
  let count = 0;
  for (const v of Object.values(state.villages)) {
    if (v.ownerId !== factionId) continue;
    count += v.garrison.nobleman ?? 0;
    for (const item of v.trainQueues.academy) {
      if (item.unitId === 'nobleman') {
        count += item.remainingCount;
      }
    }
  }
  for (const m of state.marches) {
    if (m.factionId === factionId) {
      count += m.units.nobleman ?? 0;
    }
  }
  return count;
}

export function getVillagePopUsed(state: GameState, villageId: string): number {
  const village = state.villages[villageId];
  if (!village) return 0;

  let pop = getVillageBuildingPop(village.buildings);
  pop += getArmyPop(village.garrison);

  for (const f of FACILITY_IDS) {
    for (const item of village.trainQueues[f]) {
      pop += item.remainingCount * UNITS[item.unitId].pop;
    }
  }

  for (const march of state.marches) {
    if (march.originVillageId === villageId && march.factionId === village.ownerId) {
      pop += getArmyPop(march.units);
    }
  }

  return pop;
}

export function getVillageQueuedBuildingPop(village: Village): number {
  let pop = 0;
  for (const item of village.buildQueue) {
    pop += BUILDINGS[item.buildingId].popPerLevel;
  }
  return pop;
}

export function getVillageEffectivePopCap(state: GameState, village: Village): number {
  const faction = state.factions[village.ownerId];
  const hasCropRotation = faction ? faction.completedTechs.includes('crop_rotation') : false;
  const tile = getTileAt(state, village.x, village.y);
  const isOasis = tile?.terrain === 'oasis';
  return getFarmCap(village.buildings.farm, hasCropRotation, isOasis);
}

function pushReport(state: GameState, report: ReportItem): void {
  state.reports.push(report);
  if (state.reports.length > MAX_HISTORY_ITEMS) {
    state.reports.splice(0, state.reports.length - MAX_HISTORY_ITEMS);
  }
}

function pushChronicle(state: GameState, entry: ChronicleEntry): void {
  state.chronicle.push(entry);
  if (state.chronicle.length > MAX_HISTORY_ITEMS) {
    state.chronicle.splice(0, state.chronicle.length - MAX_HISTORY_ITEMS);
  }
}

function nextId(state: GameState, prefix: string): string {
  const seq = state.nextEntitySeq++;
  return `${prefix}_${seq}`;
}

function sumUnitRecord(units: Partial<Record<UnitId, number>>): number {
  let total = 0;
  for (const u of UNIT_IDS) {
    total += units[u] ?? 0;
  }
  return total;
}

function formatUnitsShort(units: Partial<Record<UnitId, number>>): string {
  const parts: string[] = [];
  for (const u of UNIT_IDS) {
    const c = units[u] ?? 0;
    if (c > 0) parts.push(`${c} ${UNITS[u].name}`);
  }
  return parts.length > 0 ? parts.join(', ') : 'None';
}

export function recomputeVisibility(state: GameState): GameState {
  const width = state.mapWidth;
  const height = state.mapHeight;
  const nextVis: VisibilityState[] = state.visibility.map((v) =>
    v === 'visible' ? 'explored' : v
  );
  const nextMemory = { ...state.exploredMemory };

  const playerFaction = state.factions[state.playerFactionId];
  const hasCartography = playerFaction?.completedTechs.includes('cartography') ?? false;
  const hasAstrolabe = playerFaction?.relics.includes('astrolabe_of_dawn') ?? false;

  const revealCircle = (cx: number, cy: number, radius: number) => {
    const rCeil = Math.ceil(radius);
    const rSq = radius * radius;
    const minY = Math.max(0, cy - rCeil);
    const maxY = Math.min(height - 1, cy + rCeil);
    const minX = Math.max(0, cx - rCeil);
    const maxX = Math.min(width - 1, cx + rCeil);

    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const dx = x - cx;
        const dy = y - cy;
        if (dx * dx + dy * dy <= rSq) {
          const idx = y * width + x;
          nextVis[idx] = 'visible';
          const tile = state.tiles[idx];
          const v = tile.villageId ? state.villages[tile.villageId] : null;
          nextMemory[`${x},${y}`] = {
            x,
            y,
            villageId: v ? v.id : null,
            ownerId: v ? v.ownerId : null,
            villageName: v ? v.name : null,
            approxLevel: v ? v.buildings.headquarters : 0,
            lastSeenTick: state.tick,
            hasRuin: tile.terrain === 'ancient_ruins',
            ruinVisited: Boolean(tile.ruinSite?.visited),
          };
        }
      }
    }
  };

  for (const v of Object.values(state.villages)) {
    if (v.ownerId === state.playerFactionId) {
      revealCircle(v.x, v.y, getVisionRadius(v, hasCartography, hasAstrolabe));
    }
  }

  for (const m of state.marches) {
    if (m.factionId !== state.playerFactionId) continue;
    const pos = getMarchCurrentPosition(state, m);
    const hasScouts = (m.units.scout ?? 0) > 0;
    const radius = hasScouts ? (hasCartography ? 5 : 4) : 2;
    revealCircle(Math.round(pos.x), Math.round(pos.y), radius);
  }

  return {
    ...state,
    visibility: nextVis,
    exploredMemory: nextMemory,
  };
}

export function getMarchCurrentPosition(
  state: GameState,
  march: ArmyMarch
): { x: number; y: number } {
  const origin = state.villages[march.originVillageId];
  const ox = origin ? origin.x : march.targetX;
  const oy = origin ? origin.y : march.targetY;

  if (march.phase === 'outbound') {
    const span = Math.max(1, march.arrivalTick - march.departureTick);
    const progress = Math.max(0, Math.min(1, (state.tick - march.departureTick) / span));
    return {
      x: ox + (march.targetX - ox) * progress,
      y: oy + (march.targetY - oy) * progress,
    };
  }

  const span = Math.max(1, march.returnTick - march.arrivalTick);
  const progress = Math.max(0, Math.min(1, (state.tick - march.arrivalTick) / span));
  return {
    x: march.targetX + (ox - march.targetX) * progress,
    y: march.targetY + (oy - march.targetY) * progress,
  };
}

export function canDispatchMission(
  state: GameState,
  params: {
    originVillageId: string;
    targetX: number;
    targetY: number;
    mission: MissionType;
    units: Partial<Record<UnitId, number>>;
    caravanResources?: Resources;
  }
): { ok: boolean; reason?: string; travelTicks: number; carryCapacity: number } {
  const origin = state.villages[params.originVillageId];
  if (!origin) {
    return { ok: false, reason: 'Origin village not found.', travelTicks: 0, carryCapacity: 0 };
  }

  const { targetX, targetY, mission, units, caravanResources } = params;
  const targetTile = getTileAt(state, targetX, targetY);
  if (!targetTile) {
    return { ok: false, reason: 'Target coordinates out of bounds.', travelTicks: 0, carryCapacity: 0 };
  }

  if (targetX === origin.x && targetY === origin.y) {
    return { ok: false, reason: 'Cannot dispatch a march to the origin village.', travelTicks: 0, carryCapacity: 0 };
  }

  const faction = state.factions[origin.ownerId];
  const hasLogistics = faction?.completedTechs.includes('logistics') ?? false;
  const isPlayer = origin.ownerId === state.playerFactionId;
  const vis = state.visibility[tileIdx(targetX, targetY)];

  if (mission === 'caravan') {
    if (origin.buildings.market < 1) {
      return { ok: false, reason: 'Build a Market (Lv1+) to send supply caravans.', travelTicks: 0, carryCapacity: 0 };
    }
    const targetVillage = targetTile.villageId ? state.villages[targetTile.villageId] : null;
    if (!targetVillage || targetVillage.ownerId !== origin.ownerId) {
      return { ok: false, reason: 'Supply caravans can only deliver to another friendly village.', travelTicks: 0, carryCapacity: 0 };
    }
    const res = caravanResources ?? { wood: 0, clay: 0, iron: 0 };
    for (const rKey of ['wood', 'clay', 'iron'] as const) {
      const val = res[rKey];
      if (typeof val !== 'number' || !Number.isFinite(val) || !Number.isInteger(val) || val < 0) {
        return { ok: false, reason: `Invalid ${rKey} amount for caravan.`, travelTicks: 0, carryCapacity: 0 };
      }
    }
    const total = res.wood + res.clay + res.iron;
    const cap = getCaravanCapacity(origin.buildings.market, hasLogistics);
    if (total <= 0) {
      return { ok: false, reason: 'Specify resources to load onto the caravan.', travelTicks: 0, carryCapacity: cap };
    }
    if (total > cap) {
      return { ok: false, reason: `Caravan load (${total}) exceeds Market capacity (${cap}).`, travelTicks: 0, carryCapacity: cap };
    }
    if (!hasResources(origin.resources, res)) {
      return { ok: false, reason: 'Insufficient resources in warehouse for caravan.', travelTicks: 0, carryCapacity: cap };
    }
    const speed = 0.8 * (hasLogistics ? 1.2 : 1.0);
    const travelTicks = computeTravelTicks(origin.x, origin.y, targetX, targetY, speed);
    return { ok: true, travelTicks, carryCapacity: cap };
  }

  // Military / settler / scout / expedition mission
  let totalUnits = 0;
  for (const u of UNIT_IDS) {
    const count = units[u] ?? 0;
    if (count < 0 || !Number.isInteger(count)) {
      return { ok: false, reason: `Invalid count for ${UNITS[u].name}.`, travelTicks: 0, carryCapacity: 0 };
    }
    if (count > (origin.garrison[u] ?? 0)) {
      return { ok: false, reason: `Not enough ${UNITS[u].name} in garrison.`, travelTicks: 0, carryCapacity: 0 };
    }
    totalUnits += count;
  }

  if (totalUnits <= 0) {
    return { ok: false, reason: 'Select at least one unit to dispatch.', travelTicks: 0, carryCapacity: 0 };
  }

  if (mission === 'scout' && (units.scout ?? 0) <= 0) {
    return { ok: false, reason: 'Scout espionage missions require at least 1 Scout.', travelTicks: 0, carryCapacity: 0 };
  }
  if (mission === 'settle' && (units.settler ?? 0) <= 0) {
    return { ok: false, reason: 'Settling a frontier village requires at least 1 Settler.', travelTicks: 0, carryCapacity: 0 };
  }
  if (mission === 'conquer' && (units.nobleman ?? 0) <= 0) {
    return { ok: false, reason: 'Conquest missions require at least 1 Nobleman.', travelTicks: 0, carryCapacity: 0 };
  }

  // Fog-of-war dispatch restrictions for player
  if (isPlayer) {
    const isFogMission = mission === 'scout' || mission === 'expedition' || mission === 'settle';
    if (!isFogMission && vis === 'unexplored') {
      return {
        ok: false,
        reason: 'Target tile is shrouded in unexplored fog. Send Scouts first.',
        travelTicks: 0,
        carryCapacity: 0,
      };
    }

    if (vis !== 'unexplored') {
      const mem = state.exploredMemory[`${targetX},${targetY}`];
      const knownVillageId =
        vis === 'visible' ? targetTile.villageId : (mem?.villageId ?? null);
      const knownOwnerId =
        vis === 'visible'
          ? (targetTile.villageId ? state.villages[targetTile.villageId]?.ownerId ?? null : null)
          : (mem?.ownerId ?? null);

      if (mission === 'reinforce') {
        if (!knownVillageId || knownOwnerId !== origin.ownerId) {
          return { ok: false, reason: 'Reinforcements can only march to a friendly village.', travelTicks: 0, carryCapacity: 0 };
        }
      } else if (
        mission === 'attack' ||
        mission === 'raid' ||
        mission === 'siege' ||
        mission === 'conquer'
      ) {
        if (!knownVillageId) {
          return { ok: false, reason: 'No known settlement at target coordinates.', travelTicks: 0, carryCapacity: 0 };
        }
        if (knownOwnerId === origin.ownerId) {
          return { ok: false, reason: 'Cannot attack your own village. Use Reinforce instead.', travelTicks: 0, carryCapacity: 0 };
        }
      } else if (mission === 'settle') {
        if (!TERRAIN_DEFS[targetTile.terrain].settleable || targetTile.villageId !== null) {
          return {
            ok: false,
            reason: 'Visible target tile cannot be settled (occupied, water, or ruins).',
            travelTicks: 0,
            carryCapacity: 0,
          };
        }
      } else if (mission === 'expedition') {
        if (targetTile.terrain !== 'ancient_ruins') {
          return { ok: false, reason: 'Expeditions target Ancient Ruins tiles.', travelTicks: 0, carryCapacity: 0 };
        }
        if (targetTile.ruinSite?.visited) {
          return { ok: false, reason: 'These ruins have already been explored.', travelTicks: 0, carryCapacity: 0 };
        }
      }
    }
  } else {
    // AI validation (sees world directly but obeys same terrain/village constraints)
    const targetVillage = targetTile.villageId ? state.villages[targetTile.villageId] : null;
    if (mission === 'reinforce' && (!targetVillage || targetVillage.ownerId !== origin.ownerId)) {
      return { ok: false, reason: 'Invalid reinforce target.', travelTicks: 0, carryCapacity: 0 };
    }
    if (
      (mission === 'attack' || mission === 'raid' || mission === 'siege' || mission === 'conquer') &&
      (!targetVillage || targetVillage.ownerId === origin.ownerId)
    ) {
      return { ok: false, reason: 'Invalid combat target.', travelTicks: 0, carryCapacity: 0 };
    }
    if (mission === 'settle' && (!TERRAIN_DEFS[targetTile.terrain].settleable || targetTile.villageId !== null)) {
      return { ok: false, reason: 'Invalid settle target.', travelTicks: 0, carryCapacity: 0 };
    }
    if (mission === 'expedition' && (targetTile.terrain !== 'ancient_ruins' || targetTile.ruinSite?.visited)) {
      return { ok: false, reason: 'Invalid expedition target.', travelTicks: 0, carryCapacity: 0 };
    }
  }

  const speed = getArmySlowestSpeed(units, hasLogistics);
  const travelTicks = computeTravelTicks(origin.x, origin.y, targetX, targetY, speed);
  const carryCapacity = getArmyCarryCapacity(units, hasLogistics);
  return { ok: true, travelTicks, carryCapacity };
}

function cloneVillage(v: Village): Village {
  return {
    ...v,
    resources: { ...v.resources },
    buildings: { ...v.buildings },
    buildQueue: v.buildQueue.map((b) => ({ ...b, costPaid: { ...b.costPaid } })),
    garrison: { ...v.garrison },
    trainQueues: {
      barracks: v.trainQueues.barracks.map((t) => ({ ...t, costPerUnit: { ...t.costPerUnit } })),
      stable: v.trainQueues.stable.map((t) => ({ ...t, costPerUnit: { ...t.costPerUnit } })),
      workshop: v.trainQueues.workshop.map((t) => ({ ...t, costPerUnit: { ...t.costPerUnit } })),
      academy: v.trainQueues.academy.map((t) => ({ ...t, costPerUnit: { ...t.costPerUnit } })),
    },
  };
}

function shallowCloneState(state: GameState): GameState {
  const villages: Record<string, Village> = {};
  for (const [k, v] of Object.entries(state.villages)) {
    villages[k] = cloneVillage(v);
  }
  const factions: GameState['factions'] = {};
  for (const [k, f] of Object.entries(state.factions)) {
    factions[k] = {
      ...f,
      completedTechs: [...f.completedTechs],
      relics: [...f.relics],
      activeResearch: f.activeResearch ? { ...f.activeResearch } : null,
    };
  }
  return {
    ...state,
    tiles: state.tiles.map((t) => ({
      ...t,
      ruinSite: t.ruinSite ? { ...t.ruinSite } : null,
    })),
    villages,
    factions,
    marches: state.marches.map((m) => ({
      ...m,
      units: { ...m.units },
      cargo: { ...m.cargo },
    })),
    reports: [...state.reports],
    chronicle: [...state.chronicle],
    exploredMemory: { ...state.exploredMemory },
    visibility: [...state.visibility],
    stats: { ...state.stats },
  };
}

export function dispatchCommand(
  inputState: GameState,
  cmd: GameCommand
): { state: GameState; ok: boolean; error?: string; events: GameEvent[] } {
  const fail = (error: string) => ({ state: inputState, ok: false, error, events: [] });

  if (cmd.type === 'CONTINUE_ENDLESS') {
    if (inputState.status !== 'won') {
      return fail('Endless mode can only be entered after Victory.');
    }
    const next = shallowCloneState(inputState);
    next.status = 'endless';
    return {
      state: next,
      ok: true,
      events: [
        {
          type: 'info',
          tick: next.tick,
          message: 'Endless Sovereign Play activated. Continue expanding your dominion.',
        },
      ],
    };
  }

  if (cmd.type === 'MARK_REPORT_READ') {
    const next = shallowCloneState(inputState);
    const idx = next.reports.findIndex((r) => r.id === cmd.reportId);
    if (idx === -1) return fail('Report not found.');
    next.reports[idx] = { ...next.reports[idx], read: true };
    return { state: next, ok: true, events: [] };
  }

  if (inputState.status === 'won' || inputState.status === 'lost') {
    return fail('Campaign has ended. Start a new campaign or continue endless play.');
  }

  const next = shallowCloneState(inputState);
  const events: GameEvent[] = [];

  switch (cmd.type) {
    case 'QUEUE_BUILDING': {
      const village = next.villages[cmd.villageId];
      if (!village) return fail('Village not found.');
      if (village.buildQueue.length >= MAX_BUILD_QUEUE) {
        return fail(`Construction queue is full (max ${MAX_BUILD_QUEUE}).`);
      }
      const def = BUILDINGS[cmd.buildingId];
      const queuedForBuilding = village.buildQueue.filter(
        (b) => b.buildingId === cmd.buildingId
      ).length;
      const targetLevel = (village.buildings[cmd.buildingId] ?? 0) + queuedForBuilding + 1;
      if (targetLevel > def.maxLevel) {
        return fail(`${def.name} is already at max level (${def.maxLevel}).`);
      }
      if (!meetsBuildingRequirements(village.buildings, def.requires)) {
        return fail(`Prerequisite buildings not yet met for ${def.name}.`);
      }

      // Population check (anti-soft-lock: farm and warehouse have popPerLevel === 0 and are NEVER blocked)
      if (def.popPerLevel > 0) {
        const popUsed = getVillagePopUsed(next, village.id) + getVillageQueuedBuildingPop(village);
        const popCap = getVillageEffectivePopCap(next, village);
        if (popUsed + def.popPerLevel > popCap) {
          return fail(
            `Not enough Farm population (${popUsed}/${popCap}). Upgrade your Farmstead first.`
          );
        }
      }

      const cost = getBuildingCost(cmd.buildingId, targetLevel);
      if (!hasResources(village.resources, cost)) {
        return fail(
          `Insufficient resources for ${def.name} Lv${targetLevel} (need ${cost.wood}W/${cost.clay}C/${cost.iron}I).`
        );
      }

      const faction = next.factions[village.ownerId];
      const hasCodex = faction?.relics.includes('masons_codex') ?? false;
      const buildTicks = getBuildingTime(
        cmd.buildingId,
        targetLevel,
        village.buildings.headquarters,
        hasCodex
      );

      village.resources = subtractResources(village.resources, cost);
      village.buildQueue.push({
        buildingId: cmd.buildingId,
        targetLevel,
        startedTick: next.tick,
        remainingTicks: buildTicks,
        totalTicks: buildTicks,
        costPaid: cost,
      });

      return { state: next, ok: true, events };
    }

    case 'CANCEL_BUILDING': {
      const village = next.villages[cmd.villageId];
      if (!village) return fail('Village not found.');
      if (cmd.queueIndex < 0 || cmd.queueIndex >= village.buildQueue.length) {
        return fail('Invalid build queue index.');
      }
      const [removed] = village.buildQueue.splice(cmd.queueIndex, 1);
      // Unstarted queued items (> 0) refund 100%; active item (0) refunds 90%
      const refundRate = cmd.queueIndex === 0 ? 0.9 : 1.0;
      const refund: Resources = {
        wood: Math.floor(removed.costPaid.wood * refundRate),
        clay: Math.floor(removed.costPaid.clay * refundRate),
        iron: Math.floor(removed.costPaid.iron * refundRate),
      };
      const cap = getWarehouseCap(village.buildings.warehouse);
      village.resources = addResourcesCapped(village.resources, refund, cap);

      const faction = next.factions[village.ownerId];
      const hasCodex = faction?.relics.includes('masons_codex') ?? false;

      // Cascade subsequent queued upgrades of the same buildingId down by 1 targetLevel
      for (let i = cmd.queueIndex; i < village.buildQueue.length; i++) {
        const item = village.buildQueue[i];
        if (item.buildingId !== removed.buildingId) continue;

        const oldCost = item.costPaid;
        item.targetLevel -= 1;
        const newCost = getBuildingCost(item.buildingId, item.targetLevel);
        const diffRefund: Resources = {
          wood: Math.max(0, oldCost.wood - newCost.wood),
          clay: Math.max(0, oldCost.clay - newCost.clay),
          iron: Math.max(0, oldCost.iron - newCost.iron),
        };
        village.resources = addResourcesCapped(village.resources, diffRefund, cap);
        item.costPaid = newCost;

        const newTotalTicks = getBuildingTime(
          item.buildingId,
          item.targetLevel,
          village.buildings.headquarters,
          hasCodex
        );
        item.totalTicks = newTotalTicks;
        item.remainingTicks = newTotalTicks;
      }

      if (cmd.queueIndex === 0 && village.buildQueue.length > 0) {
        village.buildQueue[0].startedTick = next.tick;
      }
      return { state: next, ok: true, events };
    }

    case 'TRAIN_UNITS': {
      const village = next.villages[cmd.villageId];
      if (!village) return fail('Village not found.');
      const count = Math.floor(cmd.count);
      if (!Number.isFinite(count) || count < 1) {
        return fail('Unit count must be at least 1.');
      }
      const uDef = UNITS[cmd.unitId];
      if ((village.buildings[uDef.facility] ?? 0) < 1) {
        return fail(`Build ${BUILDINGS[uDef.facility].name} first.`);
      }
      if (!meetsBuildingRequirements(village.buildings, uDef.requires)) {
        return fail(`Building prerequisites not met for ${uDef.name}.`);
      }

      const popUsed = getVillagePopUsed(next, village.id) + getVillageQueuedBuildingPop(village);
      const popCap = getVillageEffectivePopCap(next, village);
      const neededPop = count * uDef.pop;
      if (popUsed + neededPop > popCap) {
        return fail(
          `Insufficient Farm population (${popUsed}/${popCap}, need +${neededPop}).`
        );
      }

      const faction = next.factions[village.ownerId];
      if (cmd.unitId === 'nobleman') {
        const existingNobles = getFactionNobleCount(next, village.ownerId);
        const neededCoins = getRequiredCoinsForNthNoble(existingNobles + count);
        if ((faction?.coins ?? 0) < neededCoins) {
          return fail(
            `Not enough Gold Coins (${faction?.coins ?? 0}/${neededCoins} required for Nobleman #${existingNobles + count}).`
          );
        }
      }

      const totalCost: Resources = {
        wood: uDef.cost.wood * count,
        clay: uDef.cost.clay * count,
        iron: uDef.cost.iron * count,
      };
      if (!hasResources(village.resources, totalCost)) {
        return fail(
          `Insufficient resources to train ${count} ${uDef.name}.`
        );
      }

      const ticksPerUnit = getUnitTime(
        cmd.unitId,
        village.buildings[uDef.facility],
        village.policy
      );
      village.resources = subtractResources(village.resources, totalCost);
      village.trainQueues[uDef.facility].push({
        unitId: cmd.unitId,
        facility: uDef.facility,
        totalCount: count,
        remainingCount: count,
        ticksPerUnit,
        remainingTicksForCurrent: ticksPerUnit,
        costPerUnit: { ...uDef.cost },
      });

      return { state: next, ok: true, events };
    }

    case 'CANCEL_TRAINING': {
      const village = next.villages[cmd.villageId];
      if (!village) return fail('Village not found.');
      const queue = village.trainQueues[cmd.facility];
      if (!queue || cmd.queueIndex < 0 || cmd.queueIndex >= queue.length) {
        return fail('Invalid training queue index.');
      }
      const [removed] = queue.splice(cmd.queueIndex, 1);
      const isUnstarted =
        cmd.queueIndex > 0 &&
        removed.remainingCount === removed.totalCount &&
        removed.remainingTicksForCurrent === removed.ticksPerUnit;
      const refundRate = isUnstarted ? 1.0 : 0.9;
      const refund: Resources = {
        wood: Math.floor(removed.costPerUnit.wood * removed.remainingCount * refundRate),
        clay: Math.floor(removed.costPerUnit.clay * removed.remainingCount * refundRate),
        iron: Math.floor(removed.costPerUnit.iron * removed.remainingCount * refundRate),
      };
      const cap = getWarehouseCap(village.buildings.warehouse);
      village.resources = addResourcesCapped(village.resources, refund, cap);
      return { state: next, ok: true, events };
    }

    case 'MINT_COIN': {
      const village = next.villages[cmd.villageId];
      if (!village) return fail('Village not found.');
      if (village.buildings.academy < 1) {
        return fail('Build an Academy (Lv1+) to mint Gold Coins.');
      }
      const count = Math.floor(cmd.count);
      if (!Number.isFinite(count) || count < 1) {
        return fail('Coin count must be at least 1.');
      }
      const faction = next.factions[village.ownerId];
      const hasHeraldic = faction?.completedTechs.includes('heraldic_law') ?? false;
      const perCoin = getCoinMintCost(hasHeraldic);
      const totalCost: Resources = {
        wood: perCoin.wood * count,
        clay: perCoin.clay * count,
        iron: perCoin.iron * count,
      };
      if (!hasResources(village.resources, totalCost)) {
        return fail('Insufficient resources to mint Gold Coin.');
      }
      village.resources = subtractResources(village.resources, totalCost);
      faction.coins += count;
      if (village.ownerId === next.playerFactionId) {
        next.stats.coinsMinted += count;
      }
      return { state: next, ok: true, events };
    }

    case 'START_RESEARCH': {
      const village = next.villages[cmd.villageId];
      if (!village) return fail('Village not found.');
      const faction = next.factions[village.ownerId];
      if (!faction) return fail('Faction not found.');
      if (faction.activeResearch !== null) {
        return fail(`Already researching ${TECHS[faction.activeResearch.techId].name}.`);
      }
      if (faction.completedTechs.includes(cmd.techId)) {
        return fail(`${TECHS[cmd.techId].name} is already researched.`);
      }
      const tDef = TECHS[cmd.techId];
      if (tDef.requiresTech && !faction.completedTechs.includes(tDef.requiresTech)) {
        return fail(`Requires ${TECHS[tDef.requiresTech].name} first.`);
      }
      if (!hasResources(village.resources, tDef.cost)) {
        return fail(
          `Insufficient resources in ${village.name} for ${tDef.name} (${tDef.cost.wood}W/${tDef.cost.clay}C/${tDef.cost.iron}I).`
        );
      }
      village.resources = subtractResources(village.resources, tDef.cost);
      faction.activeResearch = {
        techId: cmd.techId,
        progressTicks: 0,
        totalTicks: tDef.researchTicks,
      };
      return { state: next, ok: true, events };
    }

    case 'SET_POLICY': {
      const village = next.villages[cmd.villageId];
      if (!village) return fail('Village not found.');
      village.policy = cmd.policy;
      return { state: next, ok: true, events };
    }

    case 'MARKET_TRADE': {
      const village = next.villages[cmd.villageId];
      if (!village) return fail('Village not found.');
      if (village.buildings.market < 1) {
        return fail('Build a Market (Lv1+) to exchange resources.');
      }
      const validResources: readonly ResourceType[] = ['wood', 'clay', 'iron'];
      if (
        !validResources.includes(cmd.sellResource) ||
        !validResources.includes(cmd.buyResource)
      ) {
        return fail('Invalid resource type specified for market trade.');
      }
      if (cmd.sellResource === cmd.buyResource) {
        return fail('Sell and buy resources must differ.');
      }
      if (
        typeof cmd.amount !== 'number' ||
        !Number.isFinite(cmd.amount) ||
        !Number.isInteger(cmd.amount) ||
        cmd.amount <= 0
      ) {
        return fail('Trade amount must be a positive integer.');
      }
      const amount = cmd.amount;
      if (village.resources[cmd.sellResource] < amount) {
        return fail(`Insufficient ${cmd.sellResource} to sell.`);
      }
      const faction = next.factions[village.ownerId];
      const rate = getMarketRate(faction?.completedTechs.includes('logistics') ?? false);
      const received = Math.floor(amount * rate);
      if (received <= 0) {
        return fail('Trade amount too small to yield at least 1 resource.');
      }
      const cap = getWarehouseCap(village.buildings.warehouse);
      village.resources[cmd.sellResource] = round2(village.resources[cmd.sellResource] - amount);
      village.resources[cmd.buyResource] = Math.min(
        cap,
        round2(village.resources[cmd.buyResource] + received)
      );
      if (village.ownerId === next.playerFactionId) {
        events.push({
          type: 'trade',
          tick: next.tick,
          villageId: village.id,
          factionId: village.ownerId,
          message: `Market exchanged ${amount} ${cmd.sellResource} for ${received} ${cmd.buyResource}.`,
        });
      }
      return { state: next, ok: true, events };
    }

    case 'DISPATCH_MARCH': {
      const check = canDispatchMission(next, cmd);
      if (!check.ok) {
        return fail(check.reason ?? 'Cannot dispatch march.');
      }
      const origin = next.villages[cmd.originVillageId];
      const dispatchedUnits: Partial<Record<UnitId, number>> = {};
      let cargo: Resources = { wood: 0, clay: 0, iron: 0 };

      if (cmd.mission === 'caravan') {
        cargo = { ...(cmd.caravanResources ?? { wood: 0, clay: 0, iron: 0 }) };
        origin.resources = subtractResources(origin.resources, cargo);
      } else {
        for (const u of UNIT_IDS) {
          const cnt = cmd.units[u] ?? 0;
          if (cnt > 0) {
            origin.garrison[u] -= cnt;
            dispatchedUnits[u] = cnt;
          }
        }
      }

      const march: ArmyMarch = {
        id: nextId(next, 'mar'),
        factionId: origin.ownerId,
        originVillageId: origin.id,
        targetX: cmd.targetX,
        targetY: cmd.targetY,
        mission: cmd.mission,
        units: dispatchedUnits,
        cargo,
        phase: 'outbound',
        departureTick: next.tick,
        arrivalTick: next.tick + check.travelTicks,
        returnTick: next.tick + check.travelTicks * 2,
        catapultTarget: cmd.catapultTarget,
      };
      next.marches.push(march);

      if (origin.ownerId === next.playerFactionId) {
        events.push({
          type: 'marched',
          tick: next.tick,
          villageId: origin.id,
          factionId: origin.ownerId,
          x: cmd.targetX,
          y: cmd.targetY,
          message: `Dispatched ${cmd.mission} from ${origin.name} to (${cmd.targetX}, ${cmd.targetY}) (ETA ${check.travelTicks}t).`,
        });
      }

      const updated = origin.ownerId === next.playerFactionId ? recomputeVisibility(next) : next;
      return { state: updated, ok: true, events };
    }

    case 'RENAME_VILLAGE': {
      const village = next.villages[cmd.villageId];
      if (!village) return fail('Village not found.');
      const trimmed = cmd.name.trim().slice(0, 28);
      if (trimmed.length === 0) return fail('Village name cannot be empty.');
      village.name = trimmed;
      return { state: next, ok: true, events };
    }
  }
}

function findNearestFriendlyVillage(
  state: GameState,
  factionId: FactionId,
  fromX: number,
  fromY: number
): Village | null {
  let best: Village | null = null;
  let bestDist = Infinity;
  for (const v of Object.values(state.villages)) {
    if (v.ownerId !== factionId) continue;
    const d = Math.hypot(v.x - fromX, v.y - fromY);
    if (d < bestDist) {
      bestDist = d;
      best = v;
    }
  }
  return best;
}

function stepSingleTick(
  state: GameState,
  events: GameEvent[]
): GameState {
  state.tick += 1;

  // 1. Village production, construction, recruitment, loyalty regen
  for (const village of Object.values(state.villages)) {
    const tile = getTileAt(state, village.x, village.y);
    const faction = state.factions[village.ownerId];
    const cap = getWarehouseCap(village.buildings.warehouse);

    if (tile) {
      const prod = getProductionPerTick(village, tile.terrain, faction);
      village.resources = {
        wood: Math.min(cap, round2(village.resources.wood + prod.wood)),
        clay: Math.min(cap, round2(village.resources.clay + prod.clay)),
        iron: Math.min(cap, round2(village.resources.iron + prod.iron)),
      };
    }

    // Build queue (sequential head)
    if (village.buildQueue.length > 0) {
      const head = village.buildQueue[0];
      head.remainingTicks -= 1;
      if (head.remainingTicks <= 0) {
        village.buildQueue.shift();
        village.buildings[head.buildingId] = Math.max(
          village.buildings[head.buildingId],
          head.targetLevel
        );
        if (village.buildQueue.length > 0) {
          village.buildQueue[0].startedTick = state.tick;
        }
        if (village.ownerId === state.playerFactionId) {
          events.push({
            type: 'build_complete',
            tick: state.tick,
            villageId: village.id,
            factionId: village.ownerId,
            message: `${village.name}: ${BUILDINGS[head.buildingId].name} reached Lv${head.targetLevel}.`,
          });
        }
      }
    }

    // Recruitment queues (parallel per facility)
    for (const facility of FACILITY_IDS) {
      const queue = village.trainQueues[facility];
      if (queue.length === 0) continue;
      const head = queue[0];
      head.remainingTicksForCurrent -= 1;
      if (head.remainingTicksForCurrent <= 0) {
        village.garrison[head.unitId] += 1;
        if (village.ownerId === state.playerFactionId) {
          state.stats.troopsTrained += 1;
        }
        head.remainingCount -= 1;
        if (head.remainingCount <= 0) {
          queue.shift();
          if (village.ownerId === state.playerFactionId) {
            events.push({
              type: 'train_complete',
              tick: state.tick,
              villageId: village.id,
              factionId: village.ownerId,
              message: `${village.name}: ${head.totalCount} ${UNITS[head.unitId].name} training complete.`,
            });
          }
        } else {
          head.remainingTicksForCurrent = head.ticksPerUnit;
        }
      }
    }

    // Loyalty regeneration (+1 every LOYALTY_REGEN_TICKS up to 100)
    if (village.loyalty < 100) {
      village.loyaltyTickCounter += 1;
      if (village.loyaltyTickCounter >= LOYALTY_REGEN_TICKS) {
        village.loyalty = Math.min(100, village.loyalty + 1);
        village.loyaltyTickCounter = 0;
      }
    }
  }

  // 2. Faction active research
  for (const faction of Object.values(state.factions)) {
    if (!faction.activeResearch) continue;
    faction.activeResearch.progressTicks += 1;
    if (faction.activeResearch.progressTicks >= faction.activeResearch.totalTicks) {
      const techId = faction.activeResearch.techId;
      faction.completedTechs.push(techId);
      faction.activeResearch = null;
      if (faction.id === state.playerFactionId) {
        pushChronicle(state, {
          id: nextId(state, 'chr'),
          tick: state.tick,
          kind: 'research',
          factionId: faction.id,
          text: `Doctrine mastered: ${TECHS[techId].name}.`,
        });
        events.push({
          type: 'research_complete',
          tick: state.tick,
          factionId: faction.id,
          message: `Research complete: ${TECHS[techId].name}.`,
        });
      }
    }
  }

  // 3. Process marches (outbound arrivals first, then returning arrivals)
  const remainingMarches: ArmyMarch[] = [];
  for (const march of state.marches) {
    if (march.phase === 'outbound' && state.tick >= march.arrivalTick) {
      const kept = resolveOutboundArrival(state, march, events);
      if (kept) remainingMarches.push(kept);
    } else if (march.phase === 'returning' && state.tick >= march.returnTick) {
      resolveReturningArrival(state, march);
    } else {
      remainingMarches.push(march);
    }
  }
  state.marches = remainingMarches;

  // 4. AI turn every AI_DECISION_INTERVAL ticks
  let updatedState = state;
  if (updatedState.tick % AI_DECISION_INTERVAL === 0) {
    updatedState = runAiTurn(updatedState);
  }

  // 5. Update elimination flags, recompute visibility, check victory/defeat
  for (const faction of Object.values(updatedState.factions)) {
    if (faction.id === 'faction_barbarian' || faction.id === updatedState.playerFactionId) continue;
    const count = getFactionVillages(updatedState, faction.id).length;
    if (count === 0 && !faction.eliminated) {
      faction.eliminated = true;
      pushChronicle(updatedState, {
        id: nextId(updatedState, 'chr'),
        tick: updatedState.tick,
        kind: 'elimination',
        factionId: faction.id,
        text: `${faction.name} has lost its final stronghold and fallen from the realm.`,
      });
    }
  }

  updatedState = recomputeVisibility(updatedState);

  const playerVillages = getPlayerVillages(updatedState);
  if (playerVillages.length === 0) {
    updatedState.status = 'lost';
    updatedState.victoryReason = 'All Crownlands settlements have been lost.';
    pushChronicle(updatedState, {
      id: nextId(updatedState, 'chr'),
      tick: updatedState.tick,
      kind: 'defeat',
      factionId: updatedState.playerFactionId,
      text: 'The last banner of Crownlands has fallen.',
    });
    events.push({
      type: 'defeat',
      tick: updatedState.tick,
      factionId: updatedState.playerFactionId,
      message: updatedState.victoryReason,
    });
  } else if (updatedState.status === 'playing') {
    const nonBarbarianTotal = Object.values(updatedState.villages).filter(
      (v) => v.ownerId !== 'faction_barbarian'
    ).length;
    const rivalHousesRemaining = ['faction_vane', 'faction_mirelle', 'faction_thorne'].filter(
      (fId) => getFactionVillages(updatedState, fId as FactionId).length > 0
    ).length;

    if (
      playerVillages.length >= 6 &&
      nonBarbarianTotal > 0 &&
      playerVillages.length / nonBarbarianTotal >= 0.55
    ) {
      updatedState.status = 'won';
      updatedState.victoryReason =
        'Continental Hegemony achieved: Crownlands controls at least 55% of all Noble settlements.';
      pushChronicle(updatedState, {
        id: nextId(updatedState, 'chr'),
        tick: updatedState.tick,
        kind: 'victory',
        factionId: updatedState.playerFactionId,
        text: updatedState.victoryReason,
      });
      events.push({
        type: 'victory',
        tick: updatedState.tick,
        factionId: updatedState.playerFactionId,
        message: updatedState.victoryReason,
      });
    } else if (rivalHousesRemaining === 0) {
      updatedState.status = 'won';
      updatedState.victoryReason =
        'Total Conquest achieved: all rival Noble Houses have been vanquished.';
      pushChronicle(updatedState, {
        id: nextId(updatedState, 'chr'),
        tick: updatedState.tick,
        kind: 'victory',
        factionId: updatedState.playerFactionId,
        text: updatedState.victoryReason,
      });
      events.push({
        type: 'victory',
        tick: updatedState.tick,
        factionId: updatedState.playerFactionId,
        message: updatedState.victoryReason,
      });
    }
  }

  return updatedState;
}

function makeReturnMarch(state: GameState, march: ArmyMarch): ArmyMarch {
  const travelDuration = Math.max(1, march.arrivalTick - march.departureTick);
  return {
    ...march,
    phase: 'returning',
    returnTick: state.tick + travelDuration,
  };
}

function resolveOutboundArrival(
  state: GameState,
  march: ArmyMarch,
  events: GameEvent[]
): ArmyMarch | null {
  const targetTile = getTileAt(state, march.targetX, march.targetY);
  const isPlayer = march.factionId === state.playerFactionId;
  const senderFaction = state.factions[march.factionId];

  if (!targetTile) {
    return makeReturnMarch(state, march);
  }

  // 1. Supply Caravan
  if (march.mission === 'caravan') {
    const targetVillage = targetTile.villageId ? state.villages[targetTile.villageId] : null;
    if (targetVillage && targetVillage.ownerId === march.factionId) {
      const cap = getWarehouseCap(targetVillage.buildings.warehouse);
      targetVillage.resources = addResourcesCapped(targetVillage.resources, march.cargo, cap);
      if (isPlayer) {
        pushReport(state, {
          id: nextId(state, 'rep'),
          kind: 'info',
          tick: state.tick,
          read: false,
          title: `Caravan delivered to ${targetVillage.name}`,
          summary: `Delivered ${march.cargo.wood} Wood, ${march.cargo.clay} Clay, and ${march.cargo.iron} Iron.`,
          targetX: march.targetX,
          targetY: march.targetY,
          mission: 'caravan',
        });
      }
      return null;
    }
    return makeReturnMarch(state, march);
  }

  // 2. Reinforce friendly village
  if (march.mission === 'reinforce') {
    const targetVillage = targetTile.villageId ? state.villages[targetTile.villageId] : null;
    if (targetVillage && targetVillage.ownerId === march.factionId) {
      for (const u of UNIT_IDS) {
        targetVillage.garrison[u] += march.units[u] ?? 0;
      }
      if (isPlayer) {
        pushReport(state, {
          id: nextId(state, 'rep'),
          kind: 'info',
          tick: state.tick,
          read: false,
          title: `Reinforcements arrived at ${targetVillage.name}`,
          summary: `Garrison reinforced with ${formatUnitsShort(march.units)}.`,
          targetX: march.targetX,
          targetY: march.targetY,
          mission: 'reinforce',
        });
      }
      return null;
    }
    if (isPlayer) {
      pushReport(state, {
        id: nextId(state, 'rep'),
        kind: 'info',
        tick: state.tick,
        read: false,
        title: `Reinforcement diverted at (${march.targetX}, ${march.targetY})`,
        summary: 'Target settlement was no longer under friendly control. Troops are returning home.',
        targetX: march.targetX,
        targetY: march.targetY,
        mission: 'reinforce',
      });
    }
    return makeReturnMarch(state, march);
  }

  // 3. Frontier Settlement
  if (march.mission === 'settle') {
    const settlers = march.units.settler ?? 0;
    if (
      TERRAIN_DEFS[targetTile.terrain].settleable &&
      targetTile.villageId === null &&
      targetTile.ruinSite === null &&
      settlers >= 1
    ) {
      const newVillageId = nextId(state, 'vil');
      const garrison = createEmptyGarrison();
      for (const u of UNIT_IDS) {
        const cnt = march.units[u] ?? 0;
        garrison[u] = u === 'settler' ? Math.max(0, cnt - 1) : cnt;
      }
      const existingCount = getFactionVillages(state, march.factionId).length;
      const prefix = senderFaction?.name.split(' ').pop() ?? 'Frontier';
      const newVillage: Village = {
        id: newVillageId,
        name: `${prefix} Hold ${existingCount + 1}`,
        x: march.targetX,
        y: march.targetY,
        ownerId: march.factionId,
        isCapital: false,
        resources: { wood: 220, clay: 220, iron: 180 },
        buildings: createEmptyBuildingState(),
        buildQueue: [],
        garrison,
        trainQueues: {
          barracks: [],
          stable: [],
          workshop: [],
          academy: [],
        },
        loyalty: 100,
        loyaltyTickCounter: 0,
        policy: 'balanced',
      };
      state.villages[newVillageId] = newVillage;
      targetTile.villageId = newVillageId;

      pushChronicle(state, {
        id: nextId(state, 'chr'),
        tick: state.tick,
        kind: 'founding',
        factionId: march.factionId,
        x: march.targetX,
        y: march.targetY,
        text: `${senderFaction?.name ?? march.factionId} founded ${newVillage.name} at (${march.targetX}, ${march.targetY}).`,
      });

      if (isPlayer) {
        state.stats.villagesFounded += 1;
        pushReport(state, {
          id: nextId(state, 'rep'),
          kind: 'info',
          tick: state.tick,
          read: false,
          title: `Founded ${newVillage.name}`,
          summary: `Settlers established a new settlement at (${march.targetX}, ${march.targetY}).`,
          targetX: march.targetX,
          targetY: march.targetY,
          mission: 'settle',
        });
        events.push({
          type: 'settled',
          tick: state.tick,
          villageId: newVillageId,
          factionId: march.factionId,
          x: march.targetX,
          y: march.targetY,
          message: `New village founded: ${newVillage.name} at (${march.targetX}, ${march.targetY}).`,
        });
      }
      return null;
    }

    if (isPlayer) {
      pushReport(state, {
        id: nextId(state, 'rep'),
        kind: 'info',
        tick: state.tick,
        read: false,
        title: `Settlement aborted at (${march.targetX}, ${march.targetY})`,
        summary: 'Destination proved impassable, ruined, or already claimed. Settler party returning.',
        targetX: march.targetX,
        targetY: march.targetY,
        mission: 'settle',
      });
    }
    return makeReturnMarch(state, march);
  }

  // 4. Ruin Expedition
  if (march.mission === 'expedition') {
    if (targetTile.terrain !== 'ancient_ruins' || !targetTile.ruinSite) {
      if (isPlayer) {
        pushReport(state, {
          id: nextId(state, 'rep'),
          kind: 'info',
          tick: state.tick,
          read: false,
          title: `No ruins found at (${march.targetX}, ${march.targetY})`,
          summary: 'Expedition arrived at empty terrain and is returning home.',
          targetX: march.targetX,
          targetY: march.targetY,
          mission: 'expedition',
        });
      }
      return makeReturnMarch(state, march);
    }

    const site = targetTile.ruinSite;
    const res = resolveRuinExpedition(site, march.units, senderFaction, state.rngState);
    state.rngState = res.nextRngState;

    if (res.outcomeKind === 'already_looted') {
      if (isPlayer) {
        pushReport(state, {
          id: nextId(state, 'rep'),
          kind: 'ruin',
          tick: state.tick,
          read: false,
          title: `${site.name} Already Looted`,
          summary: 'Another expedition already stripped these ruins before our arrival.',
          factionId: march.factionId,
          targetX: march.targetX,
          targetY: march.targetY,
          ruinName: site.name,
          outcomeKind: 'already_looted',
          loot: { wood: 0, clay: 0, iron: 0 },
        });
      }
      return makeReturnMarch(state, march);
    }

    let techBoostTicks = 0;
    if (res.outcomeKind !== 'ambush' || res.ambushWon) {
      site.visited = true;
      site.visitedByFactionId = march.factionId;

      if (res.relicId && !senderFaction.relics.includes(res.relicId)) {
        senderFaction.relics.push(res.relicId);
        const relicName = RELICS[res.relicId]?.name ?? res.relicId;
        pushChronicle(state, {
          id: nextId(state, 'chr'),
          tick: state.tick,
          kind: 'relic',
          factionId: march.factionId,
          x: march.targetX,
          y: march.targetY,
          text: `${senderFaction.name} recovered relic ${relicName} from ${site.name}.`,
        });
      }

      if (res.techBoostFraction > 0 && senderFaction.activeResearch) {
        techBoostTicks = Math.ceil(
          senderFaction.activeResearch.totalTicks * res.techBoostFraction
        );
        senderFaction.activeResearch.progressTicks += techBoostTicks;
        if (
          senderFaction.activeResearch.progressTicks >=
          senderFaction.activeResearch.totalTicks
        ) {
          const completed = senderFaction.activeResearch.techId;
          senderFaction.completedTechs.push(completed);
          senderFaction.activeResearch = null;
          if (isPlayer) {
            pushChronicle(state, {
              id: nextId(state, 'chr'),
              tick: state.tick,
              kind: 'research',
              factionId: march.factionId,
              text: `Doctrine mastered: ${TECHS[completed].name}.`,
            });
            events.push({
              type: 'research_complete',
              tick: state.tick,
              factionId: march.factionId,
              message: `Forgotten Treatise completed ${TECHS[completed].name}.`,
            });
          }
        }
      }

      if (isPlayer) {
        state.stats.ruinsExplored += 1;
        events.push({
          type: 'ruin',
          tick: state.tick,
          factionId: march.factionId,
          x: march.targetX,
          y: march.targetY,
          message: `Explored ${site.name} (${res.outcomeKind}).`,
        });
      }
    }

    if (isPlayer) {
      let summary = '';
      const relicName = res.relicId ? RELICS[res.relicId]?.name ?? res.relicId : undefined;
      if (res.outcomeKind === 'relic' && relicName) {
        summary = `Discovered relic ${relicName} plus ${res.loot.wood}W/${res.loot.clay}C/${res.loot.iron}I.`;
      } else if (res.outcomeKind === 'vault') {
        summary = `Recovered Sunken Vault cache: ${res.loot.wood}W/${res.loot.clay}C/${res.loot.iron}I.`;
      } else if (res.outcomeKind === 'treatise') {
        summary =
          techBoostTicks > 0
            ? `Forgotten Treatise accelerated active research by +${techBoostTicks} ticks.`
            : `Recovered Forgotten Treatise scrolls and ${res.loot.wood}W/${res.loot.clay}C/${res.loot.iron}I.`;
      } else if (res.ambushWon) {
        summary = `Defeated ruin Wardens and claimed ${relicName ?? 'treasure'} plus ${res.loot.wood}W/${res.loot.clay}C/${res.loot.iron}I.`;
      } else {
        summary = 'Expedition fell to Ruin Wardens in an ambush.';
      }
      pushReport(state, {
        id: nextId(state, 'rep'),
        kind: 'ruin',
        tick: state.tick,
        read: false,
        title: `Expedition: ${site.name}`,
        summary,
        factionId: march.factionId,
        targetX: march.targetX,
        targetY: march.targetY,
        ruinName: site.name,
        outcomeKind: res.outcomeKind,
        relicId: res.relicId,
        loot: res.loot,
        techBoostTicks,
        unitsLost: res.unitsLost,
        ambushWon: res.ambushWon,
      });
    }

    if (sumUnitRecord(res.unitsRemaining) <= 0) {
      return null;
    }
    return {
      ...makeReturnMarch(state, march),
      units: res.unitsRemaining,
      cargo: res.loot,
    };
  }

  // 5. Scout Espionage
  if (march.mission === 'scout') {
    const targetVillage = targetTile.villageId ? state.villages[targetTile.villageId] : null;
    if (!targetVillage || targetVillage.ownerId === march.factionId) {
      if (isPlayer) {
        pushReport(state, {
          id: nextId(state, 'rep'),
          kind: 'info',
          tick: state.tick,
          read: false,
          title: `Recon sweep at (${march.targetX}, ${march.targetY})`,
          summary: targetVillage
            ? `Scouts checked friendly village ${targetVillage.name} and are returning.`
            : `Scouts surveyed open ${TERRAIN_DEFS[targetTile.terrain].name} and are returning.`,
          targetX: march.targetX,
          targetY: march.targetY,
          mission: 'scout',
        });
      }
      return makeReturnMarch(state, march);
    }

    const defFaction = state.factions[targetVillage.ownerId];
    const scoutRes = resolveScoutMission(
      march.units,
      targetVillage,
      senderFaction,
      defFaction,
      state.rngState
    );
    state.rngState = scoutRes.nextRngState;
    targetVillage.garrison.scout = Math.max(
      0,
      targetVillage.garrison.scout - scoutRes.defenderScoutsLost
    );

    if (isPlayer) {
      if (scoutRes.success) {
        state.exploredMemory[`${targetVillage.x},${targetVillage.y}`] = {
          x: targetVillage.x,
          y: targetVillage.y,
          villageId: targetVillage.id,
          ownerId: targetVillage.ownerId,
          villageName: targetVillage.name,
          approxLevel: targetVillage.buildings.headquarters,
          lastSeenTick: state.tick,
          hasRuin: false,
          ruinVisited: false,
        };
      }
      pushReport(state, {
        id: nextId(state, 'rep'),
        kind: 'espionage',
        tick: state.tick,
        read: false,
        title: scoutRes.success
          ? `Espionage Success: ${targetVillage.name}`
          : `Scouts Intercepted at ${targetVillage.name}`,
        summary: scoutRes.success
          ? `${scoutRes.scoutsReturned}/${scoutRes.scoutsSent} scouts escaped with full garrison & resource intel.`
          : `All ${scoutRes.scoutsSent} scouts were caught by defending patrols.`,
        scoutFactionId: march.factionId,
        targetFactionId: targetVillage.ownerId,
        targetX: targetVillage.x,
        targetY: targetVillage.y,
        targetVillageId: targetVillage.id,
        targetVillageName: targetVillage.name,
        success: scoutRes.success,
        scoutsSent: scoutRes.scoutsSent,
        scoutsLost: scoutRes.scoutsLost,
        scoutsReturned: scoutRes.scoutsReturned,
        revealedResources: scoutRes.success ? { ...targetVillage.resources } : undefined,
        revealedBuildings: scoutRes.success ? { ...targetVillage.buildings } : undefined,
        revealedGarrison: scoutRes.success ? { ...targetVillage.garrison } : undefined,
        revealedLoyalty: scoutRes.success ? targetVillage.loyalty : undefined,
      });
      events.push({
        type: 'espionage',
        tick: state.tick,
        factionId: march.factionId,
        x: targetVillage.x,
        y: targetVillage.y,
        message: scoutRes.success
          ? `Scouts infiltrated ${targetVillage.name}.`
          : `Scouts intercepted at ${targetVillage.name}.`,
      });
    } else if (targetVillage.ownerId === state.playerFactionId) {
      pushReport(state, {
        id: nextId(state, 'rep'),
        kind: 'espionage',
        tick: state.tick,
        read: false,
        title: `Foreign Scouts at ${targetVillage.name}`,
        summary: `${senderFaction?.name ?? 'Rival'} scouts probed ${targetVillage.name} (${scoutRes.scoutsLost} intercepted).`,
        scoutFactionId: march.factionId,
        targetFactionId: targetVillage.ownerId,
        targetX: targetVillage.x,
        targetY: targetVillage.y,
        targetVillageId: targetVillage.id,
        targetVillageName: targetVillage.name,
        success: false,
        scoutsSent: scoutRes.scoutsSent,
        scoutsLost: scoutRes.scoutsLost,
        scoutsReturned: scoutRes.scoutsReturned,
      });
    }

    if (scoutRes.scoutsReturned <= 0) {
      return null;
    }
    return {
      ...makeReturnMarch(state, march),
      units: { scout: scoutRes.scoutsReturned },
    };
  }

  // 6. Combat Missions: attack | raid | siege | conquer
  const targetVillage = targetTile.villageId ? state.villages[targetTile.villageId] : null;
  if (!targetVillage) {
    if (isPlayer) {
      pushReport(state, {
        id: nextId(state, 'rep'),
        kind: 'info',
        tick: state.tick,
        read: false,
        title: `Empty Field at (${march.targetX}, ${march.targetY})`,
        summary: 'Target settlement no longer stands. Force is returning home.',
        targetX: march.targetX,
        targetY: march.targetY,
        mission: march.mission,
      });
    }
    return makeReturnMarch(state, march);
  }

  // Oversnobling / Friendly-Arrival Rule
  if (targetVillage.ownerId === march.factionId) {
    if (isPlayer) {
      pushReport(state, {
        id: nextId(state, 'rep'),
        kind: 'battle',
        tick: state.tick,
        read: false,
        title: `Friendly Arrival at ${targetVillage.name}`,
        summary: `${targetVillage.name} is already under Crownlands control. Army turned back without engaging.`,
        attackerFactionId: march.factionId,
        defenderFactionId: targetVillage.ownerId,
        targetX: targetVillage.x,
        targetY: targetVillage.y,
        targetVillageId: targetVillage.id,
        targetVillageName: targetVillage.name,
        mission: march.mission,
        outcome: 'friendly_return',
        attackerInitial: { ...march.units },
        attackerLost: {},
        attackerRemaining: { ...march.units },
        defenderInitial: {},
        defenderLost: {},
        defenderRemaining: {},
        wallBefore: targetVillage.buildings.wall,
        wallAfter: targetVillage.buildings.wall,
        damagedBuilding: null,
        plunder: { wood: 0, clay: 0, iron: 0 },
        loyaltyBefore: targetVillage.loyalty,
        loyaltyAfter: targetVillage.loyalty,
        conquered: false,
      });
    }
    return makeReturnMarch(state, march);
  }

  const defenderFactionId = targetVillage.ownerId;
  const defenderFaction = state.factions[defenderFactionId];
  const originVillage = state.villages[march.originVillageId];
  const attSmithy = originVillage ? originVillage.buildings.smithy : 0;

  const battle = resolveBattle(
    march.units,
    targetVillage,
    targetTile,
    senderFaction,
    defenderFaction,
    march.mission,
    march.catapultTarget,
    state.rngState,
    attSmithy
  );
  state.rngState = battle.nextRngState;

  targetVillage.buildings.wall = battle.wallAfter;
  if (battle.damagedBuilding) {
    targetVillage.buildings[battle.damagedBuilding.buildingId] = battle.damagedBuilding.after;
  }

  const nextDefGarrison = createEmptyGarrison();
  for (const u of UNIT_IDS) {
    nextDefGarrison[u] = battle.defenderRemaining[u] ?? 0;
  }
  targetVillage.garrison = nextDefGarrison;

  targetVillage.resources = subtractResources(targetVillage.resources, battle.plunder);
  targetVillage.loyalty = battle.loyaltyAfter;

  if (battle.conquered) {
    const oldWasCapital = targetVillage.isCapital;
    targetVillage.ownerId = march.factionId;
    targetVillage.isCapital = false;
    targetVillage.loyaltyTickCounter = 0;
    targetVillage.buildQueue = [];
    targetVillage.trainQueues = {
      barracks: [],
      stable: [],
      workshop: [],
      academy: [],
    };
    const newGarrison = createEmptyGarrison();
    for (const u of UNIT_IDS) {
      newGarrison[u] = battle.attackerRemaining[u] ?? 0;
    }
    targetVillage.garrison = newGarrison;

    if (oldWasCapital) {
      const remainingOld = getFactionVillages(state, defenderFactionId);
      if (remainingOld.length > 0) {
        remainingOld[0].isCapital = true;
      }
    }

    pushChronicle(state, {
      id: nextId(state, 'chr'),
      tick: state.tick,
      kind: 'conquest',
      factionId: march.factionId,
      x: targetVillage.x,
      y: targetVillage.y,
      text: `${senderFaction.name} annexed ${targetVillage.name} (${targetVillage.x}, ${targetVillage.y}) from ${defenderFaction.name}.`,
    });

    if (isPlayer) {
      state.stats.villagesConquered += 1;
      events.push({
        type: 'conquered',
        tick: state.tick,
        villageId: targetVillage.id,
        factionId: march.factionId,
        x: targetVillage.x,
        y: targetVillage.y,
        message: `Annexed ${targetVillage.name} at (${targetVillage.x}, ${targetVillage.y})!`,
      });
    }
  }

  // Stats & Report Privacy (ONLY emit BattleReport when player is attacker or defender)
  const playerInvolved =
    march.factionId === state.playerFactionId || defenderFactionId === state.playerFactionId;

  if (isPlayer) {
    if (battle.outcome === 'attacker_win') {
      state.stats.battlesWon += 1;
      state.stats.resourcesPlundered +=
        battle.plunder.wood + battle.plunder.clay + battle.plunder.iron;
    } else {
      state.stats.battlesLost += 1;
    }
  } else if (defenderFactionId === state.playerFactionId) {
    if (battle.outcome === 'defender_win') {
      state.stats.battlesWon += 1;
    } else {
      state.stats.battlesLost += 1;
    }
  }

  if (playerInvolved) {
    const title = battle.conquered
      ? `Victory & Annexation: ${targetVillage.name}`
      : battle.outcome === 'attacker_win'
      ? `Victory at ${targetVillage.name}`
      : `Defeat at ${targetVillage.name}`;
    const summaryParts: string[] = [];
    if (battle.wallAfter < battle.wallBefore) {
      summaryParts.push(`Wall breached Lv${battle.wallBefore} -> Lv${battle.wallAfter}.`);
    }
    if (battle.damagedBuilding) {
      summaryParts.push(
        `${BUILDINGS[battle.damagedBuilding.buildingId].name} shelled Lv${battle.damagedBuilding.before} -> Lv${battle.damagedBuilding.after}.`
      );
    }
    if (battle.conquered) {
      summaryParts.push('Village annexed! Loyalty set to 25.');
    } else {
      if (battle.loyaltyDelta > 0) {
        summaryParts.push(`Loyalty dropped ${battle.loyaltyBefore} -> ${battle.loyaltyAfter}.`);
      }
      const lootSum = battle.plunder.wood + battle.plunder.clay + battle.plunder.iron;
      if (lootSum > 0) {
        summaryParts.push(
          `Plundered ${battle.plunder.wood}W / ${battle.plunder.clay}C / ${battle.plunder.iron}I.`
        );
      }
    }
    if (summaryParts.length === 0) {
      summaryParts.push(
        battle.outcome === 'attacker_win'
          ? 'Defending garrison routed.'
          : 'Attacking force repelled.'
      );
    }

    pushReport(state, {
      id: nextId(state, 'rep'),
      kind: 'battle',
      tick: state.tick,
      read: false,
      title,
      summary: summaryParts.join(' '),
      attackerFactionId: march.factionId,
      defenderFactionId,
      targetX: targetVillage.x,
      targetY: targetVillage.y,
      targetVillageId: targetVillage.id,
      targetVillageName: targetVillage.name,
      mission: march.mission,
      outcome: battle.outcome,
      attackerInitial: battle.attackerInitial,
      attackerLost: battle.attackerLost,
      attackerRemaining: battle.attackerRemaining,
      defenderInitial: battle.defenderInitial,
      defenderLost: battle.defenderLost,
      defenderRemaining: battle.defenderRemaining,
      wallBefore: battle.wallBefore,
      wallAfter: battle.wallAfter,
      damagedBuilding: battle.damagedBuilding,
      plunder: battle.plunder,
      loyaltyBefore: battle.loyaltyBefore,
      loyaltyAfter: battle.loyaltyAfter,
      conquered: battle.conquered,
    });

    events.push({
      type: 'battle',
      tick: state.tick,
      villageId: targetVillage.id,
      factionId: march.factionId,
      x: targetVillage.x,
      y: targetVillage.y,
      message: `${title}: ${summaryParts[0]}`,
    });
  }

  if (battle.conquered) {
    return null;
  }

  if (sumUnitRecord(battle.attackerRemaining) <= 0) {
    return null;
  }

  return {
    ...makeReturnMarch(state, march),
    units: battle.attackerRemaining,
    cargo: battle.plunder,
  };
}

function resolveReturningArrival(state: GameState, march: ArmyMarch): void {
  const origin = state.villages[march.originVillageId];
  let destination: Village | null = null;
  let diverted = false;

  if (origin && origin.ownerId === march.factionId) {
    destination = origin;
  } else {
    diverted = true;
    const fromX = origin ? origin.x : march.targetX;
    const fromY = origin ? origin.y : march.targetY;
    destination = findNearestFriendlyVillage(state, march.factionId, fromX, fromY);
  }

  if (!destination) {
    // Faction has 0 villages remaining; march disbands cleanly.
    return;
  }

  for (const u of UNIT_IDS) {
    destination.garrison[u] += march.units[u] ?? 0;
  }
  const cap = getWarehouseCap(destination.buildings.warehouse);
  destination.resources = addResourcesCapped(destination.resources, march.cargo, cap);

  if (diverted && march.factionId === state.playerFactionId) {
    pushReport(state, {
      id: nextId(state, 'rep'),
      kind: 'info',
      tick: state.tick,
      read: false,
      title: `Returning force diverted to ${destination.name}`,
      summary: `Original home settlement fell mid-march. Survivors (${formatUnitsShort(march.units)}) rallied at ${destination.name}.`,
      targetX: destination.x,
      targetY: destination.y,
      mission: march.mission,
    });
  }
}

export function stepTicks(
  inputState: GameState,
  count = 1
): { state: GameState; events: GameEvent[] } {
  const steps = Math.max(0, Math.floor(count));
  if (steps === 0) return { state: inputState, events: [] };
  if (inputState.status === 'won' || inputState.status === 'lost') {
    return { state: inputState, events: [] };
  }

  let current = shallowCloneState(inputState);
  const events: GameEvent[] = [];

  for (let i = 0; i < steps; i++) {
    if (current.status === 'won' || current.status === 'lost') break;
    current = stepSingleTick(current, events);
  }

  return { state: current, events };
}
