import React, { useState, useEffect } from 'react';
import {
  Wifi,
  WifiOff,
  RefreshCw,
  X,
  HardDrive,
  ShieldCheck,
  AlertTriangle,
  Radio,
  Sparkles,
  CheckCircle2,
} from 'lucide-react';

// ============================================================================
// 1. LIQUID OFFLINE / NETWORK STATUS FLOATING PILL
// ============================================================================
export const LiquidOfflineBanner: React.FC = () => {
  const [isOffline, setIsOffline] = useState(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );
  const [justReconnected, setJustReconnected] = useState(false);
  const [isChecking, setIsChecking] = useState(false);
  const [showDetailModal, setShowDetailModal] = useState(false);
  const [isDismissed, setIsDismissed] = useState(false);

  useEffect(() => {
    const handleOnline = () => {
      setIsOffline(false);
      setJustReconnected(true);
      setIsDismissed(false);
      const timer = setTimeout(() => {
        setJustReconnected(false);
      }, 4000);
      return () => clearTimeout(timer);
    };

    const handleOffline = () => {
      setIsOffline(true);
      setJustReconnected(false);
      setIsDismissed(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Probe real connectivity
  const handleCheckConnection = async () => {
    setIsChecking(true);
    try {
      // Ping local host or standard asset with cache bust
      await fetch(`/?_t=${Date.now()}`, { method: 'HEAD', cache: 'no-store' });
      setIsOffline(false);
      setJustReconnected(true);
      setTimeout(() => setJustReconnected(false), 3500);
    } catch {
      setIsOffline(true);
    } finally {
      setIsChecking(false);
    }
  };

  if (isDismissed || (!isOffline && !justReconnected)) {
    return null;
  }

  return (
    <>
      {/* Floating Liquid Glass Status Pill */}
      <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 w-auto max-w-[92vw] sm:max-w-xl animate-in fade-in slide-in-from-top-4 duration-300">
        <div
          className={`liquid-pill rounded-2xl px-4 py-2.5 sm:px-5 sm:py-3 flex items-center justify-between gap-3 sm:gap-4 shadow-2xl transition-all ${
            justReconnected
              ? 'border-emerald-500/40 ring-2 ring-emerald-500/20'
              : 'border-amber-500/40 ring-2 ring-amber-500/20'
          }`}
        >
          {/* Status Icon & Message */}
          <div className="flex items-center gap-3 min-w-0">
            {justReconnected ? (
              <div className="w-8 h-8 rounded-xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0">
                <Wifi className="w-4 h-4 animate-bounce" />
              </div>
            ) : (
              <div className="relative w-8 h-8 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-600 dark:text-amber-400 shrink-0">
                <span className="absolute -top-1 -right-1 flex h-2.5 w-2.5">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-amber-500"></span>
                </span>
                <WifiOff className="w-4 h-4" />
              </div>
            )}

            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {justReconnected ? 'Network Restored' : 'Campus Wi-Fi Disconnected'}
                </span>
                <span className="text-slate-300 dark:text-slate-600">·</span>
                <span
                  className={`text-[10px] font-bold ${
                    justReconnected ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {justReconnected ? 'Live Sync Active' : 'PWA Cache Active'}
                </span>
              </div>
              <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                {justReconnected
                  ? 'All changes synchronized with National Engineering College cloud.'
                  : 'Viewing offline cached cohort data and directives.'}
              </p>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-1.5 shrink-0">
            {!justReconnected && (
              <>
                <button
                  type="button"
                  onClick={handleCheckConnection}
                  disabled={isChecking}
                  className="px-2.5 py-1.5 rounded-xl bg-white/80 dark:bg-slate-800/80 hover:bg-white dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-all border border-slate-200 dark:border-slate-700 flex items-center gap-1.5 shadow-sm disabled:opacity-50"
                  title="Check Network Connection"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isChecking ? 'animate-spin text-indigo-500' : ''}`} />
                  <span className="hidden sm:inline">{isChecking ? 'Probing...' : 'Retry'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowDetailModal(true)}
                  className="px-2.5 py-1.5 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 text-xs font-semibold transition-all border border-amber-500/20 hidden md:inline-flex"
                >
                  Details
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => setIsDismissed(true)}
              className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors"
              aria-label="Dismiss banner"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Offline Storage & PWA Cache Inspection Modal */}
      {showDetailModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-md">
          <div className="liquid-glass max-w-lg w-full rounded-3xl p-6 sm:p-7 shadow-2xl space-y-5 animate-in fade-in zoom-in-95">
            <div className="flex items-start justify-between pb-3 border-b border-white/20 dark:border-white/10">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-500">
                  <HardDrive className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold font-serif-display text-slate-900 dark:text-white">
                    Offline PWA Resilience Engine
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    National Engineering College Autonomous Service Worker
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowDetailModal(false)}
                className="p-1 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                Elite Track is engineered with an institutional offline-first caching layer. If campus Wi-Fi drops or mobile network fluctuates, you can continue viewing all student records and directives without interruption.
              </p>

              <div className="grid grid-cols-2 gap-2 pt-2">
                <div className="p-3 rounded-2xl bg-white/40 dark:bg-white/5 border border-white/20 dark:border-white/10">
                  <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400 font-semibold mb-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Cohort Standings</span>
                  </div>
                  <span className="text-[11px] text-slate-500">Cached in device storage</span>
                </div>

                <div className="p-3 rounded-2xl bg-white/40 dark:bg-white/5 border border-white/20 dark:border-white/10">
                  <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400 font-semibold mb-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Contest Schedules</span>
                  </div>
                  <span className="text-[11px] text-slate-500">Saved offline calendar</span>
                </div>

                <div className="p-3 rounded-2xl bg-white/40 dark:bg-white/5 border border-white/20 dark:border-white/10">
                  <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400 font-semibold mb-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Placement Directives</span>
                  </div>
                  <span className="text-[11px] text-slate-500">Available for review</span>
                </div>

                <div className="p-3 rounded-2xl bg-white/40 dark:bg-white/5 border border-white/20 dark:border-white/10">
                  <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400 font-semibold mb-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Queue Submissions</span>
                  </div>
                  <span className="text-[11px] text-slate-500">Auto-syncs on reconnection</span>
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-white/20 dark:border-white/10 flex justify-end gap-2">
              <button
                type="button"
                onClick={handleCheckConnection}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-all inline-flex items-center gap-2 shadow-md shadow-indigo-600/20"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isChecking ? 'animate-spin' : ''}`} />
                <span>Test Connection Now</span>
              </button>
              <button
                type="button"
                onClick={() => setShowDetailModal(false)}
                className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-semibold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

// ============================================================================
// 2. LIQUID GLASS GLOBAL LOADING OVERLAY
// ============================================================================
interface LiquidLoadingOverlayProps {
  isVisible: boolean;
  title?: string;
  message?: string;
}

export const LiquidLoadingOverlay: React.FC<LiquidLoadingOverlayProps> = ({
  isVisible,
  title = 'Synchronizing Elite Track',
  message = 'Connecting to National Engineering College cloud cluster...',
}) => {
  if (!isVisible) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-2xl animate-in fade-in duration-300">
      <div className="liquid-glass max-w-sm w-full rounded-3xl p-8 text-center flex flex-col items-center space-y-6 shadow-2xl relative overflow-hidden border border-white/20">
        {/* Subtle Ambient Refraction Spot */}
        <div className="absolute -top-16 -left-16 w-32 h-32 rounded-full bg-indigo-500/25 blur-3xl pointer-events-none" />
        <div className="absolute -bottom-16 -right-16 w-32 h-32 rounded-full bg-teal-400/25 blur-3xl pointer-events-none" />

        {/* Dual Liquid Orbital Spinner */}
        <div className="relative w-20 h-20 flex items-center justify-center">
          <div className="absolute inset-0 rounded-full border-2 border-indigo-400/20 border-t-indigo-500 animate-spin" />
          <div className="absolute inset-2 rounded-full border-2 border-teal-400/20 border-b-teal-400 animate-spin [animation-direction:reverse] [animation-duration:1.5s]" />
          
          <div className="w-10 h-10 rounded-2xl bg-white/20 dark:bg-white/10 backdrop-blur-xl border border-white/30 flex items-center justify-center shadow-lg">
            <Sparkles className="w-5 h-5 text-amber-400 animate-pulse" />
          </div>
        </div>

        {/* Heading & Context */}
        <div className="space-y-1.5 relative z-10">
          <span className="text-[10px] uppercase font-bold tracking-widest text-indigo-400">
            Institutional Gateway
          </span>
          <h2 className="text-lg font-bold font-serif-display text-slate-900 dark:text-white">
            {title}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-300 max-w-xs leading-relaxed">
            {message}
          </p>
        </div>

        {/* Shimmering Progress Bar */}
        <div className="w-full bg-slate-200/50 dark:bg-slate-800/50 h-1.5 rounded-full overflow-hidden relative border border-white/10">
          <div className="h-full rounded-full bg-gradient-to-r from-indigo-500 via-teal-400 to-amber-400 skeleton-shimmer w-full" />
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// 3. LIQUID NETWORK ERROR / RETRY CARD
// ============================================================================
interface LiquidNetworkErrorCardProps {
  title?: string;
  description?: string;
  onRetry: () => void;
  isRetrying?: boolean;
}

export const LiquidNetworkErrorCard: React.FC<LiquidNetworkErrorCardProps> = ({
  title = 'Network Connection Interrupted',
  description = 'Unable to establish a secure link with external evaluation servers. Please verify your connection or retry.',
  onRetry,
  isRetrying = false,
}) => {
  return (
    <div className="liquid-glass rounded-3xl p-6 sm:p-8 text-center flex flex-col items-center space-y-4 max-w-md mx-auto my-6 border border-rose-500/20 shadow-xl">
      <div className="w-14 h-14 rounded-2xl bg-rose-500/10 border border-rose-500/20 flex items-center justify-center text-rose-500">
        <Radio className="w-7 h-7 animate-pulse" />
      </div>

      <div className="space-y-1">
        <h3 className="text-base font-bold font-serif-display text-slate-900 dark:text-white">
          {title}
        </h3>
        <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
          {description}
        </p>
      </div>

      <button
        type="button"
        onClick={onRetry}
        disabled={isRetrying}
        className="px-5 py-2.5 rounded-xl bg-[#0A192F] hover:bg-[#163359] text-white text-xs font-bold transition-all inline-flex items-center gap-2 shadow-md disabled:opacity-50"
      >
        <RefreshCw className={`w-3.5 h-3.5 ${isRetrying ? 'animate-spin text-amber-400' : ''}`} />
        <span>{isRetrying ? 'Re-establishing Link...' : 'Retry Connection'}</span>
      </button>
    </div>
  );
};
