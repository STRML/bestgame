import React from 'react';
import { getActionShortcutLabel, type ActiveView } from '../state/actions';
import { useGameStore } from '../state/useGameStore';
import {
  EmpireIcon,
  MapIcon,
  ReportsIcon,
  TechIcon,
  VillageIcon,
} from './Icons';

interface NavItem {
  id: ActiveView;
  label: string;
  shortLabel: string;
  actionId: string;
  icon: (props: { size?: number; className?: string }) => React.JSX.Element;
}

const NAV_ITEMS: NavItem[] = [
  {
    id: 'map',
    label: 'Continent Map',
    shortLabel: 'Map',
    actionId: 'nav.map',
    icon: MapIcon,
  },
  {
    id: 'village',
    label: 'Village Precinct',
    shortLabel: 'Village',
    actionId: 'nav.village',
    icon: VillageIcon,
  },
  {
    id: 'reports',
    label: 'Reports',
    shortLabel: 'Reports',
    actionId: 'nav.reports',
    icon: ReportsIcon,
  },
  {
    id: 'tech',
    label: 'Doctrine',
    shortLabel: 'Doctrine',
    actionId: 'nav.tech',
    icon: TechIcon,
  },
  {
    id: 'empire',
    label: 'Empire',
    shortLabel: 'Empire',
    actionId: 'nav.empire',
    icon: EmpireIcon,
  },
];

export function NavRail() {
  const {
    activeView,
    setActiveView,
    unreadReportsCount,
    gameState,
    playerVillages,
    setActiveModal,
  } = useGameStore();

  const faction = gameState.factions[gameState.playerFactionId];
  const playerMarches = gameState.marches.filter(
    (m) => m.factionId === gameState.playerFactionId
  ).length;

  return (
    <nav
      aria-label="Primary Game Views"
      className="shrink-0 bg-[#131923] border-b min-[900px]:border-b-0 min-[900px]:border-r border-[rgba(226,217,198,0.12)] min-[900px]:w-44 flex min-[900px]:flex-col justify-between"
    >
      <div className="grid grid-cols-5 min-[900px]:flex min-[900px]:flex-col gap-1 p-1.5 min-[900px]:p-2 w-full">
        {NAV_ITEMS.map((item) => {
          const active = activeView === item.id;
          const shortcut = getActionShortcutLabel(item.actionId);
          const Icon = item.icon;
          const showBadge = item.id === 'reports' && unreadReportsCount > 0;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveView(item.id)}
              aria-current={active ? 'page' : undefined}
              className={`relative flex flex-col min-[900px]:flex-row items-center justify-center min-[900px]:justify-between gap-1 min-[900px]:gap-2 rounded-[6px] px-1.5 py-1.5 min-[900px]:px-2.5 min-[900px]:py-2 text-[11px] min-[900px]:text-xs font-medium transition ${
                active
                  ? 'bg-[rgba(212,154,53,0.16)] text-[#ece5d6] border border-[rgba(212,154,53,0.45)]'
                  : 'text-[#9fa6b2] border border-transparent hover:bg-[#1a2230] hover:text-[#ece5d6]'
              }`}
            >
              <span className="flex items-center gap-1.5 min-[900px]:gap-2 min-w-0">
                <span className="flex items-center gap-1 shrink-0">
                  <Icon
                    size={15}
                    className={active ? 'text-[#d49a35] shrink-0' : 'shrink-0'}
                  />
                  {showBadge && (
                    <span
                      aria-hidden="true"
                      className="min-[900px]:hidden inline-flex items-center justify-center min-w-[15px] h-3.5 px-1 rounded-full bg-[#dc4a4a] text-[#ece5d6] font-mono tabular-nums text-[9px] font-bold shrink-0"
                    >
                      {unreadReportsCount}
                    </span>
                  )}
                </span>
                <span className="hidden min-[900px]:inline truncate">
                  {item.label}
                </span>
              </span>
              <span className="min-[900px]:hidden truncate text-[10px] max-w-full">
                {item.shortLabel}
              </span>

              <span className="hidden min-[900px]:flex items-center gap-1 shrink-0">
                {showBadge && (
                  <span
                    aria-label={`${unreadReportsCount} unread reports`}
                    className="inline-flex items-center justify-center min-w-[16px] h-4 px-1 rounded-full bg-[#dc4a4a] text-[#ece5d6] font-mono tabular-nums text-[10px] font-bold shrink-0"
                  >
                    {unreadReportsCount}
                  </span>
                )}
                {shortcut && (
                  <kbd className="inline-block rounded border border-[rgba(226,217,198,0.16)] bg-[#0c1016] px-1.5 py-0.5 font-mono text-[10px] text-[#9fa6b2]">
                    {shortcut}
                  </kbd>
                )}
              </span>
            </button>
          );
        })}
      </div>

      {/* Desktop Status Footer */}
      <div className="hidden min-[900px]:flex flex-col gap-2 p-2.5 border-t border-[rgba(226,217,198,0.1)] text-[11px] text-[#9fa6b2]">
        <div className="rounded-[6px] bg-[#1a2230]/75 border border-[rgba(226,217,198,0.1)] p-2 space-y-1">
          <div className="flex items-center justify-between">
            <span>Holdings</span>
            <span className="font-mono tabular-nums text-[#ece5d6]">
              {playerVillages.length}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span>Active Marches</span>
            <span className="font-mono tabular-nums text-[#ece5d6]">
              {playerMarches}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span>Gold Coins</span>
            <span className="font-mono tabular-nums text-[#d49a35]">
              {faction?.coins ?? 0}
            </span>
          </div>
          {faction?.activeResearch && (
            <div className="pt-1 border-t border-[rgba(226,217,198,0.08)]">
              <div className="text-[10px] text-[#9fa6b2] truncate">
                Research: {faction.activeResearch.techId.replace(/_/g, ' ')}
              </div>
              <div className="mt-1 h-1.5 rounded-full bg-[#0c1016] overflow-hidden">
                <div
                  className="h-full bg-[#d49a35]"
                  style={{
                    width: `${Math.min(
                      100,
                      Math.round(
                        (faction.activeResearch.progressTicks /
                          Math.max(1, faction.activeResearch.totalTicks)) *
                          100
                      )
                    )}%`,
                  }}
                />
              </div>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => setActiveModal('shortcuts')}
          className="text-left text-[10px] text-[#6c7482] hover:text-[#9fa6b2] px-1 transition"
        >
          Press ? for keys
        </button>
      </div>
    </nav>
  );
}
