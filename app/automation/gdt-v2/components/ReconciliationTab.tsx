'use client';

import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import SportyDatePicker from '@/app/components/SportyDatePicker';
import AvailableDatesDropdown from './AvailableDatesDropdown';
import {
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  FileSpreadsheet,
  GitCompare,
  Loader2,
  Search,
  XCircle,
} from 'lucide-react';

interface DpLite {
  id: string;
  name: string;
  code: string | null;
}

interface ReconcileProductRow {
  product_id: string | null;
  product_name: string;
  product_code: string | null;
  daily_qty: number;
  daily_hh: number;
  summary_qty: number;
  summary_hh: number;
  dist_qty: number;
  dist_hh: number;
  diff_daily_vs_dist: number;
  diff_daily_vs_summary: number | null;
  diff_summary_vs_dist: number | null;
  is_matched: boolean;
}

interface ReconcileManifestRow {
  key: string;
  manifest_id: string | null;
  manifest_name: string;
  manifest_type: string | null;
  dp_id: string | null;
  dp_name: string;
  status: 'MATCHED' | 'MISMATCH' | 'MISSING_SUBMITTED' | 'MISSING_GDT';
  has_daily: boolean;
  daily_days_count: number;
  daily_status_used: 'FINAL' | 'TEST' | 'MIXED' | null;
  daily_hh: number;
  daily_qty: number;
  has_summary: boolean;
  summary_status_used: 'FINAL' | 'TEST' | null;
  summary_period: string | null;
  summary_hh: number;
  summary_qty: number;
  has_dist: boolean;
  dist_days_count: number;
  dist_hh: number;
  dist_qty: number;
  diff_daily_vs_dist: number;
  diff_daily_vs_summary: number | null;
  diff_summary_vs_dist: number | null;
  products: ReconcileProductRow[];
}

interface ReconcileStats {
  total_manifests: number;
  matched_count: number;
  mismatch_count: number;
  missing_submitted_count: number;
  missing_gdt_count: number;
  total_daily_qty: number;
  total_summary_qty: number;
  total_dist_qty: number;
}

interface ReconciliationTabProps {
  todayGmt6: string;
  yesterdayGmt6: string;
  dps: DpLite[];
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

function getMonthBounds(dateStr: string): { start: string; end: string } {
  const [y, m] = String(dateStr || '').split('-').map(Number);
  if (!y || !m) return { start: dateStr, end: dateStr };
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const mm = String(m).padStart(2, '0');
  return { start: `${y}-${mm}-01`, end: `${y}-${mm}-${String(lastDay).padStart(2, '0')}` };
}

function getPrevMonthBounds(dateStr: string): { start: string; end: string } {
  const [y, m] = String(dateStr || '').split('-').map(Number);
  if (!y || !m) return { start: dateStr, end: dateStr };
  const py = m === 1 ? y - 1 : y;
  const pm = m === 1 ? 12 : m - 1;
  const lastDay = new Date(Date.UTC(py, pm, 0)).getUTCDate();
  const mm = String(pm).padStart(2, '0');
  return { start: `${py}-${mm}-01`, end: `${py}-${mm}-${String(lastDay).padStart(2, '0')}` };
}

function formatDiffBadge(val: number | null) {
  if (val === null) return <span className="text-slate-400 font-semibold">—</span>;
  if (val === 0) {
    return (
      <span className="inline-flex items-center gap-0.5 text-emerald-700 font-black">
        0 ✓
      </span>
    );
  }
  return (
    <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 border border-rose-300 font-mono font-black">
      {val > 0 ? `+${val.toLocaleString()}` : val.toLocaleString()}
    </span>
  );
}

const STATUS_BADGE: Record<
  ReconcileManifestRow['status'],
  { label: string; cls: string }
> = {
  MATCHED: {
    label: '✓ 100% Matched',
    cls: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  },
  MISMATCH: {
    label: '⚠ Qty Mismatch',
    cls: 'bg-rose-100 text-rose-900 border-rose-300',
  },
  MISSING_SUBMITTED: {
    label: 'Not Submitted in DP Report',
    cls: 'bg-amber-100 text-amber-950 border-amber-300',
  },
  MISSING_GDT: {
    label: 'Missing in GDT V2',
    cls: 'bg-indigo-100 text-indigo-900 border-indigo-300',
  },
};

export default function ReconciliationTab({
  todayGmt6,
  yesterdayGmt6,
  dps,
}: ReconciliationTabProps) {
  const thisMonthBounds = useMemo(() => getMonthBounds(todayGmt6), [todayGmt6]);
  const lastMonthBounds = useMemo(() => getPrevMonthBounds(todayGmt6), [todayGmt6]);

  // Default: Single Day selection (fromDate auto-syncs to toDate), with Date Range option
  const [dateMode, setDateMode] = useState<'single' | 'range'>('single');
  const [fromDate, setFromDate] = useState<string>(todayGmt6);
  const [toDate, setToDate] = useState<string>(todayGmt6);
  const [allDatesActive, setAllDatesActive] = useState<boolean>(false);

  const [dpFilter, setDpFilter] = useState<string>('ALL');
  const [statusMode, setStatusMode] = useState<'FINAL_FIRST' | 'FINAL_ONLY' | 'TEST_ONLY'>(
    'FINAL_FIRST'
  );
  const [issueFilter, setIssueFilter] = useState<
    'ALL' | 'MISMATCH' | 'MISSING_SUBMITTED' | 'MISSING_GDT' | 'MATCHED'
  >('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const [hasLoaded, setHasLoaded] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [errorText, setErrorText] = useState<string>('');
  const [stats, setStats] = useState<ReconcileStats | null>(null);
  const [rows, setRows] = useState<ReconcileManifestRow[]>([]);
  const [expandedKeys, setExpandedKeys] = useState<Record<string, boolean>>({});

  const runReconciliation = async (overrides?: {
    from?: string;
    to?: string;
    dp?: string;
    mode?: 'FINAL_FIRST' | 'FINAL_ONLY' | 'TEST_ONLY';
  }) => {
    const f = overrides?.from ?? fromDate;
    const t = overrides?.to ?? (dateMode === 'single' ? f : toDate);
    const d = overrides?.dp ?? dpFilter;
    const m = overrides?.mode ?? statusMode;

    setIsLoading(true);
    setErrorText('');
    try {
      const params = new URLSearchParams({
        fromDate: f,
        toDate: t,
        dpId: d,
        statusMode: m,
      });

      const res = await fetch(`/api/automation/gdt-v2/reconcile?${params.toString()}`, {
        headers: buildAuthHeaders(),
        cache: 'no-store',
      });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '3-Way Reconciliation failed.');

      const loadedRows: ReconcileManifestRow[] = data.rows || [];
      setRows(loadedRows);
      setStats(data.summary_stats || null);
      setHasLoaded(true);

      const autoExp: Record<string, boolean> = {};
      for (const r of loadedRows) {
        if (r.status === 'MISMATCH') autoExp[r.key] = true;
      }
      setExpandedKeys(autoExp);
    } catch (err: any) {
      setErrorText(err?.message || 'Unable to run 3-way reconciliation.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleQuickSingleDate = (targetDate: string) => {
    setDateMode('single');
    setFromDate(targetDate);
    setToDate(targetDate);
    setAllDatesActive(false);
    runReconciliation({ from: targetDate, to: targetDate });
  };

  const handleQuickRange = (start: string, end: string, isAllTime = false) => {
    setDateMode('range');
    setFromDate(start);
    setToDate(end);
    setAllDatesActive(isAllTime);
    runReconciliation({ from: start, to: end });
  };

  const handleToggleDateMode = () => {
    if (dateMode === 'single') {
      setDateMode('range');
      if (fromDate && !toDate) setToDate(fromDate);
    } else {
      setDateMode('single');
      const pivot = fromDate || toDate || todayGmt6;
      setFromDate(pivot);
      setToDate(pivot);
      setAllDatesActive(false);
    }
  };

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rows.filter((r) => {
      if (issueFilter !== 'ALL' && r.status !== issueFilter) return false;
      if (!q) return true;
      return (
        r.manifest_name.toLowerCase().includes(q) ||
        r.dp_name.toLowerCase().includes(q) ||
        (r.manifest_type || '').toLowerCase().includes(q) ||
        r.products.some((p) => p.product_name.toLowerCase().includes(q))
      );
    });
  }, [rows, issueFilter, searchQuery]);

  const effectiveTo = dateMode === 'single' ? fromDate : toDate;
  const periodLabel =
    fromDate && effectiveTo && fromDate !== effectiveTo
      ? `${fromDate} → ${effectiveTo}`
      : fromDate || todayGmt6;

  const handleExportExcel = () => {
    if (filteredRows.length === 0) return;

    const manifestSheetRows = filteredRows.map((r, idx) => ({
      SL: idx + 1,
      Status: r.status,
      'Distribution Point': r.dp_name,
      'Manifest Type': r.manifest_type || '-',
      'Manifest Name': r.manifest_name,
      'GDT Daily Days': r.daily_days_count,
      'GDT Daily HH': r.daily_hh,
      'GDT Daily Qty': r.daily_qty,
      'GDT Summary HH': r.has_summary ? r.summary_hh : '',
      'GDT Summary Qty': r.has_summary ? r.summary_qty : '',
      'Submitted DP Days': r.dist_days_count,
      'Submitted DP HH': r.dist_hh,
      'Submitted DP Qty': r.dist_qty,
      'Diff (Daily - Submitted)': r.diff_daily_vs_dist,
      'Diff (Daily - Summary)': r.diff_daily_vs_summary ?? '',
    }));

    const productSheetRows: any[] = [];
    filteredRows.forEach((r) => {
      r.products.forEach((p) => {
        productSheetRows.push({
          Status: p.is_matched ? 'MATCHED' : 'MISMATCH',
          'Distribution Point': r.dp_name,
          'Manifest Name': r.manifest_name,
          'Product Name': p.product_name,
          'Product Code': p.product_code || '',
          'GDT Daily Qty': p.daily_qty,
          'GDT Summary Qty': r.has_summary ? p.summary_qty : '',
          'Submitted DP Qty': p.dist_qty,
          'Diff (Daily - Submitted)': p.diff_daily_vs_dist,
          'Diff (Daily - Summary)': p.diff_daily_vs_summary ?? '',
        });
      });
    });

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(manifestSheetRows),
      'Manifest 3-Way Summary'
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(productSheetRows),
      'Product Breakdown'
    );
    const fileRangeTag =
      fromDate === effectiveTo ? fromDate : `${fromDate}_to_${effectiveTo}`;
    XLSX.writeFile(wb, `GDT_V2_3Way_Reconciliation_${fileRangeTag}.xlsx`);
  };

  const isTodayActive = !allDatesActive && dateMode === 'single' && fromDate === todayGmt6;
  const isYesterdayActive =
    !allDatesActive && dateMode === 'single' && fromDate === yesterdayGmt6;
  const isThisMonthActive =
    !allDatesActive &&
    dateMode === 'range' &&
    fromDate === thisMonthBounds.start &&
    toDate === todayGmt6;
  const isLastMonthActive =
    !allDatesActive &&
    dateMode === 'range' &&
    fromDate === lastMonthBounds.start &&
    toDate === lastMonthBounds.end;

  return (
    <div className="space-y-3.5 sm:space-y-4 min-w-0 max-w-full">
      {/* Control Bar */}
      <div className="relative z-20 bg-white rounded-2xl border border-slate-200 p-3 sm:p-5 shadow-sm space-y-3">
        {/* Unified 5 Quick Presets + Date Range Toggle + Export Excel */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => handleQuickSingleDate(todayGmt6)}
              className={`px-2.5 sm:px-3 py-1.5 rounded-xl text-[11px] sm:text-xs font-extrabold border transition cursor-pointer ${
                isTodayActive
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
              }`}
            >
              Today
            </button>

            <button
              type="button"
              onClick={() => handleQuickSingleDate(yesterdayGmt6)}
              className={`px-2.5 sm:px-3 py-1.5 rounded-xl text-[11px] sm:text-xs font-extrabold border transition cursor-pointer ${
                isYesterdayActive
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-indigo-50 text-indigo-800 border-indigo-200 hover:bg-indigo-100'
              }`}
            >
              Yesterday
            </button>

            <button
              type="button"
              onClick={() => handleQuickRange(thisMonthBounds.start, todayGmt6, false)}
              className={`px-2.5 sm:px-3 py-1.5 rounded-xl text-[11px] sm:text-xs font-extrabold border transition cursor-pointer ${
                isThisMonthActive
                  ? 'bg-cyan-700 text-white border-cyan-700'
                  : 'bg-cyan-50 text-cyan-900 border-cyan-200 hover:bg-cyan-100'
              }`}
            >
              This Month
            </button>

            <button
              type="button"
              onClick={() => handleQuickRange(lastMonthBounds.start, lastMonthBounds.end, false)}
              className={`px-2.5 sm:px-3 py-1.5 rounded-xl text-[11px] sm:text-xs font-extrabold border transition cursor-pointer ${
                isLastMonthActive
                  ? 'bg-violet-700 text-white border-violet-700'
                  : 'bg-violet-50 text-violet-900 border-violet-200 hover:bg-violet-100'
              }`}
            >
              Last Month
            </button>

            <AvailableDatesDropdown
              store="reconcile"
              isActive={allDatesActive}
              onSelectSingleDate={handleQuickSingleDate}
              onSelectDateRange={(f, t) => handleQuickRange(f, t, false)}
              onSelectAllTime={(bounds) =>
                handleQuickRange(
                  bounds.earliest || thisMonthBounds.start,
                  bounds.latest || todayGmt6,
                  true
                )
              }
            />

            <button
              type="button"
              onClick={handleToggleDateMode}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] sm:text-xs font-extrabold border transition cursor-pointer ${
                dateMode === 'range'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              <Calendar size={12} className="shrink-0" />
              <span>{dateMode === 'single' ? 'Date Range' : 'Single Day'}</span>
            </button>
          </div>

          <button
            type="button"
            disabled={filteredRows.length === 0}
            onClick={handleExportExcel}
            className="w-full lg:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2 sm:py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black shadow-xs disabled:opacity-40 cursor-pointer shrink-0"
          >
            <FileSpreadsheet size={13} className="shrink-0" />
            <span>Export Reconciliation Excel</span>
          </button>
        </div>

        {/* Row 1: Single Day (Default) OR Date Range + Compare Now Button */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 sm:gap-3 items-end">
          <div className={`${dateMode === 'range' ? 'md:col-span-4' : 'md:col-span-8'} min-w-0`}>
            <SportyDatePicker
              label={dateMode === 'range' ? 'From Date (GMT+6)' : 'Reconciliation Date (GMT+6)'}
              value={fromDate}
              onChange={(d) => {
                setFromDate(d);
                setAllDatesActive(false);
                if (dateMode === 'single') {
                  setToDate(d);
                } else if (toDate && d && d > toDate) {
                  setToDate(d);
                }
              }}
              required
            />
          </div>

          {dateMode === 'range' && (
            <div className="md:col-span-4 min-w-0">
              <SportyDatePicker
                label="To Date (GMT+6)"
                value={toDate}
                onChange={(d) => {
                  setToDate(d);
                  setAllDatesActive(false);
                  if (fromDate && d && d < fromDate) setFromDate(d);
                }}
                align="right"
                required
              />
            </div>
          )}

          <div className="md:col-span-4 min-w-0">
            <button
              type="button"
              disabled={isLoading}
              onClick={() => runReconciliation()}
              className="w-full h-[44px] sm:h-[46px] px-4 rounded-2xl bg-gradient-to-r from-indigo-600 to-cyan-600 hover:brightness-110 text-white text-xs font-black shadow-sm flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              {isLoading ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <GitCompare size={14} />
              )}
              <span>{hasLoaded ? 'Re-Check' : 'Compare Now'}</span>
            </button>
          </div>
        </div>

        {/* Row 2: DP + GDT Status Priority + Search */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end text-xs">
          <div className="md:col-span-4 min-w-0">
            <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
              Distribution Point
            </label>
            <select
              value={dpFilter}
              onChange={(e) => setDpFilter(e.target.value)}
              className="w-full min-w-0 max-w-full px-3 py-2.5 rounded-2xl border-2 border-slate-200 bg-white font-bold cursor-pointer"
            >
              <option value="ALL">All Distribution Points</option>
              {dps.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-4 min-w-0">
            <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
              GDT V2 Record Priority
            </label>
            <select
              value={statusMode}
              onChange={(e) => setStatusMode(e.target.value as any)}
              className="w-full min-w-0 max-w-full px-3 py-2.5 rounded-2xl border-2 border-indigo-200 bg-indigo-50/30 font-bold cursor-pointer"
            >
              <option value="FINAL_FIRST">FINAL First, Fallback to TEST</option>
              <option value="FINAL_ONLY">FINAL Records Only</option>
              <option value="TEST_ONLY">TEST (Draft) Records Only</option>
            </select>
          </div>

          <div className="md:col-span-4 min-w-0">
            <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
              Search Manifest / Product
            </label>
            <div className="relative w-full min-w-0">
              <Search
                size={13}
                className="text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter manifest, DP, item..."
                className="w-full min-w-0 pl-8 pr-3 py-2.5 rounded-2xl border-2 border-slate-200 bg-white font-bold outline-none focus:border-indigo-500"
              />
            </div>
          </div>
        </div>
      </div>

      {errorText && (
        <div className="px-3.5 py-3 rounded-xl bg-rose-50 border border-rose-300 text-rose-900 text-xs font-bold flex items-start justify-between gap-2">
          <span className="break-words">⚠️ {errorText}</span>
          <button
            type="button"
            onClick={() => setErrorText('')}
            className="font-black cursor-pointer shrink-0"
          >
            ✕
          </button>
        </div>
      )}

      {!hasLoaded ? (
        <div className="bg-white rounded-2xl border-2 border-dashed border-cyan-200 p-6 sm:p-10 text-center space-y-3 shadow-sm">
          <p className="text-3xl">⚖️</p>
          <h3 className="text-sm font-black text-slate-900">
            3-Way Reconciliation Engine (GDT Daily vs GDT Summary vs Submitted DP Reports)
          </h3>
          <p className="text-xs text-slate-500 max-w-xl mx-auto leading-relaxed">
            Compare your saved <strong>GDT V2 Daily Store</strong>,{' '}
            <strong>GDT V2 Monthly Summary Store</strong>, and{' '}
            <strong>Submitted Distribution Reports</strong> for any single date or date range—or
            open <strong>All Dates ▾</strong> above to jump directly to any day with saved data.
          </p>
          <button
            type="button"
            onClick={() => runReconciliation()}
            className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black shadow-sm cursor-pointer"
          >
            Run 3-Way Comparison ({periodLabel})
          </button>
        </div>
      ) : (
        <>
          {/* Summary KPI Strip */}
          {stats && (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
              <button
                type="button"
                onClick={() => setIssueFilter('ALL')}
                className={`col-span-2 sm:col-span-1 p-3 rounded-2xl border-2 text-left transition cursor-pointer ${
                  issueFilter === 'ALL'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white border-slate-200 hover:border-slate-400'
                }`}
              >
                <span className="text-[10px] font-black uppercase opacity-75 block">
                  All Manifests
                </span>
                <span className="text-lg sm:text-xl font-black tabular-nums">
                  {stats.total_manifests}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setIssueFilter('MISMATCH')}
                className={`p-3 rounded-2xl border-2 text-left transition cursor-pointer ${
                  issueFilter === 'MISMATCH'
                    ? 'bg-rose-600 text-white border-rose-600'
                    : 'bg-rose-50/70 border-rose-200 text-rose-950 hover:border-rose-400'
                }`}
              >
                <span className="text-[10px] font-black uppercase opacity-80 block leading-tight">
                  ⚠ Qty Mismatches
                </span>
                <span className="text-lg sm:text-xl font-black tabular-nums">
                  {stats.mismatch_count}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setIssueFilter('MISSING_SUBMITTED')}
                className={`p-3 rounded-2xl border-2 text-left transition cursor-pointer ${
                  issueFilter === 'MISSING_SUBMITTED'
                    ? 'bg-amber-500 text-slate-950 border-amber-600'
                    : 'bg-amber-50/70 border-amber-200 text-amber-950 hover:border-amber-400'
                }`}
              >
                <span className="text-[10px] font-black uppercase opacity-80 block leading-tight">
                  Not Submitted in DP
                </span>
                <span className="text-lg sm:text-xl font-black tabular-nums">
                  {stats.missing_submitted_count}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setIssueFilter('MISSING_GDT')}
                className={`p-3 rounded-2xl border-2 text-left transition cursor-pointer ${
                  issueFilter === 'MISSING_GDT'
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-indigo-50/70 border-indigo-200 text-indigo-950 hover:border-indigo-400'
                }`}
              >
                <span className="text-[10px] font-black uppercase opacity-80 block leading-tight">
                  Missing in GDT V2
                </span>
                <span className="text-lg sm:text-xl font-black tabular-nums">
                  {stats.missing_gdt_count}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setIssueFilter('MATCHED')}
                className={`p-3 rounded-2xl border-2 text-left transition cursor-pointer ${
                  issueFilter === 'MATCHED'
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-emerald-50/70 border-emerald-200 text-emerald-950 hover:border-emerald-400'
                }`}
              >
                <span className="text-[10px] font-black uppercase opacity-80 block leading-tight">
                  ✓ 100% Matched
                </span>
                <span className="text-lg sm:text-xl font-black tabular-nums">
                  {stats.matched_count}
                </span>
              </button>
            </div>
          )}

          {/* Main Comparison List */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-3.5 sm:px-4 py-3 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-black break-words">
                Showing {filteredRows.length} Manifest(s) • {periodLabel}
              </span>
              {stats && (
                <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] sm:text-xs">
                  <span className="px-2 py-0.5 rounded-full bg-cyan-500/20 text-cyan-200 font-bold">
                    Daily: {stats.total_daily_qty.toLocaleString()}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-violet-500/20 text-violet-200 font-bold">
                    Summary: {stats.total_summary_qty.toLocaleString()}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-200 font-bold">
                    Submitted: {stats.total_dist_qty.toLocaleString()}
                  </span>
                </div>
              )}
            </div>

            {isLoading ? (
              <div className="p-10 text-center text-slate-500 flex flex-col items-center gap-2">
                <Loader2 size={24} className="animate-spin text-indigo-600" />
                <span className="text-xs font-bold">Reconciling across all 3 data stores...</span>
              </div>
            ) : filteredRows.length === 0 ? (
              <div className="p-8 sm:p-10 text-center text-xs font-bold text-slate-500">
                No records found for <strong>{periodLabel}</strong>. Click{' '}
                <strong>All Dates ▾</strong> above to jump to any date with saved entries.
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {filteredRows.map((row) => {
                  const isExpanded = Boolean(expandedKeys[row.key]);
                  const badge = STATUS_BADGE[row.status];

                  return (
                    <div key={row.key} className="bg-white">
                      <div className="p-3.5 sm:p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-3 hover:bg-slate-50/70">
                        <div className="space-y-1.5 min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`text-[10px] font-black px-2 py-0.5 rounded-full border ${badge.cls}`}
                            >
                              {badge.label}
                            </span>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 break-words">
                              {row.dp_name}
                            </span>
                            {row.manifest_type && (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-sky-50 text-sky-900 border border-sky-200 break-words">
                                {row.manifest_type}
                              </span>
                            )}
                            {row.daily_status_used && (
                              <span className="text-[9.5px] font-mono font-black px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                                Daily: {row.daily_status_used} ({row.daily_days_count}d)
                              </span>
                            )}
                            {row.has_summary && (
                              <span className="text-[9.5px] font-mono font-black px-2 py-0.5 rounded bg-violet-50 text-violet-800 border border-violet-200">
                                Summary: {row.summary_status_used}
                              </span>
                            )}
                          </div>
                          <h4 className="text-xs sm:text-sm font-black text-slate-900 leading-snug break-words [overflow-wrap:anywhere]">
                            {row.manifest_name}
                          </h4>
                        </div>

                        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full xl:w-auto shrink-0 text-xs">
                          <div className="px-2.5 sm:px-3 py-1.5 rounded-xl bg-cyan-50 border border-cyan-200 text-center sm:min-w-[90px]">
                            <span className="block text-[9px] font-black uppercase text-cyan-800">
                              1. GDT Daily
                            </span>
                            <span className="text-sm font-black text-cyan-950 tabular-nums">
                              {row.daily_qty.toLocaleString()}
                            </span>
                            <span className="block text-[9px] font-bold text-cyan-700">
                              {row.daily_hh} HH
                            </span>
                          </div>

                          <div className="px-2.5 sm:px-3 py-1.5 rounded-xl bg-violet-50 border border-violet-200 text-center sm:min-w-[90px]">
                            <span className="block text-[9px] font-black uppercase text-violet-800">
                              2. Summary
                            </span>
                            <span className="text-sm font-black text-violet-950 tabular-nums">
                              {row.has_summary ? row.summary_qty.toLocaleString() : '—'}
                            </span>
                            <span className="block text-[9px] font-bold text-violet-700">
                              {row.has_summary ? `${row.summary_hh} HH` : 'Not uploaded'}
                            </span>
                          </div>

                          <div className="px-2.5 sm:px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-center sm:min-w-[90px]">
                            <span className="block text-[9px] font-black uppercase text-emerald-800">
                              3. Submitted
                            </span>
                            <span className="text-sm font-black text-emerald-950 tabular-nums">
                              {row.dist_qty.toLocaleString()}
                            </span>
                            <span className="block text-[9px] font-bold text-emerald-700">
                              {row.dist_hh} HH
                            </span>
                          </div>

                          <div className="px-2.5 sm:px-3 py-1.5 rounded-xl bg-slate-100 border border-slate-200 text-center sm:min-w-[82px]">
                            <span className="block text-[9px] font-black uppercase text-slate-500">
                              Diff (1−3)
                            </span>
                            <div className="mt-0.5">{formatDiffBadge(row.diff_daily_vs_dist)}</div>
                          </div>

                          <button
                            type="button"
                            onClick={() =>
                              setExpandedKeys((prev) => ({ ...prev, [row.key]: !prev[row.key] }))
                            }
                            className="col-span-2 sm:col-span-1 w-full sm:w-auto inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-black cursor-pointer"
                          >
                            {isExpanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                            <span>{row.products.length} Item(s)</span>
                          </button>
                        </div>
                      </div>

                      {isExpanded && (
                        <div className="px-3 sm:px-4 pb-3.5 sm:pb-4 pt-2 bg-slate-50/90 border-t border-slate-200">
                          <div className="md:hidden space-y-2">
                            {row.products.map((p, idx) => (
                              <div
                                key={idx}
                                className={`p-3 rounded-xl border space-y-2 text-xs ${
                                  p.is_matched
                                    ? 'bg-white border-slate-200'
                                    : 'bg-rose-50/60 border-rose-300'
                                }`}
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div className="font-black text-slate-900 leading-snug break-words [overflow-wrap:anywhere] flex-1">
                                    {p.product_name}
                                    {p.product_code ? (
                                      <span className="ml-1 text-[10px] font-mono text-slate-500">
                                        [{p.product_code}]
                                      </span>
                                    ) : null}
                                  </div>
                                  {p.is_matched ? (
                                    <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
                                  ) : (
                                    <XCircle size={16} className="text-rose-600 shrink-0" />
                                  )}
                                </div>

                                <div className="grid grid-cols-3 gap-1.5 text-center text-[10.5px]">
                                  <div className="p-1.5 rounded-lg bg-cyan-50 border border-cyan-200">
                                    <span className="block text-[9px] font-black text-cyan-800 uppercase">
                                      Daily
                                    </span>
                                    <span className="font-mono font-black text-cyan-950">
                                      {p.daily_qty.toLocaleString()}
                                    </span>
                                  </div>
                                  <div className="p-1.5 rounded-lg bg-violet-50 border border-violet-200">
                                    <span className="block text-[9px] font-black text-violet-800 uppercase">
                                      Summary
                                    </span>
                                    <span className="font-mono font-black text-violet-950">
                                      {row.has_summary ? p.summary_qty.toLocaleString() : '—'}
                                    </span>
                                  </div>
                                  <div className="p-1.5 rounded-lg bg-emerald-50 border border-emerald-200">
                                    <span className="block text-[9px] font-black text-emerald-800 uppercase">
                                      Subm.
                                    </span>
                                    <span className="font-mono font-black text-emerald-950">
                                      {p.dist_qty.toLocaleString()}
                                    </span>
                                  </div>
                                </div>

                                <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] pt-1 border-t border-slate-100">
                                  <span>
                                    Daily−Subm: {formatDiffBadge(p.diff_daily_vs_dist)}
                                  </span>
                                  <span>
                                    Daily−Summ: {formatDiffBadge(p.diff_daily_vs_summary)}
                                  </span>
                                </div>
                              </div>
                            ))}
                          </div>

                          <div className="hidden md:block overflow-x-auto bg-white rounded-xl border border-slate-200">
                            <table className="w-full text-left border-collapse text-xs min-w-[700px]">
                              <thead className="bg-slate-100 border-b border-slate-200 text-[10px] font-black uppercase text-slate-600">
                                <tr>
                                  <th className="py-2 px-3">Warehouse Product</th>
                                  <th className="py-2 px-3 text-right bg-cyan-50/60">
                                    1. GDT Daily Qty
                                  </th>
                                  <th className="py-2 px-3 text-right bg-violet-50/60">
                                    2. Summary Qty
                                  </th>
                                  <th className="py-2 px-3 text-right bg-emerald-50/60">
                                    3. Submitted Qty
                                  </th>
                                  <th className="py-2 px-3 text-center">Diff (Daily − Subm.)</th>
                                  <th className="py-2 px-3 text-center">Diff (Daily − Summ.)</th>
                                  <th className="py-2 px-3 text-center">Match</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {row.products.map((p, idx) => (
                                  <tr
                                    key={idx}
                                    className={p.is_matched ? 'hover:bg-slate-50' : 'bg-rose-50/45'}
                                  >
                                    <td className="py-2 px-3 font-extrabold text-slate-900 break-words">
                                      {p.product_name}
                                      {p.product_code ? (
                                        <span className="ml-1.5 text-[10px] font-mono text-slate-500">
                                          [{p.product_code}]
                                        </span>
                                      ) : null}
                                    </td>
                                    <td className="py-2 px-3 text-right font-mono font-bold text-cyan-900 bg-cyan-50/20">
                                      {p.daily_qty.toLocaleString()}
                                    </td>
                                    <td className="py-2 px-3 text-right font-mono font-bold text-violet-900 bg-violet-50/20">
                                      {row.has_summary ? p.summary_qty.toLocaleString() : '—'}
                                    </td>
                                    <td className="py-2 px-3 text-right font-mono font-bold text-emerald-900 bg-emerald-50/20">
                                      {p.dist_qty.toLocaleString()}
                                    </td>
                                    <td className="py-2 px-3 text-center">
                                      {formatDiffBadge(p.diff_daily_vs_dist)}
                                    </td>
                                    <td className="py-2 px-3 text-center">
                                      {formatDiffBadge(p.diff_daily_vs_summary)}
                                    </td>
                                    <td className="py-2 px-3 text-center">
                                      {p.is_matched ? (
                                        <CheckCircle2
                                          size={15}
                                          className="text-emerald-600 inline-block"
                                        />
                                      ) : (
                                        <XCircle
                                          size={15}
                                          className="text-rose-600 inline-block"
                                        />
                                      )}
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
        </>
      )}
    </div>
  );
}