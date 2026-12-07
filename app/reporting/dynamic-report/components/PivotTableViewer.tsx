'use client';

import React, { useMemo, useState } from 'react';
import {
  PivotHeaderCell,
  PivotOutputRow,
  PivotTableResult,
} from '@/lib/dynamicReportEngine';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpDown,
  CheckSquare,
  Filter,
  GripVertical,
  RotateCcw,
  Search,
  Square,
  X,
} from 'lucide-react';

interface PivotTableViewerProps {
  result: PivotTableResult | null;
  isGenerating: boolean;
  isReadOnly?: boolean;
  hasCustomColOrder: boolean;
  hasCustomRowOrder: boolean;
  excludedRowKeys: Set<string>;
  onToggleRowSelect: (rowKey: string) => void;
  onSelectAllRows: (allKeys: string[]) => void;
  onUnselectAllRows: (allKeys: string[]) => void;
  onReorderLeafColumns: (nextOrderedColIds: string[]) => void;
  onResetLeafColumnOrder: () => void;
  onReorderRows: (nextOrderedRowKeys: string[]) => void;
  onResetRowOrder: () => void;
}

function getHeaderCellClasses(cell: PivotHeaderCell): string {
  if (cell.kind === 'dim') return 'bg-slate-900 text-white border-slate-700';
  if (cell.kind === 'custom_banner') {
    if (!cell.label) return 'bg-slate-800/90 text-slate-400 border-slate-700';
    if (cell.tone === 'emerald') return 'bg-emerald-700 text-white border-emerald-600';
    if (cell.tone === 'amber') return 'bg-amber-600 text-white border-amber-500';
    if (cell.tone === 'sky') return 'bg-sky-700 text-white border-sky-600';
    if (cell.tone === 'slate') return 'bg-slate-800 text-white border-slate-700';
    return 'bg-indigo-700 text-white border-indigo-600';
  }
  if (cell.kind === 'row_total') return 'bg-emerald-100 text-emerald-950 border-emerald-300';
  if (cell.kind === 'col_group_total') return 'bg-amber-100 text-amber-950 border-amber-300';
  if (cell.kind === 'summary') return 'bg-indigo-100 text-indigo-950 border-indigo-200';
  if (cell.kind === 'pivot_group') return 'bg-sky-100 text-sky-950 border-sky-200';
  if (cell.tone === 'amber') return 'bg-amber-50 text-amber-950 border-amber-200';
  if (cell.tone === 'indigo') return 'bg-indigo-50 text-indigo-950 border-indigo-200';
  if (cell.tone === 'sky') return 'bg-sky-50 text-sky-950 border-sky-200';
  if (cell.tone === 'orange') return 'bg-orange-50 text-orange-950 border-orange-200';
  if (cell.tone === 'violet') return 'bg-violet-50 text-violet-950 border-violet-200';
  return 'bg-slate-100 text-slate-800 border-slate-300';
}

function formatCellDisplay(val: number | string | undefined, isPct: boolean): string {
  if (val === undefined || val === null || val === '') return isPct ? '0.00%' : '-';
  if (typeof val === 'number') {
    if (val === 0) return '-';
    return Number.isInteger(val)
      ? val.toLocaleString()
      : val.toLocaleString(undefined, { maximumFractionDigits: 2 });
  }
  return String(val);
}

export default function PivotTableViewer({
  result,
  isGenerating,
  isReadOnly = false,
  hasCustomColOrder,
  hasCustomRowOrder,
  excludedRowKeys,
  onToggleRowSelect,
  onSelectAllRows,
  onUnselectAllRows,
  onReorderLeafColumns,
  onResetLeafColumnOrder,
  onReorderRows,
  onResetRowOrder,
}: PivotTableViewerProps) {
  const [rowSearch, setRowSearch] = useState('');
  const [onlySelectedView, setOnlySelectedView] = useState(false);

  // In-table per-row-column value filter popover
  const [dimFiltersInTable, setDimFiltersInTable] = useState<Record<number, string[]>>({});
  const [openDimFilterIdx, setOpenDimFilterIdx] = useState<number | null>(null);
  const [dimFilterSearch, setDimFilterSearch] = useState('');

  // Sorting on either a row dimension (`dim:0`) or a metric leaf column (`col:<id>`)
  const [sortConfig, setSortConfig] = useState<{
    target: string | null;
    dir: 'asc' | 'desc';
  }>({ target: null, dir: 'desc' });

  // Column Drag & Drop
  const [draggingColId, setDraggingColId] = useState<string | null>(null);
  const [dragOverColId, setDragOverColId] = useState<string | null>(null);

  // Row Drag & Drop
  const [draggingRowKey, setDraggingRowKey] = useState<string | null>(null);
  const [dragOverRowKey, setDragOverRowKey] = useState<string | null>(null);

  const leafColIndexMap = useMemo(() => {
    const map = new Map<string, number>();
    (result?.leafColumns || []).forEach((c, idx) => map.set(c.id, idx));
    return map;
  }, [result?.leafColumns]);

  const allBodyRowKeys = useMemo(
    () => (result?.bodyRows || []).map((r) => r.rowKey),
    [result?.bodyRows]
  );

  // Distinct values per row dimension index (for in-table column filter popover)
  const distinctDimValsByIdx = useMemo(() => {
    const out: Record<number, string[]> = {};
    if (!result) return out;
    result.rowHeaders.forEach((_, idx) => {
      const set = new Set<string>();
      for (const r of result.bodyRows) {
        const v = String(r.dimValues[idx] || '').trim();
        if (v) set.add(v);
      }
      out[idx] = Array.from(set);
    });
    return out;
  }, [result]);

  const activeInTableFilterCount = Object.values(dimFiltersInTable).reduce(
    (s, arr) => s + (arr?.length || 0),
    0
  );

  const moveLeafCol = (colId: string, dir: -1 | 1) => {
    if (!result || isReadOnly) return;
    const ids = result.leafColumns.map((c) => c.id);
    const idx = ids.indexOf(colId);
    const target = idx + dir;
    if (idx < 0 || target < 0 || target >= ids.length) return;
    const copy = [...ids];
    const [moved] = copy.splice(idx, 1);
    copy.splice(target, 0, moved);
    onReorderLeafColumns(copy);
  };

  const handleDropLeafCol = (targetColId: string) => {
    if (!result || isReadOnly || !draggingColId || draggingColId === targetColId) {
      setDraggingColId(null);
      setDragOverColId(null);
      return;
    }
    const ids = result.leafColumns.map((c) => c.id);
    const fromIdx = ids.indexOf(draggingColId);
    const toIdx = ids.indexOf(targetColId);
    if (fromIdx >= 0 && toIdx >= 0 && fromIdx !== toIdx) {
      const copy = [...ids];
      const [moved] = copy.splice(fromIdx, 1);
      copy.splice(toIdx, 0, moved);
      onReorderLeafColumns(copy);
    }
    setDraggingColId(null);
    setDragOverColId(null);
  };

  const moveRow = (rowKey: string, dir: -1 | 1) => {
    if (!result || isReadOnly) return;
    const keys = result.bodyRows.map((r) => r.rowKey);
    const idx = keys.indexOf(rowKey);
    const target = idx + dir;
    if (idx < 0 || target < 0 || target >= keys.length) return;
    const copy = [...keys];
    const [moved] = copy.splice(idx, 1);
    copy.splice(target, 0, moved);
    onReorderRows(copy);
  };

  const handleDropRow = (targetRowKey: string) => {
    if (!result || isReadOnly || !draggingRowKey || draggingRowKey === targetRowKey) {
      setDraggingRowKey(null);
      setDragOverRowKey(null);
      return;
    }
    const keys = result.bodyRows.map((r) => r.rowKey);
    const fromIdx = keys.indexOf(draggingRowKey);
    const toIdx = keys.indexOf(targetRowKey);
    if (fromIdx >= 0 && toIdx >= 0 && fromIdx !== toIdx) {
      const copy = [...keys];
      const [moved] = copy.splice(fromIdx, 1);
      copy.splice(toIdx, 0, moved);
      onReorderRows(copy);
    }
    setDraggingRowKey(null);
    setDragOverRowKey(null);
  };

  const toggleSort = (targetKey: string) => {
    setSortConfig((prev) => {
      if (prev.target !== targetKey) return { target: targetKey, dir: 'desc' };
      if (prev.dir === 'desc') return { target: targetKey, dir: 'asc' };
      return { target: null, dir: 'desc' };
    });
  };

  const toggleInTableDimFilter = (dimIdx: number, val: string) => {
    setDimFiltersInTable((prev) => {
      const cur = prev[dimIdx] || [];
      const next = cur.includes(val) ? cur.filter((x) => x !== val) : [...cur, val];
      const copy = { ...prev };
      if (next.length === 0) delete copy[dimIdx];
      else copy[dimIdx] = next;
      return copy;
    });
  };

  const displayedRows = useMemo(() => {
    if (!result) return [];
    const q = rowSearch.trim().toLowerCase();
    let list: PivotOutputRow[] = result.bodyRows;

    if (onlySelectedView) {
      list = list.filter((r) => !excludedRowKeys.has(r.rowKey));
    }

    if (activeInTableFilterCount > 0) {
      list = list.filter((r) => {
        for (const [idxStr, allowed] of Object.entries(dimFiltersInTable)) {
          if (!allowed || allowed.length === 0) continue;
          const v = String(r.dimValues[Number(idxStr)] || '').trim();
          if (!allowed.includes(v)) return false;
        }
        return true;
      });
    }

    if (q) {
      list = list.filter((r) =>
        r.dimValues.some((v) => String(v || '').toLowerCase().includes(q))
      );
    }

    if (sortConfig.target) {
      const mult = sortConfig.dir === 'asc' ? 1 : -1;
      const dataOnly = list.filter((r) => r.rowType === 'data');
      if (sortConfig.target.startsWith('dim:')) {
        const dIdx = Number(sortConfig.target.slice(4));
        return [...dataOnly].sort(
          (a, b) =>
            String(a.dimValues[dIdx] || '').localeCompare(String(b.dimValues[dIdx] || '')) * mult
        );
      }
      if (sortConfig.target.startsWith('col:')) {
        const colId = sortConfig.target.slice(4);
        const parseVal = (raw: number | string | undefined) => {
          if (typeof raw === 'number') return raw;
          const n = parseFloat(String(raw || '0').replace(/[%,]/g, ''));
          return Number.isFinite(n) ? n : 0;
        };
        return [...dataOnly].sort(
          (a, b) => (parseVal(a.cells[colId]) - parseVal(b.cells[colId])) * mult
        );
      }
    }

    return list;
  }, [
    result,
    rowSearch,
    onlySelectedView,
    excludedRowKeys,
    dimFiltersInTable,
    activeInTableFilterCount,
    sortConfig,
  ]);

  if (isGenerating) {
    return (
      <div className="py-20 flex flex-col items-center justify-center text-slate-500 gap-2.5 bg-white">
        <div className="w-10 h-10 rounded-full border-4 border-indigo-200 border-t-indigo-600 animate-spin" />
        <p className="text-xs font-black uppercase tracking-wider">
          Generating Dynamic Pivot Cube...
        </p>
      </div>
    );
  }

  if (!result) {
    return (
      <div className="py-20 px-4 flex flex-col items-center justify-center text-center space-y-2 bg-white">
        <span className="text-5xl opacity-60">🧊</span>
        <p className="font-black text-slate-800 text-sm">
          Choose your Cube Source (Distribution / Warehouse / Database), arrange Rows &amp; Columns,
          then click &ldquo;Generate Report&rdquo;
        </p>
        <p className="text-xs text-slate-500 max-w-md">
          All database sequences are preserved automatically. Inside the generated table, you can
          filter, sort, select/unselect rows, and drag-and-drop both rows and columns.
        </p>
      </div>
    );
  }

  const selectedCount = allBodyRowKeys.filter((k) => !excludedRowKeys.has(k)).length;
  const allSelected = selectedCount === allBodyRowKeys.length && allBodyRowKeys.length > 0;
  const totalHeaderDepth = result.headerRows.length;

  return (
    <div className="bg-white flex flex-col">
      {/* Truncation Notice if > 350 columns */}
      {result.meta.truncatedColumns && (
        <div className="px-4 py-2 bg-amber-50 border-b border-amber-200 text-[11px] font-bold text-amber-900">
          ⚠️ Column output was capped at 350 columns for browser smoothness. Add inline filters on
          your Column Groups to narrow the view.
        </div>
      )}

      {/* Interactive Post-Generation Table Toolbar */}
      <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search
              size={13}
              className="text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
            />
            <input
              type="text"
              value={rowSearch}
              onChange={(e) => setRowSearch(e.target.value)}
              placeholder="Search generated rows..."
              className="pl-8 pr-7 py-1.5 rounded-xl bg-white border border-slate-300 text-xs font-bold text-slate-900 w-48 sm:w-56 outline-none focus:border-indigo-500"
            />
            {rowSearch && (
              <button
                type="button"
                onClick={() => setRowSearch('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X size={13} />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() =>
              allSelected
                ? onUnselectAllRows(allBodyRowKeys)
                : onSelectAllRows(allBodyRowKeys)
            }
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white border border-slate-300 hover:bg-indigo-50 text-slate-800 text-[11px] font-extrabold cursor-pointer"
            title="Select or unselect rows for Excel/PDF export"
          >
            {allSelected ? (
              <CheckSquare size={13} className="text-indigo-600" />
            ) : (
              <Square size={13} className="text-slate-400" />
            )}
            <span>
              Selected: {selectedCount}/{allBodyRowKeys.length}
            </span>
          </button>

          <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={onlySelectedView}
              onChange={(e) => setOnlySelectedView(e.target.checked)}
              className="accent-indigo-600"
            />
            <span>Selected Only</span>
          </label>

          <span className="text-[11px] font-bold text-slate-500 px-2 py-1 rounded-lg bg-white border border-slate-200">
            {displayedRows.length} Shown • {result.meta.leafColumnCount} Cols
          </span>

          {activeInTableFilterCount > 0 && (
            <button
              type="button"
              onClick={() => setDimFiltersInTable({})}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-100 border border-amber-300 text-amber-950 font-extrabold cursor-pointer"
            >
              <Filter size={11} />
              <span>Clear Table Filters ({activeInTableFilterCount})</span>
              <X size={11} />
            </button>
          )}

          {sortConfig.target && (
            <button
              type="button"
              onClick={() => setSortConfig({ target: null, dir: 'desc' })}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-100 border border-indigo-300 text-indigo-950 font-extrabold cursor-pointer"
            >
              <span>Sorted ({sortConfig.dir.toUpperCase()})</span>
              <X size={11} />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {!isReadOnly && hasCustomRowOrder && (
            <button
              type="button"
              onClick={onResetRowOrder}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-800 text-[11px] font-extrabold cursor-pointer"
            >
              <RotateCcw size={11} /> Reset Row Order
            </button>
          )}
          {!isReadOnly && hasCustomColOrder && (
            <button
              type="button"
              onClick={onResetLeafColumnOrder}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-800 text-[11px] font-extrabold cursor-pointer"
            >
              <RotateCcw size={11} /> Reset Col Order
            </button>
          )}
        </div>
      </div>

      {/* Inline Table Row-Column Filter Popover */}
      {openDimFilterIdx !== null && (
        <div className="px-4 py-3 bg-amber-50/80 border-b border-amber-200 space-y-2 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-black text-amber-950 flex items-center gap-1.5">
              <Filter size={13} />
              In-Table Filter: {result.rowHeaders[openDimFilterIdx]}
            </span>
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={dimFilterSearch}
                onChange={(e) => setDimFilterSearch(e.target.value)}
                placeholder="Search values..."
                className="px-2.5 py-1 rounded-lg bg-white border border-amber-300 font-bold text-xs outline-none w-44"
              />
              <button
                type="button"
                onClick={() => {
                  const next = { ...dimFiltersInTable };
                  delete next[openDimFilterIdx];
                  setDimFiltersInTable(next);
                }}
                className="px-2.5 py-1 rounded-lg bg-white border border-rose-300 text-rose-700 font-extrabold text-[11px] cursor-pointer"
              >
                Clear
              </button>
              <button
                type="button"
                onClick={() => setOpenDimFilterIdx(null)}
                className="px-2 py-1 rounded-lg bg-amber-600 text-white font-black text-[11px] cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>

          <div className="max-h-32 overflow-y-auto custom-scrollbar flex flex-wrap gap-1.5 bg-white p-2 rounded-xl border border-amber-200">
            {(distinctDimValsByIdx[openDimFilterIdx] || [])
              .filter((v) =>
                dimFilterSearch.trim()
                  ? v.toLowerCase().includes(dimFilterSearch.trim().toLowerCase())
                  : true
              )
              .map((val) => {
                const checked = (dimFiltersInTable[openDimFilterIdx] || []).includes(val);
                return (
                  <label
                    key={val}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-bold cursor-pointer ${
                      checked
                        ? 'bg-amber-500 text-white border-amber-600'
                        : 'bg-slate-50 text-slate-800 border-slate-200 hover:bg-amber-50'
                    }`}
                  >
                    <input
                      type="checkbox"
                      className="hidden"
                      checked={checked}
                      onChange={() => toggleInTableDimFilter(openDimFilterIdx, val)}
                    />
                    <span className="truncate max-w-[240px]">{val}</span>
                  </label>
                );
              })}
          </div>
        </div>
      )}

      {/* Scrollable Pivot Matrix */}
      <div className="overflow-auto max-h-[68vh] custom-scrollbar">
        <table className="w-full text-left border-collapse min-w-max text-xs">
          <thead className="sticky top-0 z-20 bg-white shadow-xs">
            {result.headerRows.map((hRow, rIdx) => {
              let dimColCursor = -1; // 0 for SL, 1..N for row dimensions
              return (
                <tr key={`hrow_${rIdx}`}>
                  {/* Select Checkbox + Row Reorder Column Header (Row 0 only with full rowSpan) */}
                  {rIdx === 0 && (
                    <th
                      rowSpan={totalHeaderDepth}
                      className="p-2 bg-slate-900 text-white border border-slate-700 text-center w-16 align-middle"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          allSelected
                            ? onUnselectAllRows(allBodyRowKeys)
                            : onSelectAllRows(allBodyRowKeys)
                        }
                        className="inline-flex items-center justify-center p-1 rounded hover:bg-white/15 cursor-pointer"
                        title="Toggle Select All Rows for Export"
                      >
                        {allSelected ? (
                          <CheckSquare size={14} className="text-emerald-400" />
                        ) : (
                          <Square size={14} className="text-slate-400" />
                        )}
                      </button>
                    </th>
                  )}

                  {hRow.map((cell, cIdx) => {
                    if (rIdx === 0 && cell.kind === 'dim') {
                      dimColCursor += 1;
                    }
                    const isRowDimHeader = rIdx === 0 && cell.kind === 'dim' && dimColCursor > 0;
                    const rowDimIdx = dimColCursor - 1;
                    const isDimSorted =
                      isRowDimHeader && sortConfig.target === `dim:${rowDimIdx}`;
                    const dimFilterLen = isRowDimHeader
                      ? (dimFiltersInTable[rowDimIdx] || []).length
                      : 0;

                    const isLeaf = Boolean(cell.leafColId);
                    const leafId = cell.leafColId || '';
                    const leafIdx = isLeaf ? leafColIndexMap.get(leafId) ?? -1 : -1;
                    const isLeafSorted = isLeaf && sortConfig.target === `col:${leafId}`;
                    const isDragHover =
                      isLeaf && dragOverColId === leafId && draggingColId !== leafId;

                    return (
                      <th
                        key={`hcell_${rIdx}_${cIdx}`}
                        colSpan={cell.colSpan}
                        rowSpan={cell.rowSpan}
                        draggable={isLeaf && !isReadOnly}
                        onDragStart={() => isLeaf && !isReadOnly && setDraggingColId(leafId)}
                        onDragOver={(e) => {
                          if (isLeaf && !isReadOnly) {
                            e.preventDefault();
                            setDragOverColId(leafId);
                          }
                        }}
                        onDragLeave={() => setDragOverColId(null)}
                        onDrop={(e) => {
                          if (isLeaf && !isReadOnly) {
                            e.preventDefault();
                            handleDropLeafCol(leafId);
                          }
                        }}
                        onDragEnd={() => {
                          setDraggingColId(null);
                          setDragOverColId(null);
                        }}
                        className={`p-2 border text-[10px] font-black uppercase tracking-wide text-center align-middle select-none transition ${getHeaderCellClasses(
                          cell
                        )} ${isLeaf ? 'max-w-[145px]' : ''} ${
                          isDragHover ? 'ring-2 ring-inset ring-indigo-500 bg-indigo-100' : ''
                        }`}
                      >
                        <div className="flex flex-col items-center justify-center gap-1">
                          <div className="flex items-center justify-center gap-1 leading-tight">
                            {isLeaf && !isReadOnly && (
                              <GripVertical
                                size={11}
                                className="opacity-45 cursor-grab shrink-0"
                              />
                            )}
                            <span>{cell.label}</span>
                          </div>

                          {/* Row Dimension Header Controls (In-table Filter & Sort) */}
                          {isRowDimHeader && (
                            <div className="flex items-center gap-1 pt-0.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenDimFilterIdx((prev) =>
                                    prev === rowDimIdx ? null : rowDimIdx
                                  );
                                  setDimFilterSearch('');
                                }}
                                className={`px-1.5 py-0.5 rounded inline-flex items-center gap-0.5 text-[9px] font-black cursor-pointer ${
                                  dimFilterLen > 0 || openDimFilterIdx === rowDimIdx
                                    ? 'bg-amber-500 text-white'
                                    : 'bg-white/15 hover:bg-white/25 text-slate-200'
                                }`}
                                title={`Filter ${cell.label}`}
                              >
                                <Filter size={9} />
                                {dimFilterLen > 0 && <span>{dimFilterLen}</span>}
                              </button>
                              <button
                                type="button"
                                onClick={() => toggleSort(`dim:${rowDimIdx}`)}
                                className={`p-0.5 rounded cursor-pointer ${
                                  isDimSorted
                                    ? 'bg-indigo-500 text-white'
                                    : 'bg-white/15 hover:bg-white/25 text-slate-200'
                                }`}
                                title={`Sort ${cell.label}`}
                              >
                                {isDimSorted ? (
                                  sortConfig.dir === 'asc' ? (
                                    <ArrowUp size={9} />
                                  ) : (
                                    <ArrowDown size={9} />
                                  )
                                ) : (
                                  <ArrowUpDown size={9} />
                                )}
                              </button>
                            </div>
                          )}

                          {/* Metric Leaf Header Controls (Move Left/Right & Sort) */}
                          {isLeaf && (
                            <div className="flex items-center justify-center gap-0.5 pt-0.5">
                              {!isReadOnly && (
                                <>
                                  <button
                                    type="button"
                                    disabled={leafIdx <= 0}
                                    onClick={() => moveLeafCol(leafId, -1)}
                                    className="p-0.5 rounded bg-white/80 hover:bg-white text-slate-700 border border-slate-300/70 disabled:opacity-25 cursor-pointer"
                                    title="Move column left"
                                  >
                                    <ArrowLeft size={9} />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={leafIdx >= result.leafColumns.length - 1}
                                    onClick={() => moveLeafCol(leafId, 1)}
                                    className="p-0.5 rounded bg-white/80 hover:bg-white text-slate-700 border border-slate-300/70 disabled:opacity-25 cursor-pointer"
                                    title="Move column right"
                                  >
                                    <ArrowRight size={9} />
                                  </button>
                                </>
                              )}
                              <button
                                type="button"
                                onClick={() => toggleSort(`col:${leafId}`)}
                                className={`p-0.5 rounded border cursor-pointer ${
                                  isLeafSorted
                                    ? 'bg-indigo-600 text-white border-indigo-600'
                                    : 'bg-white/80 hover:bg-white text-slate-600 border-slate-300/70'
                                }`}
                                title="Sort by this column"
                              >
                                {isLeafSorted ? (
                                  sortConfig.dir === 'asc' ? (
                                    <ArrowUp size={9} />
                                  ) : (
                                    <ArrowDown size={9} />
                                  )
                                ) : (
                                  <ArrowUpDown size={9} />
                                )}
                              </button>
                            </div>
                          )}
                        </div>
                      </th>
                    );
                  })}
                </tr>
              );
            })}
          </thead>

          <tbody className="divide-y divide-slate-200">
            {displayedRows.length === 0 ? (
              <tr>
                <td
                  colSpan={2 + result.rowHeaders.length + result.leafColumns.length}
                  className="p-10 text-center text-slate-400 font-bold"
                >
                  No matching rows found for this date range and filter combination.
                </td>
              </tr>
            ) : (
              displayedRows.map((row, dispIdx) => {
                const isSubtotal = row.rowType === 'row_group_total';
                const isSelected = !excludedRowKeys.has(row.rowKey);
                const isRowDragOver =
                  dragOverRowKey === row.rowKey && draggingRowKey !== row.rowKey;

                return (
                  <tr
                    key={row.id}
                    draggable={!isReadOnly && !sortConfig.target}
                    onDragStart={() => !isReadOnly && setDraggingRowKey(row.rowKey)}
                    onDragOver={(e) => {
                      if (!isReadOnly && !sortConfig.target) {
                        e.preventDefault();
                        setDragOverRowKey(row.rowKey);
                      }
                    }}
                    onDragLeave={() => setDragOverRowKey(null)}
                    onDrop={(e) => {
                      if (!isReadOnly && !sortConfig.target) {
                        e.preventDefault();
                        handleDropRow(row.rowKey);
                      }
                    }}
                    onDragEnd={() => {
                      setDraggingRowKey(null);
                      setDragOverRowKey(null);
                    }}
                    className={`transition-colors ${
                      isRowDragOver ? 'ring-2 ring-inset ring-indigo-500 bg-indigo-100/70' : ''
                    } ${!isSelected ? 'opacity-45 bg-slate-100/70' : ''} ${
                      isSubtotal
                        ? row.groupLevel === 0
                          ? 'bg-indigo-50/85 font-black text-indigo-950 border-t border-b border-indigo-200'
                          : 'bg-amber-50/75 font-extrabold text-amber-950'
                        : 'hover:bg-indigo-50/25 bg-white'
                    }`}
                  >
                    {/* Row Select Checkbox + Drag & Up/Down Sequence Cell */}
                    <td className="p-1.5 border border-slate-200 text-center bg-slate-50/60 w-16">
                      <div className="flex items-center justify-center gap-0.5">
                        {!isReadOnly && !sortConfig.target && (
                          <GripVertical
                            size={11}
                            className="text-slate-400 cursor-grab shrink-0"
                            title="Drag row to reorder"
                          />
                        )}
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => onToggleRowSelect(row.rowKey)}
                          className="w-3.5 h-3.5 accent-indigo-600 cursor-pointer"
                          title="Include row in Excel/PDF export"
                        />
                        {!isReadOnly && !sortConfig.target && (
                          <div className="flex flex-col">
                            <button
                              type="button"
                              disabled={dispIdx === 0}
                              onClick={() => moveRow(row.rowKey, -1)}
                              className="text-slate-400 hover:text-indigo-700 disabled:opacity-20 cursor-pointer leading-none"
                              title="Move Row Up"
                            >
                              <ArrowUp size={9} />
                            </button>
                            <button
                              type="button"
                              disabled={dispIdx === displayedRows.length - 1}
                              onClick={() => moveRow(row.rowKey, 1)}
                              className="text-slate-400 hover:text-indigo-700 disabled:opacity-20 cursor-pointer leading-none"
                              title="Move Row Down"
                            >
                              <ArrowDown size={9} />
                            </button>
                          </div>
                        )}
                      </div>
                    </td>

                    <td
                      className={`p-2 border border-slate-200 text-center font-black w-11 ${
                        isSubtotal ? 'text-indigo-700' : 'text-slate-500 bg-slate-50/60'
                      }`}
                    >
                      {row.sl}
                    </td>

                    {row.dimValues.map((dv, dIdx) => (
                      <td
                        key={`${row.id}_d_${dIdx}`}
                        className={`p-2 border border-slate-200 max-w-[260px] break-words leading-snug ${
                          isSubtotal
                            ? 'font-black'
                            : dIdx === 0
                            ? 'font-extrabold text-slate-900'
                            : 'font-semibold text-slate-800'
                        }`}
                      >
                        {dv || ''}
                      </td>
                    ))}

                    {result.leafColumns.map((col) => {
                      const rawVal = row.cells[col.id];
                      const text = formatCellDisplay(rawVal, col.isPct);
                      const isZero = !col.isPct && (Number(rawVal) || 0) === 0;

                      const colBg = isSubtotal
                        ? ''
                        : col.kind === 'row_total'
                        ? 'bg-emerald-50/45 font-black text-emerald-900'
                        : col.kind === 'col_group_total'
                        ? 'bg-amber-50/45 font-extrabold text-amber-900'
                        : col.tone === 'amber'
                        ? 'bg-amber-50/25 text-amber-800'
                        : col.tone === 'indigo'
                        ? 'bg-indigo-50/25 text-indigo-800'
                        : col.tone === 'sky'
                        ? 'bg-sky-50/25 text-sky-800'
                        : col.tone === 'violet'
                        ? 'bg-violet-50/25 text-violet-900'
                        : '';

                      return (
                        <td
                          key={`${row.id}_${col.id}`}
                          className={`p-2 border border-slate-200 text-center align-middle tabular-nums whitespace-nowrap ${colBg} ${
                            col.isPct
                              ? 'font-black text-slate-900'
                              : isZero
                              ? 'text-slate-400 font-semibold'
                              : 'font-black text-slate-900'
                          }`}
                        >
                          {text}
                        </td>
                      );
                    })}
                  </tr>
                );
              })
            )}
          </tbody>

          {result.totalRow && (
            <tfoot>
              <tr className="bg-emerald-50 border-t-2 border-emerald-500 font-black text-slate-950">
                <td className="p-2.5 border border-emerald-200 text-center text-[10px] text-emerald-800">
                  ALL
                </td>
                <td className="p-2.5 border border-emerald-200 text-center">
                  {result.totalRow.sl}
                </td>
                {result.totalRow.dimValues.map((dv, dIdx) => (
                  <td
                    key={`tot_d_${dIdx}`}
                    className="p-2.5 border border-emerald-200 uppercase text-xs tracking-wider text-emerald-950"
                  >
                    {dv}
                  </td>
                ))}
                {result.leafColumns.map((col) => {
                  const rawVal = result.totalRow!.cells[col.id];
                  return (
                    <td
                      key={`tot_${col.id}`}
                      className="p-2.5 border border-emerald-200 text-center tabular-nums whitespace-nowrap text-xs sm:text-sm"
                    >
                      {formatCellDisplay(rawVal, col.isPct)}
                    </td>
                  );
                })}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
}