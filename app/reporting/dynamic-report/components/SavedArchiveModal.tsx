'use client';

import React, { useEffect, useState } from 'react';
import { DynamicReportTab, PivotTableResult } from '@/lib/dynamicReportEngine';
import {
  Archive,
  Bookmark,
  CheckCircle2,
  FolderOpen,
  KeyRound,
  Loader2,
  Save,
  Trash2,
  X,
} from 'lucide-react';

export interface SavedFormatItem {
  id: string;
  format_name: string;
  description: string | null;
  tabs_config: DynamicReportTab[];
  is_default: boolean;
  updated_by_name: string | null;
  updated_at_gmt6: string | null;
}

export interface SavedFinalReportItem {
  id: string;
  report_title: string;
  period_label: string | null;
  from_date: string;
  to_date: string;
  notes: string | null;
  tab_count: number;
  created_by_name: string | null;
  created_at_gmt6: string | null;
}

interface SavedArchiveModalProps {
  openMode: 'formats' | 'reports' | null;
  onClose: () => void;
  currentTabs: DynamicReportTab[];
  currentFromDate: string;
  currentToDate: string;
  currentResults: Record<string, PivotTableResult>;
  savedFormats: SavedFormatItem[];
  savedReports: SavedFinalReportItem[];
  onSaveFormat: (payload: {
    id?: string;
    format_name: string;
    description: string;
    is_default: boolean;
  }) => Promise<void>;
  onLoadFormat: (fmt: SavedFormatItem) => void;
  onDeleteFormat: (id: string, masterPassword: string) => Promise<void>;
  onSaveFinalReport: (payload: { report_title: string; notes: string }) => Promise<void>;
  onOpenSavedReport: (id: string) => Promise<void>;
  onDeleteSavedReport: (id: string, masterPassword: string) => Promise<void>;
}

export default function SavedArchiveModal({
  openMode,
  onClose,
  currentTabs,
  currentFromDate,
  currentToDate,
  currentResults,
  savedFormats,
  savedReports,
  onSaveFormat,
  onLoadFormat,
  onDeleteFormat,
  onSaveFinalReport,
  onOpenSavedReport,
  onDeleteSavedReport,
}: SavedArchiveModalProps) {
  const [activeSubTab, setActiveSubTab] = useState<'formats' | 'reports'>(openMode || 'formats');

  // Format Save Form (supports New OR Overwrite Existing Format)
  const [overwriteFormatId, setOverwriteFormatId] = useState<string>('');
  const [formatName, setFormatName] = useState('');
  const [formatDesc, setFormatDesc] = useState('');
  const [formatDefault, setFormatDefault] = useState(false);

  // Final Report Save Form
  const [finalTitle, setFinalTitle] = useState('');
  const [finalNotes, setFinalNotes] = useState('');

  // Status & Error Feedback (never fails silently!)
  const [busySave, setBusySave] = useState(false);
  const [modalFeedback, setModalFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );
  const [openingId, setOpeningId] = useState<string | null>(null);

  // Delete confirmation with Common Master Password
  const [delTarget, setDelTarget] = useState<{
    kind: 'format' | 'report';
    id: string;
    label: string;
  } | null>(null);
  const [masterPwd, setMasterPwd] = useState('');
  const [delErr, setDelErr] = useState('');
  const [delBusy, setDelBusy] = useState(false);

  useEffect(() => {
    if (openMode) {
      setActiveSubTab(openMode);
      setDelTarget(null);
      setMasterPwd('');
      setDelErr('');
      setModalFeedback(null);
      if (openMode === 'reports' && !finalTitle && currentFromDate && currentToDate) {
        setFinalTitle(`Final Distribution Report (${currentFromDate} to ${currentToDate})`);
      }
    }
  }, [openMode]);

  if (!openMode) return null;

  const hasGeneratedData = Object.keys(currentResults).length > 0;

  const handleSelectOverwriteFormat = (fmtId: string) => {
    setOverwriteFormatId(fmtId);
    if (!fmtId) {
      setFormatName('');
      setFormatDesc('');
      setFormatDefault(false);
      return;
    }
    const found = savedFormats.find((f) => f.id === fmtId);
    if (found) {
      setFormatName(found.format_name);
      setFormatDesc(found.description || '');
      setFormatDefault(Boolean(found.is_default));
    }
  };

  const handleCreateOrUpdateFormat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formatName.trim()) return;
    setBusySave(true);
    setModalFeedback(null);
    try {
      await onSaveFormat({
        id: overwriteFormatId || undefined,
        format_name: formatName.trim(),
        description: formatDesc.trim(),
        is_default: formatDefault,
      });
      setModalFeedback({
        type: 'ok',
        text: overwriteFormatId
          ? `Format "${formatName.trim()}" updated successfully!`
          : `New format "${formatName.trim()}" saved successfully!`,
      });
      setOverwriteFormatId('');
      setFormatName('');
      setFormatDesc('');
      setFormatDefault(false);
    } catch (err: any) {
      setModalFeedback({
        type: 'err',
        text: err?.message || 'Failed to save format. Check database connection or permissions.',
      });
    } finally {
      setBusySave(false);
    }
  };

  const handleCreateFinalReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!finalTitle.trim() || !hasGeneratedData) return;
    setBusySave(true);
    setModalFeedback(null);
    try {
      await onSaveFinalReport({
        report_title: finalTitle.trim(),
        notes: finalNotes.trim(),
      });
      setModalFeedback({
        type: 'ok',
        text: `Final report "${finalTitle.trim()}" archived permanently!`,
      });
      setFinalTitle('');
      setFinalNotes('');
    } catch (err: any) {
      setModalFeedback({
        type: 'err',
        text: err?.message || 'Failed to archive final report.',
      });
    } finally {
      setBusySave(false);
    }
  };

  const handleConfirmDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!delTarget || !masterPwd.trim()) return;
    setDelErr('');
    setDelBusy(true);
    try {
      if (delTarget.kind === 'format') {
        await onDeleteFormat(delTarget.id, masterPwd);
      } else {
        await onDeleteSavedReport(delTarget.id, masterPwd);
      }
      setDelTarget(null);
      setMasterPwd('');
      setModalFeedback({ type: 'ok', text: 'Deleted permanently.' });
    } catch (err: any) {
      setDelErr(err?.message || 'Delete failed.');
    } finally {
      setDelBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[115] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-3 sm:p-4"
      onClick={() => !busySave && !delBusy && onClose()}
    >
      <div
        className="bg-white w-full max-w-4xl rounded-3xl shadow-2xl overflow-hidden border border-slate-200 flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-slate-950 via-indigo-950 to-violet-950 text-white flex items-center justify-between gap-3 shrink-0">
          <div>
            <h3 className="text-base font-black">
              {activeSubTab === 'formats'
                ? 'Reusable Report Formats (Templates)'
                : 'Saved Final Monthly / Period Reports (Snapshots)'}
            </h3>
            <p className="text-[11px] text-indigo-200">
              {activeSubTab === 'formats'
                ? 'Save your Cube Rows, Columns, Filters, Formulas & Merged Headers as reusable formats'
                : 'Archive generated numbers permanently so you can re-open or export anytime later'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl bg-white/15 hover:bg-white/25 cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        {/* Sub-tab Switcher */}
        <div className="px-5 pt-3 pb-2 bg-slate-50 border-b border-slate-200 flex flex-wrap gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              setActiveSubTab('formats');
              setModalFeedback(null);
            }}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-black transition cursor-pointer ${
              activeSubTab === 'formats'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
            }`}
          >
            <Bookmark size={14} />
            <span>1. Reusable Formats ({savedFormats.length})</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveSubTab('reports');
              setModalFeedback(null);
            }}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-black transition cursor-pointer ${
              activeSubTab === 'reports'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
            }`}
          >
            <Archive size={14} />
            <span>2. Final Saved Reports ({savedReports.length})</span>
          </button>
        </div>

        <div className="p-5 overflow-y-auto flex-1 space-y-5 custom-scrollbar text-xs">
          {/* Explicit Feedback Alert */}
          {modalFeedback && (
            <div
              className={`px-4 py-3 rounded-2xl border font-bold flex items-center justify-between gap-2 ${
                modalFeedback.type === 'ok'
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                  : 'bg-rose-50 border-rose-300 text-rose-900'
              }`}
            >
              <span className="flex items-center gap-2">
                {modalFeedback.type === 'ok' ? <CheckCircle2 size={16} /> : <span>⚠️</span>}
                {modalFeedback.text}
              </span>
              <button
                type="button"
                onClick={() => setModalFeedback(null)}
                className="font-black opacity-70 hover:opacity-100 cursor-pointer"
              >
                ✕
              </button>
            </div>
          )}

          {/* Delete Password Prompt Inline */}
          {delTarget && (
            <form
              onSubmit={handleConfirmDelete}
              className="p-4 rounded-2xl bg-rose-50 border-2 border-rose-300 space-y-3"
            >
              <div className="flex items-center justify-between">
                <p className="font-black text-rose-950">
                  Delete {delTarget.kind === 'format' ? 'Format' : 'Archived Report'}: &ldquo;
                  {delTarget.label}&rdquo;
                </p>
                <button
                  type="button"
                  onClick={() => setDelTarget(null)}
                  className="text-rose-700 font-black cursor-pointer"
                >
                  ✕
                </button>
              </div>
              {delErr && <p className="text-rose-700 font-bold">⚠️ {delErr}</p>}
              <div className="flex flex-wrap gap-2">
                <div className="flex-1 min-w-[200px] relative">
                  <KeyRound
                    size={13}
                    className="text-rose-500 absolute left-3 top-1/2 -translate-y-1/2"
                  />
                  <input
                    type="password"
                    value={masterPwd}
                    onChange={(e) => setMasterPwd(e.target.value)}
                    required
                    placeholder="Enter Common Master Password..."
                    className="w-full pl-8 pr-3 py-2 rounded-xl bg-white border border-rose-300 font-bold"
                  />
                </div>
                <button
                  type="submit"
                  disabled={delBusy}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-black disabled:opacity-50 cursor-pointer"
                >
                  {delBusy ? 'Deleting...' : 'Confirm Delete'}
                </button>
              </div>
            </form>
          )}

          {/* TAB A: REUSABLE FORMATS */}
          {activeSubTab === 'formats' && (
            <div className="space-y-5">
              <form
                onSubmit={handleCreateOrUpdateFormat}
                className="p-4 rounded-2xl bg-indigo-50/70 border border-indigo-200 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="font-black text-indigo-950 text-sm">
                    Save Current {currentTabs.length} Tab(s) as Reusable Format
                  </h4>
                  {savedFormats.length > 0 && (
                    <select
                      value={overwriteFormatId}
                      onChange={(e) => handleSelectOverwriteFormat(e.target.value)}
                      className="px-2.5 py-1.5 rounded-xl bg-white border border-indigo-300 text-[11px] font-bold text-indigo-950 cursor-pointer"
                    >
                      <option value="">+ Create Brand New Format</option>
                      {savedFormats.map((f) => (
                        <option key={f.id} value={f.id}>
                          Overwrite: {f.format_name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-black uppercase text-slate-600 mb-1">
                      Format Name *
                    </label>
                    <input
                      type="text"
                      value={formatName}
                      onChange={(e) => setFormatName(e.target.value)}
                      required
                      placeholder="e.g. Monthly Donor Progress + WH Reconciliation"
                      className="w-full px-3 py-2 rounded-xl bg-white border border-indigo-200 font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-black uppercase text-slate-600 mb-1">
                      Short Description (Optional)
                    </label>
                    <input
                      type="text"
                      value={formatDesc}
                      onChange={(e) => setFormatDesc(e.target.value)}
                      placeholder="e.g. 7-Col LPG + CRI + Warehouse vs CUBOID"
                      className="w-full px-3 py-2 rounded-xl bg-white border border-indigo-200 font-semibold"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-2 font-bold text-indigo-900 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formatDefault}
                      onChange={(e) => setFormatDefault(e.target.checked)}
                      className="accent-indigo-600"
                    />
                    <span>Mark as Default Format</span>
                  </label>
                  <button
                    type="submit"
                    disabled={busySave || !formatName.trim()}
                    className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-black shadow-sm disabled:opacity-45 cursor-pointer"
                  >
                    {busySave ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
                    <span>
                      {busySave
                        ? 'Saving...'
                        : overwriteFormatId
                        ? 'Update Existing Format'
                        : 'Save New Format'}
                    </span>
                  </button>
                </div>
              </form>

              <div className="space-y-2">
                <h4 className="font-black text-slate-800 uppercase text-[11px]">
                  Saved Reusable Formats ({savedFormats.length})
                </h4>
                {savedFormats.length === 0 ? (
                  <p className="p-6 text-center text-slate-400 font-bold bg-slate-50 rounded-2xl border border-dashed border-slate-200">
                    No reusable formats saved yet. Fill the box above and click &ldquo;Save New
                    Format&rdquo;.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden">
                    {savedFormats.map((fmt) => (
                      <div
                        key={fmt.id}
                        className="p-3.5 bg-white hover:bg-slate-50 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-black text-slate-900 text-sm">
                              {fmt.format_name}
                            </span>
                            {fmt.is_default && (
                              <span className="text-[9.5px] font-black uppercase px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800">
                                Default
                              </span>
                            )}
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                              {fmt.tabs_config?.length || 0} Tab(s)
                            </span>
                          </div>
                          {fmt.description && (
                            <p className="text-slate-600 font-semibold mt-0.5">{fmt.description}</p>
                          )}
                          <p className="text-[10.5px] text-slate-400 mt-0.5">
                            Updated by {fmt.updated_by_name || 'User'} • {fmt.updated_at_gmt6 || '-'}
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              onLoadFormat(fmt);
                              onClose();
                            }}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold cursor-pointer"
                          >
                            <FolderOpen size={13} /> Load Format
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setDelTarget({ kind: 'format', id: fmt.id, label: fmt.format_name })
                            }
                            className="p-2 rounded-xl bg-rose-50 hover:bg-rose-600 text-rose-600 hover:text-white border border-rose-200 cursor-pointer"
                            title="Delete format"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB B: SAVED FINAL REPORTS (FROZEN SNAPSHOTS) */}
          {activeSubTab === 'reports' && (
            <div className="space-y-5">
              <form
                onSubmit={handleCreateFinalReport}
                className="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-200 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="font-black text-emerald-950 text-sm">
                    Archive Current Generated Report as Final Snapshot
                  </h4>
                  <span className="text-[11px] font-bold text-emerald-800 bg-white px-2.5 py-0.5 rounded-full border border-emerald-200">
                    Period: {currentFromDate} → {currentToDate}
                  </span>
                </div>

                {!hasGeneratedData ? (
                  <p className="text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3 font-bold">
                    Click &ldquo;Generate Report&rdquo; on the main page first, then come here to
                    archive the final report snapshot.
                  </p>
                ) : (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[10px] font-black uppercase text-slate-600 mb-1">
                          Final Report Title *
                        </label>
                        <input
                          type="text"
                          value={finalTitle}
                          onChange={(e) => setFinalTitle(e.target.value)}
                          required
                          placeholder="e.g. December 2026 Final Monthly Report"
                          className="w-full px-3 py-2 rounded-xl bg-white border border-emerald-200 font-bold"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-black uppercase text-slate-600 mb-1">
                          Notes (Optional)
                        </label>
                        <input
                          type="text"
                          value={finalNotes}
                          onChange={(e) => setFinalNotes(e.target.value)}
                          placeholder="e.g. Submitted to UNHCR / Donor"
                          className="w-full px-3 py-2 rounded-xl bg-white border border-emerald-200 font-semibold"
                        />
                      </div>
                    </div>

                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={busySave || !finalTitle.trim()}
                        className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black shadow-sm disabled:opacity-45 cursor-pointer"
                      >
                        {busySave ? (
                          <Loader2 size={13} className="animate-spin" />
                        ) : (
                          <Archive size={13} />
                        )}
                        <span>{busySave ? 'Archiving...' : 'Save Final Report Snapshot'}</span>
                      </button>
                    </div>
                  </>
                )}
              </form>

              <div className="space-y-2">
                <h4 className="font-black text-slate-800 uppercase text-[11px]">
                  Archived Final Reports ({savedReports.length})
                </h4>
                {savedReports.length === 0 ? (
                  <p className="p-6 text-center text-slate-400 font-bold bg-slate-50 rounded-2xl border border-dashed border-slate-200">
                    No final reports archived yet.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden">
                    {savedReports.map((rep) => (
                      <div
                        key={rep.id}
                        className="p-3.5 bg-white hover:bg-slate-50 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-black text-slate-900 text-sm">
                              {rep.report_title}
                            </span>
                            <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900">
                              {rep.period_label || `${rep.from_date} to ${rep.to_date}`}
                            </span>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                              {rep.tab_count} Sheet(s)
                            </span>
                          </div>
                          {rep.notes && (
                            <p className="text-slate-600 font-semibold mt-0.5">{rep.notes}</p>
                          )}
                          <p className="text-[10.5px] text-slate-400 mt-0.5">
                            Saved by {rep.created_by_name || 'User'} • {rep.created_at_gmt6 || '-'}
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={openingId === rep.id}
                            onClick={async () => {
                              setOpeningId(rep.id);
                              try {
                                await onOpenSavedReport(rep.id);
                                onClose();
                              } catch (err: any) {
                                setModalFeedback({
                                  type: 'err',
                                  text: err?.message || 'Failed to open snapshot.',
                                });
                              } finally {
                                setOpeningId(null);
                              }
                            }}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold disabled:opacity-50 cursor-pointer"
                          >
                            {openingId === rep.id ? (
                              <Loader2 size={13} className="animate-spin" />
                            ) : (
                              <FolderOpen size={13} />
                            )}
                            <span>Open Snapshot</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setDelTarget({
                                kind: 'report',
                                id: rep.id,
                                label: rep.report_title,
                              })
                            }
                            className="p-2 rounded-xl bg-rose-50 hover:bg-rose-600 text-rose-600 hover:text-white border border-rose-200 cursor-pointer"
                            title="Delete archived report"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}