import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { soundEngine } from '../audio/soundEngine';
import { prepareHiDpiCanvas } from '../canvas/mapRenderer';
import { renderBattleReplayFrame } from '../canvas/battleReplayRenderer';
import {
  UNIT_IDS,
  UNITS,
  createBattleReplayPlan,
  evaluateBattleReplayAt,
  getReplayCuesBetween,
  type BattleReplayContext,
  type BattleReplayFrame,
  type BattleReplayPlan,
  type BattleReport,
  type UnitId,
} from '../engine';
import { SpriteImage } from '../sprites';
import { preloadPaintedSprites, subscribePaintedSprites } from '../sprites/paintedSprites';
import { CloseIcon, PauseIcon, PlayIcon, SwordIcon, VolumeIcon } from './Icons';

const SPEEDS = [0.5, 1, 2, 4] as const;
type ReplaySpeed = (typeof SPEEDS)[number];

const UI_REFRESH_SEC = 0.05;
const MAX_FRAME_DT = 0.1;

export interface BattleReplayPlayerProps {
  report: BattleReport;
  context: BattleReplayContext;
  autoPlay?: boolean;
  stillMode?: boolean;
  expanded?: boolean;
  onToggleExpand?: () => void;
  /** Start position, used when handing an inline replay over to the theater. */
  initialTimeSec?: number;
}

function formatSec(sec: number): string {
  return `${sec.toFixed(1).padStart(4, '0')}s`;
}

function activePhaseIndex(plan: BattleReplayPlan, t: number): number {
  const last = plan.phases.length - 1;
  for (let i = 0; i < plan.phases.length; i++) {
    const p = plan.phases[i];
    if (t >= p.startSec && (t < p.endSec || i === last)) return i;
  }
  return last;
}

function countOf(counts: Partial<Record<UnitId, number>>, id: UnitId): number {
  return counts[id] ?? 0;
}

function ForceSide({
  side,
  name,
  color,
  total,
  initialTotal,
  initial,
  live,
}: {
  side: 'attacker' | 'defender';
  name: string;
  color: string;
  total: number;
  initialTotal: number;
  initial: Partial<Record<UnitId, number>>;
  live: Partial<Record<UnitId, number>>;
}) {
  const units = UNIT_IDS.filter((u) => countOf(initial, u) > 0);
  const alignEnd = side === 'defender';
  return (
    <div
      className={`min-w-0 flex flex-col gap-1 ${alignEnd ? 'items-end text-right' : 'items-start'}`}
      aria-label={`${side === 'attacker' ? 'Attacker' : 'Defender'} forces`}
    >
      <div
        className={`flex max-w-full items-center gap-1.5 text-[11px] ${alignEnd ? 'flex-row-reverse' : ''}`}
      >
        <span
          className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-black/40"
          style={{ backgroundColor: color }}
        />
        <span className="hidden shrink-0 text-[9px] font-semibold uppercase tracking-wider text-[#9fa6b2] sm:inline">
          {side === 'attacker' ? 'Attacker' : 'Defender'}
        </span>
        <span className="min-w-0 truncate font-semibold text-[#ece5d6]">{name}</span>
        <span className="shrink-0 font-mono tabular-nums text-[#d49a35]">
          {total}/{initialTotal}
        </span>
      </div>
      {units.length > 0 ? (
        <div className={`flex max-w-full flex-wrap gap-1 ${alignEnd ? 'justify-end' : ''}`}>
          {units.map((u) => {
            const n = countOf(live, u);
            return (
              <span
                key={u}
                title={UNITS[u].name}
                className={`inline-flex items-center gap-0.5 rounded-[4px] border border-[rgba(226,217,198,0.12)] bg-[#0c1016]/80 py-0.5 pl-0.5 pr-1 font-mono text-[10px] tabular-nums transition-opacity ${
                  n === 0 ? 'opacity-40' : ''
                }`}
              >
                <SpriteImage sprite={{ kind: 'unit', id: u }} size={16} />
                <span className={n === 0 ? 'text-[#dc4a4a]' : 'text-[#ece5d6]'}>{n}</span>
              </span>
            );
          })}
        </div>
      ) : (
        <span className="text-[10px] italic text-[#9fa6b2]">No garrison</span>
      )}
    </div>
  );
}

export function BattleReplayPlayer({
  report,
  context,
  autoPlay = false,
  stillMode = false,
  expanded = false,
  onToggleExpand,
  initialTimeSec = 0,
}: BattleReplayPlayerProps) {
  const plan = useMemo(
    () => createBattleReplayPlan(report, context),
    // Context is rebuilt by parents on every render; key on its fields.
    [
      report,
      context.terrain,
      context.attackerName,
      context.defenderName,
      context.attackerColor,
      context.defenderColor,
      context.villageHqLevel,
    ]
  );

  const duration = plan.durationSec;
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sizeRef = useRef<{ w: number; h: number }>({ w: 0, h: 0 });
  const timeRef = useRef<number>(Math.min(Math.max(0, initialTimeSec), duration));
  const speedRef = useRef<ReplaySpeed>(1);
  const audioOnRef = useRef<boolean>(true);
  const planRef = useRef<BattleReplayPlan>(plan);
  planRef.current = plan;
  const stillRef = useRef<boolean>(stillMode);
  stillRef.current = stillMode;

  const [playing, setPlaying] = useState<boolean>(autoPlay);
  const [speed, setSpeedState] = useState<ReplaySpeed>(1);
  const [audioOn, setAudioOn] = useState<boolean>(true);
  const [ui, setUi] = useState<{ t: number; frame: BattleReplayFrame }>(() => ({
    t: timeRef.current,
    frame: evaluateBattleReplayAt(plan, timeRef.current),
  }));
  const [theaterOpen, setTheaterOpen] = useState<boolean>(false);
  const [theaterStart, setTheaterStart] = useState<number>(0);

  const draw = useCallback((t: number): BattleReplayFrame => {
    const frame = evaluateBattleReplayAt(planRef.current, t);
    const canvas = canvasRef.current;
    const { w, h } = sizeRef.current;
    if (canvas && w > 0 && h > 0) {
      const ctx = prepareHiDpiCanvas(canvas, w, h);
      if (ctx) {
        renderBattleReplayFrame(ctx, planRef.current, frame, w, h, {
          stillMode: stillRef.current,
        });
      }
    }
    return frame;
  }, []);

  const syncUi = useCallback(
    (t: number, frame?: BattleReplayFrame) => {
      setUi({ t, frame: frame ?? evaluateBattleReplayAt(planRef.current, t) });
    },
    []
  );

  const seek = useCallback(
    (t: number) => {
      const clamped = Math.min(Math.max(0, t), planRef.current.durationSec);
      timeRef.current = clamped;
      const frame = draw(clamped);
      syncUi(clamped, frame);
    },
    [draw, syncUi]
  );

  // New report: rewind and (optionally) start playing.
  const reportIdRef = useRef<string>(report.id);
  useEffect(() => {
    if (reportIdRef.current === report.id) return;
    reportIdRef.current = report.id;
    seek(0);
    setPlaying(autoPlay);
  }, [report.id, autoPlay, seek]);

  // Keep the stage 16:9 and crisp on resize.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const measure = () => {
      const rect = stage.getBoundingClientRect();
      const w = Math.max(1, Math.floor(rect.width));
      const h = Math.max(1, Math.round((w * 9) / 16));
      if (w !== sizeRef.current.w || h !== sizeRef.current.h) {
        sizeRef.current = { w, h };
        draw(timeRef.current);
      }
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(stage);
    return () => observer.disconnect();
  }, [draw]);

  // Redraw as soon as painted sprites decode.
  useEffect(() => {
    preloadPaintedSprites();
    return subscribePaintedSprites(() => draw(timeRef.current));
  }, [draw]);

  // Redraw paused frame when plan or still mode changes.
  useEffect(() => {
    if (timeRef.current > plan.durationSec) timeRef.current = plan.durationSec;
    const frame = draw(timeRef.current);
    syncUi(timeRef.current, frame);
  }, [plan, stillMode, draw, syncUi]);

  // Playback loop.
  useEffect(() => {
    if (!playing) return;
    if (timeRef.current >= planRef.current.durationSec) timeRef.current = 0;
    let raf = 0;
    let last: number | null = null;
    let lastUiT = -1;
    const step = (now: number) => {
      const p = planRef.current;
      const dt = last === null ? 0 : Math.min(MAX_FRAME_DT, (now - last) / 1000);
      last = now;
      const prev = timeRef.current;
      const next = Math.min(p.durationSec, prev + dt * speedRef.current);
      if (next > prev && audioOnRef.current && !soundEngine.isMuted()) {
        for (const cue of getReplayCuesBetween(p, prev, next)) {
          soundEngine.play(cue.sound);
        }
      }
      timeRef.current = next;
      const frame = draw(next);
      const ended = next >= p.durationSec;
      if (ended || Math.abs(next - lastUiT) >= UI_REFRESH_SEC) {
        lastUiT = next;
        syncUi(next, frame);
      }
      if (ended) {
        setPlaying(false);
        return;
      }
      raf = window.requestAnimationFrame(step);
    };
    raf = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(raf);
  }, [playing, plan, draw, syncUi]);

  const atEnd = ui.t >= duration - 1e-6;
  const phaseIdx = activePhaseIndex(plan, ui.t);

  const togglePlay = () => {
    if (playing) {
      setPlaying(false);
      syncUi(timeRef.current);
      return;
    }
    if (timeRef.current >= duration - 1e-6) seek(0);
    setPlaying(true);
  };

  const restart = () => {
    seek(0);
    setPlaying(true);
  };

  const changeSpeed = (s: ReplaySpeed) => {
    speedRef.current = s;
    setSpeedState(s);
  };

  const toggleAudio = () => {
    audioOnRef.current = !audioOnRef.current;
    setAudioOn(audioOnRef.current);
  };

  const handleExpand = () => {
    if (onToggleExpand) {
      onToggleExpand();
      return;
    }
    setTheaterStart(timeRef.current >= duration - 1e-6 ? 0 : timeRef.current);
    setPlaying(false);
    setTheaterOpen(true);
  };

  const frame = ui.frame;
  const progressPct = duration > 0 ? (ui.t / duration) * 100 : 0;
  const btnBase =
    'inline-flex items-center justify-center gap-1 rounded-[6px] border text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d49a35]';
  const btnGhost = `${btnBase} border-[rgba(226,217,198,0.18)] bg-[#1a2230] px-2.5 py-1.5 text-[#ece5d6] hover:bg-[#212b3d]`;

  return (
    <section
      aria-label="Auto-Battler Battle Replay"
      className="min-w-0 overflow-hidden rounded-[8px] border border-[rgba(212,154,53,0.32)] bg-[#0a0d12] shadow-[0_0_0_1px_rgba(0,0,0,0.4),0_10px_30px_rgba(0,0,0,0.35)]"
    >
      {/* Live force ticker */}
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-start gap-2 border-b border-[rgba(226,217,198,0.1)] bg-[#0f141c] px-2.5 py-2">
        <ForceSide
          side="attacker"
          name={context.attackerName}
          color={context.attackerColor}
          total={frame.attackerTotal}
          initialTotal={frame.attackerInitialTotal}
          initial={report.attackerInitial}
          live={frame.attackerCounts}
        />
        <div className="flex flex-col items-center pt-0.5">
          <SwordIcon size={14} className="text-[#d49a35]" />
          <span className="mt-0.5 text-[9px] font-bold uppercase tracking-widest text-[#9fa6b2]">
            vs
          </span>
        </div>
        <ForceSide
          side="defender"
          name={context.defenderName}
          color={context.defenderColor}
          total={frame.defenderTotal}
          initialTotal={frame.defenderInitialTotal}
          initial={report.defenderInitial}
          live={frame.defenderCounts}
        />
      </div>

      {/* Canvas stage */}
      <div
        className="mx-auto w-full"
        style={
          expanded
            ? { maxWidth: 'min(100%, calc((100dvh - 300px) * 16 / 9))' }
            : undefined
        }
      >
        <div ref={stageRef} className="relative aspect-video w-full bg-[#06080b]">
          <canvas
            ref={canvasRef}
            aria-label="Auto-Battler Battle Replay Canvas"
            role="img"
            className="absolute inset-0 block h-full w-full"
            onClick={togglePlay}
          />
          {atEnd && !playing && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <button
                type="button"
                onClick={restart}
                className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full border border-[#f0c46a] bg-[#d49a35] px-4 py-2 text-sm font-bold text-[#0c1016] shadow-[0_0_24px_rgba(212,154,53,0.65)] transition hover:bg-[#e6ad48] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f0c46a]"
              >
                <PlayIcon size={14} />
                Replay Battle
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Control bar */}
      <div className="space-y-2 border-t border-[rgba(226,217,198,0.1)] bg-[#0f141c] px-2.5 py-2.5">
        <div className="flex items-center gap-2">
          <input
            type="range"
            aria-label="Battle replay timeline"
            min={0}
            max={duration}
            step={0.02}
            value={Math.min(ui.t, duration)}
            onChange={(e) => {
              setPlaying(false);
              seek(Number(e.target.value));
            }}
            className="h-1.5 min-w-0 flex-1 cursor-pointer appearance-none rounded-full accent-[#d49a35]"
            style={{
              background: `linear-gradient(to right, #d49a35 0%, #d49a35 ${progressPct}%, #263042 ${progressPct}%, #263042 100%)`,
            }}
          />
          <span className="shrink-0 font-mono text-[11px] tabular-nums text-[#ece5d6]">
            {formatSec(ui.t)} <span className="text-[#9fa6b2]">/ {formatSec(duration)}</span>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={togglePlay}
            aria-label={playing ? 'Pause replay' : atEnd ? 'Replay' : 'Play replay'}
            className={`${btnBase} min-w-[76px] border-[#d49a35] bg-[rgba(212,154,53,0.18)] px-2.5 py-1.5 text-[#f3d9a4] hover:bg-[rgba(212,154,53,0.3)]`}
          >
            {playing ? <PauseIcon size={12} /> : <PlayIcon size={12} />}
            {playing ? 'Pause' : atEnd ? 'Replay' : 'Play'}
          </button>
          <button type="button" onClick={restart} className={btnGhost}>
            Restart
          </button>

          <div
            role="group"
            aria-label="Replay speed"
            className="inline-flex rounded-[6px] border border-[rgba(226,217,198,0.16)] bg-[#1a2230] p-0.5"
          >
            {SPEEDS.map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={speed === s}
                onClick={() => changeSpeed(s)}
                className={`rounded-[4px] px-2 py-1 font-mono text-[11px] tabular-nums transition ${
                  speed === s
                    ? 'bg-[#d49a35] font-bold text-[#0c1016]'
                    : 'text-[#9fa6b2] hover:text-[#ece5d6]'
                }`}
              >
                {s}x
              </button>
            ))}
          </div>

          <div className="ml-auto flex items-center gap-1.5">
            <button
              type="button"
              onClick={toggleAudio}
              aria-pressed={!audioOn}
              aria-label={audioOn ? 'Mute replay sound' : 'Unmute replay sound'}
              title={audioOn ? 'Mute replay sound' : 'Unmute replay sound'}
              className={`${btnGhost} px-2`}
            >
              <VolumeIcon size={14} muted={!audioOn} />
            </button>
            <button
              type="button"
              onClick={handleExpand}
              aria-label={expanded ? 'Close theater mode' : 'Expand to theater mode'}
              className={btnGhost}
            >
              {expanded ? 'Close' : 'Expand'}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-1" role="group" aria-label="Battle phases">
          {plan.phases.map((p, i) => {
            const active = i === phaseIdx;
            const done = i < phaseIdx;
            return (
              <button
                key={p.id}
                type="button"
                aria-current={active ? 'step' : undefined}
                onClick={() => seek(p.startSec)}
                className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide transition ${
                  active
                    ? 'border-[#d49a35] bg-[rgba(212,154,53,0.22)] text-[#f3d9a4] shadow-[0_0_10px_rgba(212,154,53,0.45)]'
                    : done
                    ? 'border-[rgba(212,154,53,0.25)] bg-transparent text-[#c9b48a] hover:text-[#ece5d6]'
                    : 'border-[rgba(226,217,198,0.14)] bg-transparent text-[#9fa6b2] hover:text-[#ece5d6]'
                }`}
              >
                {p.label}
              </button>
            );
          })}
        </div>
      </div>

      {theaterOpen && (
        <BattleReplayTheater
          report={report}
          context={context}
          stillMode={stillMode}
          initialTimeSec={theaterStart}
          onClose={() => setTheaterOpen(false)}
        />
      )}
    </section>
  );
}

export function BattleReplayTheater({
  report,
  context,
  stillMode = false,
  initialTimeSec = 0,
  onClose,
}: {
  report: BattleReport;
  context: BattleReplayContext;
  stillMode?: boolean;
  initialTimeSec?: number;
  onClose: () => void;
}) {
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const previous =
      typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null;
    closeRef.current?.focus();
    // Capture phase so the global shortcut handler never sees Escape.
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      previous?.focus?.();
    };
  }, []);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Battle Replay Theater"
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-2 sm:p-4 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[96dvh] w-full max-w-5xl flex-col overflow-hidden rounded-[10px] border border-[rgba(212,154,53,0.4)] bg-[#131923] shadow-2xl">
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[rgba(226,217,198,0.12)] bg-[#0c1016]/60 px-3 py-2.5 sm:px-4">
          <div className="flex min-w-0 items-center gap-2">
            <SwordIcon size={15} className="shrink-0 text-[#d49a35]" />
            <div className="min-w-0">
              <div className="text-[10px] font-semibold uppercase tracking-widest text-[#d49a35]">
                Battle Replay Theater
              </div>
              <div className="truncate text-sm font-semibold text-[#ece5d6]">{report.title}</div>
            </div>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close battle replay theater"
            className="shrink-0 rounded-[6px] border border-[rgba(226,217,198,0.18)] bg-[#1a2230] p-1.5 text-[#9fa6b2] transition hover:text-[#ece5d6] focus-visible:outline-2 focus-visible:outline-[#d49a35]"
          >
            <CloseIcon size={14} />
          </button>
        </div>
        <div className="min-h-0 overflow-y-auto p-2 sm:p-3">
          <BattleReplayPlayer
            report={report}
            context={context}
            autoPlay
            stillMode={stillMode}
            expanded
            onToggleExpand={onClose}
            initialTimeSec={initialTimeSec}
          />
        </div>
      </div>
    </div>,
    document.body
  );
}
