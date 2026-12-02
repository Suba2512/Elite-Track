import React from 'react';
import { Layers, RotateCcw } from 'lucide-react';
import { StudentRecord } from '../../types';
import { getAvailableBatches, getAvailableForums } from '../../utils/batchUtils';

interface BatchScopeBarProps {
  students: StudentRecord[];
  selectedBatch: string;
  onChangeBatch: (batch: string) => void;
  selectedForum: string;
  onChangeForum: (forum: string) => void;
  scopedCount: number;
  labelPrefix?: string;
}

/**
 * Shared Batch Year & Forum filter bar for Mentor, HOD, and Principal workspaces
 * so different academic batches and student forums remain strictly separated.
 */
export const BatchScopeBar: React.FC<BatchScopeBarProps> = ({
  students,
  selectedBatch,
  onChangeBatch,
  selectedForum,
  onChangeForum,
  scopedCount,
  labelPrefix = 'Cohort Scope',
}) => {
  const batches = ['All', ...getAvailableBatches(students)];
  const forums = ['All', ...getAvailableForums(students)];
  const isFiltered = selectedBatch !== 'All' || selectedForum !== 'All';

  return (
    <div className="bg-white dark:bg-[#0E2033] rounded-2xl px-4 py-3 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-3">
      <div className="flex items-center gap-2 text-xs">
        <div className="w-7 h-7 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
          <Layers className="w-3.5 h-3.5" />
        </div>
        <div>
          <span className="font-bold text-slate-900 dark:text-white">{labelPrefix}</span>
          <span className="text-slate-400 mx-1.5">·</span>
          <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
            Showing <strong className="text-amber-600 dark:text-amber-400">{scopedCount}</strong> of {students.length} students
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label="Filter workspace by academic batch"
          value={selectedBatch}
          onChange={(e) => onChangeBatch(e.target.value)}
          className="px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-amber-500 cursor-pointer"
        >
          {batches.map((b) => (
            <option key={b} value={b}>
              {b === 'All' ? 'All Batches (Combined)' : `Batch ${b}`}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter workspace by student forum"
          value={forumOptionsValue(forums, selectedForum)}
          onChange={(e) => onChangeForum(e.target.value)}
          className="px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-amber-500 cursor-pointer"
        >
          {forums.map((f) => (
            <option key={f} value={f}>
              {f === 'All' ? 'All Forums / Tracks' : f}
            </option>
          ))}
        </select>

        {isFiltered && (
          <button
            type="button"
            onClick={() => {
              onChangeBatch('All');
              onChangeForum('All');
            }}
            className="px-2.5 py-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 text-[11px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer"
            title="Reset batch and forum filter"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Reset</span>
          </button>
        )}
      </div>
    </div>
  );
};

function forumOptionsValue(options: string[], current: string): string {
  return options.includes(current) ? current : 'All';
}
