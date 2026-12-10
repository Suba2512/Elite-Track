import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ClipboardPaste,
  Download,
  FileSpreadsheet,
  History,
  Image as ImageIcon,
  Link2,
  Loader2,
  Send,
  ShieldAlert,
  Upload,
  UserCheck,
  XCircle,
} from 'lucide-react';
import {
  AssessmentImportBatch,
  AssessmentParticipant,
  AssessmentRecord,
  AssessmentResult,
  AssessmentResultAuditLog,
  StudentRecord,
} from '../../types';
import {
  buildRawRowsFromExtracted,
  downloadAssessmentImportTemplate,
  parsePastedLeaderboardText,
  parseSpreadsheetBuffer,
  RawImportRow,
  validateAssessmentImportRows,
} from '../../utils/assessmentLogic';
import {
  fetchImportHistoryAndAudit,
  importAssessmentResultsTx,
} from '../../utils/assessmentService';
import { api } from '../../utils/apiClient';
import { EmptyState } from '../common/EmptyState';

interface AssessmentImportWizardProps {
  assessment: AssessmentRecord;
  students: StudentRecord[];
  participants: AssessmentParticipant[];
  existingResults: AssessmentResult[];
  onImportComplete: () => Promise<void> | void;
  onPublishLeaderboard?: () => Promise<void> | void;
  onTriggerToast: (msg: string, type?: 'success' | 'info' | 'warning') => void;
}

export const AssessmentImportWizard: React.FC<AssessmentImportWizardProps> = ({
  assessment,
  students,
  participants,
  existingResults,
  onImportComplete,
  onPublishLeaderboard,
  onTriggerToast,
}) => {
  const [importMode, setImportMode] = useState<'file' | 'paste' | 'screenshot'>('file');
  const [fileName, setFileName] = useState<string>('');
  const [rawRows, setRawRows] = useState<RawImportRow[]>([]);
  const [manualResolutionMap, setManualResolutionMap] = useState<Record<number, string>>({});
  const [activeBucket, setActiveBucket] = useState<'valid' | 'unmatched' | 'duplicates' | 'invalid'>('valid');
  const [importing, setImporting] = useState(false);
  const [lastImportedBanner, setLastImportedBanner] = useState<{ count: number } | null>(null);

  // Copy-Paste & Public URL states
  const [pastedText, setPastedText] = useState('');
  const [contestUrlInput, setContestUrlInput] = useState(assessment.externalUrl || '');
  const [fetchingUrl, setFetchingUrl] = useState(false);

  // Multi-Screenshot OCR Queue states (handles 17+ students across multiple scrolled screenshots)
  const [screenshotQueue, setScreenshotQueue] = useState<
    Array<{ id: string; name: string; mimeType: string; dataUrl: string }>
  >([]);
  const [extractingShot, setExtractingShot] = useState(false);
  const [extractProgress, setExtractProgress] = useState<string>('');
  const [screenshotWarning, setScreenshotWarning] = useState<string | null>(null);

  const [batches, setBatches] = useState<AssessmentImportBatch[]>([]);
  const [auditLogs, setAuditLogs] = useState<AssessmentResultAuditLog[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const studentNameMap = useMemo(
    () => new Map(students.map((s) => [s.id, `${s.name} (${s.rollNo || '—'})`])),
    [students]
  );

  const assignedStudents = useMemo(() => {
    const partIds = new Set(
      participants.filter((p) => p.assessmentId === assessment.id).map((p) => p.studentId)
    );
    if (partIds.size > 0) return students.filter((s) => partIds.has(s.id));
    return students;
  }, [assessment.id, participants, students]);

  const loadHistory = async () => {
    setLoadingHistory(true);
    try {
      const data = await fetchImportHistoryAndAudit(assessment.id);
      setBatches(data.batches);
      setAuditLogs(data.auditLogs);
    } finally {
      setLoadingHistory(false);
    }
  };

  useEffect(() => {
    loadHistory();
  }, [assessment.id]);

  const preview = useMemo(() => {
    if (rawRows.length === 0) return null;
    return validateAssessmentImportRows(
      rawRows,
      assessment,
      students,
      existingResults,
      participants,
      manualResolutionMap
    );
  }, [rawRows, assessment, students, existingResults, participants, manualResolutionMap]);

  const handleFileSelected = async (file?: File) => {
    if (!file) return;
    setFileName(file.name);
    setManualResolutionMap({});
    try {
      const buffer = await file.arrayBuffer();
      const parsed = parseSpreadsheetBuffer(buffer);
      if (parsed.length === 0) {
        onTriggerToast('No data rows were detected in the uploaded file.', 'warning');
        setRawRows([]);
        return;
      }
      setRawRows(parsed);
      setActiveBucket('valid');
      onTriggerToast(`Parsed ${parsed.length} row(s) from ${file.name}. Review preview before importing.`, 'info');
    } catch {
      onTriggerToast('Unable to parse file. Please upload a valid CSV or Excel (.xlsx/.xls) sheet.', 'warning');
    }
  };

  const handleParsePastedText = () => {
    const parsed = parsePastedLeaderboardText(pastedText);
    if (parsed.length === 0) {
      onTriggerToast(
        'Could not detect student & score rows from pasted text. Paste table rows with student name/roll/handle and marks.',
        'warning'
      );
      return;
    }
    setManualResolutionMap({});
    setFileName(`Pasted_${assessment.externalPlatformName || assessment.platform}_${new Date().toISOString().slice(0, 10)}`);
    setRawRows(parsed);
    setLastImportedBanner(null);
    setActiveBucket('valid');
    onTriggerToast(`Detected ${parsed.length} row(s) from pasted results. Review matches before saving.`, 'info');
  };

  const handleFetchPublicHackerRank = async () => {
    if (!contestUrlInput.trim()) {
      onTriggerToast('Paste a HackerRank contest leaderboard URL first.', 'warning');
      return;
    }
    setFetchingUrl(true);
    try {
      const res = await api.fetchPublicHackerRankLeaderboard(contestUrlInput.trim());
      if (!res.ok || !res.rows) {
        onTriggerToast(res.message || 'Could not pull HackerRank leaderboard automatically.', 'warning');
        return;
      }
      if (res.rows.length === 0) {
        onTriggerToast('The HackerRank leaderboard returned 0 entries.', 'info');
        return;
      }
      const normalized = buildRawRowsFromExtracted(res.rows);
      setManualResolutionMap({});
      setFileName(`HackerRank_URL_${new Date().toISOString().slice(0, 10)}`);
      setRawRows(normalized);
      setLastImportedBanner(null);
      setActiveBucket('valid');
      onTriggerToast(`Fetched ${normalized.length} HackerRank row(s)! Review matches below.`, 'success');
    } finally {
      setFetchingUrl(false);
    }
  };

  const appendImagesToScreenshotQueue = (files: FileList | File[]) => {
    const fileArray = Array.from(files);
    if (fileArray.length === 0) return;

    const validFiles = fileArray.filter((file) =>
      ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'].includes(file.type)
    );
    if (validFiles.length < fileArray.length) {
      onTriggerToast('Some files were skipped. Please use PNG, JPG, or WebP screenshots.', 'warning');
    }
    if (validFiles.length === 0) return;

    setScreenshotWarning(null);
    validFiles.forEach((file, idx) => {
      const normalizedMime = file.type === 'image/jpg' ? 'image/jpeg' : file.type;
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          const dataUrl = reader.result;
          setScreenshotQueue((prev) => {
            if (prev.length >= 10) return prev;
            const nextNum = prev.length + 1;
            const displayName =
              file.name && file.name !== 'image.png'
                ? file.name
                : `screenshot-${nextNum}.png`;
            return [
              ...prev,
              {
                id: `${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 7)}`,
                name: displayName,
                mimeType: normalizedMime,
                dataUrl,
              },
            ];
          });
        }
      };
      reader.readAsDataURL(file);
    });
  };

  const handleScreenshotClipboardPaste = (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const pastedFiles: File[] = [];
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.startsWith('image/')) {
        const blob = items[i].getAsFile();
        if (blob) pastedFiles.push(blob);
      }
    }
    if (pastedFiles.length > 0) {
      e.preventDefault();
      appendImagesToScreenshotQueue(pastedFiles);
    }
  };

  const handleExtractScreenshots = async () => {
    if (screenshotQueue.length === 0) {
      onTriggerToast('Paste (Ctrl+V) or upload at least one result screenshot first.', 'warning');
      return;
    }
    setExtractingShot(true);
    setScreenshotWarning(null);
    const combinedRows: Array<{
      rank?: number;
      identifier: string;
      email?: string;
      rollNo?: string;
      score: number;
      status?: string;
    }> = [];
    const seenOverlapKeys = new Set<string>();

    try {
      for (let i = 0; i < screenshotQueue.length; i++) {
        const item = screenshotQueue[i];
        setExtractProgress(`Reading screenshot ${i + 1} of ${screenshotQueue.length}...`);

        const res = await api.extractAssessmentScreenshot({
          imageBase64: item.dataUrl,
          mimeType: item.mimeType,
          maxMarks: assessment.maxMarks,
          platformName: assessment.externalPlatformName || assessment.platform,
        });

        if (!res.ok) {
          const msg = res.message || `Could not extract scores from screenshot #${i + 1}.`;
          setScreenshotWarning(msg);
          onTriggerToast(msg, 'warning');
          if (
            res.status === 401 ||
            res.status === 403 ||
            res.status === 503 ||
            res.error === 'SCREENSHOT_AI_UNCONFIGURED'
          ) {
            return;
          }
          continue;
        }

        for (const row of res.rows || []) {
          const key = (row.email || row.rollNo || row.identifier || '')
            .trim()
            .replace(/^@+/, '')
            .toLowerCase();
          if (key && seenOverlapKeys.has(key)) {
            continue; // Skip repeated boundary student across scrolled screenshots
          }
          if (key) seenOverlapKeys.add(key);
          combinedRows.push(row);
        }
      }

      if (combinedRows.length === 0) {
        setScreenshotWarning(
          'No readable score rows were spotted across the uploaded screenshot(s). Try zooming or cropping closely to the leaderboard table.'
        );
        onTriggerToast('No score rows detected in screenshots.', 'warning');
        return;
      }

      const normalized = buildRawRowsFromExtracted(combinedRows);
      setManualResolutionMap({});
      setFileName(
        screenshotQueue.length === 1
          ? `Screenshot_${screenshotQueue[0].name}`
          : `Screenshots_Batch_${screenshotQueue.length}imgs_${new Date().toISOString().slice(0, 10)}`
      );
      setRawRows(normalized);
      setLastImportedBanner(null);
      setActiveBucket('valid');
      onTriggerToast(
        `Extracted ${normalized.length} unique row(s) from ${screenshotQueue.length} screenshot(s)! Review matches carefully before saving.`,
        'success'
      );
    } finally {
      setExtractingShot(false);
      setExtractProgress('');
    }
  };

  const handleCommitImport = async () => {
    if (!preview || preview.matchedValid.length === 0) {
      onTriggerToast('No valid matched records ready to import.', 'warning');
      return;
    }
    setImporting(true);
    try {
      const sourceLabel = assessment.externalPlatformName || assessment.platform;
      const res = await importAssessmentResultsTx(
        assessment.id,
        fileName || 'upload.xlsx',
        sourceLabel,
        preview.matchedValid.map((row) => ({
          student_id: row.student.id,
          obtained_marks: row.obtainedMarks,
          attempt_number: row.attemptNumber,
          completion_status: row.completionStatus,
          external_identifier: row.externalIdentifier,
          submitted_at: row.submittedAt,
        })),
        {
          totalRows: preview.totalRows,
          unmatchedCount: preview.unmatched.length,
          invalidCount: preview.invalid.length,
          unmatchedRows: preview.unmatched.map((u) => ({
            rowIndex: u.rowIndex,
            identifier: u.identifier,
            reason: u.reason,
          })),
        }
      );

      if (res.error) {
        onTriggerToast(`Import failed: ${res.error}`, 'warning');
        return;
      }

      onTriggerToast(
        `Saved ${res.importedCount} result(s) permanently${
          res.skippedDuplicateCount > 0 ? ` (${res.skippedDuplicateCount} duplicate skipped)` : ''
        }.`,
        'success'
      );
      setLastImportedBanner({ count: res.importedCount });
      setRawRows([]);
      setPastedText('');
      setFileName('');
      setManualResolutionMap({});
      await loadHistory();
      await onImportComplete();
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Step 1 & 2 Controls */}
      <div className="bg-white dark:bg-[#0E2033] rounded-2xl p-5 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h4 className="text-sm font-bold text-[#0A192F] dark:text-white flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-[#0D9488]" />
              Multi-Mode Results Importer — {assessment.title}
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Platform: <strong className="text-slate-700 dark:text-slate-200">{assessment.externalPlatformName || assessment.platform}</strong> · Max Marks:{' '}
              <strong className="text-slate-800 dark:text-slate-200">{assessment.maxMarks}</strong> · Upload Excel/CSV, paste copied HackerRank/LMS rows, or read a screenshot.
            </p>
          </div>
          <button
            type="button"
            onClick={() => downloadAssessmentImportTemplate(assessment, assignedStudents)}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 hover:border-[#0D9488] text-xs font-semibold text-[#0A192F] dark:text-white transition-colors shrink-0"
          >
            <Download className="w-3.5 h-3.5 text-[#0D9488]" />
            Download Template (.xlsx)
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="flex flex-wrap gap-2 p-1.5 rounded-xl bg-slate-100 dark:bg-[#081524] border border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setImportMode('file')}
            className={`flex-1 min-w-[150px] px-3 py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              importMode === 'file'
                ? 'bg-white dark:bg-[#0E2033] text-[#0A192F] dark:text-amber-300 shadow-sm border border-amber-500/30'
                : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>CSV / Excel Upload</span>
          </button>
          <button
            type="button"
            onClick={() => setImportMode('paste')}
            className={`flex-1 min-w-[170px] px-3 py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              importMode === 'paste'
                ? 'bg-white dark:bg-[#0E2033] text-[#0A192F] dark:text-amber-300 shadow-sm border border-amber-500/30'
                : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <ClipboardPaste className="w-3.5 h-3.5" />
            <span>Copy-Paste / HackerRank URL</span>
          </button>
          <button
            type="button"
            onClick={() => setImportMode('screenshot')}
            className={`flex-1 min-w-[160px] px-3 py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              importMode === 'screenshot'
                ? 'bg-white dark:bg-[#0E2033] text-[#0A192F] dark:text-amber-300 shadow-sm border border-amber-500/30'
                : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <Camera className="w-3.5 h-3.5" />
            <span>Screenshot Paste / Upload</span>
          </button>
        </div>

        {/* Post-Import Publish Shortcut */}
        {lastImportedBanner && (
          <div className="p-3.5 rounded-xl bg-teal-500/10 border border-teal-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <div className="text-teal-700 dark:text-teal-300">
              <strong>Saved {lastImportedBanner.count} score(s) permanently!</strong>
              {!assessment.resultsPublished
                ? ' Publish now so students can see rankings and who came 1st on the Leaderboard.'
                : ' Leaderboard has been updated automatically.'}
            </div>
            {onPublishLeaderboard && !assessment.resultsPublished && (
              <button
                type="button"
                onClick={onPublishLeaderboard}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-white font-bold shrink-0 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Publish &amp; View Leaderboard</span>
              </button>
            )}
          </div>
        )}

        {/* MODE 1: FILE UPLOAD */}
        {importMode === 'file' && (
          <label className="block border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-amber-500/70 rounded-2xl p-6 text-center cursor-pointer transition-colors bg-slate-50/60 dark:bg-[#081524]">
            <input
              type="file"
              accept=".csv,.xlsx,.xls"
              className="hidden"
              onChange={(e) => {
                setLastImportedBanner(null);
                void handleFileSelected(e.target.files?.[0]);
              }}
            />
            <Upload className="w-7 h-7 text-amber-500 mx-auto mb-2" />
            <p className="text-xs font-semibold text-[#0A192F] dark:text-white">
              {fileName ? `Loaded: ${fileName}` : 'Click to upload CSV or Excel (.xlsx / .xls) result sheet'}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
              Matches students by Email, Roll Number, Name, or platform handle. You will review matches before saving.
            </p>
          </label>
        )}

        {/* MODE 2: COPY-PASTE OR PUBLIC HACKERRANK URL */}
        {importMode === 'paste' && (
          <div className="space-y-4">
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#081524] border border-slate-200 dark:border-slate-800 space-y-2">
              <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                <Link2 className="w-3.5 h-3.5 text-amber-500" />
                <span>Option A — Fetch Public HackerRank Contest Leaderboard URL</span>
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="url"
                  value={contestUrlInput}
                  onChange={(e) => setContestUrlInput(e.target.value)}
                  placeholder="https://www.hackerrank.com/contests/my-contest/leaderboard"
                  className="flex-1 px-3 py-2 rounded-xl bg-white dark:bg-[#0E2033] border border-slate-200 dark:border-slate-700 text-xs"
                />
                <button
                  type="button"
                  disabled={fetchingUrl}
                  onClick={() => void handleFetchPublicHackerRank()}
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-black text-xs font-bold shrink-0 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {fetchingUrl && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{fetchingUrl ? 'Fetching...' : 'Fetch URL'}</span>
                </button>
              </div>
              <p className="text-[11px] text-slate-500">
                Works for public/open HackerRank contests. For private college contests, open the leaderboard in Chrome, select rows (Ctrl+C), and paste below.
              </p>
            </div>

            <div className="space-y-2">
              <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                <ClipboardPaste className="w-3.5 h-3.5 text-[#0D9488]" />
                <span>Option B — Paste Table Rows Directly (HackerRank, College LMS Quiz, Google Forms, or Excel)</span>
              </label>
              <textarea
                rows={6}
                value={pastedText}
                onChange={(e) => setPastedText(e.target.value)}
                placeholder={`Paste copied leaderboard rows here, for example:\n1\taarav_cs\t95.5\t00:31:10\n2\t22CSE012\t88\t00:40:05\nOR\nKarthik Raja M\t92`}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#081524] border border-slate-200 dark:border-slate-700 text-xs font-mono leading-relaxed"
              />
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-slate-400">
                  Zero Excel file needed — highlights any unmatched handle/name for 1-click assignment.
                </span>
                <button
                  type="button"
                  onClick={handleParsePastedText}
                  disabled={!pastedText.trim()}
                  className="px-4 py-2 rounded-xl bg-[#0D9488] hover:bg-teal-500 disabled:opacity-40 text-white text-xs font-bold cursor-pointer"
                >
                  Parse Pasted Results
                </button>
              </div>
            </div>
          </div>
        )}

        {/* MODE 3: MULTI-SCREENSHOT PASTE / UPLOAD */}
        {importMode === 'screenshot' && (
          <div
            onPaste={handleScreenshotClipboardPaste}
            tabIndex={0}
            className="space-y-3 rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 focus:border-amber-500 p-5 bg-slate-50/60 dark:bg-[#081524] outline-none"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-xs font-bold text-[#0A192F] dark:text-white flex items-center gap-1.5">
                  <ImageIcon className="w-4 h-4 text-amber-500" />
                  <span>Paste Multiple Screenshots (Ctrl+V) or Upload Images</span>
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Need 2–3 screenshots to cover all 17 students? Click here and press Ctrl+V one by one, or select multiple PNG/JPG files at once. Overlapping students are automatically deduplicated.
                </p>
              </div>
              <label className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0E2033] text-xs font-semibold text-[#0A192F] dark:text-white hover:border-amber-500 cursor-pointer shrink-0 text-center">
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files) appendImagesToScreenshotQueue(e.target.files);
                    e.target.value = '';
                  }}
                />
                Add Screenshot Files
              </label>
            </div>

            {screenshotQueue.length > 0 && (
              <div className="space-y-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-mono text-slate-600 dark:text-slate-300 font-semibold">
                    {screenshotQueue.length} screenshot(s) queued (up to 10)
                  </span>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setScreenshotQueue([]);
                        setScreenshotWarning(null);
                      }}
                      className="text-slate-400 hover:text-rose-500 font-semibold cursor-pointer"
                    >
                      Clear All
                    </button>
                    <button
                      type="button"
                      disabled={extractingShot}
                      onClick={() => void handleExtractScreenshots()}
                      className="px-4 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-black font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {extractingShot && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>
                        {extractingShot
                          ? extractProgress || 'Reading Screenshots...'
                          : `Read Scores from ${screenshotQueue.length} Screenshot${screenshotQueue.length > 1 ? 's' : ''}`}
                      </span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {screenshotQueue.map((shot, idx) => (
                    <div
                      key={shot.id}
                      className="relative rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0E2033] p-2 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-mono font-bold text-amber-600 dark:text-amber-400 truncate">
                          #{idx + 1} · {shot.name}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setScreenshotQueue((prev) => prev.filter((item) => item.id !== shot.id))
                          }
                          className="text-slate-400 hover:text-rose-500 font-bold px-1 cursor-pointer"
                          aria-label={`Remove screenshot ${idx + 1}`}
                        >
                          ×
                        </button>
                      </div>
                      <img
                        src={shot.dataUrl}
                        alt={`Result screenshot ${idx + 1}`}
                        className="h-32 w-full rounded-lg object-contain bg-slate-50 dark:bg-[#081524]"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {screenshotWarning && (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-800 dark:text-amber-200">
                {screenshotWarning}
              </div>
            )}
          </div>
        )}

        {/* Preview Matrix */}
        {preview && (
          <div className="space-y-4 pt-2 border-t border-slate-200 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setActiveBucket('valid')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 border transition-colors ${
                    activeBucket === 'valid'
                      ? 'bg-teal-500/15 text-teal-600 dark:text-teal-300 border-teal-500/40'
                      : 'border-slate-200 dark:border-slate-700 text-slate-500'
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Valid Matches ({preview.matchedValid.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveBucket('unmatched')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 border transition-colors ${
                    activeBucket === 'unmatched'
                      ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300 border-amber-500/40'
                      : 'border-slate-200 dark:border-slate-700 text-slate-500'
                  }`}
                >
                  <AlertTriangle className="w-3.5 h-3.5" />
                  Unmatched ({preview.unmatched.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveBucket('duplicates')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 border transition-colors ${
                    activeBucket === 'duplicates'
                      ? 'bg-blue-500/15 text-blue-600 dark:text-blue-300 border-blue-500/40'
                      : 'border-slate-200 dark:border-slate-700 text-slate-500'
                  }`}
                >
                  <ShieldAlert className="w-3.5 h-3.5" />
                  Duplicates ({preview.duplicates.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveBucket('invalid')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 border transition-colors ${
                    activeBucket === 'invalid'
                      ? 'bg-rose-500/15 text-rose-600 dark:text-rose-300 border-rose-500/40'
                      : 'border-slate-200 dark:border-slate-700 text-slate-500'
                  }`}
                >
                  <XCircle className="w-3.5 h-3.5" />
                  Invalid ({preview.invalid.length})
                </button>
              </div>

              <button
                type="button"
                disabled={importing || preview.matchedValid.length === 0}
                onClick={handleCommitImport}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-black text-xs font-bold transition-colors shadow-sm"
              >
                {importing ? 'Importing atomically...' : `Commit ${preview.matchedValid.length} Valid Result(s)`}
              </button>
            </div>

            {/* Active Bucket Table */}
            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              {activeBucket === 'valid' && (
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-[#081524] text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="px-3 py-2.5">Row</th>
                      <th className="px-3 py-2.5">Matched Student</th>
                      <th className="px-3 py-2.5">Score</th>
                      <th className="px-3 py-2.5">Percentage</th>
                      <th className="px-3 py-2.5">Attempt</th>
                      <th className="px-3 py-2.5">Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {preview.matchedValid.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-3 py-6 text-center text-slate-400">
                          No valid matched rows yet. Check Unmatched tab if students need manual resolution.
                        </td>
                      </tr>
                    ) : (
                      preview.matchedValid.map((row) => (
                        <tr key={`${row.rowIndex}-${row.student.id}`}>
                          <td className="px-3 py-2 font-mono text-slate-500">#{row.rowIndex}</td>
                          <td className="px-3 py-2 font-semibold text-[#0A192F] dark:text-white">
                            {row.student.name}{' '}
                            <span className="font-mono text-[11px] text-slate-400">({row.student.rollNo})</span>
                          </td>
                          <td className="px-3 py-2 font-mono font-bold">
                            {row.obtainedMarks} / {assessment.maxMarks}
                          </td>
                          <td className="px-3 py-2 font-mono text-teal-600 dark:text-teal-400">{row.percentage}%</td>
                          <td className="px-3 py-2 font-mono">#{row.attemptNumber}</td>
                          <td className="px-3 py-2 text-[11px] text-amber-500">{row.warning || row.completionStatus}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              )}

              {activeBucket === 'unmatched' && (
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-[#081524] text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="px-3 py-2.5">Row</th>
                      <th className="px-3 py-2.5">Uploaded Identifier</th>
                      <th className="px-3 py-2.5">Score</th>
                      <th className="px-3 py-2.5">Resolve Manually to Elite Squad Student</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {preview.unmatched.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-3 py-6 text-center text-slate-400">
                          All uploaded rows resolved cleanly.
                        </td>
                      </tr>
                    ) : (
                      preview.unmatched.map((u) => (
                        <tr key={u.rowIndex}>
                          <td className="px-3 py-2 font-mono text-slate-500">#{u.rowIndex}</td>
                          <td className="px-3 py-2">
                            <span className="font-semibold text-amber-600 dark:text-amber-400">{u.identifier}</span>
                            <div className="text-[11px] text-slate-400">{u.reason}</div>
                          </td>
                          <td className="px-3 py-2 font-mono font-bold">{u.obtainedMarks}</td>
                          <td className="px-3 py-2">
                            <div className="flex items-center gap-2">
                              <UserCheck className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              <select
                                value={manualResolutionMap[u.rowIndex] || ''}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setManualResolutionMap((prev) => ({ ...prev, [u.rowIndex]: val }));
                                }}
                                className="w-full max-w-xs px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#081524] border border-slate-200 dark:border-slate-700 text-xs"
                              >
                                <option value="">-- Leave Unmatched / Select Student --</option>
                                {students.map((s) => (
                                  <option key={s.id} value={s.id}>
                                    {s.name} ({s.rollNo}) — {s.email}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              )}

              {activeBucket === 'duplicates' && (
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-[#081524] text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="px-3 py-2.5">Row</th>
                      <th className="px-3 py-2.5">Student</th>
                      <th className="px-3 py-2.5">Score in Sheet</th>
                      <th className="px-3 py-2.5">Conflict Source & Reason</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {preview.duplicates.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-3 py-6 text-center text-slate-400">
                          No duplicate rows detected.
                        </td>
                      </tr>
                    ) : (
                      preview.duplicates.map((d) => (
                        <tr key={`${d.rowIndex}-${d.student.id}`}>
                          <td className="px-3 py-2 font-mono text-slate-500">#{d.rowIndex}</td>
                          <td className="px-3 py-2 font-semibold">
                            {d.student.name} ({d.student.rollNo})
                          </td>
                          <td className="px-3 py-2 font-mono">{d.obtainedMarks}</td>
                          <td className="px-3 py-2 text-blue-500 dark:text-blue-400">{d.reason}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              )}

              {activeBucket === 'invalid' && (
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-[#081524] text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="px-3 py-2.5">Row</th>
                      <th className="px-3 py-2.5">Identifier</th>
                      <th className="px-3 py-2.5">Raw Marks</th>
                      <th className="px-3 py-2.5">Validation Error</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {preview.invalid.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-3 py-6 text-center text-slate-400">
                          No invalid rows detected.
                        </td>
                      </tr>
                    ) : (
                      preview.invalid.map((inv) => (
                        <tr key={inv.rowIndex}>
                          <td className="px-3 py-2 font-mono text-slate-500">#{inv.rowIndex}</td>
                          <td className="px-3 py-2 font-semibold">{inv.identifier}</td>
                          <td className="px-3 py-2 font-mono text-rose-500">{inv.rawMarks}</td>
                          <td className="px-3 py-2 text-rose-500">{inv.reason}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Import History & Correction Audit Trail */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white dark:bg-[#0E2033] rounded-2xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm">
          <h5 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-3 flex items-center gap-1.5">
            <History className="w-3.5 h-3.5 text-amber-500" />
            Persisted Import History
          </h5>
          {loadingHistory ? (
            <p className="text-xs text-slate-400 py-4">Loading import logs...</p>
          ) : batches.length === 0 ? (
            <EmptyState
              icon={FileSpreadsheet}
              title="No import batches yet"
              description="Uploaded result spreadsheets for this assessment will be permanently logged here."
              className="p-6"
            />
          ) : (
            <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
              {batches.map((b) => (
                <div
                  key={b.id}
                  className="p-3 rounded-xl bg-slate-50 dark:bg-[#081524] border border-slate-200 dark:border-slate-800 text-xs flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-[#0A192F] dark:text-white truncate">{b.fileName}</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {new Date(b.importedAt).toLocaleString()} · {b.sourcePlatform}
                    </p>
                  </div>
                  <div className="text-right shrink-0 font-mono text-[11px]">
                    <span className="text-teal-500 font-bold">{b.importedCount} imported</span>
                    <div className="text-slate-400">
                      {b.skippedDuplicateCount} dup · {b.unmatchedCount} unm · {b.invalidCount} inv
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-[#0E2033] rounded-2xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm">
          <h5 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-3 flex items-center gap-1.5">
            <ShieldAlert className="w-3.5 h-3.5 text-[#0D9488]" />
            Score Audit Trail (Append-Only)
          </h5>
          {loadingHistory ? (
            <p className="text-xs text-slate-400 py-4">Loading audit trail...</p>
          ) : auditLogs.length === 0 ? (
            <EmptyState
              icon={ShieldAlert}
              title="No score changes recorded"
              description="Every imported score, manual entry, and audited correction is logged here."
              className="p-6"
            />
          ) : (
            <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
              {auditLogs.map((log) => (
                <div
                  key={log.id}
                  className="p-3 rounded-xl bg-slate-50 dark:bg-[#081524] border border-slate-200 dark:border-slate-800 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#0A192F] dark:text-white">
                      {studentNameMap.get(log.studentId) || log.studentId}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-amber-500/15 text-amber-500">
                      {log.action}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1">
                    {log.previousMarks != null ? `${log.previousMarks} → ` : 'Set to '}
                    <strong className="text-slate-800 dark:text-slate-200">{log.newMarks ?? '—'}</strong> · {log.reason}
                  </p>
                  <p className="text-[10px] text-slate-400 mt-0.5 font-mono">
                    {new Date(log.changedAt).toLocaleString()}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
