export type FactionId =
  | 'faction_player'
  | 'faction_vane'
  | 'faction_mirelle'
  | 'faction_thorne'
  | 'faction_barbarian';

export type FactionPersonality = 'warlord' | 'merchant' | 'expansionist';

export type TerrainType =
  | 'plains'
  | 'forest'
  | 'clay_basin'
  | 'iron_ridge'
  | 'oasis'
  | 'hills'
  | 'water'
  | 'ancient_ruins';

export type VisibilityState = 'unexplored' | 'explored' | 'visible';

export type BuildingId =
  | 'headquarters'
  | 'timberCamp'
  | 'clayPit'
  | 'ironMine'
  | 'warehouse'
  | 'farm'
  | 'barracks'
  | 'stable'
  | 'workshop'
  | 'smithy'
  | 'academy'
  | 'market'
  | 'wall'
  | 'watchtower';

export type FacilityId = 'barracks' | 'stable' | 'workshop' | 'academy';

export type UnitId =
  | 'spearman'
  | 'swordsman'
  | 'axeman'
  | 'scout'
  | 'light_cavalry'
  | 'heavy_cavalry'
  | 'ram'
  | 'catapult'
  | 'nobleman'
  | 'settler';

export type TechId =
  | 'cartography'
  | 'espionage_network'
  | 'crop_rotation'
  | 'logistics'
  | 'iron_forging'
  | 'barding'
  | 'siege_engineering'
  | 'heraldic_law';

export type TechBranch = 'reconnaissance' | 'economy' | 'warfare' | 'imperialism';

export type RelicId =
  | 'astrolabe_of_dawn'
  | 'banner_of_iron'
  | 'sovereign_seal'
  | 'masons_codex';

export type VillagePolicy = 'balanced' | 'extraction' | 'bastion' | 'muster';

export type MissionType =
  | 'attack'
  | 'raid'
  | 'scout'
  | 'siege'
  | 'conquer'
  | 'settle'
  | 'reinforce'
  | 'expedition'
  | 'caravan';

export type ResourceType = 'wood' | 'clay' | 'iron';

export interface Resources {
  wood: number;
  clay: number;
  iron: number;
}

export interface ExpeditionSite {
  id: string;
  name: string;
  visited: boolean;
  visitedByFactionId: FactionId | null;
  kind: 'relic' | 'vault' | 'treatise' | 'ambush';
  relicId?: RelicId;
}

export interface Tile {
  x: number;
  y: number;
  terrain: TerrainType;
  villageId: string | null;
  ruinSite: ExpeditionSite | null;
}

export type BuildingState = Record<BuildingId, number>;

export interface BuildQueueItem {
  buildingId: BuildingId;
  targetLevel: number;
  startedTick: number;
  remainingTicks: number;
  totalTicks: number;
  costPaid: Resources;
}

export interface TrainQueueItem {
  unitId: UnitId;
  facility: FacilityId;
  totalCount: number;
  remainingCount: number;
  ticksPerUnit: number;
  remainingTicksForCurrent: number;
  costPerUnit: Resources;
}

export interface Village {
  id: string;
  name: string;
  x: number;
  y: number;
  ownerId: FactionId;
  isCapital: boolean;
  resources: Resources;
  buildings: BuildingState;
  buildQueue: BuildQueueItem[];
  garrison: Record<UnitId, number>;
  trainQueues: Record<FacilityId, TrainQueueItem[]>;
  loyalty: number;
  loyaltyTickCounter: number;
  policy: VillagePolicy;
}

export interface ActiveResearch {
  techId: TechId;
  progressTicks: number;
  totalTicks: number;
}

export interface Faction {
  id: FactionId;
  name: string;
  color: string;
  personality: FactionPersonality | 'player' | 'barbarian';
  coins: number;
  completedTechs: TechId[];
  activeResearch: ActiveResearch | null;
  relics: RelicId[];
  eliminated: boolean;
}

export interface ArmyMarch {
  id: string;
  factionId: FactionId;
  originVillageId: string;
  targetX: number;
  targetY: number;
  mission: MissionType;
  units: Partial<Record<UnitId, number>>;
  cargo: Resources;
  phase: 'outbound' | 'returning';
  departureTick: number;
  arrivalTick: number;
  returnTick: number;
  catapultTarget?: BuildingId;
}

export interface ExploredVillageSnapshot {
  x: number;
  y: number;
  villageId: string | null;
  ownerId: FactionId | null;
  villageName: string | null;
  approxLevel: number;
  lastSeenTick: number;
  hasRuin: boolean;
  ruinVisited: boolean;
}

export interface BattleReport {
  id: string;
  kind: 'battle';
  tick: number;
  read: boolean;
  title: string;
  summary: string;
  attackerFactionId: FactionId;
  defenderFactionId: FactionId;
  targetX: number;
  targetY: number;
  targetVillageId: string;
  targetVillageName: string;
  mission: MissionType;
  outcome: 'attacker_win' | 'defender_win' | 'friendly_return';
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
  conquered: boolean;
}

export interface EspionageReport {
  id: string;
  kind: 'espionage';
  tick: number;
  read: boolean;
  title: string;
  summary: string;
  scoutFactionId: FactionId;
  targetFactionId: FactionId;
  targetX: number;
  targetY: number;
  targetVillageId: string;
  targetVillageName: string;
  success: boolean;
  scoutsSent: number;
  scoutsLost: number;
  scoutsReturned: number;
  revealedResources?: Resources;
  revealedBuildings?: Record<BuildingId, number>;
  revealedGarrison?: Record<UnitId, number>;
  revealedLoyalty?: number;
}

export interface RuinReport {
  id: string;
  kind: 'ruin';
  tick: number;
  read: boolean;
  title: string;
  summary: string;
  factionId: FactionId;
  targetX: number;
  targetY: number;
  ruinName: string;
  outcomeKind: 'relic' | 'vault' | 'treatise' | 'ambush' | 'already_looted';
  relicId?: RelicId;
  loot: Resources;
  techBoostTicks?: number;
  unitsLost?: Partial<Record<UnitId, number>>;
  ambushWon?: boolean;
}

export interface InfoReport {
  id: string;
  kind: 'info';
  tick: number;
  read: boolean;
  title: string;
  summary: string;
  targetX: number;
  targetY: number;
  mission: MissionType;
}

export type ReportItem = BattleReport | EspionageReport | RuinReport | InfoReport;

export interface ChronicleEntry {
  id: string;
  tick: number;
  kind:
    | 'founding'
    | 'conquest'
    | 'battle'
    | 'research'
    | 'relic'
    | 'elimination'
    | 'victory'
    | 'defeat'
    | 'trade';
  text: string;
  factionId?: FactionId;
  x?: number;
  y?: number;
}

export interface GameStats {
  battlesWon: number;
  battlesLost: number;
  villagesFounded: number;
  villagesConquered: number;
  ruinsExplored: number;
  resourcesPlundered: number;
  coinsMinted: number;
  troopsTrained: number;
}

export type GameStatus = 'playing' | 'won' | 'lost' | 'endless';

export interface GameState {
  version: 1;
  seed: string;
  rngState: number;
  tick: number;
  status: GameStatus;
  victoryReason: string | null;
  playerFactionId: FactionId;
  mapWidth: number;
  mapHeight: number;
  tiles: Tile[];
  villages: Record<string, Village>;
  factions: Record<string, Faction>;
  marches: ArmyMarch[];
  reports: ReportItem[];
  chronicle: ChronicleEntry[];
  exploredMemory: Record<string, ExploredVillageSnapshot>;
  visibility: VisibilityState[];
  stats: GameStats;
  nextEntitySeq: number;
}

export type GameCommand =
  | { type: 'QUEUE_BUILDING'; villageId: string; buildingId: BuildingId }
  | { type: 'CANCEL_BUILDING'; villageId: string; queueIndex: number }
  | { type: 'TRAIN_UNITS'; villageId: string; unitId: UnitId; count: number }
  | { type: 'CANCEL_TRAINING'; villageId: string; facility: FacilityId; queueIndex: number }
  | { type: 'MINT_COIN'; villageId: string; count: number }
  | { type: 'START_RESEARCH'; villageId: string; techId: TechId }
  | { type: 'SET_POLICY'; villageId: string; policy: VillagePolicy }
  | {
      type: 'MARKET_TRADE';
      villageId: string;
      sellResource: ResourceType;
      buyResource: ResourceType;
      amount: number;
    }
  | {
      type: 'DISPATCH_MARCH';
      originVillageId: string;
      targetX: number;
      targetY: number;
      mission: MissionType;
      units: Partial<Record<UnitId, number>>;
      catapultTarget?: BuildingId;
      caravanResources?: Resources;
    }
  | { type: 'RENAME_VILLAGE'; villageId: string; name: string }
  | { type: 'MARK_REPORT_READ'; reportId: string }
  | { type: 'CONTINUE_ENDLESS' };

export interface GameEvent {
  type:
    | 'build_complete'
    | 'train_complete'
    | 'research_complete'
    | 'battle'
    | 'espionage'
    | 'ruin'
    | 'settled'
    | 'conquered'
    | 'marched'
    | 'trade'
    | 'victory'
    | 'defeat'
    | 'info';
  tick: number;
  villageId?: string;
  factionId?: FactionId;
  message: string;
  x?: number;
  y?: number;
}
