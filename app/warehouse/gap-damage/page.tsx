'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import SportyDatePicker from '@/app/components/SportyDatePicker';
import {
  WarehouseExportColumn,
  exportWarehouseExcel,
  exportWarehousePdf,
} from '@/lib/warehouseExport';
import {
  WarehouseAnimationsStyle,
  WarehouseLaserButton,
  WarehouseMutationPayload,
  WarehouseMutationSuccessModal,
  WarehouseSuccessModal,
  WarehouseSuccessPayload,
} from '../components/WarehouseActionKit';
import WarehouseProductBuilder, {
  BuilderAvailableItem,
  BuilderBagItem,
} from '../components/WarehouseProductBuilder';
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  CheckCircle2,
  Edit3,
  Eye,
  FileSpreadsheet,
  FileText,
  Flame,
  Loader2,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';

const INCIDENT_TYPE_OPTIONS = [
  {
    value: 'Damaged / Broken',
    shortLabel: 'Damaged / Broken',
    activeCls: 'bg-gradient-to-r from-rose-600 to-red-600 text-white border-rose-600 shadow-sm',
  },
  {
    value: 'Missing / Shortage (Gap)',
    shortLabel: 'Missing / Gap',
    activeCls: 'bg-gradient-to-r from-amber-600 to-orange-600 text-white border-amber-600 shadow-sm',
  },
  {
    value: 'Expired / Unusable',
    shortLabel: 'Expired / Unusable',
    activeCls: 'bg-gradient-to-r from-purple-600 to-fuchsia-600 text-white border-purple-600 shadow-sm',
  },
  {
    value: 'Cylinder Leaked / Defective (LPG)',
    shortLabel: 'LPG Leaked / Defective',
    activeCls: 'bg-gradient-to-r from-orange-600 to-rose-600 text-white border-orange-600 shadow-sm',
  },
  {
    value: 'Other Loss',
    shortLabel: 'Other Loss',
    activeCls: 'bg-gradient-to-r from-slate-800 to-slate-950 text-white border-slate-800 shadow-sm',
  },
] as const;

interface WarehouseLite {
  id: string;
  name: string;
  code: string | null;
}

interface StockItem {
  id: string;
  warehouse_id: string;
  product_id: string;
  quantity: number;
  last_updated: string | null;
  products: {
    id: string;
    name: string;
    code: string;
    unit_type: string;
    product_type: string;
    sort_order: number;
  };
}

interface DamageLog {
  id: string;
  archive_id?: string;
  warehouse_id: string;
  product_id: string;
  quantity: number;
  balance_after?: number | null;
  status?: 'Completed' | 'Cancelled' | string;
  reference_no: string | null;
  remarks: string | null;
  created_at: string;
  created_by_email?: string | null;
  updated_at?: string | null;
  updated_by_email?: string | null;
  cancelled_at?: string | null;
  cancelled_by_email?: string | null;
  warehouses?: { name: string; code: string | null } | null;
  products?: {
    name: string;
    code: string | null;
    unit_type: string | null;
    product_type: string | null;
  } | null;
}

const NO_SPINNER_CLS =
  '[appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none';

const CONFIRM_ROW_TINTS = [
  'bg-rose-50/85 border-l-rose-500',
  'bg-orange-50/85 border-l-orange-500',
  'bg-amber-50/85 border-l-amber-500',
  'bg-pink-50/85 border-l-pink-500',
  'bg-violet-50/85 border-l-violet-500',
  'bg-sky-50/85 border-l-sky-500',
];

function preventArrowStep(e: React.KeyboardEvent<HTMLInputElement>) {
  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') e.preventDefault();
}

function getTodayGmt6(): string {
  const nowGmt6 = new Date(Date.now() + 6 * 60 * 60 * 1000);
  const yyyy = nowGmt6.getUTCFullYear();
  const mm = String(nowGmt6.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(nowGmt6.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function toGmt6DateKey(iso?: string | null): string {
  if (!iso) return '';
  const dt = new Date(iso);
  if (isNaN(dt.getTime())) return String(iso).split('T')[0] || '';
  const shifted = new Date(dt.getTime() + 6 * 60 * 60 * 1000);
  const yyyy = shifted.getUTCFullYear();
  const mm = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(shifted.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function formatGmt6DisplayDate(iso?: string | null): string {
  const key = toGmt6DateKey(iso);
  if (!key) return '-';
  const [y, m, d] = key.split('-');
  return `${d}/${m}/${y}`;
}

function formatGmt6DisplayTime(iso?: string | null): string {
  if (!iso) return '';
  const dt = new Date(iso);
  if (isNaN(dt.getTime())) return '';
  return dt.toLocaleTimeString('en-GB', {
    timeZone: 'Asia/Dhaka',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

function formatGmt6DateTime(iso?: string | null): string {
  if (!iso) return '-';
  const d = formatGmt6DisplayDate(iso);
  const t = formatGmt6DisplayTime(iso);
  return t ? `${d}, ${t}` : d;
}

function generateClientRequestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `wh-damage-${crypto.randomUUID()}`;
  }
  return `wh-damage-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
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

export default function GapDamagePage() {
  const [warehouses, setWarehouses] = useState<WarehouseLite[]>([]);
  const [allInventory, setAllInventory] = useState<StockItem[]>([]);
  const [damageLogs, setDamageLogs] = useState<DamageLog[]>([]);
  const [noWhAssigned, setNoWhAssigned] = useState<boolean>(false);

  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [exportingExcel, setExportingExcel] = useState<boolean>(false);
  const [msg, setMsg] = useState<{ text: string; type: 'success' | 'error' | '' }>({
    text: '',
    type: '',
  });

  // Form States
  const [entryDate, setEntryDate] = useState<string>('');
  const [selectedWh, setSelectedWh] = useState<string>('');
  const [incidentType, setIncidentType] = useState<string>(INCIDENT_TYPE_OPTIONS[0].value);
  const [reportedBy, setReportedBy] = useState<string>('');
  const [remarks, setRemarks] = useState<string>('');
  const [referenceNo, setReferenceNo] = useState<string>('');

  // Reusable Builder States
  const [bagItems, setBagItems] = useState<BuilderBagItem[]>([]);
  const [stockSearch, setStockSearch] = useState<string>('');

  // Confirm, Graphical Create Success & Edit/Cancel Mutation Popups
  const [confirmSaveOpen, setConfirmSaveOpen] = useState<boolean>(false);
  const [pendingClientReqId, setPendingClientReqId] = useState<string>('');
  const [successPopup, setSuccessPopup] = useState<WarehouseSuccessPayload | null>(null);
  const [mutationPopup, setMutationPopup] = useState<WarehouseMutationPayload | null>(null);

  // History Filters & Pagination
  const [tableSearch, setTableSearch] = useState<string>('');
  const [historyWhFilter, setHistoryWhFilter] = useState<string>('ALL');
  const [historyDateFilter, setHistoryDateFilter] = useState<string>('');
  const [historyStatusFilter, setHistoryStatusFilter] = useState<'ALL' | 'Completed' | 'Cancelled'>(
    'ALL'
  );
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageChunk, setPageChunk] = useState<number>(0);
  const itemsPerPage = 5;

  // Modals States
  const [editModalOpen, setEditModalOpen] = useState<boolean>(false);
  const [editingTxn, setEditingTxn] = useState<DamageLog | null>(null);
  const [editQty, setEditQty] = useState<number | ''>('');
  const [editMaxCapacity, setEditMaxCapacity] = useState<number>(0);
  const [editCurrentStock, setEditCurrentStock] = useState<number>(0);
  const [loadingEditStock, setLoadingEditStock] = useState<boolean>(false);
  const [editRemarks, setEditRemarks] = useState<string>('');

  const [revertModalOpen, setRevertModalOpen] = useState<boolean>(false);
  const [txnToRevert, setTxnToRevert] = useState<DamageLog | null>(null);

  const [detailsModalOpen, setDetailsModalOpen] = useState<boolean>(false);
  const [selectedTxnDetails, setSelectedTxnDetails] = useState<DamageLog | null>(null);

  const showMessage = (text: string, type: 'success' | 'error' = 'success') => {
    setMsg({ text, type });
    setTimeout(() => setMsg({ text: '', type: '' }), 4500);
  };

  const fetchGapDamageData = useCallback(async () => {
    setIsLoading(true);
    try {
      const headers = buildAuthHeaders();
      const res = await fetch('/api/warehouse/gap-damage', {
        headers,
        cache: 'no-store',
      });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load gap & damage module.');

      const allowedWhs: WarehouseLite[] = data.warehouses || [];
      setWarehouses(allowedWhs);
      setAllInventory(data.inventory || []);
      setDamageLogs(data.damage_logs || []);
      setNoWhAssigned(Boolean(data.no_wh_assigned));

      if (data.today_gmt6) {
        setEntryDate((prev) => prev || data.today_gmt6);
      }

      if (allowedWhs.length > 0) {
        setSelectedWh((prev) =>
          prev && allowedWhs.some((w) => w.id === prev) ? prev : allowedWhs[0].id
        );
      }
    } catch (err: any) {
      showMessage(err?.message || 'Error fetching gap & damage data.', 'error');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    setEntryDate(getTodayGmt6());
    fetchGapDamageData();
  }, [fetchGapDamageData]);

  useEffect(() => {
    setCurrentPage(1);
    setPageChunk(0);
  }, [tableSearch, historyWhFilter, historyDateFilter, historyStatusFilter]);

  const handleSelectWarehouse = (whId: string) => {
    setSelectedWh(whId);
    setBagItems([]);
    setStockSearch('');
  };

  const availableStock = useMemo(() => {
    if (!selectedWh) return [];
    return allInventory.filter((item) => item.warehouse_id === selectedWh && item.quantity > 0);
  }, [allInventory, selectedWh]);

  const filteredAvailableItems: BuilderAvailableItem[] = useMemo(() => {
    const q = stockSearch.trim().toLowerCase();
    const list = !q
      ? availableStock
      : availableStock.filter(
          (s) =>
            s.products.name.toLowerCase().includes(q) ||
            s.products.code.toLowerCase().includes(q) ||
            s.products.product_type.toLowerCase().includes(q)
        );
    return list.map((s) => ({
      id: s.id,
      product_id: s.product_id,
      name: s.products.name,
      code: s.products.code,
      unit_type: s.products.unit_type,
      product_type: s.products.product_type,
      available_qty: s.quantity,
    }));
  }, [availableStock, stockSearch]);

  const handleAddToBag = (item: BuilderAvailableItem) => {
    if (bagItems.some((b) => b.product_id === item.product_id)) return;
    setBagItems((prev) => [
      ...prev,
      {
        product_id: item.product_id,
        name: item.name,
        code: item.code,
        unit_type: item.unit_type,
        product_type: item.product_type,
        max_qty: item.available_qty ?? 0,
        qty: '',
      },
    ]);
  };

  // NO AUTO-CLAMP: keep user's typed value intact so WarehouseProductBuilder shows red border + alert
  const handleUpdateBagQty = (productId: string, qtyStr: string) => {
    setBagItems((prev) =>
      prev.map((item) => {
        if (item.product_id !== productId) return item;
        if (qtyStr === '') return { ...item, qty: '' };
        const parsed = parseInt(qtyStr, 10);
        if (isNaN(parsed)) return { ...item, qty: '' };
        return { ...item, qty: Math.max(0, parsed) };
      })
    );
  };

  const handleRemoveFromBag = (productId: string) => {
    setBagItems((prev) => prev.filter((i) => i.product_id !== productId));
  };

  const overMaxBagItems = useMemo(
    () =>
      bagItems.filter(
        (i) => typeof i.max_qty === 'number' && i.qty !== '' && Number(i.qty) > i.max_qty
      ),
    [bagItems]
  );

  const isEditOverMax =
    !loadingEditStock && editQty !== '' && Number(editQty) > editMaxCapacity;

  const handleInitiateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!entryDate) {
      showMessage('Please select an incident date.', 'error');
      return;
    }
    if (!selectedWh || bagItems.length === 0) {
      showMessage('Please select a warehouse and add at least one item.', 'error');
      return;
    }
    if (bagItems.some((i) => !i.qty || Number(i.qty) <= 0)) {
      showMessage('Loss/Damage quantities must be greater than 0 for all items.', 'error');
      return;
    }
    if (overMaxBagItems.length > 0) {
      showMessage(
        `Cannot exceed available stock for ${overMaxBagItems.length} item(s). Fix highlighted red quantities first.`,
        'error'
      );
      return;
    }
    setPendingClientReqId(generateClientRequestId());
    setConfirmSaveOpen(true);
  };

  const handleConfirmLossDeduction = async () => {
    if (isSubmitting) return;
    setIsSubmitting(true);

    try {
      const headers = buildAuthHeaders();
      const res = await fetch('/api/warehouse/gap-damage', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({
          action: 'create',
          payload: {
            client_request_id: pendingClientReqId || generateClientRequestId(),
            warehouse_id: selectedWh,
            entry_date: entryDate,
            incident_type: incidentType,
            reported_by: reportedBy.trim() || null,
            reference_no: referenceNo.trim() || null,
            remarks: remarks.trim() || null,
            items: bagItems.map((i) => ({
              product_id: i.product_id,
              quantity: Number(i.qty),
            })),
          },
        }),
      });

      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to record loss deduction.');

      const whName = warehouses.find((w) => w.id === selectedWh)?.name || 'Selected Warehouse';
      const finalStocksMap: Record<string, number> =
        data?.final_stocks && typeof data.final_stocks === 'object' ? data.final_stocks : {};

      const totalQty = bagItems.reduce((s, i) => s + (Number(i.qty) || 0), 0);
      const snapshotItems = bagItems.map((i) => ({
        id: i.product_id,
        name: i.name,
        code: i.code,
        qty: Number(i.qty) || 0,
        unit: i.unit_type,
        productType: i.product_type,
        finalStock:
          typeof finalStocksMap[i.product_id] === 'number'
            ? finalStocksMap[i.product_id]
            : null,
      }));
      const refSnapshot = referenceNo.trim() || null;

      setConfirmSaveOpen(false);
      setSuccessPopup({
        mode: 'damage',
        title: 'Gap / Damage Loss Recorded!',
        subtitle: `Deducted ${snapshotItems.length} item(s) atomically and updated warehouse balance.`,
        dateStr: formatGmt6DisplayDate(`${entryDate}T12:00:00+06:00`),
        referenceNo: refSnapshot,
        fromLabel: whName,
        fromCaption: 'Deducted From Warehouse',
        toLabel: incidentType,
        toCaption: 'Incident Category',
        totalQty,
        qtySign: '-',
        items: snapshotItems,
      });

      setBagItems([]);
      setReportedBy('');
      setRemarks('');
      setReferenceNo('');
      setPendingClientReqId('');

      await fetchGapDamageData();
    } catch (err: any) {
      setConfirmSaveOpen(false);
      showMessage(err?.message || 'Failed to record loss.', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const openEditModal = async (txn: DamageLog) => {
    if (txn.status === 'Cancelled') return;
    setEditingTxn(txn);
    setEditQty(txn.quantity);
    setEditRemarks(txn.remarks || '');
    setEditCurrentStock(0);
    setEditMaxCapacity(txn.quantity);
    setLoadingEditStock(true);
    setEditModalOpen(true);

    try {
      const headers = buildAuthHeaders();
      const params = new URLSearchParams({
        checkWh: txn.warehouse_id,
        checkProd: txn.product_id,
      });
      const res = await fetch(`/api/warehouse/gap-damage?${params.toString()}`, {
        headers,
        cache: 'no-store',
      });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      const data = await res.json();
      if (res.ok) {
        const currStock = Math.max(0, Number(data.current_stock) || 0);
        setEditCurrentStock(currStock);
        setEditMaxCapacity(currStock + txn.quantity);
      }
    } catch {
      // Server RPC will still enforce exact stock limits on save
    } finally {
      setLoadingEditStock(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTxn || editingTxn.status === 'Cancelled') return;

    const newQty = Math.floor(Number(editQty));
    if (isNaN(newQty) || newQty <= 0) {
      showMessage('Quantity must be greater than 0.', 'error');
      return;
    }
    if (isEditOverMax) {
      showMessage(`Cannot exceed maximum available capacity (${editMaxCapacity}).`, 'error');
      return;
    }

    setIsSubmitting(true);
    try {
      const headers = buildAuthHeaders();
      const res = await fetch('/api/warehouse/gap-damage', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({
          action: 'edit',
          payload: {
            transaction_id: editingTxn.id,
            quantity: newQty,
            remarks: editRemarks.trim(),
          },
        }),
      });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update record.');

      const oldQty = Number(data.old_quantity ?? editingTxn.quantity) || 0;
      const stockDelta = Number(data.stock_delta ?? oldQty - newQty);
      const finalBal = typeof data.balance_after === 'number' ? data.balance_after : null;

      setEditModalOpen(false);
      setMutationPopup({
        action: 'edit',
        module: 'damage',
        title: 'Damage Record Updated!',
        subtitle: 'Loss quantity and warehouse stock balance have been re-adjusted atomically.',
        txnCode: `TXN-${editingTxn.id.split('-')[0].toUpperCase()}`,
        warehouseName: editingTxn.warehouses?.name || 'Warehouse',
        dateStr: formatGmt6DisplayDate(editingTxn.created_at),
        changes: [
          {
            itemName: editingTxn.products?.name || 'Product',
            itemCode: editingTxn.products?.code || null,
            unit: editingTxn.products?.unit_type || 'pcs',
            oldQty,
            newQty,
            stockDeltaSign: stockDelta > 0 ? '+' : stockDelta < 0 ? '-' : '',
            stockDeltaVal: Math.abs(stockDelta),
            finalStock: finalBal,
          },
        ],
        remarksBefore: editingTxn.remarks,
        remarksAfter: editRemarks.trim() || null,
      });

      await fetchGapDamageData();
    } catch (err: any) {
      showMessage(err?.message || 'Update failed.', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const confirmRevert = async () => {
    if (!txnToRevert || txnToRevert.status === 'Cancelled') return;
    setIsSubmitting(true);
    try {
      const headers = buildAuthHeaders();
      const res = await fetch('/api/warehouse/gap-damage', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({
          action: 'revert',
          payload: { transaction_id: txnToRevert.id },
        }),
      });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to revert record.');

      const restoredQty = Number(data.restored_quantity ?? txnToRevert.quantity) || 0;
      const finalBal = typeof data.balance_after === 'number' ? data.balance_after : null;
      const snapTxn = txnToRevert;

      setRevertModalOpen(false);
      setTxnToRevert(null);
      setMutationPopup({
        action: 'cancel',
        module: 'damage',
        title: 'Loss Cancelled & Stock Restored!',
        subtitle:
          'Incident archived as Cancelled for audit reference and deducted stock restored safely.',
        txnCode: `TXN-${snapTxn.id.split('-')[0].toUpperCase()}`,
        warehouseName: snapTxn.warehouses?.name || 'Warehouse',
        dateStr: formatGmt6DisplayDate(snapTxn.created_at),
        changes: [
          {
            itemName: snapTxn.products?.name || 'Product',
            itemCode: snapTxn.products?.code || null,
            unit: snapTxn.products?.unit_type || 'pcs',
            oldQty: restoredQty,
            newQty: 0,
            stockDeltaSign: '+',
            stockDeltaVal: restoredQty,
            finalStock: finalBal,
          },
        ],
      });

      await fetchGapDamageData();
    } catch (err: any) {
      showMessage(err?.message || 'Revert failed.', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  // --- FILTERING & PAGINATION ---
  const filteredLogs = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    return damageLogs.filter((t) => {
      const txnId = `txn-${t.id.split('-')[0]}`.toLowerCase();
      const statusNorm = t.status === 'Cancelled' ? 'Cancelled' : 'Completed';
      const matchSearch =
        !q ||
        txnId.includes(q) ||
        (t.reference_no || '').toLowerCase().includes(q) ||
        (t.products?.name || '').toLowerCase().includes(q) ||
        (t.products?.code || '').toLowerCase().includes(q) ||
        (t.warehouses?.name || '').toLowerCase().includes(q) ||
        (t.remarks || '').toLowerCase().includes(q);

      const matchWh = historyWhFilter === 'ALL' || t.warehouse_id === historyWhFilter;
      const matchDate = !historyDateFilter || toGmt6DateKey(t.created_at) === historyDateFilter;
      const matchStatus = historyStatusFilter === 'ALL' || statusNorm === historyStatusFilter;
      return matchSearch && matchWh && matchDate && matchStatus;
    });
  }, [damageLogs, tableSearch, historyWhFilter, historyDateFilter, historyStatusFilter]);

  const filteredTotalLoss = useMemo(
    () =>
      filteredLogs.reduce(
        (sum, t) => sum + (t.status === 'Cancelled' ? 0 : Number(t.quantity) || 0),
        0
      ),
    [filteredLogs]
  );

  const cancelledCountInView = useMemo(
    () => filteredLogs.filter((t) => t.status === 'Cancelled').length,
    [filteredLogs]
  );

  const totalPages = Math.ceil(filteredLogs.length / itemsPerPage);
  const currentChunkStartPage = pageChunk * 5 + 1;
  const currentChunkEndPage = Math.min(currentChunkStartPage + 4, totalPages);
  const displayedPages = Array.from(
    { length: Math.max(0, currentChunkEndPage - currentChunkStartPage + 1) },
    (_, i) => currentChunkStartPage + i
  );

  const paginatedLogs = filteredLogs.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage
  );

  const handleNextPage = () => {
    if (currentPage < totalPages) {
      const next = currentPage + 1;
      setCurrentPage(next);
      if (next > currentChunkEndPage) setPageChunk(pageChunk + 1);
    }
  };

  const handlePrevPage = () => {
    if (currentPage > 1) {
      const prev = currentPage - 1;
      setCurrentPage(prev);
      if (prev < currentChunkStartPage) setPageChunk(pageChunk - 1);
    }
  };

  const handleLoadMoreChunk = () => {
    if (currentChunkEndPage < totalPages) {
      setPageChunk(pageChunk + 1);
      setCurrentPage(currentChunkEndPage + 1);
    }
  };

  // --- STANDARDIZED EXCEL & PDF EXPORT CONFIG ---
  const buildDamageExportConfig = () => {
    const hasCancelled = filteredLogs.some((t) => t.status === 'Cancelled');

    const columns: WarehouseExportColumn[] = [
      { key: 'sl', header: 'SL', width: 6, align: 'center', pdfWidth: 8 },
      { key: 'date', header: 'Date', width: 13, type: 'date', pdfWidth: 18 },
      { key: 'time', header: 'Time', width: 12, type: 'time', pdfWidth: 15 },
      { key: 'txn_id', header: 'TXN ID', width: 15, type: 'code', pdfWidth: 21 },
      { key: 'ref_no', header: 'Ref No', width: 14, align: 'center', includeInPdf: false },
      { key: 'warehouse', header: 'Warehouse', width: 24, align: 'left', pdfWidth: 32 },
      { key: 'item_code', header: 'Item Code', width: 13, type: 'code', pdfWidth: 16 },
      { key: 'item_name', header: 'Item Name', width: 30, align: 'left', pdfWidth: 38 },
      { key: 'sign', header: 'Sign', width: 7, type: 'sign', pdfWidth: 9 },
      { key: 'qty', header: 'Loss Qty', width: 13, type: 'number', sumTotal: true, pdfWidth: 15 },
      ...(hasCancelled
        ? [
            {
              key: 'cancelled_qty',
              header: 'Cancelled Qty',
              width: 14,
              type: 'number' as const,
              sumTotal: true,
              pdfWidth: 16,
            },
          ]
        : []),
      { key: 'unit', header: 'Unit', width: 9, align: 'center', pdfWidth: 11 },
      { key: 'final_stock', header: 'Final Stock', width: 13, type: 'number', pdfWidth: 16 },
      { key: 'status', header: 'Status', width: 12, type: 'status', pdfWidth: 16 },
      { key: 'remarks', header: 'Incident & Remarks', width: 32, align: 'left' },
      { key: 'logged_by', header: 'Logged By', width: 22, align: 'left', includeInPdf: false },
    ];

    const rows = filteredLogs.map((t, idx) => {
      const isCancelled = t.status === 'Cancelled';
      const cancelNote =
        isCancelled && t.cancelled_by_email ? ` (Cancelled by: ${t.cancelled_by_email})` : '';
      return {
        sl: idx + 1,
        date: t.created_at,
        time: t.created_at,
        txn_id: `TXN-${t.id.split('-')[0].toUpperCase()}`,
        ref_no: t.reference_no || '-',
        warehouse: t.warehouses?.name || 'Unknown',
        item_code: t.products?.code || '-',
        item_name: t.products?.name || 'Unknown',
        sign: isCancelled ? '+' : '-',
        qty: isCancelled ? '' : t.quantity,
        cancelled_qty: isCancelled ? t.quantity : '',
        unit: t.products?.unit_type || 'pcs',
        final_stock: typeof t.balance_after === 'number' ? t.balance_after : '',
        status: isCancelled ? 'Cancelled' : 'Completed',
        remarks: `${t.remarks || '-'}${cancelNote}`,
        logged_by: t.created_by_email || 'System',
      };
    });

    const whLabel =
      historyWhFilter === 'ALL'
        ? 'All Assigned Warehouses'
        : warehouses.find((w) => w.id === historyWhFilter)?.name || 'Selected WH';

    return {
      fileNameBase: 'Warehouse_Gap_Damage_Report',
      sheetName: 'Gap & Damage Audit',
      title: 'Warehouse Gap, Damage & Loss — Audit Report',
      subtitle: `Warehouse: ${whLabel}  |  Status: ${historyStatusFilter}  |  Date Filter: ${
        historyDateFilter || 'All Dates'
      }  |  Records: ${rows.length}`,
      accentArgb: 'FFBE123C',
      pdfHeaderRgb: [190, 18, 60] as [number, number, number],
      columns,
      rows,
    };
  };

  const handleExportExcel = async () => {
    if (filteredLogs.length === 0) return;
    setExportingExcel(true);
    try {
      await exportWarehouseExcel(buildDamageExportConfig());
    } finally {
      setExportingExcel(false);
    }
  };

  const handleExportPDF = () => {
    if (filteredLogs.length === 0) return;
    exportWarehousePdf(buildDamageExportConfig());
  };

  const bagTotalLoss = useMemo(
    () => bagItems.reduce((sum, item) => sum + (Number(item.qty) || 0), 0),
    [bagItems]
  );

  const selectedWhObj = warehouses.find((w) => w.id === selectedWh);

  return (
    <div className="min-h-screen bg-slate-100/80 text-slate-800 pb-10">
      <WarehouseAnimationsStyle />

      {/* Floating Gradient Toast */}
      {msg.text && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-[120] w-[92%] max-w-md animate-in slide-in-from-top-2">
          <div
            className={`px-4 py-3 rounded-2xl shadow-2xl border border-white/20 text-white text-xs sm:text-sm font-extrabold flex items-center justify-between gap-2 ${
              msg.type === 'error'
                ? 'bg-gradient-to-r from-rose-600 via-red-600 to-orange-500'
                : 'bg-gradient-to-r from-emerald-600 via-teal-500 to-cyan-500'
            }`}
          >
            <div className="flex items-center gap-2">
              {msg.type === 'error' ? <XCircle size={17} /> : <CheckCircle2 size={17} />}
              <span>{msg.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setMsg({ text: '', type: '' })}
              className="font-black text-white/80 hover:text-white cursor-pointer"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* Sporty Dark Gradient Header */}
      <header className="bg-gradient-to-r from-slate-950 via-rose-950 to-red-950 text-white border-b border-rose-900/50 px-4 md:px-6 py-3.5 sticky top-0 z-30 shadow-md">
        <div className="max-w-[1620px] mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => window.history.back()}
              className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors shrink-0 cursor-pointer"
              title="Go Back"
            >
              <ArrowLeft size={18} />
            </button>
            <div className="w-9 h-9 rounded-xl bg-rose-500/25 border border-rose-400/50 flex items-center justify-center text-rose-300 shrink-0">
              <ShieldAlert size={20} />
            </div>
            <div className="min-w-0">
              <h1 className="text-base sm:text-xl font-black tracking-tight truncate">
                Gap, Damage &amp; Loss
              </h1>
              <p className="text-[11px] text-rose-200/85 font-semibold hidden md:block truncate">
                Log damaged, leaked, expired or missing inventory with atomic stock deduction (GMT+6)
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={fetchGapDamageData}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 text-xs font-extrabold px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/15 transition disabled:opacity-50 shrink-0 cursor-pointer"
          >
            <RefreshCw size={13} className={isLoading ? 'animate-spin' : ''} />
            <span>{isLoading ? 'Refreshing...' : 'Refresh'}</span>
          </button>
        </div>
      </header>

      <div className="max-w-[1620px] mx-auto p-3.5 sm:p-5 space-y-5">
        {!isLoading && noWhAssigned ? (
          <div className="bg-white border-2 border-dashed border-rose-200 rounded-2xl p-10 text-center space-y-2 shadow-sm">
            <p className="text-3xl">🔒</p>
            <h3 className="text-base font-black text-slate-900">
              No Warehouse Assigned to Your Account
            </h3>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Contact your administrator to assign warehouse permissions before logging gap or
              damage incidents.
            </p>
          </div>
        ) : (
          <>
            {/* INTERACTIVE SPORTY TOP INCIDENT SETUP CARD (NO overflow-hidden SO FULL CALENDAR DISPLAYS) */}
            <div className="relative z-20 rounded-3xl p-[2px] bg-gradient-to-r from-rose-500 via-orange-400 to-amber-500 wh-flow-border shadow-md">
              <div className="rounded-[22px] bg-gradient-to-br from-rose-50/80 via-white to-amber-50/75">
                <div className="rounded-t-[22px] px-4 sm:px-5 py-2.5 bg-gradient-to-r from-slate-950 via-rose-950 to-slate-900 text-white flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-black tracking-wide">
                    <Flame size={15} className="text-amber-300" />
                    <span>Gap, Damage &amp; Loss Deduction Setup</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[10.5px] font-bold">
                    <span className="px-2.5 py-0.5 rounded-full bg-rose-500/25 border border-rose-400/40 text-rose-100">
                      {selectedWhObj
                        ? `📍 ${selectedWhObj.name} (${availableStock.length} items)`
                        : 'Select Affected Warehouse'}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-amber-400/20 border border-amber-300/40 text-amber-200 uppercase">
                      Atomic Stock Out
                    </span>
                  </div>
                </div>

                <div className="p-4 sm:p-5 space-y-4">
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
                    <div className="lg:col-span-7">
                      <label className="flex items-center gap-1.5 text-[10.5px] font-black text-rose-800 uppercase tracking-wider mb-1.5">
                        <Building2 size={13} className="text-rose-600" />
                        <span>Affected Warehouse *</span>
                      </label>
                      <select
                        value={selectedWh}
                        onChange={(e) => handleSelectWarehouse(e.target.value)}
                        className="w-full px-3.5 py-2.5 bg-white border-2 border-rose-300 rounded-2xl text-xs sm:text-sm text-slate-950 font-black outline-none focus:border-rose-600 focus:ring-2 focus:ring-rose-200 shadow-2xs cursor-pointer h-[48px] transition-all"
                      >
                        {warehouses.length === 0 && <option value="">No Warehouse Available</option>}
                        {warehouses.map((w) => (
                          <option key={w.id} value={w.id}>
                            {w.code ? `[${w.code}] ` : ''}
                            {w.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="lg:col-span-5">
                      <SportyDatePicker
                        label="Incident Date (GMT+6)"
                        value={entryDate}
                        onChange={setEntryDate}
                        align="right"
                        required
                      />
                    </div>
                  </div>

                  {/* Interactive Clickable Incident Type Pills */}
                  <div className="pt-3.5 border-t border-rose-200/70 space-y-2">
                    <label className="flex items-center gap-1.5 text-[10.5px] font-black text-slate-700 uppercase tracking-wider">
                      <AlertTriangle size={13} className="text-rose-600" />
                      <span>Incident / Loss Category</span>
                    </label>
                    <div className="flex flex-wrap gap-2 p-1.5 rounded-2xl bg-slate-200/75 border border-slate-300/75">
                      {INCIDENT_TYPE_OPTIONS.map((opt) => {
                        const active = incidentType === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => setIncidentType(opt.value)}
                            className={`flex-1 min-w-[130px] py-2 px-3 rounded-xl text-[11px] sm:text-xs font-extrabold border transition-all cursor-pointer ${
                              active
                                ? opt.activeCls
                                : 'bg-white/95 text-slate-800 border-slate-200/80 hover:bg-white hover:border-rose-300'
                            }`}
                          >
                            {opt.shortLabel}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* FULL-WIDTH REUSABLE 2-COLUMN SPORTY GRADIENT PRODUCT BUILDER */}
            <WarehouseProductBuilder
              mode="damage"
              isLoading={isLoading}
              leftTitle="Available Stock in Warehouse"
              leftSubtitle="Drag or click + to deduct"
              searchPlaceholder="Search available items by name, code or type..."
              searchValue={stockSearch}
              onSearchChange={setStockSearch}
              searchDisabled={!selectedWh}
              availableItems={filteredAvailableItems}
              emptyAvailableMessage={
                !selectedWh
                  ? 'Select an affected warehouse above to view available stock.'
                  : availableStock.length === 0
                  ? 'No stock available in this warehouse.'
                  : `No items match "${stockSearch}".`
              }
              enableDragDrop={true}
              bagTitle="Loss / Damage Deduction Bag"
              bagEmptyTitle="No items selected for deduction"
              bagEmptyHint="Drag items here or click the glowing + button on available stock"
              qtyLabel="Loss Qty:"
              qtySign="-"
              bagItems={bagItems}
              onAddItem={handleAddToBag}
              onUpdateQty={handleUpdateBagQty}
              onRemoveItem={handleRemoveFromBag}
              footerContent={
                <form onSubmit={handleInitiateSubmit} className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[10px] font-black text-slate-700 uppercase tracking-wider mb-1">
                        Reported By
                      </label>
                      <input
                        type="text"
                        value={reportedBy}
                        onChange={(e) => setReportedBy(e.target.value)}
                        placeholder="Name / Designation"
                        className="w-full px-3 py-2 bg-white border-2 border-slate-300 rounded-xl text-xs text-slate-950 placeholder:text-slate-400 font-bold outline-none focus:border-rose-600 focus:ring-2 focus:ring-rose-200 shadow-2xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-black text-slate-700 uppercase tracking-wider mb-1">
                        Incident / Ref No (Optional)
                      </label>
                      <input
                        type="text"
                        value={referenceNo}
                        onChange={(e) => setReferenceNo(e.target.value)}
                        placeholder="Leave blank if N/A"
                        className="w-full px-3 py-2 bg-white border-2 border-slate-300 rounded-xl text-xs text-slate-950 placeholder:text-slate-400 font-bold outline-none focus:border-rose-600 focus:ring-2 focus:ring-rose-200 shadow-2xs"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[10px] font-black text-slate-700 uppercase tracking-wider mb-1">
                      Specific Cause / Detailed Remarks
                    </label>
                    <textarea
                      rows={2}
                      value={remarks}
                      onChange={(e) => setRemarks(e.target.value)}
                      placeholder="Write detailed explanation of the gap, damage, or loss..."
                      className="w-full px-3 py-2 bg-white border-2 border-slate-300 rounded-xl text-xs text-slate-950 placeholder:text-slate-400 font-semibold outline-none focus:border-rose-600 focus:ring-2 focus:ring-rose-200 resize-none shadow-2xs custom-scrollbar"
                    />
                  </div>

                  {overMaxBagItems.length > 0 && (
                    <div className="px-3.5 py-2.5 rounded-xl bg-rose-600 text-white text-xs font-extrabold flex items-center gap-2 shadow-sm animate-in fade-in">
                      <AlertTriangle size={15} className="text-amber-300 shrink-0" />
                      <span>
                        {overMaxBagItems.length} item(s) exceed available warehouse stock. Please
                        fix the highlighted red quantity before continuing.
                      </span>
                    </div>
                  )}

                  <WarehouseLaserButton
                    type="submit"
                    variant="crimson"
                    disabled={isSubmitting || bagItems.length === 0 || overMaxBagItems.length > 0}
                    label={`Review & Deduct Damaged Stock (${bagItems.length} Item${
                      bagItems.length === 1 ? '' : 's'
                    })`}
                    icon={<ShieldAlert size={15} className="text-amber-300" />}
                  />
                </form>
              }
            />

            {/* Bottom List: Historical Gap & Damage Logs (NO overflow-hidden SO FILTER CALENDAR DISPLAYS) */}
            <div className="relative z-10 bg-white rounded-2xl border border-slate-200 shadow-sm flex flex-col shrink-0">
              <div className="p-4 border-b border-slate-200 bg-slate-50/80 rounded-t-2xl space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-black text-slate-900 text-sm uppercase tracking-wide flex flex-wrap items-center gap-2">
                      <span>📉</span> Recorded Gap &amp; Damage History ({filteredLogs.length})
                      <span className="text-[11px] font-black px-2.5 py-0.5 rounded-full bg-rose-100 text-rose-800 border border-rose-200 tabular-nums">
                        -{filteredTotalLoss.toLocaleString()} Active Loss
                      </span>
                      {cancelledCountInView > 0 && (
                        <span className="text-[10.5px] font-black px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                          {cancelledCountInView} Cancelled / Restored
                        </span>
                      )}
                    </h3>
                    <p className="text-[11px] text-slate-500 font-semibold mt-0.5">
                      Cancelled records are archived safely for reference without affecting
                      reporting totals
                    </p>
                  </div>

                  <div className="flex gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={handleExportExcel}
                      disabled={filteredLogs.length === 0 || exportingExcel}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-extrabold rounded-xl hover:bg-emerald-100 transition-colors disabled:opacity-40 cursor-pointer"
                    >
                      <FileSpreadsheet size={14} />
                      <span>{exportingExcel ? 'Exporting...' : 'Excel'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleExportPDF}
                      disabled={filteredLogs.length === 0}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-rose-50 text-rose-700 border border-rose-200 text-xs font-extrabold rounded-xl hover:bg-rose-100 transition-colors disabled:opacity-40 cursor-pointer"
                    >
                      <FileText size={14} />
                      <span>PDF</span>
                    </button>
                  </div>
                </div>

                {/* Filter Row (Date + Warehouse + Status + Search) */}
                <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center">
                  <div className="md:col-span-3">
                    <SportyDatePicker
                      value={historyDateFilter}
                      onChange={setHistoryDateFilter}
                      placeholder="Filter by Date"
                      allowClear
                      compact
                    />
                  </div>

                  <div className="md:col-span-3">
                    <select
                      value={historyWhFilter}
                      onChange={(e) => setHistoryWhFilter(e.target.value)}
                      className="w-full px-3 py-2.5 bg-white border-2 border-slate-200 rounded-2xl text-xs font-bold text-slate-900 outline-none focus:border-rose-500 cursor-pointer"
                    >
                      <option value="ALL">All Assigned Warehouses</option>
                      {warehouses.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="md:col-span-2">
                    <select
                      value={historyStatusFilter}
                      onChange={(e) =>
                        setHistoryStatusFilter(e.target.value as 'ALL' | 'Completed' | 'Cancelled')
                      }
                      className="w-full px-3 py-2.5 bg-white border-2 border-slate-200 rounded-2xl text-xs font-bold text-slate-900 outline-none focus:border-rose-500 cursor-pointer"
                    >
                      <option value="ALL">All Status</option>
                      <option value="Completed">Completed Only</option>
                      <option value="Cancelled">Cancelled Only</option>
                    </select>
                  </div>

                  <div className="md:col-span-4 relative">
                    <Search
                      size={14}
                      className="text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    />
                    <input
                      type="text"
                      placeholder="Search TXN, Product, Cause..."
                      value={tableSearch}
                      onChange={(e) => setTableSearch(e.target.value)}
                      className="w-full pl-9 pr-3 py-2.5 bg-white border-2 border-slate-200 rounded-2xl text-xs font-bold text-slate-900 outline-none focus:border-rose-500"
                    />
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto w-full custom-scrollbar">
                <table className="w-full text-left border-collapse table-auto min-w-[980px]">
                  <thead className="bg-slate-100 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3.5 text-[11px] font-black text-slate-600 uppercase w-36">
                        Date &amp; TXN
                      </th>
                      <th className="px-4 py-3.5 text-[11px] font-black text-slate-600 uppercase">
                        Warehouse
                      </th>
                      <th className="px-4 py-3.5 text-[11px] font-black text-slate-600 uppercase">
                        Product Details
                      </th>
                      <th className="px-4 py-3.5 text-[11px] font-black text-slate-600 uppercase">
                        Incident / Cause
                      </th>
                      <th className="px-3 py-3.5 text-[11px] font-black text-slate-600 uppercase text-center w-14">
                        Sign
                      </th>
                      <th className="px-4 py-3.5 text-[11px] font-black text-slate-600 uppercase text-right">
                        Qty &amp; Final Stock
                      </th>
                      <th className="px-3 py-3.5 text-[11px] font-black text-slate-600 uppercase text-center w-24">
                        Status
                      </th>
                      <th className="px-4 py-3.5 text-[11px] font-black text-slate-600 uppercase text-right w-40">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {isLoading ? (
                      <tr>
                        <td colSpan={8} className="p-10 text-center">
                          <Loader2 size={24} className="animate-spin text-rose-600 mx-auto" />
                        </td>
                      </tr>
                    ) : paginatedLogs.length === 0 ? (
                      <tr>
                        <td
                          colSpan={8}
                          className="p-10 text-center text-sm text-slate-500 font-semibold"
                        >
                          No gap or damage records found matching your filters.
                        </td>
                      </tr>
                    ) : (
                      paginatedLogs.map((txn) => {
                        const isCancelled = txn.status === 'Cancelled';
                        const txnId = `TXN-${txn.id.split('-')[0].toUpperCase()}`;
                        const isLpg = String(txn.products?.product_type || '')
                          .toUpperCase()
                          .includes('LPG');

                        return (
                          <tr
                            key={txn.archive_id || txn.id}
                            className={`transition-colors group ${
                              isCancelled
                                ? 'bg-rose-50/45 hover:bg-rose-50/70 opacity-80'
                                : 'hover:bg-slate-50'
                            }`}
                          >
                            <td className="px-4 py-3 align-top">
                              <p className="font-extrabold text-slate-900 text-sm">
                                {formatGmt6DisplayDate(txn.created_at)}
                              </p>
                              <p className="text-[10px] text-slate-400 font-semibold">
                                {formatGmt6DisplayTime(txn.created_at)}
                              </p>
                              <p
                                className={`text-[10px] font-mono font-bold mt-0.5 ${
                                  isCancelled ? 'text-rose-600 line-through' : 'text-indigo-600'
                                }`}
                              >
                                {txnId}
                              </p>
                              {txn.reference_no && (
                                <p className="text-[9.5px] text-slate-500 mt-0.5 font-semibold">
                                  Ref: {txn.reference_no}
                                </p>
                              )}
                            </td>

                            <td className="px-4 py-3 align-top">
                              <p className="font-bold text-slate-900 text-sm">
                                {txn.warehouses?.name || 'Unknown'}
                              </p>
                              <p className="text-[10px] text-slate-500 font-mono mt-0.5">
                                Code: {txn.warehouses?.code || 'N/A'}
                              </p>
                            </td>

                            <td className="px-4 py-3 align-top">
                              <span
                                className={`text-[8.5px] font-black px-1.5 py-0.5 rounded border mb-1 inline-block uppercase ${
                                  isLpg
                                    ? 'bg-orange-50 text-orange-700 border-orange-200'
                                    : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                }`}
                              >
                                {txn.products?.product_type || 'NFI'}
                              </span>
                              <p
                                className={`font-extrabold text-sm ${
                                  isCancelled ? 'text-slate-600 line-through' : 'text-slate-900'
                                }`}
                              >
                                {txn.products?.name || 'Unknown'}
                              </p>
                              <p className="text-[10px] text-slate-500 font-mono mt-0.5">
                                Code: {txn.products?.code || 'N/A'}
                              </p>
                            </td>

                            <td className="px-4 py-3 align-top max-w-[260px]">
                              <span className="text-[8.5px] font-black bg-rose-50 text-rose-700 px-2 py-0.5 rounded border border-rose-200 inline-block mb-1 uppercase">
                                DAMAGE / LOSS
                              </span>
                              <p className="text-xs text-slate-700 font-semibold whitespace-pre-wrap [overflow-wrap:anywhere]">
                                {txn.remarks || '-'}
                              </p>
                              {isCancelled && txn.cancelled_by_email && (
                                <p className="text-[9.5px] text-emerald-700 font-bold mt-1">
                                  Restored by: {txn.cancelled_by_email}
                                  {txn.cancelled_at
                                    ? ` (${formatGmt6DisplayDate(txn.cancelled_at)})`
                                    : ''}
                                </p>
                              )}
                            </td>

                            <td className="px-3 py-3 align-top text-center">
                              <span
                                className={`inline-flex items-center justify-center w-7 h-7 rounded-lg font-black text-sm border mt-0.5 ${
                                  isCancelled
                                    ? 'bg-emerald-100 text-emerald-700 border-emerald-300'
                                    : 'bg-rose-100 text-rose-700 border-rose-200'
                                }`}
                                title={isCancelled ? 'Restored (+)' : 'Deducted Loss (-)'}
                              >
                                {isCancelled ? '+' : '-'}
                              </span>
                            </td>

                            <td className="px-4 py-3 text-right align-top whitespace-nowrap">
                              <div className="flex flex-col items-end justify-start">
                                <div className="flex items-baseline space-x-1">
                                  <span
                                    className={`font-black text-lg tabular-nums ${
                                      isCancelled
                                        ? 'text-slate-500 line-through'
                                        : 'text-rose-600'
                                    }`}
                                  >
                                    {txn.quantity.toLocaleString()}
                                  </span>
                                  <span className="text-[10px] text-slate-500 uppercase font-bold">
                                    {txn.products?.unit_type || 'pcs'}
                                  </span>
                                </div>
                                {typeof txn.balance_after === 'number' && (
                                  <span className="text-[9.5px] font-black font-mono bg-blue-50 text-blue-800 px-2 py-0.5 rounded border border-blue-200 mt-1 inline-block tabular-nums">
                                    Final: {txn.balance_after.toLocaleString()}
                                  </span>
                                )}
                              </div>
                            </td>

                            <td className="px-3 py-3 align-top text-center">
                              <span
                                className={`text-[10px] font-black px-2.5 py-1 rounded-full border inline-block mt-1 ${
                                  isCancelled
                                    ? 'bg-rose-100 text-rose-700 border-rose-300'
                                    : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                }`}
                              >
                                {isCancelled ? 'Cancelled' : 'Completed'}
                              </span>
                            </td>

                            <td className="px-4 py-3 text-right align-top">
                              <div className="flex justify-end items-center space-x-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedTxnDetails(txn);
                                    setDetailsModalOpen(true);
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 rounded-lg text-[10px] font-extrabold border border-indigo-200 transition-colors cursor-pointer"
                                >
                                  <Eye size={12} />
                                  <span>Details</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={isCancelled}
                                  onClick={() => openEditModal(txn)}
                                  className={`p-1.5 rounded-lg transition-colors ${
                                    isCancelled
                                      ? 'text-slate-300 cursor-not-allowed'
                                      : 'text-indigo-600 hover:bg-indigo-50 cursor-pointer'
                                  }`}
                                  title={
                                    isCancelled ? 'Cancelled record' : 'Edit Quantity & Remarks'
                                  }
                                >
                                  <Edit3 size={15} />
                                </button>
                                <button
                                  type="button"
                                  disabled={isCancelled}
                                  onClick={() => {
                                    setTxnToRevert(txn);
                                    setRevertModalOpen(true);
                                  }}
                                  className={`p-1.5 rounded-lg transition-colors ${
                                    isCancelled
                                      ? 'text-slate-300 cursor-not-allowed'
                                      : 'text-rose-500 hover:bg-rose-50 cursor-pointer'
                                  }`}
                                  title={
                                    isCancelled ? 'Already cancelled' : 'Cancel & Restore Stock'
                                  }
                                >
                                  <Trash2 size={15} />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {/* Pagination Controls */}
              {totalPages > 1 && (
                <div className="p-4 border-t border-slate-200 bg-slate-50 rounded-b-2xl flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-slate-500 font-semibold">
                    Showing{' '}
                    <span className="font-black text-slate-900">
                      {(currentPage - 1) * itemsPerPage + 1}
                    </span>{' '}
                    to{' '}
                    <span className="font-black text-slate-900">
                      {Math.min(currentPage * itemsPerPage, filteredLogs.length)}
                    </span>{' '}
                    of <span className="font-black text-slate-900">{filteredLogs.length}</span>{' '}
                    records
                  </p>

                  <div className="flex items-center space-x-1">
                    <button
                      type="button"
                      onClick={handlePrevPage}
                      disabled={currentPage === 1}
                      className="px-3 py-1.5 border border-slate-200 bg-white rounded-lg text-xs font-bold text-slate-700 disabled:opacity-45 hover:bg-slate-100 cursor-pointer"
                    >
                      Prev
                    </button>
                    {displayedPages.map((page) => (
                      <button
                        key={page}
                        type="button"
                        onClick={() => setCurrentPage(page)}
                        className={`w-8 h-8 rounded-lg text-xs font-black transition-colors cursor-pointer ${
                          currentPage === page
                            ? 'bg-rose-600 text-white shadow-xs'
                            : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {page}
                      </button>
                    ))}
                    {currentChunkEndPage < totalPages && (
                      <button
                        type="button"
                        onClick={handleLoadMoreChunk}
                        className="px-3 py-1.5 bg-indigo-50 text-indigo-700 text-xs font-bold rounded-lg hover:bg-indigo-100 ml-1 cursor-pointer"
                      >
                        See More...
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleNextPage}
                      disabled={currentPage === totalPages}
                      className="px-3 py-1.5 border border-slate-200 bg-white rounded-lg text-xs font-bold text-slate-700 disabled:opacity-45 hover:bg-slate-100 ml-1 cursor-pointer"
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {/* --- SPORTY CONFIRM DEDUCTION MODAL (SINGLE SMOOTH SCROLL) --- */}
      {confirmSaveOpen && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4"
          onClick={() => !isSubmitting && setConfirmSaveOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-3xl p-[2px] bg-gradient-to-br from-rose-500 via-orange-400 to-amber-400 wh-flow-border shadow-2xl animate-in zoom-in-95"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-white w-full rounded-[22px] overflow-hidden flex flex-col max-h-[88vh]">
              <div className="p-5 bg-gradient-to-r from-slate-950 via-rose-950 to-red-950 text-white flex justify-between items-center shrink-0">
                <div>
                  <h3 className="font-black text-base tracking-tight">
                    Confirm Gap / Damage Deduction
                  </h3>
                  <p className="text-xs font-bold text-rose-200 mt-0.5">
                    {selectedWhObj?.name || 'Warehouse'} •{' '}
                    <span className="text-amber-300">
                      {formatGmt6DisplayDate(`${entryDate}T12:00:00+06:00`)}
                    </span>
                  </p>
                </div>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => setConfirmSaveOpen(false)}
                  className="p-1.5 bg-white/15 hover:bg-white/25 rounded-xl text-white cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="p-5 overflow-y-auto flex-1 space-y-3.5 text-xs custom-scrollbar">
                <div className="grid grid-cols-2 gap-2.5 bg-gradient-to-r from-rose-50/70 via-white to-amber-50/60 p-3.5 rounded-2xl border border-rose-200/80">
                  <div>
                    <span className="text-[10px] font-black text-slate-400 uppercase block">
                      Incident Category
                    </span>
                    <span className="font-black text-rose-700">{incidentType}</span>
                  </div>
                  <div>
                    <span className="text-[10px] font-black text-slate-400 uppercase block">
                      Reported By / Ref
                    </span>
                    <span className="font-extrabold text-slate-900">
                      {reportedBy || 'N/A'} {referenceNo ? `(${referenceNo})` : ''}
                    </span>
                  </div>
                  {remarks.trim() && (
                    <div className="col-span-2 pt-2 border-t border-rose-200/60">
                      <span className="text-[10px] font-black text-slate-400 uppercase block">
                        Cause / Remarks
                      </span>
                      <span className="font-semibold text-slate-800 break-words">{remarks}</span>
                    </div>
                  )}
                </div>

                <div className="border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
                  <div className="px-3.5 py-2.5 bg-slate-900 text-white flex justify-between text-[10px] font-black uppercase tracking-wider">
                    <span>Items to Deduct ({bagItems.length})</span>
                    <span className="text-rose-300">
                      Total Loss: -{bagTotalLoss.toLocaleString()}
                    </span>
                  </div>
                  <div className="divide-y divide-white">
                    {bagItems.map((item, idx) => (
                      <div
                        key={item.product_id}
                        className={`px-3.5 py-2.5 flex items-center justify-between gap-2 border-l-4 ${
                          CONFIRM_ROW_TINTS[idx % CONFIRM_ROW_TINTS.length]
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="font-extrabold text-slate-900 truncate">{item.name}</p>
                          <p className="text-[10px] font-mono text-slate-500">{item.code || '-'}</p>
                        </div>
                        <span className="font-black text-rose-700 bg-white/90 border border-rose-200 px-2.5 py-0.5 rounded-lg shrink-0 tabular-nums">
                          -{Number(item.qty).toLocaleString()} {item.unit_type}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="p-4 bg-slate-50 border-t border-slate-200 flex flex-col gap-2.5 shrink-0">
                <WarehouseLaserButton
                  variant="amber"
                  disabled={isSubmitting}
                  loading={isSubmitting}
                  loadingText="Deducting Stock Atomically..."
                  label="Yes, Confirm & Deduct Stock"
                  icon={<ShieldCheck size={16} className="text-yellow-300" />}
                  onClick={handleConfirmLossDeduction}
                />
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => setConfirmSaveOpen(false)}
                  className="w-full py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 font-bold text-xs cursor-pointer"
                >
                  Back to Edit
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* --- INTERACTIVE DAMAGE SHIELD GRAPHICAL SUCCESS MODAL --- */}
      <WarehouseSuccessModal payload={successPopup} onClose={() => setSuccessPopup(null)} />

      {/* --- INTERACTIVE GRAPHICAL EDIT / CANCEL CHANGE SUMMARY MODAL --- */}
      <WarehouseMutationSuccessModal
        payload={mutationPopup}
        onClose={() => setMutationPopup(null)}
      />

      {/* --- DETAILS MODAL --- */}
      {detailsModalOpen && selectedTxnDetails && (
        <div
          className="fixed inset-0 z-[105] flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4"
          onClick={() => setDetailsModalOpen(false)}
        >
          <div
            className="bg-white w-full max-w-md rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 bg-gradient-to-r from-slate-950 via-rose-950 to-slate-900 text-white flex justify-between items-center shrink-0">
              <div>
                <h3 className="font-black text-base">Incident Details</h3>
                <p className="text-[10.5px] text-amber-300 font-mono font-bold mt-0.5">
                  TXN-{selectedTxnDetails.id.split('-')[0].toUpperCase()} •{' '}
                  {selectedTxnDetails.status === 'Cancelled' ? 'CANCELLED' : 'COMPLETED'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailsModalOpen(false)}
                className="text-white bg-white/15 hover:bg-white/25 p-1.5 rounded-lg cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            <div className="p-5 space-y-4 overflow-y-auto custom-scrollbar">
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-3">
                <div className="flex justify-between gap-2">
                  <div>
                    <p className="text-[10px] font-bold text-slate-400 uppercase">Warehouse</p>
                    <p className="font-extrabold text-slate-900 text-sm">
                      {selectedTxnDetails.warehouses?.name || 'Unknown'}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[10px] font-bold text-slate-400 uppercase">
                      Date &amp; Time (GMT+6)
                    </p>
                    <p className="font-bold text-slate-800 text-xs">
                      {formatGmt6DateTime(selectedTxnDetails.created_at)}
                    </p>
                  </div>
                </div>
                <div className="pt-3 border-t border-slate-200 flex justify-between items-center gap-2">
                  <div>
                    <p className="text-[10px] font-bold text-slate-400 uppercase">
                      Affected Product
                    </p>
                    <p className="font-extrabold text-slate-900 text-sm">
                      {selectedTxnDetails.products?.name}
                    </p>
                    <p className="text-[10px] text-slate-500 font-mono">
                      Code: {selectedTxnDetails.products?.code || '-'}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-[10px] font-bold text-rose-600 uppercase">
                      {selectedTxnDetails.status === 'Cancelled'
                        ? 'Restored Qty'
                        : 'Deducted Loss'}
                    </p>
                    <p
                      className={`font-black text-lg tabular-nums ${
                        selectedTxnDetails.status === 'Cancelled'
                          ? 'text-emerald-600'
                          : 'text-rose-600'
                      }`}
                    >
                      {selectedTxnDetails.status === 'Cancelled' ? '+' : '-'}
                      {selectedTxnDetails.quantity.toLocaleString()}{' '}
                      <span className="text-xs text-slate-500">
                        {selectedTxnDetails.products?.unit_type || 'pcs'}
                      </span>
                    </p>
                    {typeof selectedTxnDetails.balance_after === 'number' && (
                      <span className="inline-block mt-1 text-[10px] font-mono font-black px-2 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200">
                        Final Stock: {selectedTxnDetails.balance_after.toLocaleString()}
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <div>
                <p className="text-[10px] font-extrabold text-slate-500 uppercase mb-1">
                  Incident Cause &amp; Remarks
                </p>
                <p className="text-xs font-semibold text-slate-700 bg-rose-50/60 p-3 rounded-xl border border-rose-200 whitespace-pre-wrap">
                  {selectedTxnDetails.remarks || '-'}
                </p>
              </div>
              <div className="text-[10px] text-slate-500 font-mono border-t border-slate-100 pt-3 space-y-1">
                <p>Logged By: {selectedTxnDetails.created_by_email || 'System'}</p>
                {selectedTxnDetails.status === 'Cancelled' &&
                selectedTxnDetails.cancelled_by_email ? (
                  <p className="text-rose-600 font-bold">
                    Cancelled / Restored By: {selectedTxnDetails.cancelled_by_email} (
                    {formatGmt6DateTime(selectedTxnDetails.cancelled_at)})
                  </p>
                ) : (
                  selectedTxnDetails.updated_by_email && (
                    <p>
                      Last Edited By: {selectedTxnDetails.updated_by_email} (
                      {formatGmt6DateTime(selectedTxnDetails.updated_at)})
                    </p>
                  )
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* --- EDIT MODAL (WITH INTERACTIVE RED MAX-CAPACITY VALIDATION, NO AUTO-CLAMP) --- */}
      {editModalOpen && editingTxn && (
        <div
          className="fixed inset-0 z-[105] flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4"
          onClick={() => !isSubmitting && setEditModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-3xl p-[2px] bg-gradient-to-br from-indigo-400 via-cyan-400 to-rose-400 wh-flow-border shadow-2xl animate-in zoom-in-95"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-white w-full rounded-[22px] overflow-hidden flex flex-col">
              <div className="p-5 bg-gradient-to-r from-slate-950 via-indigo-950 to-slate-900 text-white flex justify-between items-center">
                <div>
                  <h3 className="font-black text-base">Edit Loss / Damage Record</h3>
                  <p className="text-[10.5px] text-cyan-300 font-mono font-bold mt-0.5">
                    TXN-{editingTxn.id.split('-')[0].toUpperCase()}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => setEditModalOpen(false)}
                  className="text-white bg-white/15 hover:bg-white/25 p-1.5 rounded-lg cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>
              <form onSubmit={handleSaveEdit} className="p-5 space-y-4">
                <div
                  className={`p-3.5 rounded-xl border transition-colors ${
                    isEditOverMax
                      ? 'bg-rose-50 border-rose-300'
                      : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <p className="text-sm font-black text-slate-900">{editingTxn.products?.name}</p>
                  <p className="text-[11px] font-semibold text-slate-600">
                    {editingTxn.warehouses?.name}
                  </p>
                  <p className="text-[10px] font-bold text-slate-500 uppercase mt-1.5">
                    {loadingEditStock ? (
                      'Checking live warehouse stock...'
                    ) : (
                      <>
                        Max Allowed Capacity:{' '}
                        <span
                          className={`font-black ${
                            isEditOverMax ? 'text-rose-700' : 'text-emerald-700'
                          }`}
                        >
                          {editMaxCapacity.toLocaleString()}
                        </span>{' '}
                        {editingTxn.products?.unit_type}
                        <span className="text-slate-400 font-normal ml-1 normal-case">
                          (In Stock: {editCurrentStock.toLocaleString()} + Logged Loss:{' '}
                          {editingTxn.quantity.toLocaleString()})
                        </span>
                      </>
                    )}
                  </p>
                </div>

                <div>
                  <label className="block text-[10px] font-extrabold text-slate-600 uppercase mb-1.5">
                    Adjusted Loss Quantity
                  </label>
                  <div className="flex items-center space-x-2">
                    <input
                      type="number"
                      inputMode="numeric"
                      min={1}
                      value={editQty}
                      onChange={(e) => {
                        const raw = e.target.value;
                        const parsed = parseInt(raw, 10);
                        setEditQty(raw === '' || isNaN(parsed) ? '' : Math.max(0, parsed));
                      }}
                      onWheel={(e) => e.currentTarget.blur()}
                      onKeyDown={preventArrowStep}
                      required
                      className={`w-full px-4 py-2.5 rounded-xl text-base font-black font-mono outline-none text-right transition-all ${NO_SPINNER_CLS} ${
                        isEditOverMax
                          ? 'bg-rose-50 border-2 border-rose-600 text-rose-700 ring-2 ring-rose-200'
                          : 'bg-white border-2 border-slate-300 text-slate-950 focus:border-indigo-500'
                      }`}
                    />
                    <span className="text-xs font-bold text-slate-500 uppercase w-12">
                      {editingTxn.products?.unit_type || 'pcs'}
                    </span>
                  </div>

                  {isEditOverMax && (
                    <div className="mt-2 px-3 py-2 rounded-xl bg-rose-600 text-white text-[11px] font-extrabold flex items-center gap-1.5 shadow-sm animate-in fade-in">
                      <AlertTriangle size={13} className="text-amber-300 shrink-0" />
                      <span>
                        Cannot exceed max allowed capacity ({editMaxCapacity.toLocaleString()}{' '}
                        {editingTxn.products?.unit_type || 'pcs'}).
                      </span>
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-[10px] font-extrabold text-slate-600 uppercase mb-1.5">
                    Incident Cause / Remarks
                  </label>
                  <textarea
                    rows={3}
                    value={editRemarks}
                    onChange={(e) => setEditRemarks(e.target.value)}
                    required
                    className="w-full px-3.5 py-2.5 bg-white border-2 border-slate-200 rounded-xl text-xs font-semibold text-slate-900 outline-none focus:border-indigo-500 resize-none custom-scrollbar"
                  />
                </div>

                <WarehouseLaserButton
                  type="submit"
                  variant="indigo"
                  disabled={isSubmitting || loadingEditStock || isEditOverMax}
                  loading={isSubmitting}
                  loadingText="Updating Atomically..."
                  label="Save Changes & Adjust Stock"
                  icon={<Edit3 size={15} className="text-cyan-300" />}
                />
              </form>
            </div>
          </div>
        </div>
      )}

      {/* --- CANCEL & RESTORE CONFIRMATION MODAL --- */}
      {revertModalOpen && txnToRevert && (
        <div
          className="fixed inset-0 z-[105] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4"
          onClick={() => !isSubmitting && setRevertModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-3xl p-[2px] bg-gradient-to-br from-emerald-400 via-teal-400 to-rose-400 wh-flow-fast shadow-2xl animate-in zoom-in-95"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-white w-full rounded-[22px] overflow-hidden flex flex-col">
              <div className="p-5 bg-gradient-to-r from-slate-950 via-rose-950 to-red-950 text-white flex justify-between items-center">
                <h3 className="font-black text-base">Cancel &amp; Restore Stock</h3>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => setRevertModalOpen(false)}
                  className="text-white bg-white/15 hover:bg-white/25 p-1.5 rounded-lg cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>
              <div className="p-6 text-center space-y-4">
                <div className="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-2xl flex items-center justify-center mx-auto shadow-inner">
                  <RotateCcw size={28} />
                </div>
                <div>
                  <h4 className="text-base font-black text-slate-900 mb-1.5">
                    Restore Damaged Stock?
                  </h4>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Cancelling this incident will restore{' '}
                    <strong className="text-emerald-700">
                      +{txnToRevert.quantity.toLocaleString()} {txnToRevert.products?.unit_type}
                    </strong>{' '}
                    of <strong className="text-slate-900">{txnToRevert.products?.name}</strong>{' '}
                    back to{' '}
                    <strong className="text-slate-900">{txnToRevert.warehouses?.name}</strong> and
                    archive this record as <strong>Cancelled</strong> for future reference.
                  </p>
                </div>

                <div className="space-y-2 pt-1">
                  <WarehouseLaserButton
                    variant="emerald"
                    disabled={isSubmitting}
                    loading={isSubmitting}
                    loadingText="Restoring Stock..."
                    label="Yes, Cancel & Restore Stock"
                    icon={<RotateCcw size={15} className="text-emerald-300" />}
                    onClick={confirmRevert}
                  />
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => setRevertModalOpen(false)}
                    className="w-full bg-slate-100 text-slate-700 hover:bg-slate-200 font-bold py-2.5 rounded-xl text-xs transition-all cursor-pointer"
                  >
                    Keep Record
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}