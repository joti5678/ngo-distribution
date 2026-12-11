'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import SportyDatePicker from '@/app/components/SportyDatePicker';
import TransactionExportModal, {
  GranularTxSubType,
  StockTransactionItem,
  TxHistoryViewTab,
} from './components/TransactionExportModal';
import {
  PaginationBar,
  TransactionTableView,
  formatGmt6DateTime,
} from './components/TransactionTableView';
import CurrentStockTab, { StockRow, WarehouseLite } from './components/CurrentStockTab';
import {
  GreenTickSuccessModal,
  MismatchModalData,
  MismatchPasswordGateModal,
  MismatchPreviewAdjustModal,
  MismatchPreviewItem,
} from './components/MismatchReconcileModals';
import {
  ArrowLeft,
  ArrowUpDown,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  FileSpreadsheet,
  FileText,
  History,
  Layers,
  Loader2,
  Lock,
  MapPin,
  Package,
  RefreshCw,
  RotateCcw,
  Scale,
  Search,
  Table2,
  Tag,
  Warehouse,
  XCircle,
} from 'lucide-react';

interface DpLite {
  id: string;
  name: string;
  code: string | null;
  lpg_warehouse_id?: string | null;
  nfi_warehouse_id?: string | null;
  sort_order?: number;
}

interface ManifestTypeLite {
  id: string;
  name: string;
  sort_order?: number;
}

type TxSortOption =
  | 'latest'
  | 'oldest'
  | 'qty_desc'
  | 'qty_asc'
  | 'dp_asc'
  | 'wh_asc'
  | 'manifest_type_asc'
  | 'manifest_asc'
  | 'product_asc'
  | 'code_asc'
  | 'type_asc';

const TX_PER_PAGE = 10;
const FLAT_TX_PER_PAGE = 20;
const INITIAL_VISIBLE_PAGES = 5;

const SUB_TYPE_OPTIONS: { value: 'ALL' | GranularTxSubType; label: string }[] = [
  { value: 'ALL', label: 'All Detailed Types' },
  { value: 'entry_partner', label: 'Entry: Donor / Partner' },
  { value: 'entry_contingency', label: 'Entry: Contingency Stock' },
  { value: 'entry_bulk', label: 'Entry: Initial Bulk Entry' },
  { value: 'entry_return', label: 'Entry: Stock Return / Restore' },
  { value: 'entry_direct', label: 'Entry: Direct Stock IN' },
  { value: 'transfer_in_camp', label: 'Transfer In (From Camp)' },
  { value: 'transfer_out_camp', label: 'Transfer Out (To Camp)' },
  { value: 'transfer_out_partner', label: 'Transfer Out (Issued to Partner)' },
  { value: 'transfer_out_contingency', label: 'Transfer Out (Contingency)' },
  { value: 'distribution', label: 'Distribution Out' },
  { value: 'damage_gap', label: 'Shortage / Damage / Gap' },
  { value: 'other_out', label: 'Warehouse Out / Issue' },
];

function getGmt6NowString(): string {
  return formatGmt6DateTime(new Date().toISOString()) + ' (GMT+6)';
}

function formatIsoDateLabel(iso?: string | null): string {
  if (!iso) return '-';
  const clean = String(iso).split('T')[0];
  const [y, m, d] = clean.split('-').map(Number);
  if (!y || !m || !d) return clean;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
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
    // HttpOnly cookie handles auth automatically
  }
  return headers;
}

export default function WarehouseStockAndHistoryPage() {
  // 1st Tab: Transaction History (DEFAULT) | 2nd Tab: Current Stock Overview
  const [activeMainTab, setActiveMainTab] = useState<'transactions' | 'stock'>('transactions');

  // Shared Master Data
  const [inventory, setInventory] = useState<StockRow[]>([]);
  const [liveInventory, setLiveInventory] = useState<StockRow[]>([]);
  const [warehouses, setWarehouses] = useState<WarehouseLite[]>([]);
  const [distributionPoints, setDistributionPoints] = useState<DpLite[]>([]);
  const [manifestTypesList, setManifestTypesList] = useState<ManifestTypeLite[]>([]);
  const [todayGmt6, setTodayGmt6] = useState<string>('');
  const [monthStartGmt6, setMonthStartGmt6] = useState<string>('');
  const [noWhAssigned, setNoWhAssigned] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string>('');

  // Tab 2 Date & Warehouse States (lifted for Header + Mismatch Scope)
  const [stockDate, setStockDate] = useState<string>('');
  const [isHistoricalStock, setIsHistoricalStock] = useState<boolean>(false);
  const [selectedWh, setSelectedWh] = useState<string>('');
  const [stockCacheResetToken, setStockCacheResetToken] = useState<number>(0);

  // TAB 1: TRANSACTION HISTORY HUB (6 ARRANGEMENT SUB-TABS)
  const [txViewTab, setTxViewTab] = useState<TxHistoryViewTab>('general');
  const [allTxns, setAllTxns] = useState<StockTransactionItem[]>([]);
  const [txTabLoaded, setTxTabLoaded] = useState<boolean>(false);
  const [txTabLoading, setTxTabLoading] = useState<boolean>(false);

  const [txFromDate, setTxFromDate] = useState<string>('');
  const [txToDate, setTxToDate] = useState<string>('');
  const [txDpFilter, setTxDpFilter] = useState<string>('ALL');
  const [txWhFilter, setTxWhFilter] = useState<string>('ALL');
  const [txManifestTypeFilter, setTxManifestTypeFilter] = useState<string>('ALL');
  const [txManifestFilter, setTxManifestFilter] = useState<string>('ALL');
  const [txSelectedProducts, setTxSelectedProducts] = useState<string[]>([]);
  const [txProductDropdownOpen, setTxProductDropdownOpen] = useState<boolean>(false);
  const [txProductDropdownSearch, setTxProductDropdownSearch] = useState<string>('');
  const txProductDropdownRef = useRef<HTMLDivElement>(null);

  const [txGlobalSearch, setTxGlobalSearch] = useState<string>('');
  const [txCodeFilter, setTxCodeFilter] = useState<string>('');
  const [txDirectionFilter, setTxDirectionFilter] = useState<'ALL' | 'IN' | 'OUT'>('ALL');
  const [txSubTypeFilter, setTxSubTypeFilter] = useState<'ALL' | GranularTxSubType>('ALL');
  const [txSortBy, setTxSortBy] = useState<TxSortOption>('latest');

  const [exportModalOpen, setExportModalOpen] = useState<boolean>(false);
  const [exportModalFormat, setExportModalFormat] = useState<'excel' | 'pdf'>('excel');

  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [groupPageByKey, setGroupPageByKey] = useState<Record<string, number>>({});
  const [groupVisiblePagesByKey, setGroupVisiblePagesByKey] = useState<Record<string, number>>({});
  const [flatPage, setFlatPage] = useState<number>(1);
  const [flatVisiblePages, setFlatVisiblePages] = useState<number>(INITIAL_VISIBLE_PAGES);

  // MASTER-PASSWORD-LOCKED CHECK MISMATCH & ADJUST STATES
  const [mismatchAuthOpen, setMismatchAuthOpen] = useState<boolean>(false);
  const [mismatchAuthPwd, setMismatchAuthPwd] = useState<string>('');
  const [mismatchAuthErr, setMismatchAuthErr] = useState<string>('');
  const [checkingMismatch, setCheckingMismatch] = useState<boolean>(false);
  const [mismatchModal, setMismatchModal] = useState<MismatchModalData | null>(null);
  const [selectedMismatchKeys, setSelectedMismatchKeys] = useState<Set<string>>(new Set());
  const [adjustMasterPwd, setAdjustMasterPwd] = useState<string>('');
  const [adjustError, setAdjustError] = useState<string>('');
  const [isAdjusting, setIsAdjusting] = useState<boolean>(false);

  // Toast & Success Popup
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [successPopup, setSuccessPopup] = useState<{ title: string; subtitle: string } | null>(
    null
  );

  const showNotice = useCallback((type: 'ok' | 'err', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 5000);
  }, []);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        txProductDropdownRef.current &&
        !txProductDropdownRef.current.contains(e.target as Node)
      ) {
        setTxProductDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // =========================================================================
  // FETCH STOCK (TODAY LIVE OR ANY HISTORICAL DATE) & TRANSACTIONS
  // =========================================================================
  const fetchStockData = useCallback(
    async (dateOverride?: string) => {
      setIsLoading(true);
      setErrorMsg('');
      try {
        const headers = buildAuthHeaders();
        const targetDate = dateOverride !== undefined ? dateOverride : stockDate;
        const url = targetDate
          ? `/api/warehouse/stock?stockDate=${encodeURIComponent(targetDate)}`
          : '/api/warehouse/stock';

        const res = await fetch(url, { headers, cache: 'no-store' });
        if (res.status === 401) {
          window.location.replace('/login');
          return;
        }
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to load stock overview.');

        const allowedWhs: WarehouseLite[] = data.warehouses || [];
        const rows: StockRow[] = data.inventory || [];
        const isHist = Boolean(data.is_historical);

        setWarehouses(allowedWhs);
        setDistributionPoints(data.distribution_points || []);
        setManifestTypesList(data.manifest_types || []);
        setInventory(rows);
        if (!isHist) setLiveInventory(rows);
        setIsHistoricalStock(isHist);
        setNoWhAssigned(Boolean(data.no_wh_assigned));

        if (data.today_gmt6) {
          setTodayGmt6(data.today_gmt6);
          setTxToDate((prev) => prev || data.today_gmt6);
        }
        if (data.stock_date) {
          setStockDate(data.stock_date);
        } else if (data.today_gmt6) {
          setStockDate((prev) => prev || data.today_gmt6);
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
    },
    [stockDate]
  );

  const handleStockDateChange = (nextDate: string) => {
    const chosen = nextDate || todayGmt6;
    setStockDate(chosen);
    setStockCacheResetToken((n) => n + 1);
    fetchStockData(chosen);
  };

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
        setGroupPageByKey({});
        setGroupVisiblePagesByKey({});
      } catch (err: any) {
        showNotice('err', err?.message || 'Unable to load transactions.');
      } finally {
        setTxTabLoading(false);
      }
    },
    [txFromDate, txToDate, showNotice]
  );

  useEffect(() => {
    fetchStockData('');
  }, []);

  useEffect(() => {
    if (!isLoading && !noWhAssigned && !txTabLoaded && !txTabLoading) {
      fetchAllTransactions(txFromDate || monthStartGmt6, txToDate || todayGmt6);
    }
  }, [
    isLoading,
    noWhAssigned,
    txTabLoaded,
    txTabLoading,
    txFromDate,
    txToDate,
    monthStartGmt6,
    todayGmt6,
    fetchAllTransactions,
  ]);

  useEffect(() => {
    setFlatPage(1);
    setFlatVisiblePages(INITIAL_VISIBLE_PAGES);
    setGroupPageByKey({});
    setGroupVisiblePagesByKey({});
  }, [
    txViewTab,
    txDpFilter,
    txWhFilter,
    txManifestTypeFilter,
    txManifestFilter,
    txSelectedProducts,
    txGlobalSearch,
    txCodeFilter,
    txDirectionFilter,
    txSubTypeFilter,
    txSortBy,
  ]);

  // =========================================================================
  // TAB 1 DERIVED OPTIONS, FILTERING, SORTING & 6 VIEW GROUPINGS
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
    return Array.from(map.values()).sort((a, b) =>
      a.sort !== b.sort ? a.sort - b.sort : a.name.localeCompare(b.name)
    );
  }, [distributionPoints, allTxns]);

  const manifestTypeOptions = useMemo(() => {
    const set = new Set<string>();
    manifestTypesList.forEach((mt) => mt.name && set.add(mt.name));
    allTxns.forEach((tx) => tx.manifest_type && set.add(tx.manifest_type));
    return Array.from(set).sort((a, b) => {
      if (a === 'Warehouse Ops') return 1;
      if (b === 'Warehouse Ops') return -1;
      return a.localeCompare(b);
    });
  }, [manifestTypesList, allTxns]);

  const manifestFilterOptions = useMemo(() => {
    const set = new Set<string>();
    allTxns.forEach((tx) => {
      if (txDpFilter !== 'ALL' && tx.dp_id !== txDpFilter) return;
      if (txManifestTypeFilter !== 'ALL' && tx.manifest_type !== txManifestTypeFilter) return;
      if (tx.manifest_title) set.add(tx.manifest_title);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [allTxns, txDpFilter, txManifestTypeFilter]);

  const uniqueProductOptions = useMemo(() => {
    const map = new Map<string, { name: string; code: string | null }>();
    allTxns.forEach((tx) => {
      if (tx.product_name && !map.has(tx.product_name)) {
        map.set(tx.product_name, { name: tx.product_name, code: tx.product_code });
      }
    });
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [allTxns]);

  const filteredAndSortedTxns = useMemo(() => {
    const q = txGlobalSearch.trim().toLowerCase();
    const codeTokens = txCodeFilter
      .toLowerCase()
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const filtered = allTxns.filter((tx) => {
      if (txDpFilter !== 'ALL' && tx.dp_id !== txDpFilter) return false;
      if (txWhFilter !== 'ALL' && tx.warehouse_id !== txWhFilter) return false;
      if (txManifestTypeFilter !== 'ALL' && tx.manifest_type !== txManifestTypeFilter) return false;
      if (txManifestFilter !== 'ALL' && tx.manifest_title !== txManifestFilter) return false;
      if (txSelectedProducts.length > 0 && !txSelectedProducts.includes(tx.product_name)) {
        return false;
      }
      if (txDirectionFilter !== 'ALL' && tx.direction !== txDirectionFilter) return false;
      if (txSubTypeFilter !== 'ALL' && tx.sub_type !== txSubTypeFilter) return false;

      if (codeTokens.length > 0) {
        const pCode = String(tx.product_code || '').toLowerCase();
        if (!codeTokens.some((tok) => pCode.includes(tok))) return false;
      }

      if (q) {
        const hit =
          tx.product_name.toLowerCase().includes(q) ||
          String(tx.product_code || '').toLowerCase().includes(q) ||
          tx.warehouse_name.toLowerCase().includes(q) ||
          tx.dp_name.toLowerCase().includes(q) ||
          tx.manifest_title.toLowerCase().includes(q) ||
          tx.manifest_type.toLowerCase().includes(q) ||
          tx.display_type.toLowerCase().includes(q) ||
          tx.from_location.toLowerCase().includes(q) ||
          tx.to_location.toLowerCase().includes(q) ||
          String(tx.partner_name || '').toLowerCase().includes(q) ||
          tx.reference_no.toLowerCase().includes(q) ||
          tx.remarks.toLowerCase().includes(q) ||
          tx.operator.toLowerCase().includes(q);
        if (!hit) return false;
      }

      return true;
    });

    return [...filtered].sort((a, b) => {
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
      if (txSortBy === 'manifest_type_asc') {
        const c = a.manifest_type.localeCompare(b.manifest_type);
        if (c !== 0) return c;
        const d = a.dp_name.localeCompare(b.dp_name);
        if (d !== 0) return d;
        const m = a.manifest_title.localeCompare(b.manifest_title);
        return m !== 0 ? m : String(b.created_at).localeCompare(String(a.created_at));
      }
      if (txSortBy === 'manifest_asc') {
        const c = a.manifest_title.localeCompare(b.manifest_title);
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
      if (txSortBy === 'type_asc') {
        const c = a.display_type.localeCompare(b.display_type);
        return c !== 0 ? c : String(b.created_at).localeCompare(String(a.created_at));
      }
      return 0;
    });
  }, [
    allTxns,
    txDpFilter,
    txWhFilter,
    txManifestTypeFilter,
    txManifestFilter,
    txSelectedProducts,
    txDirectionFilter,
    txSubTypeFilter,
    txCodeFilter,
    txGlobalSearch,
    txSortBy,
  ]);

  const scopedLiveStockUnits = useMemo(() => {
    const codeTokens = txCodeFilter
      .toLowerCase()
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    let allowedDpWhIds: Set<string> | null = null;
    if (txDpFilter !== 'ALL') {
      const dpObj = distributionPoints.find((d) => d.id === txDpFilter);
      if (dpObj) {
        allowedDpWhIds = new Set<string>();
        if (dpObj.lpg_warehouse_id) allowedDpWhIds.add(String(dpObj.lpg_warehouse_id));
        if (dpObj.nfi_warehouse_id) allowedDpWhIds.add(String(dpObj.nfi_warehouse_id));
      }
    }

    return liveInventory.reduce((sum, row) => {
      if (txWhFilter !== 'ALL' && row.warehouse_id !== txWhFilter) return sum;
      if (allowedDpWhIds && allowedDpWhIds.size > 0 && !allowedDpWhIds.has(row.warehouse_id)) {
        return sum;
      }
      const pName = row.products?.name || '';
      const pCode = String(row.products?.code || '').toLowerCase();
      if (txSelectedProducts.length > 0 && !txSelectedProducts.includes(pName)) return sum;
      if (codeTokens.length > 0 && !codeTokens.some((tok) => pCode.includes(tok))) return sum;
      return sum + (Number(row.quantity) || 0);
    }, 0);
  }, [liveInventory, txWhFilter, txDpFilter, distributionPoints, txSelectedProducts, txCodeFilter]);

  const txTabSummary = useMemo(() => {
    let totalIn = 0;
    let totalOut = 0;
    const prodSet = new Set<string>();
    for (const tx of filteredAndSortedTxns) {
      prodSet.add(tx.product_id);
      if (tx.direction === 'IN') totalIn += tx.quantity;
      else totalOut += tx.quantity;
    }
    return {
      count: filteredAndSortedTxns.length,
      totalIn,
      totalOut,
      net: totalIn - totalOut,
      prodCount: prodSet.size,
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
    return Array.from(map.values()).sort((a, b) =>
      a.dpSort !== b.dpSort ? a.dpSort - b.dpSort : a.dpName.localeCompare(b.dpName)
    );
  }, [filteredAndSortedTxns]);

  const whGroupedTransactions = useMemo(() => {
    const map = new Map<
      string,
      {
        whId: string;
        whName: string;
        whCode: string | null;
        totalIn: number;
        totalOut: number;
        items: StockTransactionItem[];
      }
    >();
    for (const tx of filteredAndSortedTxns) {
      let grp = map.get(tx.warehouse_id);
      if (!grp) {
        grp = {
          whId: tx.warehouse_id,
          whName: tx.warehouse_name,
          whCode: tx.warehouse_code,
          totalIn: 0,
          totalOut: 0,
          items: [],
        };
        map.set(tx.warehouse_id, grp);
      }
      grp.items.push(tx);
      if (tx.direction === 'IN') grp.totalIn += tx.quantity;
      else grp.totalOut += tx.quantity;
    }
    return Array.from(map.values()).sort((a, b) => {
      const codeCmp = String(a.whCode || '').localeCompare(String(b.whCode || ''), undefined, {
        numeric: true,
      });
      return codeCmp !== 0 ? codeCmp : a.whName.localeCompare(b.whName);
    });
  }, [filteredAndSortedTxns]);

  const productGroupedTransactions = useMemo(() => {
    const map = new Map<
      string,
      {
        productId: string;
        productName: string;
        productCode: string | null;
        productType: string | null;
        unitType: string | null;
        totalIn: number;
        totalOut: number;
        items: StockTransactionItem[];
      }
    >();
    for (const tx of filteredAndSortedTxns) {
      let grp = map.get(tx.product_id);
      if (!grp) {
        grp = {
          productId: tx.product_id,
          productName: tx.product_name,
          productCode: tx.product_code,
          productType: tx.product_type,
          unitType: tx.unit_type,
          totalIn: 0,
          totalOut: 0,
          items: [],
        };
        map.set(tx.product_id, grp);
      }
      grp.items.push(tx);
      if (tx.direction === 'IN') grp.totalIn += tx.quantity;
      else grp.totalOut += tx.quantity;
    }
    return Array.from(map.values()).sort((a, b) => {
      const c = String(a.productCode || '').localeCompare(String(b.product_code || ''), undefined, {
        numeric: true,
      });
      return c !== 0 ? c : a.productName.localeCompare(b.productName);
    });
  }, [filteredAndSortedTxns]);

  const dpManifestGrouped = useMemo(() => {
    return dpGroupedTransactions.map((dpGrp) => {
      const mMap = new Map<
        string,
        {
          mKey: string;
          manifestId: string | null;
          manifestTitle: string;
          manifestType: string;
          totalIn: number;
          totalOut: number;
          items: StockTransactionItem[];
        }
      >();
      for (const tx of dpGrp.items) {
        const mKey = `${dpGrp.dpId}__${tx.manifest_id || tx.manifest_title}`;
        let mGrp = mMap.get(mKey);
        if (!mGrp) {
          mGrp = {
            mKey,
            manifestId: tx.manifest_id,
            manifestTitle: tx.manifest_title,
            manifestType: tx.manifest_type,
            totalIn: 0,
            totalOut: 0,
            items: [],
          };
          mMap.set(mKey, mGrp);
        }
        mGrp.items.push(tx);
        if (tx.direction === 'IN') mGrp.totalIn += tx.quantity;
        else mGrp.totalOut += tx.quantity;
      }
      const manifests = Array.from(mMap.values()).sort((a, b) => {
        const aOps = a.manifestId ? 0 : 1;
        const bOps = b.manifestId ? 0 : 1;
        if (aOps !== bOps) return aOps - bOps;
        const tCmp = a.manifestType.localeCompare(b.manifestType);
        return tCmp !== 0 ? tCmp : a.manifestTitle.localeCompare(b.manifestTitle);
      });
      return { ...dpGrp, manifests };
    });
  }, [dpGroupedTransactions]);

  const manifestTypeFlatRows = useMemo(() => {
    if (txSortBy !== 'latest') return filteredAndSortedTxns;
    return [...filteredAndSortedTxns].sort((a, b) => {
      const aOps = a.manifest_type === 'Warehouse Ops' ? 1 : 0;
      const bOps = b.manifest_type === 'Warehouse Ops' ? 1 : 0;
      if (aOps !== bOps) return aOps - bOps;
      const tCmp = a.manifest_type.localeCompare(b.manifest_type);
      if (tCmp !== 0) return tCmp;
      if (a.dp_sort_order !== b.dp_sort_order) return a.dp_sort_order - b.dp_sort_order;
      const dCmp = a.dp_name.localeCompare(b.dp_name);
      if (dCmp !== 0) return dCmp;
      const mCmp = a.manifest_title.localeCompare(b.manifest_title);
      if (mCmp !== 0) return mCmp;
      return String(b.created_at).localeCompare(String(a.created_at));
    });
  }, [filteredAndSortedTxns, txSortBy]);

  const orderedRowsForCurrentView = useMemo(() => {
    if (txViewTab === 'dp_wise') return dpGroupedTransactions.flatMap((g) => g.items);
    if (txViewTab === 'wh_wise') return whGroupedTransactions.flatMap((g) => g.items);
    if (txViewTab === 'product_wise') return productGroupedTransactions.flatMap((g) => g.items);
    if (txViewTab === 'dp_manifest') {
      return dpManifestGrouped.flatMap((dp) => dp.manifests.flatMap((m) => m.items));
    }
    if (txViewTab === 'manifest_type_flat') return manifestTypeFlatRows;
    return filteredAndSortedTxns;
  }, [
    txViewTab,
    dpGroupedTransactions,
    whGroupedTransactions,
    productGroupedTransactions,
    dpManifestGrouped,
    manifestTypeFlatRows,
    filteredAndSortedTxns,
  ]);

  // =========================================================================
  // MASTER-PASSWORD-LOCKED CHECK MISMATCH & ADJUST HANDLERS
  // =========================================================================
  const selectedWhLabel = selectedWh
    ? warehouses.find((w) => w.id === selectedWh)?.name || 'Selected Warehouse'
    : `All Assigned Warehouses (${warehouses.length})`;

  const handleOpenMismatchGate = () => {
    setMismatchAuthPwd('');
    setMismatchAuthErr('');
    setMismatchAuthOpen(true);
  };

  const handleVerifyAndCheckMismatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mismatchAuthPwd.trim()) {
      setMismatchAuthErr('Please enter the Common Master Password.');
      return;
    }

    setCheckingMismatch(true);
    setMismatchAuthErr('');
    setAdjustError('');
    try {
      const headers = { 'Content-Type': 'application/json', ...buildAuthHeaders() };
      const res = await fetch('/api/warehouse/stock', {
        method: 'POST',
        headers,
        cache: 'no-store',
        body: JSON.stringify({
          action: 'check_mismatch',
          masterPassword: mismatchAuthPwd,
          payload: { warehouse_id: selectedWh || undefined },
        }),
      });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        setMismatchAuthErr(data.error || 'Incorrect Common Master Password.');
        return;
      }

      const list: MismatchPreviewItem[] = data.mismatches || [];
      setSelectedMismatchKeys(new Set(list.map((m) => m.key)));
      setAdjustMasterPwd(mismatchAuthPwd);
      setMismatchAuthOpen(false);
      setMismatchModal({
        checkedAt: data.checked_at_gmt6 || getGmt6NowString(),
        checkedPairs: Number(data.checked_pairs || 0),
        txScanned: Number(data.total_transactions_scanned || 0),
        totalAbsDiff: Number(data.total_abs_diff || 0),
        mismatches: list,
      });
    } catch (err: any) {
      setMismatchAuthErr(err?.message || 'Failed to check inventory mismatches.');
    } finally {
      setCheckingMismatch(false);
    }
  };

  const handleConfirmAdjustMismatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mismatchModal || selectedMismatchKeys.size === 0) return;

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
      setMismatchAuthPwd('');
      setStockCacheResetToken((n) => n + 1);
      await fetchStockData(stockDate);
      if (txTabLoaded) await fetchAllTransactions();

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

  // Pagination Helper for Tab 1 Grouped Cards
  const getGroupPaging = (gKey: string, totalLen: number) => {
    const gPage = groupPageByKey[gKey] || 1;
    const gVis = groupVisiblePagesByKey[gKey] || INITIAL_VISIBLE_PAGES;
    const gTotalPages = Math.max(1, Math.ceil(totalLen / TX_PER_PAGE));
    const safePage = Math.min(gPage, gTotalPages);
    const startIdx = (safePage - 1) * TX_PER_PAGE;

    const goToPage = (p: number) => {
      const clamped = Math.max(1, Math.min(gTotalPages, p));
      setGroupPageByKey((prev) => ({ ...prev, [gKey]: clamped }));
      if (clamped > gVis) {
        setGroupVisiblePagesByKey((prev) => ({ ...prev, [gKey]: Math.ceil(clamped / 5) * 5 }));
      }
    };

    const loadMore = () => {
      const nextLimit = Math.min(gTotalPages, gVis + 5);
      setGroupVisiblePagesByKey((prev) => ({ ...prev, [gKey]: nextLimit }));
      if (safePage === Math.min(gTotalPages, gVis) && safePage < nextLimit) {
        setGroupPageByKey((prev) => ({ ...prev, [gKey]: safePage + 1 }));
      }
    };

    return { safePage, startIdx, gVis, goToPage, loadMore };
  };

  const activeFlatRowsSource =
    txViewTab === 'manifest_type_flat' ? manifestTypeFlatRows : filteredAndSortedTxns;
  const flatTotalPages = Math.max(1, Math.ceil(activeFlatRowsSource.length / FLAT_TX_PER_PAGE));
  const safeFlatPage = Math.min(flatPage, flatTotalPages);
  const flatStartIdx = (safeFlatPage - 1) * FLAT_TX_PER_PAGE;
  const flatPageRows = activeFlatRowsSource.slice(flatStartIdx, flatStartIdx + FLAT_TX_PER_PAGE);

  const hasTxActiveFilters =
    txDpFilter !== 'ALL' ||
    txWhFilter !== 'ALL' ||
    txManifestTypeFilter !== 'ALL' ||
    txManifestFilter !== 'ALL' ||
    txSelectedProducts.length > 0 ||
    txGlobalSearch.trim() !== '' ||
    txCodeFilter.trim() !== '' ||
    txDirectionFilter !== 'ALL' ||
    txSubTypeFilter !== 'ALL' ||
    txSortBy !== 'latest';

  const resetTxFilters = () => {
    setTxDpFilter('ALL');
    setTxWhFilter('ALL');
    setTxManifestTypeFilter('ALL');
    setTxManifestFilter('ALL');
    setTxSelectedProducts([]);
    setTxGlobalSearch('');
    setTxCodeFilter('');
    setTxDirectionFilter('ALL');
    setTxSubTypeFilter('ALL');
    setTxSortBy('latest');
  };

  const periodLabel =
    txFromDate || txToDate ? `${txFromDate || 'Start'} → ${txToDate || 'Latest'}` : 'All Dates';
  const filterSummaryText = [
    txDpFilter === 'ALL' ? 'All DPs' : dpFilterOptions.find((d) => d.id === txDpFilter)?.name || 'DP',
    txWhFilter === 'ALL' ? 'All WHs' : warehouses.find((w) => w.id === txWhFilter)?.name || 'WH',
    txManifestTypeFilter === 'ALL' ? 'All Manifest Types' : txManifestTypeFilter,
    txSubTypeFilter === 'ALL'
      ? 'All Tx Types'
      : SUB_TYPE_OPTIONS.find((o) => o.value === txSubTypeFilter)?.label || txSubTypeFilter,
  ].join(' • ');

  const visibleProductOptionsInDropdown = txProductDropdownSearch.trim()
    ? uniqueProductOptions.filter(
        (p) =>
          p.name.toLowerCase().includes(txProductDropdownSearch.trim().toLowerCase()) ||
          String(p.code || '').toLowerCase().includes(txProductDropdownSearch.trim().toLowerCase())
      )
    : uniqueProductOptions;

  return (
    <div className="min-h-screen bg-slate-100/85 text-slate-800 pb-14">
      {/* Floating Toast */}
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

      {/* Sporty Dark Header */}
      <header className="bg-gradient-to-r from-slate-950 via-indigo-950 to-slate-900 text-white border-b border-indigo-900/50 px-4 md:px-6 py-3.5 sticky top-0 z-30 shadow-lg">
        <div className="max-w-[1680px] mx-auto flex flex-wrap items-center justify-between gap-3">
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
                Warehouse Transactions &amp; Stock Hub
              </h1>
              <p className="text-[11px] text-indigo-200/85 font-semibold hidden sm:block truncate">
                6-View Transaction History + Date-Wise Stock Snapshot &amp; Protected Adjustment
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleOpenMismatchGate}
              disabled={checkingMismatch || isLoading || noWhAssigned}
              className="inline-flex items-center gap-1.5 text-xs font-black px-3.5 py-2 rounded-xl bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500 hover:brightness-110 text-white shadow-md transition active:scale-95 disabled:opacity-45 cursor-pointer"
              title="Master Password Required to Check & Adjust Inventory Mismatches"
            >
              <Lock size={13} />
              <Scale size={14} />
              <span>Check Mismatch &amp; Adjust</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (activeMainTab === 'transactions') {
                  fetchAllTransactions();
                } else {
                  setStockCacheResetToken((n) => n + 1);
                  fetchStockData(stockDate);
                }
              }}
              disabled={activeMainTab === 'transactions' ? txTabLoading : isLoading}
              className="inline-flex items-center gap-1.5 text-xs font-extrabold px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/15 transition active:scale-95 disabled:opacity-50 shrink-0 cursor-pointer"
            >
              <RefreshCw
                size={13}
                className={
                  (activeMainTab === 'transactions' ? txTabLoading : isLoading) ? 'animate-spin' : ''
                }
              />
              <span>
                {(activeMainTab === 'transactions' ? txTabLoading : isLoading)
                  ? 'Refreshing...'
                  : 'Refresh'}
              </span>
            </button>
          </div>
        </div>
      </header>

      <div className="max-w-[1680px] mx-auto p-3.5 sm:p-5 md:p-6 space-y-5">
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
            {/* MAIN 2-TAB SWITCHER */}
            <div className="bg-white rounded-2xl border border-slate-200 p-1.5 shadow-sm flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setActiveMainTab('transactions')}
                className={`flex-1 min-w-[220px] inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-xs sm:text-sm font-black transition active:scale-[0.99] cursor-pointer ${
                  activeMainTab === 'transactions'
                    ? 'bg-gradient-to-r from-slate-900 via-indigo-900 to-violet-800 text-white shadow-md'
                    : 'bg-slate-50 text-slate-700 hover:bg-violet-50 hover:text-violet-900'
                }`}
              >
                <History size={16} />
                <span>1. Transaction History Hub</span>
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

              <button
                type="button"
                onClick={() => setActiveMainTab('stock')}
                className={`flex-1 min-w-[220px] inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-xs sm:text-sm font-black transition active:scale-[0.99] cursor-pointer ${
                  activeMainTab === 'stock'
                    ? 'bg-gradient-to-r from-indigo-600 via-blue-600 to-cyan-600 text-white shadow-md'
                    : 'bg-slate-50 text-slate-700 hover:bg-indigo-50 hover:text-indigo-900'
                }`}
              >
                <Package size={16} />
                <span>
                  2. Current Stock Overview
                  {isHistoricalStock && stockDate ? ` (${formatIsoDateLabel(stockDate)})` : ''}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-black ${
                    activeMainTab === 'stock'
                      ? 'bg-white/20 text-white'
                      : 'bg-indigo-100 text-indigo-800'
                  }`}
                >
                  {inventory.length}
                </span>
              </button>
            </div>

            {/* ============================================================== */}
            {/* TAB 1: TRANSACTION HISTORY HUB (6 ARRANGEMENT SUB-TABS)        */}
            {/* ============================================================== */}
            {activeMainTab === 'transactions' && (
              <div className="space-y-4 animate-in fade-in duration-200">
                {/* 6 KPI Cards: Products + Total Stock Qty */}
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
                  <div className="bg-white rounded-2xl border border-slate-200 border-t-4 border-t-indigo-600 p-3.5 shadow-xs">
                    <p className="text-[10px] font-black text-slate-500 uppercase">Transactions</p>
                    <p className="text-2xl font-black text-indigo-700 mt-1 tabular-nums">
                      {txTabSummary.count.toLocaleString()}
                    </p>
                  </div>

                  <div className="bg-white rounded-2xl border border-emerald-200 border-t-4 border-t-emerald-500 p-3.5 shadow-xs">
                    <p className="text-[10px] font-black text-emerald-700 uppercase">Total IN</p>
                    <p className="text-2xl font-black text-emerald-600 mt-1 tabular-nums">
                      {txTabSummary.totalIn.toLocaleString()}
                    </p>
                  </div>

                  <div className="bg-white rounded-2xl border border-rose-200 border-t-4 border-t-rose-500 p-3.5 shadow-xs">
                    <p className="text-[10px] font-black text-rose-700 uppercase">Total OUT</p>
                    <p className="text-2xl font-black text-rose-600 mt-1 tabular-nums">
                      {txTabSummary.totalOut.toLocaleString()}
                    </p>
                  </div>

                  <div className="bg-white rounded-2xl border border-cyan-200 border-t-4 border-t-cyan-600 p-3.5 shadow-xs">
                    <p className="text-[10px] font-black text-cyan-800 uppercase">Net Change</p>
                    <p
                      className={`text-2xl font-black mt-1 tabular-nums ${
                        txTabSummary.net >= 0 ? 'text-emerald-600' : 'text-rose-600'
                      }`}
                    >
                      {txTabSummary.net.toLocaleString()}
                    </p>
                  </div>

                  <div className="bg-white rounded-2xl border border-violet-200 border-t-4 border-t-violet-600 p-3.5 shadow-xs">
                    <p className="text-[10px] font-black text-violet-800 uppercase">Products</p>
                    <p className="text-2xl font-black text-violet-700 mt-1 tabular-nums">
                      {txTabSummary.prodCount.toLocaleString()}
                    </p>
                  </div>

                  <div className="bg-gradient-to-br from-slate-950 via-emerald-950 to-teal-950 text-white rounded-2xl border border-emerald-800 p-3.5 shadow-sm">
                    <p className="text-[10px] font-black text-emerald-300 uppercase">
                      Total Stock Qty
                    </p>
                    <p className="text-2xl font-black text-emerald-400 mt-1 tabular-nums">
                      {scopedLiveStockUnits.toLocaleString()}
                    </p>
                  </div>
                </div>

                {/* 6 TRANSACTION ARRANGEMENT SUB-TABS */}
                <div className="bg-white rounded-2xl border-2 border-indigo-200/80 p-2 shadow-sm grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-1.5">
                  {(
                    [
                      {
                        id: 'general' as const,
                        label: '1. General',
                        sub: 'All Latest Flat',
                        icon: <Table2 size={14} />,
                        activeCls: 'bg-slate-900 text-white shadow-sm',
                      },
                      {
                        id: 'dp_wise' as const,
                        label: '2. DP-Wise',
                        sub: `${dpGroupedTransactions.length} DP(s)`,
                        icon: <MapPin size={14} />,
                        activeCls: 'bg-indigo-600 text-white shadow-sm',
                      },
                      {
                        id: 'wh_wise' as const,
                        label: '3. WH-Wise',
                        sub: `${whGroupedTransactions.length} WH(s)`,
                        icon: <Warehouse size={14} />,
                        activeCls: 'bg-cyan-700 text-white shadow-sm',
                      },
                      {
                        id: 'product_wise' as const,
                        label: '4. Product-Wise',
                        sub: `${productGroupedTransactions.length} Item(s)`,
                        icon: <Package size={14} />,
                        activeCls: 'bg-emerald-600 text-white shadow-sm',
                      },
                      {
                        id: 'dp_manifest' as const,
                        label: '5. DP & Manifest',
                        sub: '2-Tier Hierarchy',
                        icon: <ClipboardList size={14} />,
                        activeCls: 'bg-violet-600 text-white shadow-sm',
                      },
                      {
                        id: 'manifest_type_flat' as const,
                        label: '6. Type+DP+MF',
                        sub: 'Flat Audit Table',
                        icon: <Tag size={14} />,
                        activeCls: 'bg-fuchsia-700 text-white shadow-sm',
                      },
                    ] as const
                  ).map((tab) => {
                    const isActive = txViewTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setTxViewTab(tab.id)}
                        className={`px-2.5 py-2.5 rounded-xl text-left transition flex items-center gap-2 cursor-pointer ${
                          isActive
                            ? tab.activeCls
                            : 'bg-slate-50 hover:bg-indigo-50/70 text-slate-800 border border-slate-200/70'
                        }`}
                      >
                        <span
                          className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                            isActive
                              ? 'bg-white/20 text-white'
                              : 'bg-white text-indigo-600 border border-slate-200'
                          }`}
                        >
                          {tab.icon}
                        </span>
                        <div className="min-w-0">
                          <span className="block text-[11.5px] font-black truncate">
                            {tab.label}
                          </span>
                          <span
                            className={`block text-[10px] font-semibold truncate ${
                              isActive ? 'text-white/80' : 'text-slate-500'
                            }`}
                          >
                            {tab.sub}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* FILTER, SORT & INTERACTIVE EXPORT PANEL */}
                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-3.5">
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-[minmax(250px,1fr)_minmax(250px,1fr)_auto] gap-3 items-end">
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
                    <div className="md:col-span-2 xl:col-span-1 flex items-center gap-2">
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

                  {/* Quick Period + Direction Pills */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 text-[11px]">
                    <div className="flex flex-wrap items-center gap-1.5">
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
                          className="px-2.5 py-1 rounded-xl font-extrabold border bg-slate-50 text-slate-700 border-slate-200 hover:bg-indigo-50 hover:text-indigo-700 cursor-pointer"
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

                    <div className="inline-flex rounded-xl bg-slate-100 p-0.5 border border-slate-200">
                      {(['ALL', 'IN', 'OUT'] as const).map((dir) => (
                        <button
                          key={dir}
                          type="button"
                          onClick={() => setTxDirectionFilter(dir)}
                          className={`px-3 py-1 rounded-lg font-black text-[11px] transition cursor-pointer ${
                            txDirectionFilter === dir
                              ? dir === 'IN'
                                ? 'bg-emerald-600 text-white'
                                : dir === 'OUT'
                                ? 'bg-rose-600 text-white'
                                : 'bg-slate-900 text-white'
                              : 'text-slate-600 hover:bg-white'
                          }`}
                        >
                          {dir === 'ALL' ? 'All IN & OUT' : dir === 'IN' ? 'Only IN' : 'Only OUT'}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Row 2: Rich Filter Dropdowns */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                    <div>
                      <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                        Distribution Point (DP)
                      </label>
                      <select
                        value={txDpFilter}
                        onChange={(e) => {
                          setTxDpFilter(e.target.value);
                          setTxManifestFilter('ALL');
                        }}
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
                        Manifest Type
                      </label>
                      <select
                        value={txManifestTypeFilter}
                        onChange={(e) => {
                          setTxManifestTypeFilter(e.target.value);
                          setTxManifestFilter('ALL');
                        }}
                        className="w-full px-3 py-2 bg-violet-50/40 border border-violet-200 rounded-xl text-xs font-extrabold text-slate-900 outline-none focus:border-violet-500 cursor-pointer"
                      >
                        <option value="ALL">All Manifest Types ({manifestTypeOptions.length})</option>
                        {manifestTypeOptions.map((mt) => (
                          <option key={mt} value={mt}>
                            {mt}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                        Manifest Name
                      </label>
                      <select
                        value={txManifestFilter}
                        onChange={(e) => setTxManifestFilter(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-extrabold text-slate-900 outline-none focus:border-indigo-500 cursor-pointer"
                      >
                        <option value="ALL">All Manifests ({manifestFilterOptions.length})</option>
                        {manifestFilterOptions.map((mf) => (
                          <option key={mf} value={mf}>
                            {mf}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="relative" ref={txProductDropdownRef}>
                      <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                        Products (Multi-Select)
                      </label>
                      <button
                        type="button"
                        onClick={() => setTxProductDropdownOpen((v) => !v)}
                        className="w-full px-3 py-2 bg-emerald-50/40 border border-emerald-200 rounded-xl text-xs font-extrabold text-slate-900 flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <span className="truncate">
                          {txSelectedProducts.length === 0
                            ? `All Products (${uniqueProductOptions.length})`
                            : `${txSelectedProducts.length} Product(s) Selected`}
                        </span>
                        <ChevronDown size={13} className="text-slate-500 shrink-0" />
                      </button>

                      {txProductDropdownOpen && (
                        <div className="absolute right-0 mt-1.5 w-72 bg-white border border-slate-200 rounded-2xl shadow-2xl z-50 overflow-hidden">
                          <div className="p-2 border-b border-slate-100 bg-slate-50 space-y-1.5">
                            <input
                              type="text"
                              value={txProductDropdownSearch}
                              onChange={(e) => setTxProductDropdownSearch(e.target.value)}
                              placeholder="Filter products..."
                              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold outline-none focus:border-emerald-500"
                            />
                            <div className="flex justify-between text-[10.5px] font-black">
                              <button
                                type="button"
                                onClick={() =>
                                  setTxSelectedProducts(uniqueProductOptions.map((p) => p.name))
                                }
                                className="text-emerald-700 hover:underline cursor-pointer"
                              >
                                Select All
                              </button>
                              <button
                                type="button"
                                onClick={() => setTxSelectedProducts([])}
                                className="text-rose-600 hover:underline cursor-pointer"
                              >
                                Clear
                              </button>
                            </div>
                          </div>
                          <div className="max-h-56 overflow-y-auto divide-y divide-slate-50">
                            {visibleProductOptionsInDropdown.map((p) => {
                              const checked = txSelectedProducts.includes(p.name);
                              return (
                                <label
                                  key={p.name}
                                  className="flex items-center gap-2 px-3 py-2 hover:bg-emerald-50/40 cursor-pointer text-xs"
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() =>
                                      setTxSelectedProducts((prev) =>
                                        prev.includes(p.name)
                                          ? prev.filter((x) => x !== p.name)
                                          : [...prev, p.name]
                                      )
                                    }
                                    className="accent-emerald-600 shrink-0"
                                  />
                                  <span className="font-bold text-slate-800 truncate flex-1">
                                    {p.name}
                                  </span>
                                  {p.code && (
                                    <span className="text-[10px] font-mono text-slate-400 shrink-0">
                                      {p.code}
                                    </span>
                                  )}
                                </label>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Row 3: Search, Code, Detailed Type, Sort By & Interactive Export Buttons */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 items-end pt-2 border-t border-slate-100">
                    <div className="lg:col-span-3">
                      <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                        Global Search
                      </label>
                      <div className="relative">
                        <Search
                          size={13}
                          className="text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                        />
                        <input
                          type="text"
                          value={txGlobalSearch}
                          onChange={(e) => setTxGlobalSearch(e.target.value)}
                          placeholder="Manifest, partner, ref, remarks..."
                          className="w-full pl-8 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                        />
                      </div>
                    </div>

                    <div className="lg:col-span-2">
                      <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                        Product Code
                      </label>
                      <input
                        type="text"
                        value={txCodeFilter}
                        onChange={(e) => setTxCodeFilter(e.target.value)}
                        placeholder="e.g. 2303, 0421"
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                      />
                    </div>

                    <div className="lg:col-span-2">
                      <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                        Detailed Type
                      </label>
                      <select
                        value={txSubTypeFilter}
                        onChange={(e) => setTxSubTypeFilter(e.target.value as any)}
                        className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-extrabold text-slate-900 outline-none focus:border-indigo-500 cursor-pointer"
                      >
                        {SUB_TYPE_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="lg:col-span-2">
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
                          className="w-full pl-7 pr-2 py-2 bg-indigo-50/40 border border-indigo-200 rounded-xl text-xs font-extrabold text-indigo-950 outline-none focus:border-indigo-500 cursor-pointer"
                        >
                          <option value="latest">Latest Time First</option>
                          <option value="oldest">Oldest Time First</option>
                          <option value="qty_desc">Highest Qty First</option>
                          <option value="qty_asc">Lowest Qty First</option>
                          <option value="dp_asc">DP Name (A–Z)</option>
                          <option value="wh_asc">Warehouse (A–Z)</option>
                          <option value="manifest_type_asc">Manifest Type (A–Z)</option>
                          <option value="manifest_asc">Manifest Name (A–Z)</option>
                          <option value="product_asc">Product Name (A–Z)</option>
                          <option value="code_asc">Product Code (A–Z)</option>
                          <option value="type_asc">Detailed Type (A–Z)</option>
                        </select>
                      </div>
                    </div>

                    <div className="lg:col-span-3 flex flex-wrap items-center justify-end gap-2">
                      {hasTxActiveFilters && (
                        <button
                          type="button"
                          onClick={resetTxFilters}
                          className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-black cursor-pointer"
                        >
                          <RotateCcw size={12} />
                          <span>Reset</span>
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={filteredAndSortedTxns.length === 0}
                        onClick={() => {
                          setExportModalFormat('excel');
                          setExportModalOpen(true);
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:brightness-110 text-white text-xs font-black shadow-sm disabled:opacity-40 cursor-pointer"
                      >
                        <FileSpreadsheet size={14} />
                        <span>Excel</span>
                      </button>

                      <button
                        type="button"
                        disabled={filteredAndSortedTxns.length === 0}
                        onClick={() => {
                          setExportModalFormat('pdf');
                          setExportModalOpen(true);
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-rose-600 to-red-600 hover:brightness-110 text-white text-xs font-black shadow-sm disabled:opacity-40 cursor-pointer"
                      >
                        <FileText size={14} />
                        <span>PDF</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* TRANSACTION HISTORY BODY (6 VIEWS) */}
                {txTabLoading ? (
                  <div className="bg-white rounded-2xl border border-slate-200 p-14 text-center flex flex-col items-center gap-2 text-indigo-700 font-extrabold text-sm">
                    <Loader2 size={26} className="animate-spin" />
                    <span>
                      Loading transaction history with DP, WH, Manifest &amp; Partner details...
                    </span>
                  </div>
                ) : filteredAndSortedTxns.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center space-y-2">
                    <p className="text-3xl opacity-40">🧾</p>
                    <p className="text-sm font-black text-slate-700">
                      No transactions found matching your current period or filters.
                    </p>
                    <p className="text-xs text-slate-500">
                      Click &ldquo;All Dates&rdquo; or reset filters above to view full history.
                    </p>
                  </div>
                ) : txViewTab === 'general' || txViewTab === 'manifest_type_flat' ? (
                  <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                    <TransactionTableView
                      rows={flatPageRows}
                      startIdx={flatStartIdx}
                      showDpCol
                      showProductCol
                      showManifestCols
                      manifestFirstLayout={txViewTab === 'manifest_type_flat'}
                    />
                    {activeFlatRowsSource.length > FLAT_TX_PER_PAGE && (
                      <div className="px-4 py-3.5 bg-slate-50 border-t border-slate-200">
                        <PaginationBar
                          totalItems={activeFlatRowsSource.length}
                          perPage={FLAT_TX_PER_PAGE}
                          currentPage={safeFlatPage}
                          visiblePageLimit={flatVisiblePages}
                          onGoToPage={(p) => {
                            const clamped = Math.max(1, Math.min(flatTotalPages, p));
                            setFlatPage(clamped);
                            if (clamped > flatVisiblePages) {
                              setFlatVisiblePages(Math.ceil(clamped / 5) * 5);
                            }
                          }}
                          onLoadMorePages={() => {
                            const nextLimit = Math.min(flatTotalPages, flatVisiblePages + 5);
                            setFlatVisiblePages(nextLimit);
                            if (
                              safeFlatPage === Math.min(flatTotalPages, flatVisiblePages) &&
                              safeFlatPage < nextLimit
                            ) {
                              setFlatPage(safeFlatPage + 1);
                            }
                          }}
                        />
                      </div>
                    )}
                  </div>
                ) : txViewTab === 'dp_wise' ? (
                  <div className="space-y-4">
                    {dpGroupedTransactions.map((grp) => {
                      const gKey = `dp_${grp.dpId}`;
                      const isCollapsed = Boolean(collapsedGroups[gKey]);
                      const { safePage, startIdx, gVis, goToPage, loadMore } = getGroupPaging(
                        gKey,
                        grp.items.length
                      );
                      const pageRows = grp.items.slice(startIdx, startIdx + TX_PER_PAGE);
                      const net = grp.totalIn - grp.totalOut;

                      return (
                        <div
                          key={gKey}
                          className="bg-white rounded-2xl border-2 border-indigo-200/80 shadow-sm overflow-hidden"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setCollapsedGroups((prev) => ({ ...prev, [gKey]: !prev[gKey] }))
                            }
                            className="w-full px-4 py-3 bg-gradient-to-r from-indigo-50 via-slate-50 to-cyan-50 border-b border-indigo-200/80 flex flex-wrap items-center justify-between gap-2 text-left cursor-pointer"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white flex items-center justify-center shrink-0">
                                <MapPin size={15} />
                              </span>
                              <div className="flex flex-wrap items-center gap-2 min-w-0">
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

                            <div className="flex flex-wrap items-center gap-1.5 text-[11px] tabular-nums">
                              <span className="px-2.5 py-0.5 rounded-full bg-indigo-600 text-white font-black">
                                {grp.items.length} txns
                              </span>
                              <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-900 border border-emerald-200 font-extrabold">
                                IN: {grp.totalIn.toLocaleString()}
                              </span>
                              <span className="px-2.5 py-0.5 rounded-full bg-rose-100 text-rose-900 border border-rose-200 font-extrabold">
                                OUT: {grp.totalOut.toLocaleString()}
                              </span>
                              <span
                                className={`px-2.5 py-0.5 rounded-full border font-black ${
                                  net >= 0
                                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                    : 'bg-rose-50 text-rose-800 border-rose-200'
                                }`}
                              >
                                Net: {net.toLocaleString()}
                              </span>
                              <span className="ml-1 text-indigo-700">
                                {isCollapsed ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
                              </span>
                            </div>
                          </button>

                          {!isCollapsed && (
                            <div>
                              <TransactionTableView
                                rows={pageRows}
                                startIdx={startIdx}
                                showDpCol={false}
                                showProductCol
                                showManifestCols
                              />
                              {grp.items.length > TX_PER_PAGE && (
                                <div className="px-4 py-3 bg-slate-50 border-t border-slate-200">
                                  <PaginationBar
                                    totalItems={grp.items.length}
                                    perPage={TX_PER_PAGE}
                                    currentPage={safePage}
                                    visiblePageLimit={gVis}
                                    onGoToPage={goToPage}
                                    onLoadMorePages={loadMore}
                                  />
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : txViewTab === 'wh_wise' ? (
                  <div className="space-y-4">
                    {whGroupedTransactions.map((grp) => {
                      const gKey = `wh_${grp.whId}`;
                      const isCollapsed = Boolean(collapsedGroups[gKey]);
                      const { safePage, startIdx, gVis, goToPage, loadMore } = getGroupPaging(
                        gKey,
                        grp.items.length
                      );
                      const pageRows = grp.items.slice(startIdx, startIdx + TX_PER_PAGE);
                      const net = grp.totalIn - grp.totalOut;

                      return (
                        <div
                          key={gKey}
                          className="bg-white rounded-2xl border-2 border-cyan-200/90 shadow-sm overflow-hidden"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setCollapsedGroups((prev) => ({ ...prev, [gKey]: !prev[gKey] }))
                            }
                            className="w-full px-4 py-3 bg-gradient-to-r from-cyan-50 via-slate-50 to-sky-50 border-b border-cyan-200/80 flex flex-wrap items-center justify-between gap-2 text-left cursor-pointer"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-cyan-700 to-sky-600 text-white flex items-center justify-center shrink-0">
                                <Warehouse size={15} />
                              </span>
                              <div className="flex flex-wrap items-center gap-2 min-w-0">
                                <h3 className="font-black text-slate-950 text-sm sm:text-base truncate">
                                  {grp.whName}
                                </h3>
                                {grp.whCode && (
                                  <span className="text-[10px] font-mono font-black px-2 py-0.5 rounded bg-white border border-cyan-300 text-cyan-900">
                                    WH Code: {grp.whCode}
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 text-[11px] tabular-nums">
                              <span className="px-2.5 py-0.5 rounded-full bg-cyan-700 text-white font-black">
                                {grp.items.length} txns
                              </span>
                              <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-900 border border-emerald-200 font-extrabold">
                                IN: {grp.totalIn.toLocaleString()}
                              </span>
                              <span className="px-2.5 py-0.5 rounded-full bg-rose-100 text-rose-900 border border-rose-200 font-extrabold">
                                OUT: {grp.totalOut.toLocaleString()}
                              </span>
                              <span
                                className={`px-2.5 py-0.5 rounded-full border font-black ${
                                  net >= 0
                                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                    : 'bg-rose-50 text-rose-800 border-rose-200'
                                }`}
                              >
                                Net: {net.toLocaleString()}
                              </span>
                              <span className="ml-1 text-cyan-800">
                                {isCollapsed ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
                              </span>
                            </div>
                          </button>

                          {!isCollapsed && (
                            <div>
                              <TransactionTableView
                                rows={pageRows}
                                startIdx={startIdx}
                                showDpCol
                                showProductCol
                                showManifestCols
                              />
                              {grp.items.length > TX_PER_PAGE && (
                                <div className="px-4 py-3 bg-slate-50 border-t border-slate-200">
                                  <PaginationBar
                                    totalItems={grp.items.length}
                                    perPage={TX_PER_PAGE}
                                    currentPage={safePage}
                                    visiblePageLimit={gVis}
                                    onGoToPage={goToPage}
                                    onLoadMorePages={loadMore}
                                  />
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : txViewTab === 'product_wise' ? (
                  <div className="space-y-4">
                    {productGroupedTransactions.map((grp) => {
                      const gKey = `prod_${grp.productId}`;
                      const isCollapsed = Boolean(collapsedGroups[gKey]);
                      const { safePage, startIdx, gVis, goToPage, loadMore } = getGroupPaging(
                        gKey,
                        grp.items.length
                      );
                      const pageRows = grp.items.slice(startIdx, startIdx + TX_PER_PAGE);
                      const net = grp.totalIn - grp.totalOut;

                      return (
                        <div
                          key={gKey}
                          className="bg-white rounded-2xl border-2 border-emerald-200/80 shadow-sm overflow-hidden"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setCollapsedGroups((prev) => ({ ...prev, [gKey]: !prev[gKey] }))
                            }
                            className="w-full px-4 py-3 bg-gradient-to-r from-emerald-50 via-slate-50 to-teal-50 border-b border-emerald-200/80 flex flex-wrap items-center justify-between gap-2 text-left cursor-pointer"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-emerald-600 to-teal-600 text-white flex items-center justify-center shrink-0">
                                <Package size={15} />
                              </span>
                              <div className="flex flex-wrap items-center gap-2 min-w-0">
                                <h3 className="font-black text-slate-950 text-sm sm:text-base truncate">
                                  {grp.productName}
                                </h3>
                                {grp.productCode && (
                                  <span className="text-[10px] font-mono font-black px-2 py-0.5 rounded bg-white border border-emerald-200 text-emerald-800">
                                    Code: {grp.productCode}
                                  </span>
                                )}
                                {grp.productType && (
                                  <span className="text-[10px] font-black px-2 py-0.5 rounded bg-slate-800 text-white uppercase">
                                    {grp.productType}
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 text-[11px] tabular-nums">
                              <span className="px-2.5 py-0.5 rounded-full bg-emerald-600 text-white font-black">
                                {grp.items.length} txns
                              </span>
                              <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-900 border border-emerald-200 font-extrabold">
                                IN: {grp.totalIn.toLocaleString()}
                              </span>
                              <span className="px-2.5 py-0.5 rounded-full bg-rose-100 text-rose-900 border border-rose-200 font-extrabold">
                                OUT: {grp.totalOut.toLocaleString()}
                              </span>
                              <span
                                className={`px-2.5 py-0.5 rounded-full border font-black ${
                                  net >= 0
                                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                    : 'bg-rose-50 text-rose-800 border-rose-200'
                                }`}
                              >
                                Net: {net.toLocaleString()} {grp.unitType || ''}
                              </span>
                              <span className="ml-1 text-emerald-700">
                                {isCollapsed ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
                              </span>
                            </div>
                          </button>

                          {!isCollapsed && (
                            <div>
                              <TransactionTableView
                                rows={pageRows}
                                startIdx={startIdx}
                                showDpCol
                                showProductCol={false}
                                showManifestCols
                              />
                              {grp.items.length > TX_PER_PAGE && (
                                <div className="px-4 py-3 bg-slate-50 border-t border-slate-200">
                                  <PaginationBar
                                    totalItems={grp.items.length}
                                    perPage={TX_PER_PAGE}
                                    currentPage={safePage}
                                    visiblePageLimit={gVis}
                                    onGoToPage={goToPage}
                                    onLoadMorePages={loadMore}
                                  />
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="space-y-5">
                    {dpManifestGrouped.map((dpGrp) => {
                      const dpKey = `dpm_${dpGrp.dpId}`;
                      const isDpCollapsed = Boolean(collapsedGroups[dpKey]);
                      const dpNet = dpGrp.totalIn - dpGrp.totalOut;

                      return (
                        <div
                          key={dpKey}
                          className="bg-white rounded-2xl border-2 border-violet-300/80 shadow-sm overflow-hidden"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setCollapsedGroups((prev) => ({ ...prev, [dpKey]: !prev[dpKey] }))
                            }
                            className="w-full px-4 py-3 bg-gradient-to-r from-slate-900 via-indigo-950 to-violet-950 text-white flex flex-wrap items-center justify-between gap-2 text-left cursor-pointer"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span className="w-8 h-8 rounded-xl bg-white/15 border border-white/20 text-cyan-300 flex items-center justify-center shrink-0">
                                <MapPin size={15} />
                              </span>
                              <div className="min-w-0">
                                <h3 className="font-black text-sm sm:text-base truncate">
                                  {dpGrp.dpName}
                                </h3>
                                <p className="text-[10.5px] text-indigo-200 font-semibold">
                                  {dpGrp.manifests.length} Manifest / Ops Section(s) •{' '}
                                  {dpGrp.items.length} Transaction(s)
                                </p>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 text-[11px] tabular-nums">
                              <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-200 border border-emerald-400/40 font-extrabold">
                                IN: {dpGrp.totalIn.toLocaleString()}
                              </span>
                              <span className="px-2.5 py-0.5 rounded-full bg-rose-500/20 text-rose-200 border border-rose-400/40 font-extrabold">
                                OUT: {dpGrp.totalOut.toLocaleString()}
                              </span>
                              <span className="px-2.5 py-0.5 rounded-full bg-white/15 text-white font-black">
                                Net: {dpNet.toLocaleString()}
                              </span>
                              <span className="ml-1">
                                {isDpCollapsed ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
                              </span>
                            </div>
                          </button>

                          {!isDpCollapsed && (
                            <div className="p-3.5 space-y-3 bg-slate-50/70">
                              {dpGrp.manifests.map((mGrp) => {
                                const mKey = `mf_${mGrp.mKey}`;
                                const isMCollapsed = Boolean(collapsedGroups[mKey]);
                                const { safePage, startIdx, gVis, goToPage, loadMore } =
                                  getGroupPaging(mKey, mGrp.items.length);
                                const pageRows = mGrp.items.slice(startIdx, startIdx + TX_PER_PAGE);
                                const mNet = mGrp.totalIn - mGrp.totalOut;

                                return (
                                  <div
                                    key={mKey}
                                    className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden"
                                  >
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setCollapsedGroups((prev) => ({
                                          ...prev,
                                          [mKey]: !prev[mKey],
                                        }))
                                      }
                                      className="w-full px-3.5 py-2.5 bg-gradient-to-r from-violet-50/80 via-white to-indigo-50/60 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-left cursor-pointer"
                                    >
                                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                                        <span
                                          className={`text-[10px] font-black px-2 py-0.5 rounded-md border ${
                                            mGrp.manifestId
                                              ? 'bg-violet-600 text-white border-violet-600'
                                              : 'bg-slate-700 text-white border-slate-700'
                                          }`}
                                        >
                                          {mGrp.manifestType}
                                        </span>
                                        <span className="font-black text-slate-900 text-xs sm:text-sm break-words">
                                          {mGrp.manifestTitle}
                                        </span>
                                      </div>

                                      <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] tabular-nums shrink-0">
                                        <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-black">
                                          {mGrp.items.length} txns
                                        </span>
                                        {mGrp.totalIn > 0 && (
                                          <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-extrabold">
                                            IN: {mGrp.totalIn.toLocaleString()}
                                          </span>
                                        )}
                                        {mGrp.totalOut > 0 && (
                                          <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 font-extrabold">
                                            OUT: {mGrp.totalOut.toLocaleString()}
                                          </span>
                                        )}
                                        <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-900 border border-indigo-200 font-black">
                                          Net: {mNet.toLocaleString()}
                                        </span>
                                        {isMCollapsed ? (
                                          <ChevronDown size={14} className="text-slate-500" />
                                        ) : (
                                          <ChevronUp size={14} className="text-slate-500" />
                                        )}
                                      </div>
                                    </button>

                                    {!isMCollapsed && (
                                      <div>
                                        <TransactionTableView
                                          rows={pageRows}
                                          startIdx={startIdx}
                                          showDpCol={false}
                                          showProductCol
                                          showManifestCols={false}
                                        />
                                        {mGrp.items.length > TX_PER_PAGE && (
                                          <div className="px-3.5 py-2.5 bg-slate-50 border-t border-slate-200">
                                            <PaginationBar
                                              totalItems={mGrp.items.length}
                                              perPage={TX_PER_PAGE}
                                              currentPage={safePage}
                                              visiblePageLimit={gVis}
                                              onGoToPage={goToPage}
                                              onLoadMorePages={loadMore}
                                            />
                                          </div>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ============================================================== */}
            {/* TAB 2: CURRENT / HISTORICAL DATE STOCK OVERVIEW                */}
            {/* ============================================================== */}
            {activeMainTab === 'stock' && (
              <CurrentStockTab
                inventory={inventory}
                warehouses={warehouses}
                selectedWh={selectedWh}
                onSelectedWhChange={setSelectedWh}
                stockDate={stockDate}
                todayGmt6={todayGmt6}
                isHistoricalStock={isHistoricalStock}
                isLoading={isLoading}
                cacheResetToken={stockCacheResetToken}
                onStockDateChange={handleStockDateChange}
                onNotice={showNotice}
              />
            )}
          </>
        )}
      </div>

      {/* MODALS */}
      <TransactionExportModal
        open={exportModalOpen}
        initialFormat={exportModalFormat}
        activeViewTab={txViewTab}
        orderedForCurrentView={orderedRowsForCurrentView}
        chronologicalRows={filteredAndSortedTxns}
        periodLabel={periodLabel}
        filterSummary={filterSummaryText}
        fileDateTag={`${txFromDate || 'all'}_to_${txToDate || todayGmt6 || 'latest'}`}
        onClose={() => setExportModalOpen(false)}
        onExportDone={({ format, rowCount, colCount }) => {
          setSuccessPopup({
            title:
              format === 'excel'
                ? 'Transaction History Excel Exported!'
                : 'Transaction History PDF Downloaded!',
            subtitle: `Exported ${rowCount.toLocaleString()} transaction record(s) across ${colCount} selected column(s) with native Excel Date/Time, separate Sign (+/-) & unsigned Quantity.`,
          });
        }}
      />

      <MismatchPasswordGateModal
        open={mismatchAuthOpen}
        password={mismatchAuthPwd}
        error={mismatchAuthErr}
        loading={checkingMismatch}
        onPasswordChange={(val) => {
          setMismatchAuthPwd(val);
          setMismatchAuthErr('');
        }}
        onClose={() => setMismatchAuthOpen(false)}
        onSubmit={handleVerifyAndCheckMismatch}
      />

      <MismatchPreviewAdjustModal
        data={mismatchModal}
        scopeLabel={selectedWhLabel}
        selectedKeys={selectedMismatchKeys}
        adjustError={adjustError}
        isAdjusting={isAdjusting}
        onToggleKey={(key) =>
          setSelectedMismatchKeys((prev) => {
            const next = new Set(prev);
            if (next.has(key)) next.delete(key);
            else next.add(key);
            return next;
          })
        }
        onToggleAll={() => {
          if (!mismatchModal) return;
          if (selectedMismatchKeys.size === mismatchModal.mismatches.length) {
            setSelectedMismatchKeys(new Set());
          } else {
            setSelectedMismatchKeys(new Set(mismatchModal.mismatches.map((m) => m.key)));
          }
        }}
        onClose={() => setMismatchModal(null)}
        onConfirmAdjust={handleConfirmAdjustMismatch}
      />

      <GreenTickSuccessModal popup={successPopup} onClose={() => setSuccessPopup(null)} />
    </div>
  );
}