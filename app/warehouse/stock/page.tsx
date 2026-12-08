'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import SportyDatePicker from '@/app/components/SportyDatePicker';
import {
  StyledExcelColumn,
  exportStyledExcelWorkbook,
} from '@/lib/styledExcel';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpDown,
  ArrowUpRight,
  Building2,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  FileSpreadsheet,
  FileText,
  History,
  KeyRound,
  Layers,
  LayoutList,
  Loader2,
  MapPin,
  Minus,
  Package,
  Plus,
  RefreshCw,
  RotateCcw,
  Scale,
  Search,
  ShieldCheck,
  Square,
  Table2,
  X,
  XCircle,
} from 'lucide-react';

interface WarehouseLite {
  id: string;
  name: string;
  code: string | null;
}

interface DpLite {
  id: string;
  name: string;
  code: string | null;
  lpg_warehouse_id?: string | null;
  nfi_warehouse_id?: string | null;
  sort_order?: number;
}

interface StockRow {
  id: string;
  warehouse_id: string;
  product_id: string;
  quantity: number;
  last_updated: string | null;
  warehouses: WarehouseLite | null;
  products: {
    id: string;
    name: string;
    code: string | null;
    unit_type: string | null;
    product_type: string | null;
    sort_order: number;
  } | null;
}

interface StockTransactionItem {
  id: string;
  warehouse_id: string;
  warehouse_name: string;
  warehouse_code: string | null;
  dp_id: string;
  dp_name: string;
  dp_code: string | null;
  dp_sort_order: number;
  product_id: string;
  product_name: string;
  product_code: string | null;
  product_type: string | null;
  unit_type: string | null;
  created_at: string;
  tx_date_gmt6: string;
  raw_type: string;
  display_type: string;
  category: 'entry' | 'transfer_in' | 'transfer_out' | 'distribution' | 'damage' | 'out';
  direction: 'IN' | 'OUT';
  quantity: number;
  signed_qty: number;
  running_balance: number;
  counterpart: string;
  reference_no: string;
  remarks: string;
  operator: string;
}

interface TxCacheEntry {
  loading: boolean;
  error?: string;
  transactions: StockTransactionItem[];
  summary?: {
    count: number;
    total_in: number;
    total_out: number;
    net_balance: number;
  };
}

interface MismatchPreviewItem {
  key: string;
  warehouse_id: string;
  warehouse_name: string;
  warehouse_code: string | null;
  product_id: string;
  product_name: string;
  product_code: string | null;
  product_type: string | null;
  unit_type: string | null;
  inventory_qty: number;
  ledger_qty: number;
  difference: number;
  in_total: number;
  out_total: number;
  tx_count: number;
  action_type: 'update' | 'insert' | 'zero_out' | 'dedupe';
  duplicate_row_count: number;
}

type TxSortOption =
  | 'latest'
  | 'oldest'
  | 'qty_desc'
  | 'qty_asc'
  | 'dp_asc'
  | 'wh_asc'
  | 'product_asc'
  | 'code_asc';

const TX_PER_PAGE = 10;
const FLAT_TX_PER_PAGE = 20;
const INITIAL_VISIBLE_PAGES = 5;

function formatGmt6DateTime(iso?: string | null): string {
  if (!iso) return '-';
  const dt = new Date(iso);
  if (isNaN(dt.getTime())) return String(iso);
  return dt.toLocaleString('en-GB', {
    timeZone: 'Asia/Dhaka',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

function getGmt6NowString(): string {
  return formatGmt6DateTime(new Date().toISOString()) + ' (GMT+6)';
}

function subtractDaysIso(isoDate: string, days: number): string {
  const [y, m, d] = String(isoDate || '').split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() - days);
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(
    dt.getUTCDate()
  ).padStart(2, '0')}`;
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
    // সার্ভার HttpOnly কুকি দিয়ে অটো-অথেন্টিকেশন সম্পন্ন করবে
  }
  return headers;
}

function getTxCategoryBadge(tx: StockTransactionItem): string {
  if (tx.category === 'entry') return 'bg-emerald-100 text-emerald-800 border-emerald-200';
  if (tx.category === 'transfer_in') return 'bg-cyan-100 text-cyan-900 border-cyan-200';
  if (tx.category === 'transfer_out') return 'bg-indigo-100 text-indigo-800 border-indigo-200';
  if (tx.category === 'distribution') return 'bg-amber-100 text-amber-900 border-amber-200';
  if (tx.category === 'damage') return 'bg-rose-100 text-rose-800 border-rose-200';
  return 'bg-slate-100 text-slate-700 border-slate-200';
}

export default function CurrentStockPage() {
  // Active Main Tab
  const [activeMainTab, setActiveMainTab] = useState<'stock' | 'transactions'>('stock');

  // Shared Master Data
  const [inventory, setInventory] = useState<StockRow[]>([]);
  const [warehouses, setWarehouses] = useState<WarehouseLite[]>([]);
  const [distributionPoints, setDistributionPoints] = useState<DpLite[]>([]);
  const [todayGmt6, setTodayGmt6] = useState<string>('');
  const [monthStartGmt6, setMonthStartGmt6] = useState<string>('');
  const [noWhAssigned, setNoWhAssigned] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [exportingKind, setExportingKind] = useState<'excel' | 'pdf' | null>(null);
  const [errorMsg, setErrorMsg] = useState<string>('');

  // =========================================================================
  // TAB 1 (CURRENT STOCK) STATES
  // =========================================================================
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedWh, setSelectedWh] = useState<string>('');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | 'LPG' | 'NFI'>('ALL');
  const [lowStockOnly, setLowStockOnly] = useState<boolean>(false);
  const [includeTxInExport, setIncludeTxInExport] = useState<boolean>(false);

  // Folding "Last Transactions" States (10/page, 5 pages initially + Load More Pages)
  const [expandedRowKeys, setExpandedRowKeys] = useState<Record<string, boolean>>({});
  const [txCache, setTxCache] = useState<Record<string, TxCacheEntry>>({});
  const [txPageByKey, setTxPageByKey] = useState<Record<string, number>>({});
  const [txVisiblePagesByKey, setTxVisiblePagesByKey] = useState<Record<string, number>>({});
  const [txDirFilterByKey, setTxDirFilterByKey] = useState<Record<string, 'ALL' | 'IN' | 'OUT'>>(
    {}
  );

  // =========================================================================
  // TAB 2 (CURRENT TRANSACTIONS — DP-WISE) STATES
  // =========================================================================
  const [allTxns, setAllTxns] = useState<StockTransactionItem[]>([]);
  const [txTabLoaded, setTxTabLoaded] = useState<boolean>(false);
  const [txTabLoading, setTxTabLoading] = useState<boolean>(false);
  const [txFromDate, setTxFromDate] = useState<string>('');
  const [txToDate, setTxToDate] = useState<string>('');
  const [txDpFilter, setTxDpFilter] = useState<string>('ALL');
  const [txWhFilter, setTxWhFilter] = useState<string>('ALL');
  const [txProductSearch, setTxProductSearch] = useState<string>('');
  const [txCodeFilter, setTxCodeFilter] = useState<string>('');
  const [txTypeFilter, setTxTypeFilter] = useState<string>('ALL');
  const [txSortBy, setTxSortBy] = useState<TxSortOption>('latest');
  const [txViewMode, setTxViewMode] = useState<'dp_grouped' | 'flat_table'>('dp_grouped');

  // DP-Wise Group Collapse + Per-Group & Flat Pagination
  const [collapsedDpGroups, setCollapsedDpGroups] = useState<Record<string, boolean>>({});
  const [dpGroupPageByKey, setDpGroupPageByKey] = useState<Record<string, number>>({});
  const [dpGroupVisiblePagesByKey, setDpGroupVisiblePagesByKey] = useState<Record<string, number>>(
    {}
  );
  const [flatPage, setFlatPage] = useState<number>(1);
  const [flatVisiblePages, setFlatVisiblePages] = useState<number>(INITIAL_VISIBLE_PAGES);

  // =========================================================================
  // CHECK MISMATCH & ADJUST MODAL STATES
  // =========================================================================
  const [checkingMismatch, setCheckingMismatch] = useState<boolean>(false);
  const [mismatchModal, setMismatchModal] = useState<{
    checkedAt: string;
    checkedPairs: number;
    txScanned: number;
    totalAbsDiff: number;
    mismatches: MismatchPreviewItem[];
  } | null>(null);
  const [selectedMismatchKeys, setSelectedMismatchKeys] = useState<Set<string>>(new Set());
  const [adjustMasterPwd, setAdjustMasterPwd] = useState<string>('');
  const [adjustError, setAdjustError] = useState<string>('');
  const [isAdjusting, setIsAdjusting] = useState<boolean>(false);

  // Toast & Success Popup
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [successPopup, setSuccessPopup] = useState<{
    title: string;
    subtitle: string;
  } | null>(null);

  const showNotice = useCallback((type: 'ok' | 'err', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 5000);
  }, []);

  // =========================================================================
  // FETCH TAB 1 (CURRENT STOCK) & TAB 2 (DP-WISE TRANSACTIONS)
  // =========================================================================
  const fetchStockData = useCallback(async () => {
    setIsLoading(true);
    setErrorMsg('');
    try {
      const headers = buildAuthHeaders();
      const res = await fetch('/api/warehouse/stock', {
        headers,
        cache: 'no-store',
      });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load stock overview.');

      const allowedWhs: WarehouseLite[] = data.warehouses || [];
      setWarehouses(allowedWhs);
      setDistributionPoints(data.distribution_points || []);
      setInventory(data.inventory || []);
      setNoWhAssigned(Boolean(data.no_wh_assigned));

      if (data.today_gmt6) {
        setTodayGmt6(data.today_gmt6);
        setTxToDate((prev) => prev || data.today_gmt6);
      }
      if (data.month_start_gmt6) {
        setMonthStartGmt6(data.month_start_gmt6);
        setTxFromDate((prev) => prev || data.month_start_gmt6);
      }

      setSelectedWh((prev) => {
        if (allowedWhs.length === 1) return allowedWhs[0].id;
        if (prev && !allowedWhs.some((w) => w.id === prev)) return '';
        return prev;
      });
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to fetch warehouse stock.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  const fetchAllTransactions = useCallback(
    async (fromOverride?: string, toOverride?: string) => {
      const f = fromOverride !== undefined ? fromOverride : txFromDate;
      const t = toOverride !== undefined ? toOverride : txToDate;

      if (f && t && f > t) {
        showNotice('err', 'From Date cannot be later than To Date.');
        return;
      }

      setTxTabLoading(true);
      setErrorMsg('');
      try {
        const headers = buildAuthHeaders();
        const params = new URLSearchParams({ mode: 'all_transactions' });
        if (f) params.set('fromDate', f);
        if (t) params.set('toDate', t);

        const res = await fetch(`/api/warehouse/stock?${params.toString()}`, {
          headers,
          cache: 'no-store',
        });
        if (res.status === 401) {
          window.location.replace('/login');
          return;
        }
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to load transactions.');

        setAllTxns(data.transactions || []);
        setTxTabLoaded(true);
        setFlatPage(1);
        setFlatVisiblePages(INITIAL_VISIBLE_PAGES);
        setDpGroupPageByKey({});
        setDpGroupVisiblePagesByKey({});
      } catch (err: any) {
        showNotice('err', err?.message || 'Unable to load transactions.');
      } finally {
        setTxTabLoading(false);
      }
    },
    [txFromDate, txToDate, showNotice]
  );

  useEffect(() => {
    fetchStockData();
  }, [fetchStockData]);

  // Lazy-load Tab 2 transactions when user opens Current Transactions tab
  useEffect(() => {
    if (activeMainTab === 'transactions' && !txTabLoaded && !txTabLoading && !noWhAssigned) {
      fetchAllTransactions(txFromDate || monthStartGmt6, txToDate || todayGmt6);
    }
  }, [
    activeMainTab,
    txTabLoaded,
    txTabLoading,
    noWhAssigned,
    txFromDate,
    txToDate,
    monthStartGmt6,
    todayGmt6,
    fetchAllTransactions,
  ]);

  // Reset Tab 2 pagination when filters or sorting change
  useEffect(() => {
    setFlatPage(1);
    setFlatVisiblePages(INITIAL_VISIBLE_PAGES);
    setDpGroupPageByKey({});
    setDpGroupVisiblePagesByKey({});
  }, [txDpFilter, txWhFilter, txProductSearch, txCodeFilter, txTypeFilter, txSortBy]);

  // =========================================================================
  // TAB 1 DERIVED DATA
  // =========================================================================
  const filteredInventory = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return inventory.filter((item) => {
      if (selectedWh && item.warehouse_id !== selectedWh) return false;
      const pType = String(item.products?.product_type || '').toUpperCase();
      if (categoryFilter === 'LPG' && !pType.includes('LPG')) return false;
      if (categoryFilter === 'NFI' && pType.includes('LPG')) return false;
      if (lowStockOnly && item.quantity >= 10) return false;
      if (q) {
        const hit =
          (item.products?.name || '').toLowerCase().includes(q) ||
          (item.products?.code || '').toLowerCase().includes(q) ||
          (item.warehouses?.name || '').toLowerCase().includes(q) ||
          (item.warehouses?.code || '').toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [inventory, selectedWh, categoryFilter, lowStockOnly, searchQuery]);

  const totalUniqueItems = filteredInventory.length;
  const totalUnits = useMemo(
    () => filteredInventory.reduce((acc, curr) => acc + (Number(curr.quantity) || 0), 0),
    [filteredInventory]
  );
  const lowStockCount = useMemo(
    () => filteredInventory.filter((item) => item.quantity < 10).length,
    [filteredInventory]
  );

  const selectedWhLabel = selectedWh
    ? warehouses.find((w) => w.id === selectedWh)?.name || 'Selected Warehouse'
    : `All Assigned Warehouses (${warehouses.length})`;

  // =========================================================================
  // TAB 2 (DP-WISE CURRENT TRANSACTIONS) DERIVED DATA & SORTING
  // =========================================================================
  const dpFilterOptions = useMemo(() => {
    const map = new Map<string, { id: string; name: string; code: string | null; sort: number }>();
    for (const d of distributionPoints) {
      map.set(d.id, {
        id: d.id,
        name: d.name,
        code: d.code || null,
        sort: Number(d.sort_order) > 0 ? Number(d.sort_order) : 9999,
      });
    }
    for (const t of allTxns) {
      if (!map.has(t.dp_id)) {
        map.set(t.dp_id, {
          id: t.dp_id,
          name: t.dp_name,
          code: t.dp_code,
          sort: t.dp_sort_order || 999999,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => {
      if (a.sort !== b.sort) return a.sort - b.sort;
      return a.name.localeCompare(b.name);
    });
  }, [distributionPoints, allTxns]);

  const filteredAndSortedTxns = useMemo(() => {
    const nameQ = txProductSearch.trim().toLowerCase();
    const codeTokens = txCodeFilter
      .toLowerCase()
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const filtered = allTxns.filter((tx) => {
      if (txDpFilter !== 'ALL' && tx.dp_id !== txDpFilter) return false;
      if (txWhFilter !== 'ALL' && tx.warehouse_id !== txWhFilter) return false;

      if (txTypeFilter === 'IN' && tx.direction !== 'IN') return false;
      else if (txTypeFilter === 'OUT' && tx.direction !== 'OUT') return false;
      else if (
        txTypeFilter !== 'ALL' &&
        txTypeFilter !== 'IN' &&
        txTypeFilter !== 'OUT' &&
        tx.category !== txTypeFilter
      ) {
        return false;
      }

      if (nameQ) {
        const hit =
          tx.product_name.toLowerCase().includes(nameQ) ||
          tx.warehouse_name.toLowerCase().includes(nameQ) ||
          tx.dp_name.toLowerCase().includes(nameQ) ||
          tx.counterpart.toLowerCase().includes(nameQ) ||
          tx.reference_no.toLowerCase().includes(nameQ) ||
          tx.remarks.toLowerCase().includes(nameQ);
        if (!hit) return false;
      }

      if (codeTokens.length > 0) {
        const pCode = String(tx.product_code || '').toLowerCase();
        if (!codeTokens.some((tok) => pCode.includes(tok))) return false;
      }

      return true;
    });

    const sorted = [...filtered].sort((a, b) => {
      if (txSortBy === 'latest') return String(b.created_at).localeCompare(String(a.created_at));
      if (txSortBy === 'oldest') return String(a.created_at).localeCompare(String(b.created_at));
      if (txSortBy === 'qty_desc') return b.quantity - a.quantity;
      if (txSortBy === 'qty_asc') return a.quantity - b.quantity;
      if (txSortBy === 'dp_asc') {
        const c = a.dp_name.localeCompare(b.dp_name);
        return c !== 0 ? c : String(b.created_at).localeCompare(String(a.created_at));
      }
      if (txSortBy === 'wh_asc') {
        const c = a.warehouse_name.localeCompare(b.warehouse_name);
        return c !== 0 ? c : String(b.created_at).localeCompare(String(a.created_at));
      }
      if (txSortBy === 'product_asc') {
        const c = a.product_name.localeCompare(b.product_name);
        return c !== 0 ? c : String(b.created_at).localeCompare(String(a.created_at));
      }
      if (txSortBy === 'code_asc') {
        const c = String(a.product_code || '').localeCompare(
          String(b.product_code || ''),
          undefined,
          { numeric: true }
        );
        return c !== 0 ? c : String(b.created_at).localeCompare(String(a.created_at));
      }
      return 0;
    });

    return sorted;
  }, [allTxns, txDpFilter, txWhFilter, txProductSearch, txCodeFilter, txTypeFilter, txSortBy]);

  const txTabSummary = useMemo(() => {
    let totalIn = 0;
    let totalOut = 0;
    const dpSet = new Set<string>();
    for (const tx of filteredAndSortedTxns) {
      dpSet.add(tx.dp_id);
      if (tx.direction === 'IN') totalIn += tx.quantity;
      else totalOut += tx.quantity;
    }
    return {
      count: filteredAndSortedTxns.length,
      totalIn,
      totalOut,
      net: totalIn - totalOut,
      dpCount: dpSet.size,
    };
  }, [filteredAndSortedTxns]);

  const dpGroupedTransactions = useMemo(() => {
    const map = new Map<
      string,
      {
        dpId: string;
        dpName: string;
        dpCode: string | null;
        dpSort: number;
        totalIn: number;
        totalOut: number;
        items: StockTransactionItem[];
      }
    >();

    for (const tx of filteredAndSortedTxns) {
      let grp = map.get(tx.dp_id);
      if (!grp) {
        grp = {
          dpId: tx.dp_id,
          dpName: tx.dp_name,
          dpCode: tx.dp_code,
          dpSort: tx.dp_sort_order || 999999,
          totalIn: 0,
          totalOut: 0,
          items: [],
        };
        map.set(tx.dp_id, grp);
      }
      grp.items.push(tx);
      if (tx.direction === 'IN') grp.totalIn += tx.quantity;
      else grp.totalOut += tx.quantity;
    }

    return Array.from(map.values()).sort((a, b) => {
      if (a.dpSort !== b.dpSort) return a.dpSort - b.dpSort;
      return a.dpName.localeCompare(b.dpName);
    });
  }, [filteredAndSortedTxns]);

  // =========================================================================
  // TAB 1 FOLDING LAST TRANSACTIONS LOADER (+ / - BUTTON)
  // =========================================================================
  const loadTransactionsForRow = async (warehouseId: string, productId: string, force = false) => {
    const rowKey = `${warehouseId}__${productId}`;
    if (!force && txCache[rowKey] && !txCache[rowKey].loading && !txCache[rowKey].error) {
      return;
    }

    setTxCache((prev) => ({
      ...prev,
      [rowKey]: {
        loading: true,
        transactions: prev[rowKey]?.transactions || [],
        summary: prev[rowKey]?.summary,
      },
    }));

    try {
      const headers = buildAuthHeaders();
      const res = await fetch(
        `/api/warehouse/stock?mode=transactions&warehouseId=${encodeURIComponent(
          warehouseId
        )}&productId=${encodeURIComponent(productId)}`,
        { headers, cache: 'no-store' }
      );
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load transactions.');

      setTxCache((prev) => ({
        ...prev,
        [rowKey]: {
          loading: false,
          transactions: data.transactions || [],
          summary: data.summary,
        },
      }));
    } catch (err: any) {
      setTxCache((prev) => ({
        ...prev,
        [rowKey]: {
          loading: false,
          error: err?.message || 'Unable to load transactions.',
          transactions: [],
        },
      }));
    }
  };

  const handleToggleRowTransactions = (item: StockRow) => {
    const rowKey = `${item.warehouse_id}__${item.product_id}`;
    const nextOpen = !expandedRowKeys[rowKey];
    setExpandedRowKeys((prev) => ({ ...prev, [rowKey]: nextOpen }));
    if (nextOpen) {
      setTxPageByKey((prev) => ({ ...prev, [rowKey]: prev[rowKey] || 1 }));
      setTxVisiblePagesByKey((prev) => ({
        ...prev,
        [rowKey]: prev[rowKey] || INITIAL_VISIBLE_PAGES,
      }));
      loadTransactionsForRow(item.warehouse_id, item.product_id, false);
    }
  };

  // =========================================================================
  // CHECK MISMATCH & ADJUST (PREVIEW POPUP + COMMON MASTER PASSWORD)
  // =========================================================================
  const handleCheckMismatch = async () => {
    setCheckingMismatch(true);
    setAdjustError('');
    setAdjustMasterPwd('');
    try {
      const headers = { 'Content-Type': 'application/json', ...buildAuthHeaders() };
      const res = await fetch('/api/warehouse/stock', {
        method: 'POST',
        headers,
        cache: 'no-store',
        body: JSON.stringify({
          action: 'check_mismatch',
          payload: { warehouse_id: selectedWh || undefined },
        }),
      });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Mismatch check failed.');

      const list: MismatchPreviewItem[] = data.mismatches || [];
      setSelectedMismatchKeys(new Set(list.map((m) => m.key)));
      setMismatchModal({
        checkedAt: data.checked_at_gmt6 || getGmt6NowString(),
        checkedPairs: Number(data.checked_pairs || 0),
        txScanned: Number(data.total_transactions_scanned || 0),
        totalAbsDiff: Number(data.total_abs_diff || 0),
        mismatches: list,
      });
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to check inventory mismatches.');
    } finally {
      setCheckingMismatch(false);
    }
  };

  const handleConfirmAdjustMismatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mismatchModal || selectedMismatchKeys.size === 0) return;
    if (!adjustMasterPwd.trim()) {
      setAdjustError('Please enter the Common Master Password.');
      return;
    }

    setIsAdjusting(true);
    setAdjustError('');
    try {
      const headers = { 'Content-Type': 'application/json', ...buildAuthHeaders() };
      const res = await fetch('/api/warehouse/stock', {
        method: 'POST',
        headers,
        cache: 'no-store',
        body: JSON.stringify({
          action: 'adjust_mismatch',
          masterPassword: adjustMasterPwd,
          payload: {
            warehouse_id: selectedWh || undefined,
            selected_keys: Array.from(selectedMismatchKeys),
          },
        }),
      });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Adjustment failed.');

      setMismatchModal(null);
      setAdjustMasterPwd('');
      setTxCache({});
      await fetchStockData();
      if (txTabLoaded) {
        await fetchAllTransactions();
      }

      setSuccessPopup({
        title: 'Inventory Adjusted Successfully!',
        subtitle:
          data.message ||
          'Inventory quantities have been synchronized with the transaction ledger.',
      });
    } catch (err: any) {
      setAdjustError(err?.message || 'Adjustment failed.');
    } finally {
      setIsAdjusting(false);
    }
  };

  // =========================================================================
  // TAB 1 EXPORTS (CURRENT STOCK — OPTIONAL 2ND SHEET WITH TRANSACTIONS)
  // =========================================================================
  const fetchBulkTransactionsForExport = async (): Promise<
    Record<string, StockTransactionItem[]>
  > => {
    const keys = filteredInventory.map((item) => `${item.warehouse_id}__${item.product_id}`);
    const headers = { 'Content-Type': 'application/json', ...buildAuthHeaders() };
    const res = await fetch('/api/warehouse/stock', {
      method: 'POST',
      headers,
      cache: 'no-store',
      body: JSON.stringify({
        action: 'get_bulk_transactions',
        payload: {
          warehouse_id: selectedWh || undefined,
          keys,
        },
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to load transactions for export.');
    return data.transactions_by_key || {};
  };

  const handleExportStockExcel = async () => {
    if (filteredInventory.length === 0) return;
    setExportingKind('excel');
    try {
      const cols: StyledExcelColumn[] = [
        { key: 'sl', header: 'SL', width: 7, align: 'center' },
        { key: 'warehouse', header: 'Warehouse', width: 28, align: 'left' },
        { key: 'prod_name', header: 'Product Name', width: 34, align: 'left' },
        { key: 'prod_code', header: 'Code', width: 14, align: 'center' },
        { key: 'quantity', header: 'Available Stock', width: 16, align: 'right', numFmt: '#,##0' },
        { key: 'unit', header: 'Unit', width: 10, align: 'center' },
        { key: 'updated', header: 'Last Updated (GMT+6)', width: 22, align: 'center' },
      ];

      const firstDataRow = 5;
      const rows = filteredInventory.map((item, idx) => ({
        sl: idx + 1,
        warehouse: `${item.warehouses?.name || 'Unknown'}${
          item.warehouses?.code ? ` [${item.warehouses.code}]` : ''
        }`,
        prod_name: item.products?.name || 'Unknown',
        prod_code: item.products?.code || '-',
        quantity: item.quantity,
        unit: item.products?.unit_type || 'pcs',
        updated: formatGmt6DateTime(item.last_updated),
      }));
      const lastDataRow = firstDataRow + rows.length - 1;

      const sheets: any[] = [
        {
          sheetName: 'Current Stock',
          title: `Warehouse Current Stock Overview — ${selectedWhLabel}`,
          subtitle: `Filter: ${categoryFilter}${
            lowStockOnly ? ' • Low Stock (<10)' : ''
          }  |  Generated: ${getGmt6NowString()}`,
          columns: cols,
          rows,
          totalsRow: {
            sl: '',
            warehouse: 'GRAND TOTAL',
            prod_name: `${rows.length} Item(s)`,
            prod_code: '',
            quantity: { formula: `SUM(E${firstDataRow}:E${lastDataRow})` },
            unit: '',
            updated: lowStockCount > 0 ? `${lowStockCount} Low Stock` : 'All Healthy',
          },
        },
      ];

      if (includeTxInExport) {
        const txMap = await fetchBulkTransactionsForExport();
        const txCols: StyledExcelColumn[] = [
          { key: 'sl', header: 'SL', width: 7, align: 'center' },
          { key: 'warehouse', header: 'Warehouse', width: 26, align: 'left' },
          { key: 'prod_name', header: 'Product Name', width: 30, align: 'left' },
          { key: 'prod_code', header: 'Code', width: 12, align: 'center' },
          { key: 'date', header: 'Date & Time (GMT+6)', width: 22, align: 'center' },
          { key: 'type', header: 'Transaction Type', width: 20, align: 'center' },
          { key: 'counterpart', header: 'From / To / Party', width: 24, align: 'left' },
          { key: 'ref', header: 'Reference', width: 18, align: 'center' },
          {
            key: 'signed_qty',
            header: 'Qty (+/-)',
            width: 13,
            align: 'right',
            numFmt: '+#,##0;-#,##0;0',
          },
          { key: 'balance', header: 'Balance', width: 14, align: 'right', numFmt: '#,##0' },
          { key: 'remarks', header: 'Remarks', width: 28, align: 'left' },
        ];

        const txRows: Record<string, any>[] = [];
        let txSl = 1;
        for (const item of filteredInventory) {
          const k = `${item.warehouse_id}__${item.product_id}`;
          const list = txMap[k] || [];
          for (const tx of list) {
            txRows.push({
              sl: txSl++,
              warehouse: item.warehouses?.name || 'Unknown',
              prod_name: item.products?.name || 'Unknown',
              prod_code: item.products?.code || '-',
              date: formatGmt6DateTime(tx.created_at),
              type: tx.display_type,
              counterpart: tx.counterpart,
              ref: tx.reference_no,
              signed_qty: tx.signed_qty,
              balance: tx.running_balance,
              remarks: tx.remarks,
            });
          }
        }

        sheets.push({
          sheetName: 'Last Transactions',
          title: `Detailed Warehouse Transactions — ${selectedWhLabel}`,
          subtitle: `Included ${txRows.length} transaction record(s) across ${filteredInventory.length} stock item(s)  |  Generated: ${getGmt6NowString()}`,
          columns: txCols,
          rows: txRows,
        });
      }

      await exportStyledExcelWorkbook(
        `Current_Stock_${includeTxInExport ? 'With_Transactions_' : ''}${
          todayGmt6 || new Date().toISOString().slice(0, 10)
        }.xlsx`,
        sheets
      );
      showNotice(
        'ok',
        includeTxInExport
          ? 'Current Stock Excel exported with Last Transactions sheet!'
          : 'Current Stock Excel exported!'
      );
    } catch (err: any) {
      showNotice('err', err?.message || 'Excel export failed.');
    } finally {
      setExportingKind(null);
    }
  };

  const handleExportStockPDF = async () => {
    if (filteredInventory.length === 0) return;
    setExportingKind('pdf');
    try {
      const txMap = includeTxInExport ? await fetchBulkTransactionsForExport() : null;

      const doc = new jsPDF('landscape');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(14);
      doc.setTextColor(15, 23, 42);
      doc.text(`Warehouse Current Stock Report — ${selectedWhLabel}`, 14, 15);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(100, 116, 139);
      doc.text(
        `Filter: ${categoryFilter} | Items: ${totalUniqueItems} | Total Units: ${totalUnits.toLocaleString()} | Generated: ${getGmt6NowString()}`,
        14,
        21
      );

      const tableRows = filteredInventory.map((item, idx) => [
        idx + 1,
        `${item.warehouses?.name || 'Unknown'}${
          item.warehouses?.code ? ` [${item.warehouses.code}]` : ''
        }`,
        item.products?.name || 'Unknown',
        item.products?.code || '-',
        `${item.quantity.toLocaleString()} ${item.products?.unit_type || 'pcs'}`,
        formatGmt6DateTime(item.last_updated),
      ]);

      autoTable(doc, {
        head: [['SL', 'Warehouse', 'Product Name', 'Code', 'Available Stock', 'Last Updated (GMT+6)']],
        body: tableRows,
        foot: [
          ['', 'GRAND TOTAL', `${totalUniqueItems} Item(s)`, '', totalUnits.toLocaleString(), ''],
        ],
        startY: 25,
        theme: 'grid',
        styles: { fontSize: 8, cellPadding: 2.4, overflow: 'linebreak', textColor: [15, 23, 42] },
        headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], fontStyle: 'bold' },
        footStyles: { fillColor: [220, 252, 231], textColor: [15, 23, 42], fontStyle: 'bold' },
        alternateRowStyles: { fillColor: [248, 250, 252] },
        columnStyles: {
          0: { halign: 'center', cellWidth: 12 },
          3: { halign: 'center', cellWidth: 24 },
          4: { halign: 'right', fontStyle: 'bold', textColor: [5, 150, 105], cellWidth: 34 },
          5: { halign: 'center', cellWidth: 42 },
        },
      });

      if (includeTxInExport && txMap) {
        const txBody: any[] = [];
        let txSl = 1;
        for (const item of filteredInventory) {
          const k = `${item.warehouse_id}__${item.product_id}`;
          const list = txMap[k] || [];
          for (const tx of list) {
            txBody.push([
              txSl++,
              item.warehouses?.name || 'Unknown',
              `${item.products?.name || 'Unknown'}${
                item.products?.code ? ` (${item.products.code})` : ''
              }`,
              formatGmt6DateTime(tx.created_at),
              tx.display_type,
              tx.counterpart,
              tx.reference_no,
              tx.signed_qty > 0
                ? `+${tx.signed_qty.toLocaleString()}`
                : tx.signed_qty.toLocaleString(),
              tx.running_balance.toLocaleString(),
            ]);
          }
        }

        if (txBody.length > 0) {
          doc.addPage();
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(13);
          doc.setTextColor(15, 23, 42);
          doc.text(`Last Transactions History — ${selectedWhLabel}`, 14, 14);

          doc.setFont('helvetica', 'normal');
          doc.setFontSize(8.5);
          doc.setTextColor(100, 116, 139);
          doc.text(
            `Total Transactions: ${txBody.length.toLocaleString()} | Generated: ${getGmt6NowString()}`,
            14,
            19.5
          );

          autoTable(doc, {
            head: [
              [
                'SL',
                'Warehouse',
                'Product',
                'Date (GMT+6)',
                'Type',
                'Party / Location',
                'Ref',
                'Qty',
                'Bal.',
              ],
            ],
            body: txBody,
            startY: 23,
            theme: 'grid',
            styles: {
              fontSize: 7,
              cellPadding: 1.8,
              overflow: 'linebreak',
              textColor: [15, 23, 42],
            },
            headStyles: { fillColor: [55, 48, 163], textColor: [255, 255, 255], fontStyle: 'bold' },
            alternateRowStyles: { fillColor: [238, 242, 255] },
            columnStyles: {
              0: { halign: 'center', cellWidth: 10 },
              7: { halign: 'right', fontStyle: 'bold', cellWidth: 18 },
              8: { halign: 'right', fontStyle: 'bold', cellWidth: 18 },
            },
          });
        }
      }

      doc.save(
        `Current_Stock_${includeTxInExport ? 'With_Transactions_' : ''}${
          todayGmt6 || new Date().toISOString().slice(0, 10)
        }.pdf`
      );
      showNotice(
        'ok',
        includeTxInExport
          ? 'Current Stock PDF exported with Last Transactions!'
          : 'Current Stock PDF exported!'
      );
    } catch (err: any) {
      showNotice('err', err?.message || 'PDF export failed.');
    } finally {
      setExportingKind(null);
    }
  };

  // =========================================================================
  // TAB 2 SEPARATE EXPORTS (DP-WISE CURRENT TRANSACTIONS ONLY)
  // =========================================================================
  const handleExportTxExcel = async () => {
    if (filteredAndSortedTxns.length === 0) return;
    setExportingKind('excel');
    try {
      const rangeText =
        txFromDate || txToDate ? `${txFromDate || 'Start'} to ${txToDate || 'Latest'}` : 'All Dates';
      const dpLabel =
        txDpFilter === 'ALL'
          ? 'All Distribution Points'
          : dpFilterOptions.find((d) => d.id === txDpFilter)?.name || 'Selected DP';

      const cols: StyledExcelColumn[] = [
        { key: 'sl', header: 'SL', width: 7, align: 'center' },
        { key: 'dp', header: 'Distribution Point', width: 26, align: 'left' },
        { key: 'warehouse', header: 'Warehouse', width: 26, align: 'left' },
        { key: 'date', header: 'Date & Time (GMT+6)', width: 22, align: 'center' },
        { key: 'prod_name', header: 'Product Name', width: 32, align: 'left' },
        { key: 'prod_code', header: 'Code', width: 12, align: 'center' },
        { key: 'type', header: 'Transaction Type', width: 20, align: 'center' },
        { key: 'counterpart', header: 'From / To / Party', width: 24, align: 'left' },
        { key: 'ref', header: 'Reference', width: 18, align: 'center' },
        {
          key: 'signed_qty',
          header: 'Qty (+/-)',
          width: 14,
          align: 'right',
          numFmt: '+#,##0;-#,##0;0',
        },
        { key: 'balance', header: 'Running Balance', width: 15, align: 'right', numFmt: '#,##0' },
        { key: 'remarks', header: 'Remarks', width: 28, align: 'left' },
        { key: 'operator', header: 'By', width: 14, align: 'center' },
      ];

      const orderedForExport =
        txViewMode === 'dp_grouped'
          ? dpGroupedTransactions.flatMap((g) => g.items)
          : filteredAndSortedTxns;

      const rows = orderedForExport.map((tx, idx) => ({
        sl: idx + 1,
        dp: tx.dp_name,
        warehouse: `${tx.warehouse_name}${tx.warehouse_code ? ` [${tx.warehouse_code}]` : ''}`,
        date: formatGmt6DateTime(tx.created_at),
        prod_name: tx.product_name,
        prod_code: tx.product_code || '-',
        type: tx.display_type,
        counterpart: tx.counterpart,
        ref: tx.reference_no,
        signed_qty: tx.signed_qty,
        balance: tx.running_balance,
        remarks: tx.remarks,
        operator: tx.operator,
      }));

      const firstDataRow = 5;
      const lastDataRow = firstDataRow + rows.length - 1;

      await exportStyledExcelWorkbook(
        `Current_Transactions_DP_Wise_${txFromDate || 'all'}_to_${
          txToDate || todayGmt6 || 'latest'
        }.xlsx`,
        [
          {
            sheetName: 'DP Transactions',
            title: `Distribution Point Wise Current Transactions — ${dpLabel}`,
            subtitle: `Period: ${rangeText}  |  Records: ${rows.length}  |  +IN: ${txTabSummary.totalIn.toLocaleString()}  |  -OUT: ${txTabSummary.totalOut.toLocaleString()}  |  Generated: ${getGmt6NowString()}`,
            columns: cols,
            rows,
            totalsRow: {
              sl: '',
              dp: 'NET MOVEMENT TOTAL',
              warehouse: `${txTabSummary.dpCount} DP(s)`,
              date: '',
              prod_name: `${rows.length} Transaction(s)`,
              prod_code: '',
              type: `+${txTabSummary.totalIn.toLocaleString()} / -${txTabSummary.totalOut.toLocaleString()}`,
              counterpart: '',
              ref: '',
              signed_qty: { formula: `SUM(J${firstDataRow}:J${lastDataRow})` },
              balance: '',
              remarks: '',
              operator: '',
            },
          },
        ]
      );
      showNotice('ok', 'DP-Wise Current Transactions Excel exported!');
    } catch (err: any) {
      showNotice('err', err?.message || 'Transactions Excel export failed.');
    } finally {
      setExportingKind(null);
    }
  };

  const handleExportTxPDF = () => {
    if (filteredAndSortedTxns.length === 0) return;
    setExportingKind('pdf');
    try {
      const rangeText =
        txFromDate || txToDate ? `${txFromDate || 'Start'} to ${txToDate || 'Latest'}` : 'All Dates';
      const dpLabel =
        txDpFilter === 'ALL'
          ? 'All Distribution Points'
          : dpFilterOptions.find((d) => d.id === txDpFilter)?.name || 'Selected DP';

      const doc = new jsPDF('landscape');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(13.5);
      doc.setTextColor(15, 23, 42);
      doc.text(`DP-Wise Current Transactions — ${dpLabel}`, 14, 14);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(100, 116, 139);
      doc.text(
        `Period: ${rangeText} | Records: ${txTabSummary.count} | +IN: ${txTabSummary.totalIn.toLocaleString()} | -OUT: ${txTabSummary.totalOut.toLocaleString()} | Net: ${
          txTabSummary.net > 0 ? `+${txTabSummary.net.toLocaleString()}` : txTabSummary.net.toLocaleString()
        } | Generated: ${getGmt6NowString()}`,
        14,
        19.5
      );

      const orderedForExport =
        txViewMode === 'dp_grouped'
          ? dpGroupedTransactions.flatMap((g) => g.items)
          : filteredAndSortedTxns;

      const bodyRows = orderedForExport.map((tx, idx) => [
        idx + 1,
        tx.dp_name,
        tx.warehouse_name,
        formatGmt6DateTime(tx.created_at),
        tx.product_name,
        tx.product_code || '-',
        tx.display_type,
        tx.counterpart,
        tx.reference_no,
        tx.signed_qty > 0
          ? `+${tx.signed_qty.toLocaleString()}`
          : tx.signed_qty.toLocaleString(),
        tx.running_balance.toLocaleString(),
      ]);

      autoTable(doc, {
        head: [
          [
            'SL',
            'Distribution Point',
            'Warehouse',
            'Date (GMT+6)',
            'Product Name',
            'Code',
            'Type',
            'Party / To-From',
            'Ref',
            'Qty',
            'Bal.',
          ],
        ],
        body: bodyRows,
        foot: [
          [
            '',
            'TOTAL',
            `${txTabSummary.dpCount} DP(s)`,
            '',
            `${bodyRows.length} Record(s)`,
            '',
            `+IN ${txTabSummary.totalIn.toLocaleString()} / -OUT ${txTabSummary.totalOut.toLocaleString()}`,
            '',
            '',
            txTabSummary.net > 0
              ? `+${txTabSummary.net.toLocaleString()}`
              : txTabSummary.net.toLocaleString(),
            '',
          ],
        ],
        startY: 23,
        theme: 'grid',
        styles: { fontSize: 6.8, cellPadding: 1.8, overflow: 'linebreak', textColor: [15, 23, 42] },
        headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], fontStyle: 'bold' },
        footStyles: { fillColor: [224, 231, 255], textColor: [15, 23, 42], fontStyle: 'bold' },
        alternateRowStyles: { fillColor: [248, 250, 252] },
        columnStyles: {
          0: { halign: 'center', cellWidth: 10 },
          5: { halign: 'center', cellWidth: 16 },
          9: { halign: 'right', fontStyle: 'bold', cellWidth: 18 },
          10: { halign: 'right', fontStyle: 'bold', cellWidth: 18 },
        },
        didParseCell: (data) => {
          if (data.section === 'body' && data.column.index === 9) {
            const rawStr = String(data.cell.raw || '');
            if (rawStr.startsWith('+')) data.cell.styles.textColor = [5, 150, 105];
            else if (rawStr.startsWith('-')) data.cell.styles.textColor = [225, 29, 72];
          }
        },
      });

      doc.save(
        `Current_Transactions_DP_Wise_${txFromDate || 'all'}_to_${
          txToDate || todayGmt6 || 'latest'
        }.pdf`
      );
      showNotice('ok', 'DP-Wise Current Transactions PDF exported!');
    } catch (err: any) {
      showNotice('err', err?.message || 'Transactions PDF export failed.');
    } finally {
      setExportingKind(null);
    }
  };

  // =========================================================================
  // REUSABLE INTERACTIVE PAGINATION BAR (5 PAGES INITIALLY + LOAD MORE PAGES)
  // =========================================================================
  const renderPaginationBar = (
    totalItems: number,
    perPage: number,
    currentPage: number,
    visiblePageLimit: number,
    onGoToPage: (p: number) => void,
    onLoadMorePages: () => void
  ) => {
    if (totalItems <= perPage) return null;
    const totalPages = Math.max(1, Math.ceil(totalItems / perPage));
    const safePage = Math.min(currentPage, totalPages);
    const startIdx = (safePage - 1) * perPage;
    const shownPageCount = Math.min(totalPages, visiblePageLimit);
    const remainingHiddenPages = Math.max(0, totalPages - shownPageCount);

    return (
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 text-xs">
        <span className="text-[11px] font-bold text-slate-600">
          Showing <strong>{startIdx + 1}</strong>–
          <strong>{Math.min(startIdx + perPage, totalItems)}</strong> of{' '}
          <strong>{totalItems.toLocaleString()}</strong> transactions (Page {safePage} of{' '}
          {totalPages})
        </span>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => onGoToPage(safePage - 1)}
            className="inline-flex items-center gap-0.5 px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-indigo-50 text-slate-700 font-extrabold disabled:opacity-35 transition cursor-pointer"
          >
            <ChevronLeft size={13} />
            <span>Prev</span>
          </button>

          {Array.from({ length: shownPageCount }, (_, i) => i + 1).map((pageNum) => (
            <button
              key={pageNum}
              type="button"
              onClick={() => onGoToPage(pageNum)}
              className={`min-w-[32px] h-8 px-2 rounded-lg font-black text-xs border transition cursor-pointer ${
                safePage === pageNum
                  ? 'bg-gradient-to-r from-indigo-600 to-blue-600 text-white border-indigo-600 shadow-xs scale-105'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-indigo-50 hover:border-indigo-300'
              }`}
            >
              {pageNum}
            </button>
          ))}

          {remainingHiddenPages > 0 && (
            <button
              type="button"
              onClick={onLoadMorePages}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-gradient-to-r from-violet-600 to-indigo-600 hover:brightness-110 text-white font-black text-[11px] shadow-xs transition active:scale-95 cursor-pointer"
            >
              <Plus size={12} />
              <span>
                Load More Pages (+{Math.min(5, remainingHiddenPages)} of {remainingHiddenPages}{' '}
                left)
              </span>
            </button>
          )}

          <button
            type="button"
            disabled={safePage >= totalPages}
            onClick={() => onGoToPage(safePage + 1)}
            className="inline-flex items-center gap-0.5 px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-indigo-50 text-slate-700 font-extrabold disabled:opacity-35 transition cursor-pointer"
          >
            <span>Next</span>
            <ChevronRight size={13} />
          </button>
        </div>
      </div>
    );
  };

  // =========================================================================
  // TAB 1 FOLDING TRANSACTIONS PANEL (10 / PAGE + LOAD MORE AFTER 5 PAGES)
  // =========================================================================
  const renderFoldingTransactions = (item: StockRow) => {
    const rowKey = `${item.warehouse_id}__${item.product_id}`;
    const entry = txCache[rowKey];
    const dirFilter = txDirFilterByKey[rowKey] || 'ALL';
    const currentPage = txPageByKey[rowKey] || 1;
    const visiblePageLimit = txVisiblePagesByKey[rowKey] || INITIAL_VISIBLE_PAGES;

    if (!entry || entry.loading) {
      return (
        <div className="py-8 flex items-center justify-center gap-2 text-indigo-700 text-xs font-extrabold">
          <Loader2 size={16} className="animate-spin" />
          <span>Loading all IN, OUT, Transfer &amp; Distribution transactions...</span>
        </div>
      );
    }

    if (entry.error) {
      return (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold flex items-center justify-between gap-2">
          <span>⚠️ {entry.error}</span>
          <button
            type="button"
            onClick={() => loadTransactionsForRow(item.warehouse_id, item.product_id, true)}
            className="px-3 py-1 rounded-lg bg-rose-600 text-white font-black cursor-pointer"
          >
            Retry
          </button>
        </div>
      );
    }

    const filteredTxns = entry.transactions.filter((t) =>
      dirFilter === 'ALL' ? true : t.direction === dirFilter
    );
    const totalPages = Math.max(1, Math.ceil(filteredTxns.length / TX_PER_PAGE));
    const safePage = Math.min(currentPage, totalPages);
    const startIdx = (safePage - 1) * TX_PER_PAGE;
    const pageRows = filteredTxns.slice(startIdx, startIdx + TX_PER_PAGE);
    const hasLedgerMismatch =
      entry.summary !== undefined && entry.summary.net_balance !== item.quantity;

    const goToPage = (p: number) => {
      const clamped = Math.max(1, Math.min(totalPages, p));
      setTxPageByKey((prev) => ({ ...prev, [rowKey]: clamped }));
      if (clamped > visiblePageLimit) {
        setTxVisiblePagesByKey((prev) => ({
          ...prev,
          [rowKey]: Math.ceil(clamped / 5) * 5,
        }));
      }
    };

    const handleLoadMore = () => {
      const nextLimit = Math.min(totalPages, visiblePageLimit + 5);
      setTxVisiblePagesByKey((prev) => ({ ...prev, [rowKey]: nextLimit }));
      if (safePage === Math.min(totalPages, visiblePageLimit) && safePage < nextLimit) {
        setTxPageByKey((prev) => ({ ...prev, [rowKey]: safePage + 1 }));
      }
    };

    return (
      <div className="p-3.5 sm:p-4 bg-gradient-to-br from-indigo-50/75 via-slate-50 to-cyan-50/50 border-t border-indigo-200 space-y-3 animate-in fade-in duration-200">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-black text-indigo-950">
              <History size={14} className="text-indigo-600" />
              <span>Transactions Ledger ({entry.summary?.count || 0})</span>
            </span>
            <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-900 border border-emerald-200 text-[11px] font-extrabold tabular-nums">
              +IN: {(entry.summary?.total_in || 0).toLocaleString()}
            </span>
            <span className="px-2.5 py-0.5 rounded-full bg-rose-100 text-rose-900 border border-rose-200 text-[11px] font-extrabold tabular-nums">
              −OUT: {(entry.summary?.total_out || 0).toLocaleString()}
            </span>
            <span
              className={`px-2.5 py-0.5 rounded-full border text-[11px] font-black tabular-nums ${
                hasLedgerMismatch
                  ? 'bg-amber-100 text-amber-950 border-amber-400'
                  : 'bg-indigo-100 text-indigo-950 border-indigo-200'
              }`}
            >
              Ledger Net: {(entry.summary?.net_balance || 0).toLocaleString()}
              {hasLedgerMismatch
                ? ` (Diff: ${(entry.summary?.net_balance || 0) - item.quantity > 0 ? '+' : ''}${
                    (entry.summary?.net_balance || 0) - item.quantity
                  })`
                : ' ✓'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <div className="inline-flex rounded-xl bg-white p-0.5 border border-indigo-200 shadow-2xs">
              {(['ALL', 'IN', 'OUT'] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => {
                    setTxDirFilterByKey((prev) => ({ ...prev, [rowKey]: d }));
                    setTxPageByKey((prev) => ({ ...prev, [rowKey]: 1 }));
                    setTxVisiblePagesByKey((prev) => ({
                      ...prev,
                      [rowKey]: INITIAL_VISIBLE_PAGES,
                    }));
                  }}
                  className={`px-2.5 py-1 rounded-lg font-black transition cursor-pointer ${
                    dirFilter === d
                      ? d === 'IN'
                        ? 'bg-emerald-600 text-white'
                        : d === 'OUT'
                        ? 'bg-rose-600 text-white'
                        : 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {d === 'ALL' ? 'All' : d === 'IN' ? 'IN (+)' : 'OUT (−)'}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => loadTransactionsForRow(item.warehouse_id, item.product_id, true)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white hover:bg-indigo-100 text-indigo-800 border border-indigo-200 font-extrabold transition cursor-pointer"
            >
              <RefreshCw size={11} />
              <span>Reload</span>
            </button>
          </div>
        </div>

        {pageRows.length === 0 ? (
          <div className="p-6 text-center text-xs font-bold text-slate-500 bg-white rounded-xl border border-dashed border-slate-300">
            No transactions recorded for this filter.
          </div>
        ) : (
          <div className="bg-white rounded-xl border border-indigo-200/80 shadow-2xs overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs min-w-[720px]">
              <thead className="bg-slate-900 text-white text-[10px] uppercase tracking-wider">
                <tr>
                  <th className="py-2.5 px-3 text-center w-10">#</th>
                  <th className="py-2.5 px-3">Date &amp; Time (GMT+6)</th>
                  <th className="py-2.5 px-3">Type</th>
                  <th className="py-2.5 px-3">From / To / Party</th>
                  <th className="py-2.5 px-3">Reference</th>
                  <th className="py-2.5 px-3 text-right">Qty</th>
                  <th className="py-2.5 px-3 text-right">Balance</th>
                  <th className="py-2.5 px-3">Remarks / By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pageRows.map((tx, idx) => (
                  <tr key={tx.id} className="hover:bg-indigo-50/40 transition-colors">
                    <td className="py-2 px-3 text-center font-bold text-slate-400">
                      {startIdx + idx + 1}
                    </td>
                    <td className="py-2 px-3 font-semibold text-slate-700 whitespace-nowrap">
                      {formatGmt6DateTime(tx.created_at)}
                    </td>
                    <td className="py-2 px-3 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-extrabold ${getTxCategoryBadge(
                          tx
                        )}`}
                      >
                        {tx.direction === 'IN' ? (
                          <ArrowDownLeft size={11} />
                        ) : (
                          <ArrowUpRight size={11} />
                        )}
                        {tx.display_type}
                      </span>
                    </td>
                    <td
                      className="py-2 px-3 font-bold text-slate-800 max-w-[200px] truncate"
                      title={tx.counterpart}
                    >
                      {tx.counterpart}
                    </td>
                    <td className="py-2 px-3 font-mono text-[11px] font-bold text-slate-600 whitespace-nowrap">
                      {tx.reference_no}
                    </td>
                    <td
                      className={`py-2 px-3 text-right font-black tabular-nums whitespace-nowrap ${
                        tx.direction === 'IN' ? 'text-emerald-600' : 'text-rose-600'
                      }`}
                    >
                      {tx.signed_qty > 0
                        ? `+${tx.signed_qty.toLocaleString()}`
                        : tx.signed_qty.toLocaleString()}
                    </td>
                    <td className="py-2 px-3 text-right font-black text-indigo-800 tabular-nums whitespace-nowrap">
                      {tx.running_balance.toLocaleString()}
                    </td>
                    <td className="py-2 px-3 text-[11px] text-slate-600 max-w-[220px]">
                      <span className="block truncate" title={tx.remarks}>
                        {tx.remarks}
                      </span>
                      <span className="text-[9.5px] font-bold text-slate-400">
                        by {tx.operator}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {renderPaginationBar(
          filteredTxns.length,
          TX_PER_PAGE,
          safePage,
          visiblePageLimit,
          goToPage,
          handleLoadMore
        )}
      </div>
    );
  };

  // Helper for Tab 2 Transaction Rows (Shared by DP-Grouped & Flat Table views)
  const renderTransactionRowsDesktop = (
    rows: StockTransactionItem[],
    startIdx: number,
    showDpCol: boolean
  ) => (
    <div className="overflow-x-auto">
      <table className="w-full text-left border-collapse text-xs min-w-[920px]">
        <thead>
          <tr className="bg-slate-900 text-white text-[10px] font-black uppercase tracking-wider">
            <th className="py-3 px-3 text-center w-12">SL</th>
            {showDpCol && <th className="py-3 px-3">Distribution Point</th>}
            <th className="py-3 px-3">Warehouse</th>
            <th className="py-3 px-3">Date &amp; Time (GMT+6)</th>
            <th className="py-3 px-3">Product Name</th>
            <th className="py-3 px-3 text-center w-24">Code</th>
            <th className="py-3 px-3">Type</th>
            <th className="py-3 px-3">Party / Ref</th>
            <th className="py-3 px-3 text-right w-24">Qty</th>
            <th className="py-3 px-3 text-right w-24">Balance</th>
            <th className="py-3 px-3">Remarks / By</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 bg-white">
          {rows.map((tx, idx) => (
            <tr
              key={tx.id}
              className={`transition-colors ${
                idx % 2 === 0 ? 'bg-white hover:bg-indigo-50/40' : 'bg-slate-50/50 hover:bg-indigo-50/40'
              }`}
            >
              <td className="py-2.5 px-3 text-center font-bold text-slate-400">
                {startIdx + idx + 1}
              </td>
              {showDpCol && (
                <td className="py-2.5 px-3 font-extrabold text-indigo-900">
                  <span className="inline-flex items-center gap-1">
                    <MapPin size={11} className="text-indigo-500 shrink-0" />
                    <span>{tx.dp_name}</span>
                  </span>
                </td>
              )}
              <td className="py-2.5 px-3">
                <p className="font-bold text-slate-800 leading-tight">{tx.warehouse_name}</p>
                {tx.warehouse_code && (
                  <span className="text-[10px] font-mono font-bold text-slate-400">
                    {tx.warehouse_code}
                  </span>
                )}
              </td>
              <td className="py-2.5 px-3 font-semibold text-slate-700 whitespace-nowrap">
                {formatGmt6DateTime(tx.created_at)}
              </td>
              <td className="py-2.5 px-3 font-extrabold text-slate-900">{tx.product_name}</td>
              <td className="py-2.5 px-3 text-center">
                <span className="font-mono text-[11px] font-bold text-slate-700 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-md">
                  {tx.product_code || '-'}
                </span>
              </td>
              <td className="py-2.5 px-3 whitespace-nowrap">
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-extrabold ${getTxCategoryBadge(
                    tx
                  )}`}
                >
                  {tx.direction === 'IN' ? (
                    <ArrowDownLeft size={11} />
                  ) : (
                    <ArrowUpRight size={11} />
                  )}
                  {tx.display_type}
                </span>
              </td>
              <td className="py-2.5 px-3">
                <p className="font-bold text-slate-800 truncate max-w-[180px]" title={tx.counterpart}>
                  {tx.counterpart}
                </p>
                <p className="text-[10px] font-mono font-bold text-slate-500">{tx.reference_no}</p>
              </td>
              <td
                className={`py-2.5 px-3 text-right font-black text-sm tabular-nums whitespace-nowrap ${
                  tx.direction === 'IN' ? 'text-emerald-600' : 'text-rose-600'
                }`}
              >
                {tx.signed_qty > 0
                  ? `+${tx.signed_qty.toLocaleString()}`
                  : tx.signed_qty.toLocaleString()}
              </td>
              <td className="py-2.5 px-3 text-right font-black text-indigo-800 tabular-nums whitespace-nowrap">
                {tx.running_balance.toLocaleString()}
              </td>
              <td className="py-2.5 px-3 text-[11px] text-slate-600 max-w-[200px]">
                <span className="block truncate" title={tx.remarks}>
                  {tx.remarks}
                </span>
                <span className="text-[9.5px] font-bold text-slate-400">by {tx.operator}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  const renderTransactionCardsMobile = (
    rows: StockTransactionItem[],
    startIdx: number,
    showDpBadge: boolean
  ) => (
    <div className="divide-y divide-slate-200 bg-white">
      {rows.map((tx, idx) => (
        <div key={tx.id} className="p-3.5 space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-black bg-slate-900 text-white px-1.5 py-0.5 rounded">
                  #{startIdx + idx + 1}
                </span>
                <span
                  className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md border text-[10px] font-extrabold ${getTxCategoryBadge(
                    tx
                  )}`}
                >
                  {tx.direction === 'IN' ? (
                    <ArrowDownLeft size={10} />
                  ) : (
                    <ArrowUpRight size={10} />
                  )}
                  {tx.display_type}
                </span>
                {tx.product_code && (
                  <span className="text-[10px] font-mono font-bold bg-slate-100 border border-slate-200 text-slate-700 px-1.5 py-0.5 rounded">
                    {tx.product_code}
                  </span>
                )}
              </div>
              <p className="font-black text-slate-900 text-sm leading-snug">{tx.product_name}</p>
              {showDpBadge && (
                <p className="text-[11px] font-extrabold text-indigo-700 flex items-center gap-1">
                  <MapPin size={11} /> {tx.dp_name}
                </p>
              )}
              <p className="text-[11px] font-semibold text-slate-600 flex items-center gap-1">
                <Building2 size={11} /> {tx.warehouse_name}
              </p>
            </div>

            <div className="text-right shrink-0">
              <span
                className={`block font-black text-xl tabular-nums leading-none ${
                  tx.direction === 'IN' ? 'text-emerald-600' : 'text-rose-600'
                }`}
              >
                {tx.signed_qty > 0
                  ? `+${tx.signed_qty.toLocaleString()}`
                  : tx.signed_qty.toLocaleString()}
              </span>
              <span className="block text-[10px] font-black text-indigo-700 mt-1">
                Bal: {tx.running_balance.toLocaleString()}
              </span>
            </div>
          </div>

          <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-1 text-[10.5px] text-slate-500">
            <span className="font-semibold">{formatGmt6DateTime(tx.created_at)}</span>
            <span className="font-mono font-bold text-slate-700">Ref: {tx.reference_no}</span>
          </div>
          {(tx.counterpart !== '-' || tx.remarks !== '-') && (
            <p className="text-[11px] text-slate-600 bg-slate-50 rounded-lg px-2.5 py-1.5 border border-slate-100">
              <strong>{tx.counterpart}</strong>
              {tx.remarks !== '-' ? ` — ${tx.remarks}` : ''}{' '}
              <span className="text-slate-400">({tx.operator})</span>
            </p>
          )}
        </div>
      ))}
    </div>
  );

  const allMismatchesSelected =
    mismatchModal !== null &&
    mismatchModal.mismatches.length > 0 &&
    selectedMismatchKeys.size === mismatchModal.mismatches.length;

  const flatTotalPages = Math.max(1, Math.ceil(filteredAndSortedTxns.length / FLAT_TX_PER_PAGE));
  const safeFlatPage = Math.min(flatPage, flatTotalPages);
  const flatStartIdx = (safeFlatPage - 1) * FLAT_TX_PER_PAGE;
  const flatPageRows = filteredAndSortedTxns.slice(flatStartIdx, flatStartIdx + FLAT_TX_PER_PAGE);

  const hasTxActiveFilters =
    txDpFilter !== 'ALL' ||
    txWhFilter !== 'ALL' ||
    txProductSearch.trim() !== '' ||
    txCodeFilter.trim() !== '' ||
    txTypeFilter !== 'ALL' ||
    txSortBy !== 'latest';

  const resetTxFilters = () => {
    setTxDpFilter('ALL');
    setTxWhFilter('ALL');
    setTxProductSearch('');
    setTxCodeFilter('');
    setTxTypeFilter('ALL');
    setTxSortBy('latest');
  };

  return (
    <div className="min-h-screen bg-slate-100/85 text-slate-800 pb-14">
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

      {/* Sporty Dark Gradient Sticky Page Header (Pure Single Page Scroll) */}
      <header className="bg-gradient-to-r from-slate-950 via-indigo-950 to-slate-900 text-white border-b border-indigo-900/50 px-4 md:px-6 py-3.5 sticky top-0 z-30 shadow-lg">
        <div className="max-w-[1640px] mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => window.history.back()}
              className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition active:scale-95 shrink-0 cursor-pointer"
              title="Go Back"
            >
              <ArrowLeft size={18} />
            </button>
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-500 to-cyan-500 flex items-center justify-center text-white shadow-md shrink-0">
              <Layers size={19} />
            </div>
            <div className="min-w-0">
              <h1 className="text-base sm:text-xl font-black tracking-tight truncate">
                Warehouse Stock &amp; Transactions Hub
              </h1>
              <p className="text-[11px] text-indigo-200/85 font-semibold hidden sm:block truncate">
                Live inventory overview, DP-wise last transactions ledger &amp; mismatch
                reconciliation
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCheckMismatch}
              disabled={checkingMismatch || isLoading || noWhAssigned}
              className="inline-flex items-center gap-1.5 text-xs font-black px-3.5 py-2 rounded-xl bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500 hover:brightness-110 text-white shadow-md transition active:scale-95 disabled:opacity-45 cursor-pointer"
            >
              {checkingMismatch ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <Scale size={14} />
              )}
              <span>{checkingMismatch ? 'Checking Ledger...' : 'Check Mismatch & Adjust'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (activeMainTab === 'stock') {
                  setTxCache({});
                  fetchStockData();
                } else {
                  fetchAllTransactions();
                }
              }}
              disabled={activeMainTab === 'stock' ? isLoading : txTabLoading}
              className="inline-flex items-center gap-1.5 text-xs font-extrabold px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/15 transition active:scale-95 disabled:opacity-50 shrink-0 cursor-pointer"
            >
              <RefreshCw
                size={13}
                className={
                  (activeMainTab === 'stock' ? isLoading : txTabLoading) ? 'animate-spin' : ''
                }
              />
              <span>
                {(activeMainTab === 'stock' ? isLoading : txTabLoading)
                  ? 'Refreshing...'
                  : 'Refresh'}
              </span>
            </button>
          </div>
        </div>
      </header>

      <div className="max-w-[1640px] mx-auto p-3.5 sm:p-5 md:p-6 space-y-5">
        {errorMsg && (
          <div className="px-4 py-3 rounded-2xl bg-rose-50 border border-rose-300 text-rose-900 text-xs sm:text-sm font-bold flex items-center justify-between gap-2 shadow-xs">
            <span>⚠️ {errorMsg}</span>
            <button
              type="button"
              onClick={() => setErrorMsg('')}
              className="font-black text-rose-700 cursor-pointer"
            >
              ✕
            </button>
          </div>
        )}

        {!isLoading && noWhAssigned ? (
          <div className="bg-white border-2 border-dashed border-rose-200 rounded-2xl p-10 text-center space-y-2 shadow-sm">
            <p className="text-3xl">🔒</p>
            <h3 className="text-base font-black text-slate-900">
              No Warehouse Assigned to Your Account
            </h3>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Contact your administrator to assign warehouse access before viewing inventory levels.
            </p>
          </div>
        ) : (
          <>
            {/* MAIN 2-TAB SWITCHER (CURRENT STOCK | CURRENT TRANSACTIONS DP-WISE) */}
            <div className="bg-white rounded-2xl border border-slate-200 p-1.5 shadow-sm flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setActiveMainTab('stock')}
                className={`flex-1 min-w-[200px] inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-xs sm:text-sm font-black transition active:scale-[0.99] cursor-pointer ${
                  activeMainTab === 'stock'
                    ? 'bg-gradient-to-r from-indigo-600 via-blue-600 to-cyan-600 text-white shadow-md'
                    : 'bg-slate-50 text-slate-700 hover:bg-indigo-50 hover:text-indigo-900'
                }`}
              >
                <Package size={16} />
                <span>Current Stock</span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-black ${
                    activeMainTab === 'stock'
                      ? 'bg-white/20 text-white'
                      : 'bg-indigo-100 text-indigo-800'
                  }`}
                >
                  {totalUniqueItems}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveMainTab('transactions')}
                className={`flex-1 min-w-[200px] inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-xs sm:text-sm font-black transition active:scale-[0.99] cursor-pointer ${
                  activeMainTab === 'transactions'
                    ? 'bg-gradient-to-r from-slate-900 via-indigo-900 to-violet-800 text-white shadow-md'
                    : 'bg-slate-50 text-slate-700 hover:bg-violet-50 hover:text-violet-900'
                }`}
              >
                <History size={16} />
                <span>Current Transactions (DP-Wise)</span>
                {txTabLoaded && (
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-black ${
                      activeMainTab === 'transactions'
                        ? 'bg-white/20 text-white'
                        : 'bg-violet-100 text-violet-800'
                    }`}
                  >
                    {filteredAndSortedTxns.length.toLocaleString()}
                  </span>
                )}
              </button>
            </div>

            {/* ============================================================== */}
            {/* TAB 1 CONTENT: CURRENT STOCK                                   */}
            {/* ============================================================== */}
            {activeMainTab === 'stock' && (
              <div className="space-y-5 animate-in fade-in duration-200">
                {/* Sporty KPI Cards */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                  <div className="bg-white rounded-2xl border border-slate-200 border-t-4 border-t-indigo-600 p-4 shadow-xs hover:shadow-md transition">
                    <p className="text-[10px] font-black text-slate-500 uppercase tracking-wider">
                      Total Stock Lines
                    </p>
                    <p className="text-2xl sm:text-3xl font-black text-indigo-700 mt-1 tabular-nums">
                      {totalUniqueItems.toLocaleString()}
                    </p>
                  </div>

                  <div className="bg-white rounded-2xl border border-emerald-200 border-t-4 border-t-emerald-500 p-4 shadow-xs hover:shadow-md transition">
                    <p className="text-[10px] font-black text-emerald-700 uppercase tracking-wider">
                      Total Available Units
                    </p>
                    <p className="text-2xl sm:text-3xl font-black text-emerald-600 mt-1 tabular-nums">
                      {totalUnits.toLocaleString()}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setLowStockOnly((v) => !v)}
                    className={`rounded-2xl border-2 border-t-4 p-4 text-left shadow-xs hover:shadow-md transition active:scale-[0.99] cursor-pointer ${
                      lowStockOnly
                        ? 'bg-gradient-to-br from-rose-600 to-red-600 text-white border-rose-700 border-t-rose-900'
                        : lowStockCount > 0
                        ? 'bg-rose-50/80 border-rose-200 border-t-rose-500 hover:border-rose-400'
                        : 'bg-white border-slate-200 border-t-slate-400'
                    }`}
                  >
                    <p
                      className={`text-[10px] font-black uppercase tracking-wider ${
                        lowStockOnly ? 'text-rose-100' : 'text-rose-600'
                      }`}
                    >
                      Low Stock (&lt; 10) {lowStockOnly ? '• Filtered' : ''}
                    </p>
                    <p
                      className={`text-2xl sm:text-3xl font-black mt-1 tabular-nums ${
                        lowStockOnly
                          ? 'text-white'
                          : lowStockCount > 0
                          ? 'text-rose-600'
                          : 'text-slate-400'
                      }`}
                    >
                      {lowStockCount.toLocaleString()}
                    </p>
                  </button>

                  <div className="bg-gradient-to-br from-slate-950 via-indigo-950 to-slate-900 text-white rounded-2xl border border-indigo-800 p-4 shadow-sm">
                    <p className="text-[10px] font-black text-indigo-300 uppercase tracking-wider">
                      Assigned Warehouses
                    </p>
                    <p className="text-2xl sm:text-3xl font-black text-cyan-300 mt-1 tabular-nums">
                      {warehouses.length}
                    </p>
                  </div>
                </div>

                {/* Filters + Tab 1 Active Export Toolbar */}
                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4">
                  <div className="flex flex-col xl:flex-row gap-3 justify-between items-stretch xl:items-center">
                    <div className="flex flex-col sm:flex-row flex-wrap gap-2.5 flex-1">
                      <div className="relative flex-1 min-w-[210px]">
                        <Search
                          size={15}
                          className="text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                        />
                        <input
                          type="text"
                          placeholder="Search Warehouse, Product Name, Code..."
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          className="w-full pl-10 pr-8 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900 outline-none focus:border-indigo-500 focus:bg-white transition"
                        />
                        {searchQuery && (
                          <button
                            type="button"
                            onClick={() => setSearchQuery('')}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                          >
                            <X size={14} />
                          </button>
                        )}
                      </div>

                      <select
                        value={selectedWh}
                        onChange={(e) => setSelectedWh(e.target.value)}
                        className="sm:w-64 px-3.5 py-2.5 bg-indigo-50/50 border-2 border-indigo-200 rounded-xl text-xs font-extrabold text-slate-900 outline-none focus:border-indigo-600 cursor-pointer"
                      >
                        {warehouses.length > 1 && (
                          <option value="">All Assigned Warehouses ({warehouses.length})</option>
                        )}
                        {warehouses.map((w) => (
                          <option key={w.id} value={w.id}>
                            {w.code ? `[${w.code}] ` : ''}
                            {w.name}
                          </option>
                        ))}
                      </select>

                      <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200 text-xs self-start">
                        {(['ALL', 'LPG', 'NFI'] as const).map((cat) => (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => setCategoryFilter(cat)}
                            className={`px-3 py-1.5 rounded-lg font-extrabold transition cursor-pointer ${
                              categoryFilter === cat
                                ? cat === 'LPG'
                                  ? 'bg-gradient-to-r from-orange-600 to-amber-500 text-white shadow-xs'
                                  : cat === 'NFI'
                                  ? 'bg-gradient-to-r from-emerald-600 to-teal-500 text-white shadow-xs'
                                  : 'bg-slate-900 text-white shadow-xs'
                                : 'text-slate-700 hover:bg-white'
                            }`}
                          >
                            {cat === 'ALL' ? 'All' : cat}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0 pt-2 xl:pt-0 border-t xl:border-t-0 border-slate-100">
                      <label
                        className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-extrabold cursor-pointer select-none transition ${
                          includeTxInExport
                            ? 'bg-indigo-50 border-indigo-400 text-indigo-950 shadow-2xs'
                            : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={includeTxInExport}
                          onChange={(e) => setIncludeTxInExport(e.target.checked)}
                          className="w-4 h-4 accent-indigo-600 rounded cursor-pointer"
                        />
                        <span>Include Last Transactions</span>
                      </label>

                      <button
                        type="button"
                        onClick={handleExportStockExcel}
                        disabled={filteredInventory.length === 0 || exportingKind !== null}
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:brightness-110 text-white text-xs font-black rounded-xl transition active:scale-95 shadow-sm disabled:opacity-40 whitespace-nowrap cursor-pointer"
                      >
                        {exportingKind === 'excel' ? (
                          <Loader2 size={14} className="animate-spin" />
                        ) : (
                          <FileSpreadsheet size={14} />
                        )}
                        <span>{exportingKind === 'excel' ? 'Exporting...' : 'Excel (Stock)'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleExportStockPDF}
                        disabled={filteredInventory.length === 0 || exportingKind !== null}
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 bg-gradient-to-r from-rose-600 to-red-600 hover:brightness-110 text-white text-xs font-black rounded-xl transition active:scale-95 shadow-sm disabled:opacity-40 whitespace-nowrap cursor-pointer"
                      >
                        {exportingKind === 'pdf' ? (
                          <Loader2 size={14} className="animate-spin" />
                        ) : (
                          <FileText size={14} />
                        )}
                        <span>{exportingKind === 'pdf' ? 'Exporting...' : 'PDF (Stock)'}</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Desktop Table (No Nested Vertical Scrollbar — Pure Page Scroll) */}
                <div className="hidden md:block bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-gradient-to-r from-slate-900 via-slate-800 to-indigo-950 text-white text-[11px] font-black uppercase tracking-wider">
                          <th className="py-3.5 px-3 text-center w-14">SL</th>
                          <th className="py-3.5 px-4 w-[24%]">Warehouse</th>
                          <th className="py-3.5 px-4 w-[26%]">Product Name</th>
                          <th className="py-3.5 px-3 text-center w-28">Code</th>
                          <th className="py-3.5 px-4 text-right w-40">Available Stock</th>
                          <th className="py-3.5 px-3 text-center w-36">Last Transactions</th>
                          <th className="py-3.5 px-4 text-right w-44">Last Updated (GMT+6)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200/75 bg-white">
                        {isLoading ? (
                          <tr>
                            <td colSpan={7} className="py-16 text-center">
                              <div className="inline-flex items-center gap-2 text-indigo-700 font-extrabold text-sm">
                                <Loader2 size={20} className="animate-spin" />
                                <span>Loading live warehouse stock...</span>
                              </div>
                            </td>
                          </tr>
                        ) : filteredInventory.length === 0 ? (
                          <tr>
                            <td
                              colSpan={7}
                              className="py-14 text-center text-sm text-slate-500 font-bold"
                            >
                              No stock available matching your current filters.
                            </td>
                          </tr>
                        ) : (
                          filteredInventory.map((item, idx) => {
                            const rowKey = `${item.warehouse_id}__${item.product_id}`;
                            const isExpanded = Boolean(expandedRowKeys[rowKey]);
                            const isLow = item.quantity < 10;

                            return (
                              <React.Fragment key={item.id}>
                                <tr
                                  className={`transition-colors group ${
                                    isExpanded
                                      ? 'bg-indigo-50/70'
                                      : isLow
                                      ? 'bg-rose-50/35 hover:bg-rose-50/70'
                                      : idx % 2 === 0
                                      ? 'bg-white hover:bg-indigo-50/35'
                                      : 'bg-slate-50/50 hover:bg-indigo-50/35'
                                  }`}
                                >
                                  <td className="py-3.5 px-3 text-center align-middle">
                                    <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-slate-100 text-slate-600 text-xs font-black">
                                      {idx + 1}
                                    </span>
                                  </td>

                                  <td className="py-3.5 px-4 align-middle">
                                    <div className="flex items-center gap-2.5">
                                      <span className="w-8 h-8 rounded-xl bg-indigo-50 border border-indigo-100 text-indigo-600 flex items-center justify-center shrink-0">
                                        <Building2 size={15} />
                                      </span>
                                      <div className="min-w-0">
                                        <p className="font-extrabold text-slate-900 text-sm leading-snug">
                                          {item.warehouses?.name || 'Unknown'}
                                        </p>
                                        {item.warehouses?.code && (
                                          <span className="inline-block text-[10px] font-mono font-bold text-indigo-700 bg-indigo-50 px-1.5 py-0.2 rounded mt-0.5">
                                            {item.warehouses.code}
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                  </td>

                                  <td className="py-3.5 px-4 align-middle">
                                    <p className="font-extrabold text-slate-900 text-sm group-hover:text-indigo-700 transition-colors leading-snug">
                                      {item.products?.name || 'Unknown'}
                                    </p>
                                  </td>

                                  <td className="py-3.5 px-3 text-center align-middle">
                                    <span className="inline-block font-mono text-xs font-extrabold text-slate-700 bg-slate-100 border border-slate-200 px-2.5 py-1 rounded-lg">
                                      {item.products?.code || '-'}
                                    </span>
                                  </td>

                                  <td className="py-3.5 px-4 text-right align-middle">
                                    <div className="flex flex-col items-end">
                                      <div className="flex items-baseline gap-1.5">
                                        <span
                                          className={`font-black text-2xl tabular-nums ${
                                            isLow ? 'text-rose-600' : 'text-emerald-600'
                                          }`}
                                        >
                                          {item.quantity.toLocaleString()}
                                        </span>
                                        <span className="text-[10px] font-black text-slate-500 uppercase">
                                          {item.products?.unit_type || 'pcs'}
                                        </span>
                                      </div>
                                      {isLow && (
                                        <span className="text-[9px] font-black bg-rose-100 text-rose-700 px-2 py-0.5 rounded-full border border-rose-200 mt-0.5 uppercase animate-pulse">
                                          Low Stock
                                        </span>
                                      )}
                                    </div>
                                  </td>

                                  <td className="py-3.5 px-3 text-center align-middle">
                                    <button
                                      type="button"
                                      onClick={() => handleToggleRowTransactions(item)}
                                      aria-label={
                                        isExpanded
                                          ? 'Hide Last Transactions'
                                          : 'Show Last Transactions'
                                      }
                                      title={
                                        isExpanded
                                          ? 'Collapse transactions'
                                          : 'Expand all IN / OUT / Transfer / Distribution transactions'
                                      }
                                      className={`w-9 h-9 rounded-xl inline-flex items-center justify-center font-black shadow-xs transition-all duration-200 active:scale-90 cursor-pointer ${
                                        isExpanded
                                          ? 'bg-gradient-to-br from-rose-600 to-orange-500 text-white shadow-md rotate-180'
                                          : 'bg-gradient-to-br from-indigo-600 to-cyan-600 hover:brightness-110 text-white hover:scale-105'
                                      }`}
                                    >
                                      {isExpanded ? (
                                        <Minus size={17} strokeWidth={3} />
                                      ) : (
                                        <Plus size={17} strokeWidth={3} />
                                      )}
                                    </button>
                                  </td>

                                  <td className="py-3.5 px-4 text-right align-middle whitespace-nowrap">
                                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 bg-slate-100/80 border border-slate-200/80 px-2.5 py-1 rounded-lg">
                                      <Clock size={12} className="text-slate-400" />
                                      <span>{formatGmt6DateTime(item.last_updated)}</span>
                                    </span>
                                  </td>
                                </tr>

                                {isExpanded && (
                                  <tr>
                                    <td colSpan={7} className="p-0">
                                      {renderFoldingTransactions(item)}
                                    </td>
                                  </tr>
                                )}
                              </React.Fragment>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Mobile Cards for Tab 1 */}
                <div className="md:hidden space-y-3">
                  {isLoading ? (
                    <div className="bg-white rounded-2xl p-10 text-center flex flex-col items-center gap-2 text-indigo-700 font-extrabold text-xs border border-slate-200">
                      <Loader2 size={22} className="animate-spin" />
                      <span>Loading live warehouse stock...</span>
                    </div>
                  ) : filteredInventory.length === 0 ? (
                    <div className="bg-white rounded-2xl p-10 text-center text-sm font-bold text-slate-500 border border-slate-200">
                      No stock available matching your filters.
                    </div>
                  ) : (
                    filteredInventory.map((item, idx) => {
                      const rowKey = `${item.warehouse_id}__${item.product_id}`;
                      const isExpanded = Boolean(expandedRowKeys[rowKey]);
                      const isLow = item.quantity < 10;

                      return (
                        <div
                          key={item.id}
                          className={`bg-white rounded-2xl border shadow-xs overflow-hidden ${
                            isLow ? 'border-rose-300' : 'border-slate-200'
                          }`}
                        >
                          <div className="p-4 space-y-3">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0 space-y-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="text-[10px] font-black bg-slate-900 text-white px-2 py-0.5 rounded-md">
                                    #{idx + 1}
                                  </span>
                                  <span className="text-[10px] font-mono font-bold bg-slate-100 border border-slate-200 text-slate-700 px-2 py-0.5 rounded-md">
                                    Code: {item.products?.code || '-'}
                                  </span>
                                  {isLow && (
                                    <span className="text-[9px] font-black bg-rose-100 text-rose-700 border border-rose-200 px-2 py-0.5 rounded-full uppercase">
                                      Low Stock
                                    </span>
                                  )}
                                </div>
                                <h3 className="font-black text-slate-900 text-sm leading-snug">
                                  {item.products?.name || 'Unknown'}
                                </h3>
                                <p className="text-xs font-bold text-indigo-700 flex items-center gap-1">
                                  <Building2 size={12} />
                                  <span>
                                    {item.warehouses?.name || 'Unknown'}
                                    {item.warehouses?.code ? ` (${item.warehouses.code})` : ''}
                                  </span>
                                </p>
                              </div>

                              <div className="text-right shrink-0">
                                <span
                                  className={`block font-black text-2xl tabular-nums leading-none ${
                                    isLow ? 'text-rose-600' : 'text-emerald-600'
                                  }`}
                                >
                                  {item.quantity.toLocaleString()}
                                </span>
                                <span className="text-[10px] font-bold text-slate-500 uppercase">
                                  {item.products?.unit_type || 'pcs'}
                                </span>
                              </div>
                            </div>

                            <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2">
                              <span className="text-[11px] font-semibold text-slate-500 inline-flex items-center gap-1">
                                <Clock size={11} />
                                {formatGmt6DateTime(item.last_updated)}
                              </span>

                              <button
                                type="button"
                                onClick={() => handleToggleRowTransactions(item)}
                                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-black shadow-xs transition active:scale-95 cursor-pointer ${
                                  isExpanded
                                    ? 'bg-gradient-to-r from-rose-600 to-orange-500 text-white'
                                    : 'bg-gradient-to-r from-indigo-600 to-cyan-600 text-white'
                                }`}
                              >
                                {isExpanded ? (
                                  <Minus size={13} strokeWidth={3} />
                                ) : (
                                  <Plus size={13} strokeWidth={3} />
                                )}
                                <span>{isExpanded ? 'Hide' : 'Transactions'}</span>
                              </button>
                            </div>
                          </div>

                          {isExpanded && renderFoldingTransactions(item)}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {/* ============================================================== */}
            {/* TAB 2 CONTENT: CURRENT TRANSACTIONS (DP-WISE DYNAMIC LEDGER)   */}
            {/* ============================================================== */}
            {activeMainTab === 'transactions' && (
              <div className="space-y-5 animate-in fade-in duration-200">
                {/* Tab 2 KPI Strip */}
                <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
                  <div className="bg-white rounded-2xl border border-slate-200 border-t-4 border-t-indigo-600 p-4 shadow-xs">
                    <p className="text-[10px] font-black text-slate-500 uppercase tracking-wider">
                      Total Transactions
                    </p>
                    <p className="text-2xl font-black text-indigo-700 mt-1 tabular-nums">
                      {txTabSummary.count.toLocaleString()}
                    </p>
                  </div>

                  <div className="bg-white rounded-2xl border border-emerald-200 border-t-4 border-t-emerald-500 p-4 shadow-xs">
                    <p className="text-[10px] font-black text-emerald-700 uppercase tracking-wider">
                      Total Stock IN (+)
                    </p>
                    <p className="text-2xl font-black text-emerald-600 mt-1 tabular-nums">
                      +{txTabSummary.totalIn.toLocaleString()}
                    </p>
                  </div>

                  <div className="bg-white rounded-2xl border border-rose-200 border-t-4 border-t-rose-500 p-4 shadow-xs">
                    <p className="text-[10px] font-black text-rose-700 uppercase tracking-wider">
                      Total Stock OUT (−)
                    </p>
                    <p className="text-2xl font-black text-rose-600 mt-1 tabular-nums">
                      −{txTabSummary.totalOut.toLocaleString()}
                    </p>
                  </div>

                  <div className="bg-white rounded-2xl border border-cyan-200 border-t-4 border-t-cyan-600 p-4 shadow-xs">
                    <p className="text-[10px] font-black text-cyan-800 uppercase tracking-wider">
                      Net Period Change
                    </p>
                    <p
                      className={`text-2xl font-black mt-1 tabular-nums ${
                        txTabSummary.net >= 0 ? 'text-emerald-600' : 'text-rose-600'
                      }`}
                    >
                      {txTabSummary.net > 0
                        ? `+${txTabSummary.net.toLocaleString()}`
                        : txTabSummary.net.toLocaleString()}
                    </p>
                  </div>

                  <div className="col-span-2 lg:col-span-1 bg-gradient-to-br from-slate-950 via-indigo-950 to-violet-950 text-white rounded-2xl border border-indigo-800 p-4 shadow-sm">
                    <p className="text-[10px] font-black text-indigo-300 uppercase tracking-wider">
                      Active DPs Shown
                    </p>
                    <p className="text-2xl font-black text-cyan-300 mt-1 tabular-nums">
                      {txTabSummary.dpCount}
                    </p>
                  </div>
                </div>

                {/* Tab 2 Dynamic Filter, Sort & Separate Export Controls */}
                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-4">
                  {/* Row 1: Date Range Pickers + Quick Date Presets + Load */}
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-[minmax(260px,1fr)_minmax(260px,1fr)_auto] gap-3.5 items-end">
                    <div className="min-w-0">
                      <SportyDatePicker
                        label="From Date (GMT+6)"
                        value={txFromDate}
                        onChange={(d) => {
                          setTxFromDate(d);
                          if (txToDate && d && d > txToDate) setTxToDate(d);
                        }}
                        allowClear
                        compact
                      />
                    </div>
                    <div className="min-w-0">
                      <SportyDatePicker
                        label="To Date (GMT+6)"
                        value={txToDate}
                        onChange={(d) => {
                          setTxToDate(d);
                          if (txFromDate && d && d < txFromDate) setTxFromDate(d);
                        }}
                        allowClear
                        compact
                        align="right"
                      />
                    </div>
                    <div className="md:col-span-2 xl:col-span-1 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => fetchAllTransactions(txFromDate, txToDate)}
                        disabled={txTabLoading}
                        className="flex-1 xl:flex-none h-[44px] inline-flex items-center justify-center gap-1.5 px-5 rounded-xl bg-gradient-to-r from-indigo-600 to-blue-600 hover:brightness-110 text-white text-xs font-black shadow-sm transition active:scale-95 disabled:opacity-45 cursor-pointer"
                      >
                        {txTabLoading ? (
                          <Loader2 size={14} className="animate-spin" />
                        ) : (
                          <RefreshCw size={14} />
                        )}
                        <span>{txTabLoading ? 'Loading...' : 'Load Date Range'}</span>
                      </button>
                    </div>
                  </div>

                  {/* Quick Date Presets */}
                  <div className="flex flex-wrap items-center gap-1.5 pb-3 border-b border-slate-100 text-[11px]">
                    <span className="text-[10px] font-black uppercase text-slate-400 mr-1">
                      Quick Period:
                    </span>
                    {todayGmt6 && (
                      <button
                        type="button"
                        onClick={() => {
                          setTxFromDate(todayGmt6);
                          setTxToDate(todayGmt6);
                          fetchAllTransactions(todayGmt6, todayGmt6);
                        }}
                        className={`px-2.5 py-1 rounded-xl font-extrabold border transition cursor-pointer ${
                          txFromDate === todayGmt6 && txToDate === todayGmt6
                            ? 'bg-indigo-600 text-white border-indigo-600'
                            : 'bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100'
                        }`}
                      >
                        Today
                      </button>
                    )}
                    {todayGmt6 && (
                      <button
                        type="button"
                        onClick={() => {
                          const d7 = subtractDaysIso(todayGmt6, 6);
                          setTxFromDate(d7);
                          setTxToDate(todayGmt6);
                          fetchAllTransactions(d7, todayGmt6);
                        }}
                        className="px-2.5 py-1 rounded-xl font-extrabold border bg-slate-50 text-slate-700 border-slate-200 hover:bg-indigo-50 hover:text-indigo-700 transition cursor-pointer"
                      >
                        Last 7 Days
                      </button>
                    )}
                    {monthStartGmt6 && todayGmt6 && (
                      <button
                        type="button"
                        onClick={() => {
                          setTxFromDate(monthStartGmt6);
                          setTxToDate(todayGmt6);
                          fetchAllTransactions(monthStartGmt6, todayGmt6);
                        }}
                        className={`px-2.5 py-1 rounded-xl font-extrabold border transition cursor-pointer ${
                          txFromDate === monthStartGmt6 && txToDate === todayGmt6
                            ? 'bg-indigo-600 text-white border-indigo-600'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-indigo-50 hover:text-indigo-700'
                        }`}
                      >
                        This Month
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setTxFromDate('');
                        setTxToDate('');
                        fetchAllTransactions('', '');
                      }}
                      className={`px-2.5 py-1 rounded-xl font-extrabold border transition cursor-pointer ${
                        !txFromDate && !txToDate
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-200'
                      }`}
                    >
                      All Dates
                    </button>
                  </div>

                  {/* Row 2: DP, Warehouse, Product Name, Code, Type & Sort Controls */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-2.5">
                    <div>
                      <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                        Distribution Point
                      </label>
                      <select
                        value={txDpFilter}
                        onChange={(e) => setTxDpFilter(e.target.value)}
                        className="w-full px-3 py-2 bg-indigo-50/40 border border-indigo-200 rounded-xl text-xs font-extrabold text-slate-900 outline-none focus:border-indigo-500 cursor-pointer"
                      >
                        <option value="ALL">All DPs ({dpFilterOptions.length})</option>
                        {dpFilterOptions.map((dp) => (
                          <option key={dp.id} value={dp.id}>
                            {dp.name} {dp.code ? `(${dp.code})` : ''}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                        Warehouse
                      </label>
                      <select
                        value={txWhFilter}
                        onChange={(e) => setTxWhFilter(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-extrabold text-slate-900 outline-none focus:border-indigo-500 cursor-pointer"
                      >
                        <option value="ALL">All Warehouses ({warehouses.length})</option>
                        {warehouses.map((w) => (
                          <option key={w.id} value={w.id}>
                            {w.code ? `[${w.code}] ` : ''}
                            {w.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                        Search Product / Ref / Remarks
                      </label>
                      <div className="relative">
                        <Search
                          size={13}
                          className="text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                        />
                        <input
                          type="text"
                          value={txProductSearch}
                          onChange={(e) => setTxProductSearch(e.target.value)}
                          placeholder="Product, party, ref..."
                          className="w-full pl-8 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                        Product Code
                      </label>
                      <input
                        type="text"
                        value={txCodeFilter}
                        onChange={(e) => setTxCodeFilter(e.target.value)}
                        placeholder="e.g. 1196, 2303"
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                      />
                    </div>

                    <div>
                      <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                        Transaction Type
                      </label>
                      <select
                        value={txTypeFilter}
                        onChange={(e) => setTxTypeFilter(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-extrabold text-slate-900 outline-none focus:border-indigo-500 cursor-pointer"
                      >
                        <option value="ALL">All Types</option>
                        <option value="IN">All IN (+)</option>
                        <option value="OUT">All OUT (−)</option>
                        <option value="entry">Stock Entry / Return</option>
                        <option value="distribution">Distribution Out</option>
                        <option value="transfer_in">Transfer In</option>
                        <option value="transfer_out">Transfer Out</option>
                        <option value="damage">Damage / Gap</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                        Sort By
                      </label>
                      <div className="relative">
                        <ArrowUpDown
                          size={12}
                          className="text-indigo-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                        />
                        <select
                          value={txSortBy}
                          onChange={(e) => setTxSortBy(e.target.value as TxSortOption)}
                          className="w-full pl-7 pr-2.5 py-2 bg-indigo-50/40 border border-indigo-200 rounded-xl text-xs font-extrabold text-indigo-950 outline-none focus:border-indigo-500 cursor-pointer"
                        >
                          <option value="latest">Latest Time First</option>
                          <option value="oldest">Oldest Time First</option>
                          <option value="qty_desc">Highest Qty First</option>
                          <option value="qty_asc">Lowest Qty First</option>
                          <option value="dp_asc">Distribution Point (A–Z)</option>
                          <option value="wh_asc">Warehouse (A–Z)</option>
                          <option value="product_asc">Product Name (A–Z)</option>
                          <option value="code_asc">Product Code (A–Z)</option>
                        </select>
                      </div>
                    </div>
                  </div>

                  {/* Row 3: View Mode Switcher + Reset + Tab 2 Separate Excel/PDF Download */}
                  <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200 text-xs">
                        <button
                          type="button"
                          onClick={() => setTxViewMode('dp_grouped')}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-extrabold transition cursor-pointer ${
                            txViewMode === 'dp_grouped'
                              ? 'bg-indigo-600 text-white shadow-xs'
                              : 'text-slate-700 hover:bg-white'
                          }`}
                        >
                          <LayoutList size={13} />
                          <span>DP-Wise Grouped</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setTxViewMode('flat_table')}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-extrabold transition cursor-pointer ${
                            txViewMode === 'flat_table'
                              ? 'bg-slate-900 text-white shadow-xs'
                              : 'text-slate-700 hover:bg-white'
                          }`}
                        >
                          <Table2 size={13} />
                          <span>Flat Ledger Table</span>
                        </button>
                      </div>

                      {hasTxActiveFilters && (
                        <button
                          type="button"
                          onClick={resetTxFilters}
                          className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-extrabold cursor-pointer"
                        >
                          <RotateCcw size={12} />
                          <span>Reset Filters</span>
                        </button>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={handleExportTxExcel}
                        disabled={filteredAndSortedTxns.length === 0 || exportingKind !== null}
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:brightness-110 text-white text-xs font-black rounded-xl transition active:scale-95 shadow-sm disabled:opacity-40 whitespace-nowrap cursor-pointer"
                      >
                        {exportingKind === 'excel' ? (
                          <Loader2 size={14} className="animate-spin" />
                        ) : (
                          <FileSpreadsheet size={14} />
                        )}
                        <span>
                          {exportingKind === 'excel' ? 'Exporting...' : 'Excel (Transactions)'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={handleExportTxPDF}
                        disabled={filteredAndSortedTxns.length === 0 || exportingKind !== null}
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 bg-gradient-to-r from-rose-600 to-red-600 hover:brightness-110 text-white text-xs font-black rounded-xl transition active:scale-95 shadow-sm disabled:opacity-40 whitespace-nowrap cursor-pointer"
                      >
                        {exportingKind === 'pdf' ? (
                          <Loader2 size={14} className="animate-spin" />
                        ) : (
                          <FileText size={14} />
                        )}
                        <span>
                          {exportingKind === 'pdf' ? 'Exporting...' : 'PDF (Transactions)'}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Tab 2 Main Content */}
                {txTabLoading ? (
                  <div className="bg-white rounded-2xl border border-slate-200 p-14 text-center flex flex-col items-center gap-2 text-indigo-700 font-extrabold text-sm">
                    <Loader2 size={26} className="animate-spin" />
                    <span>Loading DP-wise warehouse transactions...</span>
                  </div>
                ) : filteredAndSortedTxns.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center space-y-2">
                    <p className="text-3xl opacity-40">🧾</p>
                    <p className="text-sm font-black text-slate-700">
                      No transactions found matching your date range or filters.
                    </p>
                    <p className="text-xs text-slate-500">
                      Try clicking &ldquo;All Dates&rdquo; or resetting filters above.
                    </p>
                  </div>
                ) : txViewMode === 'dp_grouped' ? (
                  /* VIEW MODE A: DP-WISE GROUPED CARDS (10/page + 5 pages + Load More) */
                  <div className="space-y-4">
                    {dpGroupedTransactions.map((grp) => {
                      const isCollapsed = Boolean(collapsedDpGroups[grp.dpId]);
                      const grpPage = dpGroupPageByKey[grp.dpId] || 1;
                      const grpVisibleLimit =
                        dpGroupVisiblePagesByKey[grp.dpId] || INITIAL_VISIBLE_PAGES;
                      const grpTotalPages = Math.max(1, Math.ceil(grp.items.length / TX_PER_PAGE));
                      const safeGrpPage = Math.min(grpPage, grpTotalPages);
                      const grpStartIdx = (safeGrpPage - 1) * TX_PER_PAGE;
                      const grpPageRows = grp.items.slice(grpStartIdx, grpStartIdx + TX_PER_PAGE);
                      const grpNet = grp.totalIn - grp.totalOut;

                      const goToGrpPage = (p: number) => {
                        const clamped = Math.max(1, Math.min(grpTotalPages, p));
                        setDpGroupPageByKey((prev) => ({ ...prev, [grp.dpId]: clamped }));
                        if (clamped > grpVisibleLimit) {
                          setDpGroupVisiblePagesByKey((prev) => ({
                            ...prev,
                            [grp.dpId]: Math.ceil(clamped / 5) * 5,
                          }));
                        }
                      };

                      const loadMoreGrpPages = () => {
                        const nextLimit = Math.min(grpTotalPages, grpVisibleLimit + 5);
                        setDpGroupVisiblePagesByKey((prev) => ({ ...prev, [grp.dpId]: nextLimit }));
                        if (
                          safeGrpPage === Math.min(grpTotalPages, grpVisibleLimit) &&
                          safeGrpPage < nextLimit
                        ) {
                          setDpGroupPageByKey((prev) => ({
                            ...prev,
                            [grp.dpId]: safeGrpPage + 1,
                          }));
                        }
                      };

                      return (
                        <div
                          key={grp.dpId}
                          className="bg-white rounded-2xl border-2 border-indigo-200/80 shadow-sm overflow-hidden"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setCollapsedDpGroups((prev) => ({
                                ...prev,
                                [grp.dpId]: !prev[grp.dpId],
                              }))
                            }
                            className="w-full px-4 py-3.5 bg-gradient-to-r from-indigo-50 via-slate-50 to-cyan-50 border-b border-indigo-200/80 flex flex-wrap items-center justify-between gap-2 text-left cursor-pointer hover:brightness-98 transition"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white flex items-center justify-center shadow-xs shrink-0">
                                <MapPin size={15} />
                              </span>
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <h3 className="font-black text-slate-950 text-sm sm:text-base truncate">
                                    {grp.dpName}
                                  </h3>
                                  {grp.dpCode && (
                                    <span className="text-[10px] font-mono font-black px-2 py-0.5 rounded bg-white border border-indigo-200 text-indigo-700">
                                      {grp.dpCode}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 text-[11px] tabular-nums">
                              <span className="px-2.5 py-0.5 rounded-full bg-indigo-600 text-white font-black">
                                {grp.items.length} txns
                              </span>
                              <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-900 border border-emerald-200 font-extrabold">
                                +IN: {grp.totalIn.toLocaleString()}
                              </span>
                              <span className="px-2.5 py-0.5 rounded-full bg-rose-100 text-rose-900 border border-rose-200 font-extrabold">
                                −OUT: {grp.totalOut.toLocaleString()}
                              </span>
                              <span
                                className={`px-2.5 py-0.5 rounded-full border font-black ${
                                  grpNet >= 0
                                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                    : 'bg-rose-50 text-rose-800 border-rose-200'
                                }`}
                              >
                                Net: {grpNet > 0 ? `+${grpNet.toLocaleString()}` : grpNet.toLocaleString()}
                              </span>
                              <span className="ml-1 text-indigo-700">
                                {isCollapsed ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
                              </span>
                            </div>
                          </button>

                          {!isCollapsed && (
                            <div>
                              <div className="hidden md:block">
                                {renderTransactionRowsDesktop(grpPageRows, grpStartIdx, false)}
                              </div>
                              <div className="md:hidden">
                                {renderTransactionCardsMobile(grpPageRows, grpStartIdx, false)}
                              </div>
                              {grp.items.length > TX_PER_PAGE && (
                                <div className="px-4 py-3 bg-slate-50 border-t border-slate-200">
                                  {renderPaginationBar(
                                    grp.items.length,
                                    TX_PER_PAGE,
                                    safeGrpPage,
                                    grpVisibleLimit,
                                    goToGrpPage,
                                    loadMoreGrpPages
                                  )}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  /* VIEW MODE B: FLAT LEDGER TABLE (20/page + 5 pages + Load More) */
                  <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                    <div className="hidden md:block">
                      {renderTransactionRowsDesktop(flatPageRows, flatStartIdx, true)}
                    </div>
                    <div className="md:hidden">
                      {renderTransactionCardsMobile(flatPageRows, flatStartIdx, true)}
                    </div>
                    {filteredAndSortedTxns.length > FLAT_TX_PER_PAGE && (
                      <div className="px-4 py-3.5 bg-slate-50 border-t border-slate-200">
                        {renderPaginationBar(
                          filteredAndSortedTxns.length,
                          FLAT_TX_PER_PAGE,
                          safeFlatPage,
                          flatVisiblePages,
                          (p) => {
                            const clamped = Math.max(1, Math.min(flatTotalPages, p));
                            setFlatPage(clamped);
                            if (clamped > flatVisiblePages) {
                              setFlatVisiblePages(Math.ceil(clamped / 5) * 5);
                            }
                          },
                          () => {
                            const nextLimit = Math.min(flatTotalPages, flatVisiblePages + 5);
                            setFlatVisiblePages(nextLimit);
                            if (
                              safeFlatPage === Math.min(flatTotalPages, flatVisiblePages) &&
                              safeFlatPage < nextLimit
                            ) {
                              setFlatPage(safeFlatPage + 1);
                            }
                          }
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {/* ==================================================================== */}
      {/* CHECK MISMATCH & ADJUST PREVIEW + MASTER PASSWORD CONFIRMATION MODAL */}
      {/* ==================================================================== */}
      {mismatchModal && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-3 sm:p-4"
          onClick={() => !isAdjusting && setMismatchModal(null)}
        >
          <div
            className="bg-white w-full max-w-5xl rounded-3xl shadow-2xl overflow-hidden border border-slate-200 flex flex-col max-h-[90vh] animate-in zoom-in-95"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-gradient-to-r from-slate-950 via-indigo-950 to-orange-950 text-white flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-amber-500/20 border border-amber-400/50 text-amber-300 flex items-center justify-center shrink-0">
                  <Scale size={20} />
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-black">
                    Inventory vs Transaction Ledger Reconciliation
                  </h3>
                  <p className="text-[11px] text-indigo-200 font-semibold">
                    Scope: {selectedWhLabel} • Checked at {mismatchModal.checkedAt}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isAdjusting}
                onClick={() => setMismatchModal(null)}
                className="p-2 rounded-xl bg-white/15 hover:bg-white/25 text-white cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs shrink-0">
              <div className="bg-white rounded-xl border border-slate-200 px-3 py-2">
                <span className="block text-[10px] font-black uppercase text-slate-500">
                  WH × Product Checked
                </span>
                <span className="text-base font-black text-slate-900 tabular-nums">
                  {mismatchModal.checkedPairs.toLocaleString()}
                </span>
              </div>
              <div className="bg-white rounded-xl border border-slate-200 px-3 py-2">
                <span className="block text-[10px] font-black uppercase text-slate-500">
                  Transactions Scanned
                </span>
                <span className="text-base font-black text-indigo-700 tabular-nums">
                  {mismatchModal.txScanned.toLocaleString()}
                </span>
              </div>
              <div className="bg-white rounded-xl border border-slate-200 px-3 py-2">
                <span className="block text-[10px] font-black uppercase text-slate-500">
                  Mismatches Found
                </span>
                <span
                  className={`text-base font-black tabular-nums ${
                    mismatchModal.mismatches.length > 0 ? 'text-rose-600' : 'text-emerald-600'
                  }`}
                >
                  {mismatchModal.mismatches.length.toLocaleString()}
                </span>
              </div>
              <div className="bg-white rounded-xl border border-slate-200 px-3 py-2">
                <span className="block text-[10px] font-black uppercase text-slate-500">
                  Total Abs. Variance
                </span>
                <span className="text-base font-black text-amber-700 tabular-nums">
                  {mismatchModal.totalAbsDiff.toLocaleString()}
                </span>
              </div>
            </div>

            <div className="p-5 overflow-y-auto flex-1 space-y-4">
              {mismatchModal.mismatches.length === 0 ? (
                <div className="py-12 text-center space-y-3">
                  <div className="w-16 h-16 mx-auto rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center ring-8 ring-emerald-50">
                    <ShieldCheck size={34} />
                  </div>
                  <h4 className="text-lg font-black text-slate-900">
                    100% Matched — Zero Inventory Mismatch!
                  </h4>
                  <p className="text-xs font-semibold text-slate-500 max-w-md mx-auto">
                    Every item in the <code>inventory</code> database matches the exact balance
                    calculated from <code>inventory_transactions</code>. No adjustment is needed.
                  </p>
                </div>
              ) : (
                <>
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-xs font-bold text-amber-950 flex items-start gap-2">
                    <AlertTriangle size={16} className="text-amber-600 shrink-0 mt-0.5" />
                    <span>
                      Review every mismatched row below before confirming. Adjusting will set the{' '}
                      <code>inventory</code> quantity equal to the exact{' '}
                      <strong>Ledger Calculated Stock</strong> (same formula as Our Warehouse Stock
                      page).
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        if (allMismatchesSelected) {
                          setSelectedMismatchKeys(new Set());
                        } else {
                          setSelectedMismatchKeys(
                            new Set(mismatchModal.mismatches.map((m) => m.key))
                          );
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-indigo-100 text-slate-800 font-extrabold cursor-pointer"
                    >
                      {allMismatchesSelected ? (
                        <CheckSquare size={14} className="text-indigo-600" />
                      ) : (
                        <Square size={14} className="text-slate-400" />
                      )}
                      <span>
                        Selected for Adjustment: {selectedMismatchKeys.size} /{' '}
                        {mismatchModal.mismatches.length}
                      </span>
                    </button>
                  </div>

                  <div className="border border-slate-200 rounded-2xl overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs min-w-[760px]">
                      <thead className="bg-slate-900 text-white text-[10px] uppercase tracking-wider">
                        <tr>
                          <th className="py-2.5 px-3 text-center w-10">✓</th>
                          <th className="py-2.5 px-3">Warehouse</th>
                          <th className="py-2.5 px-3">Product &amp; Code</th>
                          <th className="py-2.5 px-3 text-center">Fix Action</th>
                          <th className="py-2.5 px-3 text-right">Current Inventory</th>
                          <th className="py-2.5 px-3 text-right">Ledger Stock (True)</th>
                          <th className="py-2.5 px-3 text-right">Adjustment Diff</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {mismatchModal.mismatches.map((m) => {
                          const checked = selectedMismatchKeys.has(m.key);
                          return (
                            <tr
                              key={m.key}
                              onClick={() =>
                                setSelectedMismatchKeys((prev) => {
                                  const next = new Set(prev);
                                  if (next.has(m.key)) next.delete(m.key);
                                  else next.add(m.key);
                                  return next;
                                })
                              }
                              className={`cursor-pointer transition ${
                                checked
                                  ? 'bg-indigo-50/40 hover:bg-indigo-50/70'
                                  : 'opacity-50 hover:bg-slate-50'
                              }`}
                            >
                              <td className="py-2.5 px-3 text-center">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  readOnly
                                  className="w-4 h-4 accent-indigo-600 pointer-events-none"
                                />
                              </td>
                              <td className="py-2.5 px-3">
                                <span className="font-extrabold text-slate-900 block">
                                  {m.warehouse_name}
                                </span>
                                {m.warehouse_code && (
                                  <span className="text-[10px] font-mono text-slate-500">
                                    {m.warehouse_code}
                                  </span>
                                )}
                              </td>
                              <td className="py-2.5 px-3">
                                <span className="font-extrabold text-slate-900 block">
                                  {m.product_name}
                                </span>
                                <span className="text-[10px] font-mono text-slate-500">
                                  Code: {m.product_code || '-'} • {m.tx_count} txns (+
                                  {m.in_total.toLocaleString()} / −{m.out_total.toLocaleString()})
                                </span>
                              </td>
                              <td className="py-2.5 px-3 text-center">
                                <span
                                  className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-black uppercase border ${
                                    m.action_type === 'insert'
                                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                      : m.action_type === 'dedupe'
                                      ? 'bg-purple-50 text-purple-800 border-purple-200'
                                      : m.action_type === 'zero_out'
                                      ? 'bg-slate-100 text-slate-700 border-slate-300'
                                      : 'bg-amber-50 text-amber-900 border-amber-300'
                                  }`}
                                >
                                  {m.action_type === 'insert'
                                    ? 'Insert Missing'
                                    : m.action_type === 'dedupe'
                                    ? `Dedupe (${m.duplicate_row_count})`
                                    : m.action_type === 'zero_out'
                                    ? 'Set to 0'
                                    : 'Update Qty'}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 text-right font-bold text-slate-600 tabular-nums">
                                {m.inventory_qty.toLocaleString()}
                              </td>
                              <td className="py-2.5 px-3 text-right font-black text-emerald-700 tabular-nums">
                                {m.ledger_qty.toLocaleString()}
                              </td>
                              <td
                                className={`py-2.5 px-3 text-right font-black tabular-nums ${
                                  m.difference > 0
                                    ? 'text-emerald-600'
                                    : m.difference < 0
                                    ? 'text-rose-600'
                                    : 'text-slate-500'
                                }`}
                              >
                                {m.difference > 0
                                  ? `+${m.difference.toLocaleString()}`
                                  : m.difference.toLocaleString()}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>

            <div className="px-5 py-4 bg-slate-50 border-t border-slate-200 shrink-0">
              {mismatchModal.mismatches.length === 0 ? (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setMismatchModal(null)}
                    className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black cursor-pointer"
                  >
                    Great, Close
                  </button>
                </div>
              ) : (
                <form onSubmit={handleConfirmAdjustMismatch} className="space-y-3">
                  {adjustError && (
                    <div className="px-3.5 py-2 rounded-xl bg-rose-100 border border-rose-300 text-rose-900 text-xs font-extrabold">
                      ⚠️ {adjustError}
                    </div>
                  )}

                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
                    <div className="relative flex-1 max-w-md">
                      <KeyRound
                        size={14}
                        className="text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                      />
                      <input
                        type="password"
                        required
                        value={adjustMasterPwd}
                        onChange={(e) => {
                          setAdjustMasterPwd(e.target.value);
                          setAdjustError('');
                        }}
                        placeholder="Enter Common Master Password to Confirm..."
                        className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-white border-2 border-slate-300 focus:border-indigo-500 text-xs font-black text-slate-900 outline-none"
                      />
                    </div>

                    <div className="flex items-center gap-2 justify-end">
                      <button
                        type="button"
                        disabled={isAdjusting}
                        onClick={() => setMismatchModal(null)}
                        className="px-4 py-2.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={
                          isAdjusting ||
                          selectedMismatchKeys.size === 0 ||
                          !adjustMasterPwd.trim()
                        }
                        className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:brightness-110 text-white text-xs font-black shadow-md disabled:opacity-45 cursor-pointer"
                      >
                        {isAdjusting ? (
                          <Loader2 size={14} className="animate-spin" />
                        ) : (
                          <Package size={14} />
                        )}
                        <span>
                          {isAdjusting
                            ? 'Adjusting Database...'
                            : `Final Confirm & Adjust (${selectedMismatchKeys.size})`}
                        </span>
                      </button>
                    </div>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}

      {/* BIG GREEN TICK SUCCESS POPUP */}
      {successPopup && (
        <div
          className="fixed inset-0 z-[130] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4"
          onClick={() => setSuccessPopup(null)}
        >
          <div
            className="bg-white w-full max-w-md rounded-3xl shadow-2xl overflow-hidden border border-emerald-200 animate-in zoom-in-95"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="pt-7 pb-5 px-6 bg-gradient-to-b from-emerald-50 to-white flex flex-col items-center text-center">
              <div className="w-20 h-20 rounded-full bg-emerald-100 flex items-center justify-center ring-8 ring-emerald-50 shadow-inner mb-4">
                <div className="w-14 h-14 rounded-full bg-emerald-600 text-white flex items-center justify-center shadow-lg">
                  <svg
                    className="w-9 h-9"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={3}
                    viewBox="0 0 24 24"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                  </svg>
                </div>
              </div>
              <h3 className="text-xl font-black text-slate-900">{successPopup.title}</h3>
              <p className="text-xs font-semibold text-slate-600 mt-1.5 leading-relaxed">
                {successPopup.subtitle}
              </p>
            </div>
            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setSuccessPopup(null)}
                className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-sm shadow-md cursor-pointer"
              >
                OK, Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}