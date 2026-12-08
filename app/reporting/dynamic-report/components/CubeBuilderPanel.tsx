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
  QueryOperator,
  QueryRuleDef,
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
  validateFormulaSyntax,
} from '@/lib/dynamicReportEngine';
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Calculator,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Columns,
  Database,
  Edit3,
  Filter,
  GripVertical,
  Layers,
  LayoutGrid,
  Loader2,
  Package,
  PanelRight,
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

const METRIC_QUERY_OPERATORS: { value: QueryOperator; label: string }[] = [
  { value: 'gt', label: 'Greater Than (>)' },
  { value: 'gte', label: 'Greater Than or Equal (>=)' },
  { value: 'lt', label: 'Less Than (<)' },
  { value: 'lte', label: 'Less Than or Equal (<=)' },
  { value: 'eq', label: 'Equals (=)' },
  { value: 'neq', label: 'Not Equals (!=)' },
  { value: 'between', label: 'Between (Min to Max)' },
  { value: 'is_not_empty', label: 'Is Non-Zero (!= 0)' },
  { value: 'is_empty', label: 'Is Zero (= 0)' },
];

const DIM_QUERY_OPERATORS: { value: QueryOperator; label: string }[] = [
  { value: 'contains', label: 'Contains Text' },
  { value: 'not_contains', label: 'Does Not Contain' },
  { value: 'eq', label: 'Exact Match (=)' },
  { value: 'neq', label: 'Not Equal (!=)' },
  { value: 'starts_with', label: 'Starts With' },
  { value: 'is_not_empty', label: 'Is Not Empty' },
  { value: 'is_empty', label: 'Is Empty' },
];

type PaletteSource = 'distribution' | 'warehouse' | 'database' | 'calculate';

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
  const [paletteTab, setPaletteTab] = useState<PaletteSource>('distribution');
  const [selectedDbTable, setSelectedDbTable] = useState<string>(
    tab.dbTableName || directDbTables[0]?.name || 'inventory_transactions'
  );

  const [dragData, setDragData] = useState<DragPayload | null>(null);
  const [dragOverZone, setDragOverZone] = useState<string | null>(null);

  // Mobile Slide-Up Layout Drawer State
  const [mobileDockOpen, setMobileDockOpen] = useState<boolean>(false);

  // Direct Database Table Inspector
  const [dbColumns, setDbColumns] = useState<{ name: string; isNumeric: boolean }[]>([]);
  const [loadingDbCols, setLoadingDbCols] = useState<boolean>(false);
  const [dbInspectErr, setDbInspectErr] = useState<string>('');

  // Inline Folding Filter Popover
  const [activeFilterDim, setActiveFilterDim] = useState<DimensionKey | null>(null);
  const [filterSearch, setFilterSearch] = useState<string>('');

  // Folding Secondary Panels
  const [openMergedHeaders, setOpenMergedHeaders] = useState<boolean>(false);
  const [openCustomSeq, setOpenCustomSeq] = useState<boolean>(false);
  const [customSeqDim, setCustomSeqDim] = useState<DimensionKey>('product');

  // Front-line Calculation Builder States
  const formulaInputRef = useRef<HTMLTextAreaElement | null>(null);
  const calcSectionRef = useRef<HTMLDivElement | null>(null);
  const [editingCalcId, setEditingCalcId] = useState<string | null>(null);
  const [calcLabel, setCalcLabel] = useState<string>('');
  const [calcExpression, setCalcExpression] = useState<string>('');
  const [calcIsPct, setCalcIsPct] = useState<boolean>(false);
  const [calcTone, setCalcTone] = useState<MetricTone>('violet');
  const [formulaDragOver, setFormulaDragOver] = useState<boolean>(false);
  const [formulaMetricGroup, setFormulaMetricGroup] = useState<'dist' | 'wh' | 'calc' | 'db'>(
    'dist'
  );

  // Dynamic Query & Condition Builder States
  const [newRuleKind, setNewRuleKind] = useState<'metric' | 'dimension'>('metric');
  const [newRuleField, setNewRuleField] = useState<string>('distributed_qty');
  const [newRuleOp, setNewRuleOp] = useState<QueryOperator>('gt');
  const [newRuleVal1, setNewRuleVal1] = useState<string>('');
  const [newRuleVal2, setNewRuleVal2] = useState<string>('');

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

  useEffect(() => {
    if (!isSuperAdmin || !selectedDbTable) {
      setDbColumns([]);
      setDbInspectErr('');
      return;
    }
    if (paletteTab !== 'database' && !(paletteTab === 'calculate' && formulaMetricGroup === 'db')) {
      return;
    }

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

  // --- Quick Presets ---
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
    patchTab({ [zone]: [...tab[zone], mk], customLeafOrder: [] });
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

  // --- Calculation Column Builder Helpers ---
  const formulaSyntaxError = useMemo(
    () => (calcExpression.trim() ? validateFormulaSyntax(calcExpression) : null),
    [calcExpression]
  );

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
    if (dragData && dragData.kind === 'metric') {
      insertIntoFormula(`[${dragData.key}]`);
    }
    setDragData(null);
  };

  const resetCalcForm = () => {
    setEditingCalcId(null);
    setCalcLabel('');
    setCalcExpression('');
    setCalcIsPct(false);
    setCalcTone('violet');
  };

  const handleEditCalculatedField = (cf: CalculatedFieldDef) => {
    setPaletteTab('calculate');
    setEditingCalcId(cf.id);
    setCalcLabel(cf.label);
    setCalcExpression(cf.expression);
    setCalcIsPct(Boolean(cf.isPercentage));
    setCalcTone(cf.tone || 'violet');
    setMobileDockOpen(false);
    setTimeout(() => {
      calcSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
  };

  const handleSaveCalculatedField = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanLabel = calcLabel.trim();
    const cleanExpr = calcExpression.trim();
    if (!cleanLabel || !cleanExpr || validateFormulaSyntax(cleanExpr)) return;

    if (editingCalcId) {
      patchTab({
        calculatedFields: (tab.calculatedFields || []).map((c) =>
          c.id === editingCalcId
            ? {
                ...c,
                label: cleanLabel,
                expression: cleanExpr,
                isPercentage: calcIsPct,
                tone: calcTone,
              }
            : c
        ),
      });
    } else {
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
    }
    resetCalcForm();
  };

  const handleDeleteCalculatedField = (id: string) => {
    const mk: MetricKey = `calc:${id}`;
    if (editingCalcId === id) resetCalcForm();
    patchTab({
      calculatedFields: (tab.calculatedFields || []).filter((c) => c.id !== id),
      values: tab.values.filter((m) => m !== mk),
      summaryMetrics: tab.summaryMetrics.filter((m) => m !== mk),
      queryRules: (tab.queryRules || []).filter((r) => r.fieldKey !== mk),
      customLeafOrder: [],
    });
  };

  // --- Dynamic Query Rule Handlers ---
  const queryMetricOptions = useMemo(() => {
    const list: { key: string; label: string; group: string }[] = [
      ...(Object.keys(DIST_METRIC_META) as DistMetricKey[]).map((k) => ({
        key: k,
        label: DIST_METRIC_META[k].label,
        group: 'Distribution Metrics',
      })),
      ...(Object.keys(WH_METRIC_META) as WhMetricKey[]).map((k) => ({
        key: k,
        label: WH_METRIC_META[k].label,
        group: 'Warehouse & Stock Metrics',
      })),
      ...(tab.calculatedFields || []).map((cf) => ({
        key: `calc:${cf.id}`,
        label: `Formula: ${cf.label}`,
        group: 'Custom Formula Columns',
      })),
    ];

    const seen = new Set(list.map((x) => x.key));
    for (const mk of [...tab.values, ...tab.summaryMetrics]) {
      if (isDbMetricKey(mk) && !seen.has(mk)) {
        seen.add(mk);
        list.push({
          key: mk,
          label: resolveMetricDisplayInfo('unified', mk, 'Period', [], tab.dbTableName).label,
          group: 'Database Table Aggregations',
        });
      }
    }
    return list;
  }, [tab.calculatedFields, tab.values, tab.summaryMetrics, tab.dbTableName]);

  const queryDimensionOptions = useMemo(() => {
    const keys = tab.rows.length > 0 ? tab.rows : ['dp'];
    return keys.map((d) => ({
      key: d,
      label: getDimensionLabel(d),
    }));
  }, [tab.rows]);

  const handleAddQueryRule = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRuleField) return;
    const needsVal = newRuleOp !== 'is_empty' && newRuleOp !== 'is_not_empty';
    if (needsVal && !newRuleVal1.trim()) return;

    const newRule: QueryRuleDef = {
      id: `qr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      fieldKind: newRuleKind,
      fieldKey: newRuleField,
      operator: newRuleOp,
      value: needsVal ? newRuleVal1.trim() : '',
      value2: newRuleOp === 'between' ? newRuleVal2.trim() : undefined,
    };

    patchTab({
      queryRules: [...(tab.queryRules || []), newRule],
    });
    setNewRuleVal1('');
    setNewRuleVal2('');
  };

  const handleRemoveQueryRule = (id: string) => {
    patchTab({
      queryRules: (tab.queryRules || []).filter((r) => r.id !== id),
    });
  };

  // --- Palette Dimensions ---
  const paletteDims: { key: DimensionKey; label: string }[] = useMemo(() => {
    if (paletteTab === 'distribution') {
      return DIST_DIM_KEYS.map((k) => ({ key: k, label: DIST_DIMENSION_META[k].label }));
    }
    if (paletteTab === 'warehouse') {
      return WH_DIM_KEYS.map((k) => ({ key: k, label: WH_DIMENSION_META[k].label }));
    }
    if (paletteTab === 'database') {
      return dbColumns.map((c) => ({
        key: `dbcol:${selectedDbTable}:${c.name}`,
        label: `${c.name.replace(/_/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase())} (${c.name})`,
      }));
    }
    return [];
  }, [paletteTab, dbColumns, selectedDbTable]);

  const formulaMetricChoices: { key: MetricKey; label: string }[] = useMemo(() => {
    if (formulaMetricGroup === 'dist') {
      return (Object.keys(DIST_METRIC_META) as DistMetricKey[]).map((k) => ({
        key: k,
        label: DIST_METRIC_META[k].label,
      }));
    }
    if (formulaMetricGroup === 'wh') {
      return (Object.keys(WH_METRIC_META) as WhMetricKey[]).map((k) => ({
        key: k,
        label: WH_METRIC_META[k].label,
      }));
    }
    if (formulaMetricGroup === 'calc') {
      return (tab.calculatedFields || [])
        .filter((cf) => cf.id !== editingCalcId)
        .map((cf) => ({
          key: `calc:${cf.id}`,
          label: `ƒx ${cf.label}`,
        }));
    }
    if (!selectedDbTable) return [];
    const list: { key: MetricKey; label: string }[] = [
      { key: `db:${selectedDbTable}:count:*`, label: `Row Count (${selectedDbTable})` },
    ];
    for (const col of dbColumns) {
      if (col.isNumeric) {
        list.push({
          key: `db:${selectedDbTable}:sum:${col.name}`,
          label: `SUM of ${col.name} (${selectedDbTable})`,
        });
        list.push({
          key: `db:${selectedDbTable}:avg:${col.name}`,
          label: `AVG of ${col.name} (${selectedDbTable})`,
        });
      }
    }
    return list;
  }, [formulaMetricGroup, selectedDbTable, dbColumns, tab.calculatedFields, editingCalcId]);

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
      return manifests.slice(0, 250).map((m) => ({ key: m.id, label: m.title }));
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

  const allFilterOptionsForActiveDim = useMemo(
    () => (activeFilterDim ? getFilterOptionsForDim(activeFilterDim) : []),
    [
      activeFilterDim,
      dps,
      manifestTypes,
      manifests,
      products,
      warehouses,
      partners,
      cuboidWarehouses,
    ]
  );

  const visibleFilterOptions = useMemo(() => {
    const q = filterSearch.trim().toLowerCase();
    return q
      ? allFilterOptionsForActiveDim.filter((o) => o.label.toLowerCase().includes(q))
      : allFilterOptionsForActiveDim;
  }, [allFilterOptionsForActiveDim, filterSearch]);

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

  // --- Custom Value Sequence Reorder ---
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

  const getMetricFullLabel = (mk: MetricKey): string =>
    resolveMetricDisplayInfo('unified', mk, 'Date Range', tab.calculatedFields || [], tab.dbTableName)
      .short;

  const getSourceTag = (key: string, isMetric = false): { tag: string; cls: string } => {
    if (isCalcMetricKey(key)) return { tag: 'Formula', cls: 'bg-violet-600 text-white' };
    if (isDbMetricKey(key) || isDbDimKey(key))
      return { tag: 'Database', cls: 'bg-purple-600 text-white' };
    if (isMetric && key in WH_METRIC_META)
      return { tag: 'Warehouse', cls: 'bg-emerald-600 text-white' };
    if (
      !isMetric &&
      key in WH_DIMENSION_META &&
      key !== 'product' &&
      key !== 'date' &&
      key !== 'month'
    ) {
      return { tag: 'Warehouse', cls: 'bg-emerald-600 text-white' };
    }
    if (!isMetric && (key === 'product' || key === 'date' || key === 'month')) {
      return { tag: 'Shared', cls: 'bg-slate-600 text-white' };
    }
    return { tag: 'Distribution', cls: 'bg-indigo-600 text-white' };
  };

  const renderMetricPoolChip = (
    mk: MetricKey,
    fullLabel: string,
    colorCls = 'bg-white border-slate-200 text-slate-900'
  ) => (
    <div
      key={mk}
      draggable
      onDragStart={() => setDragData({ kind: 'metric', key: mk })}
      onDragEnd={() => {
        setDragData(null);
        setDragOverZone(null);
      }}
      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-bold cursor-grab active:cursor-grabbing select-none shadow-2xs hover:border-emerald-500 transition ${colorCls}`}
    >
      <GripVertical size={12} className="opacity-45 shrink-0" />
      <span>{fullLabel}</span>
      <button
        type="button"
        onClick={() => addMetricTo('values', mk)}
        className="px-2 py-0.5 rounded-md bg-emerald-600 text-white text-[10px] font-black hover:bg-emerald-700 cursor-pointer shrink-0"
        title="Add to Values"
      >
        + Value
      </button>
      {tab.columns.length > 0 && (
        <button
          type="button"
          onClick={() => addMetricTo('summaryMetrics', mk)}
          className="px-2 py-0.5 rounded-md bg-indigo-600 text-white text-[10px] font-black hover:bg-indigo-700 cursor-pointer shrink-0"
          title="Add to Left Fixed Summary"
        >
          + Summary
        </button>
      )}
    </div>
  );

  // ============================================================================
  // REUSABLE STICKY DROP ZONES CONTENT (Used in Right Sticky Panel + Mobile Drawer)
  // ============================================================================
  const renderDropZonesPanel = (inDrawer = false) => (
    <div className="space-y-3">
      {/* Sticky Panel Header */}
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200">
        <div className="flex items-center gap-2">
          <span className="w-7 h-7 rounded-xl bg-gradient-to-br from-indigo-600 to-cyan-600 text-white flex items-center justify-center shadow-xs shrink-0">
            <PanelRight size={15} />
          </span>
          <div>
            <h3 className="text-xs sm:text-sm font-black text-slate-900 leading-tight">
              Report Layout Drop Dock
            </h3>
            <p className="text-[10.5px] font-semibold text-slate-500">
              {dragData
                ? 'Drop your cube into any highlighted box below'
                : 'Floats with you while scrolling — drop or reorder anytime'}
            </p>
          </div>
        </div>
        {inDrawer && (
          <button
            type="button"
            onClick={() => setMobileDockOpen(false)}
            className="p-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
          >
            <X size={16} />
          </button>
        )}
      </div>

      {/* 1. ROW GROUPS DROP ZONE */}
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
        className={`rounded-2xl border-2 p-3 transition ${
          dragOverZone === 'rows'
            ? 'border-indigo-600 bg-indigo-50 ring-2 ring-indigo-200'
            : dragData?.kind === 'dim'
            ? 'border-dashed border-indigo-400 bg-indigo-50/30'
            : 'border-slate-200 bg-slate-50/50'
        }`}
      >
        <div className="flex items-center justify-between mb-2">
          <span className="text-[11px] font-black uppercase text-indigo-900 flex items-center gap-1.5">
            <Rows size={14} className="text-indigo-600" />
            Row Groups ({tab.rows.length} • Unlimited)
          </span>
          {tab.rows.length > 0 && (
            <button
              type="button"
              onClick={() => patchTab({ rows: [], customRowOrder: [] })}
              className="text-[11px] font-bold text-rose-600 hover:underline cursor-pointer"
            >
              Clear
            </button>
          )}
        </div>

        <div className="space-y-1.5">
          {tab.rows.length === 0 ? (
            <p className="text-xs text-slate-400 italic py-3 text-center">
              Drag Dimensions here (Outer Group → Inner Group)
            </p>
          ) : (
            tab.rows.map((dim, idx) => {
              const fCount = (tab.dimFilters?.[dim] || []).length;
              const srcBadge = getSourceTag(dim, false);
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
                  className="flex flex-wrap items-center justify-between gap-1.5 px-2.5 py-2 rounded-xl bg-white border border-indigo-200 text-xs font-extrabold text-indigo-950 shadow-2xs cursor-move"
                >
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    <GripVertical size={12} className="text-indigo-400 shrink-0" />
                    <span className="text-[10.5px] font-black text-indigo-700">#{idx + 1}</span>
                    <span
                      className={`text-[9px] font-black px-1.5 py-0.5 rounded shrink-0 ${srcBadge.cls}`}
                    >
                      {srcBadge.tag}
                    </span>
                    <span className="text-xs font-black leading-snug">
                      {getDimensionLabel(dim)}
                    </span>
                    {fCount > 0 && (
                      <span className="text-[9.5px] px-1.5 py-0.5 rounded-full bg-amber-500 text-white font-black">
                        {fCount} Filtered
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1 shrink-0 ml-auto">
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
                      className="text-[10.5px] font-bold px-1.5 py-1 rounded-lg bg-slate-50 border border-indigo-200 cursor-pointer"
                    >
                      <option value="db">Database Sequence</option>
                      <option value="asc">Sort A → Z</option>
                      <option value="desc">Sort Z → A</option>
                      <option value="custom">Custom Sequence</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => patchTab({ rows: moveItemInList(tab.rows, idx, -1) })}
                      disabled={idx === 0}
                      className="p-1 rounded-lg bg-indigo-50 text-indigo-700 disabled:opacity-30 cursor-pointer"
                      title="Move Up"
                    >
                      <ArrowUp size={11} />
                    </button>
                    <button
                      type="button"
                      onClick={() => patchTab({ rows: moveItemInList(tab.rows, idx, 1) })}
                      disabled={idx === tab.rows.length - 1}
                      className="p-1 rounded-lg bg-indigo-50 text-indigo-700 disabled:opacity-30 cursor-pointer"
                      title="Move Down"
                    >
                      <ArrowDown size={11} />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeDimensionFrom('rows', dim)}
                      className="p-1 rounded-lg bg-rose-50 text-rose-600 hover:bg-rose-600 hover:text-white cursor-pointer"
                      title="Remove"
                    >
                      <X size={11} />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* 2. COLUMN GROUPS DROP ZONE */}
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
        className={`rounded-2xl border-2 p-3 transition ${
          dragOverZone === 'columns'
            ? 'border-sky-600 bg-sky-50 ring-2 ring-sky-200'
            : dragData?.kind === 'dim'
            ? 'border-dashed border-sky-400 bg-sky-50/30'
            : 'border-slate-200 bg-slate-50/50'
        }`}
      >
        <div className="flex items-center justify-between mb-2">
          <span className="text-[11px] font-black uppercase text-sky-900 flex items-center gap-1.5">
            <Columns size={14} className="text-sky-600" />
            Column Groups ({tab.columns.length} • Optional Pivot)
          </span>
          {tab.columns.length > 0 && (
            <button
              type="button"
              onClick={() => patchTab({ columns: [], customLeafOrder: [] })}
              className="text-[11px] font-bold text-rose-600 hover:underline cursor-pointer"
            >
              Clear
            </button>
          )}
        </div>

        <div className="space-y-1.5">
          {tab.columns.length === 0 ? (
            <p className="text-xs text-slate-400 italic py-2.5 text-center">
              Optional — Drop Date (Daily), Month, Product, or Warehouse to pivot horizontally
            </p>
          ) : (
            tab.columns.map((dim, idx) => {
              const fCount = (tab.dimFilters?.[dim] || []).length;
              const srcBadge = getSourceTag(dim, false);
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
                  className="flex flex-wrap items-center justify-between gap-1.5 px-2.5 py-2 rounded-xl bg-white border border-sky-200 text-xs font-extrabold text-sky-950 shadow-2xs cursor-move"
                >
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    <GripVertical size={12} className="text-sky-400 shrink-0" />
                    <span className="text-[10.5px] font-black text-sky-700">#{idx + 1}</span>
                    <span
                      className={`text-[9px] font-black px-1.5 py-0.5 rounded shrink-0 ${srcBadge.cls}`}
                    >
                      {srcBadge.tag}
                    </span>
                    <span className="text-xs font-black leading-snug">
                      {getDimensionLabel(dim)}
                    </span>
                    {fCount > 0 && (
                      <span className="text-[9.5px] px-1.5 py-0.5 rounded-full bg-amber-500 text-white font-black">
                        {fCount} Filtered
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1 shrink-0 ml-auto">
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
                      className="text-[10.5px] font-bold px-1.5 py-1 rounded-lg bg-slate-50 border border-sky-200 cursor-pointer"
                    >
                      <option value="db">Database Sequence</option>
                      <option value="asc">Sort A → Z</option>
                      <option value="desc">Sort Z → A</option>
                      <option value="custom">Custom Sequence</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => patchTab({ columns: moveItemInList(tab.columns, idx, -1) })}
                      disabled={idx === 0}
                      className="p-1 rounded-lg bg-sky-50 text-sky-700 disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowUp size={11} />
                    </button>
                    <button
                      type="button"
                      onClick={() => patchTab({ columns: moveItemInList(tab.columns, idx, 1) })}
                      disabled={idx === tab.columns.length - 1}
                      className="p-1 rounded-lg bg-sky-50 text-sky-700 disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowDown size={11} />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeDimensionFrom('columns', dim)}
                      className="p-1 rounded-lg bg-rose-50 text-rose-600 hover:bg-rose-600 hover:text-white cursor-pointer"
                    >
                      <X size={11} />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* 3. VALUES / CELL METRICS DROP ZONE */}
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
        className={`rounded-2xl border-2 p-3 transition ${
          dragOverZone === 'values'
            ? 'border-emerald-600 bg-emerald-50 ring-2 ring-emerald-200'
            : dragData?.kind === 'metric' || dragData?.kind === 'bundle7'
            ? 'border-dashed border-emerald-400 bg-emerald-50/30'
            : 'border-slate-200 bg-slate-50/50'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-1.5 mb-2">
          <span className="text-[11px] font-black uppercase text-emerald-900 flex items-center gap-1.5">
            <Sigma size={14} className="text-emerald-600" />
            Values / Metrics ({tab.values.length} • Unlimited)
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setPaletteTab('calculate');
                resetCalcForm();
                setMobileDockOpen(false);
                setTimeout(() => {
                  calcSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }, 50);
              }}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-[10.5px] font-black cursor-pointer"
            >
              <Calculator size={10} />
              <span>+ Formula</span>
            </button>
            {tab.values.length > 0 && (
              <button
                type="button"
                onClick={() => patchTab({ values: [], customLeafOrder: [] })}
                className="text-[11px] font-bold text-rose-600 hover:underline cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>
        </div>

        <div className="space-y-1.5">
          {tab.values.length === 0 ? (
            <p className="text-xs text-slate-400 italic py-3 text-center">
              Drag Metrics, 7-Column Bundle, or Formula Columns here
            </p>
          ) : (
            tab.values.map((mk, idx) => {
              const srcBadge = getSourceTag(mk, true);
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
                  className="flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-xl bg-white border border-emerald-200 text-slate-900 text-xs font-extrabold shadow-2xs cursor-move hover:border-emerald-400"
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <GripVertical size={11} className="text-slate-400 shrink-0" />
                    <span
                      className={`text-[9px] font-black px-1.5 py-0.5 rounded shrink-0 ${srcBadge.cls}`}
                    >
                      {srcBadge.tag}
                    </span>
                    <span className="leading-snug">{getMetricFullLabel(mk)}</span>
                  </div>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        patchTab({
                          values: moveItemInList(tab.values, idx, -1),
                          customLeafOrder: [],
                        })
                      }
                      disabled={idx === 0}
                      className="p-1 rounded bg-slate-100 hover:bg-emerald-100 disabled:opacity-25 cursor-pointer"
                      title="Move Up / Left"
                    >
                      <ArrowUp size={10} />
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
                      className="p-1 rounded bg-slate-100 hover:bg-emerald-100 disabled:opacity-25 cursor-pointer"
                      title="Move Down / Right"
                    >
                      <ArrowDown size={10} />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeMetricFrom('values', mk)}
                      className="p-1 rounded text-rose-500 hover:bg-rose-600 hover:text-white cursor-pointer"
                      title="Remove"
                    >
                      <X size={11} />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* 4. LEFT FIXED SUMMARY DROP ZONE (Visible when Pivot Columns exist) */}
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
          className={`rounded-2xl border-2 p-3 transition ${
            dragOverZone === 'summaryMetrics'
              ? 'border-indigo-600 bg-indigo-50 ring-2 ring-indigo-200'
              : dragData?.kind === 'metric' || dragData?.kind === 'bundle7'
              ? 'border-dashed border-indigo-400 bg-indigo-50/30'
              : 'border-slate-200 bg-slate-50/50'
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
                className="text-[11px] font-bold text-rose-600 hover:underline cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>

          <div className="space-y-1.5">
            {tab.summaryMetrics.length === 0 ? (
              <p className="text-[11px] text-slate-400 italic py-2 text-center">
                Optional — Fixed columns placed before pivoted columns
              </p>
            ) : (
              tab.summaryMetrics.map((mk, idx) => {
                const srcBadge = getSourceTag(mk, true);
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
                    className="flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-xl bg-white border border-indigo-200 text-xs font-extrabold text-indigo-950 shadow-2xs cursor-move"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className={`text-[9px] font-black px-1.5 py-0.5 rounded shrink-0 ${srcBadge.cls}`}
                      >
                        {srcBadge.tag}
                      </span>
                      <span className="leading-snug">{getMetricFullLabel(mk)}</span>
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          patchTab({
                            summaryMetrics: moveItemInList(tab.summaryMetrics, idx, -1),
                            customLeafOrder: [],
                          })
                        }
                        disabled={idx === 0}
                        className="p-1 rounded bg-slate-100 hover:bg-indigo-100 disabled:opacity-25 cursor-pointer"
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
                        className="p-1 rounded bg-slate-100 hover:bg-indigo-100 disabled:opacity-25 cursor-pointer"
                      >
                        <ArrowRight size={10} />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeMetricFrom('summaryMetrics', mk)}
                        className="p-1 rounded text-rose-500 hover:bg-rose-600 hover:text-white cursor-pointer"
                      >
                        <X size={11} />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* 5. TOTALS & SUBTOTALS SWITCHES (Always right inside the Sticky Dock) */}
      <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3 space-y-2 text-xs">
        <span className="block text-[10.5px] font-black uppercase text-slate-500">
          Totals &amp; Subtotals Controls
        </span>
        <div className="grid grid-cols-2 gap-2">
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
          <label className="col-span-2 inline-flex items-center gap-1.5 font-bold text-slate-600 cursor-pointer pt-1 border-t border-slate-200">
            <input
              type="checkbox"
              checked={tab.hideZeroRows}
              onChange={(e) => patchTab({ hideZeroRows: e.target.checked })}
              className="w-3.5 h-3.5 accent-slate-700 rounded"
            />
            <span>Hide All-Zero Rows</span>
          </label>
        </div>
      </div>
    </div>
  );

  const queryRules = tab.queryRules || [];

  return (
    <div className="bg-slate-50/95 border-b border-slate-200 p-3.5 sm:p-5 space-y-4">
      {/* ==================================================================== */}
      {/* TOP BAR: SHEET NAME, CUSTOM EXPORT TITLE & QUICK PRESETS             */}
      {/* ==================================================================== */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-[11px] font-black uppercase text-slate-600 mb-1">
              Tab Name / Excel Sheet Name
            </label>
            <input
              type="text"
              value={tab.title}
              onChange={(e) => patchTab({ title: e.target.value })}
              placeholder="e.g. Monthly Combined Sheet"
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 focus:bg-white border border-slate-300 text-xs sm:text-sm font-black text-slate-900 outline-none focus:border-indigo-500"
            />
          </div>

          <div>
            <label className="block text-[11px] font-black uppercase text-slate-600 mb-1">
              Custom Export Report Title (Optional — Auto-generated if blank)
            </label>
            <input
              type="text"
              value={tab.customReportTitle || ''}
              onChange={(e) => patchTab({ customReportTitle: e.target.value })}
              placeholder="e.g. Combined Distribution & Warehouse Stock Reconciliation Report"
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 focus:bg-white border border-slate-300 text-xs sm:text-sm font-bold text-slate-800 outline-none focus:border-indigo-500"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
          <span className="text-[11px] font-black uppercase text-slate-500 inline-flex items-center gap-1 mr-1">
            <Sparkles size={13} className="text-indigo-600" /> Quick Presets:
          </span>
          <button
            type="button"
            onClick={() => applyPreset('dist_manifest7')}
            className="px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-900 border border-indigo-200 text-xs font-extrabold cursor-pointer"
          >
            Manifest Progress (7 Columns)
          </button>
          <button
            type="button"
            onClick={() => applyPreset('cross_dp_wh_stock')}
            className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-indigo-50 to-emerald-50 hover:from-indigo-100 hover:to-emerald-100 text-slate-900 border border-emerald-300 text-xs font-black cursor-pointer"
          >
            ★ Distribution + Warehouse Combined
          </button>
          <button
            type="button"
            onClick={() => applyPreset('dist_daily_qty')}
            className="px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200 text-xs font-extrabold cursor-pointer"
          >
            Daily Date Matrix
          </button>
          <button
            type="button"
            onClick={() => applyPreset('dist_cri_combo')}
            className="px-3 py-1.5 rounded-xl bg-purple-50 hover:bg-purple-100 text-purple-900 border border-purple-200 text-xs font-extrabold cursor-pointer"
          >
            7-Column Progress + Products
          </button>
          <button
            type="button"
            onClick={() => applyPreset('wh_cuboid_compare')}
            className="px-3 py-1.5 rounded-xl bg-teal-50 hover:bg-teal-100 text-teal-900 border border-teal-200 text-xs font-extrabold cursor-pointer"
          >
            Our Warehouse vs CUBOID Stock
          </button>
          <button
            type="button"
            onClick={() => applyPreset('wh_transfer_matrix')}
            className="px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-950 border border-amber-200 text-xs font-extrabold cursor-pointer"
          >
            Warehouse Transfer Matrix
          </button>
        </div>
      </div>

      {/* ==================================================================== */}
      {/* MAIN 2-COLUMN WORKSPACE:                                             */}
      {/* LEFT (7 cols) = Cube Bank + Query Rules + Super Headers + Sequence   */}
      {/* RIGHT (5 cols) = STICKY FLOATING ROW / COLUMN / VALUES DROP DOCK     */}
      {/* ==================================================================== */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* LEFT COLUMN (7 cols): Scrollable Cube Bank & Rules */}
        <div className="lg:col-span-7 space-y-4 min-w-0">
          {/* CUBE FIELD BANK (4 TABS INCL. CALCULATION BUILDER) */}
          <div
            ref={calcSectionRef}
            className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden"
          >
            <div className="bg-slate-100 border-b border-slate-200 p-2 flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setPaletteTab('distribution');
                  setActiveFilterDim(null);
                }}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-black transition cursor-pointer ${
                  paletteTab === 'distribution'
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'bg-white text-slate-700 border border-slate-200 hover:bg-indigo-50'
                }`}
              >
                <Truck size={14} />
                <span>Distribution Cubes</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setPaletteTab('warehouse');
                  setActiveFilterDim(null);
                }}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-black transition cursor-pointer ${
                  paletteTab === 'warehouse'
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'bg-white text-slate-700 border border-slate-200 hover:bg-emerald-50'
                }`}
              >
                <Warehouse size={14} />
                <span>Warehouse &amp; Stock Cubes</span>
              </button>

              {isSuperAdmin && directDbTables.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setPaletteTab('database');
                    setActiveFilterDim(null);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-black transition cursor-pointer ${
                    paletteTab === 'database'
                      ? 'bg-purple-600 text-white shadow-sm'
                      : 'bg-white text-slate-700 border border-slate-200 hover:bg-purple-50'
                  }`}
                >
                  <Database size={14} />
                  <span>Direct Database Tables</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setPaletteTab('calculate');
                  setActiveFilterDim(null);
                }}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-black transition cursor-pointer ${
                  paletteTab === 'calculate'
                    ? 'bg-violet-600 text-white shadow-sm'
                    : 'bg-violet-50 text-violet-900 border border-violet-300 hover:bg-violet-100'
                }`}
              >
                <Calculator size={14} />
                <span>
                  ƒx Calculation Builder ({(tab.calculatedFields || []).length})
                </span>
              </button>
            </div>

            <div className="p-4 space-y-4">
              {paletteTab === 'calculate' ? (
                /* FRONT-LINE CALCULATION COLUMN BUILDER */
                <div className="space-y-4 text-xs">
                  <div className="space-y-2 border-b border-slate-100 pb-3">
                    <h3 className="text-sm font-black text-violet-950">
                      {editingCalcId
                        ? `Edit Calculated Column: ${calcLabel}`
                        : 'Create Custom Calculation Column (Cube-to-Cube + Manual Numbers + Formulas)'}
                    </h3>
                    <p className="text-xs text-slate-500">
                      Click or drag any cube metric below and combine with <code>+</code>,{' '}
                      <code>-</code>, <code>*</code>, <code>/</code>, <code>%</code>, manual
                      numbers (e.g. <code>[distributed_qty] * 12</code>), or <code>SUM()</code>,{' '}
                      <code>AVG()</code>, <code>MAX()</code>, <code>MIN()</code>,{' '}
                      <code>IF(a &gt; b, 1, 0)</code>.
                    </p>

                    <div className="flex flex-wrap gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setCalcLabel('Remaining Household Target');
                          setCalcExpression('[range_target] - [range_achieved]');
                          setCalcIsPct(false);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-violet-50 hover:bg-violet-100 text-violet-900 border border-violet-200 text-[11px] font-extrabold cursor-pointer"
                      >
                        + Remaining HH
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCalcLabel('Stock Coverage Percentage');
                          setCalcExpression('([our_wh_stock] / [range_target]) * 100');
                          setCalcIsPct(true);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200 text-[11px] font-extrabold cursor-pointer"
                      >
                        + Stock Coverage %
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCalcLabel('Quantity per Household');
                          setCalcExpression('[distributed_qty] / [item_hh]');
                          setCalcIsPct(false);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-900 border border-sky-200 text-[11px] font-extrabold cursor-pointer"
                      >
                        + Quantity / Household
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCalcLabel('Stock After Distribution');
                          setCalcExpression('[our_wh_stock] - [distributed_qty]');
                          setCalcIsPct(false);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-950 border border-amber-200 text-[11px] font-extrabold cursor-pointer"
                      >
                        + Stock − Distributed
                      </button>
                    </div>
                  </div>

                  {/* Operator Keypad + Source Picker */}
                  <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-black uppercase text-slate-600 mr-1">
                        Operators:
                      </span>
                      {[
                        { tok: ' + ', lbl: '+' },
                        { tok: ' - ', lbl: '−' },
                        { tok: ' * ', lbl: '×' },
                        { tok: ' / ', lbl: '÷' },
                        { tok: '(', lbl: '(' },
                        { tok: ')', lbl: ')' },
                        { tok: 'SUM(', lbl: 'SUM(' },
                        { tok: 'AVG(', lbl: 'AVG(' },
                        { tok: 'MAX(', lbl: 'MAX(' },
                        { tok: 'MIN(', lbl: 'MIN(' },
                        { tok: 'ABS(', lbl: 'ABS(' },
                        { tok: 'IF(', lbl: 'IF(' },
                        { tok: ' > ', lbl: '>' },
                        { tok: ' < ', lbl: '<' },
                        { tok: ' = ', lbl: '=' },
                        { tok: ', ', lbl: ',' },
                      ].map((item) => (
                        <button
                          key={item.lbl}
                          type="button"
                          onClick={() => insertIntoFormula(item.tok)}
                          className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-indigo-600 text-white font-mono font-black text-xs transition cursor-pointer"
                        >
                          {item.lbl}
                        </button>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-200">
                      <span className="text-[11px] font-black uppercase text-slate-600">
                        Insert Field:
                      </span>
                      <button
                        type="button"
                        onClick={() => setFormulaMetricGroup('dist')}
                        className={`px-2.5 py-1 rounded-lg text-xs font-black cursor-pointer ${
                          formulaMetricGroup === 'dist'
                            ? 'bg-indigo-600 text-white'
                            : 'bg-white border border-slate-300 text-slate-700'
                        }`}
                      >
                        Distribution
                      </button>
                      <button
                        type="button"
                        onClick={() => setFormulaMetricGroup('wh')}
                        className={`px-2.5 py-1 rounded-lg text-xs font-black cursor-pointer ${
                          formulaMetricGroup === 'wh'
                            ? 'bg-emerald-600 text-white'
                            : 'bg-white border border-slate-300 text-slate-700'
                        }`}
                      >
                        Warehouse &amp; Stock
                      </button>
                      {(tab.calculatedFields || []).length > 0 && (
                        <button
                          type="button"
                          onClick={() => setFormulaMetricGroup('calc')}
                          className={`px-2.5 py-1 rounded-lg text-xs font-black cursor-pointer ${
                            formulaMetricGroup === 'calc'
                              ? 'bg-violet-600 text-white'
                              : 'bg-white border border-slate-300 text-slate-700'
                          }`}
                        >
                          My Formulas ({(tab.calculatedFields || []).length})
                        </button>
                      )}
                      {isSuperAdmin && (
                        <button
                          type="button"
                          onClick={() => setFormulaMetricGroup('db')}
                          className={`px-2.5 py-1 rounded-lg text-xs font-black cursor-pointer ${
                            formulaMetricGroup === 'db'
                              ? 'bg-purple-600 text-white'
                              : 'bg-white border border-slate-300 text-slate-700'
                          }`}
                        >
                          Database ({selectedDbTable})
                        </button>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {formulaMetricChoices.map((mc) => (
                        <button
                          key={mc.key}
                          type="button"
                          onClick={() => insertIntoFormula(`[${mc.key}]`)}
                          className="px-2.5 py-1.5 rounded-xl bg-white hover:bg-violet-600 hover:text-white border border-violet-200 text-violet-950 text-xs font-bold transition shadow-2xs cursor-pointer"
                        >
                          + {mc.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Formula Input Form */}
                  <form onSubmit={handleSaveCalculatedField} className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-black uppercase text-slate-600 mb-1">
                          Calculation Column Title *
                        </label>
                        <input
                          type="text"
                          value={calcLabel}
                          onChange={(e) => setCalcLabel(e.target.value)}
                          required
                          placeholder="e.g. Remaining Stock After Distribution"
                          className="w-full px-3 py-2 rounded-xl border-2 border-slate-300 focus:border-violet-500 text-xs sm:text-sm font-bold text-slate-900 outline-none"
                        />
                      </div>

                      <div className="flex flex-wrap items-end gap-3">
                        <label className="inline-flex items-center gap-2 font-black text-violet-950 cursor-pointer pb-2">
                          <input
                            type="checkbox"
                            checked={calcIsPct}
                            onChange={(e) => setCalcIsPct(e.target.checked)}
                            className="w-4 h-4 accent-violet-600 rounded"
                          />
                          <span>Display as Percentage (%)</span>
                        </label>
                        <select
                          value={calcTone}
                          onChange={(e) => setCalcTone(e.target.value as MetricTone)}
                          className="px-3 py-2 rounded-xl border border-slate-300 font-bold bg-white cursor-pointer"
                        >
                          <option value="violet">Violet Theme</option>
                          <option value="indigo">Indigo Theme</option>
                          <option value="emerald">Emerald Theme</option>
                          <option value="amber">Amber Theme</option>
                          <option value="sky">Sky Theme</option>
                        </select>
                      </div>
                    </div>

                    <div
                      onDragOver={(e) => {
                        e.preventDefault();
                        setFormulaDragOver(true);
                      }}
                      onDragLeave={() => setFormulaDragOver(false)}
                      onDrop={handleDropOnFormulaBox}
                      className={`rounded-2xl border-2 transition ${
                        formulaSyntaxError
                          ? 'border-rose-400 bg-rose-50/40'
                          : formulaDragOver
                          ? 'border-violet-600 bg-violet-50'
                          : 'border-violet-300 bg-violet-50/20'
                      }`}
                    >
                      <textarea
                        ref={formulaInputRef}
                        rows={3}
                        value={calcExpression}
                        onChange={(e) => setCalcExpression(e.target.value)}
                        placeholder="Type formula or click/drag cube fields above... Example: ([our_wh_stock] - [distributed_qty]) * 12"
                        className="w-full p-3 bg-transparent font-mono text-xs sm:text-sm font-bold text-slate-900 outline-none resize-none"
                      />
                      <div className="px-3 py-2 border-t border-violet-200/70 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        {formulaSyntaxError ? (
                          <span className="text-rose-700 font-extrabold inline-flex items-center gap-1">
                            <AlertCircle size={13} /> {formulaSyntaxError}
                          </span>
                        ) : calcExpression.trim() ? (
                          <span className="text-emerald-700 font-extrabold inline-flex items-center gap-1">
                            <CheckCircle2 size={13} /> Formula syntax valid
                          </span>
                        ) : (
                          <span className="text-slate-500 font-semibold">
                            Combine cubes with any number (e.g. 12, 100) and operators.
                          </span>
                        )}
                        <div className="flex items-center gap-2">
                          {editingCalcId && (
                            <button
                              type="button"
                              onClick={resetCalcForm}
                              className="px-3 py-1 rounded-lg bg-slate-200 text-slate-800 font-bold cursor-pointer"
                            >
                              Cancel Edit
                            </button>
                          )}
                          <button
                            type="submit"
                            disabled={
                              !calcLabel.trim() ||
                              !calcExpression.trim() ||
                              Boolean(formulaSyntaxError)
                            }
                            className="px-4 py-1.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white font-black shadow-xs disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Plus size={13} />
                            <span>{editingCalcId ? 'Update Formula' : 'Add to Report Values'}</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  </form>

                  {/* Saved Calculated Columns */}
                  {(tab.calculatedFields || []).length > 0 && (
                    <div className="pt-2 border-t border-slate-200 space-y-2">
                      <h4 className="text-[11px] font-black uppercase text-slate-600">
                        Created Calculation Columns ({(tab.calculatedFields || []).length})
                      </h4>
                      <div className="space-y-2">
                        {(tab.calculatedFields || []).map((cf) => (
                          <div
                            key={cf.id}
                            draggable
                            onDragStart={() => setDragData({ kind: 'metric', key: `calc:${cf.id}` })}
                            onDragEnd={() => {
                              setDragData(null);
                              setDragOverZone(null);
                            }}
                            className="p-3 rounded-xl bg-violet-50 border border-violet-200 flex flex-wrap items-center justify-between gap-2 cursor-grab active:cursor-grabbing"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="font-black text-violet-950 text-xs flex items-center gap-1.5">
                                <GripVertical size={12} className="text-violet-400" />
                                <span>
                                  ƒx {cf.label} {cf.isPercentage ? '(%)' : ''}
                                </span>
                              </div>
                              <code className="block text-[11px] text-slate-700 font-mono mt-0.5 break-all pl-4">
                                = {cf.expression}
                              </code>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => addMetricTo('values', `calc:${cf.id}`)}
                                className="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-black cursor-pointer"
                              >
                                + Value
                              </button>
                              <button
                                type="button"
                                onClick={() => handleEditCalculatedField(cf)}
                                className="p-1.5 rounded-lg bg-white border border-violet-300 text-violet-800 hover:bg-violet-100 cursor-pointer"
                                title="Edit Formula"
                              >
                                <Edit3 size={12} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteCalculatedField(cf.id)}
                                className="p-1.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-600 hover:bg-rose-600 hover:text-white cursor-pointer"
                                title="Delete Formula"
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                /* PALETTE TABS 1, 2, 3: DISTRIBUTION / WAREHOUSE / DIRECT DATABASE */
                <>
                  {paletteTab === 'database' && (
                    <div>
                      <label className="block text-[11px] font-black uppercase text-purple-800 mb-1">
                        Select Database Table to Inspect Columns
                      </label>
                      <select
                        value={selectedDbTable}
                        onChange={(e) => {
                          setSelectedDbTable(e.target.value);
                          patchTab({ dbTableName: e.target.value });
                        }}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-purple-50 border-2 border-purple-300 text-xs sm:text-sm font-black text-purple-950 cursor-pointer"
                      >
                        {(['Distribution', 'Warehouse', 'Master', 'Automation'] as const).map(
                          (cat) => {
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
                          }
                        )}
                      </select>
                    </div>
                  )}

                  {/* DIMENSIONS WITH FULL NAMES */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-black uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                        <LayoutGrid size={14} className="text-indigo-600" />
                        <span>1. Grouping Dimensions (Drag Right or Click + Row / + Column)</span>
                      </h3>
                      {loadingDbCols && <Loader2 size={14} className="animate-spin text-purple-600" />}
                    </div>

                    {dbInspectErr && (
                      <p className="text-xs text-rose-600 font-bold">⚠️ {dbInspectErr}</p>
                    )}

                    <div className="flex flex-wrap gap-2">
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
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold cursor-grab active:cursor-grabbing select-none shadow-2xs transition ${
                              inRows
                                ? 'bg-indigo-50 border-indigo-300 text-indigo-950'
                                : inCols
                                ? 'bg-sky-50 border-sky-300 text-sky-950'
                                : 'bg-slate-50 border-slate-200 text-slate-900 hover:border-indigo-400'
                            }`}
                          >
                            <GripVertical size={12} className="text-slate-400 shrink-0" />
                            <span>{dim.label}</span>
                            {canInlineFilter && (
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveFilterDim((prev) =>
                                    prev === dim.key ? null : dim.key
                                  );
                                  setFilterSearch('');
                                }}
                                className={`px-1.5 py-0.5 rounded-md inline-flex items-center gap-1 text-[10px] font-black cursor-pointer ${
                                  filterCount > 0 || activeFilterDim === dim.key
                                    ? 'bg-amber-500 text-white'
                                    : 'bg-white text-slate-600 border border-slate-300 hover:bg-amber-50'
                                }`}
                                title={`Filter specific items inside ${dim.label}`}
                              >
                                <Filter size={10} />
                                {filterCount > 0 && <span>{filterCount}</span>}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => addDimensionTo('rows', dim.key)}
                              disabled={inRows}
                              className="px-2 py-0.5 rounded-md bg-indigo-600 text-white text-[10px] font-black hover:bg-indigo-700 disabled:opacity-25 cursor-pointer"
                            >
                              + Row
                            </button>
                            <button
                              type="button"
                              onClick={() => addDimensionTo('columns', dim.key)}
                              disabled={inCols}
                              className="px-2 py-0.5 rounded-md bg-sky-600 text-white text-[10px] font-black hover:bg-sky-700 disabled:opacity-25 cursor-pointer"
                            >
                              + Column
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* INLINE FOLDING MULTI-SELECT FILTER PANEL */}
                  {activeFilterDim && (
                    <div className="p-3.5 rounded-2xl bg-amber-50/80 border-2 border-amber-300 space-y-2.5 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-black text-amber-950 flex items-center gap-1.5">
                          <Filter size={13} />
                          Filter: {getDimensionLabel(activeFilterDim)} (
                          {(tab.dimFilters?.[activeFilterDim] || []).length > 0
                            ? `${(tab.dimFilters?.[activeFilterDim] || []).length} Selected`
                            : `All ${allFilterOptionsForActiveDim.length} Included`}
                          )
                        </span>
                        <button
                          type="button"
                          onClick={() => setActiveFilterDim(null)}
                          className="px-2.5 py-1 rounded-lg bg-amber-600 text-white font-black cursor-pointer"
                        >
                          Done ✕
                        </button>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        <input
                          type="text"
                          value={filterSearch}
                          onChange={(e) => setFilterSearch(e.target.value)}
                          placeholder={`Search inside ${getDimensionLabel(activeFilterDim)}...`}
                          className="flex-1 min-w-[180px] px-3 py-1.5 rounded-xl bg-white border border-amber-300 text-xs font-bold outline-none"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            patchTab({
                              dimFilters: {
                                ...(tab.dimFilters || {}),
                                [activeFilterDim]: allFilterOptionsForActiveDim.map((o) => o.key),
                              },
                            })
                          }
                          className="px-2.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-black cursor-pointer"
                        >
                          Select All ({allFilterOptionsForActiveDim.length})
                        </button>
                        {filterSearch.trim() && (
                          <button
                            type="button"
                            onClick={() =>
                              patchTab({
                                dimFilters: {
                                  ...(tab.dimFilters || {}),
                                  [activeFilterDim]: visibleFilterOptions.map((o) => o.key),
                                },
                              })
                            }
                            className="px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black cursor-pointer"
                          >
                            Select Matching ({visibleFilterOptions.length})
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            const next = { ...(tab.dimFilters || {}) };
                            delete next[activeFilterDim];
                            patchTab({ dimFilters: next });
                          }}
                          className="px-2.5 py-1.5 rounded-xl bg-white border border-rose-300 text-rose-700 hover:bg-rose-50 text-[11px] font-black cursor-pointer"
                        >
                          Reset (All)
                        </button>
                      </div>

                      <div className="max-h-44 overflow-y-auto custom-scrollbar flex flex-wrap gap-1.5 bg-white p-2.5 rounded-xl border border-amber-200">
                        {visibleFilterOptions.length === 0 ? (
                          <span className="text-xs text-slate-400 italic">
                            No options match search.
                          </span>
                        ) : (
                          visibleFilterOptions.map((opt) => {
                            const checked = (tab.dimFilters?.[activeFilterDim] || []).includes(
                              opt.key
                            );
                            return (
                              <label
                                key={opt.key}
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-bold cursor-pointer transition ${
                                  checked
                                    ? 'bg-amber-500 text-white border-amber-600'
                                    : 'bg-slate-50 text-slate-800 border-slate-200 hover:bg-amber-50'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  className="hidden"
                                  checked={checked}
                                  onChange={() => toggleDimFilterVal(activeFilterDim, opt.key)}
                                />
                                <span>{opt.label}</span>
                              </label>
                            );
                          })
                        )}
                      </div>
                    </div>
                  )}

                  {/* METRICS CUBES WITH FULL NAMES */}
                  <div className="border-t border-slate-100 pt-3.5 space-y-3">
                    <h3 className="text-xs font-black uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                      <Sigma size={14} className="text-emerald-600" />
                      <span>2. Numeric Metrics &amp; Cubes (Drag Right or Click + Value)</span>
                    </h3>

                    {paletteTab === 'distribution' && (
                      <div className="space-y-3">
                        <div className="p-3 rounded-2xl bg-indigo-50/55 border border-indigo-200 space-y-2.5">
                          <div
                            draggable
                            onDragStart={() => setDragData({ kind: 'bundle7' })}
                            onDragEnd={() => {
                              setDragData(null);
                              setDragOverZone(null);
                            }}
                            className="flex flex-wrap items-center justify-between gap-2 cursor-grab active:cursor-grabbing"
                          >
                            <span className="text-xs font-black text-indigo-950">
                              📦 Manifest Progress Bundle (All 7 Household Columns)
                            </span>
                            <div className="flex flex-wrap gap-1.5">
                              <button
                                type="button"
                                onClick={() => addBundle7To('values')}
                                className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black cursor-pointer"
                              >
                                + All 7 to Values
                              </button>
                              {tab.columns.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => addBundle7To('summaryMetrics')}
                                  className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-black cursor-pointer"
                                >
                                  + All 7 to Summary
                                </button>
                              )}
                            </div>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {SEVEN_COL_METRICS.map((mk) =>
                              renderMetricPoolChip(
                                mk,
                                DIST_METRIC_META[mk].label,
                                'bg-white border-indigo-200 text-indigo-950'
                              )
                            )}
                          </div>
                        </div>

                        <div className="p-3 rounded-2xl bg-emerald-50/50 border border-emerald-200 space-y-2">
                          <span className="block text-[11px] font-black uppercase text-emerald-900">
                            <Package size={12} className="inline mr-1" />
                            Product Distributed Quantity (Units)
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            {DIST_QTY_METRICS.map((mk) =>
                              renderMetricPoolChip(
                                mk,
                                DIST_METRIC_META[mk].label,
                                'bg-white border-emerald-200 text-emerald-950'
                              )
                            )}
                          </div>
                        </div>

                        <div className="p-3 rounded-2xl bg-sky-50/50 border border-sky-200 space-y-2">
                          <span className="block text-[11px] font-black uppercase text-sky-900">
                            Distributed Item Household &amp; Manifest Household
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            {DIST_HH_METRICS.map((mk) =>
                              renderMetricPoolChip(
                                mk,
                                DIST_METRIC_META[mk].label,
                                'bg-white border-sky-200 text-sky-950'
                              )
                            )}
                          </div>
                        </div>

                        <div className="p-3 rounded-2xl bg-orange-50/50 border border-orange-200 space-y-2">
                          <span className="block text-[11px] font-black uppercase text-orange-900">
                            LPG Refill Targets &amp; Monthly Backlog
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            {DIST_REFILL_METRICS.map((mk) =>
                              renderMetricPoolChip(
                                mk,
                                DIST_METRIC_META[mk].label,
                                'bg-white border-orange-200 text-orange-950'
                              )
                            )}
                          </div>
                        </div>
                      </div>
                    )}

                    {paletteTab === 'warehouse' && (
                      <div className="space-y-3">
                        <div className="p-3 rounded-2xl bg-emerald-50/50 border border-emerald-200 space-y-2">
                          <span className="block text-[11px] font-black uppercase text-emerald-900">
                            Warehouse Transactions (Entry, Transfer, Gap/Damage, Distribution Out)
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            {WH_TX_METRICS.map((mk) =>
                              renderMetricPoolChip(
                                mk,
                                WH_METRIC_META[mk].label,
                                'bg-white border-emerald-200 text-emerald-950'
                              )
                            )}
                          </div>
                        </div>

                        <div className="p-3 rounded-2xl bg-indigo-50/50 border border-indigo-200 space-y-2">
                          <span className="block text-[11px] font-black uppercase text-indigo-900">
                            Live Warehouse Inventory &amp; CUBOID Auto-Saved Stock
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            {WH_STOCK_METRICS.map((mk) =>
                              renderMetricPoolChip(
                                mk,
                                WH_METRIC_META[mk].label,
                                'bg-white border-indigo-200 text-indigo-950'
                              )
                            )}
                          </div>
                        </div>
                      </div>
                    )}

                    {paletteTab === 'database' && selectedDbTable && (
                      <div className="p-3 rounded-2xl bg-purple-50/50 border border-purple-200 space-y-2">
                        <span className="block text-[11px] font-black uppercase text-purple-900">
                          Direct Database Table Aggregations ({selectedDbTable})
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {renderMetricPoolChip(
                            `db:${selectedDbTable}:count:*`,
                            `Row Count (${selectedDbTable})`,
                            'bg-white border-purple-200 text-purple-950'
                          )}
                          {dbColumns
                            .filter((c) => c.isNumeric)
                            .flatMap((c) => [
                              renderMetricPoolChip(
                                `db:${selectedDbTable}:sum:${c.name}`,
                                `SUM of ${c.name} (${selectedDbTable})`,
                                'bg-white border-emerald-200 text-emerald-950'
                              ),
                              renderMetricPoolChip(
                                `db:${selectedDbTable}:avg:${c.name}`,
                                `AVERAGE of ${c.name} (${selectedDbTable})`,
                                'bg-white border-sky-200 text-sky-950'
                              ),
                              renderMetricPoolChip(
                                `db:${selectedDbTable}:max:${c.name}`,
                                `MAXIMUM of ${c.name} (${selectedDbTable})`,
                                'bg-white border-amber-200 text-amber-950'
                              ),
                            ])}
                        </div>
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>

          {/* ACTIVE DIMENSION FILTERS SUMMARY */}
          {activeFilterEntries.length > 0 && (
            <div className="bg-amber-50 border border-amber-300 rounded-2xl px-4 py-2.5 flex flex-wrap items-center gap-2 text-xs">
              <span className="font-black uppercase text-amber-950">Active Item Filters:</span>
              {activeFilterEntries.map(([dim, vals]) => (
                <span
                  key={dim}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white border border-amber-300 text-amber-950 font-extrabold"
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
                    <X size={12} />
                  </button>
                </span>
              ))}
              <button
                type="button"
                onClick={() => patchTab({ dimFilters: {} })}
                className="ml-auto font-extrabold text-rose-700 hover:underline cursor-pointer"
              >
                Reset All
              </button>
            </div>
          )}

          {/* DYNAMIC QUERY & CONDITION BUILDER (> 5, BETWEEN, CONTAINS, AND / OR) */}
          <div className="bg-white rounded-2xl border-2 border-amber-200 p-4 shadow-2xs space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
              <div>
                <h3 className="text-xs sm:text-sm font-black text-amber-950 flex items-center gap-1.5">
                  <Filter size={15} className="text-amber-600" />
                  <span>
                    Dynamic Query &amp; Condition Rules ({queryRules.length} Active — Recalculates
                    Totals)
                  </span>
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Example: <code>Distributed Quantity (Period) &gt; 5</code> or{' '}
                  <code>Stock Mismatch != 0</code>.
                </p>
              </div>

              <div className="inline-flex rounded-xl bg-slate-100 p-0.5 border border-slate-200">
                <button
                  type="button"
                  onClick={() => patchTab({ queryMatchMode: 'AND' })}
                  className={`px-2.5 py-1 rounded-lg font-black text-[11px] cursor-pointer ${
                    (tab.queryMatchMode || 'AND') === 'AND'
                      ? 'bg-amber-600 text-white'
                      : 'text-slate-600'
                  }`}
                >
                  Match ALL (AND)
                </button>
                <button
                  type="button"
                  onClick={() => patchTab({ queryMatchMode: 'OR' })}
                  className={`px-2.5 py-1 rounded-lg font-black text-[11px] cursor-pointer ${
                    tab.queryMatchMode === 'OR' ? 'bg-amber-600 text-white' : 'text-slate-600'
                  }`}
                >
                  Match ANY (OR)
                </button>
              </div>
            </div>

            <form
              onSubmit={handleAddQueryRule}
              className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end"
            >
              <div className="sm:col-span-3">
                <label className="block text-[10.5px] font-black uppercase text-slate-500 mb-1">
                  Query Type
                </label>
                <select
                  value={newRuleKind}
                  onChange={(e) => {
                    const nextKind = e.target.value as 'metric' | 'dimension';
                    setNewRuleKind(nextKind);
                    if (nextKind === 'metric') {
                      setNewRuleField(queryMetricOptions[0]?.key || 'distributed_qty');
                      setNewRuleOp('gt');
                    } else {
                      setNewRuleField(queryDimensionOptions[0]?.key || 'dp');
                      setNewRuleOp('contains');
                    }
                  }}
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-300 bg-slate-50 font-black cursor-pointer"
                >
                  <option value="metric">Numeric Metric</option>
                  <option value="dimension">Row Text Field</option>
                </select>
              </div>

              <div className="sm:col-span-9">
                <label className="block text-[10.5px] font-black uppercase text-slate-500 mb-1">
                  Select Field *
                </label>
                {newRuleKind === 'metric' ? (
                  <select
                    value={newRuleField}
                    onChange={(e) => setNewRuleField(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white font-bold cursor-pointer"
                  >
                    {[
                      'Distribution Metrics',
                      'Warehouse & Stock Metrics',
                      'Custom Formula Columns',
                      'Database Table Aggregations',
                    ].map((grp) => {
                      const items = queryMetricOptions.filter((x) => x.group === grp);
                      if (items.length === 0) return null;
                      return (
                        <optgroup key={grp} label={grp}>
                          {items.map((it) => (
                            <option key={it.key} value={it.key}>
                              {it.label}
                            </option>
                          ))}
                        </optgroup>
                      );
                    })}
                  </select>
                ) : (
                  <select
                    value={newRuleField}
                    onChange={(e) => setNewRuleField(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white font-bold cursor-pointer"
                  >
                    {queryDimensionOptions.map((d) => (
                      <option key={d.key} value={d.key}>
                        {d.label}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="sm:col-span-5">
                <label className="block text-[10.5px] font-black uppercase text-slate-500 mb-1">
                  Condition
                </label>
                <select
                  value={newRuleOp}
                  onChange={(e) => setNewRuleOp(e.target.value as QueryOperator)}
                  className="w-full px-2.5 py-2 rounded-xl border border-amber-300 bg-amber-50/40 font-black cursor-pointer"
                >
                  {(newRuleKind === 'metric' ? METRIC_QUERY_OPERATORS : DIM_QUERY_OPERATORS).map(
                    (op) => (
                      <option key={op.value} value={op.value}>
                        {op.label}
                      </option>
                    )
                  )}
                </select>
              </div>

              <div className="sm:col-span-4">
                {newRuleOp !== 'is_empty' && newRuleOp !== 'is_not_empty' && (
                  <>
                    <label className="block text-[10.5px] font-black uppercase text-slate-500 mb-1">
                      {newRuleOp === 'between' ? 'Min / Max Value *' : 'Value *'}
                    </label>
                    <div className="flex gap-1.5">
                      <input
                        type={newRuleKind === 'metric' ? 'number' : 'text'}
                        step="any"
                        value={newRuleVal1}
                        onChange={(e) => setNewRuleVal1(e.target.value)}
                        placeholder={newRuleKind === 'metric' ? 'e.g. 5' : 'e.g. CRI'}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 font-black outline-none focus:border-amber-500"
                      />
                      {newRuleOp === 'between' && (
                        <input
                          type="number"
                          step="any"
                          value={newRuleVal2}
                          onChange={(e) => setNewRuleVal2(e.target.value)}
                          placeholder="Max"
                          className="w-full px-2.5 py-2 rounded-xl border border-slate-300 font-black outline-none focus:border-amber-500"
                        />
                      )}
                    </div>
                  </>
                )}
              </div>

              <div className="sm:col-span-3">
                <button
                  type="submit"
                  className="w-full py-2 px-3 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-black inline-flex items-center justify-center gap-1 shadow-xs cursor-pointer"
                >
                  <Plus size={14} /> Add Rule
                </button>
              </div>
            </form>

            {queryRules.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                {queryRules.map((rule, rIdx) => {
                  const fieldLabel =
                    rule.fieldKind === 'dimension'
                      ? getDimensionLabel(rule.fieldKey)
                      : getMetricFullLabel(rule.fieldKey);
                  const opList =
                    rule.fieldKind === 'dimension' ? DIM_QUERY_OPERATORS : METRIC_QUERY_OPERATORS;
                  const opLabel =
                    opList.find((o) => o.value === rule.operator)?.label || rule.operator;
                  return (
                    <React.Fragment key={rule.id}>
                      {rIdx > 0 && (
                        <span className="text-[10px] font-black px-2 py-0.5 rounded bg-slate-200 text-slate-700">
                          {tab.queryMatchMode || 'AND'}
                        </span>
                      )}
                      <span className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 font-extrabold">
                        <span>
                          <strong>{fieldLabel}</strong>{' '}
                          <span className="text-amber-700">{opLabel}</span>{' '}
                          {rule.operator !== 'is_empty' && rule.operator !== 'is_not_empty' && (
                            <code className="px-1.5 py-0.5 rounded bg-white border border-amber-200">
                              {rule.value}
                              {rule.operator === 'between' && rule.value2
                                ? ` to ${rule.value2}`
                                : ''}
                            </code>
                          )}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleRemoveQueryRule(rule.id)}
                          className="text-rose-500 hover:text-rose-700 cursor-pointer"
                        >
                          <X size={13} />
                        </button>
                      </span>
                    </React.Fragment>
                  );
                })}
                <button
                  type="button"
                  onClick={() => patchTab({ queryRules: [] })}
                  className="ml-auto text-xs font-extrabold text-rose-600 hover:underline cursor-pointer"
                >
                  Clear All
                </button>
              </div>
            )}
          </div>

          {/* FOLDABLE TOOLBAR BUTTONS: MERGED SUPER-HEADERS & CUSTOM VALUE SEQUENCE */}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setOpenMergedHeaders((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-extrabold transition cursor-pointer ${
                openMergedHeaders
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-white text-indigo-900 border-indigo-200 hover:bg-indigo-50'
              }`}
            >
              <Layers size={14} />
              <span>Manual Merged Super-Headers ({(tab.customMergedHeaders || []).length})</span>
              {openMergedHeaders ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
            </button>

            <button
              type="button"
              onClick={() => setOpenCustomSeq((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-extrabold transition cursor-pointer ${
                openCustomSeq
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-100'
              }`}
            >
              <Sliders size={14} />
              <span>Custom Value Sequence (Up / Down)</span>
              {openCustomSeq ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
            </button>
          </div>

          {/* FOLDABLE: MANUAL MERGED SUPER-HEADERS */}
          {openMergedHeaders && (
            <div className="bg-white rounded-2xl border-2 border-indigo-200 p-4 shadow-sm space-y-3 text-xs">
              <div>
                <h4 className="font-black text-indigo-950 text-sm">
                  Manual Merged Super-Headers (e.g., &ldquo;CRI&rdquo; merged above all CRI columns)
                </h4>
                <p className="text-[11px] text-slate-500">
                  Generate report once, then select any adjacent columns below to merge under a
                  custom top header in both table &amp; Excel/PDF export.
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
                      <label className="block text-[10.5px] font-black uppercase text-slate-500 mb-1">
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
                      <label className="block text-[10.5px] font-black uppercase text-slate-500 mb-1">
                        Banner Color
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
                      + Apply ({selectedHeaderCols.length})
                    </button>
                  </div>

                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 max-h-40 overflow-y-auto flex flex-wrap gap-1.5">
                    {currentLeafColumns.map((col) => {
                      const checked = selectedHeaderCols.includes(col.id);
                      const prefix = (col.groupPath || []).filter(Boolean).join(' › ');
                      const display = prefix ? `${prefix} › ${col.metricLabel}` : col.metricLabel;
                      return (
                        <label
                          key={col.id}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border cursor-pointer text-xs font-bold ${
                            checked
                              ? 'bg-indigo-600 text-white border-indigo-600'
                              : 'bg-white text-slate-800 border-slate-200'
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
                        {mh.title} ({mh.targetColIds.length} Columns)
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

          {/* FOLDABLE: CUSTOM VALUE SEQUENCE */}
          {openCustomSeq && (
            <div className="bg-white rounded-2xl border-2 border-slate-300 p-4 shadow-sm space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-black text-slate-800 uppercase">Reorder Sequence:</span>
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
                </div>

                <button
                  type="button"
                  onClick={resetCustomDimOrder}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-extrabold cursor-pointer"
                >
                  <RotateCcw size={12} /> Reset to Database Sequence
                </button>
              </div>

              <div className="max-h-52 overflow-y-auto custom-scrollbar divide-y divide-slate-100 border border-slate-200 rounded-xl">
                {customSeqOptions.map((item, idx) => (
                  <div
                    key={item.key}
                    className="px-3 py-2 flex items-center justify-between gap-2 hover:bg-slate-50"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-[11px] font-black text-slate-400 w-7">#{idx + 1}</span>
                      <span className="font-bold text-slate-800">{item.label}</span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => moveCustomDimItem(idx, -1)}
                        disabled={idx === 0}
                        className="p-1 rounded-lg bg-slate-100 hover:bg-indigo-100 text-slate-700 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowUp size={12} />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveCustomDimItem(idx, 1)}
                        disabled={idx === customSeqOptions.length - 1}
                        className="p-1 rounded-lg bg-slate-100 hover:bg-indigo-100 text-slate-700 disabled:opacity-30 cursor-pointer"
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

        {/* ==================================================================== */}
        {/* RIGHT COLUMN (5 cols): STICKY FLOATING DROP DOCK ON DESKTOP          */}
        {/* Moves smoothly with page scrolling so drag-and-drop is effortless!   */}
        {/* ==================================================================== */}
        <aside className="lg:col-span-5 lg:sticky lg:top-[76px] lg:self-start">
          <div className="bg-white rounded-2xl border-2 border-indigo-200/80 shadow-md p-4 lg:max-h-[calc(100vh-96px)] lg:overflow-y-auto custom-scrollbar">
            {renderDropZonesPanel(false)}
          </div>
        </aside>
      </div>

      {/* ==================================================================== */}
      {/* MOBILE FLOATING BOTTOM DOCK BAR + SLIDE-UP DRAWER (< lg screens)     */}
      {/* ==================================================================== */}
      <div className="lg:hidden fixed bottom-3 left-3 right-3 z-40">
        <button
          type="button"
          onClick={() => setMobileDockOpen(true)}
          className="w-full px-4 py-3 rounded-2xl bg-gradient-to-r from-slate-950 via-indigo-950 to-indigo-900 text-white shadow-2xl border border-indigo-400/40 flex items-center justify-between gap-2 cursor-pointer"
        >
          <div className="flex items-center gap-2 text-xs font-black">
            <PanelRight size={16} className="text-cyan-300" />
            <span>
              Layout Dock: {tab.rows.length} Rows • {tab.columns.length} Cols • {tab.values.length}{' '}
              Values
            </span>
          </div>
          <span className="px-2.5 py-1 rounded-xl bg-indigo-500 text-[11px] font-black">
            Open ▲
          </span>
        </button>
      </div>

      {mobileDockOpen && (
        <div
          className="lg:hidden fixed inset-0 z-[125] bg-slate-950/70 backdrop-blur-xs flex items-end"
          onClick={() => setMobileDockOpen(false)}
        >
          <div
            className="w-full max-h-[85vh] bg-white rounded-t-3xl p-4 overflow-y-auto shadow-2xl border-t-2 border-indigo-300 animate-in slide-in-from-bottom-4"
            onClick={(e) => e.stopPropagation()}
          >
            {renderDropZonesPanel(true)}
          </div>
        </div>
      )}
    </div>
  );
}