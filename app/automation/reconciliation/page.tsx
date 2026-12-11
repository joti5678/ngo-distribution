'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import SportyDatePicker from '@/app/components/SportyDatePicker';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ArrowUpDown,
  Calculator,
  CheckCircle2,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  Layers,
  Loader2,
  Play,
  Scale,
  Search,
  Settings,
  XCircle,
} from 'lucide-react';
import {
  ColumnGroupId,
  GROUP_META,
  PartnerLite,
  ReconciliationColumnDef,
  ReconciliationRow,
  ReportSettingsConfig,
  SavedPresetRecord,
  UnifiedWhOption,
  buildAllColumnDefs,
  computeRowAllNumericValues,
  exportReconciliationExcel,
  exportReconciliationPdf,
  formatDisplayDate,
  formatNumericDisplay,
  getStatusLabel,
} from './components/exportUtils';
import {
  ActionSuccessModal,
  ReportSettingsModal,
  RowAuditModal,
  SuccessPopupInfo,
} from './components/ReportSettingsModal';

const LOCAL_PRESETS_KEY = 'wh_reconciliation_presets_v1';

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const [y, m, d] = String(isoDate || '').split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(
    dt.getUTCDate()
  ).padStart(2, '0')}`;
}

function getPreviousMonthRange(todayIso: string): { from: string; to: string } {
  const [y, m] = String(todayIso || '').split('-').map(Number);
  if (!y || !m) return { from: todayIso, to: todayIso };
  const firstPrev = new Date(Date.UTC(y, m - 2, 1));
  const lastPrev = new Date(Date.UTC(y, m - 1, 0));
  const toIso = (dt: Date) =>
    `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(
      dt.getUTCDate()
    ).padStart(2, '0')}`;
  return { from: toIso(firstPrev), to: toIso(lastPrev) };
}

function readLocalPresets(): SavedPresetRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_PRESETS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalPresets(list: SavedPresetRecord[]) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCAL_PRESETS_KEY, JSON.stringify(list));
  } catch {
    // ignore quota errors
  }
}

export default function StockReconciliationPage() {
  // Server Metadata
  const [todayGmt6, setTodayGmt6] = useState<string>('');
  const [warehouseOptions, setWarehouseOptions] = useState<UnifiedWhOption[]>([]);
  const [partners, setPartners] = useState<PartnerLite[]>([]);
  const [recentDates, setRecentDates] = useState<string[]>([]);
  const [presetsDbSupported, setPresetsDbSupported] = useState<boolean>(false);
  const [presets, setPresets] = useState<SavedPresetRecord[]>([]);

  // Main Query Controls
  const [selectedWh, setSelectedWh] = useState<string>('ALL_SUM');
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');
  const [showZeroRows, setShowZeroRows] = useState<boolean>(false);

  // Report Payload
  const [rows, setRows] = useState<ReconciliationRow[]>([]);
  const [reportMeta, setReportMeta] = useState<{
    fromDate: string;
    toDate: string;
    expectedOpeningDate: string;
    cuboidOpeningDate: string;
    cuboidOpeningFallback: boolean;
    cuboidClosingFound: boolean;
    whSelection: string;
  } | null>(null);

  // Settings, Columns & Custom Formulas State
  const [settingsConfig, setSettingsConfig] = useState<ReportSettingsConfig>({
    selectedColumnKeys: [],
    columnOrder: [],
    customColumns: [],
    hideZeroValueColumns: false,
  });
  const [settingsInitialized, setSettingsInitialized] = useState<boolean>(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState<boolean>(false);
  const [activePresetId, setActivePresetId] = useState<string>('');

  // Table Filters & Sorting
  const [selectedProducts, setSelectedProducts] = useState<string[]>([]);
  const [isProductDropdownOpen, setIsProductDropdownOpen] = useState<boolean>(false);
  const productDropdownRef = useRef<HTMLDivElement>(null);

  const [filterWhSub, setFilterWhSub] = useState<string>('ALL');
  const [filterSearch, setFilterSearch] = useState<string>('');
  const [filterProductCode, setFilterProductCode] = useState<string>('');
  const [filterStatus, setFilterStatus] = useState<string>('ALL');
  const [sortColKey, setSortColKey] = useState<string>('');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  // Interactive UI States
  const [isInitializing, setIsInitializing] = useState<boolean>(true);
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [isExportingExcel, setIsExportingExcel] = useState<boolean>(false);
  const [auditRow, setAuditRow] = useState<ReconciliationRow | null>(null);
  const [successInfo, setSuccessInfo] = useState<SuccessPopupInfo | null>(null);
  const [toast, setToast] = useState<{ text: string; type: 'success' | 'error' | '' }>({
    text: '',
    type: '',
  });

  const showToast = useCallback((text: string, type: 'success' | 'error' = 'success') => {
    setToast({ text, type });
    setTimeout(() => setToast({ text: '', type: '' }), 4500);
  }, []);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (productDropdownRef.current && !productDropdownRef.current.contains(e.target as Node)) {
        setIsProductDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Build full dynamic column catalog whenever partners or custom formulas change
  const allColumns = useMemo(
    () => buildAllColumnDefs(partners, settingsConfig.customColumns),
    [partners, settingsConfig.customColumns]
  );

  // Initialize default column selection once partners load
  useEffect(() => {
    if (!settingsInitialized && allColumns.length > 0 && !isInitializing) {
      const allKeys = allColumns.map((c) => c.key);
      setSettingsConfig((prev) => ({
        ...prev,
        selectedColumnKeys:
          prev.selectedColumnKeys.length > 0 ? prev.selectedColumnKeys : allKeys,
        columnOrder: prev.columnOrder.length > 0 ? prev.columnOrder : allKeys,
      }));
      setSettingsInitialized(true);
    }
  }, [allColumns, settingsInitialized, isInitializing]);

  const generateReport = useCallback(
    async (opts?: {
      from?: string;
      to?: string;
      wh?: string;
      zero?: boolean;
      showSuccessModal?: boolean;
    }) => {
      const fDate = opts?.from ?? fromDate;
      const tDate = opts?.to ?? toDate;
      const whVal = opts?.wh ?? selectedWh;
      const zeroVal = opts?.zero ?? showZeroRows;
      const showPopup = opts?.showSuccessModal ?? true;

      if (!fDate || !tDate) {
        showToast('Please select both From Date and To Date.', 'error');
        return;
      }
      if (fDate > tDate) {
        showToast('From Date cannot be later than To Date.', 'error');
        return;
      }

      setIsGenerating(true);
      try {
        const params = new URLSearchParams({
          mode: 'report',
          fromDate: fDate,
          toDate: tDate,
          wh: whVal,
          showZero: zeroVal ? '1' : '0',
        });

        const res = await fetch(`/api/automation/reconciliation?${params.toString()}`, {
          cache: 'no-store',
        });
        if (res.status === 401) {
          window.location.replace('/login');
          return;
        }
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to generate reconciliation report.');

        const nextPartners: PartnerLite[] = data.partners || [];
        const nextRows: ReconciliationRow[] = data.rows || [];

        setPartners(nextPartners);
        setRows(nextRows);
        setSelectedProducts([]);
        setFilterWhSub('ALL');
        setReportMeta({
          fromDate: data.from_date,
          toDate: data.to_date,
          expectedOpeningDate: data.expected_opening_date,
          cuboidOpeningDate: data.cuboid_opening_date,
          cuboidOpeningFallback: Boolean(data.cuboid_opening_fallback),
          cuboidClosingFound: Boolean(data.cuboid_closing_found),
          whSelection: whVal,
        });

        // Auto-include any newly discovered partner columns if not already tracked in columnOrder
        if (nextPartners.length > 0) {
          const freshDefs = buildAllColumnDefs(nextPartners, []);
          const freshKeys = freshDefs.map((d) => d.key);
          setSettingsConfig((prev) => {
            if (prev.selectedColumnKeys.length === 0) {
              return { ...prev, selectedColumnKeys: freshKeys, columnOrder: freshKeys };
            }
            const known = new Set(prev.columnOrder);
            const brandNewKeys = freshKeys.filter((k) => !known.has(k));
            if (brandNewKeys.length === 0) return prev;
            return {
              ...prev,
              selectedColumnKeys: [...prev.selectedColumnKeys, ...brandNewKeys],
              columnOrder: [...prev.columnOrder, ...brandNewKeys],
            };
          });
        }

        if (showPopup) {
          let matched = 0;
          let mismatched = 0;
          let missing = 0;
          nextRows.forEach((r) => {
            if (r.status === 'MATCHED') matched++;
            else if (r.status === 'MISMATCHED') mismatched++;
            else missing++;
          });

          setSuccessInfo({
            title: 'Reconciliation Report Generated!',
            subtitle: `Compiled ${nextRows.length} item(s) across ${formatDisplayDate(
              data.from_date
            )} → ${formatDisplayDate(data.to_date)} (Opening basis: ${formatDisplayDate(
              data.cuboid_opening_date
            )}).`,
            badges: [
              { label: 'Total Rows', value: String(nextRows.length), tone: 'indigo' },
              { label: 'Matched', value: String(matched), tone: 'emerald' },
              {
                label: 'Issues / Diff',
                value: String(mismatched + missing),
                tone: mismatched + missing > 0 ? 'rose' : 'emerald',
              },
            ],
          });
        }
      } catch (err: any) {
        showToast(err?.message || 'Error generating report.', 'error');
      } finally {
        setIsGenerating(false);
      }
    },
    [fromDate, toDate, selectedWh, showZeroRows, showToast]
  );

  // Initial Load: Metadata + Initial Auto-Report
  useEffect(() => {
    const init = async () => {
      setIsInitializing(true);
      try {
        const res = await fetch('/api/automation/reconciliation?mode=meta', {
          cache: 'no-store',
        });
        if (res.status === 401) {
          window.location.replace('/login');
          return;
        }
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to initialize reconciliation studio.');

        const todayStr: string = data.today_gmt6 || '';
        const monthStart: string = data.month_start_gmt6 || todayStr;
        const dates: string[] = data.recent_dates || [];
        const initTo = dates.includes(todayStr) ? todayStr : dates[0] || todayStr;
        const initFrom = monthStart <= initTo ? monthStart : initTo;

        const loadedPartners: PartnerLite[] = data.partners || [];
        const loadedWhOpts: UnifiedWhOption[] = data.warehouse_options || [];

        setTodayGmt6(todayStr);
        setWarehouseOptions(loadedWhOpts);
        setPartners(loadedPartners);
        setRecentDates(dates);
        setFromDate(initFrom);
        setToDate(initTo);

        const dbSupported = Boolean(data.presets_db_supported);
        setPresetsDbSupported(dbSupported);
        const dbPresets: SavedPresetRecord[] = (data.presets || []).map((p: any) => ({
          ...p,
          source: 'db' as const,
        }));
        const localPresets = readLocalPresets();
        setPresets(dbSupported ? dbPresets : localPresets);

        const initialDefs = buildAllColumnDefs(loadedPartners, []);
        const initialKeys = initialDefs.map((c) => c.key);
        setSettingsConfig({
          selectedColumnKeys: initialKeys,
          columnOrder: initialKeys,
          customColumns: [],
          hideZeroValueColumns: false,
        });
        setSettingsInitialized(true);

        if (initFrom && initTo) {
          await generateReport({
            from: initFrom,
            to: initTo,
            wh: 'ALL_SUM',
            zero: false,
            showSuccessModal: false,
          });
        }
      } catch (err: any) {
        showToast(err?.message || 'Unable to load reconciliation metadata.', 'error');
      } finally {
        setIsInitializing(false);
      }
    };
    init();
  }, []);

  // Preset Save / Delete Handlers (Global DB with graceful Local Backup fallback)
  const handleSavePreset = async (name: string, cfg: ReportSettingsConfig) => {
    try {
      const res = await fetch('/api/automation/reconciliation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({
          action: 'save_preset',
          payload: { name, config: cfg },
        }),
      });
      const data = await res.json();
      if (data.ok && data.preset) {
        const rec: SavedPresetRecord = { ...data.preset, source: 'db' };
        setPresetsDbSupported(true);
        setPresets((prev) => [rec, ...prev.filter((p) => p.id !== rec.id)]);
        setActivePresetId(rec.id);
        showToast(data.message || `Preset "${name}" saved globally!`);
        return;
      }
      // Graceful local fallback if optional SQL table hasn't been created yet
      const localRec: SavedPresetRecord = {
        id: `local_${Date.now()}`,
        name,
        config: cfg,
        updated_at: new Date().toISOString(),
        source: 'local',
      };
      const nextLocal = [localRec, ...readLocalPresets()];
      writeLocalPresets(nextLocal);
      setPresets(nextLocal);
      setActivePresetId(localRec.id);
      showToast(`Preset "${name}" saved locally! (Run SQL to enable cross-PC sync)`);
    } catch (err: any) {
      showToast(err?.message || 'Could not save preset.', 'error');
    }
  };

  const handleDeletePreset = async (preset: SavedPresetRecord) => {
    if (preset.source === 'db') {
      await fetch('/api/automation/reconciliation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({ action: 'delete_preset', payload: { id: preset.id } }),
      });
      setPresets((prev) => prev.filter((p) => p.id !== preset.id));
    } else {
      const nextLocal = readLocalPresets().filter((p) => p.id !== preset.id);
      writeLocalPresets(nextLocal);
      setPresets(nextLocal);
    }
    if (activePresetId === preset.id) setActivePresetId('');
    showToast(`Preset "${preset.name}" removed.`);
  };

  // Ordered + Selected Columns (with optional Auto-Hide All-Zero Columns)
  const orderedAllColumns = useMemo(() => {
    const orderMap = new Map<string, number>();
    settingsConfig.columnOrder.forEach((k, idx) => orderMap.set(k, idx));
    return [...allColumns].sort((a, b) => {
      const ia = orderMap.has(a.key) ? orderMap.get(a.key)! : 9999;
      const ib = orderMap.has(b.key) ? orderMap.get(b.key)! : 9999;
      return ia - ib;
    });
  }, [allColumns, settingsConfig.columnOrder]);

  // Unique Products & Warehouses for Table Filters
  const uniqueProductNames = useMemo(() => {
    const set = new Set<string>();
    rows.forEach((r) => {
      if (r.display_product_name && r.display_product_name !== '-') {
        set.add(r.display_product_name);
      }
    });
    return Array.from(set).sort();
  }, [rows]);

  const uniqueWhNamesInTable = useMemo(() => {
    const set = new Set<string>();
    rows.forEach((r) => {
      if (r.wh_name) set.add(r.wh_name);
    });
    return Array.from(set).sort();
  }, [rows]);

  // Pre-compute formula values per row + Apply Table Filters & Sorting
  const computedAndFiltered = useMemo(() => {
    const q = filterSearch.trim().toLowerCase();
    const codeQueries = filterProductCode
      .toLowerCase()
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const list = rows
      .filter((item) => {
        if (filterWhSub !== 'ALL' && item.wh_name !== filterWhSub) return false;
        if (selectedProducts.length > 0 && !selectedProducts.includes(item.display_product_name)) {
          return false;
        }
        if (q) {
          const hit =
            String(item.cuboid_product_name || '').toLowerCase().includes(q) ||
            String(item.wh_product_name || '').toLowerCase().includes(q) ||
            String(item.wh_name || '').toLowerCase().includes(q) ||
            String(item.wh_code || '').toLowerCase().includes(q);
          if (!hit) return false;
        }
        if (codeQueries.length > 0) {
          const hitCode = codeQueries.some(
            (c) =>
              String(item.cuboid_product_code || '').toLowerCase().includes(c) ||
              String(item.wh_product_code || '').toLowerCase().includes(c)
          );
          if (!hitCode) return false;
        }
        if (filterStatus === 'ISSUES_ONLY' && item.status === 'MATCHED') return false;
        if (filterStatus !== 'ALL' && filterStatus !== 'ISSUES_ONLY' && item.status !== filterStatus) {
          return false;
        }
        return true;
      })
      .map((row) => ({
        row,
        vals: computeRowAllNumericValues(row, settingsConfig.customColumns),
      }));

    if (sortColKey) {
      const colDef = allColumns.find((c) => c.key === sortColKey);
      list.sort((a, b) => {
        let cmp = 0;
        if (!colDef || colDef.kind === 'text') {
          const getTxt = (r: ReconciliationRow) => {
            if (sortColKey === 'wh_name') return r.wh_name || '';
            if (sortColKey === 'cuboid_product') return r.cuboid_product_name || '';
            if (sortColKey === 'our_product') return r.wh_product_name || '';
            return r.sort_code || '';
          };
          cmp = getTxt(a.row).localeCompare(getTxt(b.row), undefined, { numeric: true });
        } else if (colDef.kind === 'status') {
          cmp = getStatusLabel(a.row.status).localeCompare(getStatusLabel(b.row.status));
        } else {
          cmp = (a.vals[sortColKey] || 0) - (b.vals[sortColKey] || 0);
        }
        return sortDir === 'asc' ? cmp : -cmp;
      });
    }

    return list;
  }, [
    rows,
    filterWhSub,
    selectedProducts,
    filterSearch,
    filterProductCode,
    filterStatus,
    settingsConfig.customColumns,
    sortColKey,
    sortDir,
    allColumns,
  ]);

  // Column sums across currently filtered rows
  const columnTotals = useMemo(() => {
    const sums: Record<string, number> = {};
    for (const entry of computedAndFiltered) {
      for (const [k, v] of Object.entries(entry.vals)) {
        sums[k] = (sums[k] || 0) + (Number(v) || 0);
      }
    }
    return sums;
  }, [computedAndFiltered]);

  // Final visible columns (respecting selectedColumnKeys + hideZeroValueColumns)
  const visibleColumns = useMemo(() => {
    const selectedSet = new Set(settingsConfig.selectedColumnKeys);
    return orderedAllColumns.filter((col) => {
      if (!selectedSet.has(col.key)) return false;
      if (
        settingsConfig.hideZeroValueColumns &&
        (col.group === 'entry' || col.group === 'transfer' || col.group === 'distribution') &&
        computedAndFiltered.length > 0
      ) {
        const hasAnyNonZero = computedAndFiltered.some((e) => (e.vals[col.key] || 0) !== 0);
        if (!hasAnyNonZero) return false;
      }
      return true;
    });
  }, [orderedAllColumns, settingsConfig, computedAndFiltered]);

  // Group header spans for 2-tier table header
  const headerGroupSpans = useMemo(() => {
    const spans: { group: ColumnGroupId; label: string; count: number }[] = [];
    let i = 0;
    while (i < visibleColumns.length) {
      let j = i;
      while (j + 1 < visibleColumns.length && visibleColumns[j + 1].group === visibleColumns[i].group) {
        j++;
      }
      const g = visibleColumns[i].group;
      spans.push({ group: g, label: GROUP_META[g].label, count: j - i + 1 });
      i = j + 1;
    }
    return spans;
  }, [visibleColumns]);

  // Summary strip counts
  const summaryStats = useMemo(() => {
    let matched = 0;
    let mismatched = 0;
    let missCuboid = 0;
    let missOur = 0;
    let cubOpen = 0;
    let ourOpen = 0;
    let cubClose = 0;
    let ourClose = 0;

    for (const { row, vals } of computedAndFiltered) {
      if (row.status === 'MATCHED') matched++;
      else if (row.status === 'MISMATCHED') mismatched++;
      else if (row.status === 'MISSING_IN_CUBOID') missCuboid++;
      else if (row.status === 'MISSING_IN_OUR_WH') missOur++;
      cubOpen += vals.cuboid_opening || 0;
      ourOpen += vals.our_opening || 0;
      cubClose += vals.cuboid_closing || 0;
      ourClose += vals.our_closing || 0;
    }

    return {
      matched,
      mismatched,
      missCuboid,
      missOur,
      cubOpen,
      ourOpen,
      cubClose,
      ourClose,
      netDiff: ourClose - cubClose,
    };
  }, [computedAndFiltered]);

  // Quick 1-Click Group Toggle Chips on Table Toolbar
  const toggleGroupQuick = (groupId: ColumnGroupId) => {
    const groupKeys = allColumns.filter((c) => c.group === groupId).map((c) => c.key);
    if (groupKeys.length === 0) return;
    setSettingsConfig((prev) => {
      const curSet = new Set(prev.selectedColumnKeys);
      const anyActive = groupKeys.some((k) => curSet.has(k));
      if (anyActive) groupKeys.forEach((k) => curSet.delete(k));
      else groupKeys.forEach((k) => curSet.add(k));
      return { ...prev, selectedColumnKeys: Array.from(curSet) };
    });
  };

  const isGroupActive = (groupId: ColumnGroupId) => {
    const groupKeys = allColumns.filter((c) => c.group === groupId).map((c) => c.key);
    return groupKeys.some((k) => settingsConfig.selectedColumnKeys.includes(k));
  };

  const handleSortHeader = (colKey: string) => {
    if (sortColKey === colKey) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortColKey(colKey);
      setSortDir('asc');
    }
  };

  const getWarehouseLabel = () => {
    if (selectedWh === 'ALL_SUM') return 'All Warehouses (Sum)';
    if (selectedWh === 'ALL_SEP') return 'All Warehouses (Separate)';
    const found = warehouseOptions.find((w) => w.key === selectedWh);
    return found ? `[${found.code}] ${found.name}` : selectedWh;
  };

  const getWarehouseFileTag = () => {
    if (selectedWh === 'ALL_SUM' || selectedWh === 'ALL_SEP') return selectedWh;
    return warehouseOptions.find((w) => w.key === selectedWh)?.code || 'WH';
  };

  const handleExportExcel = async () => {
    if (computedAndFiltered.length === 0 || visibleColumns.length === 0) return;
    setIsExportingExcel(true);
    try {
      await exportReconciliationExcel({
        rows: computedAndFiltered.map((e) => e.row),
        visibleColumns,
        customColumns: settingsConfig.customColumns,
        fromDate: reportMeta?.fromDate || fromDate,
        toDate: reportMeta?.toDate || toDate,
        cuboidOpeningDate: reportMeta?.cuboidOpeningDate || shiftIsoDate(fromDate, -1),
        warehouseLabel: getWarehouseLabel(),
        warehouseFileTag: getWarehouseFileTag(),
      });
      setSuccessInfo({
        title: 'Excel Report Exported!',
        subtitle: `Exported ${computedAndFiltered.length} row(s) with separate audit columns, 2-tier colored headers, live formulas & dynamic SUBTOTAL totals.`,
        badges: [
          { label: 'Exported Rows', value: String(computedAndFiltered.length), tone: 'emerald' },
          { label: 'Active Columns', value: String(visibleColumns.length), tone: 'indigo' },
          {
            label: 'Formulas',
            value: String(settingsConfig.customColumns.length),
            tone: 'amber',
          },
        ],
      });
    } catch (err: any) {
      showToast(`Excel export failed: ${err?.message || 'Unknown error'}`, 'error');
    } finally {
      setIsExportingExcel(false);
    }
  };

  const handleExportPdf = () => {
    if (computedAndFiltered.length === 0 || visibleColumns.length === 0) return;
    try {
      exportReconciliationPdf({
        rows: computedAndFiltered.map((e) => e.row),
        visibleColumns,
        customColumns: settingsConfig.customColumns,
        fromDate: reportMeta?.fromDate || fromDate,
        toDate: reportMeta?.toDate || toDate,
        cuboidOpeningDate: reportMeta?.cuboidOpeningDate || shiftIsoDate(fromDate, -1),
        warehouseLabel: getWarehouseLabel(),
        warehouseFileTag: getWarehouseFileTag(),
      });
      setSuccessInfo({
        title: 'PDF Audit Report Downloaded!',
        subtitle: `Generated landscape PDF for ${getWarehouseLabel()} (${formatDisplayDate(
          fromDate
        )} → ${formatDisplayDate(toDate)}) with ${visibleColumns.length} selected column(s).`,
        badges: [
          { label: 'Rows', value: String(computedAndFiltered.length), tone: 'indigo' },
          { label: 'Matched', value: String(summaryStats.matched), tone: 'emerald' },
          { label: 'Mismatched', value: String(summaryStats.mismatched), tone: 'rose' },
        ],
      });
    } catch (err: any) {
      showToast(`PDF export failed: ${err?.message || 'Unknown error'}`, 'error');
    }
  };

  const applyQuickRange = (preset: 'today' | 'yesterday' | 'last7' | 'this_month' | 'last_month') => {
    if (!todayGmt6) return;
    let nextFrom = todayGmt6;
    let nextTo = todayGmt6;
    if (preset === 'yesterday') {
      const yest = shiftIsoDate(todayGmt6, -1);
      nextFrom = yest;
      nextTo = yest;
    } else if (preset === 'last7') {
      nextFrom = shiftIsoDate(todayGmt6, -6);
      nextTo = todayGmt6;
    } else if (preset === 'this_month') {
      nextFrom = `${todayGmt6.slice(0, 7)}-01`;
      nextTo = todayGmt6;
    } else if (preset === 'last_month') {
      const pm = getPreviousMonthRange(todayGmt6);
      nextFrom = pm.from;
      nextTo = pm.to;
    }
    setFromDate(nextFrom);
    setToDate(nextTo);
    generateReport({ from: nextFrom, to: nextTo, showSuccessModal: false });
  };

  const hasActiveTableFilters =
    selectedProducts.length > 0 ||
    filterWhSub !== 'ALL' ||
    filterSearch.trim() !== '' ||
    filterProductCode.trim() !== '' ||
    filterStatus !== 'ALL';

  const clearTableFilters = () => {
    setSelectedProducts([]);
    setFilterWhSub('ALL');
    setFilterSearch('');
    setFilterProductCode('');
    setFilterStatus('ALL');
  };

  // Compute sticky-left pixel offsets for the first 2 visible Identity columns (SL/Date & Warehouse)
  const stickyLeftOffsetMap = useMemo(() => {
    const map = new Map<string, number>();
    let offset = 0;
    let count = 0;
    for (const col of visibleColumns) {
      if ((col.key === 'sl_date' || col.key === 'wh_name') && count < 2) {
        map.set(col.key, offset);
        offset += col.minWidthPx || 120;
        count++;
      } else {
        break;
      }
    }
    return map;
  }, [visibleColumns]);

  const activePeriodFrom = reportMeta?.fromDate || fromDate;
  const activePeriodTo = reportMeta?.toDate || toDate;

  return (
    <div className="min-h-screen bg-slate-100/85 text-slate-800 pb-12">
      {/* Floating Toast */}
      {toast.text && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-[125] w-[92%] max-w-md animate-in slide-in-from-top-2">
          <div
            className={`px-4 py-3 rounded-2xl shadow-2xl border border-white/20 text-white text-xs sm:text-sm font-extrabold flex items-center justify-between gap-2 ${
              toast.type === 'error'
                ? 'bg-gradient-to-r from-rose-600 via-red-600 to-orange-500'
                : 'bg-gradient-to-r from-emerald-600 via-teal-500 to-cyan-500'
            }`}
          >
            <div className="flex items-center gap-2">
              {toast.type === 'error' ? <XCircle size={17} /> : <CheckCircle2 size={17} />}
              <span>{toast.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setToast({ text: '', type: '' })}
              className="font-black text-white/80 hover:text-white cursor-pointer"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* Sporty Dark Gradient Sticky Header */}
      <header className="bg-gradient-to-r from-slate-950 via-indigo-950 to-emerald-950 text-white border-b border-indigo-900/50 px-4 md:px-6 py-3.5 sticky top-0 z-30 shadow-md">
        <div className="max-w-[1720px] mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => window.history.back()}
              className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition shrink-0 cursor-pointer"
              title="Go Back"
            >
              <ArrowLeft size={18} />
            </button>
            <div className="w-9 h-9 rounded-xl bg-cyan-500/25 border border-cyan-400/50 flex items-center justify-center text-cyan-300 shrink-0">
              <Scale size={20} />
            </div>
            <div className="min-w-0">
              <h1 className="text-base md:text-xl font-black tracking-tight truncate">
                Stock Reconciliation Studio
              </h1>
              <p className="text-[11px] font-semibold text-cyan-200/85 truncate">
                Opening → Entries → Transfers → Distribution &amp; Gap → Closing vs CUBOID (Dynamic
                Partner Columns &amp; Custom Formulas)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSettingsModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-fuchsia-600 hover:bg-fuchsia-500 text-white text-xs font-black shadow-sm transition cursor-pointer"
            >
              <Settings size={14} />
              <span>Report Settings &amp; Formulas</span>
              {settingsConfig.customColumns.length > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-white text-fuchsia-800 text-[10px] font-black">
                  +{settingsConfig.customColumns.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={handleExportExcel}
              disabled={computedAndFiltered.length === 0 || isExportingExcel}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black shadow-sm transition disabled:opacity-40 cursor-pointer"
            >
              {isExportingExcel ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <FileSpreadsheet size={14} />
              )}
              <span>{isExportingExcel ? 'Exporting...' : 'Excel'}</span>
            </button>

            <button
              type="button"
              onClick={handleExportPdf}
              disabled={computedAndFiltered.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black shadow-sm transition disabled:opacity-40 cursor-pointer"
            >
              <FileText size={14} />
              <span>PDF</span>
            </button>
          </div>
        </div>
      </header>

      <div className="max-w-[1720px] mx-auto p-3.5 sm:p-5 space-y-4">
        {/* 1. MAIN FILTER & GENERATE REPORT CONTROL CARD */}
        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm space-y-3.5">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 items-end">
            <div className="md:col-span-4">
              <label className="block text-[10.5px] font-black text-slate-600 uppercase tracking-wider mb-1.5">
                Linked Warehouse
              </label>
              <select
                value={selectedWh}
                onChange={(e) => setSelectedWh(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-slate-50 border-2 border-slate-300 rounded-2xl text-xs sm:text-sm text-slate-900 font-black outline-none focus:border-indigo-500 focus:bg-white cursor-pointer h-[46px]"
              >
                <option value="ALL_SUM">All Warehouses (Sum)</option>
                <option value="ALL_SEP">All Warehouses (Separate)</option>
                <option disabled>──────────</option>
                {warehouseOptions.map((w) => (
                  <option key={w.key} value={w.key}>
                    [{w.code}] {w.name}
                    {!w.system_wh_id ? ' (CUBOID Only)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-3">
              <SportyDatePicker
                label="From Date (GMT+6)"
                value={fromDate}
                onChange={setFromDate}
                compact
                required
              />
            </div>

            <div className="md:col-span-3">
              <SportyDatePicker
                label="To Date (Closing • GMT+6)"
                value={toDate}
                onChange={setToDate}
                compact
                required
              />
            </div>

            <div className="md:col-span-2">
              <button
                type="button"
                onClick={() => generateReport({ showSuccessModal: true })}
                disabled={isGenerating || isInitializing || !fromDate || !toDate}
                className="w-full py-2.5 px-4 rounded-2xl bg-gradient-to-r from-indigo-600 via-blue-600 to-cyan-600 hover:brightness-110 text-white font-black shadow-md transition active:scale-[0.98] text-xs sm:text-sm disabled:opacity-45 flex justify-center items-center gap-2 h-[46px] cursor-pointer"
              >
                {isGenerating ? (
                  <>
                    <Loader2 size={15} className="animate-spin" />
                    <span>Generating...</span>
                  </>
                ) : (
                  <>
                    <Play size={14} className="fill-current" />
                    <span>Generate Report</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Quick Date Presets + Recent CUBOID Dates + Zero-Balance Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2.5 border-t border-slate-100 text-[11px]">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-black text-slate-400 uppercase mr-0.5">
                Quick Range:
              </span>
              {(
                [
                  { id: 'yesterday', label: 'Yesterday' },
                  { id: 'last7', label: 'Last 7 Days' },
                  { id: 'this_month', label: 'This Month' },
                  { id: 'last_month', label: 'Last Month' },
                ] as const
              ).map((qr) => (
                <button
                  key={qr.id}
                  type="button"
                  onClick={() => applyQuickRange(qr.id)}
                  className="px-2.5 py-1 rounded-xl bg-indigo-50/70 hover:bg-indigo-600 hover:text-white text-indigo-800 border border-indigo-200 font-extrabold transition cursor-pointer"
                >
                  {qr.label}
                </button>
              ))}

              {recentDates.length > 0 && (
                <>
                  <span className="text-[10px] font-black text-slate-400 uppercase ml-2 mr-0.5">
                    CUBOID Closing Dates:
                  </span>
                  {recentDates.slice(0, 6).map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => {
                        const nextFrom = fromDate && fromDate <= d ? fromDate : d;
                        setFromDate(nextFrom);
                        setToDate(d);
                        generateReport({ from: nextFrom, to: d, showSuccessModal: false });
                      }}
                      className={`px-2.5 py-1 rounded-xl font-extrabold border transition cursor-pointer ${
                        toDate === d
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-emerald-50 hover:text-emerald-800 hover:border-emerald-300'
                      }`}
                    >
                      {formatDisplayDate(d)}
                    </button>
                  ))}
                </>
              )}
            </div>

            <label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showZeroRows}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setShowZeroRows(checked);
                  generateReport({ zero: checked, showSuccessModal: false });
                }}
                className="accent-indigo-600 rounded cursor-pointer"
              />
              Show 0-Balance Items
            </label>
          </div>
        </div>

        {/* 2. THIN DARK SUMMARY BAR */}
        <div className="bg-gradient-to-r from-slate-950 via-slate-900 to-indigo-950 px-4 md:px-5 py-3.5 rounded-2xl border border-slate-800 shadow-md text-white">
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <span className="text-xs font-black text-cyan-300 uppercase tracking-wider whitespace-nowrap">
                {formatDisplayDate(activePeriodFrom) || '...'} →{' '}
                {formatDisplayDate(activePeriodTo) || '...'}
              </span>
              <span className="text-[11px] font-bold bg-white/10 text-slate-200 px-2.5 py-0.5 rounded-full">
                Rows: {computedAndFiltered.length}
              </span>
              {reportMeta && (
                <span
                  className={`text-[10.5px] font-bold px-2.5 py-0.5 rounded-full border ${
                    reportMeta.cuboidOpeningFallback
                      ? 'bg-amber-500/20 text-amber-200 border-amber-400/40'
                      : 'bg-teal-500/20 text-teal-200 border-teal-400/40'
                  }`}
                  title="Opening stock uses previous day's closing stock (or nearest prior CUBOID date if previous day was not scraped)"
                >
                  Opening Basis: {formatDisplayDate(reportMeta.cuboidOpeningDate)}
                  {reportMeta.cuboidOpeningFallback ? ' (Nearest Prior)' : ''}
                </span>
              )}
              {reportMeta && !reportMeta.cuboidClosingFound && (
                <span className="text-[10.5px] font-black px-2.5 py-0.5 rounded-full bg-rose-500/25 text-rose-200 border border-rose-400/40">
                  ⚠ No CUBOID data on {formatDisplayDate(reportMeta.toDate)}
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 sm:flex sm:flex-wrap sm:items-center sm:justify-end gap-2 sm:gap-x-4 sm:gap-y-1.5 tabular-nums">
              <div className="flex items-baseline justify-between sm:justify-start gap-1.5 bg-white/5 sm:bg-transparent px-3 py-1 sm:p-0 rounded-lg">
                <span className="text-[10px] text-emerald-400 font-bold uppercase">Matched</span>
                <span className="text-base font-black text-emerald-400">
                  {summaryStats.matched}
                </span>
              </div>
              <div className="hidden sm:block h-4 w-px bg-slate-700/80" />
              <div className="flex items-baseline justify-between sm:justify-start gap-1.5 bg-white/5 sm:bg-transparent px-3 py-1 sm:p-0 rounded-lg">
                <span className="text-[10px] text-rose-400 font-bold uppercase">Mismatched</span>
                <span className="text-base font-black text-rose-400">
                  {summaryStats.mismatched}
                </span>
              </div>
              <div className="hidden sm:block h-4 w-px bg-slate-700/80" />
              <div className="flex items-baseline justify-between sm:justify-start gap-1.5 bg-white/5 sm:bg-transparent px-3 py-1 sm:p-0 rounded-lg">
                <span className="text-[10px] text-amber-400 font-bold uppercase">Miss CUBOID</span>
                <span className="text-base font-black text-amber-400">
                  {summaryStats.missCuboid}
                </span>
              </div>
              <div className="hidden sm:block h-4 w-px bg-slate-700/80" />
              <div className="flex items-baseline justify-between sm:justify-start gap-1.5 bg-white/5 sm:bg-transparent px-3 py-1 sm:p-0 rounded-lg">
                <span className="text-[10px] text-emerald-300 font-bold uppercase">
                  CUBOID Close
                </span>
                <span className="text-base font-black text-emerald-300">
                  {summaryStats.cubClose.toLocaleString()}
                </span>
              </div>
              <div className="hidden sm:block h-4 w-px bg-slate-700/80" />
              <div className="flex items-baseline justify-between sm:justify-start gap-1.5 bg-white/5 sm:bg-transparent px-3 py-1 sm:p-0 rounded-lg">
                <span className="text-[10px] text-indigo-300 font-bold uppercase">
                  Our WH Close
                </span>
                <span className="text-base font-black text-indigo-300">
                  {summaryStats.ourClose.toLocaleString()}
                </span>
              </div>
              <div className="hidden sm:block h-4 w-px bg-slate-700/80" />
              <div className="col-span-2 sm:col-span-1 flex items-baseline justify-between sm:justify-start gap-1.5 bg-white/5 sm:bg-transparent px-3 py-1 sm:p-0 rounded-lg">
                <span className="text-[10px] text-slate-300 font-bold uppercase">Net Diff</span>
                <span
                  className={`text-base font-black ${
                    summaryStats.netDiff === 0
                      ? 'text-emerald-400'
                      : summaryStats.netDiff > 0
                      ? 'text-amber-400'
                      : 'text-rose-400'
                  }`}
                >
                  {summaryStats.netDiff > 0
                    ? `+${summaryStats.netDiff.toLocaleString()}`
                    : summaryStats.netDiff.toLocaleString()}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* 3. RECONCILIATION MATRIX TABLE CARD */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col w-full">
          {/* Toolbar Row 1: Group Quick Toggles + Presets + Settings Button */}
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-black uppercase text-slate-400 mr-0.5">
                Sections:
              </span>
              {(
                ['opening', 'entry', 'transfer', 'distribution', 'closing', 'custom'] as ColumnGroupId[]
              ).map((gId) => {
                if (gId === 'custom' && settingsConfig.customColumns.length === 0) return null;
                const active = isGroupActive(gId);
                const meta = GROUP_META[gId];
                return (
                  <button
                    key={gId}
                    type="button"
                    onClick={() => toggleGroupQuick(gId)}
                    className={`px-2.5 py-1 rounded-xl text-[11px] font-black border transition cursor-pointer ${
                      active
                        ? `${meta.uiHeaderBg} border-transparent shadow-2xs`
                        : 'bg-white text-slate-500 border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    {active ? '✓ ' : '+ '}
                    {meta.short}
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() =>
                  setSettingsConfig((prev) => ({
                    ...prev,
                    hideZeroValueColumns: !prev.hideZeroValueColumns,
                  }))
                }
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-black border transition cursor-pointer ${
                  settingsConfig.hideZeroValueColumns
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100'
                }`}
                title="Hide movement columns where all filtered rows are 0"
              >
                <EyeOff size={11} />
                <span>Hide 0-Cols</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {presets.length > 0 && (
                <div className="inline-flex items-center gap-1.5 bg-white border border-indigo-200 rounded-xl px-2.5 py-1">
                  <Layers size={12} className="text-indigo-600" />
                  <select
                    value={activePresetId}
                    onChange={(e) => {
                      const pid = e.target.value;
                      setActivePresetId(pid);
                      const found = presets.find((p) => p.id === pid);
                      if (found) {
                        setSettingsConfig({
                          selectedColumnKeys: [...(found.config.selectedColumnKeys || [])],
                          columnOrder: [...(found.config.columnOrder || [])],
                          customColumns: (found.config.customColumns || []).map((c) => ({ ...c })),
                          hideZeroValueColumns: Boolean(found.config.hideZeroValueColumns),
                        });
                        showToast(`Loaded preset "${found.name}"!`);
                      }
                    }}
                    className="bg-transparent text-[11px] font-extrabold text-indigo-950 outline-none cursor-pointer max-w-[170px]"
                  >
                    <option value="">Load Saved Preset...</option>
                    {presets.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <button
                type="button"
                onClick={() => setSettingsModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-fuchsia-50 hover:bg-fuchsia-100 text-fuchsia-900 border border-fuchsia-300 font-black text-[11px] cursor-pointer"
              >
                <Calculator size={12} />
                <span>+ Custom Formula / Columns ({visibleColumns.length})</span>
              </button>
            </div>
          </div>

          {/* Toolbar Row 2: Product, WH, Search, Code, Status Filters */}
          <div className="p-3.5 border-b border-slate-200 bg-white flex flex-col xl:flex-row xl:items-center justify-between gap-2.5">
            <div className="text-[11px] font-bold text-slate-500">
              Click any column header to sort • Click any row to open full{' '}
              <strong className="text-indigo-700">Row Audit Breakdown</strong>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 xl:flex xl:flex-row items-stretch sm:items-center gap-2">
              {uniqueWhNamesInTable.length > 1 && (
                <select
                  value={filterWhSub}
                  onChange={(e) => setFilterWhSub(e.target.value)}
                  className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl font-bold text-slate-700 outline-none focus:border-indigo-500 cursor-pointer xl:w-44"
                >
                  <option value="ALL">All Shown WHs ({uniqueWhNamesInTable.length})</option>
                  {uniqueWhNamesInTable.map((wn) => (
                    <option key={wn} value={wn}>
                      {wn}
                    </option>
                  ))}
                </select>
              )}

              <div className="relative xl:w-44" ref={productDropdownRef}>
                <button
                  type="button"
                  onClick={() => setIsProductDropdownOpen((v) => !v)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl font-bold text-slate-700 bg-white hover:border-indigo-500 transition flex justify-between items-center cursor-pointer"
                >
                  <span className="truncate">
                    {selectedProducts.length === 0
                      ? 'All Products'
                      : `${selectedProducts.length} Selected`}
                  </span>
                  <span className="text-[10px] text-slate-400 ml-2">▼</span>
                </button>
                {isProductDropdownOpen && (
                  <div className="absolute top-full left-0 mt-1.5 w-64 bg-white border border-slate-200 rounded-xl shadow-xl z-50 max-h-64 overflow-y-auto">
                    <div
                      onClick={() =>
                        setSelectedProducts(
                          selectedProducts.length === uniqueProductNames.length
                            ? []
                            : [...uniqueProductNames]
                        )
                      }
                      className="p-2.5 border-b border-slate-100 hover:bg-slate-50 cursor-pointer flex items-center sticky top-0 bg-white z-10"
                    >
                      <input
                        type="checkbox"
                        checked={
                          selectedProducts.length === uniqueProductNames.length &&
                          uniqueProductNames.length > 0
                        }
                        readOnly
                        className="mr-2 accent-indigo-600 pointer-events-none"
                      />
                      <span className="text-xs font-bold text-slate-800">
                        Select All ({uniqueProductNames.length})
                      </span>
                    </div>
                    {uniqueProductNames.map((name) => (
                      <div
                        key={name}
                        onClick={() =>
                          setSelectedProducts((prev) =>
                            prev.includes(name) ? prev.filter((x) => x !== name) : [...prev, name]
                          )
                        }
                        className="p-2 border-b border-slate-50 hover:bg-indigo-50/40 cursor-pointer flex items-center"
                      >
                        <input
                          type="checkbox"
                          checked={selectedProducts.includes(name)}
                          readOnly
                          className="mr-2 accent-indigo-600 pointer-events-none"
                        />
                        <span className="text-xs font-medium text-slate-700 truncate">{name}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="relative xl:w-44">
                <Search
                  size={13}
                  className="text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                />
                <input
                  type="text"
                  placeholder="Search Product / WH..."
                  value={filterSearch}
                  onChange={(e) => setFilterSearch(e.target.value)}
                  className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-xl outline-none focus:border-indigo-500 font-bold text-slate-700"
                />
              </div>

              <input
                type="text"
                placeholder="Code (e.g. 2303, 0035)..."
                value={filterProductCode}
                onChange={(e) => setFilterProductCode(e.target.value)}
                className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl outline-none focus:border-indigo-500 font-bold text-slate-700 xl:w-40"
              />

              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl outline-none focus:border-indigo-500 font-bold text-slate-700 cursor-pointer xl:w-40"
              >
                <option value="ALL">All Status</option>
                <option value="ISSUES_ONLY">Issues Only (≠ Matched)</option>
                <option value="MATCHED">Matched</option>
                <option value="MISMATCHED">Mismatched</option>
                <option value="MISSING_IN_CUBOID">Missing CUBOID</option>
                <option value="MISSING_IN_OUR_WH">Missing Our WH</option>
              </select>

              {hasActiveTableFilters && (
                <button
                  type="button"
                  onClick={clearTableFilters}
                  className="px-3 py-2 text-xs font-black text-rose-600 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-xl cursor-pointer shrink-0"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          {/* TABLE BODY */}
          {isInitializing || isGenerating ? (
            <div className="p-16 text-center flex flex-col items-center justify-center gap-2.5 text-slate-500">
              <Loader2 size={28} className="animate-spin text-indigo-600" />
              <span className="text-xs font-black uppercase tracking-wider">
                Calculating Opening, Entries, Transfers, Distribution &amp; Closing Balances...
              </span>
            </div>
          ) : computedAndFiltered.length === 0 ? (
            <div className="p-14 text-center space-y-2">
              <p className="text-4xl opacity-35">📊</p>
              <p className="text-sm font-bold text-slate-600">
                No reconciliation records found for the selected period &amp; filters.
              </p>
              <p className="text-xs text-slate-400">
                Try adjusting From/To Date, enabling &ldquo;Show 0-Balance Items&rdquo;, or clicking{' '}
                <strong>Generate Report</strong>.
              </p>
            </div>
          ) : (
            <>
              {/* DESKTOP HORIZONTAL-SCROLL MATRIX WITH 2-TIER HEADERS & STICKY LEFT IDENTITY */}
              <div className="hidden md:block w-full overflow-x-auto max-h-[68vh] overflow-y-auto custom-scrollbar">
                <table className="w-full text-left border-collapse">
                  <thead className="sticky top-0 z-20 shadow-xs">
                    {/* Tier 1: Group Category Headers */}
                    <tr>
                      {headerGroupSpans.map((sp, idx) => (
                        <th
                          key={`${sp.group}-${idx}`}
                          colSpan={sp.count}
                          className={`py-2 px-2.5 text-[10px] font-black uppercase tracking-wider text-center border-r border-white/20 whitespace-nowrap ${
                            GROUP_META[sp.group].uiHeaderBg
                          }`}
                        >
                          {sp.label}
                        </th>
                      ))}
                    </tr>

                    {/* Tier 2: Sortable Individual Column Headers */}
                    <tr className="border-b-2 border-slate-300">
                      {visibleColumns.map((col) => {
                        const isSticky = stickyLeftOffsetMap.has(col.key);
                        const stickyLeft = stickyLeftOffsetMap.get(col.key);
                        const isSorted = sortColKey === col.key;
                        const gMeta = GROUP_META[col.group];

                        return (
                          <th
                            key={col.key}
                            onClick={() => handleSortHeader(col.key)}
                            style={{
                              minWidth: `${col.minWidthPx || 105}px`,
                              ...(isSticky ? { left: `${stickyLeft}px` } : {}),
                            }}
                            className={`py-2.5 px-2.5 text-[10px] font-black uppercase tracking-tight border-r border-slate-200/80 cursor-pointer select-none hover:brightness-95 transition ${
                              gMeta.uiSubBg
                            } ${isSticky ? 'sticky z-30 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.12)]' : ''}`}
                            title={`${col.label}${
                              col.formula ? ` | Formula: ${col.formula}` : ''
                            } (Click to sort)`}
                          >
                            <div
                              className={`flex items-center gap-1 ${
                                col.align === 'right'
                                  ? 'justify-end'
                                  : col.align === 'center'
                                  ? 'justify-center'
                                  : 'justify-start'
                              }`}
                            >
                              <span className="leading-tight">{col.shortLabel}</span>
                              {isSorted ? (
                                sortDir === 'asc' ? (
                                  <ArrowUp size={11} className="shrink-0 text-indigo-700" />
                                ) : (
                                  <ArrowDown size={11} className="shrink-0 text-indigo-700" />
                                )
                              ) : (
                                <ArrowUpDown size={10} className="shrink-0 opacity-35" />
                              )}
                            </div>
                          </th>
                        );
                      })}
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-slate-200/75 text-xs">
                    {computedAndFiltered.map(({ row, vals }, rIdx) => {
                      const isEven = rIdx % 2 === 0;
                      const stickyBg = isEven ? 'bg-white' : 'bg-slate-50';

                      return (
                        <tr
                          key={`${row.row_key}-${rIdx}`}
                          onClick={() => setAuditRow(row)}
                          className={`${
                            isEven ? 'bg-white' : 'bg-slate-50/70'
                          } hover:bg-indigo-50/55 transition-colors cursor-pointer`}
                        >
                          {visibleColumns.map((col) => {
                            const isSticky = stickyLeftOffsetMap.has(col.key);
                            const stickyLeft = stickyLeftOffsetMap.get(col.key);
                            const stickyStyle = isSticky ? { left: `${stickyLeft}px` } : undefined;
                            const stickyCls = isSticky
                              ? `sticky z-10 ${stickyBg} shadow-[2px_0_4px_-2px_rgba(0,0,0,0.08)]`
                              : '';

                            if (col.key === 'sl_date') {
                              return (
                                <td
                                  key={col.key}
                                  style={stickyStyle}
                                  className={`py-2 px-2 text-center border-r border-slate-200/60 align-middle ${stickyCls}`}
                                >
                                  <span className="font-black text-slate-600 block leading-none">
                                    {rIdx + 1}
                                  </span>
                                  <span className="text-[9.5px] font-semibold text-slate-400 block mt-1 whitespace-nowrap">
                                    {formatDisplayDate(row.to_date)}
                                  </span>
                                </td>
                              );
                            }

                            if (col.key === 'wh_name') {
                              return (
                                <td
                                  key={col.key}
                                  style={stickyStyle}
                                  className={`py-2 px-2.5 border-r border-slate-200/60 align-middle ${stickyCls}`}
                                >
                                  <span className="inline-block text-[9.5px] font-mono font-bold text-slate-700 bg-slate-100 border border-slate-200 px-1.5 py-0.2 rounded mb-0.5">
                                    {row.wh_code}
                                  </span>
                                  <p className="text-[11px] font-bold text-slate-800 leading-snug line-clamp-2">
                                    {row.wh_name}
                                  </p>
                                </td>
                              );
                            }

                            if (col.key === 'cuboid_product') {
                              return (
                                <td
                                  key={col.key}
                                  className="py-2 px-2.5 border-r border-slate-200/60 bg-emerald-50/15 align-middle"
                                >
                                  {row.has_cuboid ? (
                                    <>
                                      <span className="inline-block text-[9.5px] font-mono font-bold text-emerald-800 bg-white border border-emerald-200 px-1.5 py-0.2 rounded mb-0.5">
                                        {row.cuboid_product_code}
                                      </span>
                                      <p className="text-[11px] font-bold text-slate-900 leading-snug line-clamp-2">
                                        {row.cuboid_product_name}
                                      </p>
                                    </>
                                  ) : (
                                    <span className="text-slate-300 font-bold">-</span>
                                  )}
                                </td>
                              );
                            }

                            if (col.key === 'our_product') {
                              return (
                                <td
                                  key={col.key}
                                  className="py-2 px-2.5 border-r border-slate-200/60 bg-indigo-50/15 align-middle"
                                >
                                  {row.has_our ? (
                                    <>
                                      <span className="inline-block text-[9.5px] font-mono font-bold text-indigo-800 bg-white border border-indigo-200 px-1.5 py-0.2 rounded mb-0.5">
                                        {row.wh_product_code}
                                      </span>
                                      <p className="text-[11px] font-bold text-slate-900 leading-snug line-clamp-2">
                                        {row.wh_product_name}
                                      </p>
                                    </>
                                  ) : (
                                    <span className="text-slate-300 font-bold">-</span>
                                  )}
                                </td>
                              );
                            }

                            if (col.kind === 'status') {
                              return (
                                <td
                                  key={col.key}
                                  className="py-2 px-2 text-center border-r border-slate-200/50 align-middle whitespace-nowrap"
                                >
                                  {row.status === 'MATCHED' && (
                                    <span className="inline-block text-[9.5px] font-black bg-emerald-50 border border-emerald-200 text-emerald-700 px-2 py-0.5 rounded-md uppercase">
                                      Matched
                                    </span>
                                  )}
                                  {row.status === 'MISMATCHED' && (
                                    <span className="inline-block text-[9.5px] font-black bg-rose-50 border border-rose-200 text-rose-700 px-2 py-0.5 rounded-md uppercase">
                                      Mismatched
                                    </span>
                                  )}
                                  {row.status === 'MISSING_IN_CUBOID' && (
                                    <span className="inline-block text-[9.5px] font-black bg-amber-50 border border-amber-200 text-amber-700 px-2 py-0.5 rounded-md uppercase">
                                      Miss CUBOID
                                    </span>
                                  )}
                                  {row.status === 'MISSING_IN_OUR_WH' && (
                                    <span className="inline-block text-[9.5px] font-black bg-purple-50 border border-purple-200 text-purple-700 px-2 py-0.5 rounded-md uppercase">
                                      Miss Our WH
                                    </span>
                                  )}
                                </td>
                              );
                            }

                            const num = Number(vals[col.key] ?? 0);

                            if (col.kind === 'diff') {
                              return (
                                <td
                                  key={col.key}
                                  className="py-2 px-2.5 text-right border-r border-slate-200/60 align-middle tabular-nums whitespace-nowrap"
                                >
                                  {num === 0 ? (
                                    <span className="font-bold text-slate-400">0</span>
                                  ) : (
                                    <span
                                      className={`inline-block text-[11px] font-black px-1.5 py-0.5 rounded-md border ${
                                        num > 0
                                          ? 'bg-amber-50 text-amber-700 border-amber-200'
                                          : 'bg-rose-50 text-rose-700 border-rose-200'
                                      }`}
                                    >
                                      {num > 0 ? `+${num.toLocaleString()}` : num.toLocaleString()}
                                    </span>
                                  )}
                                </td>
                              );
                            }

                            let cellBg = '';
                            let valColor = num === 0 ? 'text-slate-300 font-semibold' : 'text-slate-900 font-black';
                            if (col.group === 'opening') {
                              cellBg = 'bg-teal-50/25';
                              valColor = num === 0 ? 'text-slate-400 font-bold' : 'text-teal-800 font-black';
                            } else if (col.group === 'entry') {
                              cellBg = 'bg-emerald-50/20';
                              if (num !== 0) valColor = 'text-emerald-700 font-black';
                            } else if (col.group === 'transfer') {
                              cellBg = 'bg-sky-50/20';
                              if (num !== 0) valColor = 'text-sky-800 font-black';
                            } else if (col.group === 'distribution') {
                              cellBg = 'bg-amber-50/25';
                              if (num !== 0) {
                                valColor =
                                  col.key === 'shortage_gap'
                                    ? 'text-rose-700 font-black'
                                    : 'text-amber-800 font-black';
                              }
                            } else if (col.key === 'cuboid_closing') {
                              cellBg = 'bg-emerald-50/35';
                              valColor = 'text-emerald-700 font-black';
                            } else if (col.key === 'our_closing') {
                              cellBg = 'bg-indigo-50/35';
                              valColor = num < 0 ? 'text-rose-600 font-black' : 'text-indigo-700 font-black';
                            } else if (col.kind === 'formula') {
                              cellBg = 'bg-fuchsia-50/35';
                              valColor = 'text-fuchsia-800 font-black';
                            }

                            return (
                              <td
                                key={col.key}
                                className={`py-2 px-2.5 text-right border-r border-slate-200/50 align-middle tabular-nums whitespace-nowrap ${cellBg}`}
                              >
                                <span className={valColor}>
                                  {formatNumericDisplay(num, col.decimals ?? 0, col.suffix || '')}
                                </span>
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>

                  {/* Sticky Dark Grand Total Footer */}
                  <tfoot className="sticky bottom-0 z-20">
                    <tr className="bg-slate-950 text-white font-bold tabular-nums">
                      {visibleColumns.map((col, idx) => {
                        const isSticky = stickyLeftOffsetMap.has(col.key);
                        const stickyLeft = stickyLeftOffsetMap.get(col.key);
                        const stickyStyle = isSticky ? { left: `${stickyLeft}px` } : undefined;
                        const stickyCls = isSticky ? 'sticky z-30 bg-slate-950' : '';

                        if (idx === 0) {
                          return (
                            <td
                              key={col.key}
                              style={stickyStyle}
                              className={`py-3 px-2.5 text-center text-[10.5px] font-black uppercase text-cyan-300 border-r border-slate-800 whitespace-nowrap ${stickyCls}`}
                            >
                              TOTAL ({computedAndFiltered.length})
                            </td>
                          );
                        }
                        if (col.kind === 'text' || col.kind === 'status') {
                          return (
                            <td
                              key={col.key}
                              style={stickyStyle}
                              className={`py-3 px-2.5 border-r border-slate-800 ${stickyCls}`}
                            />
                          );
                        }

                        const sumVal = columnTotals[col.key] || 0;
                        let sumColor = 'text-white';
                        if (col.group === 'opening') sumColor = 'text-teal-300';
                        else if (col.group === 'entry') sumColor = 'text-emerald-300';
                        else if (col.group === 'transfer') sumColor = 'text-sky-300';
                        else if (col.group === 'distribution') sumColor = 'text-amber-300';
                        else if (col.key === 'cuboid_closing') sumColor = 'text-emerald-400';
                        else if (col.key === 'our_closing') sumColor = 'text-indigo-300';
                        else if (col.kind === 'formula') sumColor = 'text-fuchsia-300';
                        else if (col.kind === 'diff') {
                          sumColor =
                            sumVal === 0
                              ? 'text-emerald-400'
                              : sumVal > 0
                              ? 'text-amber-400'
                              : 'text-rose-400';
                        }

                        return (
                          <td
                            key={col.key}
                            className={`py-3 px-2.5 text-right text-xs font-black border-r border-slate-800 whitespace-nowrap ${sumColor}`}
                          >
                            {col.kind === 'diff'
                              ? sumVal > 0
                                ? `+${Math.round(sumVal).toLocaleString()}`
                                : Math.round(sumVal).toLocaleString()
                              : formatNumericDisplay(sumVal, col.decimals ?? 0, col.suffix || '')}
                          </td>
                        );
                      })}
                    </tr>
                  </tfoot>
                </table>
              </div>

              {/* MOBILE CARD LIST */}
              <div className="md:hidden divide-y divide-slate-200">
                {computedAndFiltered.map(({ row, vals }, idx) => {
                  const diff = vals.difference || 0;
                  return (
                    <div
                      key={`${row.row_key}-${idx}`}
                      className={`p-3.5 space-y-2.5 ${idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/70'}`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-[10px]">
                            <span className="font-black text-slate-400">#{idx + 1}</span>
                            <span className="font-mono font-bold px-1.5 py-0.2 rounded bg-slate-100 border border-slate-200 text-slate-700">
                              WH: {row.wh_code}
                            </span>
                            <span className="font-mono font-bold text-indigo-700">
                              {row.wh_product_code !== '-'
                                ? row.wh_product_code
                                : row.cuboid_product_code}
                            </span>
                          </div>
                          <p className="font-black text-slate-900 text-sm mt-0.5 leading-snug">
                            {row.display_product_name}
                          </p>
                          <p className="text-[11px] font-semibold text-slate-500 truncate">
                            {row.wh_name}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => setAuditRow(row)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-indigo-50 text-indigo-800 border border-indigo-200 text-[11px] font-black shrink-0 cursor-pointer"
                        >
                          <Eye size={12} />
                          <span>Audit</span>
                        </button>
                      </div>

                      <div className="grid grid-cols-3 gap-1.5 text-center tabular-nums text-xs">
                        <div className="p-2 rounded-xl bg-teal-50 border border-teal-200">
                          <span className="block text-[9px] font-black uppercase text-teal-800">
                            WH Open
                          </span>
                          <span className="font-black text-teal-950">
                            {(vals.our_opening || 0).toLocaleString()}
                          </span>
                        </div>
                        <div className="p-2 rounded-xl bg-amber-50 border border-amber-200">
                          <span className="block text-[9px] font-black uppercase text-amber-800">
                            Distributed
                          </span>
                          <span className="font-black text-amber-900">
                            {(vals.distributed_qty || 0).toLocaleString()}
                          </span>
                        </div>
                        <div className="p-2 rounded-xl bg-rose-50 border border-rose-200">
                          <span className="block text-[9px] font-black uppercase text-rose-800">
                            Shortage
                          </span>
                          <span className="font-black text-rose-700">
                            {(vals.shortage_gap || 0).toLocaleString()}
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-1.5 text-center tabular-nums text-xs">
                        <div className="p-2 rounded-xl bg-emerald-50 border border-emerald-200">
                          <span className="block text-[9px] font-black uppercase text-emerald-800">
                            CUBOID Close
                          </span>
                          <span className="font-black text-emerald-700">
                            {(vals.cuboid_closing || 0).toLocaleString()}
                          </span>
                        </div>
                        <div className="p-2 rounded-xl bg-indigo-50 border border-indigo-200">
                          <span className="block text-[9px] font-black uppercase text-indigo-800">
                            Our WH Close
                          </span>
                          <span className="font-black text-indigo-800">
                            {(vals.our_closing || 0).toLocaleString()}
                          </span>
                        </div>
                        <div
                          className={`p-2 rounded-xl border ${
                            diff === 0
                              ? 'bg-slate-50 border-slate-200 text-slate-500'
                              : diff > 0
                              ? 'bg-amber-50 border-amber-200 text-amber-700'
                              : 'bg-rose-50 border-rose-200 text-rose-700'
                          }`}
                        >
                          <span className="block text-[9px] font-black uppercase opacity-80">
                            Diff
                          </span>
                          <span className="font-black">
                            {diff > 0 ? `+${diff.toLocaleString()}` : diff.toLocaleString()}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </div>

      {/* MODALS: REPORT SETTINGS + ROW AUDIT + GREEN-TICK SUCCESS */}
      <ReportSettingsModal
        open={settingsModalOpen}
        onClose={() => setSettingsModalOpen(false)}
        partners={partners}
        allColumns={allColumns}
        config={settingsConfig}
        sampleRow={computedAndFiltered[0]?.row || rows[0] || null}
        presets={presets}
        presetsDbSupported={presetsDbSupported}
        onApplyConfig={(next) => {
          setSettingsConfig(next);
          showToast(
            `Applied ${next.selectedColumnKeys.length} column(s) & ${next.customColumns.length} formula(s)!`
          );
        }}
        onResetDefault={() => {
          const baseDefs = buildAllColumnDefs(partners, []);
          const keys = baseDefs.map((c) => c.key);
          setSettingsConfig({
            selectedColumnKeys: keys,
            columnOrder: keys,
            customColumns: [],
            hideZeroValueColumns: false,
          });
          setActivePresetId('');
          showToast('Reset columns and formulas to default.');
        }}
        onSavePreset={handleSavePreset}
        onDeletePreset={handleDeletePreset}
      />

      <RowAuditModal
        row={auditRow}
        partners={partners}
        customColumns={settingsConfig.customColumns}
        cuboidOpeningDate={reportMeta?.cuboidOpeningDate || shiftIsoDate(fromDate, -1)}
        onClose={() => setAuditRow(null)}
      />

      <ActionSuccessModal info={successInfo} onClose={() => setSuccessInfo(null)} />
    </div>
  );
}