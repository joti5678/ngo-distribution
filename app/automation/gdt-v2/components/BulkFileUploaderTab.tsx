'use client';

import React, { useRef, useState } from 'react';
import SportyDatePicker from '@/app/components/SportyDatePicker';
import { ExtractedTableGrid, ParsedDayRecord } from '@/lib/gdtV2/types';
import { GdtOperationCompletePayload } from './GdtOperationCompleteModal';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  FileSpreadsheet,
  FileText,
  FileWarning,
  Layers,
  Loader2,
  Save,
  ShieldCheck,
  Sparkles,
  Table2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';

interface StrategyLite {
  id: string;
  name: string;
  strategy_scope: 'DAILY' | 'SUMMARY';
  report_category: string;
  is_active: boolean;
}

interface PreviewSheetOption {
  sheetName: string;
  isPrimaryCandidate: boolean;
  rowCount: number;
}

interface UploadPreviewItem {
  fileName: string;
  fileType: 'excel' | 'word' | 'pdf' | 'unsupported';
  ok: boolean;
  isScannedPdf?: boolean;
  dateMissingInFile?: boolean;
  usedFallbackDate?: boolean;
  error?: string;
  selectedSheet?: string;
  availableSheets?: PreviewSheetOption[];
  detectedScope?: 'DAILY' | 'SUMMARY';
  strategyId?: string | null;
  strategyName?: string;
  reportTitle?: string;
  manifestName?: string;
  manifestId?: string | null;
  manifestCreatedDate?: string | null;
  periodFrom?: string | null;
  periodTo?: string | null;
  totalHh?: number;
  totalQty?: number;
  dailyDaysCount?: number;
  manifestBreakdownCount?: number;
  plannedSummaryCount?: number;
  unmappedColumns?: string[];
  totalCheckStatus?: 'matched' | 'mismatch' | 'not_checked';
  totalCheckNotes?: string;
  rawTable?: ExtractedTableGrid | null;
  dailyRecords?: ParsedDayRecord[];
  manifestBreakdown?: ParsedDayRecord[];
}

interface BulkFileUploaderTabProps {
  strategies: StrategyLite[];
  onOperationComplete: (payload: GdtOperationCompletePayload) => void;
  onDataSaved: () => Promise<void>;
  onNavigateTab: (tab: 'daily' | 'summary') => void;
}

function buildAuthHeaders(): Record<string, string> {
  const headers: Record<string, string> = {};
  try {
    if (typeof window !== 'undefined') {
      const raw = localStorage.getItem('user_session');
      const parsed = raw ? JSON.parse(raw) : null;
      if (parsed?.id) headers['x-user-id'] = String(parsed.id);
    }
  } catch {
    // HttpOnly cookie handles auth
  }
  return headers;
}

export default function BulkFileUploaderTab({
  strategies,
  onOperationComplete,
  onDataSaved,
  onNavigateTab,
}: BulkFileUploaderTabProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [forcedScope, setForcedScope] = useState<'AUTO' | 'DAILY' | 'SUMMARY'>('AUTO');
  const [fallbackDate, setFallbackDate] = useState<string>('');
  const [selectedSheetsMap, setSelectedSheetsMap] = useState<Record<string, string>>({});
  const [strategyOverridesMap, setStrategyOverridesMap] = useState<Record<string, string>>({});
  const [expandedPreviewFiles, setExpandedPreviewFiles] = useState<Record<string, boolean>>({});

  const [previewItems, setPreviewItems] = useState<UploadPreviewItem[]>([]);
  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [isDragOver, setIsDragOver] = useState<boolean>(false);
  const [inlineError, setInlineError] = useState<string>('');

  const [confirmSaveStatus, setConfirmSaveStatus] = useState<'TEST' | 'FINAL' | null>(null);

  const runServerProcess = async (
    filesToProcess: File[],
    mode: 'preview' | 'save',
    recordStatus: 'TEST' | 'FINAL' = 'TEST',
    sheetsOverride?: Record<string, string>,
    stratOverride?: Record<string, string>,
    scopeOverride?: 'AUTO' | 'DAILY' | 'SUMMARY',
    fallbackDateOverride?: string
  ) => {
    if (filesToProcess.length === 0) return;

    setInlineError('');
    if (mode === 'preview') setIsScanning(true);
    else setIsSaving(true);

    try {
      const fd = new FormData();
      fd.append('mode', mode);
      fd.append('record_status', recordStatus);
      fd.append('forced_scope', scopeOverride || forcedScope);
      fd.append(
        'fallback_date',
        fallbackDateOverride !== undefined ? fallbackDateOverride : fallbackDate
      );
      fd.append('selected_sheets', JSON.stringify(sheetsOverride || selectedSheetsMap));
      fd.append('strategy_overrides', JSON.stringify(stratOverride || strategyOverridesMap));
      for (const f of filesToProcess) {
        fd.append('files', f);
      }

      const res = await fetch('/api/automation/gdt-v2/upload', {
        method: 'POST',
        headers: buildAuthHeaders(),
        body: fd,
        cache: 'no-store',
      });

      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to process uploaded files.');

      const items: UploadPreviewItem[] = Array.isArray(data.items) ? data.items : [];
      setPreviewItems(items);

      if (mode === 'preview' && items.length <= 2) {
        const autoExp: Record<string, boolean> = {};
        for (const it of items) {
          if (it.ok) autoExp[it.fileName] = true;
        }
        setExpandedPreviewFiles(autoExp);
      }

      if (mode === 'save') {
        setConfirmSaveStatus(null);
        await onDataSaved();

        const savedDaily = Number(data.saved_daily_count || 0);
        const savedSummary = Number(data.saved_summary_count || 0);
        const errCount = Number(data.error_count || 0);
        const warningsList: string[] = Array.isArray(data.warnings) ? data.warnings : [];
        const highlightsList: string[] = Array.isArray(data.highlights) ? data.highlights : [];

        onOperationComplete({
          status:
            savedDaily === 0 && savedSummary === 0
              ? 'error'
              : errCount > 0 || warningsList.length > 0
              ? 'warning'
              : 'success',
          title: `Bulk File Import Completed (${recordStatus})!`,
          subtitle: `Processed ${data.files_total || filesToProcess.length} file(s) and stored results into GDT V2 ${
            savedSummary > 0 && savedDaily > 0
              ? 'Daily & Summary Stores'
              : savedSummary > 0
              ? 'Summary Store'
              : 'Daily Store'
          }.`,
          workerOrSource: `Bulk File Uploader (${recordStatus})`,
          stats: [
            { label: 'Files', value: data.files_total || filesToProcess.length, tone: 'slate' },
            { label: 'Daily Saved', value: savedDaily, tone: 'emerald' },
            { label: 'Summary Saved', value: savedSummary, tone: 'indigo' },
            {
              label: 'Errors',
              value: errCount,
              tone: errCount > 0 ? 'rose' : 'cyan',
            },
          ],
          highlights: highlightsList,
          warnings: warningsList,
          primaryActionLabel:
            savedSummary > 0 && savedDaily === 0 ? 'Open Summary Store' : 'Open Daily Store',
          onPrimaryAction: () =>
            onNavigateTab(savedSummary > 0 && savedDaily === 0 ? 'summary' : 'daily'),
        });

        if (errCount === 0) {
          setSelectedFiles([]);
          setPreviewItems([]);
          setSelectedSheetsMap({});
          setStrategyOverridesMap({});
          setExpandedPreviewFiles({});
        }
      }
    } catch (err: any) {
      setInlineError(err?.message || 'File processing failed.');
      setConfirmSaveStatus(null);
    } finally {
      setIsScanning(false);
      setIsSaving(false);
    }
  };

  const handleAddFiles = async (incoming: FileList | File[]) => {
    const arr = Array.from(incoming || []);
    if (arr.length === 0) return;

    const existingNames = new Set(selectedFiles.map((f) => f.name));
    const merged = [...selectedFiles];
    for (const f of arr) {
      if (!existingNames.has(f.name)) {
        merged.push(f);
        existingNames.add(f.name);
      }
    }
    setSelectedFiles(merged);
    await runServerProcess(merged, 'preview');
  };

  const handleRemoveFile = async (fileName: string) => {
    const nextFiles = selectedFiles.filter((f) => f.name !== fileName);
    setSelectedFiles(nextFiles);
    setPreviewItems((prev) => prev.filter((it) => it.fileName !== fileName));
    setSelectedSheetsMap((prev) => {
      const n = { ...prev };
      delete n[fileName];
      return n;
    });
    setStrategyOverridesMap((prev) => {
      const n = { ...prev };
      delete n[fileName];
      return n;
    });
    setExpandedPreviewFiles((prev) => {
      const n = { ...prev };
      delete n[fileName];
      return n;
    });
  };

  const handleClearAllFiles = () => {
    setSelectedFiles([]);
    setPreviewItems([]);
    setSelectedSheetsMap({});
    setStrategyOverridesMap({});
    setExpandedPreviewFiles({});
    setInlineError('');
  };

  const handleSheetChange = async (fileName: string, sheetName: string) => {
    const nextMap = { ...selectedSheetsMap, [fileName]: sheetName };
    setSelectedSheetsMap(nextMap);
    await runServerProcess(selectedFiles, 'preview', 'TEST', nextMap, strategyOverridesMap);
  };

  const handleStrategyOverrideChange = async (fileName: string, strategyId: string) => {
    const nextMap = { ...strategyOverridesMap };
    if (strategyId) nextMap[fileName] = strategyId;
    else delete nextMap[fileName];
    setStrategyOverridesMap(nextMap);
    await runServerProcess(selectedFiles, 'preview', 'TEST', selectedSheetsMap, nextMap);
  };

  const handleScopeChange = async (nextScope: 'AUTO' | 'DAILY' | 'SUMMARY') => {
    setForcedScope(nextScope);
    if (selectedFiles.length > 0) {
      await runServerProcess(
        selectedFiles,
        'preview',
        'TEST',
        selectedSheetsMap,
        strategyOverridesMap,
        nextScope
      );
    }
  };

  const handleFallbackDateChange = async (nextDate: string) => {
    setFallbackDate(nextDate);
    if (selectedFiles.length > 0) {
      await runServerProcess(
        selectedFiles,
        'preview',
        'TEST',
        selectedSheetsMap,
        strategyOverridesMap,
        forcedScope,
        nextDate
      );
    }
  };

  const validPreviewCount = previewItems.filter((i) => i.ok).length;
  const errorPreviewCount = previewItems.filter((i) => !i.ok).length;
  const unmappedTotalCount = previewItems.reduce(
    (sum, i) => sum + (i.unmappedColumns?.length || 0),
    0
  );
  const dailyDetectedCount = previewItems.filter(
    (i) => i.ok && i.detectedScope === 'DAILY'
  ).length;
  const summaryDetectedCount = previewItems.filter(
    (i) => i.ok && i.detectedScope === 'SUMMARY'
  ).length;
  const missingDateCount = previewItems.filter((i) => i.ok && i.dateMissingInFile).length;

  return (
    <div className="space-y-3.5 sm:space-y-4 min-w-0 max-w-full">
      {/* Top Dropzone + Optional Fallback Date + Scope Selector */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragOver(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) {
            setIsDragOver(false);
          }
        }}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragOver(false);
          if (e.dataTransfer.files?.length) {
            handleAddFiles(e.dataTransfer.files);
          }
        }}
        className={`relative z-20 rounded-2xl border-2 border-dashed p-3.5 sm:p-6 transition-all space-y-3.5 sm:space-y-4 ${
          isDragOver
            ? 'border-indigo-600 bg-indigo-50/80 ring-4 ring-indigo-100'
            : 'border-indigo-300 bg-gradient-to-br from-white via-indigo-50/35 to-emerald-50/40'
        }`}
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 sm:gap-3 min-w-0">
            <span className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-sm shrink-0">
              <Upload size={18} />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="text-sm sm:text-base font-black text-slate-900 leading-snug break-words">
                Bulk Offline Report Uploader (Excel, Word &amp; Digital PDF)
              </h2>
              <p className="text-[11.5px] sm:text-xs text-slate-600 font-medium mt-0.5 leading-relaxed">
                Drag &amp; drop 1 or 50+ GDT reports here or tap Choose Files — works completely
                offline and previews both Raw Table &amp; Mapped Products before saving.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isScanning || isSaving}
            onClick={() => fileInputRef.current?.click()}
            className="w-full lg:w-auto inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black shadow-sm disabled:opacity-50 shrink-0 cursor-pointer"
          >
            {isScanning ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
            <span>{selectedFiles.length > 0 ? '+ Add More Files' : 'Choose Report Files'}</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".xlsx,.xls,.docx,.pdf"
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) handleAddFiles(e.target.files);
              e.currentTarget.value = '';
            }}
          />
        </div>

        {/* Upload Options Row */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 sm:gap-3 pt-3 border-t border-indigo-200/70 items-end">
          <div className="md:col-span-6 lg:col-span-5 min-w-0">
            <label className="block text-[10px] font-black uppercase text-slate-600 mb-1">
              Target Store Mode
            </label>
            <select
              value={forcedScope}
              onChange={(e) => handleScopeChange(e.target.value as 'AUTO' | 'DAILY' | 'SUMMARY')}
              className="w-full min-w-0 max-w-full px-3 py-2.5 rounded-2xl border-2 border-slate-300 bg-white text-xs font-extrabold text-slate-800 cursor-pointer h-[44px] sm:h-[46px]"
            >
              <option value="AUTO">Store: Auto-Detect (Daily / Summary)</option>
              <option value="DAILY">Force Save as DAILY Store</option>
              <option value="SUMMARY">Force Save as SUMMARY Store</option>
            </select>
          </div>

          <div className="md:col-span-6 lg:col-span-5 min-w-0">
            <SportyDatePicker
              label="Optional Fallback Date (Only If Missing In File)"
              value={fallbackDate}
              onChange={handleFallbackDateChange}
              placeholder="Auto-read from report (optional)"
              allowClear
            />
          </div>

          <div className="md:col-span-12 lg:col-span-2 text-[11px] font-semibold text-slate-500 leading-snug">
            {fallbackDate ? (
              <span className="inline-block px-2.5 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold break-words">
                Fallback: {fallbackDate}
              </span>
            ) : (
              <span>Leave blank to use dates inside each report.</span>
            )}
          </div>
        </div>
      </div>

      {inlineError && (
        <div className="px-3.5 py-3 rounded-xl bg-rose-50 border border-rose-300 text-rose-900 text-xs font-bold flex items-start justify-between gap-2">
          <span className="break-words [overflow-wrap:anywhere]">⚠️ {inlineError}</span>
          <button
            type="button"
            onClick={() => setInlineError('')}
            className="text-rose-700 font-black cursor-pointer shrink-0"
          >
            ✕
          </button>
        </div>
      )}

      {/* Preview Cards + Save Bar */}
      {selectedFiles.length > 0 && (
        <div className="relative z-10 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden min-w-0">
          <div className="p-3 sm:p-4 bg-slate-900 text-white flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-1.5 text-xs font-black">
              <Sparkles size={14} className="text-amber-300 shrink-0" />
              <span>Files ({selectedFiles.length})</span>
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-200 border border-emerald-400/40 text-[10.5px]">
                {dailyDetectedCount} Daily
              </span>
              <span className="px-2 py-0.5 rounded-full bg-indigo-500/25 text-indigo-200 border border-indigo-400/40 text-[10.5px]">
                {summaryDetectedCount} Summary
              </span>
              {missingDateCount > 0 && !fallbackDate && (
                <span className="px-2 py-0.5 rounded-full bg-rose-500 text-white text-[10.5px]">
                  {missingDateCount} No Date
                </span>
              )}
              {unmappedTotalCount > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10.5px]">
                  {unmappedTotalCount} Unmapped
                </span>
              )}
              {errorPreviewCount > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-rose-500 text-white text-[10.5px]">
                  {errorPreviewCount} Err
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full lg:w-auto shrink-0">
              <button
                type="button"
                disabled={isScanning || isSaving}
                onClick={handleClearAllFiles}
                className="col-span-2 sm:col-span-1 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-slate-200 text-xs font-bold cursor-pointer"
              >
                Clear All
              </button>
              <button
                type="button"
                disabled={isScanning || isSaving || validPreviewCount === 0}
                onClick={() => setConfirmSaveStatus('TEST')}
                className="inline-flex items-center justify-center gap-1 px-3 py-2 sm:py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-[11px] sm:text-xs font-black shadow-sm disabled:opacity-40 cursor-pointer"
              >
                <Save size={13} className="shrink-0" />
                <span>TEST ({validPreviewCount})</span>
              </button>
              <button
                type="button"
                disabled={isScanning || isSaving || validPreviewCount === 0}
                onClick={() => setConfirmSaveStatus('FINAL')}
                className="inline-flex items-center justify-center gap-1 px-3.5 py-2 sm:py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-[11px] sm:text-xs font-black shadow-sm disabled:opacity-40 cursor-pointer"
              >
                <ShieldCheck size={14} className="shrink-0" />
                <span>FINAL ({validPreviewCount})</span>
              </button>
            </div>
          </div>

          {isScanning ? (
            <div className="p-10 sm:p-12 text-center text-slate-500 flex flex-col items-center gap-2">
              <Loader2 size={26} className="animate-spin text-indigo-600" />
              <span className="text-xs font-black uppercase tracking-wider">
                Analyzing {selectedFiles.length} file(s) with merge-aware engine...
              </span>
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {previewItems.map((item) => {
                const matchingScopeStrategies = strategies.filter(
                  (s) =>
                    s.is_active && (!item.detectedScope || s.strategy_scope === item.detectedScope)
                );
                const isExpanded = Boolean(expandedPreviewFiles[item.fileName]);
                const mappedRecs =
                  (item.manifestBreakdown || []).length > 0
                    ? item.manifestBreakdown || []
                    : item.dailyRecords || [];

                return (
                  <div key={item.fileName} className={!item.ok ? 'bg-rose-50/50' : 'bg-white'}>
                    <div className="p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-start justify-between gap-3 text-xs hover:bg-slate-50/70">
                      <div className="space-y-1.5 min-w-0 flex-1">
                        <div className="flex flex-wrap items-start gap-1.5">
                          {item.fileType === 'excel' ? (
                            <FileSpreadsheet
                              size={15}
                              className="text-emerald-600 shrink-0 mt-0.5"
                            />
                          ) : item.ok ? (
                            <FileText size={15} className="text-indigo-600 shrink-0 mt-0.5" />
                          ) : (
                            <FileWarning size={15} className="text-rose-600 shrink-0 mt-0.5" />
                          )}
                          <span className="font-mono font-bold text-slate-900 break-words [overflow-wrap:anywhere] leading-snug">
                            {item.fileName}
                          </span>
                        </div>

                        {item.ok && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`text-[10px] font-black px-2 py-0.5 rounded-full uppercase ${
                                item.detectedScope === 'SUMMARY'
                                  ? 'bg-indigo-100 text-indigo-900'
                                  : 'bg-emerald-100 text-emerald-900'
                              }`}
                            >
                              {item.detectedScope}
                            </span>

                            {item.dateMissingInFile && (
                              <span
                                className={`text-[10px] font-black px-2 py-0.5 rounded-full border ${
                                  item.usedFallbackDate
                                    ? 'bg-cyan-50 text-cyan-800 border-cyan-300'
                                    : 'bg-rose-100 text-rose-800 border-rose-300'
                                }`}
                              >
                                {item.usedFallbackDate
                                  ? `Fallback Date (${fallbackDate})`
                                  : '⚠ Date Missing'}
                              </span>
                            )}

                            {item.manifestId ? (
                              <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
                                ✓ dp-manifest Matched
                              </span>
                            ) : (
                              <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                                Unlinked Manifest
                              </span>
                            )}

                            {item.totalCheckStatus === 'matched' && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-black px-2 py-0.5 rounded-full bg-teal-50 text-teal-800 border border-teal-200">
                                <CheckCircle2 size={10} /> Total Verified
                              </span>
                            )}
                            {item.totalCheckStatus === 'mismatch' && (
                              <span
                                className="inline-flex items-center gap-1 text-[10px] font-black px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 border border-rose-300"
                                title={item.totalCheckNotes}
                              >
                                <AlertTriangle size={10} /> Total Mismatch
                              </span>
                            )}
                          </div>
                        )}

                        {!item.ok ? (
                          <p className="text-xs font-bold text-rose-700 break-words [overflow-wrap:anywhere]">
                            {item.error}
                          </p>
                        ) : (
                          <>
                            <div className="font-black text-slate-900 text-xs sm:text-[13px] leading-snug break-words [overflow-wrap:anywhere]">
                              {item.manifestName}
                            </div>

                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-600">
                              {item.manifestCreatedDate && (
                                <span>
                                  Created:{' '}
                                  <strong className="font-mono text-slate-800">
                                    {item.manifestCreatedDate}
                                  </strong>
                                </span>
                              )}
                              <span>
                                Period:{' '}
                                <strong className="text-indigo-800">
                                  {item.periodFrom || 'Missing'}
                                  {item.periodTo && item.periodTo !== item.periodFrom
                                    ? ` → ${item.periodTo}`
                                    : ''}
                                </strong>
                              </span>
                              <span>
                                HH: <strong className="text-violet-800">{item.totalHh}</strong>
                              </span>
                              <span>
                                Total Qty:{' '}
                                <strong className="text-emerald-700">
                                  {(item.totalQty || 0).toLocaleString()}
                                </strong>
                              </span>
                              {(item.dailyDaysCount || 0) > 0 && (
                                <span>
                                  Days: <strong>{item.dailyDaysCount}</strong>
                                </span>
                              )}
                            </div>

                            {item.unmappedColumns && item.unmappedColumns.length > 0 && (
                              <p className="text-[11px] font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1 break-words [overflow-wrap:anywhere]">
                                Unmapped Columns: {item.unmappedColumns.join(', ')} (can connect
                                anytime in Studio or Daily Store)
                              </p>
                            )}
                          </>
                        )}
                      </div>

                      {/* Responsive Controls: Full-Width Selects on Mobile -> Compact Row on Desktop */}
                      <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 w-full lg:w-auto shrink-0">
                        {item.ok && (item.availableSheets?.length || 0) > 1 && (
                          <select
                            value={item.selectedSheet || ''}
                            onChange={(e) => handleSheetChange(item.fileName, e.target.value)}
                            className="w-full sm:w-auto sm:max-w-[200px] min-w-0 px-2.5 py-2 sm:py-1.5 rounded-xl sm:rounded-lg border border-indigo-300 bg-indigo-50/40 text-[11px] font-bold text-slate-800 cursor-pointer"
                            title="Choose worksheet to extract"
                          >
                            {item.availableSheets!.map((s) => (
                              <option key={s.sheetName} value={s.sheetName}>
                                Sheet: {s.sheetName}
                                {s.isPrimaryCandidate ? ' ★' : ''} ({s.rowCount}r)
                              </option>
                            ))}
                          </select>
                        )}

                        {item.ok && (
                          <select
                            value={strategyOverridesMap[item.fileName] || item.strategyId || ''}
                            onChange={(e) =>
                              handleStrategyOverrideChange(item.fileName, e.target.value)
                            }
                            className="w-full sm:w-auto sm:max-w-[220px] min-w-0 px-2.5 py-2 sm:py-1.5 rounded-xl sm:rounded-lg border border-slate-300 bg-white text-[11px] font-bold text-slate-800 cursor-pointer"
                            title="Strategy used for extraction"
                          >
                            <option value="">Auto ({item.strategyName})</option>
                            {matchingScopeStrategies.map((st) => (
                              <option key={st.id} value={st.id}>
                                {st.name}
                              </option>
                            ))}
                          </select>
                        )}

                        <div className="flex items-center gap-2">
                          {item.ok && (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedPreviewFiles((prev) => ({
                                  ...prev,
                                  [item.fileName]: !prev[item.fileName],
                                }))
                              }
                              className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1 px-3 py-2 sm:py-1.5 rounded-xl sm:rounded-lg border text-[11px] font-black transition cursor-pointer ${
                                isExpanded
                                  ? 'bg-indigo-600 text-white border-indigo-600'
                                  : 'bg-indigo-50 text-indigo-900 border-indigo-200 hover:bg-indigo-100'
                              }`}
                            >
                              <Eye size={12} />
                              <span>{isExpanded ? 'Hide Details' : 'View Details'}</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => handleRemoveFile(item.fileName)}
                            className="p-2 sm:p-1.5 rounded-xl sm:rounded-lg bg-rose-50 sm:bg-transparent text-rose-600 hover:bg-rose-100 cursor-pointer shrink-0"
                            title="Remove file"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* EXPANDABLE PRE-SAVE RAW TABLE + MAPPED PREVIEW */}
                    {item.ok && isExpanded && (
                      <div className="px-3 sm:px-4 pb-3.5 sm:pb-4 pt-3 bg-slate-100/75 border-t border-slate-200 grid grid-cols-1 xl:grid-cols-12 gap-3 text-xs">
                        {/* Raw Table Extracted from File */}
                        <div className="xl:col-span-6 min-w-0 bg-white rounded-xl border border-slate-200 overflow-hidden">
                          <div className="px-3 py-2 bg-slate-900 text-white text-[11px] font-black flex flex-wrap items-center justify-between gap-1.5">
                            <span className="inline-flex items-center gap-1.5">
                              <Table2 size={12} className="text-cyan-300 shrink-0" />
                              <span>Extracted Raw Table</span>
                            </span>
                            <span className="text-[10px] font-mono text-slate-300">
                              {item.rawTable?.dataRows?.length || 0} Row(s)
                            </span>
                          </div>
                          {!item.rawTable || item.rawTable.headers.length === 0 ? (
                            <div className="p-4 text-center text-[11px] text-slate-500 font-semibold">
                              No table rows found in this file.
                            </div>
                          ) : (
                            <div className="overflow-x-auto max-h-56 overflow-y-auto custom-scrollbar">
                              <table className="w-full text-left border-collapse text-[11px]">
                                <thead className="bg-slate-100 border-b border-slate-200">
                                  <tr>
                                    {item.rawTable.headers.map((h, i) => (
                                      <th
                                        key={i}
                                        className="py-1.5 px-2.5 font-black text-slate-700 whitespace-nowrap"
                                      >
                                        {h}
                                      </th>
                                    ))}
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                  {(item.rawTable.dataRows || []).length === 0 ? (
                                    <tr>
                                      <td
                                        colSpan={item.rawTable.headers.length}
                                        className="py-3 px-2.5 text-center text-slate-500 italic"
                                      >
                                        0 distribution rows in this report for this date.
                                      </td>
                                    </tr>
                                  ) : (
                                    item.rawTable.dataRows.map((r, rIdx) => (
                                      <tr key={rIdx}>
                                        {item.rawTable!.headers.map((_h, cIdx) => (
                                          <td
                                            key={cIdx}
                                            className="py-1.5 px-2.5 whitespace-nowrap text-slate-800"
                                          >
                                            {r[cIdx] || ''}
                                          </td>
                                        ))}
                                      </tr>
                                    ))
                                  )}
                                  {item.rawTable.totalRow && (
                                    <tr className="bg-amber-50 font-black border-t border-amber-200">
                                      {item.rawTable.headers.map((_h, cIdx) => (
                                        <td
                                          key={cIdx}
                                          className="py-1.5 px-2.5 whitespace-nowrap text-slate-900"
                                        >
                                          {item.rawTable?.totalRow?.[cIdx] || ''}
                                        </td>
                                      ))}
                                    </tr>
                                  )}
                                </tbody>
                              </table>
                            </div>
                          )}
                        </div>

                        {/* Mapped Warehouse Products Preview */}
                        <div className="xl:col-span-6 min-w-0 bg-white rounded-xl border border-emerald-200 overflow-hidden">
                          <div className="px-3 py-2 bg-emerald-950 text-white text-[11px] font-black flex flex-wrap items-center justify-between gap-1.5">
                            <span className="inline-flex items-center gap-1.5">
                              <CheckCircle2 size={12} className="text-emerald-300 shrink-0" />
                              <span>Mapped Products Preview</span>
                            </span>
                            <span className="text-[10px] font-mono text-emerald-200">
                              HH: {item.totalHh} • Units: {(item.totalQty || 0).toLocaleString()}
                            </span>
                          </div>
                          {mappedRecs.length === 0 ? (
                            <div className="p-4 text-center text-[11px] text-slate-500 font-semibold">
                              0 distributed items on this date (will save as a 0-qty verified daily
                              record).
                            </div>
                          ) : (
                            <div className="p-2.5 sm:p-3 space-y-2 max-h-56 overflow-y-auto custom-scrollbar">
                              {mappedRecs.map((rec, rIdx) => (
                                <div
                                  key={rIdx}
                                  className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5"
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] font-bold">
                                    <span className="text-slate-900 break-words [overflow-wrap:anywhere]">
                                      {rec.report_date || item.periodFrom || 'Undated'} •{' '}
                                      {rec.manifest_name}
                                    </span>
                                    <span className="text-violet-800 font-black shrink-0">
                                      {rec.total_hh} HH • {rec.total_qty.toLocaleString()} qty
                                    </span>
                                  </div>
                                  <div className="flex flex-wrap gap-1.5">
                                    {rec.items.map((it, i2) => (
                                      <span
                                        key={i2}
                                        className={`inline-flex flex-wrap items-center gap-1 px-2 py-0.5 rounded-md border text-[10.5px] font-bold break-words ${
                                          it.routing_source === 'UNMAPPED'
                                            ? 'bg-amber-50 border-amber-300 text-amber-950'
                                            : 'bg-emerald-50 border-emerald-200 text-emerald-950'
                                        }`}
                                      >
                                        <span className="break-words">{it.product_name}</span>
                                        <span className="px-1 rounded bg-slate-900 text-white font-mono text-[10px]">
                                          {it.qty}
                                        </span>
                                        <span className="text-violet-700">({it.item_hh} HH)</span>
                                      </span>
                                    ))}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Explicit Save Confirmation Popup */}
      {confirmSaveStatus && (
        <div
          className="fixed inset-0 z-[130] flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-3 sm:p-4"
          onClick={() => !isSaving && setConfirmSaveStatus(null)}
        >
          <div
            className="bg-white w-full max-w-md rounded-2xl shadow-2xl border border-indigo-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className={`px-4 sm:px-5 py-3.5 sm:py-4 text-white flex items-center justify-between ${
                confirmSaveStatus === 'FINAL'
                  ? 'bg-gradient-to-r from-slate-950 via-emerald-950 to-teal-950'
                  : 'bg-gradient-to-r from-slate-950 via-amber-950 to-orange-950'
              }`}
            >
              <div className="flex items-center gap-2 font-black text-sm">
                <Layers size={16} className="text-amber-300 shrink-0" />
                <span>Confirm Bulk Save as {confirmSaveStatus}</span>
              </div>
              <button
                type="button"
                disabled={isSaving}
                onClick={() => setConfirmSaveStatus(null)}
                className="p-1 rounded-lg bg-white/15 hover:bg-white/25 cursor-pointer"
              >
                <X size={15} />
              </button>
            </div>

            <div className="p-4 sm:p-5 space-y-3 text-xs text-slate-700">
              <p className="leading-relaxed">
                Ready to save <strong>{validPreviewCount}</strong> valid report file(s) into the GDT
                V2 database as{' '}
                <strong
                  className={
                    confirmSaveStatus === 'FINAL' ? 'text-emerald-700' : 'text-amber-700'
                  }
                >
                  {confirmSaveStatus}
                </strong>
                :
              </p>
              <div className="grid grid-cols-2 gap-2 text-center">
                <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200">
                  <span className="block text-[10px] font-black text-emerald-700 uppercase">
                    Daily Store Files
                  </span>
                  <span className="text-lg font-black text-emerald-950">{dailyDetectedCount}</span>
                </div>
                <div className="p-2.5 rounded-xl bg-indigo-50 border border-indigo-200">
                  <span className="block text-[10px] font-black text-indigo-700 uppercase">
                    Summary Store Files
                  </span>
                  <span className="text-lg font-black text-indigo-950">{summaryDetectedCount}</span>
                </div>
              </div>
              {fallbackDate && (
                <p className="text-[11px] text-cyan-900 bg-cyan-50 border border-cyan-200 rounded-xl p-2.5 font-bold">
                  Fallback Date set to <strong>{fallbackDate}</strong> (applied only to files
                  missing an internal date).
                </p>
              )}
              {confirmSaveStatus === 'TEST' ? (
                <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-2.5 font-semibold">
                  TEST records stay separate as drafts — you can review and click{' '}
                  <strong>Mark as FINAL</strong> anytime later.
                </p>
              ) : (
                <p className="text-[11px] text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl p-2.5 font-semibold">
                  FINAL records are immediately locked and marked ready for daily reporting &amp;
                  reconciliation.
                </p>
              )}
            </div>

            <div className="px-4 sm:px-5 py-3 bg-slate-50 border-t border-slate-200 flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
              <button
                type="button"
                disabled={isSaving}
                onClick={() => setConfirmSaveStatus(null)}
                className="w-full sm:w-auto px-4 py-2 rounded-xl border border-slate-300 bg-white font-bold text-xs cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={() => runServerProcess(selectedFiles, 'save', confirmSaveStatus)}
                className={`w-full sm:w-auto px-5 py-2 rounded-xl text-white font-black text-xs shadow-sm inline-flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer ${
                  confirmSaveStatus === 'FINAL'
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : 'bg-amber-600 hover:bg-amber-700'
                }`}
              >
                {isSaving && <Loader2 size={14} className="animate-spin" />}
                <span>{isSaving ? 'Saving...' : `Yes, Save as ${confirmSaveStatus}`}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}