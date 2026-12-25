import { BUILDING_IDS, FACILITY_IDS, MAP_SIZE, UNIT_IDS } from './constants';
import type { GameState } from './types';

export const SNAPSHOT_VERSION = 1 as const;
export const AUTOSAVE_KEY = 'bestgame:autosave:v1';
export const SLOTS_KEY = 'bestgame:slots:v1';
export const PREFS_KEY = 'bestgame:prefs:v1';

export interface SnapshotEnvelope {
  v: typeof SNAPSHOT_VERSION;
  savedAt: number;
  data: GameState;
}

export interface SaveSlotMeta {
  id: string;
  name: string;
  savedAt: number;
  seed: string;
  tick: number;
  villageCount: number;
  snapshot: string;
}

export interface UserPreferences {
  muted: boolean;
  sfxVolume: number;
  ambience: boolean;
  stillMode: boolean;
  showVisionOverlay: boolean;
}

export const DEFAULT_PREFERENCES: UserPreferences = {
  muted: false,
  sfxVolume: 0.6,
  ambience: false,
  stillMode: false,
  showVisionOverlay: true,
};

export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

export function serializeSnapshot(state: GameState, now: number = Date.now()): string {
  const envelope: SnapshotEnvelope = {
    v: SNAPSHOT_VERSION,
    savedAt: now,
    data: state,
  };
  return JSON.stringify(envelope);
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export function deserializeSnapshot(raw: string): GameState {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new SnapshotError('Invalid JSON format in save snapshot.');
  }

  if (!isObject(parsed)) {
    throw new SnapshotError('Snapshot root must be a JSON object.');
  }

  if (parsed.v !== SNAPSHOT_VERSION) {
    throw new SnapshotError(
      `Unsupported snapshot version: ${String(parsed.v)} (expected ${SNAPSHOT_VERSION}).`
    );
  }

  if (typeof parsed.savedAt !== 'number' || !Number.isFinite(parsed.savedAt)) {
    throw new SnapshotError('Snapshot missing valid savedAt timestamp.');
  }

  const data = parsed.data;
  if (!isObject(data)) {
    throw new SnapshotError('Snapshot missing GameState data payload.');
  }

  if (data.version !== 1) {
    throw new SnapshotError(`Invalid GameState version: ${String(data.version)}.`);
  }
  if (typeof data.seed !== 'string' || data.seed.length === 0) {
    throw new SnapshotError('Invalid or missing world seed in GameState.');
  }
  if (typeof data.rngState !== 'number' || !Number.isFinite(data.rngState)) {
    throw new SnapshotError('Invalid rngState in GameState.');
  }
  if (typeof data.tick !== 'number' || data.tick < 0 || !Number.isFinite(data.tick)) {
    throw new SnapshotError('Invalid tick counter in GameState.');
  }
  if (
    data.status !== 'playing' &&
    data.status !== 'won' &&
    data.status !== 'lost' &&
    data.status !== 'endless'
  ) {
    throw new SnapshotError(`Invalid campaign status: ${String(data.status)}.`);
  }
  if (
    typeof data.nextEntitySeq !== 'number' ||
    !Number.isFinite(data.nextEntitySeq) ||
    !Number.isInteger(data.nextEntitySeq) ||
    data.nextEntitySeq < 0
  ) {
    throw new SnapshotError('Invalid nextEntitySeq in GameState.');
  }
  if (data.mapWidth !== MAP_SIZE || data.mapHeight !== MAP_SIZE) {
    throw new SnapshotError(
      `Invalid map dimensions: ${String(data.mapWidth)}x${String(data.mapHeight)} (expected ${MAP_SIZE}x${MAP_SIZE}).`
    );
  }
  if (!Array.isArray(data.tiles) || data.tiles.length !== MAP_SIZE * MAP_SIZE) {
    throw new SnapshotError('Invalid tiles array length in GameState.');
  }

  for (let i = 0; i < data.tiles.length; i++) {
    const t = data.tiles[i];
    if (
      !isObject(t) ||
      typeof t.x !== 'number' ||
      typeof t.y !== 'number' ||
      t.x < 0 ||
      t.x >= MAP_SIZE ||
      t.y < 0 ||
      t.y >= MAP_SIZE
    ) {
      throw new SnapshotError(`Tile ${i} has out-of-bounds or invalid coordinates.`);
    }
  }

  if (!isObject(data.villages) || !isObject(data.factions)) {
    throw new SnapshotError('Snapshot missing villages or factions map.');
  }
  if (typeof data.playerFactionId !== 'string' || !isObject(data.factions[data.playerFactionId])) {
    throw new SnapshotError('Invalid or missing playerFactionId in factions map.');
  }
  for (const [vId, v] of Object.entries(data.villages)) {
    if (
      !isObject(v) ||
      typeof v.x !== 'number' ||
      typeof v.y !== 'number' ||
      !Number.isInteger(v.x) ||
      !Number.isInteger(v.y) ||
      v.x < 0 ||
      v.x >= MAP_SIZE ||
      v.y < 0 ||
      v.y >= MAP_SIZE
    ) {
      throw new SnapshotError(`Village ${vId} has out-of-bounds coordinates.`);
    }
    if (!isObject(v.resources)) {
      throw new SnapshotError(`Village ${vId} missing resources object.`);
    }
    for (const r of ['wood', 'clay', 'iron'] as const) {
      const val = v.resources[r];
      if (typeof val !== 'number' || !Number.isFinite(val) || val < 0) {
        throw new SnapshotError(`Village ${vId} has invalid ${r} resource value.`);
      }
    }
    if (
      typeof v.loyalty !== 'number' ||
      !Number.isFinite(v.loyalty) ||
      v.loyalty < 0 ||
      v.loyalty > 100
    ) {
      throw new SnapshotError(`Village ${vId} has invalid loyalty value.`);
    }
    if (!isObject(v.buildings)) {
      throw new SnapshotError(`Village ${vId} missing buildings object.`);
    }
    for (const bId of BUILDING_IDS) {
      const lv = v.buildings[bId];
      if (typeof lv !== 'number' || !Number.isFinite(lv) || !Number.isInteger(lv) || lv < 0) {
        throw new SnapshotError(`Village ${vId} has invalid building level for ${bId}.`);
      }
    }
    if (!isObject(v.garrison)) {
      throw new SnapshotError(`Village ${vId} missing garrison object.`);
    }
    for (const uId of UNIT_IDS) {
      const cnt = v.garrison[uId];
      if (typeof cnt !== 'number' || !Number.isFinite(cnt) || !Number.isInteger(cnt) || cnt < 0) {
        throw new SnapshotError(`Village ${vId} has invalid garrison count for ${uId}.`);
      }
    }
    if (!Array.isArray(v.buildQueue)) {
      throw new SnapshotError(`Village ${vId} missing buildQueue array.`);
    }
    if (!isObject(v.trainQueues)) {
      throw new SnapshotError(`Village ${vId} missing trainQueues object.`);
    }
    for (const fId of FACILITY_IDS) {
      if (!Array.isArray(v.trainQueues[fId])) {
        throw new SnapshotError(`Village ${vId} missing trainQueues.${fId} array.`);
      }
    }
  }

  if (!Array.isArray(data.visibility) || data.visibility.length !== MAP_SIZE * MAP_SIZE) {
    throw new SnapshotError('Invalid visibility array length in GameState.');
  }
  if (!Array.isArray(data.marches) || !Array.isArray(data.reports) || !Array.isArray(data.chronicle)) {
    throw new SnapshotError('Snapshot missing marches, reports, or chronicle arrays.');
  }
  if (!isObject(data.exploredMemory) || !isObject(data.stats)) {
    throw new SnapshotError('Snapshot missing exploredMemory or stats.');
  }

  return data as unknown as GameState;
}

function getStorage(): Storage | null {
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis) {
      return globalThis.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export const StorageManager = {
  saveAutosave(state: GameState, now: number = Date.now()): boolean {
    const store = getStorage();
    if (!store) return false;
    try {
      store.setItem(AUTOSAVE_KEY, serializeSnapshot(state, now));
      return true;
    } catch {
      return false;
    }
  },

  loadAutosave(): GameState | null {
    const store = getStorage();
    if (!store) return null;
    try {
      const raw = store.getItem(AUTOSAVE_KEY);
      if (!raw) return null;
      return deserializeSnapshot(raw);
    } catch {
      return null;
    }
  },

  clearAutosave(): void {
    const store = getStorage();
    if (!store) return;
    try {
      store.removeItem(AUTOSAVE_KEY);
    } catch {
      // ignore
    }
  },

  listSlots(): SaveSlotMeta[] {
    const store = getStorage();
    if (!store) return [];
    try {
      const raw = store.getItem(SLOTS_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as SaveSlotMeta[]) : [];
    } catch {
      return [];
    }
  },

  saveSlot(name: string, state: GameState, now: number = Date.now()): SaveSlotMeta[] {
    const store = getStorage();
    const playerVillages = Object.values(state.villages).filter(
      (v) => v.ownerId === state.playerFactionId
    ).length;
    const slot: SaveSlotMeta = {
      id: `slot_${now}_${state.tick}`,
      name: name.trim() || `Campaign ${state.seed}`,
      savedAt: now,
      seed: state.seed,
      tick: state.tick,
      villageCount: playerVillages,
      snapshot: serializeSnapshot(state, now),
    };
    const existing = this.listSlots().filter((s) => s.id !== slot.id);
    const updated = [slot, ...existing].slice(0, 12);
    if (store) {
      try {
        store.setItem(SLOTS_KEY, JSON.stringify(updated));
      } catch {
        // ignore quota errors
      }
    }
    return updated;
  },

  deleteSlot(slotId: string): SaveSlotMeta[] {
    const store = getStorage();
    const updated = this.listSlots().filter((s) => s.id !== slotId);
    if (store) {
      try {
        store.setItem(SLOTS_KEY, JSON.stringify(updated));
      } catch {
        // ignore
      }
    }
    return updated;
  },

  loadPreferences(): UserPreferences {
    const store = getStorage();
    if (!store) return { ...DEFAULT_PREFERENCES };
    try {
      const raw = store.getItem(PREFS_KEY);
      if (!raw) return { ...DEFAULT_PREFERENCES };
      const parsed = JSON.parse(raw);
      return { ...DEFAULT_PREFERENCES, ...parsed };
    } catch {
      return { ...DEFAULT_PREFERENCES };
    }
  },

  savePreferences(prefs: UserPreferences): void {
    const store = getStorage();
    if (!store) return;
    try {
      store.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch {
      // ignore
    }
  },

  estimateUsageBytes(): number {
    const store = getStorage();
    if (!store) return 0;
    try {
      let total = 0;
      for (const key of [AUTOSAVE_KEY, SLOTS_KEY, PREFS_KEY]) {
        const val = store.getItem(key);
        if (val) total += val.length * 2;
      }
      return total;
    } catch {
      return 0;
    }
  },
};
