import React, { useRef, useState } from 'react';
import { GAME_ACTIONS, formatKeyCombo } from '../state/actions';
import { useGameStore } from '../state/useGameStore';
import { CloseIcon, CrownIcon, HelpIcon, SaveIcon, SettingsIcon } from './Icons';

function ModalFrame({
  title,
  icon,
  onClose,
  children,
}: {
  title: string;
  icon: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 sm:p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl max-h-[90dvh] flex flex-col rounded-[10px] border border-[rgba(226,217,198,0.22)] bg-[#131923] shadow-2xl overflow-hidden">
        <div className="shrink-0 flex items-center justify-between px-4 py-3 border-b border-[rgba(226,217,198,0.12)] bg-[#0c1016]/55">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#ece5d6]">
            <span className="text-[#d49a35]">{icon}</span>
            <span>{title}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${title}`}
            className="rounded p-1 text-[#9fa6b2] hover:text-[#ece5d6] hover:bg-[#1a2230]"
          >
            <CloseIcon size={16} />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-4 space-y-4">{children}</div>
      </div>
    </div>
  );
}

function ShortcutsModal({ onClose }: { onClose: () => void }) {
  const groups = ['Simulation', 'Navigation', 'System'] as const;

  return (
    <ModalFrame
      title="Keyboard Shortcuts"
      icon={<HelpIcon size={16} />}
      onClose={onClose}
    >
      <div className="space-y-4">
        {groups.map((grp) => {
          const items = GAME_ACTIONS.filter((a) => a.group === grp);
          return (
            <section key={grp} className="space-y-1.5">
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#9fa6b2]">
                {grp}
              </h3>
              <div className="rounded-[6px] border border-[rgba(226,217,198,0.12)] bg-[#0c1016]/65 divide-y divide-[rgba(226,217,198,0.08)]">
                {items.map((act) => (
                  <div
                    key={act.id}
                    className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
                  >
                    <div>
                      <div className="font-medium text-[#ece5d6]">
                        {act.label}
                      </div>
                      <div className="text-[11px] text-[#9fa6b2]">
                        {act.description}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {act.keys.map((k) => (
                        <kbd
                          key={k}
                          className="rounded border border-[rgba(226,217,198,0.2)] bg-[#1a2230] px-2 py-0.5 font-mono text-[11px] text-[#d49a35]"
                        >
                          {formatKeyCombo(k)}
                        </kbd>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </ModalFrame>
  );
}

function CampaignModal({ onClose }: { onClose: () => void }) {
  const {
    gameState,
    slots,
    storageUsageBytes,
    newCampaign,
    saveSlot,
    loadSlot,
    deleteSlot,
    exportJson,
    importJson,
    clearLocalData,
  } = useGameStore();

  const [seedInput, setSeedInput] = useState<string>(gameState.seed);
  const [slotName, setSlotName] = useState<string>(
    `Turn ${gameState.tick} - ${gameState.seed}`
  );
  const [importText, setImportText] = useState<string>('');
  const [importError, setImportError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleDownloadExport = () => {
    const json = exportJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `crown-palisade-${gameState.seed}-t${gameState.tick}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      const res = importJson(content);
      if (!res.ok) {
        setImportError(res.error ?? 'Failed to import JSON.');
      } else {
        setImportError(null);
      }
    };
    reader.readAsText(file);
  };

  const handlePasteImport = (e: React.FormEvent) => {
    e.preventDefault();
    if (!importText.trim()) return;
    const res = importJson(importText);
    if (!res.ok) {
      setImportError(res.error ?? 'Invalid JSON snapshot.');
    } else {
      setImportError(null);
      setImportText('');
    }
  };

  const usageKb = (storageUsageBytes / 1024).toFixed(1);

  return (
    <ModalFrame
      title="Campaign & Save Archives"
      icon={<SaveIcon size={16} />}
      onClose={onClose}
    >
      {/* New Campaign */}
      <section className="rounded-[6px] border border-[rgba(226,217,198,0.14)] bg-[#1a2230]/75 p-3 space-y-2">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-[#9fa6b2]">
          Start New Campaign
        </h3>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            newCampaign(seedInput);
          }}
          className="flex flex-wrap gap-2"
        >
          <input
            type="text"
            dir="auto"
            value={seedInput}
            onChange={(e) => setSeedInput(e.target.value)}
            placeholder="Enter world seed..."
            aria-label="Campaign World Seed"
            className="flex-1 min-w-[160px] rounded-[4px] border border-[rgba(226,217,198,0.18)] bg-[#0c1016] px-2.5 py-1.5 font-mono text-xs text-[#ece5d6]"
          />
          <button
            type="submit"
            className="rounded-[6px] bg-[#d49a35] px-3 py-1.5 text-xs font-semibold text-[#0c1016] hover:bg-[#e2aa47] transition"
          >
            Launch Seed
          </button>
          <button
            type="button"
            onClick={() => newCampaign()}
            className="rounded-[6px] border border-[rgba(226,217,198,0.18)] bg-[#0c1016] px-3 py-1.5 text-xs font-medium text-[#ece5d6] hover:bg-[#212b3d] transition"
          >
            Random
          </button>
        </form>
      </section>

      {/* Save Slots (Quick 3 + Saved List) */}
      <section className="rounded-[6px] border border-[rgba(226,217,198,0.14)] bg-[#1a2230]/75 p-3 space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#9fa6b2]">
            Campaign Save Slots
          </h3>
          <span className="font-mono tabular-nums text-[11px] text-[#9fa6b2]">
            {slots.length} saved
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {['Slot 1', 'Slot 2', 'Slot 3'].map((quick) => (
            <button
              key={quick}
              type="button"
              onClick={() => saveSlot(quick)}
              className="rounded-[4px] border border-[rgba(212,154,53,0.4)] bg-[rgba(212,154,53,0.12)] px-2.5 py-1 text-[11px] font-semibold text-[#d49a35] hover:bg-[rgba(212,154,53,0.22)] transition"
            >
              Save {quick}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveSlot(slotName);
          }}
          className="flex gap-2"
        >
          <input
            type="text"
            dir="auto"
            value={slotName}
            onChange={(e) => setSlotName(e.target.value)}
            aria-label="Save slot name"
            className="flex-1 rounded-[4px] border border-[rgba(226,217,198,0.18)] bg-[#0c1016] px-2.5 py-1.5 text-xs text-[#ece5d6]"
          />
          <button
            type="submit"
            className="rounded-[4px] border border-[rgba(226,217,198,0.2)] bg-[#0c1016] px-3 py-1.5 text-xs font-medium text-[#ece5d6] hover:bg-[#212b3d] transition"
          >
            Save Named
          </button>
        </form>

        {slots.length > 0 && (
          <div className="max-h-40 overflow-y-auto divide-y divide-[rgba(226,217,198,0.08)] rounded border border-[rgba(226,217,198,0.1)] bg-[#0c1016]/70">
            {slots.map((slot) => (
              <div
                key={slot.id}
                className="flex items-center justify-between gap-2 px-2.5 py-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-medium text-[#ece5d6] truncate">
                    {slot.name}
                  </div>
                  <div className="font-mono tabular-nums text-[10px] text-[#9fa6b2]">
                    {slot.seed} | T{slot.tick} | {slot.villageCount} villages
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => loadSlot(slot.id)}
                    className="rounded bg-[#d49a35] px-2 py-1 text-[11px] font-semibold text-[#0c1016] hover:bg-[#e2aa47]"
                  >
                    Load
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteSlot(slot.id)}
                    className="rounded border border-[rgba(220,74,74,0.4)] px-2 py-1 text-[11px] text-[#f0b4b4] hover:bg-[rgba(220,74,74,0.18)]"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* JSON Export / Import + Storage Usage */}
      <section className="rounded-[6px] border border-[rgba(226,217,198,0.14)] bg-[#1a2230]/75 p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#9fa6b2]">
            JSON Snapshot Backup (or Drag &amp; Drop .json)
          </h3>
          <span className="font-mono tabular-nums text-[11px] text-[#9fa6b2]">
            Storage: {usageKb} KB
          </span>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleDownloadExport}
            className="rounded-[6px] border border-[rgba(212,154,53,0.45)] bg-[rgba(212,154,53,0.14)] px-3 py-1.5 text-xs font-semibold text-[#d49a35] hover:bg-[rgba(212,154,53,0.24)] transition"
          >
            Export JSON
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="rounded-[6px] border border-[rgba(226,217,198,0.2)] bg-[#0c1016] px-3 py-1.5 text-xs font-medium text-[#ece5d6] hover:bg-[#212b3d] transition"
          >
            Import JSON File
          </button>
          <button
            type="button"
            onClick={clearLocalData}
            className="ml-auto rounded-[6px] border border-[rgba(220,74,74,0.45)] bg-[rgba(220,74,74,0.12)] px-3 py-1.5 text-xs font-medium text-[#f0b4b4] hover:bg-[rgba(220,74,74,0.22)] transition"
          >
            Clear Local Data
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleFileChange}
            className="hidden"
          />
        </div>

        <form onSubmit={handlePasteImport} className="space-y-1.5">
          <textarea
            dir="auto"
            rows={2}
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
            placeholder="Or paste exported snapshot JSON here..."
            aria-label="Paste JSON save snapshot"
            className="w-full rounded-[4px] border border-[rgba(226,217,198,0.16)] bg-[#0c1016] p-2 font-mono text-[11px] text-[#ece5d6]"
          />
          {importError && (
            <div className="text-[11px] text-[#f0b4b4]">{importError}</div>
          )}
          {importText.trim().length > 0 && (
            <button
              type="submit"
              className="rounded-[4px] bg-[#d49a35] px-3 py-1 text-xs font-semibold text-[#0c1016]"
            >
              Restore Pasted Snapshot
            </button>
          )}
        </form>
      </section>
    </ModalFrame>
  );
}

function SettingsModal({ onClose }: { onClose: () => void }) {
  const { preferences, updatePreferences } = useGameStore();

  return (
    <ModalFrame
      title="War-Room Settings"
      icon={<SettingsIcon size={16} />}
      onClose={onClose}
    >
      <div className="space-y-3 text-xs">
        <label className="flex items-center justify-between rounded-[6px] border border-[rgba(226,217,198,0.12)] bg-[#1a2230]/75 p-3 cursor-pointer">
          <div>
            <div className="font-semibold text-[#ece5d6]">Mute All Audio</div>
            <div className="text-[11px] text-[#9fa6b2]">
              Silence Web Audio procedural effects and ambience.
            </div>
          </div>
          <input
            type="checkbox"
            checked={preferences.muted}
            onChange={(e) => updatePreferences({ muted: e.target.checked })}
            className="h-4 w-4 accent-[#d49a35]"
          />
        </label>

        <div className="rounded-[6px] border border-[rgba(226,217,198,0.12)] bg-[#1a2230]/75 p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-[#ece5d6]">SFX Volume</span>
            <span className="font-mono tabular-nums text-[#d49a35]">
              {Math.round(preferences.sfxVolume * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            aria-label="SFX Volume"
            value={preferences.sfxVolume}
            onChange={(e) =>
              updatePreferences({
                sfxVolume: Number.parseFloat(e.target.value),
              })
            }
            className="w-full accent-[#d49a35]"
          />
        </div>

        <label className="flex items-center justify-between rounded-[6px] border border-[rgba(226,217,198,0.12)] bg-[#1a2230]/75 p-3 cursor-pointer">
          <div>
            <div className="font-semibold text-[#ece5d6]">
              War-Room Drone Ambience
            </div>
            <div className="text-[11px] text-[#9fa6b2]">
              Subtle low-frequency harmonic drone while unmuted.
            </div>
          </div>
          <input
            type="checkbox"
            checked={preferences.ambience}
            onChange={(e) => updatePreferences({ ambience: e.target.checked })}
            className="h-4 w-4 accent-[#d49a35]"
          />
        </label>

        <label className="flex items-center justify-between rounded-[6px] border border-[rgba(226,217,198,0.12)] bg-[#1a2230]/75 p-3 cursor-pointer">
          <div>
            <div className="font-semibold text-[#ece5d6]">
              Still Mode (Reduced Motion)
            </div>
            <div className="text-[11px] text-[#9fa6b2]">
              Disables continuous animations and map pulse effects.
            </div>
          </div>
          <input
            type="checkbox"
            checked={preferences.stillMode}
            onChange={(e) =>
              updatePreferences({ stillMode: e.target.checked })
            }
            className="h-4 w-4 accent-[#d49a35]"
          />
        </label>

        <label className="flex items-center justify-between rounded-[6px] border border-[rgba(226,217,198,0.12)] bg-[#1a2230]/75 p-3 cursor-pointer">
          <div>
            <div className="font-semibold text-[#ece5d6]">
              Vision Radius Overlay
            </div>
            <div className="text-[11px] text-[#9fa6b2]">
              Display dashed Fog of War sight circles around your villages.
            </div>
          </div>
          <input
            type="checkbox"
            checked={preferences.showVisionOverlay}
            onChange={(e) =>
              updatePreferences({ showVisionOverlay: e.target.checked })
            }
            className="h-4 w-4 accent-[#d49a35]"
          />
        </label>
      </div>
    </ModalFrame>
  );
}

function OutcomeOverlay() {
  const {
    gameState,
    playerVillages,
    executeCommand,
    newCampaign,
    restoreAutosave,
  } = useGameStore();

  if (gameState.status !== 'won' && gameState.status !== 'lost') {
    return null;
  }

  const isWin = gameState.status === 'won';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={isWin ? 'Victory Achieved' : 'Campaign Defeat'}
    >
      <div className="w-full max-w-md rounded-[10px] border border-[rgba(212,154,53,0.45)] bg-[#131923] p-6 shadow-2xl space-y-4">
        <div className="flex items-center gap-3">
          <div
            className={`h-11 w-11 rounded-[8px] border flex items-center justify-center ${
              isWin
                ? 'border-[rgba(212,154,53,0.5)] bg-[rgba(212,154,53,0.16)] text-[#d49a35]'
                : 'border-[rgba(220,74,74,0.5)] bg-[rgba(220,74,74,0.16)] text-[#dc4a4a]'
            }`}
          >
            <CrownIcon size={22} />
          </div>
          <div>
            <h2 className="text-lg font-bold text-[#ece5d6]">
              {isWin ? 'Sovereignty Claimed' : 'Banner Fallen'}
            </h2>
            <p className="text-xs text-[#9fa6b2]">
              {gameState.victoryReason ??
                (isWin
                  ? 'Your Crownlands banner rules the continent.'
                  : 'All Crownlands villages were lost.')}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 rounded-[6px] border border-[rgba(226,217,198,0.12)] bg-[#0c1016]/75 p-3 font-mono tabular-nums text-xs">
          <div>
            <span className="text-[#9fa6b2]">Tick:</span>{' '}
            <span className="text-[#ece5d6]">{gameState.tick}</span>
          </div>
          <div>
            <span className="text-[#9fa6b2]">Villages:</span>{' '}
            <span className="text-[#ece5d6]">{playerVillages.length}</span>
          </div>
          <div>
            <span className="text-[#9fa6b2]">Battles Won:</span>{' '}
            <span className="text-[#34a876]">{gameState.stats.battlesWon}</span>
          </div>
          <div>
            <span className="text-[#9fa6b2]">Ruins:</span>{' '}
            <span className="text-[#5eead4]">
              {gameState.stats.ruinsExplored}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {isWin ? (
            <button
              type="button"
              onClick={() => executeCommand({ type: 'CONTINUE_ENDLESS' })}
              className="flex-1 rounded-[6px] bg-[#d49a35] px-4 py-2 text-xs font-semibold text-[#0c1016] hover:bg-[#e2aa47] transition"
            >
              Continue Endless Play
            </button>
          ) : (
            <button
              type="button"
              onClick={() => restoreAutosave()}
              className="flex-1 rounded-[6px] bg-[#d49a35] px-4 py-2 text-xs font-semibold text-[#0c1016] hover:bg-[#e2aa47] transition"
            >
              Restore Autosave
            </button>
          )}
          <button
            type="button"
            onClick={() => newCampaign()}
            className="rounded-[6px] border border-[rgba(226,217,198,0.2)] bg-[#1a2230] px-4 py-2 text-xs font-medium text-[#ece5d6] hover:bg-[#212b3d] transition"
          >
            New Campaign
          </button>
        </div>
      </div>
    </div>
  );
}

export function Modals() {
  const { activeModal, setActiveModal } = useGameStore();
  const close = () => setActiveModal(null);

  return (
    <>
      {activeModal === 'shortcuts' && <ShortcutsModal onClose={close} />}
      {activeModal === 'campaign' && <CampaignModal onClose={close} />}
      {activeModal === 'settings' && <SettingsModal onClose={close} />}
      <OutcomeOverlay />
    </>
  );
}
