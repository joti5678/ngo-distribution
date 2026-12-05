'use client';

import React, { useState } from 'react';

export interface DailyReportEntry {
  dp_id: string;
  dp_name: string;
  distribution_date: string;
  product_id: string;
  product_name: string;
  product_code: string;
  product_sort_order?: number;
  unit_type: string;
  stream: 'LPG' | 'NFI';
  manifest_id: string | null;
  manifest_title: string;
  quantity: number;
  total_hh: number;
}

export interface ManifestTargetMeta {
  id: string;
  title: string;
  dp_id: string;
  dp_name: string;
  stream: 'LPG' | 'NFI';
  type_name: string;
  range_target: number;
  distributed_in_range: number;
  remaining_in_range: number;
  dist_progress_pct: number;
  gdt_progress_pct: number;
  target_source_used?: string;
}

export interface DailyMatrixRow {
  sl: number;
  product_id: string;
  product_name: string;
  product_code: string;
  unit_type: string;
  stream: 'LPG' | 'NFI';
  byDate: Record<string, number>;
  total: number;
  reference_manifests: string;
}

export interface DailyMatrixResult {
  dates: string[];
  rows: DailyMatrixRow[];
  colTotals: Record<string, number>;
  grandTotal: number;
}

export interface ManifestProductMatrixGroup {
  key: string;
  manifest_id: string | null;
  manifest_title: string;
  dp_name: string;
  stream: 'LPG' | 'NFI';
  type_name: string;
  range_target: number;
  distributed_in_range: number;
  remaining_in_range: number;
  dist_progress_pct: number;
  gdt_progress_pct: number;
  is_shared_secondary: boolean;
  dates: string[];
  rows: DailyMatrixRow[];
  colTotals: Record<string, number>;
  grandTotal: number;
}

export function formatCompactColDate(iso: string): string {
  const [y, m, d] = String(iso || '').split('-').map(Number);
  if (!y || !m || !d) return iso;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    timeZone: 'UTC',
  });
}

export function buildAllDatesInRange(
  startDate: string,
  endDate: string,
  maxDays = 62
): string[] {
  const [sy, sm, sd] = startDate.split('-').map(Number);
  const [ey, em, ed] = endDate.split('-').map(Number);
  if (!sy || !sm || !sd || !ey || !em || !ed) return [];

  const cur = new Date(Date.UTC(sy, sm - 1, sd));
  const end = new Date(Date.UTC(ey, em - 1, ed));
  const out: string[] = [];

  while (cur.getTime() <= end.getTime() && out.length < maxDays) {
    const yyyy = cur.getUTCFullYear();
    const mm = String(cur.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(cur.getUTCDate()).padStart(2, '0');
    out.push(`${yyyy}-${mm}-${dd}`);
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return out;
}

function compareCatalogOrder(
  a: { product_sort_order: number; product_name: string },
  b: { product_sort_order: number; product_name: string }
): number {
  const seqA = Number(a.product_sort_order) || 0;
  const seqB = Number(b.product_sort_order) || 0;
  if (seqA !== seqB) {
    if (seqA <= 0) return 1;
    if (seqB <= 0) return -1;
    return seqA - seqB;
  }
  return a.product_name.localeCompare(b.product_name);
}

export function buildDailyReportMatrix(params: {
  entries: DailyReportEntry[];
  selectedDpId: string;
  streamFilter: 'ALL' | 'LPG' | 'NFI';
  searchText: string;
  reportMetric: 'qty' | 'hh';
  showZeroDates: boolean;
  startDate: string;
  endDate: string;
}): DailyMatrixResult {
  const {
    entries,
    selectedDpId,
    streamFilter,
    searchText,
    reportMetric,
    showZeroDates,
    startDate,
    endDate,
  } = params;
  const q = searchText.trim().toLowerCase();

  const scoped = entries.filter((e) => {
    if (selectedDpId && selectedDpId !== 'ALL' && e.dp_id !== selectedDpId) return false;
    if (streamFilter !== 'ALL' && e.stream !== streamFilter) return false;
    if (q) {
      const hit =
        e.product_name.toLowerCase().includes(q) ||
        e.product_code.toLowerCase().includes(q) ||
        e.manifest_title.toLowerCase().includes(q) ||
        e.dp_name.toLowerCase().includes(q);
      if (!hit) return false;
    }
    return true;
  });

  const activeDateSet = new Set<string>();
  const prodMap = new Map<
    string,
    {
      product_id: string;
      product_name: string;
      product_code: string;
      product_sort_order: number;
      unit_type: string;
      stream: 'LPG' | 'NFI';
      byDate: Record<string, number>;
      total: number;
      manifestNames: Set<string>;
    }
  >();

  for (const entry of scoped) {
    const val = reportMetric === 'hh' ? entry.total_hh : entry.quantity;
    if (val <= 0) continue;

    activeDateSet.add(entry.distribution_date);
    let row = prodMap.get(entry.product_id);
    if (!row) {
      row = {
        product_id: entry.product_id,
        product_name: entry.product_name,
        product_code: entry.product_code,
        product_sort_order: Number(entry.product_sort_order) || 0,
        unit_type: entry.unit_type,
        stream: entry.stream,
        byDate: {},
        total: 0,
        manifestNames: new Set<string>(),
      };
      prodMap.set(entry.product_id, row);
    }
    row.byDate[entry.distribution_date] = (row.byDate[entry.distribution_date] || 0) + val;
    row.total += val;
    if (entry.manifest_title) row.manifestNames.add(entry.manifest_title);
  }

  const dates = showZeroDates
    ? buildAllDatesInRange(startDate, endDate, 62)
    : Array.from(activeDateSet).sort((a, b) => a.localeCompare(b));

  const rows: DailyMatrixRow[] = Array.from(prodMap.values())
    .sort(compareCatalogOrder)
    .map((r, idx) => ({
      sl: idx + 1,
      product_id: r.product_id,
      product_name: r.product_name,
      product_code: r.product_code || '-',
      unit_type: r.unit_type,
      stream: r.stream,
      byDate: r.byDate,
      total: r.total,
      reference_manifests: Array.from(r.manifestNames).join(', '),
    }));

  const colTotals: Record<string, number> = {};
  let grandTotal = 0;
  for (const d of dates) colTotals[d] = 0;
  for (const r of rows) {
    grandTotal += r.total;
    for (const d of dates) {
      colTotals[d] = (colTotals[d] || 0) + (r.byDate[d] || 0);
    }
  }

  return { dates, rows, colTotals, grandTotal };
}

export function buildManifestProductMatrices(params: {
  entries: DailyReportEntry[];
  manifests: ManifestTargetMeta[];
  selectedDpId: string;
  streamFilter: 'ALL' | 'LPG' | 'NFI';
  typeFilter: string;
  searchText: string;
  reportMetric: 'qty' | 'hh';
  showZeroDates: boolean;
  startDate: string;
  endDate: string;
}): ManifestProductMatrixGroup[] {
  const {
    entries,
    manifests,
    selectedDpId,
    streamFilter,
    typeFilter,
    searchText,
    reportMetric,
    showZeroDates,
    startDate,
    endDate,
  } = params;
  const q = searchText.trim().toLowerCase();

  const manifestMetaById = new Map<string, ManifestTargetMeta>();
  const manifestOrderIndex = new Map<string, number>();
  manifests.forEach((m, idx) => {
    manifestMetaById.set(m.id, m);
    manifestOrderIndex.set(m.id, idx);
  });

  const scoped = entries.filter((e) => {
    if (selectedDpId && selectedDpId !== 'ALL' && e.dp_id !== selectedDpId) return false;
    if (streamFilter !== 'ALL' && e.stream !== streamFilter) return false;
    const meta = e.manifest_id ? manifestMetaById.get(e.manifest_id) : undefined;
    if (typeFilter !== 'ALL' && (meta?.type_name || 'Uncategorized') !== typeFilter) return false;
    if (q) {
      const hit =
        e.manifest_title.toLowerCase().includes(q) ||
        e.product_name.toLowerCase().includes(q) ||
        e.product_code.toLowerCase().includes(q) ||
        e.dp_name.toLowerCase().includes(q) ||
        (meta?.type_name || '').toLowerCase().includes(q);
      if (!hit) return false;
    }
    return true;
  });

  const groupMap = new Map<string, DailyReportEntry[]>();
  for (const entry of scoped) {
    const val = reportMetric === 'hh' ? entry.total_hh : entry.quantity;
    if (val <= 0) continue;
    const key = entry.manifest_id || `unlinked::${entry.dp_id}::${entry.manifest_title}`;
    const list = groupMap.get(key) || [];
    list.push(entry);
    groupMap.set(key, list);
  }

  const allDatesInRange = showZeroDates ? buildAllDatesInRange(startDate, endDate, 62) : [];

  const groups: ManifestProductMatrixGroup[] = [];

  for (const [key, list] of groupMap.entries()) {
    const first = list[0];
    const meta = first.manifest_id ? manifestMetaById.get(first.manifest_id) : undefined;

    const activeDateSet = new Set<string>();
    const prodMap = new Map<
      string,
      {
        product_id: string;
        product_name: string;
        product_code: string;
        product_sort_order: number;
        unit_type: string;
        stream: 'LPG' | 'NFI';
        byDate: Record<string, number>;
        total: number;
      }
    >();

    for (const entry of list) {
      const val = reportMetric === 'hh' ? entry.total_hh : entry.quantity;
      if (val <= 0) continue;
      activeDateSet.add(entry.distribution_date);

      let row = prodMap.get(entry.product_id);
      if (!row) {
        row = {
          product_id: entry.product_id,
          product_name: entry.product_name,
          product_code: entry.product_code,
          product_sort_order: Number(entry.product_sort_order) || 0,
          unit_type: entry.unit_type,
          stream: entry.stream,
          byDate: {},
          total: 0,
        };
        prodMap.set(entry.product_id, row);
      }
      row.byDate[entry.distribution_date] = (row.byDate[entry.distribution_date] || 0) + val;
      row.total += val;
    }

    const dates = showZeroDates
      ? allDatesInRange
      : Array.from(activeDateSet).sort((a, b) => a.localeCompare(b));

    const rows: DailyMatrixRow[] = Array.from(prodMap.values())
      .sort(compareCatalogOrder)
      .map((r, idx) => ({
        sl: idx + 1,
        product_id: r.product_id,
        product_name: r.product_name,
        product_code: r.product_code || '-',
        unit_type: r.unit_type,
        stream: r.stream,
        byDate: r.byDate,
        total: r.total,
        reference_manifests: meta?.title || first.manifest_title,
      }));

    const colTotals: Record<string, number> = {};
    let grandTotal = 0;
    for (const d of dates) colTotals[d] = 0;
    for (const r of rows) {
      grandTotal += r.total;
      for (const d of dates) {
        colTotals[d] = (colTotals[d] || 0) + (r.byDate[d] || 0);
      }
    }

    groups.push({
      key,
      manifest_id: first.manifest_id,
      manifest_title: meta?.title || first.manifest_title,
      dp_name: meta?.dp_name || first.dp_name,
      stream: meta?.stream || first.stream,
      type_name: meta?.type_name || 'General',
      range_target: meta?.range_target || 0,
      distributed_in_range: meta?.distributed_in_range || 0,
      remaining_in_range: meta?.remaining_in_range || 0,
      dist_progress_pct: meta?.dist_progress_pct || 0,
      gdt_progress_pct: meta?.gdt_progress_pct || 0,
      is_shared_secondary: meta?.target_source_used === 'lpg_monthly_shared_secondary',
      dates,
      rows,
      colTotals,
      grandTotal,
    });
  }

  // Sort manifests according to dashboard sequence
  groups.sort((a, b) => {
    const idxA = a.manifest_id ? manifestOrderIndex.get(a.manifest_id) ?? 9999 : 9999;
    const idxB = b.manifest_id ? manifestOrderIndex.get(b.manifest_id) ?? 9999 : 9999;
    if (idxA !== idxB) return idxA - idxB;
    return a.manifest_title.localeCompare(b.manifest_title);
  });

  return groups;
}

// ============================================================================
// COMPONENT 1: TAB 1 — DAILY DISTRIBUTION REPORT MATRIX
// ============================================================================
interface DailyDistributionReportTabProps {
  matrix: DailyMatrixResult;
  loading: boolean;
  selectedDpLabel: string;
  dateRangeLabel: string;
  reportMetric: 'qty' | 'hh';
  showZeroDates: boolean;
  onChangeMetric: (m: 'qty' | 'hh') => void;
  onToggleShowZeroDates: (v: boolean) => void;
}

export function DailyDistributionReportTab({
  matrix,
  loading,
  selectedDpLabel,
  dateRangeLabel,
  reportMetric,
  showZeroDates,
  onChangeMetric,
  onToggleShowZeroDates,
}: DailyDistributionReportTabProps) {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
      <div className="px-4 sm:px-5 py-3.5 bg-gradient-to-r from-slate-900 via-emerald-950 to-teal-900 text-white flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm sm:text-base font-black tracking-wide">
            Daily Distribution Report — At a Glance
          </h2>
          <p className="text-[11px] text-emerald-200 font-semibold mt-0.5">
            {selectedDpLabel} • {dateRangeLabel} • {matrix.rows.length} Product(s) across{' '}
            {matrix.dates.length} Date(s)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <div className="inline-flex rounded-lg bg-white/10 p-0.5 border border-white/20">
            <button
              type="button"
              onClick={() => onChangeMetric('qty')}
              className={`px-3 py-1 rounded-md font-extrabold transition ${
                reportMetric === 'qty'
                  ? 'bg-emerald-500 text-white shadow-xs'
                  : 'text-slate-200 hover:bg-white/10'
              }`}
            >
              Dist. Qty
            </button>
            <button
              type="button"
              onClick={() => onChangeMetric('hh')}
              className={`px-3 py-1 rounded-md font-extrabold transition ${
                reportMetric === 'hh'
                  ? 'bg-indigo-500 text-white shadow-xs'
                  : 'text-slate-200 hover:bg-white/10'
              }`}
            >
              Total HH
            </button>
          </div>

          <label className="flex items-center gap-1.5 font-bold text-slate-100 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={showZeroDates}
              onChange={(e) => onToggleShowZeroDates(e.target.checked)}
            />
            Show All Dates in Range
          </label>
        </div>
      </div>

      {loading ? (
        <div className="p-12 text-center text-xs font-bold text-slate-500">
          Loading daily distribution report...
        </div>
      ) : matrix.rows.length === 0 ? (
        <div className="p-12 text-center space-y-1.5">
          <p className="text-sm font-black text-slate-700">
            No submitted distribution reports found for {dateRangeLabel}
          </p>
          <p className="text-xs text-slate-500">
            Select a different date range or assigned DP above to check submitted reports.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="bg-slate-100 border-b-2 border-slate-300 text-[10px] font-black uppercase text-slate-700">
                <th className="px-3 py-3 text-center border-r border-slate-200 w-12 sticky left-0 bg-slate-100 z-10">
                  SL
                </th>
                <th className="px-3.5 py-3 border-r border-slate-200 min-w-[210px] sticky left-12 bg-slate-100 z-10">
                  Product Name
                </th>
                <th className="px-3 py-3 text-center border-r border-slate-200 whitespace-nowrap">
                  Product Code
                </th>
                {matrix.dates.map((iso) => (
                  <th
                    key={iso}
                    className="px-2.5 py-3 text-right border-r border-slate-200 whitespace-nowrap bg-emerald-50/70 text-emerald-950"
                  >
                    {formatCompactColDate(iso)}
                  </th>
                ))}
                <th className="px-3.5 py-3 text-right border-r border-slate-200 whitespace-nowrap bg-indigo-100/80 text-indigo-950">
                  Total ({reportMetric === 'hh' ? 'HH' : 'Qty'})
                </th>
                <th className="px-3.5 py-3 min-w-[260px]">Reference Manifest Names</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 bg-white">
              {matrix.rows.map((r, idx) => (
                <tr
                  key={r.product_id}
                  className={
                    idx % 2 === 1
                      ? 'bg-slate-50/60 hover:bg-emerald-50/30'
                      : 'hover:bg-emerald-50/30'
                  }
                >
                  <td className="px-3 py-2.5 text-center font-black text-slate-500 border-r border-slate-200 sticky left-0 bg-inherit z-10">
                    {r.sl}
                  </td>
                  <td className="px-3.5 py-2.5 font-extrabold text-slate-900 border-r border-slate-200 sticky left-12 bg-inherit z-10">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`text-[8.5px] font-black px-1.5 py-0.5 rounded text-white shrink-0 ${
                          r.stream === 'LPG' ? 'bg-indigo-600' : 'bg-emerald-600'
                        }`}
                      >
                        {r.stream}
                      </span>
                      <span className="leading-snug">{r.product_name}</span>
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-center font-mono font-bold text-slate-600 border-r border-slate-200 whitespace-nowrap">
                    {r.product_code}
                  </td>
                  {matrix.dates.map((iso) => {
                    const v = r.byDate[iso] || 0;
                    return (
                      <td
                        key={iso}
                        className={`px-2.5 py-2.5 text-right border-r border-slate-200 tabular-nums whitespace-nowrap ${
                          v > 0
                            ? 'font-black text-emerald-800 bg-emerald-50/30'
                            : 'text-slate-300 font-semibold'
                        }`}
                      >
                        {v > 0 ? v.toLocaleString() : '-'}
                      </td>
                    );
                  })}
                  <td className="px-3.5 py-2.5 text-right font-black text-indigo-900 bg-indigo-50/60 border-r border-slate-200 tabular-nums whitespace-nowrap">
                    {r.total.toLocaleString()}
                  </td>
                  <td className="px-3.5 py-2.5 text-[11px] font-semibold text-slate-700 leading-relaxed [overflow-wrap:anywhere]">
                    {r.reference_manifests || '-'}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-slate-900 text-white font-black text-xs border-t-2 border-slate-950">
                <td className="px-3 py-3 text-center border-r border-slate-700 sticky left-0 bg-slate-900 z-10" />
                <td className="px-3.5 py-3 uppercase tracking-wide border-r border-slate-700 sticky left-12 bg-slate-900 z-10">
                  Grand Total
                </td>
                <td className="px-3 py-3 text-center text-[10px] text-slate-300 border-r border-slate-700">
                  {matrix.rows.length} Item(s)
                </td>
                {matrix.dates.map((iso) => (
                  <td
                    key={iso}
                    className="px-2.5 py-3 text-right border-r border-slate-700 tabular-nums text-emerald-300 whitespace-nowrap"
                  >
                    {(matrix.colTotals[iso] || 0).toLocaleString()}
                  </td>
                ))}
                <td className="px-3.5 py-3 text-right border-r border-slate-700 tabular-nums text-amber-300 whitespace-nowrap text-sm">
                  {matrix.grandTotal.toLocaleString()}
                </td>
                <td className="px-3.5 py-3 text-[10px] text-slate-300">{dateRangeLabel}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// COMPONENT 2: TAB 4 — MANIFEST-WISE PRODUCT DISTRIBUTION REPORT (FOLDABLE)
// ============================================================================
interface ManifestProductReportTabProps {
  groups: ManifestProductMatrixGroup[];
  loading: boolean;
  selectedDpLabel: string;
  dateRangeLabel: string;
  reportMetric: 'qty' | 'hh';
  showZeroDates: boolean;
  onChangeMetric: (m: 'qty' | 'hh') => void;
  onToggleShowZeroDates: (v: boolean) => void;
}

export function ManifestProductReportTab({
  groups,
  loading,
  selectedDpLabel,
  dateRangeLabel,
  reportMetric,
  showZeroDates,
  onChangeMetric,
  onToggleShowZeroDates,
}: ManifestProductReportTabProps) {
  const [collapsedMap, setCollapsedMap] = useState<Record<string, boolean>>({});

  const allCollapsed =
    groups.length > 0 && groups.every((g) => Boolean(collapsedMap[g.key]));

  const handleToggleAll = () => {
    if (allCollapsed) {
      setCollapsedMap({});
    } else {
      const next: Record<string, boolean> = {};
      groups.forEach((g) => {
        next[g.key] = true;
      });
      setCollapsedMap(next);
    }
  };

  return (
    <div className="space-y-4">
      {/* Control Header */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-black uppercase tracking-wide text-slate-900">
            Manifest-Wise Product Distribution Report ({groups.length})
          </h2>
          <p className="text-[11px] text-slate-500 font-semibold mt-0.5">
            {selectedDpLabel} • {dateRangeLabel} • Products ordered by catalog sequence
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <div className="inline-flex rounded-lg bg-slate-100 p-0.5 border border-slate-200">
            <button
              type="button"
              onClick={() => onChangeMetric('qty')}
              className={`px-3 py-1 rounded-md font-extrabold transition ${
                reportMetric === 'qty'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-700 hover:bg-white'
              }`}
            >
              Dist. Qty
            </button>
            <button
              type="button"
              onClick={() => onChangeMetric('hh')}
              className={`px-3 py-1 rounded-md font-extrabold transition ${
                reportMetric === 'hh'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-700 hover:bg-white'
              }`}
            >
              Total HH
            </button>
          </div>

          <label className="flex items-center gap-1.5 font-bold text-slate-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={showZeroDates}
              onChange={(e) => onToggleShowZeroDates(e.target.checked)}
            />
            Show All Dates
          </label>

          {groups.length > 0 && (
            <button
              type="button"
              onClick={handleToggleAll}
              className="text-xs font-extrabold px-3 py-1.5 rounded-lg bg-slate-900 text-white hover:bg-slate-800 transition-colors"
            >
              {allCollapsed ? '▼ Expand All Manifests' : '▲ Collapse All Manifests'}
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-xs font-bold text-slate-500">
          Loading manifest-wise product distribution reports...
        </div>
      ) : groups.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center space-y-1.5">
          <p className="text-sm font-black text-slate-700">
            No manifest-wise product distributions found for {dateRangeLabel}
          </p>
          <p className="text-xs text-slate-500">
            Try choosing a wider date range or another assigned DP above.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {groups.map((grp) => {
            const isCollapsed = Boolean(collapsedMap[grp.key]);
            const isLpg = grp.stream === 'LPG';

            return (
              <div
                key={grp.key}
                className="rounded-2xl overflow-hidden shadow-md border border-slate-200 bg-white"
              >
                {/* Interactive Dark Gradient Collapsible Manifest Header Bar with Target Achievement */}
                <button
                  type="button"
                  onClick={() =>
                    setCollapsedMap((prev) => ({
                      ...prev,
                      [grp.key]: !prev[grp.key],
                    }))
                  }
                  className={`w-full px-4 sm:px-5 py-3.5 text-white flex flex-wrap items-center justify-between gap-3 text-left transition cursor-pointer ${
                    isLpg
                      ? 'bg-gradient-to-r from-slate-950 via-indigo-950 to-indigo-800 hover:brightness-110'
                      : 'bg-gradient-to-r from-slate-950 via-emerald-950 to-teal-800 hover:brightness-110'
                  }`}
                >
                  {/* Left: Stream, Manifest Title, Type, DP */}
                  <div className="flex flex-col gap-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full tracking-wider shrink-0 ${
                          isLpg ? 'bg-indigo-500 text-white' : 'bg-emerald-500 text-white'
                        }`}
                      >
                        {grp.stream}
                      </span>
                      <span className="text-sm sm:text-base font-black tracking-tight text-white [overflow-wrap:anywhere]">
                        {grp.manifest_title}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-200 font-semibold">
                      <span className="px-2 py-0.5 rounded bg-white/10 border border-white/10">
                        {grp.type_name}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-white/10 border border-white/10">
                        📍 {grp.dp_name}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-white/10 border border-white/10">
                        {grp.rows.length} Product{grp.rows.length === 1 ? '' : 's'}
                      </span>
                    </div>
                  </div>

                  {/* Right: Distribution Target Achievement Pills + Fold Chevron */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {grp.is_shared_secondary ? (
                      <span className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-black/35 text-slate-200 border border-white/10">
                        Target: Shared • Dist: {grp.distributed_in_range.toLocaleString()}
                      </span>
                    ) : (
                      <>
                        <span className="text-[11px] font-mono font-bold px-2.5 py-1 rounded-lg bg-black/35 text-sky-200 border border-white/10">
                          Target: {grp.range_target.toLocaleString()}
                        </span>
                        <span className="text-[11px] font-mono font-bold px-2.5 py-1 rounded-lg bg-black/35 text-emerald-300 border border-white/10">
                          Achieved: {grp.distributed_in_range.toLocaleString()} (
                          {grp.dist_progress_pct}%)
                        </span>
                        <span className="hidden md:inline-block text-[11px] font-mono font-bold px-2.5 py-1 rounded-lg bg-black/35 text-violet-200 border border-white/10">
                          Rem: {grp.remaining_in_range.toLocaleString()}
                        </span>
                      </>
                    )}

                    <span className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1 rounded-lg bg-white/15 border border-white/20 text-white">
                      <span>{isCollapsed ? 'Expand' : 'Fold'}</span>
                      <svg
                        className={`w-3.5 h-3.5 transition-transform duration-200 ${
                          isCollapsed ? '' : 'rotate-180'
                        }`}
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2.5}
                          d="M19 9l-7 7-7-7"
                        />
                      </svg>
                    </span>
                  </div>
                </button>

                {/* Thin Achievement Progress Strip under Dark Header */}
                {!grp.is_shared_secondary && (
                  <div className="w-full h-1.5 bg-slate-200 overflow-hidden">
                    <div
                      className={`h-full transition-all duration-500 ${
                        isLpg
                          ? 'bg-gradient-to-r from-indigo-500 to-sky-400'
                          : 'bg-gradient-to-r from-emerald-500 to-teal-400'
                      }`}
                      style={{ width: `${grp.dist_progress_pct}%` }}
                    />
                  </div>
                )}

                {/* Collapsible Product Date Matrix Table */}
                {!isCollapsed && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left border-collapse">
                      <thead>
                        <tr className="bg-slate-100 border-b-2 border-slate-300 text-[10px] font-black uppercase text-slate-700">
                          <th className="px-3 py-2.5 text-center border-r border-slate-200 w-12 sticky left-0 bg-slate-100 z-10">
                            SL
                          </th>
                          <th className="px-3.5 py-2.5 border-r border-slate-200 min-w-[210px] sticky left-12 bg-slate-100 z-10">
                            Product Name
                          </th>
                          <th className="px-3 py-2.5 text-center border-r border-slate-200 whitespace-nowrap">
                            Product Code
                          </th>
                          {grp.dates.map((iso) => (
                            <th
                              key={iso}
                              className="px-2.5 py-2.5 text-right border-r border-slate-200 whitespace-nowrap bg-emerald-50/70 text-emerald-950"
                            >
                              {formatCompactColDate(iso)}
                            </th>
                          ))}
                          <th className="px-3.5 py-2.5 text-right whitespace-nowrap bg-indigo-100/80 text-indigo-950">
                            Total ({reportMetric === 'hh' ? 'HH' : 'Qty'})
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 bg-white">
                        {grp.rows.map((r, idx) => (
                          <tr
                            key={r.product_id}
                            className={
                              idx % 2 === 1
                                ? 'bg-slate-50/60 hover:bg-emerald-50/30'
                                : 'hover:bg-emerald-50/30'
                            }
                          >
                            <td className="px-3 py-2.5 text-center font-black text-slate-500 border-r border-slate-200 sticky left-0 bg-inherit z-10">
                              {r.sl}
                            </td>
                            <td className="px-3.5 py-2.5 font-extrabold text-slate-900 border-r border-slate-200 sticky left-12 bg-inherit z-10">
                              {r.product_name}
                            </td>
                            <td className="px-3 py-2.5 text-center font-mono font-bold text-slate-600 border-r border-slate-200 whitespace-nowrap">
                              {r.product_code}
                            </td>
                            {grp.dates.map((iso) => {
                              const v = r.byDate[iso] || 0;
                              return (
                                <td
                                  key={iso}
                                  className={`px-2.5 py-2.5 text-right border-r border-slate-200 tabular-nums whitespace-nowrap ${
                                    v > 0
                                      ? 'font-black text-emerald-800 bg-emerald-50/30'
                                      : 'text-slate-300 font-semibold'
                                  }`}
                                >
                                  {v > 0 ? v.toLocaleString() : '-'}
                                </td>
                              );
                            })}
                            <td className="px-3.5 py-2.5 text-right font-black text-indigo-900 bg-indigo-50/60 tabular-nums whitespace-nowrap">
                              {r.total.toLocaleString()}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr className="bg-slate-900 text-white font-black text-xs border-t-2 border-slate-950">
                          <td className="px-3 py-2.5 text-center border-r border-slate-700 sticky left-0 bg-slate-900 z-10" />
                          <td className="px-3.5 py-2.5 uppercase tracking-wide border-r border-slate-700 sticky left-12 bg-slate-900 z-10">
                            Manifest Total
                          </td>
                          <td className="px-3 py-2.5 text-center text-[10px] text-slate-300 border-r border-slate-700">
                            {grp.rows.length} Item(s)
                          </td>
                          {grp.dates.map((iso) => (
                            <td
                              key={iso}
                              className="px-2.5 py-2.5 text-right border-r border-slate-700 tabular-nums text-emerald-300 whitespace-nowrap"
                            >
                              {(grp.colTotals[iso] || 0).toLocaleString()}
                            </td>
                          ))}
                          <td className="px-3.5 py-2.5 text-right tabular-nums text-amber-300 whitespace-nowrap text-sm">
                            {grp.grandTotal.toLocaleString()}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}