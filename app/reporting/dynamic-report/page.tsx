'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx-js-style';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import SportyDatePicker from '@/app/components/SportyDatePicker';
import {
  DIST_METRIC_META,
  DynamicReportTab,
  PivotTableResult,
  SEVEN_COL_METRICS,
  WH_DIMENSION_META,
  WH_METRIC_META,
  formatRangeLabel,
  isDbDimKey,
  isDbMetricKey,
} from '@/lib/dynamicReportEngine';
import CubeBuilderPanel, { DirectDbTableOption } from './components/CubeBuilderPanel';
import PivotTableViewer from './components/PivotTableViewer';
import SavedArchiveModal, {
  SavedFinalReportItem,
  SavedFormatItem,
} from './components/SavedArchiveModal';
import {
  Archive,
  ArrowLeft,
  ArrowRight,
  Bookmark,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  FileSpreadsheet,
  FileText,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Sliders,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';

function getGmt6NowDisplay(): string {
  return (
    new Date().toLocaleString('en-GB', {
      timeZone: 'Asia/Dhaka',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }) + ' (GMT+6)'
  );
}

function makeBlankTab(idx: number): DynamicReportTab {
  return {
    id: `dyn-tab-${Date.now()}-${idx}`,
    title: `Report Sheet ${idx}`,
    domain: 'unified',
    customReportTitle: '',
    customSubtitle: '',
    rows: ['dp', 'manifest'],
    columns: [],
    summaryMetrics: [],
    values: [...SEVEN_COL_METRICS],
    calculatedFields: [],
    customMergedHeaders: [],
    customLeafOrder: [],
    customRowOrder: [],
    dimSortModes: {},
    customDimOrder: {},
    dimFilters: {},
    showRowGroupTotals: true,
    showColGroupTotals: false,
    showRowTotal: false,
    showColTotal: true,
    hideZeroRows: false,
  };
}

function detectTabSourceTag(tab: DynamicReportTab): { label: string; cls: string } {
  const allDims = [...(tab.rows || []), ...(tab.columns || [])];
  const allMetrics = [...(tab.values || []), ...(tab.summaryMetrics || [])];

  const hasDb = allDims.some(isDbDimKey) || allMetrics.some(isDbMetricKey);
  const hasWh =
    allDims.some((d) => d in WH_DIMENSION_META && d !== 'product' && d !== 'date' && d !== 'month') ||
    allMetrics.some((m) => m in WH_METRIC_META);
  const hasDist =
    allDims.some((d) => d === 'dp' || d === 'manifest' || d === 'manifest_type' || d === 'stream') ||
    allMetrics.some((m) => m in DIST_METRIC_META);

  const count = Number(hasDb) + Number(hasWh) + Number(hasDist);
  if (count >= 2) return { label: 'MIX', cls: 'bg-gradient-to-r from-indigo-600 to-emerald-600 text-white' };
  if (hasDb) return { label: 'DB', cls: 'bg-violet-100 text-violet-800' };
  if (hasWh) return { label: 'WH', cls: 'bg-emerald-100 text-emerald-800' };
  return { label: 'DIST', cls: 'bg-indigo-100 text-indigo-800' };
}

function parsePlainPercentNumber(raw: any): number | null {
  if (typeof raw === 'number') return raw / 100;
  const s = String(raw || '').trim();
  if (!s.endsWith('%')) return null;
  const num = parseFloat(s.slice(0, -1));
  return Number.isFinite(num) ? num / 100 : null;
}

function buildSlicedHeaderGrid(
  res: PivotTableResult,
  leafStartIdx: number,
  leafEndIdx: number
): {
  headerAoa: string[][];
  headerKinds: string[][];
  merges: { s: { r: number; c: number }; e: { r: number; c: number } }[];
} {
  const dimCount = 1 + res.rowHeaders.length;
  const slicedLeaves = res.leafColumns.slice(leafStartIdx, leafEndIdx);
  const totalCols = dimCount + slicedLeaves.length;

  const hasBanner = res.hasCustomTopBanner;
  const groupLevels = slicedLeaves[0]?.groupPath?.length || 0;
  const totalRows = (hasBanner ? 1 : 0) + groupLevels + 1;

  const headerAoa: string[][] = Array.from({ length: totalRows }, () => Array(totalCols).fill(''));
  const headerKinds: string[][] = Array.from({ length: totalRows }, () => Array(totalCols).fill(''));
  const merges: { s: { r: number; c: number }; e: { r: number; c: number } }[] = [];

  headerAoa[0][0] = 'SL';
  for (let r = 0; r < totalRows; r++) headerKinds[r][0] = 'dim';
  if (totalRows > 1) merges.push({ s: { r: 0, c: 0 }, e: { r: totalRows - 1, c: 0 } });

  res.rowHeaders.forEach((rh, idx) => {
    const col = 1 + idx;
    headerAoa[0][col] = rh;
    for (let r = 0; r < totalRows; r++) headerKinds[r][col] = 'dim';
    if (totalRows > 1) merges.push({ s: { r: 0, c: col }, e: { r: totalRows - 1, c: col } });
  });

  let rowOffset = 0;
  if (hasBanner) {
    let i = 0;
    while (i < slicedLeaves.length) {
      const start = slicedLeaves[i];
      let span = 1;
      while (
        i + span < slicedLeaves.length &&
        slicedLeaves[i + span].topCustomBanner === start.topCustomBanner
      ) {
        span++;
      }
      headerAoa[0][dimCount + i] = start.topCustomBanner || '';
      for (let cc = 0; cc < span; cc++) headerKinds[0][dimCount + i + cc] = 'custom_banner';
      if (span > 1) {
        merges.push({ s: { r: 0, c: dimCount + i }, e: { r: 0, c: dimCount + i + span - 1 } });
      }
      i += span;
    }
    rowOffset = 1;
  }

  for (let lvl = 0; lvl < groupLevels; lvl++) {
    let i = 0;
    while (i < slicedLeaves.length) {
      const start = slicedLeaves[i];
      const matches = (a: (typeof slicedLeaves)[number], b: (typeof slicedLeaves)[number]) => {
        if (a.kind !== b.kind && !(a.kind === 'pivot_leaf' && b.kind === 'col_group_total')) {
          return false;
        }
        for (let k = 0; k <= lvl; k++) {
          if ((a.groupPath[k] || '') !== (b.groupPath[k] || '')) return false;
        }
        return true;
      };
      let span = 1;
      while (i + span < slicedLeaves.length && matches(start, slicedLeaves[i + span])) span++;
      headerAoa[rowOffset + lvl][dimCount + i] = start.groupPath[lvl] || '';
      for (let cc = 0; cc < span; cc++) {
        headerKinds[rowOffset + lvl][dimCount + i + cc] = start.kind;
      }
      if (span > 1) {
        merges.push({
          s: { r: rowOffset + lvl, c: dimCount + i },
          e: { r: rowOffset + lvl, c: dimCount + i + span - 1 },
        });
      }
      i += span;
    }
  }

  slicedLeaves.forEach((lc, idx) => {
    headerAoa[rowOffset + groupLevels][dimCount + idx] = lc.metricLabel;
    headerKinds[rowOffset + groupLevels][dimCount + idx] = lc.kind;
  });

  return { headerAoa, headerKinds, merges };
}

export default function DynamicPivotReportPage() {
  const [initLoading, setInitLoading] = useState(true);
  const [isGenerating, setIsGenerating] = useState(false);
  const [savingWorkspace, setSavingWorkspace] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  // Master Data for All 3 Cube Sources
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [dps, setDps] = useState<any[]>([]);
  const [manifestTypes, setManifestTypes] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [manifests, setManifests] = useState<any[]>([]);
  const [warehouses, setWarehouses] = useState<any[]>([]);
  const [partners, setPartners] = useState<any[]>([]);
  const [cuboidWarehouses, setCuboidWarehouses] = useState<string[]>([]);
  const [directDbTables, setDirectDbTables] = useState<DirectDbTableOption[]>([]);

  // Dates
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  // Multi-Tab Workspace State
  const [tabs, setTabs] = useState<DynamicReportTab[]>([]);
  const [activeTabId, setActiveTabId] = useState('');
  const [builderExpanded, setBuilderExpanded] = useState(true);
  const [results, setResults] = useState<Record<string, PivotTableResult>>({});

  // Per-tab excluded row keys (for checkbox selection before export)
  const [excludedRowsByTab, setExcludedRowsByTab] = useState<Record<string, Set<string>>>({});

  // Saved Formats & Archived Reports
  const [savedFormats, setSavedFormats] = useState<SavedFormatItem[]>([]);
  const [savedReports, setSavedReports] = useState<SavedFinalReportItem[]>([]);
  const [archiveModalMode, setArchiveModalMode] = useState<'formats' | 'reports' | null>(null);

  // Viewing Archived Frozen Report State
  const [viewingArchive, setViewingArchive] = useState<{
    id: string;
    title: string;
    period: string;
    savedBy: string;
    savedAt: string;
  } | null>(null);

  // Export Modal
  const [exportModal, setExportModal] = useState<{
    kind: 'excel' | 'pdf';
    mainTitle: string;
    subtitle: string;
    fileName: string;
    pdfLayout: 'split_a4' | 'single_wide';
    pdfColsPerPage: number;
  } | null>(null);

  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const showNotice = useCallback((type: 'ok' | 'err', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 5500);
  }, []);

  const callApi = useCallback(async (action: string, payload?: any, masterPassword?: string) => {
    const res = await fetch('/api/reporting/dynamic-report', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify({ action, payload, masterPassword }),
    });
    if (res.status === 401) {
      window.location.replace('/login');
      throw new Error('Session expired. Please sign in again.');
    }
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Operation failed.');
    return data;
  }, []);

  const fetchInitialData = useCallback(async () => {
    setInitLoading(true);
    try {
      const res = await fetch('/api/reporting/dynamic-report', { cache: 'no-store' });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load Dynamic Report Builder.');

      setIsSuperAdmin(Boolean(data.is_super_admin));
      setDps(data.distribution_points || []);
      setManifestTypes(data.manifest_types || []);
      setProducts(data.products || []);
      setManifests(data.manifests || []);
      setWarehouses(data.warehouses || []);
      setPartners(data.partners || []);
      setCuboidWarehouses(data.cuboid_warehouses || []);
      setDirectDbTables(data.direct_db_tables || []);
      setSavedFormats(data.saved_formats || []);
      setSavedReports(data.saved_reports || []);

      if (data.archive_warning) {
        showNotice('err', `Archive table warning: ${data.archive_warning}`);
      }

      if (data.month_start_gmt6) setFromDate((prev) => prev || data.month_start_gmt6);
      if (data.today_gmt6) setToDate((prev) => prev || data.today_gmt6);

      const loadedTabs: DynamicReportTab[] = data.tabs || [];
      setTabs(loadedTabs);
      if (loadedTabs.length > 0) {
        setActiveTabId((prev) =>
          prev && loadedTabs.some((t) => t.id === prev) ? prev : loadedTabs[0].id
        );
      }
    } catch (err: any) {
      showNotice('err', err?.message || 'Unable to load initial data.');
    } finally {
      setInitLoading(false);
    }
  }, [showNotice]);

  useEffect(() => {
    fetchInitialData();
  }, [fetchInitialData]);

  const activeTab = useMemo(
    () => tabs.find((t) => t.id === activeTabId) || tabs[0] || null,
    [tabs, activeTabId]
  );

  const activeResult = activeTab ? results[activeTab.id] || null : null;
  const activeExcludedRows = activeTab
    ? excludedRowsByTab[activeTab.id] || new Set<string>()
    : new Set<string>();
  const hasGeneratedAny = Object.keys(results).length > 0;

  const updateActiveTab = (nextTab: DynamicReportTab) => {
    setTabs((prev) => prev.map((t) => (t.id === nextTab.id ? nextTab : t)));
  };

  // --- Row Selection Handlers ---
  const handleToggleRowSelect = (rowKey: string) => {
    if (!activeTab) return;
    setExcludedRowsByTab((prev) => {
      const nextSet = new Set(prev[activeTab.id] || []);
      if (nextSet.has(rowKey)) nextSet.delete(rowKey);
      else nextSet.add(rowKey);
      return { ...prev, [activeTab.id]: nextSet };
    });
  };

  const handleSelectAllRows = () => {
    if (!activeTab) return;
    setExcludedRowsByTab((prev) => ({ ...prev, [activeTab.id]: new Set<string>() }));
  };

  const handleUnselectAllRows = (allKeys: string[]) => {
    if (!activeTab) return;
    setExcludedRowsByTab((prev) => ({ ...prev, [activeTab.id]: new Set(allKeys) }));
  };

  // --- Multi-Tab Management ---
  const handleAddTab = () => {
    const nt = makeBlankTab(tabs.length + 1);
    setTabs((prev) => [...prev, nt]);
    setActiveTabId(nt.id);
    setBuilderExpanded(true);
    setViewingArchive(null);
  };

  const handleDuplicateTab = () => {
    if (!activeTab) return;
    const clone: DynamicReportTab = {
      ...JSON.parse(JSON.stringify(activeTab)),
      id: `dyn-tab-${Date.now()}`,
      title: `${activeTab.title} (Copy)`,
    };
    setTabs((prev) => [...prev, clone]);
    setActiveTabId(clone.id);
    setViewingArchive(null);
  };

  const handleDeleteTab = (id: string) => {
    if (tabs.length <= 1) {
      showNotice('err', 'At least one tab is required.');
      return;
    }
    const next = tabs.filter((t) => t.id !== id);
    setTabs(next);
    setResults((prev) => {
      const copy = { ...prev };
      delete copy[id];
      return copy;
    });
    if (activeTabId === id) setActiveTabId(next[0].id);
  };

  const handleMoveTab = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= tabs.length) return;
    const copy = [...tabs];
    const [moved] = copy.splice(idx, 1);
    copy.splice(target, 0, moved);
    setTabs(copy);
  };

  // --- Generate Report ---
  const runGenerate = async (tabsToGenerate: DynamicReportTab[], mergeIntoExisting = false) => {
    if (!fromDate || !toDate || toDate < fromDate) {
      showNotice('err', 'Please select a valid From Date and To Date.');
      return;
    }
    setIsGenerating(true);
    try {
      const data = await callApi('generate', {
        from_date: fromDate,
        to_date: toDate,
        tabs: tabsToGenerate,
      });
      setViewingArchive(null);
      if (mergeIntoExisting) {
        setResults((prev) => ({ ...prev, ...(data.results || {}) }));
      } else {
        setResults(data.results || {});
        setExcludedRowsByTab({});
        showNotice('ok', `Generated ${tabsToGenerate.length} unified report tab(s)!`);
      }
    } catch (err: any) {
      showNotice('err', err?.message || 'Report generation failed.');
    } finally {
      setIsGenerating(false);
    }
  };

  // Live In-Table Column & Row Reordering
  const handleReorderLeafColumns = async (nextOrderIds: string[]) => {
    if (!activeTab || viewingArchive) return;
    const updatedTab: DynamicReportTab = { ...activeTab, customLeafOrder: nextOrderIds };
    updateActiveTab(updatedTab);
    await runGenerate([updatedTab], true);
  };

  const handleResetLeafColumnOrder = async () => {
    if (!activeTab || viewingArchive) return;
    const updatedTab: DynamicReportTab = { ...activeTab, customLeafOrder: [] };
    updateActiveTab(updatedTab);
    await runGenerate([updatedTab], true);
  };

  const handleReorderRows = (nextRowKeys: string[]) => {
    if (!activeTab || viewingArchive) return;
    const updatedTab: DynamicReportTab = { ...activeTab, customRowOrder: nextRowKeys };
    updateActiveTab(updatedTab);
    setResults((prev) => {
      const cur = prev[activeTab.id];
      if (!cur) return prev;
      const idxMap = new Map(nextRowKeys.map((k, i) => [k, i]));
      let sl = 1;
      const sortedRows = [...cur.bodyRows]
        .sort((a, b) => (idxMap.get(a.rowKey) ?? 999999) - (idxMap.get(b.rowKey) ?? 999999))
        .map((r) => (r.rowType === 'data' ? { ...r, sl: sl++ } : r));
      return { ...prev, [activeTab.id]: { ...cur, bodyRows: sortedRows } };
    });
  };

  const handleResetRowOrder = async () => {
    if (!activeTab || viewingArchive) return;
    const updatedTab: DynamicReportTab = { ...activeTab, customRowOrder: [] };
    updateActiveTab(updatedTab);
    await runGenerate([updatedTab], true);
  };

  // --- Workspace, Formats & Final Reports Persistence ---
  const handleSaveWorkspace = async () => {
    setSavingWorkspace(true);
    try {
      const res = await callApi('save_workspace', { tabs });
      showNotice('ok', res.message || 'Default workspace saved globally!');
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to save workspace.');
    } finally {
      setSavingWorkspace(false);
    }
  };

  const handleSaveFormat = async (payload: {
    id?: string;
    format_name: string;
    description: string;
    is_default: boolean;
  }) => {
    const res = await callApi('save_format', {
      ...payload,
      tabs_config: tabs,
    });
    if (Array.isArray(res.saved_formats)) {
      setSavedFormats(res.saved_formats);
    } else if (res.format) {
      setSavedFormats((prev) => [res.format, ...prev.filter((f) => f.id !== res.format.id)]);
    }
    showNotice('ok', res.message || 'Format saved!');
  };

  const handleLoadFormat = (fmt: SavedFormatItem) => {
    const loadedTabs = Array.isArray(fmt.tabs_config) ? fmt.tabs_config : [];
    if (loadedTabs.length === 0) return;
    setViewingArchive(null);
    setTabs(loadedTabs);
    setActiveTabId(loadedTabs[0].id);
    setResults({});
    setExcludedRowsByTab({});
    setBuilderExpanded(true);
    showNotice(
      'ok',
      `Loaded format "${fmt.format_name}" (${loadedTabs.length} tab(s)). Click Generate Report!`
    );
  };

  const handleDeleteFormat = async (id: string, masterPassword: string) => {
    await callApi('delete_format', { id }, masterPassword);
    setSavedFormats((prev) => prev.filter((f) => f.id !== id));
    showNotice('ok', 'Report format deleted.');
  };

  const handleSaveFinalReport = async (payload: { report_title: string; notes: string }) => {
    const res = await callApi('save_final_report', {
      report_title: payload.report_title,
      notes: payload.notes,
      from_date: fromDate,
      to_date: toDate,
      tabs_config: tabs,
      snapshot_data: results,
    });
    if (Array.isArray(res.saved_reports)) {
      setSavedReports(res.saved_reports);
    } else if (res.saved_report) {
      setSavedReports((prev) => [res.saved_report, ...prev]);
    }
    showNotice('ok', res.message || 'Final report archived!');
  };

  const handleOpenSavedReport = async (id: string) => {
    const res = await fetch(
      `/api/reporting/dynamic-report?savedReportId=${encodeURIComponent(id)}`,
      { cache: 'no-store' }
    );
    const data = await res.json();
    if (!res.ok || !data.saved_report) {
      throw new Error(data.error || 'Could not open archived report.');
    }
    const sr = data.saved_report;
    const snapTabs: DynamicReportTab[] = Array.isArray(sr.tabs_config) ? sr.tabs_config : [];
    const snapResults: Record<string, PivotTableResult> = sr.snapshot_data || {};

    setFromDate(sr.from_date || fromDate);
    setToDate(sr.to_date || toDate);
    if (snapTabs.length > 0) {
      setTabs(snapTabs);
      setActiveTabId(snapTabs[0].id);
    }
    setResults(snapResults);
    setExcludedRowsByTab({});
    setBuilderExpanded(false);
    setViewingArchive({
      id: sr.id,
      title: sr.report_title,
      period: sr.period_label || formatRangeLabel(sr.from_date, sr.to_date),
      savedBy: sr.created_by_name || 'User',
      savedAt: sr.created_at_gmt6 || '-',
    });
    showNotice('ok', `Opened archived snapshot "${sr.report_title}".`);
  };

  const handleDeleteSavedReport = async (id: string, masterPassword: string) => {
    await callApi('delete_saved_report', { id }, masterPassword);
    setSavedReports((prev) => prev.filter((r) => r.id !== id));
    if (viewingArchive?.id === id) setViewingArchive(null);
    showNotice('ok', 'Archived report deleted.');
  };

  // =========================================================================
  // OPEN EXPORT DIALOG
  // =========================================================================
  const openExportDialog = (kind: 'excel' | 'pdf') => {
    if (!hasGeneratedAny) return;
    const rangeLbl = formatRangeLabel(fromDate, toDate);
    const autoTitle = viewingArchive
      ? viewingArchive.title
      : activeTab?.customReportTitle?.trim() || `Dynamic Report (${rangeLbl})`;
    const safeFileBase = autoTitle
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 60);

    setExportModal({
      kind,
      mainTitle: autoTitle,
      subtitle: `Period: ${rangeLbl}  |  Generated: ${getGmt6NowDisplay()}`,
      fileName: `${safeFileBase || `Dynamic_Report_${fromDate}_to_${toDate}`}.${
        kind === 'excel' ? 'xlsx' : 'pdf'
      }`,
      pdfLayout: 'split_a4',
      pdfColsPerPage: 8,
    });
  };

  // =========================================================================
  // PLAIN EXCEL EXPORT (ALL TABS, SELECTED ROWS, PLAIN PERCENTAGES)
  // =========================================================================
  const executeExcelExport = () => {
    if (!exportModal) return;
    setIsExporting(true);

    setTimeout(() => {
      try {
        const wb = XLSX.utils.book_new();
        const usedSheetNames = new Set<string>();

        const thinBorder = {
          top: { style: 'thin', color: { rgb: 'CBD5E1' } },
          bottom: { style: 'thin', color: { rgb: 'CBD5E1' } },
          left: { style: 'thin', color: { rgb: 'CBD5E1' } },
          right: { style: 'thin', color: { rgb: 'CBD5E1' } },
        };

        tabs.forEach((tab, tabIdx) => {
          const res = results[tab.id];
          if (!res) return;

          const excludedSet = excludedRowsByTab[tab.id] || new Set<string>();
          const exportRows = res.bodyRows.filter((r) => !excludedSet.has(r.rowKey));

          const dimColCount = 1 + res.rowHeaders.length;
          const totalCols = dimColCount + res.leafColumns.length;
          const { headerAoa, headerKinds, merges: relMerges } = buildSlicedHeaderGrid(
            res,
            0,
            res.leafColumns.length
          );
          const headerStartRow = 2;
          const merges = relMerges.map((m) => ({
            s: { r: m.s.r + headerStartRow, c: m.s.c },
            e: { r: m.e.r + headerStartRow, c: m.e.c },
          }));

          const sheetTitle = tab.customReportTitle?.trim()
            ? tab.customReportTitle.trim()
            : `${exportModal.mainTitle} — ${tab.title}`;

          const aoa: any[][] = [[sheetTitle], [exportModal.subtitle], ...headerAoa];
          const rowTypesMeta: ('title' | 'subtitle' | 'header' | 'data' | 'subtotal' | 'grand')[] =
            ['title', 'subtitle', ...Array(headerAoa.length).fill('header')];

          let slNum = 1;
          for (const row of exportRows) {
            const slVal = row.rowType === 'data' ? slNum++ : row.sl;
            const line: any[] = [slVal, ...row.dimValues];
            for (const col of res.leafColumns) {
              const val = row.cells[col.id];
              if (col.isPct) {
                const pNum = parsePlainPercentNumber(val);
                line.push(pNum !== null ? pNum : String(val || '0.00%'));
              } else {
                line.push(typeof val === 'number' ? val : Number(val) || 0);
              }
            }
            aoa.push(line);
            rowTypesMeta.push(row.rowType === 'row_group_total' ? 'subtotal' : 'data');
          }

          if (res.totalRow) {
            const line: any[] = [res.totalRow.sl, ...res.totalRow.dimValues];
            for (const col of res.leafColumns) {
              const val = res.totalRow.cells[col.id];
              if (col.isPct) {
                const pNum = parsePlainPercentNumber(val);
                line.push(pNum !== null ? pNum : String(val || '0.00%'));
              } else {
                line.push(typeof val === 'number' ? val : Number(val) || 0);
              }
            }
            aoa.push(line);
            rowTypesMeta.push('grand');
          }

          const ws = XLSX.utils.aoa_to_sheet(aoa) as any;

          for (const key in ws) {
            if (key[0] === '!') continue;
            const cell = ws[key];
            const decoded = XLSX.utils.decode_cell(key);
            const r = decoded.r;
            const c = decoded.c;
            const rKind = rowTypesMeta[r];

            if (rKind === 'title') {
              cell.s = {
                font: { bold: true, sz: 13, color: { rgb: '0F172A' } },
                alignment: { horizontal: 'left', vertical: 'center' },
              };
              continue;
            }
            if (rKind === 'subtitle') {
              cell.s = {
                font: { italic: true, sz: 9, color: { rgb: '64748B' } },
                alignment: { horizontal: 'left', vertical: 'center' },
              };
              continue;
            }
            if (rKind === 'header') {
              const hRel = r - headerStartRow;
              const hKind = headerKinds[hRel]?.[c] || '';
              const fillRgb =
                hKind === 'custom_banner'
                  ? '3730A3'
                  : hRel === 0
                  ? '1E293B'
                  : hRel === 1
                  ? '334155'
                  : '475569';
              cell.s = {
                border: thinBorder,
                font: { bold: true, sz: 10, color: { rgb: 'FFFFFF' } },
                fill: { fgColor: { rgb: fillRgb } },
                alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
              };
              continue;
            }

            const leafCol = c >= dimColCount ? res.leafColumns[c - dimColCount] : null;
            const isNumLeaf = Boolean(leafCol && !leafCol.isPct);
            const isPctLeaf = Boolean(leafCol && leafCol.isPct);

            const bgRgb =
              rKind === 'grand'
                ? 'DCFCE7'
                : rKind === 'subtotal'
                ? 'E0E7FF'
                : leafCol?.kind === 'row_total'
                ? 'ECFDF5'
                : leafCol?.kind === 'col_group_total'
                ? 'FEF3C7'
                : undefined;

            const styleObj: any = {
              border: thinBorder,
              font: {
                bold: rKind === 'grand' || rKind === 'subtotal' || c === 0,
                sz: 10,
                color: { rgb: '0F172A' },
              },
              alignment: {
                vertical: 'center',
                horizontal: c === 0 ? 'center' : c < dimColCount ? 'left' : 'right',
                wrapText: c < dimColCount,
              },
            };

            if (bgRgb) styleObj.fill = { fgColor: { rgb: bgRgb } };

            if (isPctLeaf && typeof cell.v === 'number') {
              cell.z = '0.00%';
              styleObj.numFmt = '0.00%';
              styleObj.alignment.horizontal = 'center';
            } else if (isNumLeaf && typeof cell.v === 'number') {
              const fmt = Number.isInteger(cell.v) ? '#,##0' : '#,##0.00';
              cell.z = fmt;
              styleObj.numFmt = fmt;
            }

            cell.s = styleObj;
          }

          if (merges.length > 0) ws['!merges'] = merges;

          ws['!cols'] = Array.from({ length: totalCols }, (_, cIdx) => {
            let maxLen = cIdx === 0 ? 6 : cIdx < dimColCount ? 22 : 14;
            for (let r = headerStartRow; r < aoa.length; r++) {
              const val = aoa[r][cIdx] !== undefined ? String(aoa[r][cIdx]) : '';
              if (val.length > maxLen) maxLen = val.length;
            }
            return { wch: Math.min(Math.max(maxLen + 3, 12), 40) };
          });

          ws['!rows'] = [
            { hpt: 24 },
            { hpt: 16 },
            ...Array.from({ length: headerAoa.length }, () => ({ hpt: 26 })),
          ];

          let baseName = tab.title.replace(/[\\/*?:[\]]/g, '').trim() || `Sheet ${tabIdx + 1}`;
          baseName = baseName.slice(0, 28);
          let sheetName = baseName;
          let dupIdx = 2;
          while (usedSheetNames.has(sheetName.toLowerCase())) {
            sheetName = `${baseName.slice(0, 25)}_${dupIdx++}`;
          }
          usedSheetNames.add(sheetName.toLowerCase());

          XLSX.utils.book_append_sheet(wb, ws, sheetName);
        });

        const outName = exportModal.fileName.endsWith('.xlsx')
          ? exportModal.fileName
          : `${exportModal.fileName}.xlsx`;
        XLSX.writeFile(wb, outName);
        setExportModal(null);
        showNotice('ok', `Exported ${outName} successfully!`);
      } catch (err: any) {
        showNotice('err', `Excel export failed: ${err?.message || 'Unknown error'}`);
      } finally {
        setIsExporting(false);
      }
    }, 50);
  };

  // =========================================================================
  // 100% HANG-FREE PDF EXPORT
  // =========================================================================
  const executePdfExport = () => {
    if (!exportModal) return;
    setIsExporting(true);

    setTimeout(() => {
      try {
        const isWideSingle = exportModal.pdfLayout === 'single_wide';
        const colsPerChunk = Math.max(4, Math.min(18, exportModal.pdfColsPerPage || 8));

        let docWidthMm = 297;
        let docHeightMm = 210;
        if (isWideSingle) {
          let maxLeafs = 6;
          let maxDims = 2;
          tabs.forEach((tab) => {
            const res = results[tab.id];
            if (res) {
              maxLeafs = Math.max(maxLeafs, res.leafColumns.length);
              maxDims = Math.max(maxDims, res.rowHeaders.length);
            }
          });
          docWidthMm = Math.min(2400, Math.max(297, 24 + maxDims * 38 + maxLeafs * 24));
          docHeightMm = 210;
        }

        const doc = new jsPDF({
          orientation: 'landscape',
          unit: 'mm',
          format: isWideSingle ? [docWidthMm, docHeightMm] : 'a4',
        });

        let pageCounter = 0;

        tabs.forEach((tab) => {
          const res = results[tab.id];
          if (!res) return;

          const excludedSet = excludedRowsByTab[tab.id] || new Set<string>();
          const exportRows = res.bodyRows.filter((r) => !excludedSet.has(r.rowKey));
          const totalLeafCount = res.leafColumns.length;
          const chunkSize = isWideSingle ? Math.max(1, totalLeafCount) : colsPerChunk;
          const totalChunks = Math.max(1, Math.ceil(totalLeafCount / chunkSize));

          const baseTitle = tab.customReportTitle?.trim()
            ? tab.customReportTitle.trim()
            : `${exportModal.mainTitle} — ${tab.title}`;

          for (let chunkIdx = 0; chunkIdx < totalChunks; chunkIdx++) {
            if (pageCounter > 0) doc.addPage();
            pageCounter += 1;

            const startLeaf = chunkIdx * chunkSize;
            const endLeaf = Math.min(totalLeafCount, startLeaf + chunkSize);
            const slicedLeaves = res.leafColumns.slice(startLeaf, endLeaf);

            const chunkSuffix =
              totalChunks > 1 ? ` (Part ${chunkIdx + 1} of ${totalChunks})` : '';

            doc.setFont('helvetica', 'bold');
            doc.setFontSize(12);
            doc.setTextColor(15, 23, 42);
            doc.text(`${baseTitle}${chunkSuffix}`, 10, 12);

            doc.setFont('helvetica', 'normal');
            doc.setFontSize(8);
            doc.setTextColor(100, 116, 139);
            doc.text(exportModal.subtitle, 10, 17.5);

            const { headerAoa, merges } = buildSlicedHeaderGrid(res, startLeaf, endLeaf);
            const numHRows = headerAoa.length;
            const numCols = headerAoa[0]?.length || 1;
            const skipMap = new Set<string>();
            const spanMap = new Map<string, { rowSpan: number; colSpan: number }>();

            for (const m of merges) {
              const rSpan = m.e.r - m.s.r + 1;
              const cSpan = m.e.c - m.s.c + 1;
              spanMap.set(`${m.s.r}_${m.s.c}`, { rowSpan: rSpan, colSpan: cSpan });
              for (let rr = m.s.r; rr <= m.e.r; rr++) {
                for (let cc = m.s.c; cc <= m.e.c; cc++) {
                  if (rr === m.s.r && cc === m.s.c) continue;
                  skipMap.add(`${rr}_${cc}`);
                }
              }
            }

            const head: any[][] = [];
            for (let r = 0; r < numHRows; r++) {
              const rowCells: any[] = [];
              for (let c = 0; c < numCols; c++) {
                if (skipMap.has(`${r}_${c}`)) continue;
                const sp = spanMap.get(`${r}_${c}`);
                rowCells.push({
                  content: headerAoa[r][c] || '',
                  rowSpan: sp?.rowSpan || 1,
                  colSpan: sp?.colSpan || 1,
                  styles: { halign: 'center' as const, valign: 'middle' as const },
                });
              }
              head.push(rowCells);
            }

            let slNum = 1;
            const body = exportRows.map((row) => [
              row.rowType === 'data' ? slNum++ : row.sl,
              ...row.dimValues.map((v) => String(v || '').slice(0, 70)),
              ...slicedLeaves.map((col) => {
                const val = row.cells[col.id];
                if (typeof val === 'number') return val === 0 ? '-' : val.toLocaleString();
                return String(val || (col.isPct ? '0.00%' : '-'));
              }),
            ]);

            const foot = res.totalRow
              ? [
                  [
                    res.totalRow.sl,
                    ...res.totalRow.dimValues,
                    ...slicedLeaves.map((col) => {
                      const val = res.totalRow!.cells[col.id];
                      if (typeof val === 'number') return val.toLocaleString();
                      return String(val || (col.isPct ? '0.00%' : '0'));
                    }),
                  ],
                ]
              : undefined;

            autoTable(doc, {
              head,
              body,
              foot,
              startY: 21,
              margin: { top: 21, left: 10, right: 10, bottom: 10 },
              theme: 'grid',
              overflow: 'linebreak',
              styles: {
                fontSize: isWideSingle ? 7 : 6.8,
                cellPadding: 1.6,
                textColor: [15, 23, 42],
                lineColor: [203, 213, 225],
                lineWidth: 0.1,
                minCellWidth: 10,
              },
              columnStyles: {
                0: { cellWidth: 10, halign: 'center' },
              },
              headStyles: {
                fillColor: [30, 41, 59],
                textColor: [255, 255, 255],
                fontStyle: 'bold',
              },
              footStyles: {
                fillColor: [220, 252, 231],
                textColor: [15, 23, 42],
                fontStyle: 'bold',
              },
            });
          }
        });

        const outName = exportModal.fileName.endsWith('.pdf')
          ? exportModal.fileName
          : `${exportModal.fileName}.pdf`;
        doc.save(outName);
        setExportModal(null);
        showNotice('ok', `Exported ${outName} successfully!`);
      } catch (err: any) {
        showNotice('err', `PDF export failed: ${err?.message || 'Unknown error'}`);
      } finally {
        setIsExporting(false);
      }
    }, 50);
  };

  return (
    <div className="min-h-screen bg-slate-100/85 text-slate-800 pb-12">
      {/* Floating Gradient Toast */}
      {notice && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-[130] w-[92%] max-w-md animate-in slide-in-from-top-2">
          <div
            className={`px-4 py-3 rounded-2xl shadow-2xl border border-white/20 text-white text-xs sm:text-sm font-extrabold flex items-center justify-between gap-2 ${
              notice.type === 'err'
                ? 'bg-gradient-to-r from-rose-600 via-red-600 to-orange-500'
                : 'bg-gradient-to-r from-emerald-600 via-teal-500 to-cyan-500'
            }`}
          >
            <div className="flex items-center gap-2">
              {notice.type === 'err' ? <XCircle size={17} /> : <CheckCircle2 size={17} />}
              <span>{notice.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="font-black text-white/80 hover:text-white cursor-pointer"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* Sporty Dark Gradient Sticky Header */}
      <header className="bg-gradient-to-r from-slate-950 via-indigo-950 to-violet-950 text-white border-b border-indigo-900/50 px-3.5 md:px-6 py-3 sticky top-0 z-30 shadow-md">
        <div className="max-w-[1720px] mx-auto flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => window.history.back()}
              className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition shrink-0 cursor-pointer"
              title="Go Back"
            >
              <ArrowLeft size={17} />
            </button>
            <div className="w-9 h-9 rounded-xl bg-indigo-500/25 border border-indigo-400/50 flex items-center justify-center text-cyan-300 shrink-0">
              <Layers size={19} />
            </div>
            <div className="min-w-0">
              <h1 className="text-base md:text-xl font-black tracking-tight truncate">
                Unified Dynamic Pivot BI Studio
              </h1>
              <p className="text-[11px] font-semibold text-indigo-200/85 truncate hidden sm:block">
                Mix Distribution, Warehouse &amp; Database Cubes in 1 Report • Formula Box • Plain
                Excel &amp; Hang-Free PDF
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setArchiveModalMode('formats')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-500/30 hover:bg-indigo-500/45 border border-indigo-400/50 text-white text-xs font-extrabold transition cursor-pointer"
            >
              <Bookmark size={13} />
              <span>Save / Load Format ({savedFormats.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setArchiveModalMode('reports')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-500/30 hover:bg-emerald-500/45 border border-emerald-400/50 text-white text-xs font-extrabold transition cursor-pointer"
            >
              <Archive size={13} />
              <span>Save / Open Final Report ({savedReports.length})</span>
            </button>

            <button
              type="button"
              onClick={handleSaveWorkspace}
              disabled={savingWorkspace || initLoading || Boolean(viewingArchive)}
              className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white text-xs font-bold transition disabled:opacity-40 cursor-pointer"
              title="Save current workspace as default startup view"
            >
              <Save size={13} />
              <span className="hidden xl:inline">
                {savingWorkspace ? 'Saving...' : 'Set Default'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => openExportDialog('excel')}
              disabled={!hasGeneratedAny || isExporting}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black shadow-sm transition disabled:opacity-40 cursor-pointer"
            >
              <FileSpreadsheet size={14} />
              <span>Excel</span>
            </button>

            <button
              type="button"
              onClick={() => openExportDialog('pdf')}
              disabled={!hasGeneratedAny || isExporting}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black shadow-sm transition disabled:opacity-40 cursor-pointer"
            >
              <FileText size={14} />
              <span>PDF</span>
            </button>
          </div>
        </div>
      </header>

      <div className="max-w-[1720px] mx-auto p-3 sm:p-4 md:p-5 space-y-4">


{/* Global Date Range, Generate + Dedicated Save Format & Save Final Report Bar */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-3.5">
          {/* সারি ১: প্রশস্ত ডেট পিকার + মূল Generate বাটন */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-[minmax(290px,1fr)_minmax(290px,1fr)_minmax(220px,0.75fr)] gap-3.5 items-end">
            <div className="min-w-0">
              <SportyDatePicker
                label="From Date (GMT+6)"
                value={fromDate}
                onChange={setFromDate}
                required
              />
            </div>

            <div className="min-w-0">
              <SportyDatePicker
                label="To Date (GMT+6)"
                value={toDate}
                onChange={setToDate}
                align="right"
                required
              />
            </div>

            <div className="md:col-span-2 xl:col-span-1">
              <button
                type="button"
                onClick={() => runGenerate(tabs, false)}
                disabled={isGenerating || initLoading || tabs.length === 0}
                className="w-full h-[48px] inline-flex items-center justify-center gap-2 px-5 rounded-xl bg-gradient-to-r from-indigo-600 via-blue-600 to-cyan-600 hover:brightness-110 text-white text-xs sm:text-sm font-black shadow-md transition disabled:opacity-45 cursor-pointer whitespace-nowrap"
              >
                {isGenerating ? (
                  <>
                    <Loader2 size={15} className="animate-spin" />
                    <span>Generating...</span>
                  </>
                ) : (
                  <>
                    <RefreshCw size={15} />
                    <span>
                      Generate Report ({tabs.length} Tab{tabs.length > 1 ? 's' : ''})
                    </span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* সারি ২: Builder টগল + Save Format ও Save Final Report অ্যাকশন বার */}
          <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setBuilderExpanded((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-800 text-xs font-black transition cursor-pointer"
            >
              <Sliders size={14} />
              <span>{builderExpanded ? 'Hide Cube Builder' : 'Show Cube Builder'}</span>
              {builderExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </button>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setArchiveModalMode('formats')}
                disabled={initLoading || tabs.length === 0}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-300 text-indigo-900 text-xs font-black transition disabled:opacity-40 cursor-pointer"
              >
                <Bookmark size={14} />
                <span>Save / Load Format ({savedFormats.length})</span>
              </button>

              <button
                type="button"
                onClick={() => setArchiveModalMode('reports')}
                disabled={!hasGeneratedAny}
                title={
                  hasGeneratedAny
                    ? 'Save generated report permanently to archive'
                    : 'Generate report first to save final snapshot'
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 text-emerald-900 text-xs font-black transition disabled:opacity-40 cursor-pointer"
              >
                <Archive size={14} />
                <span>Save Final Report ({savedReports.length})</span>
              </button>
            </div>
          </div>
        </div>

        {/* Viewing Frozen Archived Snapshot Banner */}
        {viewingArchive && (
          <div className="bg-emerald-50 border-2 border-emerald-300 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2.5 text-emerald-950">
              <Archive size={18} className="text-emerald-700 shrink-0" />
              <div>
                <p className="font-black text-sm">
                  Viewing Archived Final Report: &ldquo;{viewingArchive.title}&rdquo; (
                  {viewingArchive.period})
                </p>
                <p className="text-emerald-800 font-semibold">
                  Frozen snapshot saved by <strong>{viewingArchive.savedBy}</strong> at{' '}
                  <strong>{viewingArchive.savedAt}</strong>. Click Excel/PDF above to export, or
                  exit archive mode to edit live.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setViewingArchive(null);
                setBuilderExpanded(true);
              }}
              className="px-4 py-2 rounded-xl bg-white border border-emerald-400 text-emerald-900 font-black hover:bg-emerald-100 cursor-pointer"
            >
              Exit Archive &amp; Edit Live
            </button>
          </div>
        )}

        {/* Main Multi-Tab Container */}
        {initLoading ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-16 text-center flex flex-col items-center justify-center gap-2 text-slate-500">
            <Loader2 size={28} className="animate-spin text-indigo-600" />
            <span className="text-xs font-black uppercase tracking-wider">
              Loading Unified Dynamic Pivot Studio...
            </span>
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-x-clip flex flex-col">
            {/* Multi-Tab Header Bar */}
            <div className="flex items-center bg-slate-100 border-b border-slate-200 px-2 pt-2 gap-1 overflow-x-auto custom-scrollbar">
              {tabs.map((tab, idx) => {
                const isActive = activeTab?.id === tab.id;
                const hasData = Boolean(results[tab.id]);
                const tag = detectTabSourceTag(tab);

                return (
                  <div
                    key={tab.id}
                    className={`flex items-center rounded-t-xl border-t border-x transition shrink-0 ${
                      isActive
                        ? 'bg-white border-slate-200 border-b-white z-10'
                        : 'bg-slate-200/60 border-transparent hover:bg-slate-200'
                    }`}
                    style={isActive ? { marginBottom: '-1px' } : undefined}
                  >
                    <button
                      type="button"
                      onClick={() => setActiveTabId(tab.id)}
                      className={`px-3.5 py-2.5 text-xs sm:text-sm font-black whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
                        isActive ? 'text-indigo-700' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <span className={`text-[9px] font-black px-1.5 py-0.5 rounded ${tag.cls}`}>
                        {tag.label}
                      </span>
                      <span>{tab.title}</span>
                      {hasData && (
                        <span className="w-2 h-2 rounded-full bg-emerald-500" title="Generated" />
                      )}
                    </button>

                    {isActive && !viewingArchive && (
                      <div className="flex items-center gap-0.5 pr-2">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => handleMoveTab(idx, -1)}
                          className="p-1 text-slate-400 hover:text-indigo-700 disabled:opacity-25 cursor-pointer"
                          title="Move Tab Left"
                        >
                          <ArrowLeft size={12} />
                        </button>
                        <button
                          type="button"
                          disabled={idx === tabs.length - 1}
                          onClick={() => handleMoveTab(idx, 1)}
                          className="p-1 text-slate-400 hover:text-indigo-700 disabled:opacity-25 cursor-pointer"
                          title="Move Tab Right"
                        >
                          <ArrowRight size={12} />
                        </button>
                        <button
                          type="button"
                          onClick={handleDuplicateTab}
                          className="p-1 text-slate-400 hover:text-emerald-700 cursor-pointer"
                          title="Duplicate Tab"
                        >
                          <Copy size={12} />
                        </button>
                        {tabs.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleDeleteTab(tab.id)}
                            className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                            title="Delete Tab"
                          >
                            <Trash2 size={12} />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}

              {!viewingArchive && (
                <button
                  type="button"
                  onClick={handleAddTab}
                  className="px-3 py-2.5 text-slate-600 hover:text-indigo-700 inline-flex items-center gap-1 text-xs font-black whitespace-nowrap cursor-pointer shrink-0"
                >
                  <Plus size={14} /> Add Sheet Tab
                </button>
              )}
            </div>

            {/* Collapsible Unified Cube Builder Panel */}
            {builderExpanded && activeTab && !viewingArchive && (
              <CubeBuilderPanel
                tab={activeTab}
                onChange={updateActiveTab}
                isSuperAdmin={isSuperAdmin}
                dps={dps}
                manifestTypes={manifestTypes}
                products={products}
                manifests={manifests}
                warehouses={warehouses}
                partners={partners}
                cuboidWarehouses={cuboidWarehouses}
                directDbTables={directDbTables}
                currentLeafColumns={activeResult?.leafColumns || []}
              />
            )}

            {/* Generated Interactive Pivot Table */}
            <PivotTableViewer
              result={activeResult}
              isGenerating={isGenerating}
              isReadOnly={Boolean(viewingArchive)}
              hasCustomColOrder={Boolean(activeTab?.customLeafOrder?.length)}
              hasCustomRowOrder={Boolean(activeTab?.customRowOrder?.length)}
              excludedRowKeys={activeExcludedRows}
              onToggleRowSelect={handleToggleRowSelect}
              onSelectAllRows={handleSelectAllRows}
              onUnselectAllRows={handleUnselectAllRows}
              onReorderLeafColumns={handleReorderLeafColumns}
              onResetLeafColumnOrder={handleResetLeafColumnOrder}
              onReorderRows={handleReorderRows}
              onResetRowOrder={handleResetRowOrder}
            />
          </div>
        )}
      </div>

      {/* Saved Formats & Final Reports Modal */}
      <SavedArchiveModal
        openMode={archiveModalMode}
        onClose={() => setArchiveModalMode(null)}
        currentTabs={tabs}
        currentFromDate={fromDate}
        currentToDate={toDate}
        currentResults={results}
        savedFormats={savedFormats}
        savedReports={savedReports}
        onSaveFormat={handleSaveFormat}
        onLoadFormat={handleLoadFormat}
        onDeleteFormat={handleDeleteFormat}
        onSaveFinalReport={handleSaveFinalReport}
        onOpenSavedReport={handleOpenSavedReport}
        onDeleteSavedReport={handleDeleteSavedReport}
      />

      {/* Export Confirmation Modal */}
      {exportModal && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4"
          onClick={() => !isExporting && setExportModal(null)}
        >
          <div
            className="bg-white w-full max-w-md rounded-3xl shadow-2xl overflow-hidden border border-slate-200 animate-in zoom-in-95"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className={`px-5 py-4 text-white flex items-center justify-between ${
                exportModal.kind === 'excel'
                  ? 'bg-gradient-to-r from-emerald-700 to-teal-700'
                  : 'bg-gradient-to-r from-rose-700 to-red-700'
              }`}
            >
              <div className="flex items-center gap-2">
                {exportModal.kind === 'excel' ? (
                  <FileSpreadsheet size={18} />
                ) : (
                  <FileText size={18} />
                )}
                <div>
                  <p className="text-[10px] font-black uppercase tracking-widest opacity-80">
                    All {tabs.length} Sheet Tab(s) Included
                  </p>
                  <h3 className="text-base font-black">
                    {exportModal.kind === 'excel'
                      ? 'Export Plain Styled Excel (.xlsx)'
                      : 'Export Hang-Free PDF (.pdf)'}
                  </h3>
                </div>
              </div>
              <button
                type="button"
                disabled={isExporting}
                onClick={() => setExportModal(null)}
                className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-5 space-y-3.5 text-xs">
              <div>
                <label className="block text-[10.5px] font-black uppercase text-slate-600 mb-1">
                  Report Main Title (Editable)
                </label>
                <input
                  type="text"
                  value={exportModal.mainTitle}
                  onChange={(e) =>
                    setExportModal((prev) => (prev ? { ...prev, mainTitle: e.target.value } : null))
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border-2 border-slate-200 focus:border-indigo-500 font-bold text-slate-900 outline-none"
                />
              </div>

              <div>
                <label className="block text-[10.5px] font-black uppercase text-slate-600 mb-1">
                  Subtitle / Date Line
                </label>
                <input
                  type="text"
                  value={exportModal.subtitle}
                  onChange={(e) =>
                    setExportModal((prev) => (prev ? { ...prev, subtitle: e.target.value } : null))
                  }
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 font-semibold text-slate-700 outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-[10.5px] font-black uppercase text-slate-600 mb-1">
                  Download File Name
                </label>
                <input
                  type="text"
                  value={exportModal.fileName}
                  onChange={(e) =>
                    setExportModal((prev) => (prev ? { ...prev, fileName: e.target.value } : null))
                  }
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 font-mono font-bold text-slate-900 outline-none focus:border-indigo-500"
                />
              </div>

              {exportModal.kind === 'pdf' && (
                <div className="p-3 rounded-xl bg-rose-50/70 border border-rose-200 space-y-2">
                  <label className="block text-[10px] font-black uppercase text-rose-900">
                    Wide Table PDF Layout (Anti-Hang Engine)
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setExportModal((prev) => (prev ? { ...prev, pdfLayout: 'split_a4' } : null))
                      }
                      className={`p-2 rounded-xl border text-left transition cursor-pointer ${
                        exportModal.pdfLayout === 'split_a4'
                          ? 'bg-rose-600 text-white border-rose-600 font-black'
                          : 'bg-white text-slate-700 border-rose-200 font-bold'
                      }`}
                    >
                      <span className="block text-[11px]">A4 Auto-Split</span>
                      <span className="block text-[9.5px] opacity-85">
                        Repeats SL/DP per chunk
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setExportModal((prev) =>
                          prev ? { ...prev, pdfLayout: 'single_wide' } : null
                        )
                      }
                      className={`p-2 rounded-xl border text-left transition cursor-pointer ${
                        exportModal.pdfLayout === 'single_wide'
                          ? 'bg-rose-600 text-white border-rose-600 font-black'
                          : 'bg-white text-slate-700 border-rose-200 font-bold'
                      }`}
                    >
                      <span className="block text-[11px]">Single Wide Sheet</span>
                      <span className="block text-[9.5px] opacity-85">
                        Auto-expands page width
                      </span>
                    </button>
                  </div>

                  {exportModal.pdfLayout === 'split_a4' && (
                    <div className="flex items-center justify-between pt-1">
                      <span className="font-bold text-rose-950">Data columns per A4 page:</span>
                      <select
                        value={exportModal.pdfColsPerPage}
                        onChange={(e) =>
                          setExportModal((prev) =>
                            prev ? { ...prev, pdfColsPerPage: Number(e.target.value) } : null
                          )
                        }
                        className="px-2 py-1 rounded-lg bg-white border border-rose-300 font-black cursor-pointer"
                      >
                        <option value={6}>6 Columns (Large Text)</option>
                        <option value={8}>8 Columns (Balanced)</option>
                        <option value={10}>10 Columns (Compact)</option>
                        <option value={12}>12 Columns (Dense)</option>
                      </select>
                    </div>
                  )}
                </div>
              )}

              {exportModal.kind === 'excel' && (
                <p className="text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 p-2.5 rounded-xl">
                  Percentages export as plain numbers (<code>0.00%</code>) without any background
                  graphics. Only selected (checked) rows are exported.
                </p>
              )}
            </div>

            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex gap-2.5">
              <button
                type="button"
                disabled={isExporting}
                onClick={() => setExportModal(null)}
                className="flex-1 py-2.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 font-bold text-xs cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isExporting}
                onClick={() =>
                  exportModal.kind === 'excel' ? executeExcelExport() : executePdfExport()
                }
                className={`flex-1 py-2.5 rounded-xl text-white font-black text-xs shadow-md disabled:opacity-50 inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                  exportModal.kind === 'excel'
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : 'bg-rose-600 hover:bg-rose-700'
                }`}
              >
                {isExporting && <Loader2 size={13} className="animate-spin" />}
                <span>
                  {isExporting
                    ? 'Generating File...'
                    : `Download ${exportModal.kind === 'excel' ? 'Excel' : 'PDF'}`}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}