import {
  RELICS,
  TECHS,
  TECH_IDS,
  hasResources,
  type TechBranch,
} from '../engine';
import { useGameStore } from '../state/useGameStore';
import { RuinIcon, TechIcon } from './Icons';

const BRANCHES: { id: TechBranch; title: string; subtitle: string }[] = [
  {
    id: 'reconnaissance',
    title: 'Reconnaissance',
    subtitle: 'Fog-of-War radius & scout stealth survival.',
  },
  {
    id: 'economy',
    title: 'Economy & Logistics',
    subtitle: 'Population headroom, march speed & market rates.',
  },
  {
    id: 'warfare',
    title: 'Warfare & Siege',
    subtitle: 'Melee offense, armor barding & siege engines.',
  },
  {
    id: 'imperialism',
    title: 'Imperialism',
    subtitle: 'Noble decrees, loyalty pressure & mint efficiency.',
  },
];

export function TechView() {
  const { gameState, selectedVillage, executeCommand } = useGameStore();
  const faction = gameState.factions[gameState.playerFactionId];
  const activeResearch = faction?.activeResearch ?? null;
  const completed = faction?.completedTechs ?? [];
  const relics = faction?.relics ?? [];

  return (
    <div className="flex-1 min-w-0 min-h-0 overflow-y-auto bg-[#0c1016] p-3 sm:p-5">
      <div className="max-w-6xl mx-auto space-y-5">
        {/* Header & Active Research Progress */}
        <div className="rounded-[8px] border border-[rgba(226,217,198,0.16)] bg-[#131923] p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <TechIcon size={18} className="text-[#d49a35]" />
            <div>
              <h1 className="text-base font-semibold text-[#ece5d6]">
                Empire Doctrine &amp; Relics
              </h1>
              <p className="text-xs text-[#9fa6b2]">
                Mastered Doctrines apply across every settlement in Crownlands.
                {selectedVillage
                  ? ` Research funded from ${selectedVillage.name}.`
                  : ''}
              </p>
            </div>
          </div>

          <div className="min-w-[230px] rounded-[6px] border border-[rgba(226,217,198,0.14)] bg-[#0c1016]/75 p-2.5">
            {activeResearch ? (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#d49a35]">
                    {TECHS[activeResearch.techId].name}
                  </span>
                  <span className="font-mono tabular-nums text-[#ece5d6]">
                    {activeResearch.progressTicks}/{activeResearch.totalTicks}t
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-[#1a2230] overflow-hidden">
                  <div
                    className="h-full bg-[#d49a35]"
                    style={{
                      width: `${Math.min(
                        100,
                        Math.round(
                          (activeResearch.progressTicks /
                            Math.max(1, activeResearch.totalTicks)) *
                            100
                        )
                      )}%`,
                    }}
                  />
                </div>
              </div>
            ) : (
              <div className="text-xs text-[#9fa6b2]">
                No Doctrine currently in research. Mastered:{' '}
                <span className="font-mono tabular-nums text-[#ece5d6]">
                  {completed.length}/{TECH_IDS.length}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* 4-Branch Tech Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {BRANCHES.map((branch) => {
            const branchTechs = TECH_IDS.map((id) => TECHS[id]).filter(
              (t) => t.branch === branch.id
            );

            return (
              <section
                key={branch.id}
                className="rounded-[8px] border border-[rgba(226,217,198,0.16)] bg-[#131923] p-4 space-y-3"
              >
                <div className="border-b border-[rgba(226,217,198,0.1)] pb-2">
                  <h2 className="text-sm font-semibold text-[#ece5d6]">
                    {branch.title}
                  </h2>
                  <p className="text-[11px] text-[#9fa6b2]">
                    {branch.subtitle}
                  </p>
                </div>

                <div className="space-y-2.5">
                  {branchTechs.map((tech) => {
                    const isDone = completed.includes(tech.id);
                    const isActive = activeResearch?.techId === tech.id;
                    const prereqMet =
                      !tech.requiresTech ||
                      completed.includes(tech.requiresTech);
                    const canAfford = selectedVillage
                      ? hasResources(selectedVillage.resources, tech.cost)
                      : false;
                    const canStart =
                      Boolean(selectedVillage) &&
                      !isDone &&
                      !activeResearch &&
                      prereqMet &&
                      canAfford;

                    return (
                      <div
                        key={tech.id}
                        className={`rounded-[6px] border p-3 space-y-2 ${
                          isDone
                            ? 'border-[rgba(52,168,118,0.45)] bg-[rgba(52,168,118,0.08)]'
                            : isActive
                            ? 'border-[rgba(212,154,53,0.6)] bg-[rgba(212,154,53,0.12)]'
                            : 'border-[rgba(226,217,198,0.12)] bg-[#1a2230]/75'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[#ece5d6]">
                            {tech.name}
                          </span>
                          <span className="font-mono tabular-nums text-[11px] text-[#9fa6b2]">
                            {isDone
                              ? 'Mastered'
                              : isActive
                              ? 'Researching'
                              : `${tech.researchTicks}t`}
                          </span>
                        </div>

                        <p className="text-xs text-[#9fa6b2] leading-snug">
                          {tech.description}
                        </p>

                        {tech.requiresTech && !prereqMet && (
                          <div className="text-[11px] text-[#e6a4a4]">
                            Requires: {TECHS[tech.requiresTech].name}
                          </div>
                        )}

                        {!isDone && !isActive && (
                          <div className="flex items-center justify-between gap-2 pt-1 border-t border-[rgba(226,217,198,0.08)]">
                            <div className="font-mono tabular-nums text-[11px] flex items-center gap-2">
                              <span className="text-[#6aa86f]">
                                {tech.cost.wood}W
                              </span>
                              <span className="text-[#c87d52]">
                                {tech.cost.clay}C
                              </span>
                              <span className="text-[#8ea3b8]">
                                {tech.cost.iron}I
                              </span>
                            </div>

                            <button
                              type="button"
                              disabled={!canStart}
                              onClick={() => {
                                if (!selectedVillage) return;
                                executeCommand({
                                  type: 'START_RESEARCH',
                                  villageId: selectedVillage.id,
                                  techId: tech.id,
                                });
                              }}
                              className="rounded-[4px] bg-[#d49a35] px-3 py-1 text-xs font-semibold text-[#0c1016] hover:bg-[#e2aa47] disabled:bg-[#0c1016] disabled:text-[#6c7482] disabled:border disabled:border-[rgba(226,217,198,0.12)] disabled:cursor-not-allowed transition"
                            >
                              Research
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>

        {/* Discovered Ancient Relics */}
        <section className="rounded-[8px] border border-[rgba(226,217,198,0.16)] bg-[#131923] p-4 space-y-3">
          <div className="flex items-center gap-2">
            <RuinIcon size={16} className="text-[#5eead4]" />
            <h2 className="text-sm font-semibold text-[#ece5d6]">
              Recovered Ancient Relics ({relics.length}/4)
            </h2>
          </div>

          {relics.length === 0 ? (
            <div className="rounded-[6px] bg-[#0c1016]/65 border border-[rgba(226,217,198,0.08)] p-3 text-xs text-[#9fa6b2]">
              No relics recovered yet. Dispatch Expeditions to Ancient Ruins on
              the Continent Map to claim permanent empire artifacts.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {relics.map((rId) => (
                <div
                  key={rId}
                  className="rounded-[6px] border border-[rgba(94,234,212,0.35)] bg-[rgba(94,234,212,0.08)] p-3 space-y-1"
                >
                  <div className="text-xs font-semibold text-[#ece5d6]">
                    {RELICS[rId].name}
                  </div>
                  <div className="text-[11px] text-[#9fa6b2]">
                    {RELICS[rId].description}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
