import React from 'react';
import { AUTOSAVE_KEY, StorageManager } from '../engine';
import { CrownIcon } from './Icons';

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  stack: string;
  copied: boolean;
}

export class ErrorBoundary extends React.Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
      stack: '',
      copied: false,
    };
  }

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return {
      hasError: true,
      errorMessage: (error.message || 'Unexpected rendering error.').replace(
        /[\u2014\u2013]/g,
        '-'
      ),
      stack: error.stack ? error.stack.slice(0, 700) : '',
    };
  }

  private handleRestoreAutosave = () => {
    const restored = StorageManager.loadAutosave();
    if (!restored) {
      this.handleStartFresh();
      return;
    }
    this.setState({ hasError: false, errorMessage: '', stack: '', copied: false });
  };

  private handleStartFresh = () => {
    try {
      window.localStorage.removeItem(AUTOSAVE_KEY);
      window.location.hash = '';
    } catch {
      // ignore
    }
    window.location.reload();
  };

  private handleCopyReport = async () => {
    const payload = [
      'CROWN & PALISADE Crash Report',
      `Error: ${this.state.errorMessage}`,
      `URL: ${typeof window !== 'undefined' ? window.location.href : 'n/a'}`,
      `Stack: ${this.state.stack}`,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(payload);
      this.setState({ copied: true });
    } catch {
      // ignore clipboard denial
    }
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const hasAutosave = StorageManager.loadAutosave() !== null;

    return (
      <div className="min-h-[100dvh] bg-[#0c1016] text-[#ece5d6] flex items-center justify-center p-6">
        <div className="w-full max-w-lg rounded-[10px] border border-[rgba(226,217,198,0.2)] bg-[#131923] p-6 shadow-2xl space-y-4">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-[6px] border border-[rgba(212,154,53,0.4)] bg-[rgba(212,154,53,0.12)] flex items-center justify-center text-[#d49a35]">
              <CrownIcon size={20} />
            </div>
            <div>
              <h1 className="text-base font-semibold tracking-wide uppercase text-[#ece5d6]">
                War-Room Recovery
              </h1>
              <p className="text-xs text-[#9fa6b2]">
                The interface encountered an unexpected error.
              </p>
            </div>
          </div>

          <div className="rounded-[6px] border border-[rgba(220,74,74,0.35)] bg-[rgba(220,74,74,0.08)] p-3 text-xs font-mono text-[#f1b6b6] break-words">
            {this.state.errorMessage}
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            {hasAutosave && (
              <button
                type="button"
                onClick={this.handleRestoreAutosave}
                className="px-3.5 py-2 rounded-[6px] bg-[#d49a35] text-[#0c1016] text-xs font-semibold hover:bg-[#e2aa47] active:scale-[0.98] transition"
              >
                Restore Last Autosave
              </button>
            )}
            <button
              type="button"
              onClick={this.handleStartFresh}
              className="px-3.5 py-2 rounded-[6px] border border-[rgba(226,217,198,0.22)] bg-[#1a2230] text-[#ece5d6] text-xs font-medium hover:bg-[#212b3d] active:scale-[0.98] transition"
            >
              Start Fresh Campaign
            </button>
            <button
              type="button"
              onClick={this.handleCopyReport}
              className="px-3.5 py-2 rounded-[6px] border border-[rgba(226,217,198,0.14)] bg-transparent text-[#9fa6b2] text-xs font-medium hover:text-[#ece5d6] hover:bg-[#1a2230] transition"
            >
              {this.state.copied ? 'Report Copied' : 'Copy Bug Report'}
            </button>
          </div>
        </div>
      </div>
    );
  }
}
