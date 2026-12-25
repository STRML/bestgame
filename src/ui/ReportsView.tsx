import { SpriteImage } from '../sprites';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BUILDING_IDS,
  BUILDINGS,
  RELICS,
  UNIT_IDS,
  UNITS,
  createSampleSiegeReport,
  type BattleReplayContext,
  type BattleReport,
  type EspionageReport,
  type GameState,
  type ReportItem,
  type RuinReport,
  type UnitId,
} from '../engine';
import { useGameStore } from '../state/useGameStore';
import { BattleReplayPlayer, BattleReplayTheater } from './BattleReplayPlayer';
import { PlayIcon, ReportsIcon, RuinIcon, ScoutEyeIcon, SwordIcon } from './Icons';

type ReportFilter = 'all' | 'battle' | 'espionage' | 'ruin' | 'info';

function buildReplayContext(
  gameState: GameState,
  report: BattleReport
): BattleReplayContext {
  const tile =
    gameState.tiles[report.targetY * gameState.mapWidth + report.targetX];
  const attacker = gameState.factions[report.attackerFactionId];
  const defender = gameState.factions[report.defenderFactionId];
  const village = gameState.villages[report.targetVillageId];
  return {
    terrain: tile?.terrain,
    attackerName: attacker?.name ?? report.attackerFactionId,
    defenderName: defender?.name ?? report.defenderFactionId,
    attackerColor: attacker?.color ?? '#d49a35',
    defenderColor: defender?.color ?? '#8ea3b8',
    villageHqLevel: village?.buildings.headquarters,
  };
}

function WatchSampleButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1.5 rounded-[6px] border border-[#d49a35] bg-[rgba(212,154,53,0.16)] px-2.5 py-1.5 text-xs font-semibold text-[#f3d9a4] shadow-[0_0_12px_rgba(212,154,53,0.2)] hover:bg-[rgba(212,154,53,0.28)] transition"
    >
      <PlayIcon size={11} />
      Watch Sample Siege
    </button>
  );
}

function BattleReportDetail({
  report,
  factionName,
  replayContext,
  stillMode,
}: {
  report: BattleReport;
  factionName: (id: string) => string;
  replayContext: BattleReplayContext;
  stillMode: boolean;
}) {
  const involvedUnits = UNIT_IDS.filter(
    (u) =>
      (report.attackerInitial[u] ?? 0) > 0 ||
      (report.defenderInitial[u] ?? 0) > 0
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[rgba(226,217,198,0.12)] pb-3">
        <div>
          <div className="text-xs font-mono tabular-nums text-[#9fa6b2]">
            Tick {report.tick} | ({report.targetX}, {report.targetY}) | Mission:{' '}
            <span className="uppercase">{report.mission}</span>
          </div>
          <h3 className="text-base font-semibold text-[#ece5d6] mt-0.5">
            {report.title}
          </h3>
        </div>
        <span
          className={`rounded px-2 py-0.5 text-[11px] font-semibold uppercase ${
            report.outcome === 'attacker_win'
              ? 'bg-[rgba(52,168,118,0.2)] text-[#34a876]'
              : report.outcome === 'defender_win'
              ? 'bg-[rgba(220,74,74,0.2)] text-[#dc4a4a]'
              : 'bg-[rgba(75,143,226,0.2)] text-[#4b8fe2]'
          }`}
        >
          {report.outcome.replace(/_/g, ' ')}
        </span>
      </div>

      <p className="text-xs text-[#ece5d6] leading-relaxed">{report.summary}</p>

      <BattleReplayPlayer
        report={report}
        context={replayContext}
        autoPlay
        stillMode={stillMode}
      />

      {/* Siege, Loot, Loyalty Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 font-mono tabular-nums text-xs">
        <div className="rounded-[6px] border border-[rgba(226,217,198,0.12)] bg-[#0c1016]/70 p-2.5">
          <div className="text-[10px] uppercase text-[#9fa6b2]">
            Fortification &amp; Siege
          </div>
          <div className="text-[#ece5d6] mt-1">
            Wall: Lv{report.wallBefore} -&gt; Lv{report.wallAfter}
          </div>
          {report.damagedBuilding && (
            <div className="text-[#d49a35] mt-0.5">
              {BUILDINGS[report.damagedBuilding.buildingId].shortName}: Lv
              {report.damagedBuilding.before} -&gt; Lv
              {report.damagedBuilding.after}
            </div>
          )}
        </div>

        <div className="rounded-[6px] border border-[rgba(226,217,198,0.12)] bg-[#0c1016]/70 p-2.5">
          <div className="text-[10px] uppercase text-[#9fa6b2]">
            Plundered Resources
          </div>
          <div className="mt-1 flex items-center gap-2">
            <span className="text-[#6aa86f]">{report.plunder.wood}W</span>
            <span className="text-[#c87d52]">{report.plunder.clay}C</span>
            <span className="text-[#8ea3b8]">{report.plunder.iron}I</span>
          </div>
        </div>

        <div className="rounded-[6px] border border-[rgba(226,217,198,0.12)] bg-[#0c1016]/70 p-2.5">
          <div className="text-[10px] uppercase text-[#9fa6b2]">
            Village Loyalty
          </div>
          <div className="text-[#ece5d6] mt-1">
            {report.loyaltyBefore} -&gt; {report.loyaltyAfter}
            {report.conquered ? ' (Annexed)' : ''}
          </div>
        </div>
      </div>

      {/* Combat Forces Table */}
      <div className="rounded-[6px] border border-[rgba(226,217,198,0.14)] bg-[#0c1016]/75 overflow-x-auto">
        <table className="w-full text-left text-xs font-mono tabular-nums">
          <thead>
            <tr className="border-b border-[rgba(226,217,198,0.12)] text-[10px] uppercase text-[#9fa6b2]">
              <th className="py-2 px-2.5 font-sans">Unit</th>
              <th className="py-2 px-2 text-right">
                {factionName(report.attackerFactionId)} Sent
              </th>
              <th className="py-2 px-2 text-right text-[#dc4a4a]">Lost</th>
              <th className="py-2 px-2 text-right text-[#34a876]">Left</th>
              <th className="py-2 px-2 text-right">
                {factionName(report.defenderFactionId)} Def
              </th>
              <th className="py-2 px-2 text-right text-[#dc4a4a]">Lost</th>
              <th className="py-2 px-2.5 text-right text-[#34a876]">Left</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[rgba(226,217,198,0.08)]">
            {involvedUnits.map((uId: UnitId) => (
              <tr key={uId}>
                <td className="py-1.5 px-2.5 font-sans text-[#ece5d6]">
                  <span className="flex items-center gap-1.5">
                    <SpriteImage sprite={{ kind: 'unit', id: uId }} size={24} />
                    {UNITS[uId].name}
                  </span>
                </td>
                <td className="py-1.5 px-2 text-right text-[#ece5d6]">
                  {report.attackerInitial[uId] ?? 0}
                </td>
                <td className="py-1.5 px-2 text-right text-[#dc4a4a]">
                  {report.attackerLost[uId] ?? 0}
                </td>
                <td className="py-1.5 px-2 text-right text-[#34a876]">
                  {report.attackerRemaining[uId] ?? 0}
                </td>
                <td className="py-1.5 px-2 text-right text-[#ece5d6]">
                  {report.defenderInitial[uId] ?? 0}
                </td>
                <td className="py-1.5 px-2 text-right text-[#dc4a4a]">
                  {report.defenderLost[uId] ?? 0}
                </td>
                <td className="py-1.5 px-2.5 text-right text-[#34a876]">
                  {report.defenderRemaining[uId] ?? 0}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function EspionageReportDetail({ report }: { report: EspionageReport }) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[rgba(226,217,198,0.12)] pb-3">
        <div>
          <div className="text-xs font-mono tabular-nums text-[#9fa6b2]">
            Tick {report.tick} | ({report.targetX}, {report.targetY})
          </div>
          <h3 className="text-base font-semibold text-[#ece5d6] mt-0.5">
            {report.title}
          </h3>
        </div>
        <span
          className={`rounded px-2 py-0.5 text-[11px] font-semibold uppercase ${
            report.success
              ? 'bg-[rgba(52,168,118,0.2)] text-[#34a876]'
              : 'bg-[rgba(220,74,74,0.2)] text-[#dc4a4a]'
          }`}
        >
          {report.success ? 'Intel Recovered' : 'Intercepted'}
        </span>
      </div>

      <p className="text-xs text-[#ece5d6]">{report.summary}</p>

      <div className="grid grid-cols-3 gap-2 font-mono tabular-nums text-xs rounded-[6px] border border-[rgba(226,217,198,0.12)] bg-[#0c1016]/70 p-3">
        <div>
          <div className="text-[10px] text-[#9fa6b2]">Sent</div>
          <div className="text-[#ece5d6]">{report.scoutsSent}</div>
        </div>
        <div>
          <div className="text-[10px] text-[#9fa6b2]">Lost</div>
          <div className="text-[#dc4a4a]">{report.scoutsLost}</div>
        </div>
        <div>
          <div className="text-[10px] text-[#9fa6b2]">Returned</div>
          <div className="text-[#34a876]">{report.scoutsReturned}</div>
        </div>
      </div>

      {report.success && report.revealedResources && (
        <div className="space-y-3">
          <div className="rounded-[6px] border border-[rgba(226,217,198,0.14)] bg-[#0c1016]/70 p-3">
            <div className="text-[10px] uppercase text-[#9fa6b2] mb-1.5">
              Warehouse &amp; Loyalty
            </div>
            <div className="flex flex-wrap gap-4 font-mono tabular-nums text-xs">
              <span className="text-[#6aa86f]">
                Wood {Math.floor(report.revealedResources.wood)}
              </span>
              <span className="text-[#c87d52]">
                Clay {Math.floor(report.revealedResources.clay)}
              </span>
              <span className="text-[#8ea3b8]">
                Iron {Math.floor(report.revealedResources.iron)}
              </span>
              <span className="text-[#d49a35]">
                Loyalty {report.revealedLoyalty ?? 100}
              </span>
            </div>
          </div>

          {report.revealedBuildings && (
            <div className="rounded-[6px] border border-[rgba(226,217,198,0.14)] bg-[#0c1016]/70 p-3">
              <div className="text-[10px] uppercase text-[#9fa6b2] mb-1.5">
                Observed Infrastructure
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 font-mono tabular-nums text-xs">
                {BUILDING_IDS.filter(
                  (bId) => (report.revealedBuildings?.[bId] ?? 0) > 0
                ).map((bId) => (
                  <div
                    key={bId}
                    className="flex justify-between rounded bg-[#1a2230] px-2 py-1"
                  >
                    <span className="text-[#9fa6b2] truncate mr-1">
                      {BUILDINGS[bId].name}
                    </span>
                    <span className="text-[#ece5d6] shrink-0">
                      Lv{report.revealedBuildings?.[bId] ?? 0}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {report.revealedGarrison && (
            <div className="rounded-[6px] border border-[rgba(226,217,198,0.14)] bg-[#0c1016]/70 p-3">
              <div className="text-[10px] uppercase text-[#9fa6b2] mb-1.5">
                Observed Garrison
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 font-mono tabular-nums text-xs">
                {UNIT_IDS.filter(
                  (u) => (report.revealedGarrison?.[u] ?? 0) > 0
                ).map((u) => (
                  <div
                    key={u}
                    className="flex items-center gap-1 rounded bg-[#1a2230] px-2 py-1"
                  >
                    <SpriteImage sprite={{ kind: 'unit', id: u }} size={24} />
                    <span className="flex-1 min-w-0 font-sans text-[#9fa6b2]">{UNITS[u].name}</span>
                    <span className="text-[#ece5d6]">
                      {report.revealedGarrison?.[u] ?? 0}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function RuinReportDetail({ report }: { report: RuinReport }) {
  return (
    <div className="space-y-4">
      <div className="border-b border-[rgba(226,217,198,0.12)] pb-3">
        <div className="text-xs font-mono tabular-nums text-[#9fa6b2]">
          Tick {report.tick} | ({report.targetX}, {report.targetY}) |{' '}
          {report.ruinName}
        </div>
        <h3 className="text-base font-semibold text-[#ece5d6] mt-0.5">
          {report.title}
        </h3>
      </div>

      <p className="text-xs text-[#ece5d6] leading-relaxed">{report.summary}</p>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
        <div className="rounded-[6px] border border-[rgba(226,217,198,0.14)] bg-[#0c1016]/70 p-3 font-mono tabular-nums">
          <div className="text-[10px] uppercase text-[#9fa6b2] mb-1">
            Recovered Vault Loot
          </div>
          <div className="flex gap-3">
            <span className="text-[#6aa86f]">{report.loot.wood}W</span>
            <span className="text-[#c87d52]">{report.loot.clay}C</span>
            <span className="text-[#8ea3b8]">{report.loot.iron}I</span>
          </div>
        </div>

        {report.relicId && (
          <div className="rounded-[6px] border border-[rgba(212,154,53,0.4)] bg-[rgba(212,154,53,0.12)] p-3">
            <div className="text-[10px] uppercase text-[#d49a35] mb-0.5">
              Relic Claimed
            </div>
            <div className="font-semibold text-[#ece5d6]">
              {RELICS[report.relicId].name}
            </div>
            <div className="text-[11px] text-[#9fa6b2]">
              {RELICS[report.relicId].description}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function ReportsView() {
  const {
    gameState,
    executeCommand,
    setSelectedTile,
    setActiveView,
    preferences,
    focusedReportId,
    clearFocusedReport,
  } = useGameStore();

  const [filter, setFilter] = useState<ReportFilter>('all');
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'reports' | 'chronicle'>('reports');
  const [sampleOpen, setSampleOpen] = useState<boolean>(false);
  const sample = useMemo(
    () => (sampleOpen ? createSampleSiegeReport() : null),
    [sampleOpen]
  );
  const detailRef = useRef<HTMLDivElement | null>(null);

  // Jump to a battle report requested from a toast's Watch button.
  useEffect(() => {
    if (!focusedReportId) return;
    const rep = gameState.reports.find((r) => r.id === focusedReportId);
    setActiveTab('reports');
    setFilter('all');
    if (rep) {
      setSelectedReportId(rep.id);
      if (!rep.read) {
        executeCommand({ type: 'MARK_REPORT_READ', reportId: rep.id });
      }
      window.requestAnimationFrame(() => {
        detailRef.current?.scrollIntoView({ block: 'start' });
      });
    }
    clearFocusedReport();
  }, [focusedReportId, gameState.reports, executeCommand, clearFocusedReport]);

  const orderedReports = useMemo(() => {
    const list = [...gameState.reports].reverse();
    if (filter === 'all') return list;
    return list.filter((r) => r.kind === filter);
  }, [gameState.reports, filter]);

  const activeReport: ReportItem | undefined = useMemo(() => {
    if (orderedReports.length === 0) return undefined;
    return (
      orderedReports.find((r) => r.id === selectedReportId) ?? orderedReports[0]
    );
  }, [orderedReports, selectedReportId]);

  const orderedChronicle = useMemo(
    () => [...gameState.chronicle].reverse(),
    [gameState.chronicle]
  );

  const factionName = (id: string) =>
    gameState.factions[id]?.name ?? id;

  const replayContext =
    activeReport?.kind === 'battle'
      ? buildReplayContext(gameState, activeReport)
      : null;

  const handleSelectReport = (rep: ReportItem) => {
    setSelectedReportId(rep.id);
    if (!rep.read) {
      executeCommand({ type: 'MARK_REPORT_READ', reportId: rep.id });
    }
  };

  const handleMarkAllRead = () => {
    for (const r of gameState.reports) {
      if (!r.read) {
        executeCommand({ type: 'MARK_REPORT_READ', reportId: r.id });
      }
    }
  };

  return (
    <div className="flex-1 min-w-0 min-h-0 overflow-y-auto bg-[#0c1016] p-3 sm:p-5">
      <div className="max-w-6xl mx-auto space-y-4">
        {/* Header Bar */}
        <div className="rounded-[8px] border border-[rgba(226,217,198,0.16)] bg-[#131923] p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <ReportsIcon size={18} className="text-[#d49a35]" />
            <div>
              <h1 className="text-base font-semibold text-[#ece5d6]">
                Dispatch Reports &amp; Chronicle
              </h1>
              <p className="text-xs text-[#9fa6b2]">
                Battle logs, scout intel, ruin expeditions, and realm history.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <WatchSampleButton onClick={() => setSampleOpen(true)} />
            <div className="inline-flex rounded-[6px] border border-[rgba(226,217,198,0.16)] bg-[#1a2230] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setActiveTab('reports')}
                className={`px-3 py-1 rounded-[4px] font-medium transition ${
                  activeTab === 'reports'
                    ? 'bg-[#d49a35] text-[#0c1016] font-semibold'
                    : 'text-[#9fa6b2] hover:text-[#ece5d6]'
                }`}
              >
                Reports ({gameState.reports.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('chronicle')}
                className={`px-3 py-1 rounded-[4px] font-medium transition ${
                  activeTab === 'chronicle'
                    ? 'bg-[#d49a35] text-[#0c1016] font-semibold'
                    : 'text-[#9fa6b2] hover:text-[#ece5d6]'
                }`}
              >
                Chronicle ({gameState.chronicle.length})
              </button>
            </div>

            {activeTab === 'reports' && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                className="rounded-[6px] border border-[rgba(226,217,198,0.18)] bg-[#1a2230] px-2.5 py-1.5 text-xs font-medium text-[#ece5d6] hover:bg-[#212b3d] transition"
              >
                Mark All Read
              </button>
            )}
          </div>
        </div>

        {activeTab === 'chronicle' ? (
          <section className="rounded-[8px] border border-[rgba(226,217,198,0.16)] bg-[#131923] divide-y divide-[rgba(226,217,198,0.08)]">
            {orderedChronicle.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#9fa6b2]">
                No major chronicle events recorded yet.
              </div>
            ) : (
              orderedChronicle.map((entry) => (
                <div
                  key={entry.id}
                  className="p-3 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-mono tabular-nums text-[11px] text-[#d49a35] shrink-0">
                      T{entry.tick}
                    </span>
                    <span className="rounded bg-[#1a2230] px-1.5 py-0.5 text-[10px] uppercase text-[#9fa6b2] shrink-0">
                      {entry.kind}
                    </span>
                    <span className="text-[#ece5d6]">{entry.text}</span>
                  </div>
                  {entry.x !== undefined && entry.y !== undefined && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedTile({ x: entry.x!, y: entry.y! });
                        setActiveView('map');
                      }}
                      className="font-mono tabular-nums text-[11px] text-[#d49a35] hover:underline shrink-0"
                    >
                      ({entry.x},{entry.y})
                    </button>
                  )}
                </div>
              ))
            )}
          </section>
        ) : (
          <div className="space-y-3">
            {/* Filter Bar */}
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'battle', label: 'Combat' },
                  { id: 'espionage', label: 'Espionage' },
                  { id: 'ruin', label: 'Ruins' },
                  { id: 'info', label: 'Info' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilter(f.id)}
                  className={`rounded-[6px] px-3 py-1 text-xs font-medium border transition ${
                    filter === f.id
                      ? 'border-[#d49a35] bg-[rgba(212,154,53,0.16)] text-[#ece5d6]'
                      : 'border-[rgba(226,217,198,0.14)] bg-[#131923] text-[#9fa6b2] hover:text-[#ece5d6]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {orderedReports.length === 0 ? (
              <div className="rounded-[8px] border border-[rgba(226,217,198,0.16)] bg-[#131923] p-8 text-center text-xs text-[#9fa6b2] space-y-3">
                <p>
                  No reports match this filter yet. Dispatch Scouts, Expeditions, or
                  Armies from the Continent Map to generate reports.
                </p>
                <p>
                  Curious how battles play out? Watch a full siege unfold in the
                  auto-battler theater.
                </p>
                <WatchSampleButton onClick={() => setSampleOpen(true)} />
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
                {/* Report List */}
                <div className="lg:col-span-5 rounded-[8px] border border-[rgba(226,217,198,0.16)] bg-[#131923] max-h-[520px] overflow-y-auto divide-y divide-[rgba(226,217,198,0.08)]">
                  {orderedReports.map((rep) => {
                    const isSelected = activeReport?.id === rep.id;
                    return (
                      <button
                        key={rep.id}
                        type="button"
                        onClick={() => handleSelectReport(rep)}
                        className={`w-full text-left p-3 flex items-start gap-2.5 transition ${
                          isSelected
                            ? 'bg-[rgba(212,154,53,0.14)]'
                            : 'hover:bg-[#1a2230]/80'
                        }`}
                      >
                        <span className="mt-0.5 shrink-0">
                          {rep.kind === 'battle' ? (
                            <SwordIcon size={14} className="text-[#dc4a4a]" />
                          ) : rep.kind === 'espionage' ? (
                            <ScoutEyeIcon
                              size={14}
                              className="text-[#4b8fe2]"
                            />
                          ) : rep.kind === 'ruin' ? (
                            <RuinIcon size={14} className="text-[#5eead4]" />
                          ) : (
                            <ReportsIcon
                              size={14}
                              className="text-[#9fa6b2]"
                            />
                          )}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`text-xs truncate ${
                                rep.read
                                  ? 'font-medium text-[#ece5d6]'
                                  : 'font-bold text-[#d49a35]'
                              }`}
                            >
                              {rep.title}
                            </span>
                            <span className="font-mono tabular-nums text-[10px] text-[#9fa6b2] shrink-0">
                              T{rep.tick}
                            </span>
                          </div>
                          <div className="text-[11px] text-[#9fa6b2] truncate mt-0.5">
                            {rep.summary}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Report Detail Pane */}
                <div
                  ref={detailRef}
                  className="lg:col-span-7 min-w-0 scroll-mt-3 rounded-[8px] border border-[rgba(226,217,198,0.16)] bg-[#131923] p-3 sm:p-4"
                >
                  {activeReport ? (
                    activeReport.kind === 'battle' && replayContext ? (
                      <BattleReportDetail
                        report={activeReport}
                        factionName={factionName}
                        replayContext={replayContext}
                        stillMode={preferences.stillMode}
                      />
                    ) : activeReport.kind === 'espionage' ? (
                      <EspionageReportDetail report={activeReport} />
                    ) : activeReport.kind === 'ruin' ? (
                      <RuinReportDetail report={activeReport} />
                    ) : (
                      <div className="space-y-3">
                        <div className="text-xs font-mono tabular-nums text-[#9fa6b2]">
                          Tick {activeReport.tick} | ({activeReport.targetX},{' '}
                          {activeReport.targetY})
                        </div>
                        <h3 className="text-base font-semibold text-[#ece5d6]">
                          {activeReport.title}
                        </h3>
                        <p className="text-xs text-[#ece5d6] leading-relaxed">
                          {activeReport.summary}
                        </p>
                      </div>
                    )
                  ) : null}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
      {sample && (
        <BattleReplayTheater
          report={sample.report}
          context={sample.context}
          stillMode={preferences.stillMode}
          onClose={() => setSampleOpen(false)}
        />
      )}
    </div>
  );
}
