import React from 'react';
import { LucideIcon } from 'lucide-react';

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description: string;
  actionText?: string;
  onAction?: () => void;
  className?: string;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon: Icon,
  title,
  description,
  actionText,
  onAction,
  className = '',
}) => {
  return (
    <div
      className={`p-10 rounded-2xl bg-white dark:bg-[#0E2033] border border-slate-200 dark:border-slate-800 text-center flex flex-col items-center justify-center ${className}`}
    >
      <div className="w-14 h-14 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 flex items-center justify-center mb-4 border border-slate-200/60 dark:border-slate-700/60">
        <Icon className="w-6 h-6" />
      </div>
      <h3 className="text-base font-bold font-serif-display text-[#0A192F] dark:text-white">
        {title}
      </h3>
      <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mt-1.5 leading-relaxed">
        {description}
      </p>
      {actionText && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-5 px-4 py-2 rounded-xl bg-[#0A192F] dark:bg-amber-500 hover:bg-[#163359] dark:hover:bg-amber-400 text-white dark:text-slate-950 text-xs font-bold transition-colors shadow-sm"
        >
          {actionText}
        </button>
      )}
    </div>
  );
};
