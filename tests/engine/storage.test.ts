import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { dispatchCommand, getPlayerVillages, stepTicks } from '../../src/engine/simulation';
import {
  DEFAULT_PREFERENCES,
  SNAPSHOT_VERSION,
  SnapshotError,
  StorageManager,
  deserializeSnapshot,
  serializeSnapshot,
} from '../../src/engine/storage';
import { createInitialGameState } from '../../src/engine/worldGen';

class MemoryStorage implements Storage {
  private map = new Map<string, string>();
  get length(): number {
    return this.map.size;
  }
  clear(): void {
    this.map.clear();
  }
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  key(index: number): string | null {
    return Array.from(this.map.keys())[index] ?? null;
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
}

describe('Snapshot Serialization & StorageManager', () => {
  const originalLocalStorageDesc = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');

  beforeEach(() => {
    const mockStore = new MemoryStorage();
    Object.defineProperty(globalThis, 'localStorage', {
      value: mockStore,
      configurable: true,
      writable: true,
    });
  });

  afterEach(() => {
    if (originalLocalStorageDesc) {
      Object.defineProperty(globalThis, 'localStorage', originalLocalStorageDesc);
    } else {
      delete (globalThis as Record<string, unknown>).localStorage;
    }
  });

  it('round-trips GameState cleanly through SnapshotEnvelope v1', () => {
    let state = createInitialGameState('storage-roundtrip-1');
    const cap = getPlayerVillages(state)[0];

    state = dispatchCommand(state, {
      type: 'QUEUE_BUILDING',
      villageId: cap.id,
      buildingId: 'timberCamp',
    }).state;
    state = dispatchCommand(state, {
      type: 'START_RESEARCH',
      villageId: cap.id,
      techId: 'cartography',
    }).state;
    state = stepTicks(state, 12).state;

    const raw = serializeSnapshot(state, 1735147753000);
    const parsedEnvelope = JSON.parse(raw);
    expect(parsedEnvelope.v).toBe(SNAPSHOT_VERSION);
    expect(parsedEnvelope.savedAt).toBe(1735147753000);

    const restored = deserializeSnapshot(raw);
    expect(restored).toEqual(state);
  });

  it('rejects malformed, wrong-version, missing-field, and out-of-bounds snapshots with SnapshotError', () => {
    const validRaw = serializeSnapshot(createInitialGameState('storage-err-2'), 1000);
    const validEnvelope = JSON.parse(validRaw);

    const badPayloads: [string, unknown][] = [
      ['invalid JSON', '{not-json'],
      ['array root', '[]'],
      ['wrong envelope version', { ...validEnvelope, v: 99 }],
      ['missing savedAt', { ...validEnvelope, savedAt: 'now' }],
      ['missing data payload', { v: 1, savedAt: 1000 }],
      ['wrong GameState version', { ...validEnvelope, data: { ...validEnvelope.data, version: 2 } }],
      ['empty seed', { ...validEnvelope, data: { ...validEnvelope.data, seed: '' } }],
      ['negative tick', { ...validEnvelope, data: { ...validEnvelope.data, tick: -5 } }],
      ['wrong mapWidth', { ...validEnvelope, data: { ...validEnvelope.data, mapWidth: 16 } }],
      ['short tiles array', { ...validEnvelope, data: { ...validEnvelope.data, tiles: [] } }],
      [
        'out-of-bounds tile coordinate',
        {
          ...validEnvelope,
          data: {
            ...validEnvelope.data,
            tiles: validEnvelope.data.tiles.map((t: Record<string, unknown>, i: number) =>
              i === 10 ? { ...t, x: 99 } : t
            ),
          },
        },
      ],
      [
        'out-of-bounds village coordinate',
        {
          ...validEnvelope,
          data: {
            ...validEnvelope.data,
            villages: {
              ...validEnvelope.data.villages,
              bad_vil: { x: -1, y: 5 },
            },
          },
        },
      ],
      ['missing visibility array', { ...validEnvelope, data: { ...validEnvelope.data, visibility: [] } }],
      ['missing marches array', { ...validEnvelope, data: { ...validEnvelope.data, marches: null } }],
    ];

    for (const [label, payload] of badPayloads) {
      const serialized = typeof payload === 'string' ? payload : JSON.stringify(payload);
      expect(() => deserializeSnapshot(serialized), `Expected SnapshotError for ${label}`).toThrow(
        SnapshotError
      );
    }
  });

  it('persists autosaves, named slots, preferences, and reports byte usage via StorageManager', () => {
    const state = stepTicks(createInitialGameState('storage-mgr-3'), 15).state;

    expect(StorageManager.loadAutosave()).toBeNull();
    expect(StorageManager.saveAutosave(state, 1000)).toBe(true);
    const loadedAuto = StorageManager.loadAutosave();
    expect(loadedAuto).toEqual(state);

    // Save slots
    let slots = StorageManager.saveSlot('First Hold', state, 2000);
    expect(slots).toHaveLength(1);
    expect(slots[0].name).toBe('First Hold');
    expect(slots[0].tick).toBe(15);
    expect(slots[0].villageCount).toBe(1);
    expect(deserializeSnapshot(slots[0].snapshot)).toEqual(state);

    slots = StorageManager.saveSlot('Second Hold', state, 3000);
    expect(StorageManager.listSlots()).toHaveLength(2);
    StorageManager.deleteSlot(slots[0].id);
    expect(StorageManager.listSlots()).toHaveLength(1);

    // Preferences
    expect(StorageManager.loadPreferences()).toEqual(DEFAULT_PREFERENCES);
    StorageManager.savePreferences({
      ...DEFAULT_PREFERENCES,
      muted: true,
      stillMode: true,
      sfxVolume: 0.25,
    });
    expect(StorageManager.loadPreferences()).toEqual({
      ...DEFAULT_PREFERENCES,
      muted: true,
      stillMode: true,
      sfxVolume: 0.25,
    });

    // Usage bytes > 0 and clearAutosave works
    expect(StorageManager.estimateUsageBytes()).toBeGreaterThan(0);
    StorageManager.clearAutosave();
    expect(StorageManager.loadAutosave()).toBeNull();
  });
});
