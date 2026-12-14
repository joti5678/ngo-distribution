'use client';

import React, { useMemo, useState } from 'react';
import SportyDatePicker from '@/app/components/SportyDatePicker';
import { GdtOperationCompletePayload } from './GdtOperationCompleteModal';
import {
  AlertTriangle,
  ArrowRightLeft,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Loader2,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';

interface DpLite {
  id: string;
  name: string;
  code: string | null;
}

interface SummaryRecordRow {
  id: string;
  record_status: 'TEST' | 'FINAL';
  source_type: 'LIVE_SCAN' | 'FILE_UPLOAD';
  report_category: string;
  manifest_id: string | null;
  manifest_name: string;
  manifest_created_date: string | null;
  distribution_point_id: string | null;
  report_name: string;
  sheet_name: string | null;
  period_from: string | null;
  period_to: string | null;
  total_hh: number;
  total_qty: number;
  daily_days_count: number;
  unmapped_count: number;
  total_check_status: 'matched' | 'mismatch' | 'not_checked';
  planned_summary: {
    raw_item: string;
    planned_qty: number;
    served_qty: number;
    pending_qty: number;
    served_pct: number | null;
  }[];
  daily_breakdown: {
    report_date: string;
    manifest_name: string;
    total_hh: number;
    total_qty: number;
    items: {
      raw_column: string;
      product_name: string;
      qty: number;
      item_hh: number;
      routing_source: string;
    }[];
  }[];
  manifest_breakdown: {
    report_date: string;
    manifest_name: string;
    total_hh: number;
    total_qty: number;
    items: {
      raw_column: string;
      product_name: string;
      qty: number;
      item_hh: number;
      routing_source: string;
    }[];
  }[];
  source_file_name: string | null;
  synced_to_daily_at: string | null;
  synced_to_daily_by: string | null;
  updated_at: string;
}

interface SummarySavedTabProps {
  dps: DpLite[];
  onOperationComplete: (payload: GdtOperationCompletePayload) => void;
  onCountsChanged: () => Promise<void>;
  onNavigateDaily: () => void;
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

function formatDateDMY(iso?: string | null): string {
  if (!iso) return '-';
  const clean = String(iso).split('T')[0];
  const [y, m, d] = clean.split('-');
  return y && m && d ? `${d}/${m}/${y}` : clean;
}

export default function SummarySavedTab({
  dps,
  onOperationComplete,
  onCountsChanged,
  onNavigateDaily,
}: SummarySavedTabProps) {
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'TEST' | 'FINAL'>('ALL');
  const [dpFilter, setDpFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const [hasLoadedOnce, setHasLoadedOnce] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [records, setRecords] = useState<SummaryRecordRow[]>([]);
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [isMutating, setIsMutating] = useState<boolean>(false);
  const [inlineError, setInlineError] = useState<string>('');

  // Sync Summary -> Daily Store confirmation modal
  const [syncTarget, setSyncTarget] = useState<SummaryRecordRow | null>(null);
  const [syncTargetStatus, setSyncTargetStatus] = useState<'FINAL' | 'TEST'>('FINAL');
  const [syncReplaceExisting, setSyncReplaceExisting] = useState<boolean>(true);

  // Confirm Delete Modal
  const [deleteConfirm, setDeleteConfirm] = useState<{
    mode: 'selected' | 'all_filtered';
    count: number;
  } | null>(null);

  const dpNameById = (id: string | null) =>
    id ? dps.find((d) => d.id === id)?.name || 'Unassigned DP' : 'Unassigned DP';

  const loadSummaryRecords = async () => {
    setIsLoading(true);
    setInlineError('');
    try {
      const params = new URLSearchParams({
        mode: 'summary',
        status: statusFilter,
        dpId: dpFilter,
      });
      if (fromDate) params.set('fromDate', fromDate);
      if (toDate) params.set('toDate', toDate);
      if (searchQuery.trim()) params.set('search', searchQuery.trim());

      const res = await fetch(`/api/automation/gdt-v2/records?${params.toString()}`, {
        headers: buildAuthHeaders(),
        cache: 'no-store',
      });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load summary records.');

      setRecords(data.records || []);
      setSelectedIds({});
      setHasLoadedOnce(true);
    } catch (err: any) {
      setInlineError(err?.message || 'Error loading summary records.');
    } finally {
      setIsLoading(false);
    }
  };

  const checkedIds = useMemo(
    () => records.filter((r) => selectedIds[r.id]).map((r) => r.id),
    [records, selectedIds]
  );
  const allChecked = records.length > 0 && checkedIds.length === records.length;

  const toggleSelectAll = () => {
    if (allChecked) {
      setSelectedIds({});
    } else {
      const next: Record<string, boolean> = {};
      for (const r of records) next[r.id] = true;
      setSelectedIds(next);
    }
  };

  const handleMarkSelectedFinal = async () => {
    if (checkedIds.length === 0) return;
    setIsMutating(true);
    try {
      const res = await fetch('/api/automation/gdt-v2/records', {
        method: 'POST',
        headers: { ...buildAuthHeaders(), 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({
          action: 'mark_final',
          payload: { store: 'summary', ids: checkedIds },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to finalize summary records.');

      await Promise.all([loadSummaryRecords(), onCountsChanged()]);
      onOperationComplete({
        status: 'success',
        title: 'Summary Records Marked as FINAL!',
        subtitle: data.message || `${checkedIds.length} summary record(s) locked as FINAL.`,
        workerOrSource: 'Summary Saved Store',
        stats: [
          { label: 'Finalized', value: data.updated_count || checkedIds.length, tone: 'indigo' },
        ],
      });
    } catch (err: any) {
      setInlineError(err?.message || 'Finalize failed.');
    } finally {
      setIsMutating(false);
    }
  };

  const handleExecuteSyncToDaily = async () => {
    if (!syncTarget) return;
    setIsMutating(true);
    try {
      const res = await fetch('/api/automation/gdt-v2/records', {
        method: 'POST',
        headers: { ...buildAuthHeaders(), 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({
          action: 'sync_summary_to_daily',
          payload: {
            summary_id: syncTarget.id,
            target_status: syncTargetStatus,
            replace_existing: syncReplaceExisting,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Summary sync failed.');

      const manName = syncTarget.manifest_name;
      setSyncTarget(null);
      await Promise.all([loadSummaryRecords(), onCountsChanged()]);

      onOperationComplete({
        status: 'success',
        title: 'Summary Synced to Daily Store!',
        subtitle: `Day-by-day records from "${manName}" have been written into Daily Store as ${syncTargetStatus}.`,
        workerOrSource: 'Summary → Daily Replace Engine',
        stats: [
          { label: 'Added', value: Number(data.inserted_count || 0), tone: 'emerald' },
          { label: 'Replaced', value: Number(data.replaced_count || 0), tone: 'indigo' },
          { label: 'Skipped', value: Number(data.skipped_count || 0), tone: 'slate' },
        ],
        primaryActionLabel: 'Open Daily Saved Store',
        onPrimaryAction: onNavigateDaily,
      });
    } catch (err: any) {
      setInlineError(err?.message || 'Could not sync summary to daily store.');
      setSyncTarget(null);
    } finally {
      setIsMutating(false);
    }
  };

  const handleExecuteDelete = async () => {
    if (!deleteConfirm) return;
    setIsMutating(true);
    try {
      const isAll = deleteConfirm.mode === 'all_filtered';
      const res = await fetch('/api/automation/gdt-v2/records', {
        method: 'POST',
        headers: { ...buildAuthHeaders(), 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({
          action: isAll ? 'delete_all_filtered' : 'delete_selected',
          payload: isAll
            ? {
                store: 'summary',
                confirmed: true,
                fromDate,
                toDate,
                status: statusFilter,
                dpId: dpFilter,
              }
            : {
                store: 'summary',
                ids: checkedIds,
              },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Delete failed.');

      setDeleteConfirm(null);
      await Promise.all([loadSummaryRecords(), onCountsChanged()]);
      onOperationComplete({
        status: 'success',
        title: 'Summary Records Deleted!',
        subtitle: data.message || 'Deleted records from Summary Store.',
        workerOrSource: 'Summary Saved Store',
        stats: [{ label: 'Deleted', value: data.deleted_count || 0, tone: 'rose' }],
      });
    } catch (err: any) {
      setInlineError(err?.message || 'Delete failed.');
      setDeleteConfirm(null);
    } finally {
      setIsMutating(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Filter & Lazy-Load Bar (2 SPACIOUS ROWS — FULL DATES VISIBLE) */}
      <div className="relative z-20 bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-5">
            <SportyDatePicker
              label="Period From (GMT+6)"
              value={fromDate}
              onChange={setFromDate}
              allowClear
            />
          </div>
          <div className="md:col-span-5">
            <SportyDatePicker
              label="Period To (GMT+6)"
              value={toDate}
              onChange={setToDate}
              allowClear
              align="right"
            />
          </div>
          <div className="md:col-span-2">
            <button
              type="button"
              onClick={loadSummaryRecords}
              disabled={isLoading}
              className="w-full py-2.5 px-4 rounded-2xl bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-700 hover:to-blue-700 text-white font-black text-xs shadow-sm flex items-center justify-center gap-1.5 h-[46px] disabled:opacity-50 cursor-pointer"
            >
              {isLoading ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
              <span>{hasLoadedOnce ? 'Reload' : 'Load Summaries'}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
          <div className="md:col-span-4">
            <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
              Status
            </label>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'TEST' | 'FINAL')}
              className="w-full px-3 py-2.5 rounded-2xl border-2 border-slate-200 bg-white text-xs font-bold cursor-pointer"
            >
              <option value="ALL">All (TEST + FINAL)</option>
              <option value="TEST">TEST Only</option>
              <option value="FINAL">FINAL Only</option>
            </select>
          </div>
          <div className="md:col-span-4">
            <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
              Distribution Point
            </label>
            <select
              value={dpFilter}
              onChange={(e) => setDpFilter(e.target.value)}
              className="w-full px-3 py-2.5 rounded-2xl border-2 border-slate-200 bg-white text-xs font-bold cursor-pointer"
            >
              <option value="ALL">All DPs</option>
              {dps.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-4">
            <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
              Search
            </label>
            <div className="relative">
              <Search
                size={13}
                className="text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') loadSummaryRecords();
                }}
                placeholder="Manifest / report / file..."
                className="w-full pl-8 pr-2.5 py-2.5 rounded-2xl border-2 border-slate-200 bg-white text-xs font-bold outline-none focus:border-indigo-500"
              />
            </div>
          </div>
        </div>
      </div>

      {inlineError && (
        <div className="px-4 py-3 rounded-xl bg-rose-50 border border-rose-300 text-rose-900 text-xs font-bold flex items-center justify-between">
          <span>⚠️ {inlineError}</span>
          <button
            type="button"
            onClick={() => setInlineError('')}
            className="font-black cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {!hasLoadedOnce ? (
        <div className="bg-white rounded-2xl border-2 border-dashed border-indigo-200 p-10 text-center space-y-3 shadow-sm">
          <p className="text-3xl">📊</p>
          <h3 className="text-sm font-black text-slate-900">
            Separate Monthly / Period Summary Store (Lazy Load)
          </h3>
          <p className="text-xs text-slate-500 max-w-lg mx-auto">
            Monthly and Date-Range GDT summaries live here independently from Daily Store for
            3-way reconciliation. You can also sync/replace any monthly summary&apos;s day-by-day
            rows directly into Daily Store with 1 click.
          </p>
          <button
            type="button"
            onClick={loadSummaryRecords}
            className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black shadow-sm cursor-pointer"
          >
            Load Saved Summary Reports
          </button>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          {/* Bulk Action Bar */}
          <div className="px-4 py-3 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-2 text-xs">
            <label className="inline-flex items-center gap-2 font-black cursor-pointer select-none">
              <input
                type="checkbox"
                checked={allChecked}
                onChange={toggleSelectAll}
                className="w-4 h-4 accent-indigo-400 cursor-pointer"
              />
              <span>Select All ({records.length})</span>
            </label>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={checkedIds.length === 0 || isMutating}
                onClick={handleMarkSelectedFinal}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black disabled:opacity-40 cursor-pointer"
              >
                <ShieldCheck size={13} />
                <span>Mark Final ({checkedIds.length})</span>
              </button>
              <button
                type="button"
                disabled={checkedIds.length === 0 || isMutating}
                onClick={() => setDeleteConfirm({ mode: 'selected', count: checkedIds.length })}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-black disabled:opacity-40 cursor-pointer"
              >
                <Trash2 size={13} />
                <span>Delete Selected ({checkedIds.length})</span>
              </button>
              <button
                type="button"
                disabled={records.length === 0 || isMutating}
                onClick={() => setDeleteConfirm({ mode: 'all_filtered', count: records.length })}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-950 hover:bg-rose-900 border border-rose-500/60 text-rose-200 font-black disabled:opacity-40 cursor-pointer"
              >
                <Trash2 size={13} />
                <span>Delete All ({records.length})</span>
              </button>
            </div>
          </div>

          {isLoading ? (
            <div className="p-12 text-center text-slate-500 flex flex-col items-center gap-2">
              <Loader2 size={24} className="animate-spin text-indigo-600" />
              <span className="text-xs font-bold">Loading Summary Store...</span>
            </div>
          ) : records.length === 0 ? (
            <div className="p-10 text-center text-xs font-bold text-slate-500">
              No saved summary records found matching your filters.
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {records.map((rec) => {
                const isChecked = Boolean(selectedIds[rec.id]);
                const isExpanded = Boolean(expandedIds[rec.id]);
                const hasDailyRows = (rec.daily_breakdown || []).length > 0;
                const breakdownList = hasDailyRows
                  ? rec.daily_breakdown
                  : rec.manifest_breakdown || [];

                return (
                  <div
                    key={rec.id}
                    className={`transition ${isChecked ? 'bg-indigo-50/45' : 'bg-white'}`}
                  >
                    <div className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() =>
                            setSelectedIds((prev) => ({ ...prev, [rec.id]: !prev[rec.id] }))
                          }
                          className="mt-1 w-4 h-4 accent-indigo-600 cursor-pointer shrink-0"
                        />

                        <div className="space-y-1.5 min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`text-[10px] font-black px-2 py-0.5 rounded-full uppercase ${
                                rec.record_status === 'FINAL'
                                  ? 'bg-emerald-600 text-white'
                                  : 'bg-amber-400 text-slate-950'
                              }`}
                            >
                              {rec.record_status}
                            </span>
                            <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-indigo-950 text-cyan-300">
                              {formatDateDMY(rec.period_from)} → {formatDateDMY(rec.period_to)}
                            </span>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                              {dpNameById(rec.distribution_point_id)}
                            </span>
                            {rec.sheet_name && (
                              <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-violet-50 text-violet-800 border border-violet-200">
                                Sheet: {rec.sheet_name.slice(0, 14)}
                              </span>
                            )}
                            {rec.total_check_status === 'matched' && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-black px-2 py-0.5 rounded-full bg-teal-50 text-teal-800 border border-teal-200">
                                <CheckCircle2 size={10} /> Total Verified
                              </span>
                            )}
                            {rec.synced_to_daily_at && (
                              <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
                                ✓ Synced to Daily
                              </span>
                            )}
                          </div>

                          <h4 className="text-sm font-black text-slate-900 [overflow-wrap:anywhere]">
                            {rec.manifest_name}
                          </h4>
                          <p className="text-[11px] text-slate-500 font-semibold">
                            {rec.report_name}
                            {rec.source_file_name ? ` • File: ${rec.source_file_name}` : ''}
                            {hasDailyRows
                              ? ` • ${rec.daily_breakdown.length} Distribution Day(s)`
                              : ` • ${(rec.manifest_breakdown || []).length} Manifest Row(s)`}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <div className="px-3 py-1.5 rounded-xl bg-indigo-50 border border-indigo-200 text-center">
                          <span className="block text-[9px] font-black uppercase text-indigo-700">
                            Total Units
                          </span>
                          <span className="text-sm font-black text-indigo-950 tabular-nums">
                            {Number(rec.total_qty || 0).toLocaleString()}
                          </span>
                        </div>

                        {hasDailyRows && (
                          <button
                            type="button"
                            onClick={() => {
                              setSyncTarget(rec);
                              setSyncTargetStatus('FINAL');
                              setSyncReplaceExisting(true);
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black shadow-xs cursor-pointer"
                          >
                            <ArrowRightLeft size={13} />
                            <span>Sync → Daily</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() =>
                            setExpandedIds((prev) => ({ ...prev, [rec.id]: !prev[rec.id] }))
                          }
                          className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold cursor-pointer"
                        >
                          {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                          <span>{isExpanded ? 'Hide Details' : 'View Breakdown'}</span>
                        </button>
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="px-4 pb-4 pt-2 bg-slate-50/80 border-t border-slate-200 space-y-3 text-xs">
                        {(rec.planned_summary || []).length > 0 && (
                          <div className="p-3 rounded-xl bg-indigo-50/70 border border-indigo-200 space-y-1.5">
                            <span className="text-[10px] font-black uppercase text-indigo-900 block">
                              Planned vs Served Summary ({rec.planned_summary.length} Items)
                            </span>
                            <div className="flex flex-wrap gap-1.5">
                              {rec.planned_summary.map((ps, idx) => (
                                <span
                                  key={idx}
                                  className="px-2.5 py-1 rounded-lg bg-white border border-indigo-200 text-[11px] font-bold text-slate-800"
                                >
                                  {ps.raw_item}: Plan {ps.planned_qty} •{' '}
                                  <span className="text-emerald-700">Served {ps.served_qty}</span> •{' '}
                                  <span className="text-amber-700">Rem {ps.pending_qty}</span>
                                </span>
                              ))}
                            </div>
                          </div>
                        )}

                        <div className="overflow-x-auto bg-white rounded-xl border border-slate-200 custom-scrollbar">
                          <table className="w-full text-left border-collapse text-xs min-w-[640px]">
                            <thead className="bg-slate-100 border-b border-slate-200 text-[10px] font-black text-slate-600 uppercase">
                              <tr>
                                <th className="py-2 px-3 w-36">
                                  {hasDailyRows ? 'Date' : 'Manifest'}
                                </th>
                                <th className="py-2 px-3 text-center w-20">HH</th>
                                <th className="py-2 px-3">Items (Qty &amp; Item HH)</th>
                                <th className="py-2 px-3 text-right w-24">Total Qty</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {breakdownList.map((row, idx) => (
                                <tr key={idx} className="hover:bg-slate-50">
                                  <td className="py-2 px-3 font-bold text-slate-900">
                                    {hasDailyRows
                                      ? formatDateDMY(row.report_date)
                                      : row.manifest_name}
                                  </td>
                                  <td className="py-2 px-3 text-center font-black text-violet-800">
                                    {row.total_hh}
                                  </td>
                                  <td className="py-2 px-3">
                                    <div className="flex flex-wrap gap-1">
                                      {(row.items || []).map((it, i2) => (
                                        <span
                                          key={i2}
                                          className={`px-2 py-0.5 rounded-md border text-[10.5px] font-bold ${
                                            it.routing_source === 'UNMAPPED'
                                              ? 'bg-amber-50 border-amber-300 text-amber-950'
                                              : 'bg-emerald-50 border-emerald-200 text-emerald-950'
                                          }`}
                                        >
                                          {it.product_name}: <strong>{it.qty}</strong> ({it.item_hh}{' '}
                                          HH)
                                        </span>
                                      ))}
                                    </div>
                                  </td>
                                  <td className="py-2 px-3 text-right font-black text-emerald-700">
                                    {Number(row.total_qty || 0).toLocaleString()}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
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

      {/* SYNC SUMMARY -> DAILY STORE CONFIRMATION MODAL */}
      {syncTarget && (
        <div
          className="fixed inset-0 z-[130] flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-4"
          onClick={() => !isMutating && setSyncTarget(null)}
        >
          <div
            className="bg-white w-full max-w-md rounded-2xl shadow-2xl border border-emerald-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-gradient-to-r from-slate-950 via-emerald-950 to-teal-950 text-white flex items-center justify-between">
              <div className="flex items-center gap-2 font-black text-sm">
                <ArrowRightLeft size={16} className="text-emerald-300" />
                <span>Sync Summary → Daily Store</span>
              </div>
              <button
                type="button"
                disabled={isMutating}
                onClick={() => setSyncTarget(null)}
                className="p-1 rounded-lg bg-white/15 hover:bg-white/25 cursor-pointer"
              >
                <X size={15} />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs text-slate-700">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                <p className="font-black text-slate-900">{syncTarget.manifest_name}</p>
                <p className="text-slate-600">
                  Will push <strong>{syncTarget.daily_breakdown.length}</strong> day record(s) (
                  {formatDateDMY(syncTarget.period_from)} → {formatDateDMY(syncTarget.period_to)})
                  into <strong>Daily Store</strong>.
                </p>
              </div>

              <div>
                <label className="block font-black uppercase text-[10px] text-slate-600 mb-1.5">
                  Save Synced Daily Records As
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setSyncTargetStatus('FINAL')}
                    className={`py-2 rounded-xl border-2 font-black cursor-pointer ${
                      syncTargetStatus === 'FINAL'
                        ? 'bg-emerald-50 border-emerald-600 text-emerald-900'
                        : 'bg-white border-slate-200 text-slate-600'
                    }`}
                  >
                    FINAL (Recommended)
                  </button>
                  <button
                    type="button"
                    onClick={() => setSyncTargetStatus('TEST')}
                    className={`py-2 rounded-xl border-2 font-black cursor-pointer ${
                      syncTargetStatus === 'TEST'
                        ? 'bg-amber-50 border-amber-500 text-amber-900'
                        : 'bg-white border-slate-200 text-slate-600'
                    }`}
                  >
                    TEST (Draft)
                  </button>
                </div>
              </div>

              <label className="flex items-start gap-2 p-3 rounded-xl bg-amber-50 border border-amber-200 font-bold text-amber-950 cursor-pointer">
                <input
                  type="checkbox"
                  checked={syncReplaceExisting}
                  onChange={(e) => setSyncReplaceExisting(e.target.checked)}
                  className="mt-0.5 accent-amber-600"
                />
                <span>
                  Replace existing Daily Store records on matching dates (uncheck to only fill
                  missing dates)
                </span>
              </label>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={isMutating}
                  onClick={() => setSyncTarget(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 bg-white font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isMutating}
                  onClick={handleExecuteSyncToDaily}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                >
                  {isMutating && <Loader2 size={14} className="animate-spin" />}
                  <span>{isMutating ? 'Syncing...' : 'Confirm & Sync Now'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* DELETE CONFIRMATION MODAL */}
      {deleteConfirm && (
        <div
          className="fixed inset-0 z-[130] flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-4"
          onClick={() => !isMutating && setDeleteConfirm(null)}
        >
          <div
            className="bg-white w-full max-w-sm rounded-2xl shadow-2xl border border-rose-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-rose-50 border-b border-rose-200 flex items-center justify-between">
              <span className="font-black text-rose-900 text-sm inline-flex items-center gap-1.5">
                <AlertTriangle size={16} />
                Confirm Delete
              </span>
              <button
                type="button"
                disabled={isMutating}
                onClick={() => setDeleteConfirm(null)}
                className="text-rose-700 font-bold cursor-pointer"
              >
                <X size={15} />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs text-slate-700">
              <p>
                Permanently delete{' '}
                <strong>
                  {deleteConfirm.mode === 'all_filtered'
                    ? `ALL ${deleteConfirm.count} filtered`
                    : `${deleteConfirm.count} selected`}
                </strong>{' '}
                Summary Store record(s)? (Already synced Daily Store records will not be affected.)
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  disabled={isMutating}
                  onClick={() => setDeleteConfirm(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 bg-white font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isMutating}
                  onClick={handleExecuteDelete}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-black disabled:opacity-50 cursor-pointer"
                >
                  {isMutating ? 'Deleting...' : 'Yes, Delete'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}