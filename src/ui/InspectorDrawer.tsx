import React, { useEffect, useMemo, useState } from 'react';
import {
  BUILDING_IDS,
  BUILDINGS,
  FACTION_PALETTE,
  TERRAIN_DEFS,
  UNIT_IDS,
  UNITS,
  canDispatchMission,
  getCaravanCapacity,
  getTileAt,
  type BuildingId,
  type MissionType,
  type Resources,
  type UnitId,
} from '../engine';
import { SpriteImage, factionColor, memorySprite, settlementSprite, terrainSprite } from '../sprites';
import { useGameStore } from '../state/useGameStore';
import {
  CloseIcon,
  RuinIcon,
  ScoutEyeIcon,
  SwordIcon,
} from './Icons';

interface InspectorDrawerProps {
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const ALL_MISSIONS: { id: MissionType; label: string }[] = [
  { id: 'scout', label: 'Scout' },
  { id: 'expedition', label: 'Expedition' },
  { id: 'settle', label: 'Settle' },
  { id: 'raid', label: 'Raid' },
  { id: 'attack', label: 'Attack' },
  { id: 'siege', label: 'Siege' },
  { id: 'conquer', label: 'Conquer' },
  { id: 'reinforce', label: 'Reinforce' },
  { id: 'caravan', label: 'Caravan' },
];

export function InspectorDrawer({
  mobileOpen,
  onCloseMobile,
}: InspectorDrawerProps) {
  const {
    gameState,
    selectedTile,
    selectedVillage,
    playerVillages,
    setSelectedVillageId,
    setActiveView,
    executeCommand,
  } = useGameStore();

  const [originVillageId, setOriginVillageId] = useState<string>(
    selectedVillage?.id ?? ''
  );
  const [mission, setMission] = useState<MissionType>('scout');
  const [units, setUnits] = useState<Partial<Record<UnitId, number>>>({});
  const [catapultTarget, setCatapultTarget] = useState<BuildingId>('wall');
  const [caravanResources, setCaravanResources] = useState<Resources>({
    wood: 100,
    clay: 100,
    iron: 100,
  });

  // Sync origin village to selectedVillage when it changes
  useEffect(() => {
    if (selectedVillage) {
      setOriginVillageId(selectedVillage.id);
    }
  }, [selectedVillage]);

  const originVillage = useMemo(
    () =>
      playerVillages.find((v) => v.id === originVillageId) ??
      selectedVillage ??
      playerVillages[0],
    [originVillageId, playerVillages, selectedVillage]
  );

  const tile = selectedTile
    ? getTileAt(gameState, selectedTile.x, selectedTile.y)
    : undefined;
  const vis = selectedTile
    ? gameState.visibility[selectedTile.y * gameState.mapWidth + selectedTile.x]
    : 'unexplored';
  const mem = selectedTile
    ? gameState.exploredMemory[`${selectedTile.x},${selectedTile.y}`]
    : undefined;
  const ruinVisited = vis === 'visible' ? !!tile?.ruinSite?.visited : !!mem?.ruinVisited;
  const remembered = vis === 'explored' && mem ? memorySprite(gameState, mem) : null;
  const targetVillage =
    vis === 'visible' && tile?.villageId
      ? gameState.villages[tile.villageId]
      : undefined;

  // Pick a context-aware default mission & clear unit selections when switching target tile
  useEffect(() => {
    if (!selectedTile || !tile) return;
    setUnits({});
    if (vis === 'unexplored') {
      setMission('scout');
      return;
    }
    if (tile.terrain === 'ancient_ruins' && tile.ruinSite && !ruinVisited) {
      setMission('expedition');
      return;
    }
    if (targetVillage) {
      if (targetVillage.ownerId === gameState.playerFactionId) {
        setMission('reinforce');
      } else {
        setMission('raid');
      }
      return;
    }
    if (vis === 'explored' && mem?.villageId && mem.ownerId) {
      setMission(
        mem.ownerId === gameState.playerFactionId ? 'reinforce' : 'raid'
      );
      return;
    }
    if (TERRAIN_DEFS[tile.terrain].settleable) {
      setMission('settle');
      return;
    }
    setMission('scout');
  }, [
    selectedTile?.x,
    selectedTile?.y,
    vis,
    tile?.terrain,
    ruinVisited,
    targetVillage?.id,
    targetVillage?.ownerId,
    mem?.villageId,
    mem?.ownerId,
    gameState.playerFactionId,
  ]);

  // If origin equals target, switch origin to another player village if available
  useEffect(() => {
    if (!selectedTile || !originVillage) return;
    if (
      originVillage.x === selectedTile.x &&
      originVillage.y === selectedTile.y &&
      playerVillages.length > 1
    ) {
      const alt = playerVillages.find((v) => v.id !== originVillage.id);
      if (alt) setOriginVillageId(alt.id);
    }
  }, [selectedTile, originVillage, playerVillages]);

  const dispatchValidation = useMemo(() => {
    if (!originVillage || !selectedTile) {
      return {
        ok: false,
        reason: 'Select a destination tile on the map.',
        travelTicks: 0,
        carryCapacity: 0,
      };
    }
    return canDispatchMission(gameState, {
      originVillageId: originVillage.id,
      targetX: selectedTile.x,
      targetY: selectedTile.y,
      mission,
      units,
      caravanResources,
    });
  }, [
    gameState,
    originVillage,
    selectedTile,
    mission,
    units,
    caravanResources,
  ]);

  const handleSetUnitCount = (uId: UnitId, nextVal: number) => {
    const avail = originVillage?.garrison[uId] ?? 0;
    const clamped = Math.max(0, Math.min(avail, Math.floor(nextVal || 0)));
    setUnits((prev) => ({ ...prev, [uId]: clamped }));
  };

  const handleFillCombatPreset = () => {
    if (!originVillage) return;
    const next: Partial<Record<UnitId, number>> = {};
    for (const uId of UNIT_IDS) {
      if (uId === 'settler') continue;
      if (mission === 'scout' && uId !== 'scout') continue;
      if (originVillage.garrison[uId] > 0) {
        next[uId] = originVillage.garrison[uId];
      }
    }
    setUnits(next);
  };

  const handleLaunchMarch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!originVillage || !selectedTile) return;
    const res = executeCommand({
      type: 'DISPATCH_MARCH',
      originVillageId: originVillage.id,
      targetX: selectedTile.x,
      targetY: selectedTile.y,
      mission,
      units,
      catapultTarget: (units.catapult ?? 0) > 0 ? catapultTarget : undefined,
      caravanResources: mission === 'caravan' ? caravanResources : undefined,
    });
    if (res.ok) {
      setUnits({});
    }
  };

  const faction = gameState.factions[gameState.playerFactionId];
  const hasLogistics = faction?.completedTechs.includes('logistics') ?? false;
  const caravanCap = originVillage
    ? getCaravanCapacity(originVillage.buildings.market, hasLogistics)
    : 0;

  const tileMarches = useMemo(() => {
    if (!selectedTile) return [];
    return gameState.marches.filter(
      (m) =>
        m.factionId === gameState.playerFactionId &&
        m.targetX === selectedTile.x &&
        m.targetY === selectedTile.y
    );
  }, [gameState.marches, gameState.playerFactionId, selectedTile]);

  const drawerBody = (
    <div className="flex flex-col h-full bg-[#131923] border-l border-[rgba(226,217,198,0.14)] overflow-hidden">
      {/* Drawer Header */}
      <div className="shrink-0 flex items-center justify-between px-3.5 py-2.5 border-b border-[rgba(226,217,198,0.12)] bg-[#0c1016]/45">
        <div className="min-w-0">
          <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#9fa6b2]">
            Tactical Inspector
          </div>
          {selectedTile ? (
            <div className="text-sm font-semibold text-[#ece5d6] flex items-center gap-2">
              <span className="font-mono tabular-nums text-[#d49a35]">
                ({selectedTile.x}, {selectedTile.y})
              </span>
              <span className="truncate">
                {vis === 'unexplored'
                  ? 'Unexplored Territory'
                  : tile
                  ? TERRAIN_DEFS[tile.terrain].name
                  : 'Unknown'}
              </span>
            </div>
          ) : (
            <div className="text-xs text-[#9fa6b2]">
              Click a tile on the Continent Map
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close Inspector"
          className="min-[900px]:hidden rounded p-1.5 text-[#9fa6b2] hover:text-[#ece5d6] hover:bg-[#1a2230]"
        >
          <CloseIcon size={16} />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
        {!selectedTile || !tile ? (
          <div className="rounded-[6px] border border-[rgba(226,217,198,0.12)] bg-[#1a2230]/60 p-4 text-xs text-[#9fa6b2] space-y-2">
            <p>
              Select any tile on the map or pick a point from the Surveyor panel
              to inspect terrain yields, settlement garrisons, and dispatch
              marches.
            </p>
          </div>
        ) : (
          <>
            {/* Fog & Terrain Summary */}
            <section className="rounded-[6px] border border-[rgba(226,217,198,0.12)] bg-[#1a2230]/65 p-3 space-y-2">
              <div className="flex items-center gap-2.5 text-xs">
                {vis !== 'unexplored' && (
                  <div className="rounded overflow-hidden border border-[rgba(226,217,198,0.2)]">
                    <SpriteImage sprite={terrainSprite(tile, ruinVisited)} size={48} />
                  </div>
                )}
                <span className="flex-1 text-[#9fa6b2]">Visibility</span>
                <span
                  className={`font-mono uppercase text-[10px] px-2 py-0.5 rounded ${
                    vis === 'visible'
                      ? 'bg-[rgba(52,168,118,0.18)] text-[#34a876]'
                      : vis === 'explored'
                      ? 'bg-[rgba(212,154,53,0.16)] text-[#d49a35]'
                      : 'bg-[#0c1016] text-[#9fa6b2]'
                  }`}
                >
                  {vis}
                </span>
              </div>

              {vis !== 'unexplored' && (
                <div className="grid grid-cols-3 gap-1.5 pt-1 text-[11px] font-mono tabular-nums">
                  <div className="rounded bg-[#0c1016]/70 px-2 py-1 text-center">
                    <div className="text-[10px] text-[#9fa6b2]">Wood</div>
                    <div className="text-[#6aa86f]">
                      {TERRAIN_DEFS[tile.terrain].woodMod.toFixed(2)}x
                    </div>
                  </div>
                  <div className="rounded bg-[#0c1016]/70 px-2 py-1 text-center">
                    <div className="text-[10px] text-[#9fa6b2]">Clay</div>
                    <div className="text-[#c87d52]">
                      {TERRAIN_DEFS[tile.terrain].clayMod.toFixed(2)}x
                    </div>
                  </div>
                  <div className="rounded bg-[#0c1016]/70 px-2 py-1 text-center">
                    <div className="text-[10px] text-[#9fa6b2]">Defense</div>
                    <div className="text-[#ece5d6]">
                      {TERRAIN_DEFS[tile.terrain].defenseMod.toFixed(2)}x
                    </div>
                  </div>
                </div>
              )}

              {/* Ancient Ruin Card */}
              {vis !== 'unexplored' &&
                tile.terrain === 'ancient_ruins' &&
                tile.ruinSite && (
                  <div className="mt-2 rounded-[4px] border border-[rgba(94,234,212,0.3)] bg-[rgba(94,234,212,0.08)] p-2.5 flex items-start gap-2">
                    <RuinIcon size={16} className="text-[#5eead4] shrink-0 mt-0.5" />
                    <div className="text-xs">
                      <div className="font-semibold text-[#ece5d6]">
                        {tile.ruinSite.name}
                      </div>
                      <div className="text-[11px] text-[#9fa6b2]">
                        {ruinVisited
                          ? 'Already explored and claimed.'
                          : 'Unclaimed Ancient Ruins. Send an Expedition squad to recover relics or lost vaults.'}
                      </div>
                    </div>
                  </div>
                )}

              {/* Visible Settlement Card */}
              {vis === 'visible' && targetVillage && (
                <div className="mt-2 rounded-[6px] border border-[rgba(226,217,198,0.16)] bg-[#0c1016]/70 p-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <SpriteImage sprite={settlementSprite(gameState, targetVillage)} size={48} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-[#ece5d6]">
                        <span className="truncate">{targetVillage.name}</span>
                      </div>
                      <div
                        className="text-[11px] font-medium"
                        style={{
                          color:
                            gameState.factions[targetVillage.ownerId]?.color ??
                            FACTION_PALETTE[targetVillage.ownerId]?.color,
                        }}
                      >
                        {gameState.factions[targetVillage.ownerId]?.name ??
                          targetVillage.ownerId}
                      </div>
                    </div>

                    <div className="text-right font-mono tabular-nums text-[11px]">
                      <div className="text-[#ece5d6]">
                        HQ {targetVillage.buildings.headquarters} | Wall{' '}
                        {targetVillage.buildings.wall}
                      </div>
                      <div className="text-[#9fa6b2]">
                        Loyalty {targetVillage.loyalty}
                      </div>
                    </div>
                  </div>

                  {/* Garrison snapshot */}
                  <div className="border-t border-[rgba(226,217,198,0.1)] pt-1.5">
                    <div className="text-[10px] uppercase tracking-wider text-[#9fa6b2] mb-1">
                      Stationed Garrison
                    </div>
                    <div className="grid grid-cols-2 gap-1 text-[11px] font-mono tabular-nums">
                      {UNIT_IDS.filter((u) => targetVillage.garrison[u] > 0).map(
                        (u) => (
                          <div
                            key={u}
                            className="flex items-center justify-between rounded bg-[#1a2230] px-1.5 py-0.5"
                          >
                            <SpriteImage sprite={{ kind: 'unit', id: u, color: factionColor(gameState, targetVillage.ownerId) }} size={24} />
                            <span className="mx-1 min-w-0 flex-1 font-sans text-[#b5bdc8]">
                              {UNITS[u].name}
                            </span>
                            <span className="text-[#ece5d6] font-semibold">
                              {targetVillage.garrison[u]}
                            </span>
                          </div>
                        )
                      )}
                      {UNIT_IDS.every((u) => targetVillage.garrison[u] === 0) && (
                        <div className="col-span-2 text-[#6c7482]">
                          No garrison troops observed.
                        </div>
                      )}
                    </div>
                  </div>

                  {targetVillage.ownerId === gameState.playerFactionId && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedVillageId(targetVillage.id);
                        setActiveView('village');
                      }}
                      className="w-full rounded-[4px] border border-[rgba(212,154,53,0.45)] bg-[rgba(212,154,53,0.14)] py-1.5 text-xs font-semibold text-[#d49a35] hover:bg-[rgba(212,154,53,0.24)] transition"
                    >
                      Open Village Precinct
                    </button>
                  )}
                </div>
              )}

              {/* Explored Memory Card */}
              {vis === 'explored' && mem?.villageId && mem.ownerId && (
                <div className="mt-2 rounded-[6px] border border-[rgba(212,154,53,0.28)] bg-[#0c1016]/65 p-2.5 text-xs space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    {remembered && <SpriteImage sprite={remembered} size={42} />}
                    <span className="flex-1 min-w-0 truncate font-semibold text-[#ece5d6]">
                      {mem.villageName ?? 'Settlement'}
                    </span>
                    <span className="font-mono tabular-nums text-[10px] text-[#9fa6b2]">
                      Seen T{mem.lastSeenTick}
                    </span>
                  </div>
                  <div className="text-[11px] text-[#9fa6b2]">
                    Owner:{' '}
                    {gameState.factions[mem.ownerId]?.name ?? mem.ownerId} |
                    Approx HQ Lv{mem.approxLevel}
                  </div>
                  <div className="text-[10px] text-[#d49a35] flex items-center gap-1">
                    <ScoutEyeIcon size={12} />
                    <span>Out of live sight. Send Scouts for fresh intel.</span>
                  </div>
                </div>
              )}
            </section>

            {/* Active Marches to Tile */}
            {tileMarches.length > 0 && (
              <section className="rounded-[6px] border border-[rgba(226,217,198,0.12)] bg-[#1a2230]/50 p-2.5 space-y-1.5">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#9fa6b2]">
                  Active Marches Here
                </div>
                {tileMarches.map((m) => {
                  const eta =
                    m.phase === 'outbound'
                      ? Math.max(0, m.arrivalTick - gameState.tick)
                      : Math.max(0, m.returnTick - gameState.tick);
                  return (
                    <div
                      key={m.id}
                      className="flex items-center justify-between text-xs font-mono tabular-nums"
                    >
                      <span className="capitalize text-[#ece5d6]">
                        {m.mission} ({m.phase})
                      </span>
                      <span className="text-[#d49a35]">{eta}t</span>
                    </div>
                  );
                })}
              </section>
            )}

            {/* Mission Dispatch Composer */}
            {originVillage && (
              <form
                onSubmit={handleLaunchMarch}
                className="rounded-[6px] border border-[rgba(226,217,198,0.16)] bg-[#1a2230]/75 p-3 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#ece5d6]">
                    <SwordIcon size={14} className="text-[#d49a35]" />
                    <span>Dispatch Mission</span>
                  </div>
                  {playerVillages.length > 1 && (
                    <select
                      aria-label="Origin Village"
                      value={originVillage.id}
                      onChange={(e) => {
                        setOriginVillageId(e.target.value);
                        setUnits({});
                      }}
                      className="rounded-[4px] border border-[rgba(226,217,198,0.16)] bg-[#0c1016] px-1.5 py-0.5 text-[11px] text-[#ece5d6] max-w-[135px]"
                    >
                      {playerVillages.map((v) => (
                        <option key={v.id} value={v.id}>
                          From: {v.name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                {/* Mission Pills */}
                <div className="grid grid-cols-3 gap-1">
                  {ALL_MISSIONS.map((m) => {
                    const active = mission === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setMission(m.id)}
                        aria-pressed={active}
                        className={`rounded-[4px] px-1.5 py-1 text-[11px] font-medium transition ${
                          active
                            ? 'bg-[#d49a35] text-[#0c1016] font-semibold'
                            : 'bg-[#0c1016]/70 text-[#9fa6b2] border border-[rgba(226,217,198,0.1)] hover:text-[#ece5d6]'
                        }`}
                      >
                        {m.label}
                      </button>
                    );
                  })}
                </div>

                {/* Caravan vs Unit Composer */}
                {mission === 'caravan' ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-[11px] text-[#9fa6b2]">
                      <span>Caravan Payload</span>
                      <span className="font-mono tabular-nums text-[#ece5d6]">
                        Cap {caravanCap}
                      </span>
                    </div>
                    {(['wood', 'clay', 'iron'] as const).map((resKey) => (
                      <div
                        key={resKey}
                        className="flex items-center justify-between gap-2 text-xs"
                      >
                        <label
                          htmlFor={`caravan-${resKey}`}
                          className="capitalize text-[#9fa6b2]"
                        >
                          {resKey}
                        </label>
                        <input
                          id={`caravan-${resKey}`}
                          type="number"
                          min={0}
                          max={Math.floor(originVillage.resources[resKey])}
                          value={caravanResources[resKey]}
                          onChange={(e) =>
                            setCaravanResources((prev) => ({
                              ...prev,
                              [resKey]: Math.max(
                                0,
                                Math.floor(Number(e.target.value) || 0)
                              ),
                            }))
                          }
                          className="w-24 rounded-[4px] border border-[rgba(226,217,198,0.16)] bg-[#0c1016] px-2 py-1 font-mono tabular-nums text-xs text-[#ece5d6]"
                        />
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] text-[#9fa6b2]">
                        Select Forces ({originVillage.name})
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={handleFillCombatPreset}
                          className="text-[10px] font-medium text-[#d49a35] hover:underline"
                        >
                          Max
                        </button>
                        <span className="text-[#6c7482]">/</span>
                        <button
                          type="button"
                          onClick={() => setUnits({})}
                          className="text-[10px] font-medium text-[#9fa6b2] hover:text-[#ece5d6]"
                        >
                          Clear
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1.5 max-h-60 overflow-y-auto pr-0.5">
                      {UNIT_IDS.map((uId) => {
                        const avail = originVillage.garrison[uId] ?? 0;
                        const val = units[uId] ?? 0;
                        if (avail === 0 && val === 0) return null;
                        return (
                          <div
                            key={uId}
                            className="flex items-center justify-between gap-2 rounded-[4px] bg-[#0c1016]/65 px-2 py-1 border border-[rgba(226,217,198,0.08)]"
                          >
                            <SpriteImage sprite={{ kind: 'unit', id: uId, color: faction?.color }} size={32} />
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-medium text-[#ece5d6]">
                                {UNITS[uId].name}
                              </div>
                              <div className="text-[10px] font-mono tabular-nums text-[#9fa6b2]">
                                Avail {avail}
                              </div>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                aria-label={`Decrease ${UNITS[uId].name}`}
                                onClick={() => handleSetUnitCount(uId, val - 1)}
                                className="h-6 w-6 rounded border border-[rgba(226,217,198,0.14)] bg-[#1a2230] text-xs font-mono text-[#ece5d6] hover:bg-[#212b3d]"
                              >
                                -
                              </button>
                              <input
                                type="number"
                                aria-label={`${UNITS[uId].name} count`}
                                min={0}
                                max={avail}
                                value={val}
                                onChange={(e) =>
                                  handleSetUnitCount(
                                    uId,
                                    Number.parseInt(e.target.value, 10)
                                  )
                                }
                                className="w-12 h-6 rounded border border-[rgba(226,217,198,0.16)] bg-[#131923] px-1 text-center font-mono tabular-nums text-xs text-[#ece5d6]"
                              />
                              <button
                                type="button"
                                aria-label={`Increase ${UNITS[uId].name}`}
                                onClick={() => handleSetUnitCount(uId, val + 1)}
                                className="h-6 w-6 rounded border border-[rgba(226,217,198,0.14)] bg-[#1a2230] text-xs font-mono text-[#ece5d6] hover:bg-[#212b3d]"
                              >
                                +
                              </button>
                              <button
                                type="button"
                                onClick={() => handleSetUnitCount(uId, avail)}
                                className="h-6 px-1.5 rounded border border-[rgba(226,217,198,0.14)] bg-[#1a2230] text-[10px] font-mono text-[#d49a35] hover:bg-[#212b3d]"
                              >
                                All
                              </button>
                            </div>
                          </div>
                        );
                      })}
                      {UNIT_IDS.every((uId) => (originVillage.garrison[uId] ?? 0) === 0) && (
                        <div className="rounded bg-[#0c1016]/55 p-2 text-[11px] text-[#9fa6b2]">
                          No units stationed in {originVillage.name}. Train troops
                          in Village Precinct.
                        </div>
                      )}
                    </div>

                    {(units.catapult ?? 0) > 0 && (
                      <div className="pt-1">
                        <label
                          htmlFor="catapult-target-select"
                          className="block text-[11px] text-[#9fa6b2] mb-1"
                        >
                          Catapult Target Structure
                        </label>
                        <select
                          id="catapult-target-select"
                          value={catapultTarget}
                          onChange={(e) =>
                            setCatapultTarget(e.target.value as BuildingId)
                          }
                          className="w-full rounded-[4px] border border-[rgba(226,217,198,0.18)] bg-[#0c1016] px-2 py-1.5 text-xs text-[#ece5d6]"
                        >
                          {BUILDING_IDS.map((bId) => (
                            <option key={bId} value={bId}>
                              {BUILDINGS[bId].name}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>
                )}

                {/* Dispatch Telemetry & Validation */}
                <div className="rounded-[4px] border border-[rgba(226,217,198,0.12)] bg-[#0c1016]/75 p-2 space-y-1 text-[11px]">
                  {dispatchValidation.ok ? (
                    <div className="flex items-center justify-between font-mono tabular-nums text-[#ece5d6]">
                      <span>
                        ETA{' '}
                        <strong className="text-[#d49a35]">
                          {dispatchValidation.travelTicks}t
                        </strong>
                      </span>
                      <span>Carry {dispatchValidation.carryCapacity}</span>
                    </div>
                  ) : (
                    <div className="text-[#e6a4a4] leading-snug">
                      {dispatchValidation.reason}
                    </div>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={!dispatchValidation.ok}
                  className="w-full rounded-[6px] bg-[#d49a35] py-2 text-xs font-semibold text-[#0c1016] hover:bg-[#e2aa47] disabled:opacity-45 disabled:cursor-not-allowed active:scale-[0.99] transition"
                >
                  Launch {ALL_MISSIONS.find((m) => m.id === mission)?.label}{' '}
                  March
                </button>
              </form>
            )}
          </>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop persistent right panel */}
      <aside
        aria-label="Tile and Mission Inspector"
        className="hidden min-[900px]:block shrink-0 w-[340px] h-full"
      >
        {drawerBody}
      </aside>

      {/* Mobile slide-over overlay drawer */}
      {mobileOpen && (
        <div className="min-[900px]:hidden fixed inset-0 z-40 flex justify-end bg-black/60 backdrop-blur-[1px]">
          <div
            className="w-full max-w-[360px] h-full shadow-2xl"
            role="dialog"
            aria-modal="true"
            aria-label="Tile Inspector"
          >
            {drawerBody}
          </div>
        </div>
      )}
    </>
  );
}
