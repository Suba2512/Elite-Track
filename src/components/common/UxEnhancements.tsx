import React, { useCallback, useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';

/**
 * 03. Skeleton Transition
 * Smoothly cross-fades from a Liquid Glass shimmer skeleton to loaded content.
 */
export const SkeletonTransition: React.FC<{
  loading: boolean;
  skeleton: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}> = ({ loading, skeleton, children, className = '' }) => {
  if (loading) {
    return (
      <div className={`animate-pulse ${className}`} aria-busy="true" aria-live="polite">
        {skeleton}
      </div>
    );
  }
  return <div className={`transition-opacity duration-300 opacity-100 ${className}`}>{children}</div>;
};

export const SkeletonCard: React.FC<{ className?: string }> = ({ className = '' }) => (
  <div
    className={`rounded-2xl border border-amber-500/15 bg-white/60 dark:bg-zinc-900/50 backdrop-blur-md p-5 space-y-3 ${className}`}
  >
    <div className="flex items-center justify-between gap-3">
      <div className="h-4 w-24 rounded-full bg-zinc-300/70 dark:bg-zinc-700/60" />
      <div className="h-5 w-16 rounded-full bg-amber-500/20" />
    </div>
    <div className="h-5 w-3/4 rounded-lg bg-zinc-300/80 dark:bg-zinc-700/70" />
    <div className="h-3.5 w-1/2 rounded-lg bg-zinc-200/80 dark:bg-zinc-800/70" />
    <div className="pt-2 flex gap-2">
      <div className="h-8 w-24 rounded-xl bg-zinc-300/60 dark:bg-zinc-700/50" />
      <div className="h-8 w-20 rounded-xl bg-zinc-200/60 dark:bg-zinc-800/50" />
    </div>
  </div>
);

/**
 * 05. Elastic Overscroll
 * Adds subtle touch-pull spring bounce on mobile/touch devices without affecting desktop scroll.
 */
export const ElasticScrollContainer: React.FC<{
  children: React.ReactNode;
  className?: string;
}> = ({ children, className = '' }) => {
  const [pullOffset, setPullOffset] = useState(0);
  const startYRef = useRef<number | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const handleTouchStart = (e: React.TouchEvent) => {
    const el = containerRef.current;
    if (el && el.scrollTop <= 0) {
      startYRef.current = e.touches[0].clientY;
    } else {
      startYRef.current = null;
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (startYRef.current === null) return;
    const delta = e.touches[0].clientY - startYRef.current;
    if (delta > 0) {
      // Logarithmic resistance for natural rubber-band feel
      const damped = Math.min(42, Math.pow(delta, 0.72));
      setPullOffset(damped);
    }
  };

  const handleTouchEnd = () => {
    startYRef.current = null;
    if (pullOffset !== 0) {
      setPullOffset(0);
    }
  };

  return (
    <div
      ref={containerRef}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      style={{
        transform: pullOffset ? `translateY(${pullOffset}px)` : undefined,
        transition: pullOffset === 0 ? 'transform 320ms cubic-bezier(0.22, 1, 0.36, 1)' : 'none',
        overscrollBehaviorY: 'contain',
      }}
      className={className}
    >
      {children}
    </div>
  );
};

/**
 * 06. Swipe Actions
 * Touch-only horizontal swipe wrapper revealing quick actions underneath; desktop layout stays untouched.
 */
export const SwipeActionRow: React.FC<{
  children: React.ReactNode;
  onSwipeRight?: () => void;
  onSwipeLeft?: () => void;
  rightLabel?: string;
  leftLabel?: string;
  className?: string;
}> = ({
  children,
  onSwipeRight,
  onSwipeLeft,
  rightLabel = 'Save',
  leftLabel = 'Remind',
  className = '',
}) => {
  const [offsetX, setOffsetX] = useState(0);
  const startXRef = useRef<number | null>(null);
  const startYRef = useRef<number | null>(null);

  const onTouchStart = (e: React.TouchEvent) => {
    startXRef.current = e.touches[0].clientX;
    startYRef.current = e.touches[0].clientY;
  };

  const onTouchMove = (e: React.TouchEvent) => {
    if (startXRef.current === null || startYRef.current === null) return;
    const dx = e.touches[0].clientX - startXRef.current;
    const dy = e.touches[0].clientY - startYRef.current;
    if (Math.abs(dy) > Math.abs(dx)) return; // Vertical scroll takes priority
    if (dx > 0 && !onSwipeRight) return;
    if (dx < 0 && !onSwipeLeft) return;
    setOffsetX(Math.max(-88, Math.min(88, dx)));
  };

  const onTouchEnd = () => {
    if (offsetX >= 60 && onSwipeRight) {
      onSwipeRight();
    } else if (offsetX <= -60 && onSwipeLeft) {
      onSwipeLeft();
    }
    startXRef.current = null;
    startYRef.current = null;
    setOffsetX(0);
  };

  return (
    <div className={`relative overflow-hidden rounded-2xl ${className}`}>
      {offsetX > 8 && onSwipeRight && (
        <div className="absolute inset-y-0 left-0 flex items-center pl-4 pr-6 bg-amber-500/20 text-amber-600 dark:text-amber-300 text-xs font-semibold pointer-events-none">
          {rightLabel}
        </div>
      )}
      {offsetX < -8 && onSwipeLeft && (
        <div className="absolute inset-y-0 right-0 flex items-center pr-4 pl-6 bg-sky-500/20 text-sky-600 dark:text-sky-300 text-xs font-semibold pointer-events-none">
          {leftLabel}
        </div>
      )}
      <div
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        style={{
          transform: offsetX ? `translateX(${offsetX}px)` : undefined,
          transition: offsetX === 0 ? 'transform 240ms cubic-bezier(0.22, 1, 0.36, 1)' : 'none',
        }}
      >
        {children}
      </div>
    </div>
  );
};

/**
 * 07. Hold to Confirm
 * Requires holding for ~1.1s for destructive actions to prevent accidental clicks.
 */
export const HoldToConfirmButton: React.FC<{
  onConfirm: () => void;
  children: React.ReactNode;
  holdDurationMs?: number;
  disabled?: boolean;
  className?: string;
  title?: string;
}> = ({
  onConfirm,
  children,
  holdDurationMs = 1100,
  disabled = false,
  className = '',
  title = 'Hold to confirm',
}) => {
  const [progress, setProgress] = useState(0);
  const rafRef = useRef<number | null>(null);
  const startRef = useRef<number>(0);

  const cancelHold = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    setProgress(0);
  }, []);

  const startHold = useCallback(() => {
    if (disabled) return;
    startRef.current = performance.now();
    const tick = (now: number) => {
      const elapsed = now - startRef.current;
      const pct = Math.min(100, (elapsed / holdDurationMs) * 100);
      setProgress(pct);
      if (pct >= 100) {
        rafRef.current = null;
        setProgress(0);
        onConfirm();
        return;
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  }, [disabled, holdDurationMs, onConfirm]);

  useEffect(() => cancelHold, [cancelHold]);

  return (
    <button
      type="button"
      disabled={disabled}
      title={title}
      onPointerDown={startHold}
      onPointerUp={cancelHold}
      onPointerLeave={cancelHold}
      onPointerCancel={cancelHold}
      onKeyDown={(e) => {
        if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
          e.preventDefault();
          startHold();
        }
      }}
      onKeyUp={(e) => {
        if (e.key === ' ' || e.key === 'Enter') {
          cancelHold();
        }
      }}
      className={`relative overflow-hidden select-none ${className}`}
    >
      {progress > 0 && (
        <span
          aria-hidden="true"
          className="absolute inset-y-0 left-0 bg-red-500/30 dark:bg-red-400/30 pointer-events-none transition-none"
          style={{ width: `${progress}%` }}
        />
      )}
      <span className="relative z-10 inline-flex items-center gap-1.5">{children}</span>
    </button>
  );
};

/**
 * 08. Floating Toolbar + 10. Multi-selection Stacking
 * Appears at the bottom when items are selected, displaying stacked chips and bulk actions.
 */
export interface StackedSelectionItem {
  id: string;
  label: string;
}

export const FloatingActionToolbar: React.FC<{
  selectedItems: StackedSelectionItem[];
  onClear: () => void;
  actions: React.ReactNode;
}> = ({ selectedItems, onClear, actions }) => {
  if (selectedItems.length === 0) return null;

  const visibleChips = selectedItems.slice(0, 3);
  const overflowCount = Math.max(0, selectedItems.length - visibleChips.length);

  return (
    <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 max-w-[95vw]">
      <div className="flex flex-wrap items-center gap-3 px-4 py-2.5 rounded-2xl border border-amber-500/30 bg-white/90 dark:bg-zinc-950/90 backdrop-blur-xl shadow-2xl">
        {/* Multi-selection stacking */}
        <div className="flex items-center gap-2">
          <div className="flex -space-x-2">
            {visibleChips.map((item) => (
              <span
                key={item.id}
                title={item.label}
                className="inline-flex h-7 w-7 items-center justify-center rounded-full border-2 border-white dark:border-zinc-900 bg-amber-500 text-[11px] font-bold text-zinc-950 shadow-sm"
              >
                {item.label.trim().charAt(0).toUpperCase() || '?'}
              </span>
            ))}
            {overflowCount > 0 && (
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-full border-2 border-white dark:border-zinc-900 bg-zinc-200 dark:bg-zinc-800 text-[10px] font-bold text-zinc-800 dark:text-zinc-200">
                +{overflowCount}
              </span>
            )}
          </div>
          <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-100 whitespace-nowrap">
            {selectedItems.length} selected
          </span>
        </div>

        <div className="h-4 w-px bg-zinc-300 dark:bg-zinc-700 hidden sm:block" />

        <div className="flex items-center gap-2">{actions}</div>

        <button
          type="button"
          onClick={onClear}
          aria-label="Clear selection"
          className="ml-1 p-1 rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/60 dark:hover:bg-zinc-800/60 transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};

/**
 * 09. Particle Feedback
 * Lightweight canvas confetti/sparkle burst for milestones (respects prefers-reduced-motion).
 */
export function triggerParticleFeedback(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

  const canvas = document.createElement('canvas');
  canvas.style.position = 'fixed';
  canvas.style.inset = '0';
  canvas.style.width = '100vw';
  canvas.style.height = '100vh';
  canvas.style.pointerEvents = 'none';
  canvas.style.zIndex = '9999';
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  document.body.appendChild(canvas);

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    canvas.remove();
    return;
  }

  const colors = ['#F59E0B', '#FBBF24', '#10B981', '#38BDF8', '#FDE68A'];
  const particles = Array.from({ length: 36 }, () => {
    const angle = Math.random() * Math.PI * 2;
    const speed = 3 + Math.random() * 6;
    return {
      x: canvas.width / 2,
      y: canvas.height * 0.38,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 3,
      size: 4 + Math.random() * 4,
      color: colors[Math.floor(Math.random() * colors.length)],
      alpha: 1,
    };
  });

  let frame = 0;
  const maxFrames = 55;
  const animate = () => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    frame++;
    for (const p of particles) {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.22;
      p.alpha = Math.max(0, 1 - frame / maxFrames);
      ctx.globalAlpha = p.alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size / 2, 0, Math.PI * 2);
      ctx.fill();
    }
    if (frame < maxFrames) {
      requestAnimationFrame(animate);
    } else {
      canvas.remove();
    }
  };
  requestAnimationFrame(animate);
}
