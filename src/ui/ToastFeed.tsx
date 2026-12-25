import { useGameStore, type ToastKind } from '../state/useGameStore';
import { CloseIcon, PlayIcon } from './Icons';

const KIND_STYLES: Record<ToastKind, string> = {
  info: 'border-[rgba(75,143,226,0.45)] bg-[#131923]/95 text-[#ece5d6]',
  success: 'border-[rgba(52,168,118,0.5)] bg-[#131923]/95 text-[#ece5d6]',
  warning: 'border-[rgba(212,154,53,0.55)] bg-[#131923]/95 text-[#ece5d6]',
  error: 'border-[rgba(220,74,74,0.6)] bg-[#1a1419]/95 text-[#f6d5d5]',
};

const DOT_COLORS: Record<ToastKind, string> = {
  info: 'bg-[#4b8fe2]',
  success: 'bg-[#34a876]',
  warning: 'bg-[#d49a35]',
  error: 'bg-[#dc4a4a]',
};

export function ToastFeed() {
  const { toasts, dismissToast, openBattleReplay } = useGameStore();
  const visibleToasts = toasts.slice(0, 3);

  if (visibleToasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed bottom-3 left-3 right-3 sm:left-auto sm:right-4 sm:bottom-4 z-50 flex flex-col gap-2 sm:w-80"
    >
      {visibleToasts.map((toast) => (
        <div
          key={toast.id}
          className={`pointer-events-auto flex items-start gap-2.5 rounded-[6px] border px-3 py-2 shadow-lg backdrop-blur-sm ${KIND_STYLES[toast.kind]}`}
        >
          <span
            className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${DOT_COLORS[toast.kind]}`}
          />
          <div className="min-w-0 flex-1 text-xs leading-snug">
            <span className="font-mono tabular-nums text-[10px] text-[#9fa6b2] mr-1.5">
              T{toast.tick}
            </span>
            <span>{toast.message}</span>
          </div>
          {toast.reportId && (
            <button
              type="button"
              onClick={() => {
                openBattleReplay(toast.reportId!);
                dismissToast(toast.id);
              }}
              aria-label="Watch battle replay"
              className="shrink-0 inline-flex items-center gap-1 rounded-[4px] border border-[#f0c46a] bg-[#d49a35] px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#0c1016] shadow-[0_0_8px_rgba(212,154,53,0.45)] hover:bg-[#e6ad48] transition"
            >
              <PlayIcon size={9} />
              Watch
            </button>
          )}
          <button
            type="button"
            onClick={() => dismissToast(toast.id)}
            aria-label="Dismiss notification"
            className="shrink-0 rounded p-0.5 text-[#9fa6b2] hover:text-[#ece5d6]"
          >
            <CloseIcon size={13} />
          </button>
        </div>
      ))}
    </div>
  );
}
