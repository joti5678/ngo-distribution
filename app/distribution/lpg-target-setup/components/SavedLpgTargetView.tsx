'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  StyledExcelColumn,
  colIndexToLetter,
  exportStyledExcelWorkbook,
} from '@/lib/styledExcel';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || '',
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || ''
);

const DEFAULT_DP_ORDER = [
  'Camp 01 DP',
  'Camp 02 DP',
  'Camp 04 DP',
  'Camp 04 Ext DP',
  'Camp 07 DP',
  'Camp 17 DP',
  'Camp 21 DP',
  'Camp 26 DP',
  'KTP RC DP',
];

async function buildAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {};
  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (session?.access_token) {
      headers['Authorization'] = `Bearer ${session.access_token}`;
    }
    if (session?.user?.id) {
      headers['x-user-id'] = session.user.id;
    } else if (typeof window !== 'undefined') {
      const raw = localStorage.getItem('user_session');
      const parsed = raw ? JSON.parse(raw) : null;
      if (parsed?.id) headers['x-user-id'] = String(parsed.id);
    }
  } catch {
    // সার্ভার API-তে অথেনটিকেশন যাচাই হবে
  }
  return headers;
}

function formatPrettyDate(isoDate: string): string {
  const [y, m, d] = String(isoDate || '').split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function getDayName(isoDate: string): string {
  const [y, m, d] = String(isoDate || '').split('-').map(Number);
  if (!y || !m || !d) return '-';
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString('en-US', {
    weekday: 'long',
    timeZone: 'UTC',
  });
}

function getDayBadgeStyle(dayName: string): string {
  const d = dayName.toLowerCase();
  if (d === 'friday' || d === 'saturday') {
    return 'bg-rose-100 text-rose-800 border-rose-200';
  }
  if (d === 'sunday') return 'bg-indigo-100 text-indigo-800 border-indigo-200';
  if (d === 'thursday') return 'bg-amber-100 text-amber-900 border-amber-200';
  return 'bg-slate-100 text-slate-700 border-slate-200';
}

interface SavedLpgTargetViewProps {
  refreshTrigger: number;
  preferredMonth?: string;
}

export default function SavedLpgTargetView({
  refreshTrigger,
  preferredMonth,
}: SavedLpgTargetViewProps) {
  const [availableMonths, setAvailableMonths] = useState<string[]>([]);
  const [selectedMonth, setSelectedMonth] = useState<string>('');
  const [dateFilterMode, setDateFilterMode] = useState<'all' | 'single' | 'range'>('all');
  const [singleDate, setSingleDate] = useState<string>('');
  const [rangeStart, setRangeStart] = useState<string>('');
  const [rangeEnd, setRangeEnd] = useState<string>('');

  const [loadingMonths, setLoadingMonths] = useState<boolean>(true);
  const [loadingData, setLoadingData] = useState<boolean>(false);
  const [exportingExcel, setExportingExcel] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');

  const [rawTargets, setRawTargets] = useState<any[]>([]);
  const [rawBacklogs, setRawBacklogs] = useState<any[]>([]);

  // ১. সার্ভার API থেকে সেভ করা সব মাসের তালিকা লোড
  useEffect(() => {
    const loadMonths = async () => {
      setLoadingMonths(true);
      setErrorMsg('');
      try {
        const headers = await buildAuthHeaders();
        const res = await fetch('/api/dp/lpg-target-setup', {
          headers,
          cache: 'no-store',
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Failed to load saved target months.');
        }

        const sorted: string[] = Array.isArray(data.available_months)
          ? data.available_months
          : [];
        setAvailableMonths(sorted);

        if (preferredMonth && sorted.includes(preferredMonth)) {
          setSelectedMonth(preferredMonth);
        } else if (sorted.length > 0) {
          setSelectedMonth((prev) => (prev && sorted.includes(prev) ? prev : sorted[0]));
        } else {
          setSelectedMonth('');
        }
      } catch (err: any) {
        console.error('Error loading LPG target months:', err);
        setErrorMsg(err?.message || 'Unable to fetch saved LPG target months.');
      } finally {
        setLoadingMonths(false);
      }
    };

    loadMonths();
  }, [refreshTrigger, preferredMonth]);

  // ২. সিলেক্ট করা মাসের টার্গেট ও ব্যাকলগ সার্ভার API থেকে লোড
  useEffect(() => {
    if (!selectedMonth) {
      setRawTargets([]);
      setRawBacklogs([]);
      return;
    }

    const loadMonthData = async () => {
      setLoadingData(true);
      setErrorMsg('');
      try {
        const headers = await buildAuthHeaders();
        const res = await fetch(
          `/api/dp/lpg-target-setup?month=${encodeURIComponent(selectedMonth)}`,
          {
            headers,
            cache: 'no-store',
          }
        );
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Failed to load LPG target data for this month.');
        }

        setRawTargets(data.targets || []);
        setRawBacklogs(data.backlogs || []);
        setDateFilterMode('all');
        setSingleDate('');
        setRangeStart('');
        setRangeEnd('');
      } catch (err: any) {
        console.error('Error loading LPG target data:', err);
        setErrorMsg(err?.message || 'Unable to load monthly LPG targets.');
      } finally {
        setLoadingData(false);
      }
    };

    loadMonthData();
  }, [selectedMonth, refreshTrigger]);

  // ৩. PDF স্টাইল ম্যাট্রিক্স তৈরি (কলাম = DP, রো = তারিখ)
  const matrix = useMemo(() => {
    const dpSet = new Set<string>();
    rawTargets.forEach((r) => {
      if (r.pdf_dp_name) dpSet.add(String(r.pdf_dp_name).trim());
    });
    rawBacklogs.forEach((r) => {
      if (r.pdf_dp_name) dpSet.add(String(r.pdf_dp_name).trim());
    });

    const dpColumns = Array.from(dpSet).sort((a, b) => {
      const idxA = DEFAULT_DP_ORDER.indexOf(a);
      const idxB = DEFAULT_DP_ORDER.indexOf(b);
      if (idxA !== -1 && idxB !== -1) return idxA - idxB;
      if (idxA !== -1) return -1;
      if (idxB !== -1) return 1;
      return a.localeCompare(b);
    });

    const byDateMap = new Map<string, Record<string, number>>();
    rawTargets.forEach((r) => {
      const d = String(r.target_date || '').split('T')[0];
      const dpName = String(r.pdf_dp_name || '').trim();
      if (!d || !dpName) return;
      const qty = Math.max(0, Number(r.final_target ?? r.target_quantity ?? 0) || 0);
      const cur = byDateMap.get(d) || {};
      cur[dpName] = (cur[dpName] || 0) + qty;
      byDateMap.set(d, cur);
    });

    const allDates = Array.from(byDateMap.keys()).sort((a, b) => a.localeCompare(b));

    const filteredDates = allDates.filter((d) => {
      if (dateFilterMode === 'single' && singleDate) {
        return d === singleDate;
      }
      if (dateFilterMode === 'range') {
        if (rangeStart && d < rangeStart) return false;
        if (rangeEnd && d > rangeEnd) return false;
      }
      return true;
    });

    const rows = filteredDates.map((isoDate) => {
      const values = byDateMap.get(isoDate) || {};
      const rowTotal = dpColumns.reduce((sum, dp) => sum + (values[dp] || 0), 0);
      return {
        isoDate,
        prettyDate: formatPrettyDate(isoDate),
        dayName: getDayName(isoDate),
        values,
        rowTotal,
      };
    });

    const dailyTotalsByDp: Record<string, number> = {};
    dpColumns.forEach((dp) => {
      dailyTotalsByDp[dp] = rows.reduce((sum, r) => sum + (r.values[dp] || 0), 0);
    });
    const dailyGrandTotal = rows.reduce((sum, r) => sum + r.rowTotal, 0);

    const backlogByDp: Record<string, number> = {};
    rawBacklogs.forEach((b) => {
      const dpName = String(b.pdf_dp_name || '').trim();
      if (!dpName) return;
      backlogByDp[dpName] =
        (backlogByDp[dpName] || 0) + Math.max(0, Number(b.backlog_quantity) || 0);
    });
    const backlogTotal = dpColumns.reduce((sum, dp) => sum + (backlogByDp[dp] || 0), 0);

    const combinedByDp: Record<string, number> = {};
    dpColumns.forEach((dp) => {
      combinedByDp[dp] = (dailyTotalsByDp[dp] || 0) + (backlogByDp[dp] || 0);
    });
    const combinedGrandTotal = dailyGrandTotal + backlogTotal;

    const peakRow = rows.reduce(
      (best, r) => (r.rowTotal > (best?.rowTotal || 0) ? r : best),
      null as (typeof rows)[number] | null
    );

    return {
      dpColumns,
      allDates,
      rows,
      dailyTotalsByDp,
      dailyGrandTotal,
      backlogByDp,
      backlogTotal,
      combinedByDp,
      combinedGrandTotal,
      peakRow,
    };
  }, [rawTargets, rawBacklogs, dateFilterMode, singleDate, rangeStart, rangeEnd]);

  // ৪. স্টাইলড Excel এক্সপোর্ট
  const handleExportExcel = async () => {
    if (matrix.rows.length === 0) return;
    setExportingExcel(true);
    try {
      const cols: StyledExcelColumn[] = [
        { key: 'date', header: 'Eligible Date', width: 15, align: 'center' },
        { key: 'day', header: 'Day', width: 13, align: 'center' },
        ...matrix.dpColumns.map((dp) => ({
          key: `dp_${dp}`,
          header: dp,
          width: 14,
          align: 'right' as const,
          numFmt: '#,##0',
        })),
        { key: 'total', header: 'Total', width: 15, align: 'right', numFmt: '#,##0' },
      ];

      const firstDataRow = 5;
      const firstDpLtr = colIndexToLetter(3);
      const lastDpLtr = colIndexToLetter(2 + matrix.dpColumns.length);
      const totalLtr = colIndexToLetter(2 + matrix.dpColumns.length + 1);

      const excelRows: Record<string, any>[] = matrix.rows.map((r, idx) => {
        const rNum = firstDataRow + idx;
        const obj: Record<string, any> = {
          date: r.prettyDate,
          day: r.dayName,
        };
        matrix.dpColumns.forEach((dp) => {
          obj[`dp_${dp}`] = r.values[dp] || 0;
        });
        obj.total = { formula: `SUM(${firstDpLtr}${rNum}:${lastDpLtr}${rNum})`, result: r.rowTotal };
        return obj;
      });

      if (dateFilterMode === 'all' && matrix.backlogTotal > 0) {
        const bRowNum = firstDataRow + excelRows.length;
        const bObj: Record<string, any> = {
          date: 'MONTHLY BACKLOG',
          day: 'Pending HHs',
        };
        matrix.dpColumns.forEach((dp) => {
          bObj[`dp_${dp}`] = matrix.backlogByDp[dp] || 0;
        });
        bObj.total = {
          formula: `SUM(${firstDpLtr}${bRowNum}:${lastDpLtr}${bRowNum})`,
          result: matrix.backlogTotal,
        };
        excelRows.push(bObj);
      }

      const lastRow = firstDataRow + excelRows.length - 1;
      const totalsRow: Record<string, any> = {
        date: dateFilterMode === 'all' ? 'GRAND TOTAL' : 'FILTERED TOTAL',
        day: `${matrix.rows.length} Day(s)`,
      };
      matrix.dpColumns.forEach((dp, idx) => {
        const ltr = colIndexToLetter(3 + idx);
        totalsRow[`dp_${dp}`] = { formula: `SUM(${ltr}${firstDataRow}:${ltr}${lastRow})` };
      });
      totalsRow.total = { formula: `SUM(${totalLtr}${firstDataRow}:${totalLtr}${lastRow})` };

      await exportStyledExcelWorkbook(
        `LPG_Refill_Target_${selectedMonth.replace(/\s+/g, '_')}.xlsx`,
        [
          {
            sheetName: selectedMonth || 'LPG Target',
            title: `LPG Refill Daily Target Report — ${selectedMonth}`,
            subtitle: `Filter: ${
              dateFilterMode === 'all'
                ? 'Full Month (Daily + Backlog)'
                : dateFilterMode === 'single'
                ? `Date: ${formatPrettyDate(singleDate)}`
                : `Range: ${rangeStart || '...'} to ${rangeEnd || '...'}`
            }`,
            columns: cols,
            rows: excelRows,
            totalsRow,
          },
        ]
      );
    } finally {
      setExportingExcel(false);
    }
  };

  // ৫. PDF এক্সপোর্ট
  const handleExportPDF = () => {
    if (matrix.rows.length === 0) return;
    const doc = new jsPDF('landscape');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(15, 23, 42);
    doc.text(`LPG Refill Daily Target Report — ${selectedMonth}`, 14, 15);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Days Shown: ${matrix.rows.length} | Daily Total: ${matrix.dailyGrandTotal.toLocaleString()} | Monthly Backlog: ${matrix.backlogTotal.toLocaleString()} | Grand Total: ${matrix.combinedGrandTotal.toLocaleString()}`,
      14,
      21
    );

    const head = ['Eligible Date', 'Day', ...matrix.dpColumns, 'Total'];
    const body: any[] = matrix.rows.map((r) => [
      r.prettyDate,
      r.dayName,
      ...matrix.dpColumns.map((dp) => (r.values[dp] || 0).toLocaleString()),
      r.rowTotal.toLocaleString(),
    ]);

    body.push([
      'DAILY TOTAL',
      `${matrix.rows.length} Days`,
      ...matrix.dpColumns.map((dp) => (matrix.dailyTotalsByDp[dp] || 0).toLocaleString()),
      matrix.dailyGrandTotal.toLocaleString(),
    ]);

    if (dateFilterMode === 'all') {
      body.push([
        'MONTHLY BACKLOG',
        'Pending HHs',
        ...matrix.dpColumns.map((dp) => (matrix.backlogByDp[dp] || 0).toLocaleString()),
        matrix.backlogTotal.toLocaleString(),
      ]);
      body.push([
        'GRAND TOTAL',
        'Daily + Backlog',
        ...matrix.dpColumns.map((dp) => (matrix.combinedByDp[dp] || 0).toLocaleString()),
        matrix.combinedGrandTotal.toLocaleString(),
      ]);
    }

    autoTable(doc, {
      head: [head],
      body,
      startY: 26,
      theme: 'grid',
      styles: { fontSize: 7.5, cellPadding: 2, textColor: [15, 23, 42] },
      headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontStyle: 'bold' },
    });

    doc.save(`LPG_Refill_Target_${selectedMonth.replace(/\s+/g, '_')}.pdf`);
  };

  return (
    <div className="space-y-5">
      {errorMsg && (
        <div className="px-4 py-3 rounded-xl bg-rose-50 border border-rose-300 text-rose-900 text-xs sm:text-sm font-bold flex items-center justify-between gap-2">
          <span>⚠️ {errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg('')}
            className="font-black text-rose-700"
          >
            ✕
          </button>
        </div>
      )}

      {/* Control Bar: Month Selector + Date-Wise Filter + Exports */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-3.5">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 items-end">
          {/* Month Selector */}
          <div className="md:col-span-4 lg:col-span-3">
            <label className="block text-[11px] font-extrabold uppercase tracking-wide text-slate-600 mb-1">
              Select Saved Month
            </label>
            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              disabled={loadingMonths || availableMonths.length === 0}
              className="w-full px-3.5 py-2.5 border-2 border-indigo-300 rounded-xl bg-indigo-50/40 font-black text-sm text-slate-900 outline-none focus:border-indigo-600 cursor-pointer disabled:opacity-50"
            >
              {availableMonths.length === 0 ? (
                <option value="">No Saved Months Found</option>
              ) : (
                availableMonths.map((m) => (
                  <option key={m} value={m}>
                    📅 {m}
                  </option>
                ))
              )}
            </select>
          </div>

          {/* Date-Wise Filter Mode */}
          <div className="md:col-span-5 lg:col-span-4">
            <label className="block text-[11px] font-extrabold uppercase tracking-wide text-slate-600 mb-1">
              Date-Wise Filter Mode
            </label>
            <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100 border border-slate-200">
              {[
                { id: 'all', label: 'Full Month' },
                { id: 'single', label: 'Single Date' },
                { id: 'range', label: 'Date Range' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setDateFilterMode(opt.id as 'all' | 'single' | 'range')}
                  className={`py-2 rounded-lg font-extrabold text-xs transition ${
                    dateFilterMode === opt.id
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'text-slate-700 hover:bg-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Dynamic Date Picker Inputs */}
          <div className="md:col-span-3 lg:col-span-3">
            {dateFilterMode === 'single' && (
              <div>
                <label className="block text-[11px] font-extrabold uppercase tracking-wide text-slate-600 mb-1">
                  Pick Eligible Date
                </label>
                <select
                  value={singleDate}
                  onChange={(e) => setSingleDate(e.target.value)}
                  className="w-full px-3 py-2.5 border-2 border-amber-300 rounded-xl bg-amber-50/50 font-bold text-xs text-slate-900 outline-none focus:border-amber-500"
                >
                  <option value="">-- All Dates ({matrix.allDates.length}) --</option>
                  {matrix.allDates.map((d) => (
                    <option key={d} value={d}>
                      {formatPrettyDate(d)} ({getDayName(d)})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {dateFilterMode === 'range' && (
              <div className="grid grid-cols-2 gap-1.5">
                <div>
                  <label className="block text-[10px] font-extrabold uppercase text-slate-500 mb-1">
                    From
                  </label>
                  <input
                    type="date"
                    value={rangeStart}
                    onChange={(e) => setRangeStart(e.target.value)}
                    className="w-full px-2 py-2 border-2 border-amber-300 rounded-xl bg-amber-50/40 text-xs font-bold text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-extrabold uppercase text-slate-500 mb-1">
                    To
                  </label>
                  <input
                    type="date"
                    value={rangeEnd}
                    onChange={(e) => setRangeEnd(e.target.value)}
                    className="w-full px-2 py-2 border-2 border-amber-300 rounded-xl bg-amber-50/40 text-xs font-bold text-slate-900"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Export Buttons */}
          <div className="md:col-span-12 lg:col-span-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={handleExportExcel}
              disabled={matrix.rows.length === 0 || exportingExcel}
              className="flex-1 lg:flex-none px-3.5 py-2.5 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100 text-xs font-extrabold disabled:opacity-40 transition"
            >
              {exportingExcel ? 'Exporting...' : '⬇ Excel'}
            </button>
            <button
              type="button"
              onClick={handleExportPDF}
              disabled={matrix.rows.length === 0}
              className="flex-1 lg:flex-none px-3.5 py-2.5 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 text-xs font-extrabold disabled:opacity-40 transition"
            >
              ⬇ PDF
            </button>
          </div>
        </div>
      </div>

      {/* Sporty Summary KPI Strip */}
      {selectedMonth && matrix.rows.length > 0 && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="rounded-2xl bg-gradient-to-br from-slate-900 via-indigo-950 to-indigo-900 text-white p-4 shadow-md border border-indigo-800">
            <span className="text-[10px] font-black uppercase tracking-wider text-indigo-300">
              {dateFilterMode === 'all' ? 'Daily Target Total' : 'Filtered Target Total'}
            </span>
            <p className="text-2xl sm:text-3xl font-black tabular-nums mt-1">
              {matrix.dailyGrandTotal.toLocaleString()}
            </p>
            <p className="text-[11px] font-semibold text-indigo-200 mt-1">
              Across {matrix.rows.length} eligible day{matrix.rows.length === 1 ? '' : 's'}
            </p>
          </div>

          <div className="rounded-2xl bg-gradient-to-br from-amber-50 to-orange-50 p-4 shadow-sm border-2 border-amber-200">
            <span className="text-[10px] font-black uppercase tracking-wider text-amber-800">
              Monthly Backlog (#of HHs)
            </span>
            <p className="text-2xl sm:text-3xl font-black tabular-nums text-amber-950 mt-1">
              {matrix.backlogTotal.toLocaleString()}
            </p>
            <p className="text-[11px] font-semibold text-amber-700 mt-1">
              Pending HHs before begin date
            </p>
          </div>

          <div className="rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-700 text-white p-4 shadow-md border border-emerald-500">
            <span className="text-[10px] font-black uppercase tracking-wider text-emerald-100">
              Grand Monthly Target
            </span>
            <p className="text-2xl sm:text-3xl font-black tabular-nums mt-1">
              {matrix.combinedGrandTotal.toLocaleString()}
            </p>
            <p className="text-[11px] font-semibold text-emerald-100 mt-1">
              Daily Target + Monthly Backlog
            </p>
          </div>

          <div className="rounded-2xl bg-white p-4 shadow-sm border-2 border-sky-200">
            <span className="text-[10px] font-black uppercase tracking-wider text-sky-700">
              Peak Distribution Day
            </span>
            <p className="text-2xl sm:text-3xl font-black tabular-nums text-slate-900 mt-1">
              {matrix.peakRow ? matrix.peakRow.rowTotal.toLocaleString() : '0'}
            </p>
            <p className="text-[11px] font-bold text-sky-800 mt-1 truncate">
              {matrix.peakRow
                ? `${matrix.peakRow.prettyDate} (${matrix.peakRow.dayName})`
                : 'No data'}
            </p>
          </div>
        </div>
      )}

      {/* Interactive Sporty PDF-Style Matrix Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 bg-gradient-to-r from-slate-950 via-slate-900 to-indigo-950 text-white flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm sm:text-base font-black tracking-wide">
              LPG Refill Daily Target Report {selectedMonth ? `— ${selectedMonth}` : ''}
            </h2>
            <p className="text-[11px] text-slate-300 font-semibold mt-0.5">
              Projected number of HHs by DP and eligible date (with Day Name &amp; Monthly Backlog)
            </p>
          </div>
          <span className="text-[11px] font-mono font-bold px-3 py-1 rounded-lg bg-white/10 border border-white/15 text-emerald-300">
            {matrix.dpColumns.length} DPs • {matrix.rows.length} Date(s)
          </span>
        </div>

        {loadingMonths || loadingData ? (
          <div className="p-12 text-center text-xs font-bold text-slate-500">
            Loading saved LPG refill targets from secure API...
          </div>
        ) : availableMonths.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <p className="text-base font-black text-slate-700">No LPG Target Data Saved Yet</p>
            <p className="text-xs text-slate-500">
              Switch to Tab 1 (&ldquo;Upload &amp; Confirm Target&rdquo;) to upload a LPG
              Refill Target PDF.
            </p>
          </div>
        ) : matrix.rows.length === 0 ? (
          <div className="p-12 text-center space-y-1.5">
            <p className="text-sm font-black text-slate-700">
              No target records match the selected date filter
            </p>
            <button
              type="button"
              onClick={() => {
                setDateFilterMode('all');
                setSingleDate('');
                setRangeStart('');
                setRangeEnd('');
              }}
              className="text-xs font-bold text-indigo-600 hover:underline"
            >
              Reset to Full Month
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="bg-slate-100 border-b-2 border-slate-300 text-[10px] font-black uppercase text-slate-700">
                  <th className="px-3.5 py-3 border-r border-slate-200 whitespace-nowrap sticky left-0 bg-slate-100 z-10 min-w-[115px]">
                    Eligible Date
                  </th>
                  <th className="px-3 py-3 text-center border-r border-slate-200 whitespace-nowrap sticky left-[115px] bg-slate-100 z-10 min-w-[105px]">
                    Day
                  </th>
                  {matrix.dpColumns.map((dp) => (
                    <th
                      key={dp}
                      className="px-3 py-3 text-right border-r border-slate-200 whitespace-nowrap text-indigo-950 bg-indigo-50/50"
                    >
                      {dp}
                    </th>
                  ))}
                  <th className="px-4 py-3 text-right whitespace-nowrap bg-slate-900 text-emerald-300">
                    Total
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 bg-white">
                {matrix.rows.map((r, idx) => {
                  const isPeak = matrix.peakRow?.isoDate === r.isoDate && matrix.rows.length > 1;
                  return (
                    <tr
                      key={r.isoDate}
                      className={`transition-colors ${
                        isPeak
                          ? 'bg-amber-50/60 hover:bg-amber-50'
                          : idx % 2 === 1
                          ? 'bg-slate-50/60 hover:bg-indigo-50/30'
                          : 'hover:bg-indigo-50/30'
                      }`}
                    >
                      <td className="px-3.5 py-2.5 font-extrabold text-slate-900 border-r border-slate-200 whitespace-nowrap sticky left-0 bg-inherit z-10">
                        {r.prettyDate}
                        {isPeak && (
                          <span className="ml-1.5 text-[8.5px] font-black px-1.5 py-0.5 rounded bg-amber-500 text-white uppercase">
                            Peak
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-center border-r border-slate-200 whitespace-nowrap sticky left-[115px] bg-inherit z-10">
                        <span
                          className={`inline-block text-[10px] font-extrabold px-2 py-0.5 rounded-full border ${getDayBadgeStyle(
                            r.dayName
                          )}`}
                        >
                          {r.dayName}
                        </span>
                      </td>
                      {matrix.dpColumns.map((dp) => {
                        const val = r.values[dp] || 0;
                        return (
                          <td
                            key={dp}
                            className={`px-3 py-2.5 text-right border-r border-slate-200 tabular-nums whitespace-nowrap ${
                              val > 0 ? 'font-bold text-slate-800' : 'text-slate-300'
                            }`}
                          >
                            {val > 0 ? val.toLocaleString() : '-'}
                          </td>
                        );
                      })}
                      <td className="px-4 py-2.5 text-right font-black text-indigo-950 bg-indigo-50/70 tabular-nums whitespace-nowrap">
                        {r.rowTotal.toLocaleString()}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                {/* Daily Target Total Row */}
                <tr className="bg-slate-800 text-white font-black text-xs border-t-2 border-slate-900">
                  <td className="px-3.5 py-3 uppercase border-r border-slate-700 whitespace-nowrap sticky left-0 bg-slate-800 z-10">
                    {dateFilterMode === 'all' ? 'Daily Total' : 'Filtered Total'}
                  </td>
                  <td className="px-3 py-3 text-center text-[10px] text-slate-300 border-r border-slate-700 sticky left-[115px] bg-slate-800 z-10">
                    {matrix.rows.length} Day{matrix.rows.length === 1 ? '' : 's'}
                  </td>
                  {matrix.dpColumns.map((dp) => (
                    <td
                      key={dp}
                      className="px-3 py-3 text-right border-r border-slate-700 tabular-nums text-sky-200 whitespace-nowrap"
                    >
                      {(matrix.dailyTotalsByDp[dp] || 0).toLocaleString()}
                    </td>
                  ))}
                  <td className="px-4 py-3 text-right tabular-nums text-emerald-300 text-sm whitespace-nowrap">
                    {matrix.dailyGrandTotal.toLocaleString()}
                  </td>
                </tr>

                {/* Monthly Backlog & Grand Total Rows */}
                {dateFilterMode === 'all' && (
                  <>
                    <tr className="bg-amber-50 text-amber-950 font-black text-xs border-t border-amber-300">
                      <td className="px-3.5 py-3 uppercase border-r border-amber-200 whitespace-nowrap sticky left-0 bg-amber-50 z-10">
                        Monthly Backlog
                      </td>
                      <td className="px-3 py-3 text-center text-[10px] font-bold text-amber-800 border-r border-amber-200 sticky left-[115px] bg-amber-50 z-10">
                        #of Pending HHs
                      </td>
                      {matrix.dpColumns.map((dp) => (
                        <td
                          key={dp}
                          className="px-3 py-3 text-right border-r border-amber-200 tabular-nums whitespace-nowrap"
                        >
                          {(matrix.backlogByDp[dp] || 0).toLocaleString()}
                        </td>
                      ))}
                      <td className="px-4 py-3 text-right tabular-nums bg-amber-200/70 text-amber-950 text-sm whitespace-nowrap">
                        {matrix.backlogTotal.toLocaleString()}
                      </td>
                    </tr>

                    <tr className="bg-gradient-to-r from-emerald-700 via-teal-700 to-emerald-800 text-white font-black text-xs border-t-2 border-emerald-900">
                      <td className="px-3.5 py-3.5 uppercase tracking-wide border-r border-emerald-600/60 whitespace-nowrap sticky left-0 bg-emerald-800 z-10">
                        Grand Total
                      </td>
                      <td className="px-3 py-3.5 text-center text-[10px] text-emerald-100 border-r border-emerald-600/60 sticky left-[115px] bg-emerald-800 z-10">
                        Daily + Backlog
                      </td>
                      {matrix.dpColumns.map((dp) => (
                        <td
                          key={dp}
                          className="px-3 py-3.5 text-right border-r border-emerald-600/60 tabular-nums whitespace-nowrap"
                        >
                          {(matrix.combinedByDp[dp] || 0).toLocaleString()}
                        </td>
                      ))}
                      <td className="px-4 py-3.5 text-right tabular-nums text-amber-300 text-base whitespace-nowrap">
                        {matrix.combinedGrandTotal.toLocaleString()}
                      </td>
                    </tr>
                  </>
                )}
              </tfoot>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}