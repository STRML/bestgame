import {
  getProductionPerTick,
  getTileAt,
  getVillageEffectivePopCap,
  getVillagePopUsed,
  getWarehouseCap,
} from '../engine';
import type { GameSpeed } from '../state/actions';
import { useGameStore } from '../state/useGameStore';
import {
  ClayIcon,
  CrownIcon,
  HelpIcon,
  IronIcon,
  LoyaltyIcon,
  PauseIcon,
  PlayIcon,
  PopIcon,
  SaveIcon,
  SettingsIcon,
  StepForwardIcon,
  VolumeIcon,
  WoodIcon,
} from './Icons';

const SPEED_OPTIONS: { value: GameSpeed; label: string }[] = [
  { value: 0, label: 'Pause' },
  { value: 1, label: '1x' },
  { value: 2, label: '2x' },
  { value: 5, label: '5x' },
  { value: 10, label: '10x' },
];

export function TopBar() {
  const {
    gameState,
    speed,
    selectedVillage,
    playerVillages,
    preferences,
    setSelectedVillageId,
    setSpeed,
    stepManual,
    setActiveModal,
    updatePreferences,
    pushToast,
  } = useGameStore();

  const tile = selectedVillage
    ? getTileAt(gameState, selectedVillage.x, selectedVillage.y)
    : undefined;
  const faction = gameState.factions[gameState.playerFactionId];
  const prod =
    selectedVillage && tile
      ? getProductionPerTick(selectedVillage, tile.terrain, faction)
      : { wood: 0, clay: 0, iron: 0 };
  const warehouseCap = selectedVillage
    ? getWarehouseCap(selectedVillage.buildings.warehouse)
    : 1000;
  const popUsed = selectedVillage
    ? getVillagePopUsed(gameState, selectedVillage.id)
    : 0;
  const popCap = selectedVillage
    ? getVillageEffectivePopCap(gameState, selectedVillage)
    : 240;

  const handleCopySeedLink = async () => {
    const shareUrl = `${window.location.origin}${window.location.pathname}#seed=${encodeURIComponent(gameState.seed)}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      pushToast('success', `Copied shareable seed link: #seed=${gameState.seed}`);
    } catch {
      pushToast('info', `Campaign seed: #seed=${gameState.seed}`);
    }
  };

  return (
    <header className="shrink-0 w-full bg-[#131923] border-b border-[rgba(226,217,198,0.14)] px-2.5 sm:px-3 py-1.5">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 min-w-0">
        {/* Left: Brand, Seed Pill, Village Switcher */}
        <div className="flex items-center gap-2 min-w-0 flex-wrap">
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="h-7 w-7 rounded-[6px] bg-[rgba(212,154,53,0.14)] border border-[rgba(212,154,53,0.4)] text-[#d49a35] flex items-center justify-center">
              <CrownIcon size={15} />
            </span>
            <div className="leading-tight hidden sm:block">
              <div className="text-[11px] font-bold tracking-[0.14em] uppercase text-[#ece5d6]">
                Crown &amp; Palisade
              </div>
              <div className="text-[10px] font-mono tabular-nums text-[#9fa6b2]">
                Tick {gameState.tick}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={handleCopySeedLink}
            title="Copy shareable #seed link"
            className="hidden md:inline-flex items-center gap-1 rounded-[4px] border border-[rgba(226,217,198,0.14)] bg-[#1a2230] px-2 py-1 text-[11px] font-mono text-[#9fa6b2] hover:text-[#ece5d6] hover:border-[rgba(212,154,53,0.45)] transition max-w-[165px] truncate"
          >
            <span className="text-[#d49a35]">#</span>
            <span className="truncate">{gameState.seed}</span>
          </button>

          <label className="sr-only" htmlFor="active-village-select">
            Active Village
          </label>
          <select
            id="active-village-select"
            aria-label="Active Village"
            value={selectedVillage?.id ?? ''}
            onChange={(e) => setSelectedVillageId(e.target.value)}
            disabled={playerVillages.length === 0}
            className="h-7 rounded-[4px] border border-[rgba(226,217,198,0.18)] bg-[#1a2230] px-2 text-xs font-medium text-[#ece5d6] max-w-[155px] sm:max-w-[190px] truncate"
          >
            {playerVillages.length === 0 ? (
              <option value="">No Villages</option>
            ) : (
              playerVillages.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name} ({v.x},{v.y})
                </option>
              ))
            )}
          </select>

          <span className="sm:hidden text-[11px] font-mono tabular-nums text-[#9fa6b2] px-1.5 py-0.5 rounded bg-[#1a2230] border border-[rgba(226,217,198,0.12)]">
            T{gameState.tick}
          </span>
        </div>

        {/* Center: Village Telemetry (Resources, Cap, Pop, Loyalty) */}
        {selectedVillage && (
          <div
            data-testid="resource-bar"
            className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs min-w-0"
          >
            <div
              className="flex items-center gap-1 rounded-[4px] bg-[#1a2230]/80 border border-[rgba(226,217,198,0.1)] px-2 py-0.5"
              title={`Wood: ${Math.floor(selectedVillage.resources.wood)} / ${warehouseCap} (+${prod.wood.toFixed(1)}/t)`}
            >
              <WoodIcon size={13} className="text-[#6aa86f] shrink-0" />
              <span className="font-mono tabular-nums text-[#ece5d6] font-medium">
                {Math.floor(selectedVillage.resources.wood)}
              </span>
              <span className="font-mono tabular-nums text-[10px] text-[#6aa86f] hidden lg:inline">
                +{prod.wood.toFixed(1)}
              </span>
            </div>

            <div
              className="flex items-center gap-1 rounded-[4px] bg-[#1a2230]/80 border border-[rgba(226,217,198,0.1)] px-2 py-0.5"
              title={`Clay: ${Math.floor(selectedVillage.resources.clay)} / ${warehouseCap} (+${prod.clay.toFixed(1)}/t)`}
            >
              <ClayIcon size={13} className="text-[#c87d52] shrink-0" />
              <span className="font-mono tabular-nums text-[#ece5d6] font-medium">
                {Math.floor(selectedVillage.resources.clay)}
              </span>
              <span className="font-mono tabular-nums text-[10px] text-[#c87d52] hidden lg:inline">
                +{prod.clay.toFixed(1)}
              </span>
            </div>

            <div
              className="flex items-center gap-1 rounded-[4px] bg-[#1a2230]/80 border border-[rgba(226,217,198,0.1)] px-2 py-0.5"
              title={`Iron: ${Math.floor(selectedVillage.resources.iron)} / ${warehouseCap} (+${prod.iron.toFixed(1)}/t)`}
            >
              <IronIcon size={13} className="text-[#8ea3b8] shrink-0" />
              <span className="font-mono tabular-nums text-[#ece5d6] font-medium">
                {Math.floor(selectedVillage.resources.iron)}
              </span>
              <span className="font-mono tabular-nums text-[10px] text-[#8ea3b8] hidden lg:inline">
                +{prod.iron.toFixed(1)}
              </span>
            </div>

            <span
              className="hidden xl:inline font-mono tabular-nums text-[11px] text-[#9fa6b2]"
              title="Warehouse Capacity"
            >
              Cap {warehouseCap}
            </span>

            <div
              className="flex items-center gap-1 rounded-[4px] bg-[#1a2230]/80 border border-[rgba(226,217,198,0.1)] px-2 py-0.5"
              title="Population Used / Farm Capacity"
            >
              <PopIcon size={13} className="text-[#d49a35] shrink-0" />
              <span
                className={`font-mono tabular-nums font-medium ${
                  popUsed >= popCap ? 'text-[#dc4a4a]' : 'text-[#ece5d6]'
                }`}
              >
                {popUsed}/{popCap}
              </span>
            </div>

            <div
              className="flex items-center gap-1 rounded-[4px] bg-[#1a2230]/80 border border-[rgba(226,217,198,0.1)] px-2 py-0.5"
              title="Village Loyalty"
            >
              <LoyaltyIcon
                size={13}
                className={
                  selectedVillage.loyalty <= 35
                    ? 'text-[#dc4a4a] shrink-0'
                    : 'text-[#34a876] shrink-0'
                }
              />
              <span className="font-mono tabular-nums text-[#ece5d6] font-medium">
                {selectedVillage.loyalty}
              </span>
            </div>
          </div>
        )}

        {/* Right: Speed Controls & Modals */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <div
            role="group"
            aria-label="Simulation speed controls"
            className="inline-flex items-center rounded-[6px] border border-[rgba(226,217,198,0.16)] bg-[#1a2230] p-0.5"
          >
            {SPEED_OPTIONS.map((opt) => {
              const active = speed === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setSpeed(opt.value)}
                  aria-pressed={active}
                  className={`inline-flex items-center gap-1 px-1.5 sm:px-2 py-1 rounded-[4px] text-[11px] font-mono tabular-nums font-medium transition ${
                    active
                      ? 'bg-[#d49a35] text-[#0c1016] font-semibold'
                      : 'text-[#9fa6b2] hover:text-[#ece5d6]'
                  }`}
                >
                  {opt.value === 0 ? (
                    <>
                      <PauseIcon size={11} />
                      <span className="hidden sm:inline">Pause</span>
                    </>
                  ) : (
                    <>
                      {opt.value === 1 && <PlayIcon size={11} className="hidden sm:inline" />}
                      <span>{opt.label}</span>
                    </>
                  )}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => stepManual(10)}
              title="Advance 10 ticks immediately"
              className="ml-0.5 inline-flex items-center gap-1 px-2 py-1 rounded-[4px] border-l border-[rgba(226,217,198,0.12)] text-[11px] font-mono tabular-nums font-semibold text-[#d49a35] hover:bg-[rgba(212,154,53,0.14)] active:scale-[0.98] transition"
            >
              <StepForwardIcon size={11} />
              <span>+10t</span>
            </button>
          </div>

          <div className="inline-flex items-center gap-1">
            <button
              type="button"
              onClick={() => setActiveModal('campaign')}
              title="Campaign & Saves"
              className="inline-flex items-center gap-1 h-7 px-2 rounded-[4px] border border-[rgba(226,217,198,0.16)] bg-[#1a2230] text-[11px] font-medium text-[#ece5d6] hover:bg-[#212b3d] transition"
            >
              <SaveIcon size={13} className="text-[#d49a35]" />
              <span className="hidden xl:inline">Campaign</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveModal('settings')}
              title="Settings"
              aria-label="Open Settings"
              className="inline-flex items-center justify-center h-7 w-7 rounded-[4px] border border-[rgba(226,217,198,0.16)] bg-[#1a2230] text-[#9fa6b2] hover:text-[#ece5d6] hover:bg-[#212b3d] transition"
            >
              <SettingsIcon size={14} />
            </button>

            <button
              type="button"
              onClick={() => setActiveModal('shortcuts')}
              title="Keyboard Shortcuts (?)"
              aria-label="Keyboard Shortcuts"
              className="inline-flex items-center justify-center h-7 w-7 rounded-[4px] border border-[rgba(226,217,198,0.16)] bg-[#1a2230] text-[#9fa6b2] hover:text-[#ece5d6] hover:bg-[#212b3d] transition"
            >
              <HelpIcon size={14} />
            </button>

            <button
              type="button"
              onClick={() => updatePreferences({ muted: !preferences.muted })}
              title={preferences.muted ? 'Unmute Audio' : 'Mute Audio'}
              aria-label={preferences.muted ? 'Unmute Audio' : 'Mute Audio'}
              aria-pressed={preferences.muted}
              className={`inline-flex items-center justify-center h-7 w-7 rounded-[4px] border bg-[#1a2230] transition ${
                preferences.muted
                  ? 'border-[rgba(220,74,74,0.45)] text-[#dc4a4a]'
                  : 'border-[rgba(226,217,198,0.16)] text-[#9fa6b2] hover:text-[#ece5d6]'
              }`}
            >
              <VolumeIcon size={14} muted={preferences.muted} />
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}
