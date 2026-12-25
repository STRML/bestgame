import type {
  BuildingId,
  BuildingState,
  FacilityId,
  Faction,
  FactionId,
  RelicId,
  Resources,
  TechBranch,
  TechId,
  TerrainType,
  UnitId,
  Village,
  VillagePolicy,
} from './types';

export const MAP_SIZE = 24;
export const LOYALTY_REGEN_TICKS = 4;
export const AI_DECISION_INTERVAL = 4;
export const MAX_BUILD_QUEUE = 3;
export const MAX_HISTORY_ITEMS = 200;

export const BUILDING_IDS: readonly BuildingId[] = [
  'headquarters',
  'timberCamp',
  'clayPit',
  'ironMine',
  'warehouse',
  'farm',
  'barracks',
  'stable',
  'workshop',
  'smithy',
  'academy',
  'market',
  'wall',
  'watchtower',
] as const;

export const UNIT_IDS: readonly UnitId[] = [
  'spearman',
  'swordsman',
  'axeman',
  'scout',
  'light_cavalry',
  'heavy_cavalry',
  'ram',
  'catapult',
  'nobleman',
  'settler',
] as const;

export const FACILITY_IDS: readonly FacilityId[] = [
  'barracks',
  'stable',
  'workshop',
  'academy',
] as const;

export const TECH_IDS: readonly TechId[] = [
  'cartography',
  'espionage_network',
  'crop_rotation',
  'logistics',
  'iron_forging',
  'barding',
  'siege_engineering',
  'heraldic_law',
] as const;

export const RELIC_IDS: readonly RelicId[] = [
  'astrolabe_of_dawn',
  'banner_of_iron',
  'sovereign_seal',
  'masons_codex',
] as const;

export interface BuildingDefinition {
  id: BuildingId;
  name: string;
  shortName: string;
  description: string;
  baseCost: Resources;
  baseTicks: number;
  maxLevel: number;
  popPerLevel: number;
  requires?: Partial<Record<BuildingId, number>>;
}

export const BUILDINGS: Record<BuildingId, BuildingDefinition> = {
  headquarters: {
    id: 'headquarters',
    name: 'Headquarters',
    shortName: 'HQ',
    description: 'Reduces building construction times by 6% per level and unlocks advanced structures.',
    baseCost: { wood: 80, clay: 70, iron: 50 },
    baseTicks: 8,
    maxLevel: 20,
    popPerLevel: 3,
  },
  timberCamp: {
    id: 'timberCamp',
    name: 'Timber Camp',
    shortName: 'Timber',
    description: 'Harvests Timber each tick. +25% yield on Forest tiles.',
    baseCost: { wood: 50, clay: 40, iron: 30 },
    baseTicks: 6,
    maxLevel: 25,
    popPerLevel: 2,
  },
  clayPit: {
    id: 'clayPit',
    name: 'Clay Pit',
    shortName: 'Clay',
    description: 'Excavates Clay each tick. +25% yield on Clay Basin tiles.',
    baseCost: { wood: 50, clay: 40, iron: 30 },
    baseTicks: 6,
    maxLevel: 25,
    popPerLevel: 2,
  },
  ironMine: {
    id: 'ironMine',
    name: 'Iron Mine',
    shortName: 'Iron',
    description: 'Extracts Iron ore each tick. +25% yield on Iron Ridge tiles.',
    baseCost: { wood: 50, clay: 40, iron: 30 },
    baseTicks: 6,
    maxLevel: 25,
    popPerLevel: 2,
  },
  warehouse: {
    id: 'warehouse',
    name: 'Warehouse',
    shortName: 'Vault',
    description: 'Increases storage capacity for Wood, Clay, and Iron. Costs 0 population.',
    baseCost: { wood: 60, clay: 50, iron: 40 },
    baseTicks: 6,
    maxLevel: 25,
    popPerLevel: 0,
  },
  farm: {
    id: 'farm',
    name: 'Farmstead',
    shortName: 'Farm',
    description: 'Increases maximum village population capacity. Costs 0 population.',
    baseCost: { wood: 60, clay: 50, iron: 40 },
    baseTicks: 6,
    maxLevel: 25,
    popPerLevel: 0,
  },
  barracks: {
    id: 'barracks',
    name: 'Barracks',
    shortName: 'Barracks',
    description: 'Recruits Spear, Sword, and Axe infantry. Higher levels speed training.',
    baseCost: { wood: 90, clay: 80, iron: 70 },
    baseTicks: 8,
    maxLevel: 20,
    popPerLevel: 3,
    requires: { headquarters: 1 },
  },
  stable: {
    id: 'stable',
    name: 'Stable',
    shortName: 'Stable',
    description: 'Trains Scouts, Light Cavalry, and Heavy Cavalry.',
    baseCost: { wood: 160, clay: 140, iron: 150 },
    baseTicks: 12,
    maxLevel: 15,
    popPerLevel: 4,
    requires: { barracks: 3, smithy: 2 },
  },
  workshop: {
    id: 'workshop',
    name: 'Siege Workshop',
    shortName: 'Workshop',
    description: 'Constructs Battering Rams and Catapults.',
    baseCost: { wood: 200, clay: 180, iron: 220 },
    baseTicks: 15,
    maxLevel: 15,
    popPerLevel: 5,
    requires: { headquarters: 4, smithy: 3 },
  },
  smithy: {
    id: 'smithy',
    name: 'Smithy',
    shortName: 'Smithy',
    description: 'Unlocks elite troops and grants +4% per level forge combat bonus.',
    baseCost: { wood: 130, clay: 140, iron: 160 },
    baseTicks: 11,
    maxLevel: 15,
    popPerLevel: 4,
    requires: { headquarters: 2, barracks: 1 },
  },
  academy: {
    id: 'academy',
    name: 'Academy',
    shortName: 'Academy',
    description: 'Mints Gold Coins, trains Settlers and Noblemen, and conducts Doctrine research.',
    baseCost: { wood: 350, clay: 350, iron: 300 },
    baseTicks: 18,
    maxLevel: 5,
    popPerLevel: 8,
    requires: { headquarters: 5, smithy: 3, market: 2 },
  },
  market: {
    id: 'market',
    name: 'Market',
    shortName: 'Market',
    description: 'Enables spot resource exchange and inter-village supply caravans.',
    baseCost: { wood: 100, clay: 110, iron: 90 },
    baseTicks: 9,
    maxLevel: 20,
    popPerLevel: 3,
    requires: { headquarters: 2, warehouse: 1 },
  },
  wall: {
    id: 'wall',
    name: 'Palisade & Wall',
    shortName: 'Wall',
    description: 'Adds +5% multiplicative defense and +20 base garrison power per level.',
    baseCost: { wood: 70, clay: 120, iron: 50 },
    baseTicks: 8,
    maxLevel: 20,
    popPerLevel: 1,
    requires: { barracks: 1 },
  },
  watchtower: {
    id: 'watchtower',
    name: 'Watchtower',
    shortName: 'Tower',
    description: 'Expands Fog of War vision radius by +1.25 tiles per level.',
    baseCost: { wood: 110, clay: 90, iron: 100 },
    baseTicks: 9,
    maxLevel: 15,
    popPerLevel: 2,
    requires: { headquarters: 2 },
  },
};

export interface UnitDefinition {
  id: UnitId;
  name: string;
  facility: FacilityId;
  category: 'infantry' | 'cavalry';
  role: string;
  cost: Resources;
  trainTicks: number;
  offense: number;
  defInf: number;
  defCav: number;
  speed: number;
  carry: number;
  pop: number;
  requires: Partial<Record<BuildingId, number>>;
}

export const UNITS: Record<UnitId, UnitDefinition> = {
  spearman: {
    id: 'spearman',
    name: 'Spearman',
    facility: 'barracks',
    category: 'infantry',
    role: 'Anti-Cav Defense',
    cost: { wood: 40, clay: 25, iron: 15 },
    trainTicks: 2,
    offense: 10,
    defInf: 15,
    defCav: 45,
    speed: 0.45,
    carry: 25,
    pop: 1,
    requires: { barracks: 1 },
  },
  swordsman: {
    id: 'swordsman',
    name: 'Swordsman',
    facility: 'barracks',
    category: 'infantry',
    role: 'Anti-Inf Defense',
    cost: { wood: 35, clay: 35, iron: 55 },
    trainTicks: 3,
    offense: 25,
    defInf: 50,
    defCav: 20,
    speed: 0.4,
    carry: 15,
    pop: 1,
    requires: { barracks: 1, smithy: 1 },
  },
  axeman: {
    id: 'axeman',
    name: 'Axeman',
    facility: 'barracks',
    category: 'infantry',
    role: 'Shock Infantry',
    cost: { wood: 55, clay: 30, iron: 50 },
    trainTicks: 3,
    offense: 45,
    defInf: 12,
    defCav: 8,
    speed: 0.45,
    carry: 15,
    pop: 1,
    requires: { barracks: 2, smithy: 1 },
  },
  scout: {
    id: 'scout',
    name: 'Scout',
    facility: 'stable',
    category: 'cavalry',
    role: 'Recon / Spy',
    cost: { wood: 45, clay: 40, iron: 25 },
    trainTicks: 2,
    offense: 2,
    defInf: 5,
    defCav: 5,
    speed: 0.9,
    carry: 0,
    pop: 2,
    requires: { stable: 1 },
  },
  light_cavalry: {
    id: 'light_cavalry',
    name: 'Light Cavalry',
    facility: 'stable',
    category: 'cavalry',
    role: 'Fast Raider',
    cost: { wood: 95, clay: 75, iron: 120 },
    trainTicks: 4,
    offense: 130,
    defInf: 35,
    defCav: 40,
    speed: 0.8,
    carry: 80,
    pop: 4,
    requires: { stable: 1, smithy: 2 },
  },
  heavy_cavalry: {
    id: 'heavy_cavalry',
    name: 'Heavy Cavalry',
    facility: 'stable',
    category: 'cavalry',
    role: 'Armored Elite',
    cost: { wood: 140, clay: 110, iron: 220 },
    trainTicks: 6,
    offense: 150,
    defInf: 180,
    defCav: 120,
    speed: 0.65,
    carry: 50,
    pop: 6,
    requires: { stable: 3, smithy: 4 },
  },
  ram: {
    id: 'ram',
    name: 'Battering Ram',
    facility: 'workshop',
    category: 'infantry',
    role: 'Wall Breacher',
    cost: { wood: 180, clay: 140, iron: 120 },
    trainTicks: 7,
    offense: 15,
    defInf: 20,
    defCav: 30,
    speed: 0.3,
    carry: 0,
    pop: 5,
    requires: { workshop: 1 },
  },
  catapult: {
    id: 'catapult',
    name: 'Catapult',
    facility: 'workshop',
    category: 'infantry',
    role: 'Building Demolisher',
    cost: { wood: 220, clay: 200, iron: 180 },
    trainTicks: 8,
    offense: 60,
    defInf: 80,
    defCav: 60,
    speed: 0.28,
    carry: 0,
    pop: 8,
    requires: { workshop: 2, smithy: 4 },
  },
  nobleman: {
    id: 'nobleman',
    name: 'Nobleman',
    facility: 'academy',
    category: 'infantry',
    role: 'Loyalty Conquest',
    cost: { wood: 300, clay: 320, iron: 280 },
    trainTicks: 12,
    offense: 30,
    defInf: 60,
    defCav: 60,
    speed: 0.25,
    carry: 0,
    pop: 25,
    requires: { academy: 1 },
  },
  settler: {
    id: 'settler',
    name: 'Settler',
    facility: 'academy',
    category: 'infantry',
    role: 'Frontier Founding',
    cost: { wood: 220, clay: 200, iron: 180 },
    trainTicks: 10,
    offense: 5,
    defInf: 10,
    defCav: 10,
    speed: 0.35,
    carry: 0,
    pop: 15,
    requires: { academy: 1 },
  },
};

export interface TechDefinition {
  id: TechId;
  name: string;
  branch: TechBranch;
  description: string;
  cost: Resources;
  researchTicks: number;
  requiresTech?: TechId;
}

export const TECHS: Record<TechId, TechDefinition> = {
  cartography: {
    id: 'cartography',
    name: 'Cartography',
    branch: 'reconnaissance',
    description: '+2 vision radius for all villages and marching scouts.',
    cost: { wood: 140, clay: 120, iron: 80 },
    researchTicks: 18,
  },
  espionage_network: {
    id: 'espionage_network',
    name: 'Espionage Network',
    branch: 'reconnaissance',
    description: '+35% scout survival and stealth power.',
    cost: { wood: 200, clay: 220, iron: 180 },
    researchTicks: 24,
    requiresTech: 'cartography',
  },
  crop_rotation: {
    id: 'crop_rotation',
    name: 'Crop Rotation',
    branch: 'economy',
    description: '+15% Farmstead population capacity across all villages.',
    cost: { wood: 160, clay: 140, iron: 100 },
    researchTicks: 18,
  },
  logistics: {
    id: 'logistics',
    name: 'Royal Logistics',
    branch: 'economy',
    description: '+20% army march speed, +25% carry & caravan capacity, and 0.92 market rate.',
    cost: { wood: 240, clay: 220, iron: 200 },
    researchTicks: 24,
    requiresTech: 'crop_rotation',
  },
  iron_forging: {
    id: 'iron_forging',
    name: 'Iron Forging',
    branch: 'warfare',
    description: '+15% infantry and cavalry offensive power.',
    cost: { wood: 180, clay: 180, iron: 240 },
    researchTicks: 20,
  },
  barding: {
    id: 'barding',
    name: 'Scale & Barding',
    branch: 'warfare',
    description: '+15% village and cavalry defensive power.',
    cost: { wood: 200, clay: 220, iron: 240 },
    researchTicks: 22,
  },
  siege_engineering: {
    id: 'siege_engineering',
    name: 'Siege Engineering',
    branch: 'warfare',
    description: '+30% Battering Ram wall breach and Catapult structural damage.',
    cost: { wood: 260, clay: 240, iron: 280 },
    researchTicks: 26,
    requiresTech: 'iron_forging',
  },
  heraldic_law: {
    id: 'heraldic_law',
    name: 'Heraldic Law',
    branch: 'imperialism',
    description: '+5 Nobleman loyalty drop per victory (+20% decree strength) and -15% Gold Coin mint cost.',
    cost: { wood: 280, clay: 300, iron: 260 },
    researchTicks: 28,
  },
};

export interface RelicDefinition {
  id: RelicId;
  name: string;
  description: string;
}

export const RELICS: Record<RelicId, RelicDefinition> = {
  astrolabe_of_dawn: {
    id: 'astrolabe_of_dawn',
    name: 'Astrolabe of Dawn',
    description: '+2 passive Fog of War vision radius across every village.',
  },
  banner_of_iron: {
    id: 'banner_of_iron',
    name: 'Banner of Iron',
    description: '+10% offensive combat strength for all armies.',
  },
  sovereign_seal: {
    id: 'sovereign_seal',
    name: 'Sovereign Seal',
    description: '+15% Nobleman loyalty drop on victorious conquest strikes.',
  },
  masons_codex: {
    id: 'masons_codex',
    name: "Masons' Codex",
    description: '-15% building construction time in all villages.',
  },
};

export interface TerrainDefinition {
  id: TerrainType;
  name: string;
  passable: boolean;
  settleable: boolean;
  woodMod: number;
  clayMod: number;
  ironMod: number;
  farmMod: number;
  defenseMod: number;
}

export const TERRAIN_DEFS: Record<TerrainType, TerrainDefinition> = {
  plains: {
    id: 'plains',
    name: 'Fertile Plains',
    passable: true,
    settleable: true,
    woodMod: 1.0,
    clayMod: 1.0,
    ironMod: 1.0,
    farmMod: 1.0,
    defenseMod: 1.0,
  },
  forest: {
    id: 'forest',
    name: 'Timberland Forest',
    passable: true,
    settleable: true,
    woodMod: 1.25,
    clayMod: 1.0,
    ironMod: 1.0,
    farmMod: 1.0,
    defenseMod: 1.1,
  },
  clay_basin: {
    id: 'clay_basin',
    name: 'Clay Basin',
    passable: true,
    settleable: true,
    woodMod: 1.0,
    clayMod: 1.25,
    ironMod: 1.0,
    farmMod: 1.0,
    defenseMod: 1.0,
  },
  iron_ridge: {
    id: 'iron_ridge',
    name: 'Iron Ridge',
    passable: true,
    settleable: true,
    woodMod: 1.0,
    clayMod: 1.0,
    ironMod: 1.25,
    farmMod: 1.0,
    defenseMod: 1.0,
  },
  oasis: {
    id: 'oasis',
    name: 'Verdant Oasis',
    passable: true,
    settleable: true,
    woodMod: 1.2,
    clayMod: 1.2,
    ironMod: 1.2,
    farmMod: 1.15,
    defenseMod: 1.0,
  },
  hills: {
    id: 'hills',
    name: 'Highland Hills',
    passable: true,
    settleable: true,
    woodMod: 1.0,
    clayMod: 1.0,
    ironMod: 1.1,
    farmMod: 1.0,
    defenseMod: 1.15,
  },
  water: {
    id: 'water',
    name: 'Deep Water',
    passable: false,
    settleable: false,
    woodMod: 0,
    clayMod: 0,
    ironMod: 0,
    farmMod: 0,
    defenseMod: 1.0,
  },
  ancient_ruins: {
    id: 'ancient_ruins',
    name: 'Ancient Ruins',
    passable: true,
    settleable: false,
    woodMod: 1.0,
    clayMod: 1.0,
    ironMod: 1.0,
    farmMod: 1.0,
    defenseMod: 1.0,
  },
};

export interface PolicyDefinition {
  id: VillagePolicy;
  name: string;
  description: string;
  productionMod: number;
  defenseMod: number;
  trainSpeedMod: number;
}

export const POLICY_DEFS: Record<VillagePolicy, PolicyDefinition> = {
  balanced: {
    id: 'balanced',
    name: 'Balanced Charter',
    description: 'Standard civic balance with no penalties.',
    productionMod: 1.0,
    defenseMod: 1.0,
    trainSpeedMod: 1.0,
  },
  extraction: {
    id: 'extraction',
    name: 'Extraction Mandate',
    description: '+25% Wood, Clay, and Iron output; -15% unit training speed.',
    productionMod: 1.25,
    defenseMod: 1.0,
    trainSpeedMod: 0.85,
  },
  bastion: {
    id: 'bastion',
    name: 'Bastion Vigil',
    description: '+25% defensive combat strength; -10% resource output.',
    productionMod: 0.9,
    defenseMod: 1.25,
    trainSpeedMod: 1.0,
  },
  muster: {
    id: 'muster',
    name: 'Grand Muster',
    description: '+25% unit training speed; -10% resource output.',
    productionMod: 0.9,
    defenseMod: 1.0,
    trainSpeedMod: 1.25,
  },
};

export const FACTION_PALETTE: Record<FactionId, { name: string; color: string }> = {
  faction_player: { name: 'Crownlands', color: '#d49a35' },
  faction_vane: { name: 'House Vane', color: '#dc4a4a' },
  faction_mirelle: { name: 'House Mirelle', color: '#34a876' },
  faction_thorne: { name: 'House Thorne', color: '#9d6fe8' },
  faction_barbarian: { name: 'Barbarian Clans', color: '#8b6b4a' },
};

export function createEmptyBuildingState(): BuildingState {
  return {
    headquarters: 1,
    timberCamp: 1,
    clayPit: 1,
    ironMine: 1,
    warehouse: 1,
    farm: 1,
    barracks: 0,
    stable: 0,
    workshop: 0,
    smithy: 0,
    academy: 0,
    market: 0,
    wall: 0,
    watchtower: 0,
  };
}

export function createEmptyGarrison(): Record<UnitId, number> {
  return {
    spearman: 0,
    swordsman: 0,
    axeman: 0,
    scout: 0,
    light_cavalry: 0,
    heavy_cavalry: 0,
    ram: 0,
    catapult: 0,
    nobleman: 0,
    settler: 0,
  };
}

export function getBuildingCost(id: BuildingId, targetLevel: number): Resources {
  const def = BUILDINGS[id];
  const mult = Math.pow(1.32, Math.max(0, targetLevel - 1));
  return {
    wood: Math.round(def.baseCost.wood * mult),
    clay: Math.round(def.baseCost.clay * mult),
    iron: Math.round(def.baseCost.iron * mult),
  };
}

export function getBuildingTime(
  id: BuildingId,
  targetLevel: number,
  hqLevel: number,
  hasMasonsCodex: boolean
): number {
  const def = BUILDINGS[id];
  const levelFactor = Math.pow(1.25, Math.max(0, targetLevel - 1));
  const hqFactor = Math.pow(0.94, Math.max(0, hqLevel - 1));
  const relicFactor = hasMasonsCodex ? 0.85 : 1.0;
  return Math.max(2, Math.round(def.baseTicks * levelFactor * hqFactor * relicFactor));
}

export function getWarehouseCap(level: number): number {
  if (level <= 0) return 500;
  return Math.round(1000 * Math.pow(1.28, level - 1));
}

export function getFarmCap(
  level: number,
  hasCropRotation: boolean,
  isOasis = false
): number {
  if (level <= 0) return 100;
  const techMod = hasCropRotation ? 1.15 : 1.0;
  const terrainMod = isOasis ? 1.15 : 1.0;
  return Math.round(240 * Math.pow(1.22, level - 1) * techMod * terrainMod);
}

export function getProductionPerTick(
  village: Village,
  terrain: TerrainType,
  _faction?: Faction
): Resources {
  const tDef = TERRAIN_DEFS[terrain];
  const pDef = POLICY_DEFS[village.policy];
  const calc = (level: number, terrainMod: number): number => {
    if (level <= 0) return 0;
    return 6 * Math.pow(1.22, level - 1) * terrainMod * pDef.productionMod;
  };
  return {
    wood: calc(village.buildings.timberCamp, tDef.woodMod),
    clay: calc(village.buildings.clayPit, tDef.clayMod),
    iron: calc(village.buildings.ironMine, tDef.ironMod),
  };
}

export function getUnitTime(
  id: UnitId,
  facilityLevel: number,
  policy: VillagePolicy
): number {
  const uDef = UNITS[id];
  const pDef = POLICY_DEFS[policy];
  const levelFactor = Math.pow(0.94, Math.max(0, facilityLevel - 1));
  return Math.max(1, Math.round((uDef.trainTicks * levelFactor) / pDef.trainSpeedMod));
}

export function getMarketRate(hasLogistics: boolean): number {
  return hasLogistics ? 0.92 : 0.85;
}

export function getCaravanCapacity(marketLevel: number, hasLogistics: boolean): number {
  if (marketLevel <= 0) return 0;
  const base = 300 + (marketLevel - 1) * 180;
  return Math.round(base * (hasLogistics ? 1.25 : 1.0));
}

export function getVisionRadius(
  village: Village,
  hasCartography: boolean,
  hasAstrolabe: boolean
): number {
  return (
    3 +
    village.buildings.watchtower * 1.25 +
    (hasCartography ? 2 : 0) +
    (hasAstrolabe ? 2 : 0)
  );
}

export function getCoinMintCost(hasHeraldicLaw: boolean): Resources {
  const mult = hasHeraldicLaw ? 0.85 : 1.0;
  return {
    wood: Math.round(200 * mult),
    clay: Math.round(220 * mult),
    iron: Math.round(180 * mult),
  };
}

export function getRequiredCoinsForNthNoble(n: number): number {
  if (n <= 0) return 0;
  return (n * (n + 1)) / 2;
}

export function hasResources(avail: Resources, cost: Resources): boolean {
  return (
    avail.wood >= cost.wood &&
    avail.clay >= cost.clay &&
    avail.iron >= cost.iron
  );
}

export function subtractResources(avail: Resources, cost: Resources): Resources {
  return {
    wood: Math.max(0, avail.wood - cost.wood),
    clay: Math.max(0, avail.clay - cost.clay),
    iron: Math.max(0, avail.iron - cost.iron),
  };
}

export function addResourcesCapped(
  avail: Resources,
  add: Resources,
  cap: number
): Resources {
  return {
    wood: Math.min(cap, Math.round(avail.wood + add.wood)),
    clay: Math.min(cap, Math.round(avail.clay + add.clay)),
    iron: Math.min(cap, Math.round(avail.iron + add.iron)),
  };
}

export function meetsBuildingRequirements(
  buildings: BuildingState,
  requires?: Partial<Record<BuildingId, number>>
): boolean {
  if (!requires) return true;
  for (const [bId, minLv] of Object.entries(requires) as [BuildingId, number][]) {
    if ((buildings[bId] ?? 0) < minLv) return false;
  }
  return true;
}

export function getVillageBuildingPop(buildings: BuildingState): number {
  let total = 0;
  for (const bId of BUILDING_IDS) {
    total += (buildings[bId] ?? 0) * BUILDINGS[bId].popPerLevel;
  }
  return total;
}

export function getArmyPop(units: Partial<Record<UnitId, number>>): number {
  let total = 0;
  for (const uId of UNIT_IDS) {
    const count = units[uId] ?? 0;
    if (count > 0) {
      total += count * UNITS[uId].pop;
    }
  }
  return total;
}

export function getArmyCarryCapacity(
  units: Partial<Record<UnitId, number>>,
  hasLogistics: boolean
): number {
  let total = 0;
  for (const uId of UNIT_IDS) {
    const count = units[uId] ?? 0;
    if (count > 0) {
      total += count * UNITS[uId].carry;
    }
  }
  return Math.round(total * (hasLogistics ? 1.25 : 1.0));
}

export function getArmySlowestSpeed(
  units: Partial<Record<UnitId, number>>,
  hasLogistics: boolean
): number {
  let slowest = Infinity;
  for (const uId of UNIT_IDS) {
    const count = units[uId] ?? 0;
    if (count > 0) {
      slowest = Math.min(slowest, UNITS[uId].speed);
    }
  }
  if (!Number.isFinite(slowest)) {
    return 0.5 * (hasLogistics ? 1.2 : 1.0);
  }
  return slowest * (hasLogistics ? 1.2 : 1.0);
}

export function computeTravelTicks(
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  speedTilesPerTick: number
): number {
  const dist = Math.hypot(toX - fromX, toY - fromY);
  if (dist === 0) return 1;
  return Math.max(1, Math.ceil(dist / Math.max(0.05, speedTilesPerTick)));
}
