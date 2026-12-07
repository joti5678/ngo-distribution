'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CalculatedFieldDef,
  CustomMergedHeader,
  DIST_DIMENSION_META,
  DIST_METRIC_META,
  DimSortMode,
  DimensionKey,
  DistDimensionKey,
  DistMetricKey,
  DynamicReportTab,
  LeafColumnSpec,
  MetricKey,
  MetricTone,
  SEVEN_COL_METRICS,
  WH_DIMENSION_META,
  WH_METRIC_META,
  WhDimensionKey,
  WhMetricKey,
  getDimensionLabel,
  isCalcMetricKey,
  isDbDimKey,
  isDbMetricKey,
  resolveMetricDisplayInfo,
} from '@/lib/dynamicReportEngine';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Calculator,
  ChevronDown,
  ChevronUp,
  Columns,
  Database,
  Filter,
  GripVertical,
  Layers,
  LayoutGrid,
  Loader2,
  Package,
  Plus,
  RotateCcw,
  Rows,
  Sigma,
  Sliders,
  Sparkles,
  Trash2,
  Truck,
  Warehouse,
  X,
} from 'lucide-react';

export interface DirectDbTableOption {
  name: string;
  label: string;
  category: string;
  dateColumn?: string;
}

interface CubeBuilderPanelProps {
  tab: DynamicReportTab;
  onChange: (nextTab: DynamicReportTab) => void;
  isSuperAdmin: boolean;
  dps: { id: string; name: string; code?: string | null }[];
  manifestTypes: { id: string; name: string }[];
  products: { id: string; name: string; code?: string | null }[];
  manifests: { id: string; title: string; manifest_type?: string | null }[];
  warehouses: { id: string; name: string; code?: string | null }[];
  partners: { id: string; name: string; type?: string | null }[];
  cuboidWarehouses: string[];
  directDbTables: DirectDbTableOption[];
  currentLeafColumns: LeafColumnSpec[];
}

const DIST_DIM_KEYS: DistDimensionKey[] = [
  'dp',
  'manifest_type',
  'manifest',
  'product',
  'date',
  'month',
  'stream',
];

const WH_DIM_KEYS: WhDimensionKey[] = [
  'warehouse',
  'from_wh',
  'to_wh',
  'tx_type',
  'destination_type',
  'partner',
  'product',
  'reference_no',
  'date',
  'month',
  'cuboid_wh',
];

const DIST_QTY_METRICS: DistMetricKey[] = [
  'distributed_qty',
  'prev_distributed_qty',
  'total_distributed_qty',
];

const DIST_HH_METRICS: DistMetricKey[] = ['item_hh', 'prev_item_hh', 'manifest_hh'];

const DIST_REFILL_METRICS: DistMetricKey[] = [
  'lpg_refill_target',
  'lpg_refill_daily_target',
  'lpg_refill_backlog',
];

const WH_TX_METRICS: WhMetricKey[] = [
  'wh_entry_qty',
  'wh_transfer_in_qty',
  'wh_transfer_out_qty',
  'wh_gap_damage_qty',
  'wh_dist_out_qty',
  'wh_tx_qty',
];

const WH_STOCK_METRICS: WhMetricKey[] = ['our_wh_stock', 'cuboid_stock', 'stock_mismatch'];

const WH_TX_TYPE_OPTIONS = [
  'Stock Entry / Receive',
  'Transfer In',
  'Transfer Out',
  'Stock Transfer',
  'Gap / Damage',
  'Distribution Out',
  'Contingency',
  'Other',
];

const WH_DEST_TYPE_OPTIONS = [
  'Warehouse',
  'Warehouse Entry',
  'Distribution Point',
  'Partner',
  'Contingency',
  'Gap / Damage',
  'Transfer',
];

type PaletteSource = 'distribution' | 'warehouse' | 'database';

type DragPayload =
  | { kind: 'dim'; key: DimensionKey; fromZone?: 'rows' | 'columns'; fromIdx?: number }
  | { kind: 'metric'; key: MetricKey; fromZone?: 'values' | 'summaryMetrics'; fromIdx?: number }
  | { kind: 'bundle7' };

export default function CubeBuilderPanel({
  tab,
  onChange,
  isSuperAdmin,
  dps,
  manifestTypes,
  products,
  manifests,
  warehouses,
  partners,
  cuboidWarehouses,
  directDbTables,
  currentLeafColumns,
}: CubeBuilderPanelProps) {
  // বাম পাশের প্যালেট ব্রাউজার ট্যাব (এটি বদলালে ডান পাশের রিপোর্ট কখনোই রিসেট হবে না!)
  const [paletteTab, setPaletteTab] = useState<PaletteSource>('distribution');
  const [selectedDbTable, setSelectedDbTable] = useState<string>(
    tab.dbTableName || directDbTables[0]?.name || 'inventory_transactions'
  );

  const [dragData, setDragData] = useState<DragPayload | null>(null);
  const [dragOverZone, setDragOverZone] = useState<string | null>(null);

  // Direct Database Table Inspector State
  const [dbColumns, setDbColumns] = useState<{ name: string; isNumeric: boolean }[]>([]);
  const [loadingDbCols, setLoadingDbCols] = useState<boolean>(false);
  const [dbInspectErr, setDbInspectErr] = useState<string>('');

  // Inline Filter Popover (click filter icon on ANY dimension!)
  const [activeFilterDim, setActiveFilterDim] = useState<DimensionKey | null>(null);
  const [filterSearch, setFilterSearch] = useState<string>('');

  // Folding Advanced Sub-panels
  const [openCalcCube, setOpenCalcCube] = useState<boolean>(false);
  const [openMergedHeaders, setOpenMergedHeaders] = useState<boolean>(false);
  const [openCustomSeq, setOpenCustomSeq] = useState<boolean>(false);
  const [customSeqDim, setCustomSeqDim] = useState<DimensionKey>('product');

  // Interactive Formula Expression Box States
  const formulaInputRef = useRef<HTMLTextAreaElement | null>(null);
  const [calcLabel, setCalcLabel] = useState<string>('');
  const [calcExpression, setCalcExpression] = useState<string>('');
  const [calcIsPct, setCalcIsPct] = useState<boolean>(false);
  const [calcTone, setCalcTone] = useState<MetricTone>('violet');
  const [formulaDragOver, setFormulaDragOver] = useState<boolean>(false);
  const [formulaMetricGroup, setFormulaMetricGroup] = useState<'dist' | 'wh' | 'db'>('dist');

  // Manual Merged Super-Header States
  const [headerTitle, setHeaderTitle] = useState<string>('');
  const [headerTone, setHeaderTone] = useState<'indigo' | 'emerald' | 'amber' | 'slate' | 'sky'>(
    'indigo'
  );
  const [selectedHeaderCols, setSelectedHeaderCols] = useState<string[]>([]);

  const patchTab = (patch: Partial<DynamicReportTab>) => {
    onChange({ ...tab, domain: 'unified', ...patch });
  };

  useEffect(() => {
    if (!selectedDbTable && directDbTables.length > 0) {
      setSelectedDbTable(directDbTables[0].name);
    }
  }, [directDbTables, selectedDbTable]);

  // Load DB columns whenever user browses Direct Database palette or changes table
  useEffect(() => {
    if (!isSuperAdmin || !selectedDbTable) {
      setDbColumns([]);
      setDbInspectErr('');
      return;
    }
    if (paletteTab !== 'database' && formulaMetricGroup !== 'db') return;

    let cancelled = false;
    const inspect = async () => {
      setLoadingDbCols(true);
      setDbInspectErr('');
      try {
        const res = await fetch(
          `/api/reporting/dynamic-report?inspectTable=${encodeURIComponent(selectedDbTable)}`,
          { cache: 'no-store' }
        );
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to inspect table columns.');
        if (!cancelled) setDbColumns(data.columns || []);
      } catch (err: any) {
        if (!cancelled) setDbInspectErr(err?.message || 'Error loading table columns.');
      } finally {
        if (!cancelled) setLoadingDbCols(false);
      }
    };
    inspect();
    return () => {
      cancelled = true;
    };
  }, [isSuperAdmin, paletteTab, formulaMetricGroup, selectedDbTable]);

  // Quick Presets (including Cross-Domain Distribution + Warehouse Combo!)
  const applyPreset = (preset: string) => {
    if (preset === 'dist_manifest7') {
      patchTab({
        rows: ['dp', 'manifest'],
        columns: [],
        summaryMetrics: [],
        values: [...SEVEN_COL_METRICS],
        customLeafOrder: [],
        customRowOrder: [],
        showRowGroupTotals: true,
        showRowTotal: false,
        showColTotal: true,
      });
    } else if (preset === 'dist_daily_qty') {
      patchTab({
        rows: ['dp', 'product'],
        columns: ['date'],
        summaryMetrics: [],
        values: ['distributed_qty'],
        customLeafOrder: [],
        customRowOrder: [],
        showRowGroupTotals: true,
        showRowTotal: true,
        showColTotal: true,
      });
    } else if (preset === 'dist_cri_combo') {
      patchTab({
        rows: ['dp'],
        columns: ['product'],
        summaryMetrics: [...SEVEN_COL_METRICS],
        values: ['distributed_qty'],
        customLeafOrder: [],
        customRowOrder: [],
        showRowGroupTotals: false,
        showRowTotal: true,
        showColTotal: true,
      });
    } else if (preset === 'cross_dp_wh_stock') {
      patchTab({
        rows: ['dp', 'product'],
        columns: [],
        summaryMetrics: [],
        values: [
          'distributed_qty',
          'item_hh',
          'wh_entry_qty',
          'wh_transfer_in_qty',
          'wh_transfer_out_qty',
          'our_wh_stock',
          'cuboid_stock',
          'stock_mismatch',
        ],
        customLeafOrder: [],
        customRowOrder: [],
        showRowGroupTotals: true,
        showRowTotal: false,
        showColTotal: true,
      });
    } else if (preset === 'wh_cuboid_compare') {
      patchTab({
        rows: ['warehouse', 'product'],
        columns: [],
        summaryMetrics: [],
        values: ['our_wh_stock', 'cuboid_stock', 'stock_mismatch'],
        customLeafOrder: [],
        customRowOrder: [],
        showRowGroupTotals: true,
        showRowTotal: false,
        showColTotal: true,
      });
    } else if (preset === 'wh_transfer_matrix') {
      patchTab({
        rows: ['from_wh', 'to_wh', 'product'],
        columns: ['date'],
        summaryMetrics: [],
        values: ['wh_transfer_out_qty'],
        customLeafOrder: [],
        customRowOrder: [],
        showRowGroupTotals: true,
        showRowTotal: true,
        showColTotal: true,
      });
    }
  };

  // --- Unlimited Zone Manipulation ---
  const addDimensionTo = (zone: 'rows' | 'columns', dim: DimensionKey) => {
    const otherZone = zone === 'rows' ? 'columns' : 'rows';
    if (tab[zone].includes(dim)) return;
    patchTab({
      [zone]: [...tab[zone], dim],
      [otherZone]: tab[otherZone].filter((d) => d !== dim),
      customLeafOrder: [],
      customRowOrder: [],
    });
  };

  const removeDimensionFrom = (zone: 'rows' | 'columns', dim: DimensionKey) => {
    patchTab({
      [zone]: tab[zone].filter((d) => d !== dim),
      customLeafOrder: [],
      customRowOrder: [],
    });
  };

  const moveItemInList = <T,>(list: T[], idx: number, dir: -1 | 1): T[] => {
    const target = idx + dir;
    if (target < 0 || target >= list.length) return list;
    const copy = [...list];
    const [moved] = copy.splice(idx, 1);
    copy.splice(target, 0, moved);
    return copy;
  };

  const addMetricTo = (zone: 'values' | 'summaryMetrics', mk: MetricKey) => {
    if (tab[zone].includes(mk)) return;
    patchTab({
      [zone]: [...tab[zone], mk],
      customLeafOrder: [],
    });
  };

  const addBundle7To = (zone: 'values' | 'summaryMetrics') => {
    const merged = [...tab[zone]];
    for (const mk of SEVEN_COL_METRICS) {
      if (!merged.includes(mk)) merged.push(mk);
    }
    patchTab({ [zone]: merged, customLeafOrder: [] });
  };

  const removeMetricFrom = (zone: 'values' | 'summaryMetrics', mk: MetricKey) => {
    patchTab({
      [zone]: tab[zone].filter((m) => m !== mk),
      customLeafOrder: [],
    });
  };

  const handleDropOnZone = (targetZone: 'rows' | 'columns' | 'values' | 'summaryMetrics') => {
    setDragOverZone(null);
    if (!dragData) return;

    if (dragData.kind === 'dim' && (targetZone === 'rows' || targetZone === 'columns')) {
      addDimensionTo(targetZone, dragData.key);
    } else if (
      dragData.kind === 'metric' &&
      (targetZone === 'values' || targetZone === 'summaryMetrics')
    ) {
      if (dragData.fromZone && dragData.fromZone !== targetZone) {
        const cleanedFrom = tab[dragData.fromZone].filter((m) => m !== dragData.key);
        const nextTarget = tab[targetZone].includes(dragData.key)
          ? tab[targetZone]
          : [...tab[targetZone], dragData.key];
        patchTab({
          [dragData.fromZone]: cleanedFrom,
          [targetZone]: nextTarget,
          customLeafOrder: [],
        });
      } else {
        addMetricTo(targetZone, dragData.key);
      }
    } else if (
      dragData.kind === 'bundle7' &&
      (targetZone === 'values' || targetZone === 'summaryMetrics')
    ) {
      addBundle7To(targetZone);
    }
    setDragData(null);
  };

  const handleReorderDropOnChip = (
    zone: 'rows' | 'columns' | 'values' | 'summaryMetrics',
    toIdx: number
  ) => {
    if (!dragData || dragData.kind === 'bundle7') return;
    if (dragData.fromZone !== zone || dragData.fromIdx === undefined) return;
    const fromIdx = dragData.fromIdx;
    if (fromIdx === toIdx) return;

    const list = [...(tab[zone] as any[])];
    const [moved] = list.splice(fromIdx, 1);
    list.splice(toIdx, 0, moved);
    patchTab({ [zone]: list, customLeafOrder: [], customRowOrder: [] } as any);
    setDragData(null);
    setDragOverZone(null);
  };

  // --- Formula Expression Helpers ---
  const insertIntoFormula = (snippet: string) => {
    const el = formulaInputRef.current;
    if (el) {
      const start = el.selectionStart ?? calcExpression.length;
      const end = el.selectionEnd ?? calcExpression.length;
      const next = calcExpression.slice(0, start) + snippet + calcExpression.slice(end);
      setCalcExpression(next);
      setTimeout(() => {
        el.focus();
        const cursor = start + snippet.length;
        el.setSelectionRange(cursor, cursor);
      }, 10);
    } else {
      setCalcExpression((prev) => `${prev}${prev && !prev.endsWith(' ') ? ' ' : ''}${snippet}`);
    }
  };

  const handleDropOnFormulaBox = (e: React.DragEvent) => {
    e.preventDefault();
    setFormulaDragOver(false);
    if (dragData && dragData.kind === 'metric' && !isCalcMetricKey(dragData.key)) {
      insertIntoFormula(`[${dragData.key}]`);
    }
    setDragData(null);
  };

  const handleAddCalculatedField = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanLabel = calcLabel.trim();
    const cleanExpr = calcExpression.trim();
    if (!cleanLabel || !cleanExpr) return;

    const id = `calc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const newField: CalculatedFieldDef = {
      id,
      label: cleanLabel,
      expression: cleanExpr,
      isPercentage: calcIsPct,
      tone: calcTone,
    };

    patchTab({
      calculatedFields: [...(tab.calculatedFields || []), newField],
      values: [...tab.values, `calc:${id}`],
      customLeafOrder: [],
    });
    setCalcLabel('');
    setCalcExpression('');
    setCalcIsPct(false);
  };

  const handleDeleteCalculatedField = (id: string) => {
    const mk: MetricKey = `calc:${id}`;
    patchTab({
      calculatedFields: (tab.calculatedFields || []).filter((c) => c.id !== id),
      values: tab.values.filter((m) => m !== mk),
      summaryMetrics: tab.summaryMetrics.filter((m) => m !== mk),
      customLeafOrder: [],
    });
  };

  // --- Palette Dimensions (only affects left browser; never resets right report!) ---
  const paletteDims: { key: DimensionKey; short: string; label: string }[] = useMemo(() => {
    if (paletteTab === 'distribution') {
      return DIST_DIM_KEYS.map((k) => ({
        key: k,
        short: DIST_DIMENSION_META[k].short,
        label: DIST_DIMENSION_META[k].label,
      }));
    }
    if (paletteTab === 'warehouse') {
      return WH_DIM_KEYS.map((k) => ({
        key: k,
        short: WH_DIMENSION_META[k].short,
        label: WH_DIMENSION_META[k].label,
      }));
    }
    return dbColumns.map((c) => ({
      key: `dbcol:${selectedDbTable}:${c.name}`,
      short: c.name,
      label: `${selectedDbTable}.${c.name}`,
    }));
  }, [paletteTab, dbColumns, selectedDbTable]);

  // Formula choices across ALL 3 sources so users can build cross-domain formulas!
  const formulaMetricChoices: { key: MetricKey; label: string }[] = useMemo(() => {
    if (formulaMetricGroup === 'dist') {
      return (Object.keys(DIST_METRIC_META) as DistMetricKey[]).map((k) => ({
        key: k,
        label: DIST_METRIC_META[k].short,
      }));
    }
    if (formulaMetricGroup === 'wh') {
      return (Object.keys(WH_METRIC_META) as WhMetricKey[]).map((k) => ({
        key: k,
        label: WH_METRIC_META[k].short,
      }));
    }
    if (!selectedDbTable) return [];
    const list: { key: MetricKey; label: string }[] = [
      { key: `db:${selectedDbTable}:count:*`, label: `Count(${selectedDbTable})` },
    ];
    for (const col of dbColumns) {
      if (col.isNumeric) {
        list.push({ key: `db:${selectedDbTable}:sum:${col.name}`, label: `SUM(${col.name})` });
        list.push({ key: `db:${selectedDbTable}:avg:${col.name}`, label: `AVG(${col.name})` });
      }
    }
    return list;
  }, [formulaMetricGroup, selectedDbTable, dbColumns]);

  // --- Per-Dimension Inline Filter Options ---
  const getFilterOptionsForDim = (dim: DimensionKey): { key: string; label: string }[] => {
    if (dim === 'dp') return dps.map((d) => ({ key: d.id, label: d.name }));
    if (dim === 'stream')
      return [
        { key: 'LPG', label: 'LPG Stream' },
        { key: 'NFI', label: 'NFI Stream' },
      ];
    if (dim === 'manifest_type') return manifestTypes.map((t) => ({ key: t.name, label: t.name }));
    if (dim === 'manifest')
      return manifests.slice(0, 200).map((m) => ({ key: m.id, label: m.title }));
    if (dim === 'product')
      return products.map((p) => ({
        key: p.id,
        label: `${p.name}${p.code ? ` [${p.code}]` : ''}`,
      }));
    if (dim === 'warehouse' || dim === 'from_wh' || dim === 'to_wh') {
      return warehouses.map((w) => ({
        key: w.id,
        label: `${w.name}${w.code ? ` [${w.code}]` : ''}`,
      }));
    }
    if (dim === 'partner') return partners.map((p) => ({ key: p.id, label: p.name }));
    if (dim === 'tx_type') return WH_TX_TYPE_OPTIONS.map((x) => ({ key: x, label: x }));
    if (dim === 'destination_type') return WH_DEST_TYPE_OPTIONS.map((x) => ({ key: x, label: x }));
    if (dim === 'cuboid_wh') return cuboidWarehouses.map((x) => ({ key: x, label: x }));
    return [];
  };

  const activeFilterOptions = useMemo(() => {
    if (!activeFilterDim) return [];
    const base = getFilterOptionsForDim(activeFilterDim);
    const q = filterSearch.trim().toLowerCase();
    return q ? base.filter((o) => o.label.toLowerCase().includes(q)) : base;
  }, [
    activeFilterDim,
    filterSearch,
    dps,
    manifestTypes,
    manifests,
    products,
    warehouses,
    partners,
    cuboidWarehouses,
  ]);

  const toggleDimFilterVal = (dim: DimensionKey, val: string) => {
    const cur = tab.dimFilters?.[dim] || [];
    const next = cur.includes(val) ? cur.filter((x) => x !== val) : [...cur, val];
    const nextFilters = { ...(tab.dimFilters || {}) };
    if (next.length === 0) delete nextFilters[dim];
    else nextFilters[dim] = next;
    patchTab({ dimFilters: nextFilters });
  };

  const activeFilterEntries = Object.entries(tab.dimFilters || {}).filter(
    ([, vals]) => Array.isArray(vals) && vals.length > 0
  );

  // --- Custom Merged Super-Header Handlers ---
  const handleAddMergedHeader = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = headerTitle.trim();
    if (!cleanTitle || selectedHeaderCols.length === 0) return;

    const newHeader: CustomMergedHeader = {
      id: `mh_${Date.now()}`,
      title: cleanTitle,
      targetColIds: [...selectedHeaderCols],
      tone: headerTone,
    };
    const selSet = new Set(selectedHeaderCols);
    const cleaned = (tab.customMergedHeaders || [])
      .map((h) => ({ ...h, targetColIds: h.targetColIds.filter((c) => !selSet.has(c)) }))
      .filter((h) => h.targetColIds.length > 0);

    patchTab({ customMergedHeaders: [...cleaned, newHeader] });
    setHeaderTitle('');
    setSelectedHeaderCols([]);
  };

  // --- Custom Sequence Reorder (Up/Down) ---
  const customSeqOptions = useMemo(() => {
    const base = getFilterOptionsForDim(customSeqDim);
    const saved = tab.customDimOrder?.[customSeqDim] || [];
    if (saved.length === 0) return base;
    const idxMap = new Map(saved.map((k, i) => [k, i]));
    return [...base].sort((a, b) => {
      const ia = idxMap.has(a.key) ? idxMap.get(a.key)! : 999999;
      const ib = idxMap.has(b.key) ? idxMap.get(b.key)! : 999999;
      return ia - ib;
    });
  }, [
    customSeqDim,
    tab.customDimOrder,
    dps,
    manifestTypes,
    products,
    manifests,
    warehouses,
    partners,
    cuboidWarehouses,
  ]);

  const moveCustomDimItem = (idx: number, dir: -1 | 1) => {
    const keys = customSeqOptions.map((o) => o.key);
    const nextKeys = moveItemInList(keys, idx, dir);
    patchTab({
      dimSortModes: { ...(tab.dimSortModes || {}), [customSeqDim]: 'custom' },
      customDimOrder: { ...(tab.customDimOrder || {}), [customSeqDim]: nextKeys },
    });
  };

  const resetCustomDimOrder = () => {
    const nextOrders = { ...(tab.customDimOrder || {}) };
    delete nextOrders[customSeqDim];
    patchTab({
      dimSortModes: { ...(tab.dimSortModes || {}), [customSeqDim]: 'db' },
      customDimOrder: nextOrders,
    });
  };

  const getMetricChipLabel = (mk: MetricKey): string =>
    resolveMetricDisplayInfo('unified', mk, 'Period', tab.calculatedFields || [], tab.dbTableName)
      .short;

  const getChipSourceBadge = (key: string, isMetric = false): { tag: string; cls: string } => {
    if (isCalcMetricKey(key)) return { tag: 'ƒx', cls: 'bg-violet-600 text-white' };
    if (isDbMetricKey(key) || isDbDimKey(key)) return { tag: 'DB', cls: 'bg-purple-600 text-white' };
    if (isMetric && key in WH_METRIC_META) return { tag: 'WH', cls: 'bg-emerald-600 text-white' };
    if (
      !isMetric &&
      key in WH_DIMENSION_META &&
      key !== 'product' &&
      key !== 'date' &&
      key !== 'month'
    ) {
      return { tag: 'WH', cls: 'bg-emerald-600 text-white' };
    }
    if (!isMetric && (key === 'product' || key === 'date' || key === 'month')) {
      return { tag: 'ALL', cls: 'bg-slate-600 text-white' };
    }
    return { tag: 'DIST', cls: 'bg-indigo-600 text-white' };
  };

  const renderMetricPoolChip = (
    mk: MetricKey,
    label: string,
    colorCls = 'bg-slate-50 border-slate-200 text-slate-800'
  ) => (
    <div
      key={mk}
      draggable
      onDragStart={() => setDragData({ kind: 'metric', key: mk })}
      onDragEnd={() => {
        setDragData(null);
        setDragOverZone(null);
      }}
      className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[10.5px] font-bold cursor-grab active:cursor-grabbing select-none hover:border-emerald-400 ${colorCls}`}
    >
      <GripVertical size={10} className="opacity-45" />
      <span>{label}</span>
      <button
        type="button"
        onClick={() => addMetricTo('values', mk)}
        className="px-1 rounded bg-emerald-600 text-white text-[9px] font-black hover:bg-emerald-700 cursor-pointer"
        title="Add to Values"
      >
        +V
      </button>
      {tab.columns.length > 0 && (
        <button
          type="button"
          onClick={() => addMetricTo('summaryMetrics', mk)}
          className="px-1 rounded bg-indigo-600 text-white text-[9px] font-black hover:bg-indigo-700 cursor-pointer"
          title="Add to Left Summary"
        >
          +S
        </button>
      )}
    </div>
  );

  return (
    <div className="bg-slate-50/95 border-b border-slate-200 p-3.5 sm:p-4 space-y-4">
      {/* Row 1: Tab Name, Custom Export Title & Unified Cross-Domain Presets */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 items-end pb-3 border-b border-slate-200">
        <div className="xl:col-span-3">
          <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
            Tab / Excel Sheet Name
          </label>
          <input
            type="text"
            value={tab.title}
            onChange={(e) => patchTab({ title: e.target.value })}
            placeholder="e.g. Monthly Combined Sheet"
            className="w-full px-3 py-2 rounded-xl bg-white border border-slate-300 text-xs font-black text-slate-900 outline-none focus:border-indigo-500"
          />
        </div>

        <div className="xl:col-span-4">
          <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
            Custom Export Report Title (Optional — Auto if blank)
          </label>
          <input
            type="text"
            value={tab.customReportTitle || ''}
            onChange={(e) => patchTab({ customReportTitle: e.target.value })}
            placeholder="e.g. Combined Distribution & Warehouse Stock Report"
            className="w-full px-3 py-2 rounded-xl bg-white border border-slate-300 text-xs font-bold text-slate-800 outline-none focus:border-indigo-500"
          />
        </div>

        <div className="xl:col-span-5 flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] font-black uppercase text-slate-500 inline-flex items-center gap-1">
            <Sparkles size={12} className="text-indigo-600" /> Presets:
          </span>
          <button
            type="button"
            onClick={() => applyPreset('dist_manifest7')}
            className="px-2 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-[10.5px] font-extrabold cursor-pointer"
          >
            Manifest 7-Col
          </button>
          <button
            type="button"
            onClick={() => applyPreset('cross_dp_wh_stock')}
            className="px-2 py-1 rounded-lg bg-gradient-to-r from-indigo-50 to-emerald-50 hover:from-indigo-100 hover:to-emerald-100 text-slate-900 border border-emerald-300 text-[10.5px] font-black cursor-pointer"
            title="Combines Distribution Qty & HH with Warehouse Entry, Transfer, Our WH Stock & CUBOID Stock in 1 table!"
          >
            ★ Dist + WH Combined
          </button>
          <button
            type="button"
            onClick={() => applyPreset('dist_daily_qty')}
            className="px-2 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-[10.5px] font-extrabold cursor-pointer"
          >
            Daily Matrix
          </button>
          <button
            type="button"
            onClick={() => applyPreset('dist_cri_combo')}
            className="px-2 py-1 rounded-lg bg-purple-50 hover:bg-purple-100 text-purple-800 border border-purple-200 text-[10.5px] font-extrabold cursor-pointer"
          >
            7-Col + Products
          </button>
          <button
            type="button"
            onClick={() => applyPreset('wh_cuboid_compare')}
            className="px-2 py-1 rounded-lg bg-teal-50 hover:bg-teal-100 text-teal-900 border border-teal-200 text-[10.5px] font-extrabold cursor-pointer"
          >
            WH vs CUBOID
          </button>
          <button
            type="button"
            onClick={() => applyPreset('wh_transfer_matrix')}
            className="px-2 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-[10.5px] font-extrabold cursor-pointer"
          >
            Transfer Matrix
          </button>
        </div>
      </div>

      {/* Row 2: LEFT = 3-Tab Cube Palette (NO RESET on switch) | RIGHT = Unified Single Report Format */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-start">
        {/* LEFT (5 cols): 3-Tab Source Palette */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
          {/* Palette Switcher Tabs (Only switches browsed fields — NEVER resets right-side report!) */}
          <div className="bg-slate-100 border-b border-slate-200 p-1.5 flex flex-wrap gap-1">
            <button
              type="button"
              onClick={() => {
                setPaletteTab('distribution');
                setActiveFilterDim(null);
              }}
              className={`flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-xl text-[11px] font-black transition cursor-pointer ${
                paletteTab === 'distribution'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'bg-white text-slate-700 hover:bg-indigo-50'
              }`}
            >
              <Truck size={12} />
              <span>Distribution</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setPaletteTab('warehouse');
                setActiveFilterDim(null);
              }}
              className={`flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-xl text-[11px] font-black transition cursor-pointer ${
                paletteTab === 'warehouse'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'bg-white text-slate-700 hover:bg-emerald-50'
              }`}
            >
              <Warehouse size={12} />
              <span>Warehouse</span>
            </button>
            {isSuperAdmin && directDbTables.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setPaletteTab('database');
                  setActiveFilterDim(null);
                }}
                className={`flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-xl text-[11px] font-black transition cursor-pointer ${
                  paletteTab === 'database'
                    ? 'bg-violet-600 text-white shadow-xs'
                    : 'bg-white text-slate-700 hover:bg-violet-50'
                }`}
              >
                <Database size={12} />
                <span>Database</span>
              </button>
            )}
          </div>

          <div className="p-3.5 space-y-3">
            <p className="text-[10.5px] font-semibold text-slate-500 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5">
              Mix freely: drag or add fields from <strong>Distribution</strong>,{' '}
              <strong>Warehouse</strong> &amp; <strong>Database</strong> into the{' '}
              <strong>same report</strong> on the right (switching tabs here never clears your
              layout).
            </p>

            {/* Direct DB Table Picker when browsing Database tab */}
            {paletteTab === 'database' && (
              <div>
                <label className="block text-[10px] font-black uppercase text-violet-800 mb-1">
                  Browse Database Table Columns
                </label>
                <select
                  value={selectedDbTable}
                  onChange={(e) => {
                    setSelectedDbTable(e.target.value);
                    patchTab({ dbTableName: e.target.value });
                  }}
                  className="w-full px-2.5 py-2 rounded-xl bg-violet-50 border border-violet-300 text-xs font-black text-violet-950 cursor-pointer"
                >
                  {(['Distribution', 'Warehouse', 'Master', 'Automation'] as const).map((cat) => {
                    const items = directDbTables.filter((t) => t.category === cat);
                    if (items.length === 0) return null;
                    return (
                      <optgroup key={cat} label={`${cat} Tables`}>
                        {items.map((t) => (
                          <option key={t.name} value={t.name}>
                            {t.label} ({t.name})
                          </option>
                        ))}
                      </optgroup>
                    );
                  })}
                </select>
              </div>
            )}

            {/* Dimensions */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <h3 className="text-[10.5px] font-black uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                  <LayoutGrid size={12} className="text-indigo-600" />
                  <span>1. Dimensions (Drag / +R / +C / Filter)</span>
                </h3>
                {loadingDbCols && <Loader2 size={12} className="animate-spin text-violet-600" />}
              </div>

              {dbInspectErr && (
                <p className="text-[11px] text-rose-600 font-bold mb-2">⚠️ {dbInspectErr}</p>
              )}

              <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto custom-scrollbar">
                {paletteDims.map((dim) => {
                  const inRows = tab.rows.includes(dim.key);
                  const inCols = tab.columns.includes(dim.key);
                  const filterCount = (tab.dimFilters?.[dim.key] || []).length;
                  const canInlineFilter =
                    !isDbDimKey(dim.key) && getFilterOptionsForDim(dim.key).length > 0;

                  return (
                    <div
                      key={dim.key}
                      draggable
                      onDragStart={() => setDragData({ kind: 'dim', key: dim.key })}
                      onDragEnd={() => {
                        setDragData(null);
                        setDragOverZone(null);
                      }}
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-bold cursor-grab active:cursor-grabbing select-none transition ${
                        inRows
                          ? 'bg-indigo-50 border-indigo-300 text-indigo-900'
                          : inCols
                          ? 'bg-sky-50 border-sky-300 text-sky-900'
                          : 'bg-slate-50 border-slate-200 text-slate-800 hover:border-indigo-400'
                      }`}
                    >
                      <GripVertical size={10} className="text-slate-400" />
                      <span>{dim.short}</span>
                      {canInlineFilter && (
                        <button
                          type="button"
                          onClick={() => {
                            setActiveFilterDim((prev) => (prev === dim.key ? null : dim.key));
                            setFilterSearch('');
                          }}
                          className={`px-1 py-0.5 rounded inline-flex items-center gap-0.5 text-[9px] font-black cursor-pointer ${
                            filterCount > 0 || activeFilterDim === dim.key
                              ? 'bg-amber-500 text-white'
                              : 'bg-white text-slate-600 border border-slate-300 hover:bg-amber-50'
                          }`}
                          title={`Filter ${dim.label}`}
                        >
                          <Filter size={9} />
                          {filterCount > 0 && <span>{filterCount}</span>}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => addDimensionTo('rows', dim.key)}
                        disabled={inRows}
                        className="px-1 py-0.2 rounded bg-indigo-600 text-white text-[9px] font-black hover:bg-indigo-700 disabled:opacity-25 cursor-pointer"
                        title="Add to Row Groups"
                      >
                        +R
                      </button>
                      <button
                        type="button"
                        onClick={() => addDimensionTo('columns', dim.key)}
                        disabled={inCols}
                        className="px-1 py-0.2 rounded bg-sky-600 text-white text-[9px] font-black hover:bg-sky-700 disabled:opacity-25 cursor-pointer"
                        title="Add to Column Groups"
                      >
                        +C
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Inline Folding Filter Panel */}
            {activeFilterDim && (
              <div className="p-3 rounded-xl bg-amber-50/70 border-2 border-amber-300 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-black text-amber-950 flex items-center gap-1.5">
                    <Filter size={12} />
                    Filter: {getDimensionLabel(activeFilterDim)} (
                    {(tab.dimFilters?.[activeFilterDim] || []).length || 'All'})
                  </span>
                  <button
                    type="button"
                    onClick={() => setActiveFilterDim(null)}
                    className="text-amber-900 font-black cursor-pointer"
                  >
                    ✕
                  </button>
                </div>

                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={filterSearch}
                    onChange={(e) => setFilterSearch(e.target.value)}
                    placeholder={`Search ${getDimensionLabel(activeFilterDim)}...`}
                    className="flex-1 px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-xs font-bold outline-none"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      patchTab({
                        dimFilters: {
                          ...(tab.dimFilters || {}),
                          [activeFilterDim]: activeFilterOptions.map((o) => o.key),
                        },
                      })
                    }
                    className="px-2 py-1 rounded-lg bg-emerald-600 text-white text-[10px] font-black cursor-pointer"
                  >
                    Select Shown
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const next = { ...(tab.dimFilters || {}) };
                      delete next[activeFilterDim];
                      patchTab({ dimFilters: next });
                    }}
                    className="px-2 py-1 rounded-lg bg-white border border-rose-300 text-rose-700 text-[10px] font-black cursor-pointer"
                  >
                    All
                  </button>
                </div>

                <div className="max-h-36 overflow-y-auto custom-scrollbar flex flex-wrap gap-1 bg-white p-2 rounded-lg border border-amber-200">
                  {activeFilterOptions.length === 0 ? (
                    <span className="text-[11px] text-slate-400 italic">
                      No options match search.
                    </span>
                  ) : (
                    activeFilterOptions.map((opt) => {
                      const checked = (tab.dimFilters?.[activeFilterDim] || []).includes(opt.key);
                      return (
                        <label
                          key={opt.key}
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10.5px] font-bold cursor-pointer ${
                            checked
                              ? 'bg-amber-500 text-white border-amber-600'
                              : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-amber-50'
                          }`}
                        >
                          <input
                            type="checkbox"
                            className="hidden"
                            checked={checked}
                            onChange={() => toggleDimFilterVal(activeFilterDim, opt.key)}
                          />
                          <span className="truncate max-w-[200px]">{opt.label}</span>
                        </label>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {/* Metrics Pool for Currently Browsed Palette Tab */}
            <div className="border-t border-slate-100 pt-2.5 space-y-2">
              <h3 className="text-[10.5px] font-black uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                <Sigma size={12} className="text-emerald-600" />
                <span>2. Metrics Cubes (Drag or +V / +S)</span>
              </h3>

              {paletteTab === 'distribution' && (
                <div className="space-y-2 max-h-60 overflow-y-auto custom-scrollbar pr-0.5">
                  <div className="p-2 rounded-xl bg-indigo-50/60 border border-indigo-200 space-y-1.5">
                    <div
                      draggable
                      onDragStart={() => setDragData({ kind: 'bundle7' })}
                      onDragEnd={() => {
                        setDragData(null);
                        setDragOverZone(null);
                      }}
                      className="flex items-center justify-between gap-2 cursor-grab active:cursor-grabbing"
                    >
                      <span className="text-[10.5px] font-black text-indigo-950">
                        📦 Manifest Progress (7-Col HH Bundle)
                      </span>
                      <div className="flex gap-1">
                        <button
                          type="button"
                          onClick={() => addBundle7To('values')}
                          className="px-2 py-0.5 rounded bg-emerald-600 text-white text-[9.5px] font-black cursor-pointer"
                        >
                          +All 7 to V
                        </button>
                        {tab.columns.length > 0 && (
                          <button
                            type="button"
                            onClick={() => addBundle7To('summaryMetrics')}
                            className="px-2 py-0.5 rounded bg-indigo-600 text-white text-[9.5px] font-black cursor-pointer"
                          >
                            +All 7 to S
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {SEVEN_COL_METRICS.map((mk) =>
                        renderMetricPoolChip(
                          mk,
                          DIST_METRIC_META[mk].short,
                          'bg-white border-indigo-200 text-indigo-950'
                        )
                      )}
                    </div>
                  </div>

                  <div className="p-2 rounded-xl bg-emerald-50/50 border border-emerald-200 space-y-1.5">
                    <span className="block text-[10px] font-black uppercase text-emerald-900">
                      <Package size={10} className="inline mr-1" />
                      Product Distributed Quantity (Units)
                    </span>
                    <div className="flex flex-wrap gap-1">
                      {DIST_QTY_METRICS.map((mk) =>
                        renderMetricPoolChip(
                          mk,
                          DIST_METRIC_META[mk].short,
                          'bg-white border-emerald-200 text-emerald-950'
                        )
                      )}
                    </div>
                  </div>

                  <div className="p-2 rounded-xl bg-sky-50/50 border border-sky-200 space-y-1.5">
                    <span className="block text-[10px] font-black uppercase text-sky-900">
                      Distributed Item HH &amp; Manifest HH
                    </span>
                    <div className="flex flex-wrap gap-1">
                      {DIST_HH_METRICS.map((mk) =>
                        renderMetricPoolChip(
                          mk,
                          DIST_METRIC_META[mk].short,
                          'bg-white border-sky-200 text-sky-950'
                        )
                      )}
                    </div>
                  </div>

                  <div className="p-2 rounded-xl bg-orange-50/50 border border-orange-200 space-y-1.5">
                    <span className="block text-[10px] font-black uppercase text-orange-900">
                      LPG Refill Targets &amp; Backlog
                    </span>
                    <div className="flex flex-wrap gap-1">
                      {DIST_REFILL_METRICS.map((mk) =>
                        renderMetricPoolChip(
                          mk,
                          DIST_METRIC_META[mk].short,
                          'bg-white border-orange-200 text-orange-950'
                        )
                      )}
                    </div>
                  </div>
                </div>
              )}

              {paletteTab === 'warehouse' && (
                <div className="space-y-2 max-h-60 overflow-y-auto custom-scrollbar pr-0.5">
                  <div className="p-2 rounded-xl bg-emerald-50/50 border border-emerald-200 space-y-1.5">
                    <span className="block text-[10px] font-black uppercase text-emerald-900">
                      Warehouse Transactions (Entry / Transfer / Gap / Dist Out)
                    </span>
                    <div className="flex flex-wrap gap-1">
                      {WH_TX_METRICS.map((mk) =>
                        renderMetricPoolChip(
                          mk,
                          WH_METRIC_META[mk].short,
                          'bg-white border-emerald-200 text-emerald-950'
                        )
                      )}
                    </div>
                  </div>

                  <div className="p-2 rounded-xl bg-indigo-50/50 border border-indigo-200 space-y-1.5">
                    <span className="block text-[10px] font-black uppercase text-indigo-900">
                      Live Inventory &amp; CUBOID Auto-Saved Stock
                    </span>
                    <div className="flex flex-wrap gap-1">
                      {WH_STOCK_METRICS.map((mk) =>
                        renderMetricPoolChip(
                          mk,
                          WH_METRIC_META[mk].short,
                          'bg-white border-indigo-200 text-indigo-950'
                        )
                      )}
                    </div>
                  </div>
                </div>
              )}

              {paletteTab === 'database' && selectedDbTable && (
                <div className="p-2 rounded-xl bg-violet-50/50 border border-violet-200 space-y-1.5 max-h-52 overflow-y-auto custom-scrollbar">
                  <span className="block text-[10px] font-black uppercase text-violet-900">
                    Table Aggregations ({selectedDbTable})
                  </span>
                  <div className="flex flex-wrap gap-1">
                    {renderMetricPoolChip(
                      `db:${selectedDbTable}:count:*`,
                      `Count(${selectedDbTable})`,
                      'bg-white border-violet-200 text-violet-950'
                    )}
                    {dbColumns
                      .filter((c) => c.isNumeric)
                      .flatMap((c) => [
                        renderMetricPoolChip(
                          `db:${selectedDbTable}:sum:${c.name}`,
                          `SUM(${c.name})`,
                          'bg-white border-emerald-200 text-emerald-950'
                        ),
                        renderMetricPoolChip(
                          `db:${selectedDbTable}:avg:${c.name}`,
                          `AVG(${c.name})`,
                          'bg-white border-sky-200 text-sky-950'
                        ),
                        renderMetricPoolChip(
                          `db:${selectedDbTable}:max:${c.name}`,
                          `MAX(${c.name})`,
                          'bg-white border-amber-200 text-amber-950'
                        ),
                      ])}
                  </div>
                </div>
              )}

              {/* Custom Calculated Formula Chips (always visible across all palette tabs) */}
              {(tab.calculatedFields || []).length > 0 && (
                <div className="p-2 rounded-xl bg-violet-50 border border-violet-200 space-y-1">
                  <span className="block text-[10px] font-black uppercase text-violet-900">
                    Custom Formula Columns
                  </span>
                  <div className="flex flex-wrap gap-1">
                    {(tab.calculatedFields || []).map((cf) =>
                      renderMetricPoolChip(
                        `calc:${cf.id}`,
                        `ƒx ${cf.label}`,
                        'bg-white border-violet-300 text-violet-950'
                      )
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* RIGHT (7 cols): ONE UNIFIED REPORT FORMAT (Accepts All 3 Sources Simultaneously!) */}
        <div className="lg:col-span-7 space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {/* ZONE 1: UNLIMITED ROW GROUPS */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragOverZone('rows');
              }}
              onDragLeave={() => setDragOverZone(null)}
              onDrop={(e) => {
                e.preventDefault();
                handleDropOnZone('rows');
              }}
              className={`bg-white rounded-2xl border-2 p-3 min-h-[126px] transition ${
                dragOverZone === 'rows' ? 'border-indigo-500 bg-indigo-50/40' : 'border-slate-200'
              }`}
            >
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] font-black uppercase text-indigo-900 flex items-center gap-1.5">
                  <Rows size={13} className="text-indigo-600" />
                  Row Groups ({tab.rows.length} • Unlimited)
                </span>
                {tab.rows.length > 0 && (
                  <button
                    type="button"
                    onClick={() => patchTab({ rows: [], customRowOrder: [] })}
                    className="text-[10px] font-bold text-rose-600 hover:underline cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>

              <div className="space-y-1.5">
                {tab.rows.length === 0 ? (
                  <p className="text-[11px] text-slate-400 italic py-4 text-center">
                    Drop Dimensions from Distribution, Warehouse or Database here
                  </p>
                ) : (
                  tab.rows.map((dim, idx) => {
                    const fCount = (tab.dimFilters?.[dim] || []).length;
                    const srcBadge = getChipSourceBadge(dim, false);
                    return (
                      <div
                        key={dim}
                        draggable
                        onDragStart={() =>
                          setDragData({ kind: 'dim', key: dim, fromZone: 'rows', fromIdx: idx })
                        }
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          handleReorderDropOnChip('rows', idx);
                        }}
                        className="flex items-center justify-between gap-1 px-2 py-1.5 rounded-xl bg-indigo-50/70 border border-indigo-200 text-xs font-extrabold text-indigo-950 cursor-move"
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <GripVertical size={11} className="text-indigo-400 shrink-0" />
                          <span className={`text-[8.5px] font-black px-1 py-0.2 rounded ${srcBadge.cls}`}>
                            {srcBadge.tag}
                          </span>
                          <span className="truncate">{getDimensionLabel(dim)}</span>
                          {fCount > 0 && (
                            <span className="text-[9px] px-1.5 py-0.2 rounded-full bg-amber-500 text-white font-black">
                              {fCount}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <select
                            value={tab.dimSortModes?.[dim] || 'db'}
                            onChange={(e) =>
                              patchTab({
                                dimSortModes: {
                                  ...(tab.dimSortModes || {}),
                                  [dim]: e.target.value as DimSortMode,
                                },
                              })
                            }
                            className="text-[9.5px] font-bold px-1 py-0.5 rounded bg-white border border-indigo-200 cursor-pointer"
                          >
                            <option value="db">DB Seq</option>
                            <option value="asc">A→Z</option>
                            <option value="desc">Z→A</option>
                            <option value="custom">Custom</option>
                          </select>
                          <button
                            type="button"
                            onClick={() => patchTab({ rows: moveItemInList(tab.rows, idx, -1) })}
                            disabled={idx === 0}
                            className="p-0.5 rounded bg-white border border-indigo-200 text-indigo-700 disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowUp size={10} />
                          </button>
                          <button
                            type="button"
                            onClick={() => patchTab({ rows: moveItemInList(tab.rows, idx, 1) })}
                            disabled={idx === tab.rows.length - 1}
                            className="p-0.5 rounded bg-white border border-indigo-200 text-indigo-700 disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowDown size={10} />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeDimensionFrom('rows', dim)}
                            className="p-0.5 rounded bg-rose-50 text-rose-600 hover:bg-rose-600 hover:text-white cursor-pointer"
                          >
                            <X size={10} />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* ZONE 2: UNLIMITED COLUMN GROUPS */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragOverZone('columns');
              }}
              onDragLeave={() => setDragOverZone(null)}
              onDrop={(e) => {
                e.preventDefault();
                handleDropOnZone('columns');
              }}
              className={`bg-white rounded-2xl border-2 p-3 min-h-[126px] transition ${
                dragOverZone === 'columns' ? 'border-sky-500 bg-sky-50/40' : 'border-slate-200'
              }`}
            >
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] font-black uppercase text-sky-900 flex items-center gap-1.5">
                  <Columns size={13} className="text-sky-600" />
                  Column Groups ({tab.columns.length} • Unlimited)
                </span>
                {tab.columns.length > 0 && (
                  <button
                    type="button"
                    onClick={() => patchTab({ columns: [], customLeafOrder: [] })}
                    className="text-[10px] font-bold text-rose-600 hover:underline cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>

              <div className="space-y-1.5">
                {tab.columns.length === 0 ? (
                  <p className="text-[11px] text-slate-400 italic py-4 text-center">
                    Optional — Drop Date, Month, Product, WH or Type to pivot
                  </p>
                ) : (
                  tab.columns.map((dim, idx) => {
                    const fCount = (tab.dimFilters?.[dim] || []).length;
                    const srcBadge = getChipSourceBadge(dim, false);
                    return (
                      <div
                        key={dim}
                        draggable
                        onDragStart={() =>
                          setDragData({ kind: 'dim', key: dim, fromZone: 'columns', fromIdx: idx })
                        }
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          handleReorderDropOnChip('columns', idx);
                        }}
                        className="flex items-center justify-between gap-1 px-2 py-1.5 rounded-xl bg-sky-50/70 border border-sky-200 text-xs font-extrabold text-sky-950 cursor-move"
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <GripVertical size={11} className="text-sky-400 shrink-0" />
                          <span className={`text-[8.5px] font-black px-1 py-0.2 rounded ${srcBadge.cls}`}>
                            {srcBadge.tag}
                          </span>
                          <span className="truncate">{getDimensionLabel(dim)}</span>
                          {fCount > 0 && (
                            <span className="text-[9px] px-1.5 py-0.2 rounded-full bg-amber-500 text-white font-black">
                              {fCount}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <select
                            value={tab.dimSortModes?.[dim] || 'db'}
                            onChange={(e) =>
                              patchTab({
                                dimSortModes: {
                                  ...(tab.dimSortModes || {}),
                                  [dim]: e.target.value as DimSortMode,
                                },
                              })
                            }
                            className="text-[9.5px] font-bold px-1 py-0.5 rounded bg-white border border-sky-200 cursor-pointer"
                          >
                            <option value="db">DB Seq</option>
                            <option value="asc">A→Z</option>
                            <option value="desc">Z→A</option>
                            <option value="custom">Custom</option>
                          </select>
                          <button
                            type="button"
                            onClick={() => patchTab({ columns: moveItemInList(tab.columns, idx, -1) })}
                            disabled={idx === 0}
                            className="p-0.5 rounded bg-white border border-sky-200 text-sky-700 disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowUp size={10} />
                          </button>
                          <button
                            type="button"
                            onClick={() => patchTab({ columns: moveItemInList(tab.columns, idx, 1) })}
                            disabled={idx === tab.columns.length - 1}
                            className="p-0.5 rounded bg-white border border-sky-200 text-sky-700 disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowDown size={10} />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeDimensionFrom('columns', dim)}
                            className="p-0.5 rounded bg-rose-50 text-rose-600 hover:bg-rose-600 hover:text-white cursor-pointer"
                          >
                            <X size={10} />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* ZONE 3: UNLIMITED VALUES (MIX DISTRIBUTION + WAREHOUSE + DATABASE + FORMULAS) */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragOverZone('values');
              }}
              onDragLeave={() => setDragOverZone(null)}
              onDrop={(e) => {
                e.preventDefault();
                handleDropOnZone('values');
              }}
              className={`bg-white rounded-2xl border-2 p-3 min-h-[110px] transition ${
                tab.columns.length === 0 ? 'md:col-span-2' : ''
              } ${
                dragOverZone === 'values'
                  ? 'border-emerald-500 bg-emerald-50/40'
                  : 'border-slate-200'
              }`}
            >
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] font-black uppercase text-emerald-900 flex items-center gap-1.5">
                  <Sigma size={13} className="text-emerald-600" />
                  Values / Cell Metrics ({tab.values.length} • Mix Any Source)
                </span>
                {tab.values.length > 0 && (
                  <button
                    type="button"
                    onClick={() => patchTab({ values: [], customLeafOrder: [] })}
                    className="text-[10px] font-bold text-rose-600 hover:underline cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>

              <div className="flex flex-wrap gap-1.5">
                {tab.values.length === 0 ? (
                  <p className="text-[11px] text-slate-400 italic py-2">
                    Drop Metrics from Distribution, Warehouse, Database, or Formula Box here
                  </p>
                ) : (
                  tab.values.map((mk, idx) => {
                    const srcBadge = getChipSourceBadge(mk, true);
                    return (
                      <div
                        key={`${mk}_${idx}`}
                        draggable
                        onDragStart={() =>
                          setDragData({ kind: 'metric', key: mk, fromZone: 'values', fromIdx: idx })
                        }
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          handleReorderDropOnChip('values', idx);
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border bg-slate-50 border-slate-200 text-slate-900 text-[11px] font-extrabold cursor-move hover:border-emerald-400"
                      >
                        <GripVertical size={10} className="opacity-45" />
                        <span className={`text-[8px] font-black px-1 py-0.2 rounded ${srcBadge.cls}`}>
                          {srcBadge.tag}
                        </span>
                        <span>{getMetricChipLabel(mk)}</span>
                        <button
                          type="button"
                          onClick={() =>
                            patchTab({
                              values: moveItemInList(tab.values, idx, -1),
                              customLeafOrder: [],
                            })
                          }
                          disabled={idx === 0}
                          className="p-0.5 rounded hover:bg-white disabled:opacity-25 cursor-pointer"
                        >
                          <ArrowLeft size={10} />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            patchTab({
                              values: moveItemInList(tab.values, idx, 1),
                              customLeafOrder: [],
                            })
                          }
                          disabled={idx === tab.values.length - 1}
                          className="p-0.5 rounded hover:bg-white disabled:opacity-25 cursor-pointer"
                        >
                          <ArrowRight size={10} />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeMetricFrom('values', mk)}
                          className="text-rose-500 hover:text-rose-700 cursor-pointer"
                        >
                          <X size={11} />
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* ZONE 4: LEFT FIXED SUMMARY (When Pivot Columns exist) */}
            {tab.columns.length > 0 && (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOverZone('summaryMetrics');
                }}
                onDragLeave={() => setDragOverZone(null)}
                onDrop={(e) => {
                  e.preventDefault();
                  handleDropOnZone('summaryMetrics');
                }}
                className={`bg-white rounded-2xl border-2 p-3 min-h-[110px] transition ${
                  dragOverZone === 'summaryMetrics'
                    ? 'border-indigo-500 bg-indigo-50/40'
                    : 'border-slate-200'
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] font-black uppercase text-indigo-900">
                    Left Fixed Summary ({tab.summaryMetrics.length})
                  </span>
                  {tab.summaryMetrics.length > 0 && (
                    <button
                      type="button"
                      onClick={() => patchTab({ summaryMetrics: [], customLeafOrder: [] })}
                      className="text-[10px] font-bold text-rose-600 hover:underline cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {tab.summaryMetrics.length === 0 ? (
                    <p className="text-[11px] text-slate-400 italic py-2">
                      Optional — Place 7-Col HH or WH Stock left of pivot columns
                    </p>
                  ) : (
                    tab.summaryMetrics.map((mk, idx) => {
                      const srcBadge = getChipSourceBadge(mk, true);
                      return (
                        <div
                          key={`${mk}_${idx}`}
                          draggable
                          onDragStart={() =>
                            setDragData({
                              kind: 'metric',
                              key: mk,
                              fromZone: 'summaryMetrics',
                              fromIdx: idx,
                            })
                          }
                          onDragOver={(e) => e.preventDefault()}
                          onDrop={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            handleReorderDropOnChip('summaryMetrics', idx);
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-indigo-50 border border-indigo-200 text-[11px] font-extrabold text-indigo-950 cursor-move"
                        >
                          <span className={`text-[8px] font-black px-1 py-0.2 rounded ${srcBadge.cls}`}>
                            {srcBadge.tag}
                          </span>
                          <span>{getMetricChipLabel(mk)}</span>
                          <button
                            type="button"
                            onClick={() =>
                              patchTab({
                                summaryMetrics: moveItemInList(tab.summaryMetrics, idx, -1),
                                customLeafOrder: [],
                              })
                            }
                            disabled={idx === 0}
                            className="p-0.5 rounded hover:bg-white disabled:opacity-25 cursor-pointer"
                          >
                            <ArrowLeft size={10} />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              patchTab({
                                summaryMetrics: moveItemInList(tab.summaryMetrics, idx, 1),
                                customLeafOrder: [],
                              })
                            }
                            disabled={idx === tab.summaryMetrics.length - 1}
                            className="p-0.5 rounded hover:bg-white disabled:opacity-25 cursor-pointer"
                          >
                            <ArrowRight size={10} />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeMetricFrom('summaryMetrics', mk)}
                            className="text-rose-500 hover:text-rose-700 cursor-pointer"
                          >
                            <X size={11} />
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Active Filters Quick Chips Bar */}
          {activeFilterEntries.length > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-[10px] font-black uppercase text-amber-900">
                Active Filters:
              </span>
              {activeFilterEntries.map(([dim, vals]) => (
                <span
                  key={dim}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white border border-amber-300 text-amber-950 text-[11px] font-extrabold"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setActiveFilterDim(dim);
                      setFilterSearch('');
                    }}
                    className="hover:underline cursor-pointer"
                  >
                    {getDimensionLabel(dim)}: {vals.length} selected
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const next = { ...(tab.dimFilters || {}) };
                      delete next[dim];
                      patchTab({ dimFilters: next });
                    }}
                    className="text-rose-500 hover:text-rose-700 cursor-pointer"
                  >
                    <X size={11} />
                  </button>
                </span>
              ))}
              <button
                type="button"
                onClick={() => patchTab({ dimFilters: {} })}
                className="ml-auto text-[10.5px] font-extrabold text-rose-700 hover:underline cursor-pointer"
              >
                Clear All
              </button>
            </div>
          )}

          {/* Front-line Totals & Subtotals Controls */}
          <div className="bg-white rounded-2xl border border-slate-200 px-3.5 py-2.5 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
            <span className="text-[10.5px] font-black uppercase text-slate-500">Totals:</span>
            <label className="inline-flex items-center gap-1.5 font-bold text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={tab.showRowGroupTotals}
                onChange={(e) => patchTab({ showRowGroupTotals: e.target.checked })}
                className="w-3.5 h-3.5 accent-indigo-600 rounded"
              />
              <span>Row Group Subtotal</span>
            </label>
            <label className="inline-flex items-center gap-1.5 font-bold text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={tab.showColGroupTotals}
                onChange={(e) => patchTab({ showColGroupTotals: e.target.checked })}
                className="w-3.5 h-3.5 accent-sky-600 rounded"
              />
              <span>Col Group Subtotal</span>
            </label>
            <label className="inline-flex items-center gap-1.5 font-bold text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={tab.showRowTotal}
                onChange={(e) => patchTab({ showRowTotal: e.target.checked })}
                className="w-3.5 h-3.5 accent-emerald-600 rounded"
              />
              <span>Row Total (Right)</span>
            </label>
            <label className="inline-flex items-center gap-1.5 font-bold text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={tab.showColTotal}
                onChange={(e) => patchTab({ showColTotal: e.target.checked })}
                className="w-3.5 h-3.5 accent-emerald-600 rounded"
              />
              <span>Grand Total (Bottom)</span>
            </label>
            <label className="inline-flex items-center gap-1.5 font-bold text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={tab.hideZeroRows}
                onChange={(e) => patchTab({ hideZeroRows: e.target.checked })}
                className="w-3.5 h-3.5 accent-slate-700 rounded"
              />
              <span>Hide Zero Rows</span>
            </label>
          </div>
        </div>
      </div>

      {/* Row 3: Foldable Advanced Toolbars */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setOpenCalcCube((v) => !v)}
          className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-extrabold transition cursor-pointer ${
            openCalcCube
              ? 'bg-violet-600 text-white border-violet-600'
              : 'bg-white text-violet-900 border-violet-200 hover:bg-violet-50'
          }`}
        >
          <Calculator size={14} />
          <span>
            Interactive Cross-Domain Formula Box ({(tab.calculatedFields || []).length})
          </span>
          {openCalcCube ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
        </button>

        <button
          type="button"
          onClick={() => setOpenMergedHeaders((v) => !v)}
          className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-extrabold transition cursor-pointer ${
            openMergedHeaders
              ? 'bg-indigo-600 text-white border-indigo-600'
              : 'bg-white text-indigo-900 border-indigo-200 hover:bg-indigo-50'
          }`}
        >
          <Layers size={14} />
          <span>
            Manual Merged Super-Headers ({(tab.customMergedHeaders || []).length})
          </span>
          {openMergedHeaders ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
        </button>

        <button
          type="button"
          onClick={() => setOpenCustomSeq((v) => !v)}
          className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-extrabold transition cursor-pointer ${
            openCustomSeq
              ? 'bg-slate-900 text-white border-slate-900'
              : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-100'
          }`}
        >
          <Sliders size={14} />
          <span>Custom Value Sequence (Up/Down)</span>
          {openCustomSeq ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
        </button>
      </div>

      {/* FOLDABLE 1: INTERACTIVE CROSS-DOMAIN FORMULA EXPRESSION BOX */}
      {openCalcCube && (
        <div className="bg-white rounded-2xl border-2 border-violet-200 p-4 shadow-sm space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
            <div>
              <h4 className="font-black text-violet-950 text-sm">
                Calculation Cube — Cross-Domain Formula Box (Drag or Click Metrics + Operators)
              </h4>
              <p className="text-[11px] text-slate-500">
                Combine Distribution, Warehouse &amp; Database metrics freely — e.g.{' '}
                <code>[our_wh_stock] - [distributed_qty]</code> or{' '}
                <code>([range_achieved] / [range_target]) * 100</code>.
              </p>
            </div>
            <div className="flex flex-wrap gap-1">
              <button
                type="button"
                onClick={() => {
                  setCalcLabel('Remaining HH');
                  setCalcExpression('[range_target] - [range_achieved]');
                  setCalcIsPct(false);
                }}
                className="px-2 py-1 rounded-lg bg-violet-50 text-violet-800 border border-violet-200 text-[10px] font-extrabold cursor-pointer"
              >
                + Remaining HH
              </button>
              <button
                type="button"
                onClick={() => {
                  setCalcLabel('Stock Coverage %');
                  setCalcExpression('([our_wh_stock] / [range_target]) * 100');
                  setCalcIsPct(true);
                }}
                className="px-2 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-extrabold cursor-pointer"
              >
                + Stock Coverage %
              </button>
              <button
                type="button"
                onClick={() => {
                  setCalcLabel('Qty per HH');
                  setCalcExpression('[distributed_qty] / [item_hh]');
                  setCalcIsPct(false);
                }}
                className="px-2 py-1 rounded-lg bg-sky-50 text-sky-800 border border-sky-200 text-[10px] font-extrabold cursor-pointer"
              >
                + Qty / HH
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-1">
              <span className="text-[10px] font-black uppercase text-slate-500 mr-1">
                Operators:
              </span>
              {[' + ', ' - ', ' * ', ' / ', '(', ')', 'SUM(', 'MAX(', 'MIN(', 'ABS(', ', '].map(
                (tok) => (
                  <button
                    key={tok}
                    type="button"
                    onClick={() => insertIntoFormula(tok)}
                    className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-indigo-700 text-white font-mono font-black text-xs cursor-pointer"
                  >
                    {tok.trim()}
                  </button>
                )
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-black uppercase text-slate-500">
                Insert Metric From:
              </span>
              <button
                type="button"
                onClick={() => setFormulaMetricGroup('dist')}
                className={`px-2 py-0.5 rounded-lg text-[10px] font-black cursor-pointer ${
                  formulaMetricGroup === 'dist'
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-100 text-slate-700'
                }`}
              >
                Distribution
              </button>
              <button
                type="button"
                onClick={() => setFormulaMetricGroup('wh')}
                className={`px-2 py-0.5 rounded-lg text-[10px] font-black cursor-pointer ${
                  formulaMetricGroup === 'wh'
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-100 text-slate-700'
                }`}
              >
                Warehouse
              </button>
              {isSuperAdmin && (
                <button
                  type="button"
                  onClick={() => setFormulaMetricGroup('db')}
                  className={`px-2 py-0.5 rounded-lg text-[10px] font-black cursor-pointer ${
                    formulaMetricGroup === 'db'
                      ? 'bg-violet-600 text-white'
                      : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  Database ({selectedDbTable})
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1">
              {formulaMetricChoices.map((mc) => (
                <button
                  key={mc.key}
                  type="button"
                  onClick={() => insertIntoFormula(`[${mc.key}]`)}
                  className="px-2 py-1 rounded-lg bg-violet-50 hover:bg-violet-600 hover:text-white border border-violet-200 text-violet-900 text-[10.5px] font-bold transition cursor-pointer"
                >
                  + {mc.label}
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={handleAddCalculatedField} className="space-y-2.5">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
              <div className="md:col-span-4">
                <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                  Formula Column Name *
                </label>
                <input
                  type="text"
                  value={calcLabel}
                  onChange={(e) => setCalcLabel(e.target.value)}
                  required
                  placeholder="e.g. Stock After Distribution"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 font-bold"
                />
              </div>

              <div className="md:col-span-3 flex items-center gap-3 pb-1.5">
                <label className="inline-flex items-center gap-1.5 font-extrabold text-violet-900 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={calcIsPct}
                    onChange={(e) => setCalcIsPct(e.target.checked)}
                    className="w-4 h-4 accent-violet-600 rounded"
                  />
                  <span>Display as %</span>
                </label>
                <select
                  value={calcTone}
                  onChange={(e) => setCalcTone(e.target.value as MetricTone)}
                  className="px-2 py-1.5 rounded-lg border border-slate-300 font-bold cursor-pointer"
                >
                  <option value="violet">Violet</option>
                  <option value="indigo">Indigo</option>
                  <option value="emerald">Emerald</option>
                  <option value="amber">Amber</option>
                  <option value="sky">Sky</option>
                </select>
              </div>

              <div className="md:col-span-5 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCalcExpression('')}
                  className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold cursor-pointer"
                >
                  Clear Formula
                </button>
                <button
                  type="submit"
                  disabled={!calcLabel.trim() || !calcExpression.trim()}
                  className="px-5 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white font-black disabled:opacity-45 inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus size={14} /> Add Formula Column
                </button>
              </div>
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setFormulaDragOver(true);
              }}
              onDragLeave={() => setFormulaDragOver(false)}
              onDrop={handleDropOnFormulaBox}
              className={`rounded-xl border-2 transition ${
                formulaDragOver
                  ? 'border-violet-600 bg-violet-50'
                  : 'border-violet-200 bg-slate-50'
              }`}
            >
              <textarea
                ref={formulaInputRef}
                rows={2}
                value={calcExpression}
                onChange={(e) => setCalcExpression(e.target.value)}
                placeholder="Type formula or drag-and-drop any metric chip here... e.g. [our_wh_stock] - [distributed_qty]"
                className="w-full p-3 bg-transparent font-mono text-xs font-bold text-slate-900 outline-none resize-none"
              />
            </div>
          </form>

          {(tab.calculatedFields || []).length > 0 && (
            <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
              {(tab.calculatedFields || []).map((cf) => (
                <div
                  key={cf.id}
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-violet-50 border border-violet-200 text-violet-950 font-bold"
                >
                  <span>
                    ƒx <strong>{cf.label}</strong> ={' '}
                    <code className="text-[10.5px] bg-white px-1.5 py-0.5 rounded border border-violet-200">
                      {cf.expression}
                    </code>
                    {cf.isPercentage && ' (%)'}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleDeleteCalculatedField(cf.id)}
                    className="text-rose-500 hover:text-rose-700 cursor-pointer"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* FOLDABLE 2: MANUAL MERGED SUPER-HEADERS */}
      {openMergedHeaders && (
        <div className="bg-white rounded-2xl border-2 border-indigo-200 p-4 shadow-sm space-y-3 text-xs">
          <div>
            <h4 className="font-black text-indigo-950 text-sm">
              Manual Merged Super-Headers (e.g., &ldquo;CRI&rdquo; merged above all CRI columns)
            </h4>
            <p className="text-[11px] text-slate-500">
              Generate report once, then select any adjacent columns below to merge under a custom
              top header in both table &amp; Excel/PDF export.
            </p>
          </div>

          {currentLeafColumns.length === 0 ? (
            <p className="text-amber-800 font-bold bg-amber-50 p-3 rounded-xl border border-amber-200">
              Click &ldquo;Generate Report&rdquo; first so the generated columns appear here for
              header merging.
            </p>
          ) : (
            <form onSubmit={handleAddMergedHeader} className="space-y-2.5">
              <div className="flex flex-wrap gap-2 items-end">
                <div className="flex-1 min-w-[200px]">
                  <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                    Merged Header Text *
                  </label>
                  <input
                    type="text"
                    value={headerTitle}
                    onChange={(e) => setHeaderTitle(e.target.value)}
                    required
                    placeholder="e.g. CRI"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 font-black"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                    Color
                  </label>
                  <select
                    value={headerTone}
                    onChange={(e) => setHeaderTone(e.target.value as any)}
                    className="px-3 py-2 rounded-xl border border-slate-300 font-bold cursor-pointer"
                  >
                    <option value="indigo">Indigo</option>
                    <option value="emerald">Emerald</option>
                    <option value="amber">Amber</option>
                    <option value="sky">Sky</option>
                    <option value="slate">Dark Slate</option>
                  </select>
                </div>
                <button
                  type="submit"
                  disabled={!headerTitle.trim() || selectedHeaderCols.length === 0}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-black disabled:opacity-40 cursor-pointer"
                >
                  + Apply Merged Header ({selectedHeaderCols.length})
                </button>
              </div>

              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 max-h-36 overflow-y-auto flex flex-wrap gap-1.5">
                {currentLeafColumns.map((col) => {
                  const checked = selectedHeaderCols.includes(col.id);
                  const prefix = (col.groupPath || []).filter(Boolean).join(' › ');
                  const display = prefix ? `${prefix} › ${col.metricLabel}` : col.metricLabel;
                  return (
                    <label
                      key={col.id}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border cursor-pointer text-[11px] font-bold ${
                        checked
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-white text-slate-700 border-slate-200'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSelectedHeaderCols((prev) =>
                            checked ? prev.filter((x) => x !== col.id) : [...prev, col.id]
                          )
                        }
                        className="hidden"
                      />
                      <span>{display}</span>
                    </label>
                  );
                })}
              </div>
            </form>
          )}

          {(tab.customMergedHeaders || []).length > 0 && (
            <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
              {(tab.customMergedHeaders || []).map((mh) => (
                <div
                  key={mh.id}
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-950 font-black"
                >
                  <span>
                    {mh.title} ({mh.targetColIds.length} cols)
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      patchTab({
                        customMergedHeaders: (tab.customMergedHeaders || []).filter(
                          (x) => x.id !== mh.id
                        ),
                      })
                    }
                    className="text-rose-500 hover:text-rose-700 cursor-pointer"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* FOLDABLE 3: CUSTOM VALUE SEQUENCE (UP / DOWN REORDER OVERRIDE) */}
      {openCustomSeq && (
        <div className="bg-white rounded-2xl border-2 border-slate-300 p-4 shadow-sm space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-black text-slate-800 uppercase">Reorder Sequence For:</span>
              <select
                value={customSeqDim}
                onChange={(e) => setCustomSeqDim(e.target.value)}
                className="px-3 py-1.5 rounded-xl border border-slate-300 font-bold bg-slate-50 cursor-pointer"
              >
                <option value="dp">Distribution Points</option>
                <option value="manifest_type">Manifest Types</option>
                <option value="product">Products</option>
                <option value="manifest">Manifests</option>
                <option value="warehouse">Warehouses</option>
                <option value="tx_type">Transaction Types</option>
                <option value="partner">Partners</option>
                <option value="cuboid_wh">CUBOID Warehouses</option>
              </select>
              <span className="text-[11px] font-bold text-indigo-700">
                Mode: {(tab.dimSortModes?.[customSeqDim] || 'db').toUpperCase()}
              </span>
            </div>

            <button
              type="button"
              onClick={resetCustomDimOrder}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-extrabold cursor-pointer"
            >
              <RotateCcw size={12} /> Reset to Database Default
            </button>
          </div>

          <div className="max-h-52 overflow-y-auto custom-scrollbar divide-y divide-slate-100 border border-slate-200 rounded-xl">
            {customSeqOptions.map((item, idx) => (
              <div
                key={item.key}
                className="px-3 py-1.5 flex items-center justify-between gap-2 hover:bg-slate-50"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-[10px] font-black text-slate-400 w-7">#{idx + 1}</span>
                  <span className="font-bold text-slate-800 truncate">{item.label}</span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => moveCustomDimItem(idx, -1)}
                    disabled={idx === 0}
                    className="p-1 rounded bg-slate-100 hover:bg-indigo-100 text-slate-700 disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowUp size={12} />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveCustomDimItem(idx, 1)}
                    disabled={idx === customSeqOptions.length - 1}
                    className="p-1 rounded bg-slate-100 hover:bg-indigo-100 text-slate-700 disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowDown size={12} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}