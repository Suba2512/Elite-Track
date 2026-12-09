import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  History,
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
  downloadAssessmentImportTemplate,
  parseSpreadsheetBuffer,
  RawImportRow,
  validateAssessmentImportRows,
} from '../../utils/assessmentLogic';
import {
  fetchImportHistoryAndAudit,
  importAssessmentResultsTx,
} from '../../utils/assessmentService';
import { EmptyState } from '../common/EmptyState';

interface AssessmentImportWizardProps {
  assessment: AssessmentRecord;
  students: StudentRecord[];
  participants: AssessmentParticipant[];
  existingResults: AssessmentResult[];
  onImportComplete: () => Promise<void> | void;
  onTriggerToast: (msg: string, type?: 'success' | 'info' | 'warning') => void;
}

export const AssessmentImportWizard: React.FC<AssessmentImportWizardProps> = ({
  assessment,
  students,
  participants,
  existingResults,
  onImportComplete,
  onTriggerToast,
}) => {
  const [fileName, setFileName] = useState<string>('');
  const [rawRows, setRawRows] = useState<RawImportRow[]>([]);
  const [manualResolutionMap, setManualResolutionMap] = useState<Record<number, string>>({});
  const [activeBucket, setActiveBucket] = useState<'valid' | 'unmatched' | 'duplicates' | 'invalid'>('valid');
  const [importing, setImporting] = useState(false);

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

  const handleCommitImport = async () => {
    if (!preview || preview.matchedValid.length === 0) {
      onTriggerToast('No valid matched records ready to import.', 'warning');
      return;
    }
    setImporting(true);
    try {
      const res = await importAssessmentResultsTx(
        assessment.id,
        fileName || 'upload.xlsx',
        assessment.platform,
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
        `Imported ${res.importedCount} result(s) safely${
          res.skippedDuplicateCount > 0 ? ` (${res.skippedDuplicateCount} duplicate skipped)` : ''
        }.`,
        'success'
      );
      setRawRows([]);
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
              CSV / Excel Results Import — {assessment.title}
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Supports HackerRank or external platform exports. Max Marks:{' '}
              <strong className="text-slate-800 dark:text-slate-200">{assessment.maxMarks}</strong>. Existing results are never silently overwritten.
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

        <label className="block border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-amber-500/70 rounded-2xl p-6 text-center cursor-pointer transition-colors bg-slate-50/60 dark:bg-[#081524]">
          <input
            type="file"
            accept=".csv,.xlsx,.xls"
            className="hidden"
            onChange={(e) => handleFileSelected(e.target.files?.[0])}
          />
          <Upload className="w-7 h-7 text-amber-500 mx-auto mb-2" />
          <p className="text-xs font-semibold text-[#0A192F] dark:text-white">
            {fileName ? `Loaded: ${fileName}` : 'Click to upload CSV or Excel (.xlsx / .xls) result sheet'}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            Matches students by Email, Roll Number, or platform handle. You will review unmatched, duplicate, and invalid rows before saving.
          </p>
        </label>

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
