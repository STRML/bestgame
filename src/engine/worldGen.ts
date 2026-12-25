import {
  FACTION_PALETTE,
  MAP_SIZE,
  RELIC_IDS,
  TERRAIN_DEFS,
  createEmptyBuildingState,
  createEmptyGarrison,
} from './constants';
import { hashSeed, nextRandom, pickWeighted, randInt } from './rng';
import { recomputeVisibility } from './simulation';
import type {
  ExpeditionSite,
  Faction,
  FactionId,
  GameState,
  RelicId,
  TerrainType,
  Tile,
  Village,
} from './types';

const AI_VILLAGE_NAMES: Record<FactionId, string[]> = {
  faction_player: ['Highwatch', 'Oakstead', 'Sunspire', 'Valeford', 'Cresthold', 'Ashwick'],
  faction_vane: ['Ironcrag', 'Bloodgate', 'Dreadspire', 'Redholt'],
  faction_mirelle: ['Verdant Harbor', 'Silkford', 'Gildmere', 'Mossgate'],
  faction_thorne: ['Violet Keep', 'Thornwatch', 'Brambleford', 'Duskspire'],
  faction_barbarian: [
    'Wolf Den',
    'Craghold',
    'Ashen Camp',
    'Boar Keep',
    'Shatterrock',
    'Grimhollow',
    'Stoneford',
  ],
};

const RUIN_NAMES = [
  'Sunken Observatory',
  'Masonry Vault of Oakhaven',
  'Crumbling Reliquary',
  'Starfall Sanctum',
  'Hall of First Kings',
  'Whispering Obelisk',
];

function tileIndex(x: number, y: number): number {
  return y * MAP_SIZE + x;
}

function inBounds(x: number, y: number): boolean {
  return x >= 0 && x < MAP_SIZE && y >= 0 && y < MAP_SIZE;
}

function dist(x1: number, y1: number, x2: number, y2: number): number {
  return Math.hypot(x2 - x1, y2 - y1);
}

function computeReachableFromCenter(tiles: Tile[], startX: number, startY: number): Set<number> {
  const visited = new Set<number>();
  const queue: number[] = [];
  const startIdx = tileIndex(startX, startY);
  if (!TERRAIN_DEFS[tiles[startIdx].terrain].passable) {
    return visited;
  }
  visited.add(startIdx);
  queue.push(startIdx);
  let head = 0;
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  while (head < queue.length) {
    const idx = queue[head++];
    const cx = idx % MAP_SIZE;
    const cy = Math.floor(idx / MAP_SIZE);
    for (const [dx, dy] of dirs) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (!inBounds(nx, ny)) continue;
      const nIdx = tileIndex(nx, ny);
      if (visited.has(nIdx)) continue;
      if (!TERRAIN_DEFS[tiles[nIdx].terrain].passable) continue;
      visited.add(nIdx);
      queue.push(nIdx);
    }
  }
  return visited;
}

function pickTerrainClusters(rngState: number): { tiles: Tile[]; nextState: number } {
  let state = rngState;
  const tiles: Tile[] = [];

  const weights: { item: TerrainType; weight: number }[] = [
    { item: 'plains', weight: 40 },
    { item: 'forest', weight: 18 },
    { item: 'clay_basin', weight: 11 },
    { item: 'iron_ridge', weight: 11 },
    { item: 'hills', weight: 9 },
    { item: 'oasis', weight: 3 },
    { item: 'water', weight: 8 },
  ];

  for (let y = 0; y < MAP_SIZE; y++) {
    for (let x = 0; x < MAP_SIZE; x++) {
      const pick = pickWeighted(state, weights);
      state = pick.nextState;
      tiles.push({
        x,
        y,
        terrain: pick.value,
        villageId: null,
        ruinSite: null,
      });
    }
  }

  // Smooth clusters gently so lakes/forests feel organic while preserving diversity
  const smoothed = tiles.map((t) => ({ ...t }));
  for (let pass = 0; pass < 1; pass++) {
    for (let y = 1; y < MAP_SIZE - 1; y++) {
      for (let x = 1; x < MAP_SIZE - 1; x++) {
        const roll = nextRandom(state);
        state = roll.nextState;
        if (roll.value < 0.35) {
          const nRoll = randInt(state, 0, 3);
          state = nRoll.nextState;
          const offsets = [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ];
          const [ox, oy] = offsets[nRoll.value];
          smoothed[tileIndex(x, y)].terrain = tiles[tileIndex(x + ox, y + oy)].terrain;
        }
      }
    }
  }

  // Guarantee central (11,11) and Turn-1 settleable neighbor (12,11) & (11,12)
  smoothed[tileIndex(11, 11)].terrain = 'plains';
  smoothed[tileIndex(12, 11)].terrain = 'plains';
  smoothed[tileIndex(11, 12)].terrain = 'forest';

  // Ensure >= 75% connectivity from (11, 11)
  const requiredReachable = Math.ceil(MAP_SIZE * MAP_SIZE * 0.75);
  let reachable = computeReachableFromCenter(smoothed, 11, 11);
  let safety = 0;
  while (reachable.size < requiredReachable && safety < 500) {
    safety++;
    // Convert a water tile bordering the reachable frontier into plains
    let converted = false;
    for (const idx of reachable) {
      const cx = idx % MAP_SIZE;
      const cy = Math.floor(idx / MAP_SIZE);
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (!inBounds(nx, ny)) continue;
        const nIdx = tileIndex(nx, ny);
        if (smoothed[nIdx].terrain === 'water') {
          smoothed[nIdx].terrain = 'plains';
          converted = true;
          break;
        }
      }
      if (converted) break;
    }
    if (!converted) break;
    reachable = computeReachableFromCenter(smoothed, 11, 11);
  }

  return { tiles: smoothed, nextState: state };
}

function findAvailableTileInBox(
  tiles: Tile[],
  reachable: Set<number>,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  minDistFromCenter: number,
  maxDistFromCenter: number,
  reserved: Set<number>,
  rngState: number,
  forcePassable = false
): { x: number; y: number; nextState: number } {
  let state = rngState;
  const candidates: { x: number; y: number }[] = [];
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      if (!inBounds(x, y)) continue;
      const idx = tileIndex(x, y);
      if (reserved.has(idx)) continue;
      const d = dist(11, 11, x, y);
      if (d < minDistFromCenter || d > maxDistFromCenter) continue;
      const t = tiles[idx];
      if (!forcePassable && (!TERRAIN_DEFS[t.terrain].settleable || !reachable.has(idx))) {
        continue;
      }
      candidates.push({ x, y });
    }
  }

  if (candidates.length > 0) {
    const pick = randInt(state, 0, candidates.length - 1);
    state = pick.nextState;
    return { ...candidates[pick.value], nextState: state };
  }

  // Fallback: force a tile inside box to plains if needed
  const fx = Math.min(maxX, Math.max(minX, Math.floor((minX + maxX) / 2)));
  const fy = Math.min(maxY, Math.max(minY, Math.floor((minY + maxY) / 2)));
  tiles[tileIndex(fx, fy)].terrain = 'plains';
  return { x: fx, y: fy, nextState: state };
}

export function createInitialGameState(seedInput: string): GameState {
  const seed = seedInput.trim() || 'crown-and-palisade';
  let rngState = hashSeed(seed);

  const terrainResult = pickTerrainClusters(rngState);
  const tiles = terrainResult.tiles;
  rngState = terrainResult.nextState;
  const reachable = computeReachableFromCenter(tiles, 11, 11);

  // Reserved tiles: (11,11) player capital, (12,11) guaranteed settleable neighbor
  const reserved = new Set<number>([tileIndex(11, 11), tileIndex(12, 11)]);

  const factions: Record<string, Faction> = {
    faction_player: {
      id: 'faction_player',
      name: FACTION_PALETTE.faction_player.name,
      color: FACTION_PALETTE.faction_player.color,
      personality: 'player',
      coins: 0,
      completedTechs: [],
      activeResearch: null,
      relics: [],
      eliminated: false,
    },
    faction_vane: {
      id: 'faction_vane',
      name: FACTION_PALETTE.faction_vane.name,
      color: FACTION_PALETTE.faction_vane.color,
      personality: 'warlord',
      coins: 0,
      completedTechs: [],
      activeResearch: null,
      relics: [],
      eliminated: false,
    },
    faction_mirelle: {
      id: 'faction_mirelle',
      name: FACTION_PALETTE.faction_mirelle.name,
      color: FACTION_PALETTE.faction_mirelle.color,
      personality: 'merchant',
      coins: 0,
      completedTechs: [],
      activeResearch: null,
      relics: [],
      eliminated: false,
    },
    faction_thorne: {
      id: 'faction_thorne',
      name: FACTION_PALETTE.faction_thorne.name,
      color: FACTION_PALETTE.faction_thorne.color,
      personality: 'expansionist',
      coins: 0,
      completedTechs: [],
      activeResearch: null,
      relics: [],
      eliminated: false,
    },
    faction_barbarian: {
      id: 'faction_barbarian',
      name: FACTION_PALETTE.faction_barbarian.name,
      color: FACTION_PALETTE.faction_barbarian.color,
      personality: 'barbarian',
      coins: 0,
      completedTechs: [],
      activeResearch: null,
      relics: [],
      eliminated: false,
    },
  };

  const villages: Record<string, Village> = {};
  let seq = 1;
  const nextId = (prefix: string) => `${prefix}_${seq++}`;

  const addVillage = (
    ownerId: FactionId,
    name: string,
    x: number,
    y: number,
    isCapital: boolean,
    overrides?: Partial<Village>
  ): Village => {
    const id = nextId('vil');
    const baseBuildings = createEmptyBuildingState();
    const baseGarrison = createEmptyGarrison();
    const village: Village = {
      id,
      name,
      x,
      y,
      ownerId,
      isCapital,
      resources: { wood: 350, clay: 350, iron: 300 },
      buildings: baseBuildings,
      buildQueue: [],
      garrison: baseGarrison,
      trainQueues: {
        barracks: [],
        stable: [],
        workshop: [],
        academy: [],
      },
      loyalty: 100,
      loyaltyTickCounter: 0,
      policy: 'balanced',
      ...overrides,
    };
    villages[id] = village;
    const t = tiles[tileIndex(x, y)];
    if (!TERRAIN_DEFS[t.terrain].settleable) {
      t.terrain = 'plains';
    }
    t.villageId = id;
    reserved.add(tileIndex(x, y));
    return village;
  };

  // 1. Player Capital at (11, 11)
  const playerBuildings = createEmptyBuildingState();
  playerBuildings.headquarters = 2;
  playerBuildings.timberCamp = 2;
  playerBuildings.clayPit = 2;
  playerBuildings.ironMine = 2;
  playerBuildings.warehouse = 1;
  playerBuildings.farm = 2;
  playerBuildings.barracks = 1;

  const playerGarrison = createEmptyGarrison();
  playerGarrison.spearman = 12;
  playerGarrison.scout = 3;
  playerGarrison.settler = 1;

  addVillage('faction_player', 'Highwatch', 11, 11, true, {
    resources: { wood: 420, clay: 380, iron: 320 },
    buildings: playerBuildings,
    garrison: playerGarrison,
  });

  // 2. Three AI Houses in outer quadrants (>= 7 tiles from (11, 11))
  const aiPlacements: {
    factionId: FactionId;
    box: [number, number, number, number];
    outpostBox: [number, number, number, number];
    hasSecondVillage: boolean;
  }[] = [
    {
      factionId: 'faction_vane',
      box: [2, 6, 2, 6],
      outpostBox: [2, 8, 7, 10],
      hasSecondVillage: true,
    },
    {
      factionId: 'faction_mirelle',
      box: [17, 21, 2, 6],
      outpostBox: [16, 21, 7, 10],
      hasSecondVillage: false,
    },
    {
      factionId: 'faction_thorne',
      box: [16, 21, 17, 21],
      outpostBox: [12, 16, 18, 22],
      hasSecondVillage: true,
    },
  ];

  for (const ai of aiPlacements) {
    const capPos = findAvailableTileInBox(
      tiles,
      reachable,
      ai.box[0],
      ai.box[1],
      ai.box[2],
      ai.box[3],
      7,
      18,
      reserved,
      rngState
    );
    rngState = capPos.nextState;

    const b = createEmptyBuildingState();
    b.headquarters = 3;
    b.timberCamp = 3;
    b.clayPit = 3;
    b.ironMine = 3;
    b.warehouse = 2;
    b.farm = 3;
    b.barracks = 2;
    b.smithy = 1;
    b.wall = ai.factionId === 'faction_mirelle' ? 3 : 1;
    b.market = ai.factionId === 'faction_mirelle' ? 2 : 1;

    const g = createEmptyGarrison();
    g.spearman = ai.factionId === 'faction_vane' ? 16 : 12;
    g.swordsman = 6;
    g.axeman = ai.factionId === 'faction_vane' ? 8 : 2;
    g.scout = 3;

    addVillage(ai.factionId, AI_VILLAGE_NAMES[ai.factionId][0], capPos.x, capPos.y, true, {
      resources: { wood: 480, clay: 450, iron: 420 },
      buildings: b,
      garrison: g,
      policy:
        ai.factionId === 'faction_mirelle'
          ? 'extraction'
          : ai.factionId === 'faction_vane'
          ? 'muster'
          : 'balanced',
    });

    if (ai.hasSecondVillage) {
      const outPos = findAvailableTileInBox(
        tiles,
        reachable,
        ai.outpostBox[0],
        ai.outpostBox[1],
        ai.outpostBox[2],
        ai.outpostBox[3],
        7,
        18,
        reserved,
        rngState
      );
      rngState = outPos.nextState;
      const ob = createEmptyBuildingState();
      ob.headquarters = 2;
      ob.timberCamp = 2;
      ob.clayPit = 2;
      ob.ironMine = 2;
      ob.farm = 2;
      ob.barracks = 1;
      const og = createEmptyGarrison();
      og.spearman = 8;
      addVillage(ai.factionId, AI_VILLAGE_NAMES[ai.factionId][1], outPos.x, outPos.y, false, {
        resources: { wood: 260, clay: 250, iron: 220 },
        buildings: ob,
        garrison: og,
      });
    }
  }

  // 3. 7 Barbarian Strongholds scattered across map
  const barbZones: [number, number, number, number][] = [
    [7, 10, 4, 8],
    [13, 17, 4, 8],
    [4, 8, 12, 16],
    [15, 20, 11, 15],
    [5, 10, 17, 21],
    [10, 14, 1, 5],
    [11, 15, 18, 22],
  ];

  for (let i = 0; i < barbZones.length; i++) {
    const [x0, x1, y0, y1] = barbZones[i];
    const pos = findAvailableTileInBox(
      tiles,
      reachable,
      x0,
      x1,
      y0,
      y1,
      3.5,
      16,
      reserved,
      rngState
    );
    rngState = pos.nextState;

    const bb = createEmptyBuildingState();
    bb.headquarters = 2;
    bb.timberCamp = 2;
    bb.clayPit = 2;
    bb.ironMine = 2;
    bb.farm = 2;
    bb.barracks = 1;
    bb.wall = i % 2 === 0 ? 1 : 2;

    const bg = createEmptyGarrison();
    bg.spearman = 7 + (i % 4) * 2;
    bg.swordsman = 2 + (i % 3);

    addVillage('faction_barbarian', AI_VILLAGE_NAMES.faction_barbarian[i], pos.x, pos.y, false, {
      resources: { wood: 360 + i * 35, clay: 340 + i * 30, iron: 310 + i * 25 },
      buildings: bb,
      garrison: bg,
    });
  }

  // 4. 6 Ancient Ruins (1 guaranteed within distance 3..5 of (11,11))
  const ruinConfigs: { kind: ExpeditionSite['kind']; relicId?: RelicId }[] = [
    { kind: 'relic', relicId: RELIC_IDS[0] }, // astrolabe_of_dawn near player!
    { kind: 'vault' },
    { kind: 'relic', relicId: RELIC_IDS[1] }, // banner_of_iron
    { kind: 'treatise' },
    { kind: 'ambush', relicId: RELIC_IDS[2] }, // sovereign_seal
    { kind: 'ambush', relicId: RELIC_IDS[3] }, // masons_codex
  ];

  // Ruin 0: guaranteed distance 3..5 from (11, 11)
  const nearRuinPos = findAvailableTileInBox(
    tiles,
    reachable,
    6,
    16,
    6,
    16,
    3,
    5,
    reserved,
    rngState
  );
  rngState = nearRuinPos.nextState;

  const ruinBoxes: [number, number, number, number][] = [
    [nearRuinPos.x, nearRuinPos.x, nearRuinPos.y, nearRuinPos.y],
    [3, 9, 8, 14],
    [14, 21, 7, 13],
    [7, 15, 2, 6],
    [3, 10, 15, 21],
    [13, 21, 15, 21],
  ];

  for (let i = 0; i < ruinConfigs.length; i++) {
    const [x0, x1, y0, y1] = ruinBoxes[i];
    const pos =
      i === 0
        ? nearRuinPos
        : findAvailableTileInBox(tiles, reachable, x0, x1, y0, y1, 3, 17, reserved, rngState);
    if (i > 0) rngState = pos.nextState;
    const idx = tileIndex(pos.x, pos.y);
    reserved.add(idx);
    const cfg = ruinConfigs[i];
    tiles[idx].terrain = 'ancient_ruins';
    tiles[idx].ruinSite = {
      id: `ruin_${i + 1}`,
      name: RUIN_NAMES[i],
      visited: false,
      visitedByFactionId: null,
      kind: cfg.kind,
      relicId: cfg.relicId,
    };
  }

  // Re-assert (12, 11) is clean passable non-ruin unoccupied tile for Turn-1 settling
  const t1211 = tiles[tileIndex(12, 11)];
  if (t1211.villageId === null && t1211.ruinSite === null) {
    t1211.terrain = 'plains';
  }

  const initialState: GameState = {
    version: 1,
    seed,
    rngState,
    tick: 0,
    status: 'playing',
    victoryReason: null,
    playerFactionId: 'faction_player',
    mapWidth: MAP_SIZE,
    mapHeight: MAP_SIZE,
    tiles,
    villages,
    factions,
    marches: [],
    reports: [],
    chronicle: [
      {
        id: 'chr_0',
        tick: 0,
        kind: 'founding',
        factionId: 'faction_player',
        x: 11,
        y: 11,
        text: 'The banner of Crownlands rises over Highwatch at (11, 11). Scouts await orders.',
      },
    ],
    exploredMemory: {},
    visibility: new Array(MAP_SIZE * MAP_SIZE).fill('unexplored'),
    stats: {
      battlesWon: 0,
      battlesLost: 0,
      villagesFounded: 0,
      villagesConquered: 0,
      ruinsExplored: 0,
      resourcesPlundered: 0,
      coinsMinted: 0,
      troopsTrained: 0,
    },
    nextEntitySeq: seq,
  };

  return recomputeVisibility(initialState);
}
