import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { soundEngine } from '../audio/soundEngine';
import {
  PREFS_KEY,
  StorageManager,
  createInitialGameState,
  deserializeSnapshot,
  dispatchCommand,
  getPlayerVillages,
  serializeSnapshot,
  stepTicks,
  type GameCommand,
  type GameEvent,
  type GameState,
  type SaveSlotMeta,
  type UserPreferences,
  type Village,
} from '../engine';
import {
  dispatchGameActionKey,
  type ActionContext,
  type ActiveModal,
  type ActiveView,
  type GameSpeed,
} from './actions';

export type ToastKind = 'info' | 'success' | 'warning' | 'error';

export interface ToastItem {
  id: string;
  kind: ToastKind;
  message: string;
  tick: number;
  /** Battle report this toast announces, enabling quick replay. */
  reportId?: string;
}

export interface GameStoreContextValue {
  gameState: GameState;
  speed: GameSpeed;
  activeView: ActiveView;
  selectedVillageId: string;
  selectedVillage: Village | undefined;
  playerVillages: Village[];
  selectedTile: { x: number; y: number } | null;
  activeModal: ActiveModal;
  toasts: ToastItem[];
  preferences: UserPreferences;
  slots: SaveSlotMeta[];
  announcement: string;
  unreadReportsCount: number;
  storageUsageBytes: number;
  executeCommand: (cmd: GameCommand) => { ok: boolean; error?: string };
  stepManual: (ticks?: number) => void;
  setSpeed: (speed: GameSpeed) => void;
  togglePause: () => void;
  setActiveView: (view: ActiveView) => void;
  setSelectedVillageId: (villageId: string) => void;
  setSelectedTile: (tile: { x: number; y: number } | null) => void;
  setActiveModal: (modal: ActiveModal) => void;
  cycleVillage: () => void;
  newCampaign: (seed?: string) => void;
  loadState: (nextState: GameState) => void;
  saveSlot: (name: string) => void;
  loadSlot: (slotId: string) => boolean;
  deleteSlot: (slotId: string) => void;
  exportJson: () => string;
  importJson: (raw: string) => { ok: boolean; error?: string };
  updatePreferences: (patch: Partial<UserPreferences>) => void;
  pushToast: (
    kind: ToastKind,
    message: string,
    tick?: number,
    reportId?: string
  ) => void;
  dismissToast: (id: string) => void;
  focusedReportId: string | null;
  openBattleReplay: (reportId: string) => void;
  clearFocusedReport: () => void;
  clearLocalData: () => void;
  restoreAutosave: () => boolean;
  quickSave: () => void;
}

const GameStoreContext = createContext<GameStoreContextValue | null>(null);

const DEFAULT_SEEDS = [
  'highwatch-dawn',
  'iron-crown',
  'verdant-march',
  'sovereign-gate',
  'obsidian-crest',
];

function generateCampaignSeed(): string {
  const idx = Math.floor(Math.random() * DEFAULT_SEEDS.length);
  const num = Math.floor(100 + Math.random() * 900);
  return `${DEFAULT_SEEDS[idx]}-${num}`;
}

function readSeedFromHash(): string | null {
  if (typeof window === 'undefined') return null;
  const hash = window.location.hash;
  if (!hash) return null;
  const match = hash.match(/^#seed=([^&]+)$/) ?? hash.match(/seed=([^&]+)/);
  if (!match || !match[1]) return null;
  try {
    const decoded = decodeURIComponent(match[1]).trim();
    return decoded.length > 0 ? decoded : null;
  } catch {
    return null;
  }
}

function syncSeedToHash(seed: string): void {
  if (typeof window === 'undefined') return;
  const targetHash = `#seed=${encodeURIComponent(seed)}`;
  if (window.location.hash === targetHash) return;
  try {
    window.history.replaceState(null, '', targetHash);
  } catch {
    // ignore in restricted environments
  }
}

function loadInitialPreferences(): UserPreferences {
  const loaded = StorageManager.loadPreferences();
  try {
    const hasStoredPrefs =
      typeof window !== 'undefined' &&
      window.localStorage?.getItem(PREFS_KEY) !== null;
    if (
      !hasStoredPrefs &&
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return { ...loaded, stillMode: true };
    }
  } catch {
    // ignore
  }
  return loaded;
}

function createInitialSession(): {
  state: GameState;
  hasUnsavedSeedOverride: boolean;
} {
  const urlSeed = readSeedFromHash();
  const autosave = StorageManager.loadAutosave();

  if (urlSeed) {
    if (autosave && autosave.seed === urlSeed && autosave.tick > 0) {
      return { state: autosave, hasUnsavedSeedOverride: false };
    }
    return {
      state: createInitialGameState(urlSeed),
      hasUnsavedSeedOverride: autosave !== null,
    };
  }

  if (autosave) {
    syncSeedToHash(autosave.seed);
    return { state: autosave, hasUnsavedSeedOverride: false };
  }

  const generated = generateCampaignSeed();
  const fresh = createInitialGameState(generated);
  syncSeedToHash(fresh.seed);
  return { state: fresh, hasUnsavedSeedOverride: false };
}

export function GameProvider({ children }: { children: React.ReactNode }) {
  const initialSessionRef = useRef<{
    state: GameState;
    hasUnsavedSeedOverride: boolean;
  } | null>(null);
  if (initialSessionRef.current === null) {
    initialSessionRef.current = createInitialSession();
  }

  const [gameState, setGameState] = useState<GameState>(
    initialSessionRef.current.state
  );
  const [speed, setSpeedState] = useState<GameSpeed>(0);
  const [activeView, setActiveViewState] = useState<ActiveView>('map');
  const [selectedVillageId, setSelectedVillageIdState] = useState<string>(() => {
    const villages = getPlayerVillages(initialSessionRef.current!.state);
    return villages[0]?.id ?? '';
  });
  const [selectedTile, setSelectedTileState] = useState<{
    x: number;
    y: number;
  } | null>(() => {
    const villages = getPlayerVillages(initialSessionRef.current!.state);
    return villages[0] ? { x: villages[0].x, y: villages[0].y } : null;
  });
  const [activeModal, setActiveModal] = useState<ActiveModal>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [focusedReportId, setFocusedReportId] = useState<string | null>(null);
  const [preferences, setPreferences] = useState<UserPreferences>(
    loadInitialPreferences
  );
  const [slots, setSlots] = useState<SaveSlotMeta[]>(() =>
    StorageManager.listSlots()
  );
  const [announcement, setAnnouncement] = useState<string>('');
  const [storageUsageBytes, setStorageUsageBytes] = useState<number>(() =>
    StorageManager.estimateUsageBytes()
  );

  const stateRef = useRef<GameState>(gameState);
  stateRef.current = gameState;

  const dirtyRef = useRef<boolean>(false);
  const hasPersistedOnceRef = useRef<boolean>(false);
  const quotaWarnedRef = useRef<boolean>(false);
  const toastSeqRef = useRef<number>(1);
  const lastNonZeroSpeedRef = useRef<GameSpeed>(1);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (kind: ToastKind, message: string, tick?: number, reportId?: string) => {
      const id = `toast_${toastSeqRef.current++}`;
      const cleanMessage = message.replace(/[\u2014\u2013]/g, '-');
      const item: ToastItem = {
        id,
        kind,
        message: cleanMessage,
        tick: tick ?? stateRef.current.tick,
        ...(reportId ? { reportId } : null),
      };
      setToasts((prev) => [item, ...prev].slice(0, 5));
      if (typeof window !== 'undefined') {
        window.setTimeout(() => {
          setToasts((prev) => prev.filter((t) => t.id !== id));
        }, reportId ? 7000 : 4200);
      }
    },
    []
  );

  const requestPersistentStorageOnce = useCallback(() => {
    if (hasPersistedOnceRef.current) return;
    hasPersistedOnceRef.current = true;
    try {
      if (
        typeof navigator !== 'undefined' &&
        navigator.storage &&
        typeof navigator.storage.persist === 'function'
      ) {
        void navigator.storage.persist();
      }
    } catch {
      // ignore
    }
  }, []);

  const flushAutosave = useCallback(
    (stateToSave: GameState) => {
      const ok = StorageManager.saveAutosave(stateToSave);
      setStorageUsageBytes(StorageManager.estimateUsageBytes());
      if (ok) {
        dirtyRef.current = false;
        requestPersistentStorageOnce();
      } else if (!quotaWarnedRef.current) {
        quotaWarnedRef.current = true;
        pushToast(
          'warning',
          'Browser storage quota reached. Export JSON backup to avoid losing progress.'
        );
      }
    },
    [pushToast, requestPersistentStorageOnce]
  );

  // Sync audio & still mode preferences to DOM/soundEngine
  useEffect(() => {
    soundEngine.setMuted(preferences.muted);
    soundEngine.setSfxVolume(preferences.sfxVolume);
    soundEngine.setAmbienceEnabled(preferences.ambience);
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.stillMode = preferences.stillMode
        ? 'true'
        : 'false';
    }
    StorageManager.savePreferences(preferences);
    setStorageUsageBytes(StorageManager.estimateUsageBytes());
  }, [preferences]);

  const updatePreferences = useCallback((patch: Partial<UserPreferences>) => {
    setPreferences((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleEvents = useCallback(
    (events: GameEvent[]) => {
      if (events.length === 0) return;
      const battleReportIdFor = (ev: GameEvent): string | undefined => {
        const reports = stateRef.current.reports;
        for (let i = reports.length - 1; i >= 0; i--) {
          const r = reports[i];
          if (r.tick < ev.tick) break;
          if (
            r.kind === 'battle' &&
            r.tick === ev.tick &&
            (ev.x === undefined || r.targetX === ev.x) &&
            (ev.y === undefined || r.targetY === ev.y)
          ) {
            return r.id;
          }
        }
        return undefined;
      };
      for (const ev of events) {
        switch (ev.type) {
          case 'build_complete':
            soundEngine.play('build');
            pushToast('success', ev.message, ev.tick);
            setAnnouncement(ev.message);
            break;
          case 'train_complete':
            soundEngine.play('recruit');
            pushToast('info', ev.message, ev.tick);
            break;
          case 'research_complete':
            soundEngine.play('discovery');
            pushToast('success', ev.message, ev.tick);
            setAnnouncement(ev.message);
            break;
          case 'battle':
            soundEngine.play('battle');
            pushToast('warning', ev.message, ev.tick, battleReportIdFor(ev));
            setAnnouncement(ev.message);
            break;
          case 'espionage':
            soundEngine.play('discovery');
            pushToast('info', ev.message, ev.tick);
            break;
          case 'ruin':
            soundEngine.play('discovery');
            pushToast('success', ev.message, ev.tick);
            setAnnouncement(ev.message);
            break;
          case 'conquered':
            soundEngine.play('conquest');
            pushToast('success', ev.message, ev.tick, battleReportIdFor(ev));
            setAnnouncement(ev.message);
            break;
          case 'settled':
          case 'victory':
            soundEngine.play('conquest');
            pushToast('success', ev.message, ev.tick);
            setAnnouncement(ev.message);
            break;
          case 'defeat':
            soundEngine.play('error');
            pushToast('error', ev.message, ev.tick);
            setAnnouncement(ev.message);
            break;
          case 'trade':
            soundEngine.play('click');
            pushToast('info', ev.message, ev.tick);
            break;
          case 'marched':
          case 'info':
            pushToast('info', ev.message, ev.tick);
            break;
        }
      }
    },
    [pushToast]
  );

  // Keep selectedVillageId valid if villages change (conquest or founding)
  const playerVillages = useMemo(
    () => getPlayerVillages(gameState),
    [gameState]
  );

  useEffect(() => {
    if (playerVillages.length === 0) return;
    const exists = playerVillages.some((v) => v.id === selectedVillageId);
    if (!exists) {
      setSelectedVillageIdState(playerVillages[0].id);
    }
  }, [playerVillages, selectedVillageId]);

  const selectedVillage = useMemo(
    () => playerVillages.find((v) => v.id === selectedVillageId) ?? playerVillages[0],
    [playerVillages, selectedVillageId]
  );

  const setSelectedVillageId = useCallback((villageId: string) => {
    setSelectedVillageIdState(villageId);
    const v = stateRef.current.villages[villageId];
    if (v) {
      setSelectedTileState({ x: v.x, y: v.y });
    }
    soundEngine.play('click');
  }, []);

  const setSelectedTile = useCallback(
    (tile: { x: number; y: number } | null) => {
      setSelectedTileState(tile);
      if (tile) {
        const t =
          stateRef.current.tiles[tile.y * stateRef.current.mapWidth + tile.x];
        if (t?.villageId) {
          const v = stateRef.current.villages[t.villageId];
          if (v && v.ownerId === stateRef.current.playerFactionId) {
            setSelectedVillageIdState(v.id);
          }
        }
      }
    },
    []
  );

  const setActiveView = useCallback((view: ActiveView) => {
    setActiveViewState(view);
    soundEngine.play('click');
  }, []);

  const openBattleReplay = useCallback((reportId: string) => {
    setFocusedReportId(reportId);
    setActiveModal(null);
    setActiveViewState('reports');
    soundEngine.play('click');
  }, []);

  const clearFocusedReport = useCallback(() => {
    setFocusedReportId(null);
  }, []);

  const setSpeed = useCallback((nextSpeed: GameSpeed) => {
    if (nextSpeed > 0) {
      lastNonZeroSpeedRef.current = nextSpeed;
    }
    setSpeedState(nextSpeed);
    soundEngine.play('click');
    setAnnouncement(nextSpeed === 0 ? 'Simulation paused.' : `Speed ${nextSpeed}x.`);
  }, []);

  const togglePause = useCallback(() => {
    setSpeedState((prev) => {
      const next = prev === 0 ? lastNonZeroSpeedRef.current : 0;
      setAnnouncement(next === 0 ? 'Simulation paused.' : `Speed ${next}x.`);
      return next;
    });
    soundEngine.play('click');
  }, []);

  const executeCommand = useCallback(
    (cmd: GameCommand): { ok: boolean; error?: string } => {
      const result = dispatchCommand(stateRef.current, cmd);
      if (!result.ok) {
        soundEngine.play('error');
        pushToast('error', result.error ?? 'Command rejected.');
        return { ok: false, error: result.error };
      }

      dirtyRef.current = true;
      stateRef.current = result.state;
      setGameState(result.state);

      switch (cmd.type) {
        case 'QUEUE_BUILDING':
          soundEngine.play('build');
          break;
        case 'TRAIN_UNITS':
        case 'MINT_COIN':
          soundEngine.play('recruit');
          break;
        case 'DISPATCH_MARCH':
          soundEngine.play('march');
          break;
        default:
          soundEngine.play('click');
          break;
      }

      handleEvents(result.events);
      return { ok: true };
    },
    [handleEvents, pushToast]
  );

  const stepManual = useCallback(
    (ticks = 10) => {
      const result = stepTicks(stateRef.current, ticks);
      if (result.state !== stateRef.current) {
        dirtyRef.current = true;
        stateRef.current = result.state;
        setGameState(result.state);
        handleEvents(result.events);
        if (result.state.status === 'won' || result.state.status === 'lost') {
          setSpeedState(0);
        }
      }
      soundEngine.play('click');
    },
    [handleEvents]
  );

  // Simulation interval loop
  useEffect(() => {
    if (speed === 0) return;
    if (gameState.status === 'won' || gameState.status === 'lost') {
      setSpeedState(0);
      return;
    }
    const intervalMs = Math.max(80, Math.round(1000 / speed));
    const timer = window.setInterval(() => {
      const cur = stateRef.current;
      if (cur.status === 'won' || cur.status === 'lost') {
        setSpeedState(0);
        return;
      }
      const res = stepTicks(cur, 1);
      dirtyRef.current = true;
      stateRef.current = res.state;
      setGameState(res.state);
      handleEvents(res.events);
      if (res.state.status === 'won' || res.state.status === 'lost') {
        setSpeedState(0);
      }
    }, intervalMs);

    return () => window.clearInterval(timer);
  }, [speed, gameState.status, handleEvents]);

  // Debounced autosave when state becomes dirty
  useEffect(() => {
    if (!dirtyRef.current) return;
    const timer = window.setTimeout(() => {
      if (dirtyRef.current) {
        flushAutosave(stateRef.current);
      }
    }, 550);
    return () => window.clearTimeout(timer);
  }, [gameState, flushAutosave]);

  // Visibility pause + autosave flush, and pagehide flush
  useEffect(() => {
    if (typeof document === 'undefined' || typeof window === 'undefined') return;

    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        setSpeedState((prev) => (prev > 0 ? 0 : prev));
        if (dirtyRef.current) {
          flushAutosave(stateRef.current);
        }
      }
    };

    const handlePageHide = () => {
      if (dirtyRef.current) {
        flushAutosave(stateRef.current);
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [flushAutosave]);

  const cycleVillage = useCallback(() => {
    const list = getPlayerVillages(stateRef.current);
    if (list.length === 0) return;
    const idx = list.findIndex((v) => v.id === selectedVillageId);
    const next = list[(idx + 1) % list.length];
    setSelectedVillageIdState(next.id);
    setSelectedTileState({ x: next.x, y: next.y });
    soundEngine.play('click');
    setAnnouncement(`Focused village ${next.name}.`);
  }, [selectedVillageId]);

  const loadState = useCallback((nextState: GameState) => {
    stateRef.current = nextState;
    setGameState(nextState);
    setSpeedState(0);
    syncSeedToHash(nextState.seed);
    const villages = getPlayerVillages(nextState);
    setSelectedVillageIdState(villages[0]?.id ?? '');
    setSelectedTileState(
      villages[0] ? { x: villages[0].x, y: villages[0].y } : null
    );
  }, []);

  const newCampaign = useCallback(
    (seedInput?: string) => {
      const seed = seedInput?.trim() || generateCampaignSeed();
      const fresh = createInitialGameState(seed);
      loadState(fresh);
      dirtyRef.current = true;
      flushAutosave(fresh);
      setActiveModal(null);
      setActiveViewState('map');
      soundEngine.play('discovery');
      pushToast('success', `Started new campaign: ${fresh.seed}`, 0);
      setAnnouncement(`New campaign ${fresh.seed} initialized.`);
    },
    [flushAutosave, loadState, pushToast]
  );

  const saveSlot = useCallback(
    (name: string) => {
      const updated = StorageManager.saveSlot(name, stateRef.current);
      setSlots(updated);
      flushAutosave(stateRef.current);
      soundEngine.play('build');
      pushToast('success', `Saved slot: ${name.trim() || stateRef.current.seed}`);
    },
    [flushAutosave, pushToast]
  );

  const loadSlot = useCallback(
    (slotId: string): boolean => {
      const slot = StorageManager.listSlots().find((s) => s.id === slotId);
      if (!slot) {
        soundEngine.play('error');
        pushToast('error', 'Save slot could not be found.');
        return false;
      }
      try {
        const parsed = deserializeSnapshot(slot.snapshot);
        loadState(parsed);
        dirtyRef.current = true;
        flushAutosave(parsed);
        setActiveModal(null);
        soundEngine.play('discovery');
        pushToast('success', `Loaded slot: ${slot.name}`, parsed.tick);
        return true;
      } catch (err) {
        soundEngine.play('error');
        pushToast(
          'error',
          err instanceof Error ? err.message : 'Failed to parse save slot.'
        );
        return false;
      }
    },
    [flushAutosave, loadState, pushToast]
  );

  const deleteSlot = useCallback(
    (slotId: string) => {
      const updated = StorageManager.deleteSlot(slotId);
      setSlots(updated);
      setStorageUsageBytes(StorageManager.estimateUsageBytes());
      soundEngine.play('click');
      pushToast('info', 'Save slot deleted.');
    },
    [pushToast]
  );

  const exportJson = useCallback((): string => {
    const json = serializeSnapshot(stateRef.current);
    soundEngine.play('click');
    return json;
  }, []);

  const importJson = useCallback(
    (raw: string): { ok: boolean; error?: string } => {
      try {
        const parsed = deserializeSnapshot(raw);
        loadState(parsed);
        dirtyRef.current = true;
        flushAutosave(parsed);
        setActiveModal(null);
        soundEngine.play('discovery');
        pushToast(
          'success',
          `Imported campaign ${parsed.seed} (Tick ${parsed.tick}).`,
          parsed.tick
        );
        return { ok: true };
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Invalid save snapshot file.';
        soundEngine.play('error');
        pushToast('error', msg);
        return { ok: false, error: msg };
      }
    },
    [flushAutosave, loadState, pushToast]
  );

  const restoreAutosave = useCallback((): boolean => {
    const saved = StorageManager.loadAutosave();
    if (!saved) {
      soundEngine.play('error');
      pushToast('error', 'No valid autosave snapshot available.');
      return false;
    }
    loadState(saved);
    dirtyRef.current = false;
    setActiveModal(null);
    soundEngine.play('discovery');
    pushToast('success', `Restored autosave (Tick ${saved.tick}).`, saved.tick);
    return true;
  }, [loadState, pushToast]);

  const clearLocalData = useCallback(() => {
    StorageManager.clearAutosave();
    for (const s of StorageManager.listSlots()) {
      StorageManager.deleteSlot(s.id);
    }
    setSlots([]);
    setStorageUsageBytes(StorageManager.estimateUsageBytes());
    soundEngine.play('click');
    pushToast('info', 'Cleared local autosave and save slots.');
  }, [pushToast]);

  const quickSave = useCallback(() => {
    flushAutosave(stateRef.current);
    soundEngine.play('click');
    pushToast('success', `Quick saved at Tick ${stateRef.current.tick}.`);
  }, [flushAutosave, pushToast]);

  const closeModalOrClearSelection = useCallback(() => {
    if (activeModal !== null) {
      setActiveModal(null);
      soundEngine.play('click');
    } else if (selectedTile !== null) {
      setSelectedTileState(null);
      soundEngine.play('click');
    }
  }, [activeModal, selectedTile]);

  const toggleShortcutsModal = useCallback(() => {
    setActiveModal((prev) => (prev === 'shortcuts' ? null : 'shortcuts'));
    soundEngine.play('click');
  }, []);

  // Global Keyboard Shortcut Listener via GAME_ACTIONS
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const ctx: ActionContext = {
        speed,
        activeView,
        activeModal,
        hasSelectedTile: selectedTile !== null,
        villageCount: playerVillages.length,
        togglePause,
        setSpeed,
        setActiveView,
        cycleVillage,
        closeModalOrClearSelection,
        toggleShortcutsModal,
        quickSave,
      };
      dispatchGameActionKey(e, ctx);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    speed,
    activeView,
    activeModal,
    selectedTile,
    playerVillages.length,
    togglePause,
    setSpeed,
    setActiveView,
    cycleVillage,
    closeModalOrClearSelection,
    toggleShortcutsModal,
    quickSave,
  ]);

  const unreadReportsCount = useMemo(
    () => gameState.reports.reduce((acc, r) => (r.read ? acc : acc + 1), 0),
    [gameState.reports]
  );

  const value = useMemo<GameStoreContextValue>(
    () => ({
      gameState,
      speed,
      activeView,
      selectedVillageId,
      selectedVillage,
      playerVillages,
      selectedTile,
      activeModal,
      toasts,
      preferences,
      slots,
      announcement,
      unreadReportsCount,
      storageUsageBytes,
      executeCommand,
      stepManual,
      setSpeed,
      togglePause,
      setActiveView,
      setSelectedVillageId,
      setSelectedTile,
      setActiveModal,
      cycleVillage,
      newCampaign,
      loadState,
      saveSlot,
      loadSlot,
      deleteSlot,
      exportJson,
      importJson,
      updatePreferences,
      pushToast,
      dismissToast,
      focusedReportId,
      openBattleReplay,
      clearFocusedReport,
      clearLocalData,
      restoreAutosave,
      quickSave,
    }),
    [
      gameState,
      speed,
      activeView,
      selectedVillageId,
      selectedVillage,
      playerVillages,
      selectedTile,
      activeModal,
      toasts,
      preferences,
      slots,
      announcement,
      unreadReportsCount,
      storageUsageBytes,
      executeCommand,
      stepManual,
      setSpeed,
      togglePause,
      setActiveView,
      setSelectedVillageId,
      setSelectedTile,
      cycleVillage,
      newCampaign,
      loadState,
      saveSlot,
      loadSlot,
      deleteSlot,
      exportJson,
      importJson,
      updatePreferences,
      pushToast,
      dismissToast,
      focusedReportId,
      openBattleReplay,
      clearFocusedReport,
      clearLocalData,
      restoreAutosave,
      quickSave,
    ]
  );

  return (
    <GameStoreContext.Provider value={value}>
      {children}
    </GameStoreContext.Provider>
  );
}

export function useGameStore(): GameStoreContextValue {
  const ctx = useContext(GameStoreContext);
  if (!ctx) {
    throw new Error('useGameStore must be used inside a GameProvider.');
  }
  return ctx;
}
