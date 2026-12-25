import {
  BUILDINGS,
  POLICY_DEFS,
  UNIT_IDS,
  getFactionVillages,
  getVillageEffectivePopCap,
  getVillagePopUsed,
  type FactionId,
} from '../engine';
import { useGameStore } from '../state/useGameStore';
import { CrownIcon, EmpireIcon, SwordIcon } from './Icons';

const RIVAL_HOUSE_IDS: FactionId[] = [
  'faction_vane',
  'faction_mirelle',
  'faction_thorne',
];

export function EmpireView() {
  const {
    gameState,
    playerVillages,
    setSelectedVillageId,
    setSelectedTile,
    setActiveView,
  } = useGameStore();

  const nonBarbarianVillages = Object.values(gameState.villages).filter(
    (v) => v.ownerId !== 'faction_barbarian'
  );
  const totalNonBarbarian = Math.max(1, nonBarbarianVillages.length);
  const sharePct = Math.round(
    (playerVillages.length / totalNonBarbarian) * 100
  );
  const rivalHousesRemaining = RIVAL_HOUSE_IDS.filter(
    (fId) => getFactionVillages(gameState, fId).length > 0
  ).length;

  const barbarianCount = getFactionVillages(
    gameState,
    'faction_barbarian'
  ).length;

  return (
    <div className="flex-1 min-w-0 min-h-0 overflow-y-auto bg-[#0c1016] p-3 sm:p-5">
      <div className="max-w-6xl mx-auto space-y-5">
        {/* Victory Progress Banner */}
        <section className="rounded-[8px] border border-[rgba(212,154,53,0.4)] bg-[#131923] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <EmpireIcon size={18} className="text-[#d49a35]" />
              <div>
                <h1 className="text-base font-semibold text-[#ece5d6]">
                  Imperial Ledger &amp; Sovereignty Progress
                </h1>
                <p className="text-xs text-[#9fa6b2]">
                  Victory: Control 55% of non-barbarian villages (minimum 6
                  holdings) or eliminate all 3 Rival Noble Houses.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 font-mono tabular-nums text-xs">
              <span className="rounded bg-[#1a2230] border border-[rgba(226,217,198,0.14)] px-2.5 py-1 text-[#ece5d6]">
                Share: <strong className="text-[#d49a35]">{sharePct}%</strong> /
                55%
              </span>
              <span className="rounded bg-[#1a2230] border border-[rgba(226,217,198,0.14)] px-2.5 py-1 text-[#ece5d6]">
                Holdings:{' '}
                <strong className="text-[#d49a35]">
                  {playerVillages.length}
                </strong>{' '}
                / 6
              </span>
              <span className="rounded bg-[#1a2230] border border-[rgba(226,217,198,0.14)] px-2.5 py-1 text-[#ece5d6]">
                Rivals Left:{' '}
                <strong className="text-[#ece5d6]">
                  {rivalHousesRemaining}
                </strong>
              </span>
            </div>
          </div>

          <div className="h-2 rounded-full bg-[#0c1016] overflow-hidden border border-[rgba(226,217,198,0.1)]">
            <div
              className="h-full bg-[#d49a35]"
              style={{ width: `${Math.min(100, Math.round((sharePct / 55) * 100))}%` }}
            />
          </div>
        </section>

        {/* Rival Noble Houses Standings */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {RIVAL_HOUSE_IDS.map((fId) => {
            const fac = gameState.factions[fId];
            const count = getFactionVillages(gameState, fId).length;
            return (
              <div
                key={fId}
                className="rounded-[8px] border border-[rgba(226,217,198,0.14)] bg-[#131923] p-3.5 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="h-3 w-3 rounded-full shrink-0"
                      style={{ backgroundColor: fac?.color ?? '#9fa6b2' }}
                    />
                    <span className="text-xs font-semibold text-[#ece5d6] truncate">
                      {fac?.name ?? fId}
                    </span>
                  </div>
                  <span className="font-mono tabular-nums text-xs text-[#ece5d6]">
                    {count} {count === 1 ? 'village' : 'villages'}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px] text-[#9fa6b2]">
                  <span className="capitalize">{fac?.personality ?? 'rival'}</span>
                  <span
                    className={
                      count === 0 ? 'text-[#34a876]' : 'text-[#9fa6b2]'
                    }
                  >
                    {count === 0 ? 'Eliminated' : 'Active'}
                  </span>
                </div>
              </div>
            );
          })}

          <div className="rounded-[8px] border border-[rgba(226,217,198,0.14)] bg-[#131923] p-3.5 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <SwordIcon size={13} className="text-[#8b6b4a]" />
                <span className="text-xs font-semibold text-[#ece5d6]">
                  Barbarian Holds
                </span>
              </div>
              <span className="font-mono tabular-nums text-xs text-[#ece5d6]">
                {barbarianCount}
              </span>
            </div>
            <div className="text-[11px] text-[#9fa6b2]">
              Neutral fortified strongholds for raids &amp; annexation.
            </div>
          </div>
        </section>

        {/* Multi-Village Empire Ledger */}
        <section className="rounded-[8px] border border-[rgba(226,217,198,0.16)] bg-[#131923] overflow-hidden">
          <div className="px-4 py-3 border-b border-[rgba(226,217,198,0.12)] flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#ece5d6]">
              Crownlands Holdings ({playerVillages.length})
            </h2>
            <span className="font-mono tabular-nums text-xs text-[#9fa6b2]">
              Battles Won: {gameState.stats.battlesWon} | Ruins:{' '}
              {gameState.stats.ruinsExplored}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[rgba(226,217,198,0.12)] bg-[#0c1016]/50 text-[10px] uppercase tracking-wider text-[#9fa6b2]">
                  <th className="py-2.5 px-3">Settlement</th>
                  <th className="py-2.5 px-2.5">Coords</th>
                  <th className="py-2.5 px-2.5">HQ / Wall</th>
                  <th className="py-2.5 px-2.5">Resources (W/C/I)</th>
                  <th className="py-2.5 px-2.5">Pop</th>
                  <th className="py-2.5 px-2.5">Loyalty</th>
                  <th className="py-2.5 px-2.5">Garrison</th>
                  <th className="py-2.5 px-2.5">Policy / Queue</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[rgba(226,217,198,0.08)] font-mono tabular-nums">
                {playerVillages.map((v) => {
                  const popUsed = getVillagePopUsed(gameState, v.id);
                  const popCap = getVillageEffectivePopCap(gameState, v);
                  const garrisonTotal = UNIT_IDS.reduce(
                    (sum, u) => sum + (v.garrison[u] ?? 0),
                    0
                  );
                  const activeBuild = v.buildQueue[0];

                  return (
                    <tr key={v.id} className="hover:bg-[#1a2230]/55">
                      <td className="py-2.5 px-3 font-sans font-semibold text-[#ece5d6]">
                        <span className="inline-flex items-center gap-1.5">
                          {v.isCapital && (
                            <CrownIcon
                              size={13}
                              className="text-[#d49a35] shrink-0"
                            />
                          )}
                          <span>{v.name}</span>
                        </span>
                      </td>
                      <td className="py-2.5 px-2.5 text-[#9fa6b2]">
                        ({v.x},{v.y})
                      </td>
                      <td className="py-2.5 px-2.5 text-[#ece5d6]">
                        {v.buildings.headquarters} / {v.buildings.wall}
                      </td>
                      <td className="py-2.5 px-2.5">
                        <span className="text-[#6aa86f]">
                          {Math.floor(v.resources.wood)}
                        </span>{' '}
                        /{' '}
                        <span className="text-[#c87d52]">
                          {Math.floor(v.resources.clay)}
                        </span>{' '}
                        /{' '}
                        <span className="text-[#8ea3b8]">
                          {Math.floor(v.resources.iron)}
                        </span>
                      </td>
                      <td className="py-2.5 px-2.5 text-[#ece5d6]">
                        {popUsed}/{popCap}
                      </td>
                      <td
                        className={`py-2.5 px-2.5 ${
                          v.loyalty <= 35 ? 'text-[#dc4a4a]' : 'text-[#34a876]'
                        }`}
                      >
                        {v.loyalty}
                      </td>
                      <td className="py-2.5 px-2.5 text-[#ece5d6]">
                        {garrisonTotal}
                      </td>
                      <td className="py-2.5 px-2.5 font-sans text-[#9fa6b2]">
                        <div>{POLICY_DEFS[v.policy].name}</div>
                        {activeBuild && (
                          <div className="text-[10px] text-[#d49a35] font-mono">
                            {BUILDINGS[activeBuild.buildingId].shortName} Lv
                            {activeBuild.targetLevel} (
                            {activeBuild.remainingTicks}t)
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-sans">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedVillageId(v.id);
                              setActiveView('village');
                            }}
                            className="rounded border border-[rgba(212,154,53,0.45)] bg-[rgba(212,154,53,0.14)] px-2 py-1 text-[11px] font-semibold text-[#d49a35] hover:bg-[rgba(212,154,53,0.25)] transition"
                          >
                            Precinct
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedVillageId(v.id);
                              setSelectedTile({ x: v.x, y: v.y });
                              setActiveView('map');
                            }}
                            className="rounded border border-[rgba(226,217,198,0.18)] bg-[#1a2230] px-2 py-1 text-[11px] font-medium text-[#ece5d6] hover:bg-[#212b3d] transition"
                          >
                            Map
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
