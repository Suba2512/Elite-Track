import React, { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangle, RefreshCw, Home, ShieldAlert } from 'lucide-react';
import { BrandLogo } from './BrandLogo';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
  errorInfo: ErrorInfo | null;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
    errorInfo: null,
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error, errorInfo: null };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('[Elite Track ErrorBoundary caught exception]:', error, errorInfo);
    this.setState({ error, errorInfo });
  }

  private handleReload = () => {
    window.location.reload();
  };

  private handleGoHome = () => {
    window.location.href = '/';
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#071320] flex items-center justify-center p-6 text-slate-100 font-sans relative overflow-hidden">
          {/* Ambient liquid glow spots */}
          <div className="absolute top-10 left-10 w-72 h-72 rounded-full bg-indigo-500/15 blur-3xl pointer-events-none" />
          <div className="absolute bottom-10 right-10 w-72 h-72 rounded-full bg-amber-500/15 blur-3xl pointer-events-none" />

          <div className="liquid-glass max-w-xl w-full rounded-3xl shadow-2xl p-8 border border-white/20 relative z-10">
            {/* Header Badge */}
            <div className="flex items-center gap-3.5 mb-6">
              <BrandLogo variant="symbol" size="sm" theme="dark" className="h-11 w-auto shrink-0" alt="Elite Track" />
              <div>
                <p className="text-[10px] uppercase tracking-widest text-slate-400 font-bold">
                  National Engineering College (Autonomous)
                </p>
                <h1 className="text-xl font-bold font-serif-display text-white">Elite Track — System Recovery</h1>
              </div>
            </div>

            {/* Error Message */}
            <div className="bg-amber-500/10 border border-amber-500/25 rounded-2xl p-4 mb-6">
              <div className="flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <h2 className="text-sm font-semibold text-amber-300">
                    Client-Side Recovery Triggered
                  </h2>
                  <p className="text-xs text-amber-200/80 mt-1 leading-relaxed">
                    The application encountered an unexpected runtime state. Elite Track's crash prevention shield intercepted it so your session remains safe.
                  </p>
                </div>
              </div>
            </div>

            {/* Error detail for tech support */}
            {this.state.error && (
              <details className="mb-6 bg-slate-950/70 rounded-2xl border border-slate-800 p-3.5 text-xs font-mono text-slate-400">
                <summary className="cursor-pointer text-slate-300 hover:text-white font-medium select-none">
                  Technical Diagnostics (Click to view)
                </summary>
                <div className="mt-2 max-h-40 overflow-y-auto whitespace-pre-wrap text-[11px] text-red-400 leading-tight">
                  {this.state.error.toString()}
                  {this.state.errorInfo?.componentStack}
                </div>
              </details>
            )}

            {/* Actions */}
            <div className="flex flex-col sm:flex-row items-center gap-3">
              <button
                onClick={this.handleReload}
                className="w-full sm:w-auto flex-1 flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-medium text-sm transition-all shadow-lg shadow-indigo-600/25 active:scale-[0.98]"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Reload Application</span>
              </button>
              <button
                onClick={this.handleGoHome}
                className="w-full sm:w-auto flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-200 font-medium text-sm transition-all border border-slate-700 active:scale-[0.98]"
              >
                <Home className="w-4 h-4" />
                <span>Return to Dashboard</span>
              </button>
            </div>

            <div className="flex flex-col items-center justify-center mt-6 gap-1">
              <BrandLogo variant="horizontal" size="xs" theme="dark" className="h-4 w-auto opacity-70" />
              <p className="text-[11px] text-slate-500 text-center">
                Elite Track v2.0 Institutional Release • NEC Central Portal
              </p>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
