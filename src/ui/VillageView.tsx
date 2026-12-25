import React, { useEffect, useState } from 'react';
import {
  BUILDINGS,
  FACILITY_IDS,
  MAX_BUILD_QUEUE,
  POLICY_DEFS,
  TERRAIN_DEFS,
  UNIT_IDS,
  UNITS,
  getBuildingCost,
  getBuildingTime,
  getCoinMintCost,
  getFactionNobleCount,
  getMarketRate,
  getProductionPerTick,
  getRequiredCoinsForNthNoble,
  getTileAt,
  getUnitTime,
  getVillageEffectivePopCap,
  getVillagePopUsed,
  getWarehouseCap,
  hasResources,
  meetsBuildingRequirements,
  type BuildingId,
  type FacilityId,
  type ResourceType,
  type UnitId,
  type VillagePolicy,
} from '../engine';
import { SpriteImage, VILLAGE_VALLEY_URL, settlementSprite } from '../sprites';
import { useGameStore } from '../state/useGameStore';
import {
  ClayIcon,
  CoinIcon,
  IronIcon,
  WoodIcon,
} from './Icons';

type VillageSubTab = 'construction' | 'muster' | 'market';

const PRECINCT_PLOTS: BuildingId[] = [
  'timberCamp', 'farm', 'warehouse', 'headquarters', 'academy', 'barracks', 'watchtower',
  'clayPit', 'ironMine', 'market', 'wall', 'smithy', 'workshop', 'stable',
];

/** Ground anchor (x, y in % of the valley art) and footprint width (% of the valley width). */
const VALLEY_PLOTS: Record<BuildingId, { x: number; y: number; w: number }> = {
  ironMine: { x: 26, y: 24, w: 11 },
  timberCamp: { x: 13, y: 46, w: 11 },
  clayPit: { x: 20, y: 75, w: 11 },
  watchtower: { x: 43, y: 22, w: 8 },
  headquarters: { x: 57, y: 43, w: 15 },
  smithy: { x: 41, y: 46, w: 10 },
  warehouse: { x: 34, y: 60, w: 10 },
  wall: { x: 50, y: 62, w: 12 },
  academy: { x: 71, y: 27, w: 11 },
  barracks: { x: 74, y: 48, w: 11 },
  market: { x: 65, y: 58, w: 10 },
  stable: { x: 87, y: 53, w: 11 },
  workshop: { x: 78, y: 74, w: 11 },
  farm: { x: 48, y: 82, w: 11 },
};

const VALLEY_ORDER = [...PRECINCT_PLOTS].sort((a, b) => VALLEY_PLOTS[a].y - VALLEY_PLOTS[b].y);

const BUILDING_CATEGORIES: { title: string; ids: BuildingId[] }[] = [
  {
    title: 'Command & Civic',
    ids: ['headquarters', 'warehouse', 'farm', 'market', 'academy'],
  },
  {
    title: 'Resource Extraction',
    ids: ['timberCamp', 'clayPit', 'ironMine'],
  },
  {
    title: 'Military & Defense',
    ids: ['barracks', 'stable', 'workshop', 'smithy', 'wall', 'watchtower'],
  },
];

export function VillageView() {
  const {
    gameState,
    preferences,
    selectedVillage,
    executeCommand,
    setActiveView,
  } = useGameStore();

  const [subTab, setSubTab] = useState<VillageSubTab>('construction');
  const [selectedBuilding, setSelectedBuilding] =
    useState<BuildingId>('headquarters');
  const [unitQty, setUnitQty] = useState<Record<UnitId, number>>({
    spearman: 5,
    swordsman: 5,
    axeman: 5,
    scout: 3,
    light_cavalry: 3,
    heavy_cavalry: 2,
    ram: 2,
    catapult: 1,
    nobleman: 1,
    settler: 1,
  });

  const [sellResource, setSellResource] = useState<ResourceType>('wood');
  const [buyResource, setBuyResource] = useState<ResourceType>('clay');
  const [tradeAmount, setTradeAmount] = useState<number>(100);
  const [renameDraft, setRenameDraft] = useState<string>(
    selectedVillage?.name ?? ''
  );

  useEffect(() => {
    if (selectedVillage) {
      setRenameDraft(selectedVillage.name);
    }
  }, [selectedVillage?.id, selectedVillage?.name]);

  if (!selectedVillage) {
    return (
      <div className="flex-1 overflow-y-auto p-6">
        <div className="max-w-xl mx-auto rounded-[8px] border border-[rgba(226,217,198,0.16)] bg-[#131923] p-6 text-center space-y-2">
          <h2 className="text-base font-semibold text-[#ece5d6]">
            No Village Selected
          </h2>
          <p className="text-xs text-[#9fa6b2]">
            All settlements have fallen or none are currently selected.
          </p>
        </div>
      </div>
    );
  }

  const faction = gameState.factions[selectedVillage.ownerId];
  const tile = getTileAt(gameState, selectedVillage.x, selectedVillage.y);
  const prod = tile
    ? getProductionPerTick(selectedVillage, tile.terrain, faction)
    : { wood: 0, clay: 0, iron: 0 };
  const cap = getWarehouseCap(selectedVillage.buildings.warehouse);
  const popUsed = getVillagePopUsed(gameState, selectedVillage.id);
  const popCap = getVillageEffectivePopCap(gameState, selectedVillage);
  const hasMasonsCodex = faction?.relics.includes('masons_codex') ?? false;
  const hasHeraldicLaw =
    faction?.completedTechs.includes('heraldic_law') ?? false;
  const hasLogistics = faction?.completedTechs.includes('logistics') ?? false;

  const activeBuildIds = new Set(
    selectedVillage.buildQueue.map((item) => item.buildingId)
  );

  const existingNobles = getFactionNobleCount(
    gameState,
    selectedVillage.ownerId
  );
  const nextNobleCoins = getRequiredCoinsForNthNoble(existingNobles + 1);
  const coinCost = getCoinMintCost(hasHeraldicLaw);
  const marketRate = getMarketRate(hasLogistics);

  const handleSelectPlot = (bId: BuildingId) => {
    setSelectedBuilding(bId);
    setSubTab('construction');
  };

  const handleTradeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    executeCommand({
      type: 'MARKET_TRADE',
      villageId: selectedVillage.id,
      sellResource,
      buyResource,
      amount: tradeAmount,
    });
  };

  const handleRenameSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    executeCommand({
      type: 'RENAME_VILLAGE',
      villageId: selectedVillage.id,
      name: renameDraft,
    });
  };

  const activePolicies = Object.values(POLICY_DEFS);
  const plotSprite = (id: BuildingId, size: number, fill = false) => (
    <SpriteImage
      sprite={{ kind: 'building', id, level: selectedVillage.buildings[id], queued: activeBuildIds.has(id) }}
      size={size}
      fill={fill}
      animate={!preferences.stillMode}
    />
  );

  return (
    <div className="flex-1 min-w-0 min-h-0 overflow-y-auto bg-[#0c1016] p-3 sm:p-5">
      <div className="max-w-6xl mx-auto space-y-4">
        {/* Village Header Banner */}
        <div className="rounded-[8px] border border-[rgba(226,217,198,0.16)] bg-[#131923] p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <SpriteImage sprite={settlementSprite(gameState, selectedVillage)} size={56} />
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-base sm:text-lg font-semibold text-[#ece5d6] truncate">
                  {selectedVillage.name}
                </h1>
                {selectedVillage.isCapital && (
                  <span className="rounded bg-[rgba(212,154,53,0.18)] border border-[rgba(212,154,53,0.4)] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#d49a35]">
                    Capital
                  </span>
                )}
                <span className="font-mono tabular-nums text-xs text-[#9fa6b2]">
                  ({selectedVillage.x}, {selectedVillage.y})
                </span>
              </div>
              <div className="text-xs text-[#9fa6b2] flex flex-wrap items-center gap-x-3 gap-y-0.5">
                <span>
                  {tile ? TERRAIN_DEFS[tile.terrain].name : 'Plains'}
                </span>
                <span>Policy: {POLICY_DEFS[selectedVillage.policy].name}</span>
                <span className="font-mono tabular-nums">
                  Cap {cap} | Pop {popUsed}/{popCap} | Loyalty{' '}
                  {selectedVillage.loyalty}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-3 rounded-[6px] border border-[rgba(226,217,198,0.12)] bg-[#0c1016]/70 px-3 py-1.5 text-xs font-mono tabular-nums">
              <span className="flex items-center gap-1 text-[#6aa86f]">
                <WoodIcon size={13} /> +{prod.wood.toFixed(1)}/t
              </span>
              <span className="flex items-center gap-1 text-[#c87d52]">
                <ClayIcon size={13} /> +{prod.clay.toFixed(1)}/t
              </span>
              <span className="flex items-center gap-1 text-[#8ea3b8]">
                <IronIcon size={13} /> +{prod.iron.toFixed(1)}/t
              </span>
            </div>
            <button
              type="button"
              onClick={() => setActiveView('map')}
              className="rounded-[6px] border border-[rgba(226,217,198,0.18)] bg-[#1a2230] px-3 py-1.5 text-xs font-medium text-[#ece5d6] hover:bg-[#212b3d] transition"
            >
              View on Map
            </button>
          </div>
        </div>

        {/* Interactive Architectural Precinct Plan */}
        <section className="rounded-[8px] border border-[rgba(226,217,198,0.16)] bg-[#131923] p-3 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-1 mb-2.5">
            <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-[#9fa6b2]">
              Architectural Precinct Plan (14 Plots)
            </h2>
            <span className="text-[11px] text-[#9fa6b2]">
              Click any plot to inspect or upgrade
            </span>
          </div>

          <div
            className="valley"
            role="group"
            aria-label="Interactive Village Precinct Plan"
            data-walled={selectedVillage.buildings.wall > 0}
          >
            <img src={VILLAGE_VALLEY_URL} alt="" draggable={false} className="valley-art" />
            {VALLEY_ORDER.map(id => {
              const level = selectedVillage.buildings[id];
              const queued = activeBuildIds.has(id);
              const def = BUILDINGS[id];
              const spot = VALLEY_PLOTS[id];
              const style = {
                left: `${spot.x}%`, top: `${spot.y}%`, width: `${spot.w}%`, zIndex: Math.round(spot.y),
              } satisfies React.CSSProperties;
              return (
                <button
                  key={id}
                  type="button"
                  role="button"
                  tabIndex={0}
                  aria-label={`${def.name} Level ${level}`}
                  aria-pressed={selectedBuilding === id}
                  onClick={() => handleSelectPlot(id)}
                  className="valley-plot"
                  style={style}
                  data-built={level > 0}
                  data-queued={queued}
                >
                  <span className="valley-foot" aria-hidden="true" />
                  {plotSprite(id, 128, true)}
                </button>
              );
            })}
            {VALLEY_ORDER.map(id => {
              const level = selectedVillage.buildings[id];
              const queued = activeBuildIds.has(id);
              const spot = VALLEY_PLOTS[id];
              return (
                <span
                  key={`${id}-badge`}
                  className="valley-badge"
                  aria-hidden="true"
                  style={{ left: `${spot.x}%`, top: `${spot.y + spot.w * 0.11}%` }}
                  data-built={level > 0}
                  data-queued={queued}
                  data-selected={selectedBuilding === id}
                >
                  <span className="valley-name">{BUILDINGS[id].shortName} </span>
                  {queued ? `Lv${level} -> +1` : level}
                </span>
              );
            })}
          </div>
        </section>

        {/* Sub-Navigation Tabs */}
        <div
          role="tablist"
          aria-label="Village Management Sections"
          className="grid grid-cols-3 gap-1.5 rounded-[8px] border border-[rgba(226,217,198,0.14)] bg-[#131923] p-1"
        >
          {(
            [
              { id: 'construction', label: 'Construction' },
              { id: 'muster', label: 'Muster & Academy' },
              { id: 'market', label: 'Market & Policy' },
            ] as const
          ).map((t) => {
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setSubTab(t.id)}
                className={`rounded-[6px] py-2 px-2 text-xs font-semibold transition ${
                  active
                    ? 'bg-[#d49a35] text-[#0c1016]'
                    : 'text-[#9fa6b2] hover:text-[#ece5d6] hover:bg-[#1a2230]'
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        {/* SUB-TAB 1: CONSTRUCTION */}
        {subTab === 'construction' && (
          <div className="space-y-4">
            {/* Active Build Queue */}
            <section className="rounded-[8px] border border-[rgba(226,217,198,0.16)] bg-[#131923] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-[#9fa6b2]">
                  Active Construction Queue
                </h3>
                <span className="font-mono tabular-nums text-xs text-[#ece5d6]">
                  {selectedVillage.buildQueue.length} / {MAX_BUILD_QUEUE}
                </span>
              </div>

              {selectedVillage.buildQueue.length === 0 ? (
                <div className="rounded-[6px] bg-[#0c1016]/60 border border-[rgba(226,217,198,0.08)] px-3 py-2.5 text-xs text-[#9fa6b2]">
                  No construction underway. Queue an upgrade below.
                </div>
              ) : (
                <div className="space-y-2">
                  {selectedVillage.buildQueue.map((item, idx) => {
                    const pct = Math.min(
                      100,
                      Math.round(
                        ((item.totalTicks - item.remainingTicks) /
                          Math.max(1, item.totalTicks)) *
                          100
                      )
                    );
                    const refundRate = idx === 0 ? '90%' : '100%';
                    return (
                      <div
                        key={`${item.buildingId}_${item.targetLevel}_${idx}`}
                        className="rounded-[6px] border border-[rgba(226,217,198,0.14)] bg-[#1a2230]/80 p-2.5 flex flex-wrap items-center justify-between gap-2"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-[#ece5d6]">
                              {BUILDINGS[item.buildingId].name} Lv
                              {item.targetLevel}
                            </span>
                            <span className="font-mono tabular-nums text-[#d49a35]">
                              {item.remainingTicks}t remaining
                            </span>
                          </div>
                          <div className="mt-1.5 h-1.5 rounded-full bg-[#0c1016] overflow-hidden">
                            <div
                              className="h-full bg-[#34a876]"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            executeCommand({
                              type: 'CANCEL_BUILDING',
                              villageId: selectedVillage.id,
                              queueIndex: idx,
                            })
                          }
                          className="rounded-[4px] border border-[rgba(220,74,74,0.45)] bg-[rgba(220,74,74,0.12)] px-2.5 py-1 text-[11px] font-medium text-[#f0b4b4] hover:bg-[rgba(220,74,74,0.22)] transition"
                        >
                          Cancel ({refundRate} refund)
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Categorized Buildings */}
            {BUILDING_CATEGORIES.map((cat) => (
              <section key={cat.title} className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-[#9fa6b2] px-0.5">
                  {cat.title}
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {cat.ids.map((bId) => {
                    const def = BUILDINGS[bId];
                    const curLv = selectedVillage.buildings[bId];
                    const queuedCount = selectedVillage.buildQueue.filter(
                      (q) => q.buildingId === bId
                    ).length;
                    const targetLv = curLv + queuedCount + 1;
                    const isMax = targetLv > def.maxLevel;
                    const cost = getBuildingCost(bId, targetLv);
                    const ticks = getBuildingTime(
                      bId,
                      targetLv,
                      selectedVillage.buildings.headquarters,
                      hasMasonsCodex
                    );
                    const reqOk = meetsBuildingRequirements(
                      selectedVillage.buildings,
                      def.requires
                    );
                    const canAfford = hasResources(
                      selectedVillage.resources,
                      cost
                    );
                    const queueFull =
                      selectedVillage.buildQueue.length >= MAX_BUILD_QUEUE;
                    const isSelected = selectedBuilding === bId;

                    const reqList = def.requires
                      ? Object.entries(def.requires)
                          .map(
                            ([reqId, reqLv]) =>
                              `${BUILDINGS[reqId as BuildingId].shortName} ${reqLv}`
                          )
                          .join(', ')
                      : null;

                    return (
                      <div
                        key={bId}
                        onClick={() => setSelectedBuilding(bId)}
                        className={`rounded-[8px] border p-3 flex flex-col justify-between gap-2.5 transition ${
                          isSelected
                            ? 'border-[rgba(212,154,53,0.6)] bg-[#1a2230]'
                            : 'border-[rgba(226,217,198,0.14)] bg-[#131923] hover:border-[rgba(226,217,198,0.26)]'
                        }`}
                      >
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            {plotSprite(bId, 48)}
                            <span className="flex-1 text-sm font-semibold text-[#ece5d6]">
                              {def.name}
                            </span>
                            <span className="font-mono tabular-nums text-xs rounded bg-[#0c1016] px-2 py-0.5 text-[#d49a35]">
                              Lv{curLv}
                              {queuedCount > 0 ? `+${queuedCount}` : ''}
                            </span>
                          </div>
                          <p className="text-xs text-[#9fa6b2] leading-snug">
                            {def.description}
                          </p>
                          {reqList && !reqOk && (
                            <div className="text-[11px] text-[#e6a4a4]">
                              Requires: {reqList}
                            </div>
                          )}
                        </div>

                        <div className="space-y-2 pt-1 border-t border-[rgba(226,217,198,0.08)]">
                          {isMax ? (
                            <div className="text-xs font-mono text-[#34a876]">
                              Maximum Level ({def.maxLevel})
                            </div>
                          ) : (
                            <>
                              <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
                                <div className="flex items-center gap-2">
                                  <span
                                    className={
                                      selectedVillage.resources.wood >=
                                      cost.wood
                                        ? 'text-[#6aa86f]'
                                        : 'text-[#dc4a4a]'
                                    }
                                  >
                                    {cost.wood}W
                                  </span>
                                  <span
                                    className={
                                      selectedVillage.resources.clay >=
                                      cost.clay
                                        ? 'text-[#c87d52]'
                                        : 'text-[#dc4a4a]'
                                    }
                                  >
                                    {cost.clay}C
                                  </span>
                                  <span
                                    className={
                                      selectedVillage.resources.iron >=
                                      cost.iron
                                        ? 'text-[#8ea3b8]'
                                        : 'text-[#dc4a4a]'
                                    }
                                  >
                                    {cost.iron}I
                                  </span>
                                </div>
                                <span className="text-[#9fa6b2]">
                                  {ticks}t | +{def.popPerLevel} pop
                                </span>
                              </div>

                              <button
                                type="button"
                                disabled={!reqOk || !canAfford || queueFull}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  executeCommand({
                                    type: 'QUEUE_BUILDING',
                                    villageId: selectedVillage.id,
                                    buildingId: bId,
                                  });
                                }}
                                className="w-full rounded-[6px] bg-[#d49a35] py-1.5 text-xs font-semibold text-[#0c1016] hover:bg-[#e2aa47] disabled:bg-[#1a2230] disabled:text-[#6c7482] disabled:border disabled:border-[rgba(226,217,198,0.12)] disabled:cursor-not-allowed transition"
                              >
                                Upgrade to Lv{targetLv}
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        )}

        {/* SUB-TAB 2: MUSTER & ACADEMY */}
        {subTab === 'muster' && (
          <div className="space-y-4">
            {/* Academy Gold Coin Minting & Noble Slot Tracker */}
            <section className="rounded-[8px] border border-[rgba(212,154,53,0.35)] bg-[#131923] p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#ece5d6]">
                  <CoinIcon size={16} className="text-[#d49a35]" />
                  <span>Royal Academy &amp; Gold Coin Mint</span>
                </div>
                <p className="text-xs text-[#9fa6b2]">
                  Coins minted:{' '}
                  <span className="font-mono tabular-nums text-[#d49a35] font-semibold">
                    {faction?.coins ?? 0}
                  </span>{' '}
                  | Active Nobles:{' '}
                  <span className="font-mono tabular-nums text-[#ece5d6]">
                    {existingNobles}
                  </span>{' '}
                  | Next Noble requires{' '}
                  <span className="font-mono tabular-nums text-[#ece5d6]">
                    {nextNobleCoins}
                  </span>{' '}
                  cumulative coins
                </p>
                <div className="text-[11px] font-mono tabular-nums text-[#9fa6b2]">
                  Mint cost per coin: {coinCost.wood}W / {coinCost.clay}C /{' '}
                  {coinCost.iron}I
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={
                    selectedVillage.buildings.academy < 1 ||
                    !hasResources(selectedVillage.resources, coinCost)
                  }
                  onClick={() =>
                    executeCommand({
                      type: 'MINT_COIN',
                      villageId: selectedVillage.id,
                      count: 1,
                    })
                  }
                  className="rounded-[6px] bg-[#d49a35] px-3 py-1.5 text-xs font-semibold text-[#0c1016] hover:bg-[#e2aa47] disabled:opacity-45 disabled:cursor-not-allowed transition"
                >
                  Mint 1 Coin
                </button>
                <button
                  type="button"
                  disabled={
                    selectedVillage.buildings.academy < 1 ||
                    !hasResources(selectedVillage.resources, {
                      wood: coinCost.wood * 5,
                      clay: coinCost.clay * 5,
                      iron: coinCost.iron * 5,
                    })
                  }
                  onClick={() =>
                    executeCommand({
                      type: 'MINT_COIN',
                      villageId: selectedVillage.id,
                      count: 5,
                    })
                  }
                  className="rounded-[6px] border border-[rgba(212,154,53,0.45)] bg-[#1a2230] px-3 py-1.5 text-xs font-semibold text-[#d49a35] hover:bg-[rgba(212,154,53,0.16)] disabled:opacity-45 disabled:cursor-not-allowed transition"
                >
                  Mint 5
                </button>
              </div>
            </section>

            {/* Parallel Facility Queues */}
            <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {FACILITY_IDS.map((fac: FacilityId) => {
                const queue = selectedVillage.trainQueues[fac];
                const facLv = selectedVillage.buildings[fac];
                return (
                  <div
                    key={fac}
                    className="rounded-[8px] border border-[rgba(226,217,198,0.14)] bg-[#131923] p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[#ece5d6]">
                        {BUILDINGS[fac].name}
                      </span>
                      <span className="font-mono tabular-nums text-[#9fa6b2]">
                        Lv{facLv}
                      </span>
                    </div>
                    {queue.length === 0 ? (
                      <div className="text-[11px] text-[#6c7482]">
                        Queue idle
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        {queue.map((item, idx) => (
                          <div
                            key={`${item.unitId}_${idx}`}
                            className="flex items-center justify-between gap-2 rounded bg-[#0c1016]/70 px-2 py-1 text-[11px]"
                          >
                            <SpriteImage sprite={{ kind: 'unit', id: item.unitId, color: faction.color }} size={28} />
                            <div className="min-w-0 flex-1">
                              <div className="font-medium text-[#ece5d6] truncate">
                                {item.remainingCount}x {UNITS[item.unitId].name}
                              </div>
                              <div className="font-mono tabular-nums text-[10px] text-[#d49a35]">
                                Next in {item.remainingTicksForCurrent}t
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                executeCommand({
                                  type: 'CANCEL_TRAINING',
                                  villageId: selectedVillage.id,
                                  facility: fac,
                                  queueIndex: idx,
                                })
                              }
                              className="text-[10px] text-[#f0b4b4] hover:underline shrink-0"
                            >
                              Cancel
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </section>

            {/* 10 Unit Recruitment Cards */}
            <section className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {UNIT_IDS.map((uId) => {
                const uDef = UNITS[uId];
                const qty = Math.max(1, unitQty[uId] ?? 1);
                const totalCost = {
                  wood: uDef.cost.wood * qty,
                  clay: uDef.cost.clay * qty,
                  iron: uDef.cost.iron * qty,
                };
                const facLv = selectedVillage.buildings[uDef.facility];
                const reqOk = meetsBuildingRequirements(
                  selectedVillage.buildings,
                  uDef.requires
                );
                const trainTicks = getUnitTime(
                  uId,
                  facLv,
                  selectedVillage.policy
                );
                const canAfford = hasResources(
                  selectedVillage.resources,
                  totalCost
                );
                const popOk = popUsed + qty * uDef.pop <= popCap;
                const nobleCoinsOk =
                  uId !== 'nobleman' ||
                  (faction?.coins ?? 0) >=
                    getRequiredCoinsForNthNoble(existingNobles + qty);

                const reqText = Object.entries(uDef.requires)
                  .map(
                    ([bId, lv]) =>
                      `${BUILDINGS[bId as BuildingId].shortName} ${lv}`
                  )
                  .join(', ');

                return (
                  <div
                    key={uId}
                    className="rounded-[8px] border border-[rgba(226,217,198,0.14)] bg-[#131923] p-3.5 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <SpriteImage sprite={{ kind: 'unit', id: uId, color: faction.color }} size={54} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5">
                          <h4 className="text-sm font-semibold text-[#ece5d6]">
                            {uDef.name}
                          </h4>
                          <span className="rounded bg-[#1a2230] px-1.5 py-0.5 text-[10px] text-[#9fa6b2]">
                            {uDef.role}
                          </span>
                        </div>
                        <div className="text-[11px] text-[#9fa6b2] mt-0.5">
                          Facility: {BUILDINGS[uDef.facility].name} | Stationed:{' '}
                          <span className="font-mono tabular-nums text-[#ece5d6]">
                            {selectedVillage.garrison[uId]}
                          </span>
                        </div>
                      </div>
                      <span className="font-mono tabular-nums text-xs text-[#d49a35]">
                        {trainTicks}t / unit
                      </span>
                    </div>

                    {/* Combat Stats */}
                    <div className="grid grid-cols-6 gap-1 rounded-[4px] bg-[#0c1016]/75 p-1.5 text-center font-mono tabular-nums text-[10px]">
                      <div>
                        <div className="text-[#6c7482]">Off</div>
                        <div className="text-[#ece5d6]">{uDef.offense}</div>
                      </div>
                      <div>
                        <div className="text-[#6c7482]">Def I</div>
                        <div className="text-[#ece5d6]">{uDef.defInf}</div>
                      </div>
                      <div>
                        <div className="text-[#6c7482]">Def C</div>
                        <div className="text-[#ece5d6]">{uDef.defCav}</div>
                      </div>
                      <div>
                        <div className="text-[#6c7482]">Spd</div>
                        <div className="text-[#ece5d6]">{uDef.speed}</div>
                      </div>
                      <div>
                        <div className="text-[#6c7482]">Carry</div>
                        <div className="text-[#ece5d6]">{uDef.carry}</div>
                      </div>
                      <div>
                        <div className="text-[#6c7482]">Pop</div>
                        <div className="text-[#ece5d6]">{uDef.pop}</div>
                      </div>
                    </div>

                    {!reqOk && (
                      <div className="text-[11px] text-[#e6a4a4]">
                        Requires: {reqText}
                      </div>
                    )}

                    {/* Cost & Train Controls */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div className="font-mono tabular-nums text-[11px] flex items-center gap-2">
                        <span className="text-[#6aa86f]">{totalCost.wood}W</span>
                        <span className="text-[#c87d52]">{totalCost.clay}C</span>
                        <span className="text-[#8ea3b8]">{totalCost.iron}I</span>
                      </div>

                      <div className="flex items-center gap-1.5">
                        {[1, 5, 10].map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() =>
                              setUnitQty((prev) => ({ ...prev, [uId]: preset }))
                            }
                            className={`px-2 py-1 rounded-[4px] font-mono tabular-nums text-[11px] border transition ${
                              qty === preset
                                ? 'border-[#d49a35] bg-[rgba(212,154,53,0.18)] text-[#ece5d6]'
                                : 'border-[rgba(226,217,198,0.14)] bg-[#1a2230] text-[#9fa6b2]'
                            }`}
                          >
                            {preset}
                          </button>
                        ))}
                        <input
                          type="number"
                          min={1}
                          max={200}
                          aria-label={`${uDef.name} training quantity`}
                          value={qty}
                          onChange={(e) =>
                            setUnitQty((prev) => ({
                              ...prev,
                              [uId]: Math.max(
                                1,
                                Math.floor(Number(e.target.value) || 1)
                              ),
                            }))
                          }
                          className="w-14 rounded-[4px] border border-[rgba(226,217,198,0.18)] bg-[#0c1016] px-1.5 py-1 text-center font-mono tabular-nums text-xs text-[#ece5d6]"
                        />
                        <button
                          type="button"
                          disabled={
                            !reqOk || !canAfford || !popOk || !nobleCoinsOk
                          }
                          onClick={() =>
                            executeCommand({
                              type: 'TRAIN_UNITS',
                              villageId: selectedVillage.id,
                              unitId: uId,
                              count: qty,
                            })
                          }
                          className="rounded-[6px] bg-[#d49a35] px-3 py-1 text-xs font-semibold text-[#0c1016] hover:bg-[#e2aa47] disabled:opacity-45 disabled:cursor-not-allowed transition"
                        >
                          Train
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </section>
          </div>
        )}

        {/* SUB-TAB 3: MARKET & POLICY */}
        {subTab === 'market' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Spot Market Exchange */}
            <section className="rounded-[8px] border border-[rgba(226,217,198,0.16)] bg-[#131923] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-[#ece5d6]">
                  Spot Market Exchange
                </h3>
                <span className="font-mono tabular-nums text-xs text-[#d49a35]">
                  Rate {Math.round(marketRate * 100)}%
                </span>
              </div>
              <p className="text-xs text-[#9fa6b2]">
                Convert surplus stock into needed materials immediately. Requires
                Market Lv1+.
              </p>

              <form onSubmit={handleTradeSubmit} className="space-y-3">
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label
                      htmlFor="market-sell"
                      className="block text-[11px] text-[#9fa6b2] mb-1"
                    >
                      Sell Resource
                    </label>
                    <select
                      id="market-sell"
                      value={sellResource}
                      onChange={(e) =>
                        setSellResource(e.target.value as ResourceType)
                      }
                      className="w-full rounded-[4px] border border-[rgba(226,217,198,0.18)] bg-[#0c1016] px-2.5 py-1.5 text-xs text-[#ece5d6]"
                    >
                      <option value="wood">Wood</option>
                      <option value="clay">Clay</option>
                      <option value="iron">Iron</option>
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="market-buy"
                      className="block text-[11px] text-[#9fa6b2] mb-1"
                    >
                      Buy Resource
                    </label>
                    <select
                      id="market-buy"
                      value={buyResource}
                      onChange={(e) =>
                        setBuyResource(e.target.value as ResourceType)
                      }
                      className="w-full rounded-[4px] border border-[rgba(226,217,198,0.18)] bg-[#0c1016] px-2.5 py-1.5 text-xs text-[#ece5d6]"
                    >
                      <option value="wood">Wood</option>
                      <option value="clay">Clay</option>
                      <option value="iron">Iron</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="market-amount"
                    className="block text-[11px] text-[#9fa6b2] mb-1"
                  >
                    Amount to Sell (Receive{' '}
                    <span className="font-mono tabular-nums text-[#ece5d6]">
                      {Math.floor(tradeAmount * marketRate)}
                    </span>{' '}
                    {buyResource})
                  </label>
                  <input
                    id="market-amount"
                    type="number"
                    min={10}
                    max={Math.max(10, Math.floor(selectedVillage.resources[sellResource]))}
                    value={tradeAmount}
                    onChange={(e) =>
                      setTradeAmount(
                        Math.max(0, Math.floor(Number(e.target.value) || 0))
                      )
                    }
                    className="w-full rounded-[4px] border border-[rgba(226,217,198,0.18)] bg-[#0c1016] px-2.5 py-1.5 font-mono tabular-nums text-xs text-[#ece5d6]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={
                    selectedVillage.buildings.market < 1 ||
                    sellResource === buyResource ||
                    tradeAmount <= 0 ||
                    selectedVillage.resources[sellResource] < tradeAmount
                  }
                  className="w-full rounded-[6px] bg-[#d49a35] py-2 text-xs font-semibold text-[#0c1016] hover:bg-[#e2aa47] disabled:opacity-45 disabled:cursor-not-allowed transition"
                >
                  {selectedVillage.buildings.market < 1
                    ? 'Build Market Lv1 to Trade'
                    : 'Execute Exchange'}
                </button>
              </form>

              {/* Rename Village */}
              <form
                onSubmit={handleRenameSubmit}
                className="pt-3 border-t border-[rgba(226,217,198,0.1)] space-y-2"
              >
                <label
                  htmlFor="rename-village-input"
                  className="block text-[11px] text-[#9fa6b2]"
                >
                  Settlement Charter Name
                </label>
                <div className="flex gap-2">
                  <input
                    id="rename-village-input"
                    type="text"
                    dir="auto"
                    maxLength={28}
                    value={renameDraft}
                    onChange={(e) => setRenameDraft(e.target.value)}
                    className="flex-1 rounded-[4px] border border-[rgba(226,217,198,0.18)] bg-[#0c1016] px-2.5 py-1.5 text-xs text-[#ece5d6]"
                  />
                  <button
                    type="submit"
                    className="rounded-[4px] border border-[rgba(226,217,198,0.2)] bg-[#1a2230] px-3 py-1.5 text-xs font-medium text-[#ece5d6] hover:bg-[#212b3d] transition"
                  >
                    Rename
                  </button>
                </div>
              </form>
            </section>

            {/* Village Specialization Policies */}
            <section className="rounded-[8px] border border-[rgba(226,217,198,0.16)] bg-[#131923] p-4 space-y-3">
              <div>
                <h3 className="text-sm font-semibold text-[#ece5d6]">
                  Village Specialization Policy
                </h3>
                <p className="text-xs text-[#9fa6b2]">
                  Tune civic focus between extraction, fortification, and military
                  muster.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {activePolicies.map((pol) => {
                  const active = selectedVillage.policy === pol.id;
                  return (
                    <button
                      key={pol.id}
                      type="button"
                      onClick={() =>
                        executeCommand({
                          type: 'SET_POLICY',
                          villageId: selectedVillage.id,
                          policy: pol.id as VillagePolicy,
                        })
                      }
                      aria-pressed={active}
                      className={`rounded-[6px] border p-3 text-left transition space-y-1 ${
                        active
                          ? 'border-[#d49a35] bg-[rgba(212,154,53,0.15)]'
                          : 'border-[rgba(226,217,198,0.14)] bg-[#1a2230]/75 hover:border-[rgba(226,217,198,0.28)]'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-[#ece5d6]">
                          {pol.name}
                        </span>
                        {active && (
                          <span className="text-[10px] font-mono uppercase text-[#d49a35]">
                            Active
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-[#9fa6b2] leading-snug">
                        {pol.description}
                      </p>
                    </button>
                  );
                })}
              </div>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
