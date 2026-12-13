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
  ArrowRight,
  ArrowRightLeft,
  Building2,
  CheckCircle2,
  Edit3,
  Eye,
  FileSpreadsheet,
  FileText,
  Layers,
  Loader2,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Truck,
  X,
  XCircle,
} from 'lucide-react';

interface WarehouseLite {
  id: string;
  name: string;
  code: string | null;
}

interface PartnerLite {
  id: string;
  name: string;
  type: string | null;
}

interface ProductMeta {
  id: string;
  name: string;
  code: string;
  unit_type: string;
  product_type: string;
  sort_order?: number;
}

interface StockItem {
  id: string;
  warehouse_id: string;
  product_id: string;
  quantity: number;
  last_updated: string | null;
  products: ProductMeta;
}

interface TransferLineItem {
  id: string;
  product_id: string;
  quantity: number;
  source_balance_after?: number | null;
  dest_balance_after?: number | null;
  products?: {
    name: string;
    code: string | null;
    unit_type: string | null;
    product_type: string | null;
  } | null;
}

interface TransferRecord {
  id: string;
  reference_no: string | null;
  from_warehouse_id: string;
  to_warehouse_id: string | null;
  to_partner_id: string | null;
  destination_type: 'WH' | 'PARTNER' | 'CONTINGENCY' | string;
  transfer_date: string | null;
  created_at: string;
  remarks: string | null;
  status: string;
  created_by_email?: string | null;
  updated_by_email?: string | null;
  updated_at?: string | null;
  can_manage?: boolean;
  from_warehouse?: WarehouseLite | null;
  to_warehouse?: WarehouseLite | null;
  to_partner?: PartnerLite | null;
  stock_transfer_items?: TransferLineItem[];
}

interface EditItemRow {
  id: string;
  product_id: string;
  quantity: number | '';
  original_qty: number;
  current_stock: number;
  max_capacity: number;
  dest_stock: number | null;
  products: {
    name: string;
    code: string | null;
    unit_type: string | null;
    product_type?: string | null;
  };
}

const NO_SPINNER_CLS =
  '[appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none';

const CONFIRM_ROW_TINTS = [
  'bg-indigo-50/85 border-l-indigo-500',
  'bg-sky-50/85 border-l-sky-500',
  'bg-emerald-50/85 border-l-emerald-500',
  'bg-amber-50/85 border-l-amber-500',
  'bg-violet-50/85 border-l-violet-500',
  'bg-pink-50/85 border-l-pink-500',
];

const DEST_TYPE_OPTIONS: {
  key: 'WH' | 'PARTNER' | 'CONTINGENCY';
  label: string;
  activeCls: string;
}[] = [
  {
    key: 'WH',
    label: 'Another Warehouse',
    activeCls:
      'bg-gradient-to-r from-indigo-600 to-blue-600 text-white border-indigo-600 shadow-sm',
  },
  {
    key: 'PARTNER',
    label: 'Partner / NGO',
    activeCls:
      'bg-gradient-to-r from-emerald-600 to-teal-600 text-white border-emerald-600 shadow-sm',
  },
  {
    key: 'CONTINGENCY',
    label: 'Contingency Stock',
    activeCls:
      'bg-gradient-to-r from-amber-500 to-orange-500 text-white border-amber-500 shadow-sm',
  },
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
  const str = String(iso).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  const dt = new Date(str);
  if (isNaN(dt.getTime())) return str.split('T')[0] || '';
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

function generateClientRequestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `wh-transfer-${crypto.randomUUID()}`;
  }
  return `wh-transfer-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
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

export default function ProductTransferPage() {
  const [warehouses, setWarehouses] = useState<WarehouseLite[]>([]);
  const [allWarehouses, setAllWarehouses] = useState<WarehouseLite[]>([]);
  const [partners, setPartners] = useState<PartnerLite[]>([]);
  const [allInventory, setAllInventory] = useState<StockItem[]>([]);
  const [recentTransfers, setRecentTransfers] = useState<TransferRecord[]>([]);
  const [noWhAssigned, setNoWhAssigned] = useState<boolean>(false);

  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [exportingExcel, setExportingExcel] = useState<boolean>(false);
  const [msg, setMsg] = useState<{ text: string; type: 'success' | 'error' | '' }>({
    text: '',
    type: '',
  });

  // Form States
  const [transferDate, setTransferDate] = useState<string>('');
  const [sourceWh, setSourceWh] = useState<string>('');
  const [destType, setDestType] = useState<'WH' | 'PARTNER' | 'CONTINGENCY'>('WH');
  const [destId, setDestId] = useState<string>('');
  const [remarks, setRemarks] = useState<string>('');
  const [referenceNo, setReferenceNo] = useState<string>('');

  // Reusable Builder States
  const [transferItems, setTransferItems] = useState<BuilderBagItem[]>([]);
  const [productSearch, setProductSearch] = useState<string>('');

  // Confirm, Graphical Create Success & Edit/Cancel Mutation Popups
  const [confirmTransferOpen, setConfirmTransferOpen] = useState<boolean>(false);
  const [pendingClientReqId, setPendingClientReqId] = useState<string>('');
  const [successPopup, setSuccessPopup] = useState<WarehouseSuccessPayload | null>(null);
  const [mutationPopup, setMutationPopup] = useState<WarehouseMutationPayload | null>(null);

  // History Filters & Pagination
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [historyWhFilter, setHistoryWhFilter] = useState<string>('ALL');
  const [historyDateFilter, setHistoryDateFilter] = useState<string>('');
  const [historyStatusFilter, setHistoryStatusFilter] = useState<'ALL' | 'Completed' | 'Cancelled'>(
    'ALL'
  );
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageChunk, setPageChunk] = useState<number>(0);
  const itemsPerPage = 5;

  // Edit Modal States
  const [editModalOpen, setEditModalOpen] = useState<boolean>(false);
  const [transferToEdit, setTransferToEdit] = useState<TransferRecord | null>(null);
  const [editDate, setEditDate] = useState<string>('');
  const [editRemarks, setEditRemarks] = useState<string>('');
  const [editItems, setEditItems] = useState<EditItemRow[]>([]);
  const [loadingEditItems, setLoadingEditItems] = useState<boolean>(false);

  // Cancel & Details Modals
  const [cancelModalOpen, setCancelModalOpen] = useState<boolean>(false);
  const [transferToCancel, setTransferToCancel] = useState<TransferRecord | null>(null);

  const [detailsModalOpen, setDetailsModalOpen] = useState<boolean>(false);
  const [selectedTransferDetails, setSelectedTransferDetails] = useState<TransferRecord | null>(
    null
  );

  const showMessage = (text: string, type: 'success' | 'error' = 'success') => {
    setMsg({ text, type });
    setTimeout(() => setMsg({ text: '', type: '' }), 4500);
  };

  const fetchTransferData = useCallback(async () => {
    setIsLoading(true);
    try {
      const headers = buildAuthHeaders();
      const res = await fetch('/api/warehouse/transfer', {
        headers,
        cache: 'no-store',
      });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load transfer module data.');

      const allowedWhs: WarehouseLite[] = data.warehouses || [];
      setWarehouses(allowedWhs);
      setAllWarehouses(data.all_warehouses || []);
      setPartners(data.partners || []);
      setAllInventory(data.inventory || []);
      setRecentTransfers(data.transfers || []);
      setNoWhAssigned(Boolean(data.no_wh_assigned));

      if (data.today_gmt6) {
        setTransferDate((prev) => prev || data.today_gmt6);
      }

      if (allowedWhs.length > 0) {
        setSourceWh((prev) =>
          prev && allowedWhs.some((w) => w.id === prev) ? prev : allowedWhs[0].id
        );
      }
    } catch (err: any) {
      showMessage(err?.message || 'Error loading transfer data.', 'error');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    setTransferDate(getTodayGmt6());
    fetchTransferData();
  }, [fetchTransferData]);

  useEffect(() => {
    setCurrentPage(1);
    setPageChunk(0);
  }, [searchQuery, historyWhFilter, historyDateFilter, historyStatusFilter]);

  const handleSelectSourceWh = (whId: string) => {
    setSourceWh(whId);
    setTransferItems([]);
    setProductSearch('');
    if (destType === 'WH' && destId === whId) {
      setDestId('');
    }
  };

  const availableStock = useMemo(() => {
    if (!sourceWh) return [];
    return allInventory.filter((item) => item.warehouse_id === sourceWh && item.quantity > 0);
  }, [allInventory, sourceWh]);

  const filteredAvailableItems: BuilderAvailableItem[] = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    const list = !q
      ? availableStock
      : availableStock.filter(
          (stock) =>
            (stock.products?.name || '').toLowerCase().includes(q) ||
            (stock.products?.code || '').toLowerCase().includes(q) ||
            (stock.products?.product_type || '').toLowerCase().includes(q) ||
            (stock.products?.unit_type || '').toLowerCase().includes(q)
        );
    return list.map((stock) => ({
      id: stock.id,
      product_id: stock.product_id,
      name: stock.products?.name || 'Unknown Product',
      code: stock.products?.code || '',
      unit_type: stock.products?.unit_type || 'pcs',
      product_type: stock.products?.product_type || 'NFI',
      available_qty: stock.quantity,
    }));
  }, [availableStock, productSearch]);

  const handleAddToBag = (item: BuilderAvailableItem) => {
    if (transferItems.some((b) => b.product_id === item.product_id)) return;
    setTransferItems((prev) => [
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

  // NO AUTO-CLAMP: keep user's typed value intact so WarehouseProductBuilder highlights red border + error
  const handleUpdateTransferQty = (productId: string, qtyStr: string) => {
    setTransferItems((prev) =>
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
    setTransferItems((prev) => prev.filter((i) => i.product_id !== productId));
  };

  const overMaxBagItems = useMemo(
    () =>
      transferItems.filter(
        (i) => typeof i.max_qty === 'number' && i.qty !== '' && Number(i.qty) > i.max_qty
      ),
    [transferItems]
  );

  const editOverMaxCount = useMemo(
    () => editItems.filter((i) => i.quantity !== '' && Number(i.quantity) > i.max_capacity).length,
    [editItems]
  );

  const handleInitiateTransfer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferDate) {
      showMessage('Please select a transfer date.', 'error');
      return;
    }
    if (!sourceWh || transferItems.length === 0) {
      showMessage('Please select a source warehouse and add at least one item.', 'error');
      return;
    }
    if ((destType === 'WH' || destType === 'PARTNER') && !destId) {
      showMessage('Please select the target destination first.', 'error');
      return;
    }
    if (destType === 'WH' && destId === sourceWh) {
      showMessage('Source and destination warehouse cannot be the same.', 'error');
      return;
    }
    if (transferItems.some((i) => !i.qty || Number(i.qty) <= 0)) {
      showMessage('Transfer quantities must be greater than 0 for all items.', 'error');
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
    setConfirmTransferOpen(true);
  };

  const handleConfirmDirectTransfer = async () => {
    if (isSubmitting) return;
    setIsSubmitting(true);

    try {
      const headers = buildAuthHeaders();
      const res = await fetch('/api/warehouse/transfer', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({
          action: 'create',
          payload: {
            client_request_id: pendingClientReqId || generateClientRequestId(),
            from_warehouse_id: sourceWh,
            destination_type: destType,
            to_warehouse_id: destType === 'WH' ? destId : null,
            to_partner_id: destType === 'PARTNER' ? destId : null,
            transfer_date: transferDate,
            reference_no: referenceNo.trim() || null,
            remarks: remarks.trim() || null,
            items: transferItems.map((i) => ({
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
      if (!res.ok) throw new Error(data.error || 'Transfer failed.');

      const srcName = warehouses.find((w) => w.id === sourceWh)?.name || 'Source Warehouse';
      const dstLabel =
        destType === 'WH'
          ? allWarehouses.find((w) => w.id === destId)?.name || 'Target Warehouse'
          : destType === 'PARTNER'
          ? partners.find((p) => p.id === destId)?.name || 'Target Partner'
          : 'Contingency Stock';
      const dstCaption =
        destType === 'WH'
          ? 'Destination Warehouse'
          : destType === 'PARTNER'
          ? 'Issued to Partner / NGO'
          : 'Issued to Contingency';

      const sourceFinalMap: Record<string, number> =
        data?.final_stocks?.source && typeof data.final_stocks.source === 'object'
          ? data.final_stocks.source
          : {};

      const totalQty = transferItems.reduce((s, i) => s + (Number(i.qty) || 0), 0);
      const snapshotItems = transferItems.map((i) => ({
        id: i.product_id,
        name: i.name,
        code: i.code,
        qty: Number(i.qty) || 0,
        unit: i.unit_type,
        productType: i.product_type,
        finalStock:
          typeof sourceFinalMap[i.product_id] === 'number'
            ? sourceFinalMap[i.product_id]
            : null,
      }));
      const refSnapshot = referenceNo.trim() || null;

      setConfirmTransferOpen(false);
      setSuccessPopup({
        mode: 'transfer',
        title: 'Stock Transfer Completed!',
        subtitle: `Atomically moved ${snapshotItems.length} item(s) across inventory ledgers.`,
        dateStr: formatGmt6DisplayDate(transferDate),
        txnCode: data?.data?.txn_code || null,
        referenceNo: refSnapshot,
        fromLabel: srcName,
        fromCaption: 'From (Source Warehouse)',
        toLabel: dstLabel,
        toCaption: dstCaption,
        totalQty,
        qtySign: '-',
        items: snapshotItems,
      });

      setDestId('');
      setRemarks('');
      setTransferItems([]);
      setReferenceNo('');
      setPendingClientReqId('');

      await fetchTransferData();
    } catch (err: any) {
      setConfirmTransferOpen(false);
      showMessage(err?.message || 'Transfer failed.', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const openCancelModal = (transfer: TransferRecord) => {
    if (transfer.status === 'Cancelled' || transfer.can_manage === false) return;
    setTransferToCancel(transfer);
    setCancelModalOpen(true);
  };

  const confirmCancelTransfer = async () => {
    if (!transferToCancel) return;
    setIsSubmitting(true);
    try {
      const headers = buildAuthHeaders();
      const res = await fetch('/api/warehouse/transfer', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({
          action: 'cancel',
          payload: { transfer_id: transferToCancel.id },
        }),
      });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to cancel transfer.');

      const snapTr = transferToCancel;
      const destName =
        snapTr.destination_type === 'WH'
          ? snapTr.to_warehouse?.name || 'Destination WH'
          : snapTr.destination_type === 'PARTNER'
          ? snapTr.to_partner?.name || 'Partner'
          : 'Contingency Stock';

      const apiChanges: any[] = Array.isArray(data.changes) ? data.changes : [];
      const mutationChanges =
        apiChanges.length > 0
          ? apiChanges.map((c) => ({
              itemName: c.item_name || 'Product',
              itemCode: c.item_code || null,
              unit: c.unit || 'pcs',
              oldQty: Number(c.old_qty) || 0,
              newQty: 0,
              stockDeltaSign: '+' as const,
              stockDeltaVal: Number(c.old_qty) || 0,
              finalStock:
                typeof c.source_final_stock === 'number' ? c.source_final_stock : null,
              secondaryFinalStock:
                typeof c.dest_final_stock === 'number' ? c.dest_final_stock : null,
              secondaryLabel: `${destName} Final Stock`,
            }))
          : (snapTr.stock_transfer_items || []).map((it) => ({
              itemName: it.products?.name || 'Product',
              itemCode: it.products?.code || null,
              unit: it.products?.unit_type || 'pcs',
              oldQty: Number(it.quantity) || 0,
              newQty: 0,
              stockDeltaSign: '+' as const,
              stockDeltaVal: Number(it.quantity) || 0,
              finalStock: null,
            }));

      setCancelModalOpen(false);
      setTransferToCancel(null);
      setMutationPopup({
        action: 'cancel',
        module: 'transfer',
        title: 'Transfer Cancelled & Stock Reverted!',
        subtitle:
          'All transferred units have been atomically restored back to the source warehouse.',
        txnCode: `TXN-${snapTr.id.split('-')[0].toUpperCase()}`,
        warehouseName: snapTr.from_warehouse?.name || 'Source Warehouse',
        secondaryWarehouseName: destName,
        dateStr: formatGmt6DisplayDate(snapTr.transfer_date || snapTr.created_at),
        changes: mutationChanges,
      });

      await fetchTransferData();
    } catch (err: any) {
      showMessage(err?.message || 'Failed to cancel transfer.', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const openEditModal = async (transfer: TransferRecord) => {
    if (transfer.status === 'Cancelled' || transfer.can_manage === false) return;

    setTransferToEdit(transfer);
    setEditDate(toGmt6DateKey(transfer.transfer_date || transfer.created_at));
    setEditRemarks(transfer.remarks || '');
    setEditItems([]);
    setLoadingEditItems(true);
    setEditModalOpen(true);

    try {
      const headers = buildAuthHeaders();
      const res = await fetch(
        `/api/warehouse/transfer?editTransferId=${encodeURIComponent(transfer.id)}`,
        { headers, cache: 'no-store' }
      );
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load transfer items.');
      setEditItems(data.items || []);
    } catch (err: any) {
      setEditModalOpen(false);
      showMessage(err?.message || 'Could not load transfer items for editing.', 'error');
    } finally {
      setLoadingEditItems(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferToEdit || transferToEdit.status === 'Cancelled') return;

    if (editItems.some((i) => !i.quantity || Number(i.quantity) <= 0)) {
      showMessage('All transferred items must have a valid quantity greater than 0.', 'error');
      return;
    }
    if (editOverMaxCount > 0) {
      showMessage(
        'One or more edited quantities exceed Source Max Capacity. Please reduce them first.',
        'error'
      );
      return;
    }

    setIsSubmitting(true);
    try {
      const headers = buildAuthHeaders();
      const res = await fetch('/api/warehouse/transfer', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({
          action: 'edit',
          payload: {
            transfer_id: transferToEdit.id,
            transfer_date: editDate,
            remarks: editRemarks.trim(),
            items: editItems.map((i) => ({
              id: i.id,
              quantity: Number(i.quantity),
            })),
          },
        }),
      });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update transfer.');

      const snapTr = transferToEdit;
      const destName =
        snapTr.destination_type === 'WH'
          ? snapTr.to_warehouse?.name || 'Destination WH'
          : snapTr.destination_type === 'PARTNER'
          ? snapTr.to_partner?.name || 'Partner'
          : 'Contingency Stock';

      const apiChanges: any[] = Array.isArray(data.changes) ? data.changes : [];
      const mutationChanges = apiChanges.map((c) => {
        const oldQ = Number(c.old_qty) || 0;
        const newQ = Number(c.new_qty) || 0;
        const srcDelta = oldQ - newQ;
        return {
          itemName: c.item_name || 'Product',
          itemCode: c.item_code || null,
          unit: c.unit || 'pcs',
          oldQty: oldQ,
          newQty: newQ,
          stockDeltaSign: (srcDelta > 0 ? '+' : srcDelta < 0 ? '-' : '') as '+' | '-' | '',
          stockDeltaVal: Math.abs(srcDelta),
          finalStock: typeof c.source_final_stock === 'number' ? c.source_final_stock : null,
          secondaryFinalStock:
            typeof c.dest_final_stock === 'number' ? c.dest_final_stock : null,
          secondaryLabel: `${destName} Final Stock`,
        };
      });

      setEditModalOpen(false);
      setMutationPopup({
        action: 'edit',
        module: 'transfer',
        title: 'Stock Transfer Updated!',
        subtitle: 'Quantities and balances at both warehouses have been re-adjusted atomically.',
        txnCode: `TXN-${snapTr.id.split('-')[0].toUpperCase()}`,
        warehouseName: snapTr.from_warehouse?.name || 'Source Warehouse',
        secondaryWarehouseName: destName,
        dateStr: formatGmt6DisplayDate(editDate),
        changes: mutationChanges,
        remarksBefore: snapTr.remarks,
        remarksAfter: editRemarks.trim() || null,
      });

      await fetchTransferData();
    } catch (err: any) {
      showMessage(err?.message || 'Error updating transfer.', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  // --- HISTORY FILTERING & PAGINATION ---
  const filteredTransfers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return recentTransfers.filter((t) => {
      const destName =
        t.destination_type === 'WH'
          ? t.to_warehouse?.name || ''
          : t.destination_type === 'PARTNER'
          ? t.to_partner?.name || ''
          : 'Contingency Stock';

      const statusNorm =
        t.status === 'Cancelled' || t.status === 'Rejected' ? 'Cancelled' : 'Completed';

      const txnCode = `txn-${t.id.split('-')[0]}`.toLowerCase();
      const productMatch = (t.stock_transfer_items || []).some(
        (i) =>
          (i.products?.name || '').toLowerCase().includes(q) ||
          (i.products?.code || '').toLowerCase().includes(q)
      );

      const searchMatch =
        !q ||
        txnCode.includes(q) ||
        t.id.toLowerCase().includes(q) ||
        (t.reference_no || '').toLowerCase().includes(q) ||
        productMatch ||
        (t.from_warehouse?.name || '').toLowerCase().includes(q) ||
        destName.toLowerCase().includes(q) ||
        (t.remarks || '').toLowerCase().includes(q);

      const whMatch =
        historyWhFilter === 'ALL' ||
        t.from_warehouse_id === historyWhFilter ||
        t.to_warehouse_id === historyWhFilter;

      const tDateKey = toGmt6DateKey(t.transfer_date || t.created_at);
      const dateMatch = !historyDateFilter || tDateKey === historyDateFilter;
      const statusMatch = historyStatusFilter === 'ALL' || statusNorm === historyStatusFilter;

      return searchMatch && whMatch && dateMatch && statusMatch;
    });
  }, [recentTransfers, searchQuery, historyWhFilter, historyDateFilter, historyStatusFilter]);

  const filteredCompletedUnits = useMemo(() => {
    return filteredTransfers.reduce((sum, t) => {
      if (t.status === 'Cancelled' || t.status === 'Rejected') return sum;
      const qty = (t.stock_transfer_items || []).reduce(
        (s, i) => s + (Number(i.quantity) || 0),
        0
      );
      return sum + qty;
    }, 0);
  }, [filteredTransfers]);

  const cancelledCountInView = useMemo(
    () =>
      filteredTransfers.filter((t) => t.status === 'Cancelled' || t.status === 'Rejected').length,
    [filteredTransfers]
  );

  const totalPages = Math.ceil(filteredTransfers.length / itemsPerPage);
  const currentChunkStartPage = pageChunk * 5 + 1;
  const currentChunkEndPage = Math.min(currentChunkStartPage + 4, totalPages);
  const displayedPages = Array.from(
    { length: Math.max(0, currentChunkEndPage - currentChunkStartPage + 1) },
    (_, i) => currentChunkStartPage + i
  );

  const paginatedTransfers = filteredTransfers.slice(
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

  // --- STANDARDIZED EXCEL & PDF EXPORTS ---
  const buildTransferExportConfig = () => {
    const columns: WarehouseExportColumn[] = [
      { key: 'sl', header: 'SL', width: 6, align: 'center', pdfWidth: 8 },
      { key: 'date', header: 'Date', width: 13, type: 'date', pdfWidth: 17 },
      { key: 'time', header: 'Time', width: 12, type: 'time', pdfWidth: 14 },
      { key: 'txn_id', header: 'TXN ID', width: 15, type: 'code', pdfWidth: 20 },
      { key: 'ref_no', header: 'PO / Ref', width: 13, align: 'center', includeInPdf: false },
      { key: 'source_wh', header: 'Source WH', width: 22, align: 'left', pdfWidth: 28 },
      { key: 'dest_type', header: 'Dest Type', width: 12, align: 'center', includeInPdf: false },
      { key: 'destination', header: 'Destination', width: 22, align: 'left', pdfWidth: 28 },
      { key: 'item_code', header: 'Item Code', width: 12, type: 'code', pdfWidth: 15 },
      { key: 'item_name', header: 'Item Name', width: 28, align: 'left', pdfWidth: 34 },
      { key: 'sign', header: 'Sign', width: 7, type: 'sign', pdfWidth: 8 },
      {
        key: 'qty',
        header: 'Transferred Qty',
        width: 14,
        type: 'number',
        sumTotal: true,
        pdfWidth: 15,
      },
      {
        key: 'cancelled_qty',
        header: 'Cancelled Qty',
        width: 14,
        type: 'number',
        sumTotal: true,
        pdfWidth: 15,
      },
      { key: 'unit', header: 'Unit', width: 9, align: 'center', pdfWidth: 11 },
      {
        key: 'source_final_stock',
        header: 'Src Final Stock',
        width: 14,
        type: 'number',
        pdfWidth: 15,
      },
      {
        key: 'dest_final_stock',
        header: 'Dest Final Stock',
        width: 15,
        type: 'number',
        includeInPdf: false,
      },
      { key: 'status', header: 'Status', width: 12, type: 'status', pdfWidth: 15 },
      { key: 'remarks', header: 'Remarks', width: 24, align: 'left' },
      { key: 'logged_by', header: 'Logged By', width: 22, align: 'left', includeInPdf: false },
    ];

    const rows: Record<string, any>[] = [];
    let slCounter = 1;

    for (const t of filteredTransfers) {
      const isCancelled = t.status === 'Cancelled' || t.status === 'Rejected';
      const destName =
        t.destination_type === 'WH'
          ? t.to_warehouse?.name || 'Unknown WH'
          : t.destination_type === 'PARTNER'
          ? t.to_partner?.name || 'Unknown Partner'
          : 'Contingency Stock';
      const items = t.stock_transfer_items || [];
      const txnCode = `TXN-${t.id.split('-')[0].toUpperCase()}`;

      if (items.length === 0) {
        rows.push({
          sl: slCounter++,
          date: t.transfer_date || t.created_at,
          time: t.created_at,
          txn_id: txnCode,
          ref_no: t.reference_no || '-',
          source_wh: t.from_warehouse?.name || 'Unknown',
          dest_type: t.destination_type,
          destination: destName,
          item_code: '-',
          item_name: '-',
          sign: isCancelled ? '+' : '-',
          qty: '',
          cancelled_qty: '',
          unit: '-',
          source_final_stock: '',
          dest_final_stock: '',
          status: isCancelled ? 'Cancelled' : 'Completed',
          remarks: t.remarks || '-',
          logged_by: t.created_by_email || 'System',
        });
      } else {
        for (const item of items) {
          rows.push({
            sl: slCounter++,
            date: t.transfer_date || t.created_at,
            time: t.created_at,
            txn_id: txnCode,
            ref_no: t.reference_no || '-',
            source_wh: t.from_warehouse?.name || 'Unknown',
            dest_type: t.destination_type,
            destination: destName,
            item_code: item.products?.code || '-',
            item_name: item.products?.name || 'Unknown',
            sign: isCancelled ? '+' : '-',
            qty: isCancelled ? '' : item.quantity,
            cancelled_qty: isCancelled ? item.quantity : '',
            unit: item.products?.unit_type || 'pcs',
            source_final_stock:
              typeof item.source_balance_after === 'number' ? item.source_balance_after : '',
            dest_final_stock:
              typeof item.dest_balance_after === 'number' ? item.dest_balance_after : '',
            status: isCancelled ? 'Cancelled' : 'Completed',
            remarks: t.remarks || '-',
            logged_by: t.created_by_email || 'System',
          });
        }
      }
    }

    const whLabel =
      historyWhFilter === 'ALL'
        ? 'All Assigned Warehouses'
        : warehouses.find((w) => w.id === historyWhFilter)?.name || 'Selected WH';

    return {
      fileNameBase: 'Warehouse_Stock_Transfer_Report',
      sheetName: 'Stock Transfers',
      title: 'Warehouse Direct Stock Transfers & Issues — Audit Report',
      subtitle: `Warehouse: ${whLabel}  |  Status: ${historyStatusFilter}  |  Date Filter: ${
        historyDateFilter || 'All Dates'
      }  |  Item Rows: ${rows.length}`,
      accentArgb: 'FF312E81',
      pdfHeaderRgb: [49, 46, 129] as [number, number, number],
      columns,
      rows,
    };
  };

  const handleExportExcel = async () => {
    if (filteredTransfers.length === 0) return;
    setExportingExcel(true);
    try {
      await exportWarehouseExcel(buildTransferExportConfig());
    } finally {
      setExportingExcel(false);
    }
  };

  const handleExportPDF = () => {
    if (filteredTransfers.length === 0) return;
    exportWarehousePdf(buildTransferExportConfig());
  };

  const bagTotalQty = useMemo(
    () => transferItems.reduce((sum, i) => sum + (Number(i.qty) || 0), 0),
    [transferItems]
  );

  const selectedSourceObj = warehouses.find((w) => w.id === sourceWh);
  const selectedDestLabel =
    destType === 'WH'
      ? allWarehouses.find((w) => w.id === destId)?.name || 'Select Target Warehouse'
      : destType === 'PARTNER'
      ? partners.find((p) => p.id === destId)?.name || 'Select Target Partner'
      : 'Contingency Stock';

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
      <header className="bg-gradient-to-r from-slate-950 via-indigo-950 to-blue-950 text-white border-b border-indigo-900/50 px-4 md:px-6 py-3.5 sticky top-0 z-30 shadow-md">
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
            <div className="w-9 h-9 rounded-xl bg-indigo-500/25 border border-indigo-400/50 flex items-center justify-center text-cyan-300 shrink-0">
              <ArrowRightLeft size={20} />
            </div>
            <div className="min-w-0">
              <h1 className="text-base sm:text-xl font-black tracking-tight truncate">
                Stock Transfer
              </h1>
              <p className="text-[11px] text-indigo-200/85 font-semibold hidden md:block truncate">
                Atomic double-ledger transfer to Warehouses, Partners or Contingency (GMT+6)
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={fetchTransferData}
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
              Contact your administrator to assign warehouse permissions before transferring stock.
            </p>
          </div>
        ) : (
          <>
            {/* INTERACTIVE SPORTY TOP TRANSFER ROUTE CARD (NO overflow-hidden SO FULL CALENDAR DISPLAYS) */}
            <div className="relative z-20 rounded-3xl p-[2px] bg-gradient-to-r from-indigo-500 via-cyan-400 to-violet-500 wh-flow-border shadow-md">
              <div className="rounded-[22px] bg-gradient-to-br from-indigo-50/80 via-white to-sky-50/80">
                <div className="rounded-t-[22px] px-4 sm:px-5 py-2.5 bg-gradient-to-r from-slate-950 via-indigo-950 to-slate-900 text-white flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-black tracking-wide">
                    <Truck size={15} className="text-cyan-300" />
                    <span>Direct Stock Transfer &amp; Issue Setup</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] font-bold">
                    <span className="px-2.5 py-0.5 rounded-full bg-indigo-500/25 border border-indigo-400/40 text-indigo-100">
                      {selectedSourceObj ? `📤 ${selectedSourceObj.name}` : 'Select Source WH'}
                    </span>
                    <ArrowRight size={12} className="text-amber-300" />
                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-200">
                      {destType === 'CONTINGENCY' || destId
                        ? `📥 ${selectedDestLabel}`
                        : 'Select Destination'}
                    </span>
                  </div>
                </div>

                <div className="p-4 sm:p-5 space-y-4">
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
                    <div className="lg:col-span-7">
                      <label className="flex items-center gap-1.5 text-[10.5px] font-black text-indigo-800 uppercase tracking-wider mb-1.5">
                        <Building2 size={13} className="text-indigo-600" />
                        <span>Source Warehouse (Origin) *</span>
                      </label>
                      <select
                        value={sourceWh}
                        onChange={(e) => handleSelectSourceWh(e.target.value)}
                        className="w-full px-3.5 py-2.5 bg-white border-2 border-indigo-300 rounded-2xl text-xs sm:text-sm text-slate-950 font-black outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-200 shadow-2xs cursor-pointer h-[48px] transition-all"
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
                        label="Transfer Date (GMT+6)"
                        value={transferDate}
                        onChange={setTransferDate}
                        align="right"
                        required
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-3.5 border-t border-indigo-200/70 items-end">
                    <div className="lg:col-span-6">
                      <label className="flex items-center gap-1.5 text-[10.5px] font-black text-slate-700 uppercase tracking-wider mb-1.5">
                        <Layers size={13} className="text-indigo-600" />
                        <span>Destination Type</span>
                      </label>
                      <div className="grid grid-cols-3 gap-2 p-1.5 rounded-2xl bg-slate-200/75 border border-slate-300/75">
                        {DEST_TYPE_OPTIONS.map((opt) => {
                          const active = destType === opt.key;
                          return (
                            <button
                              key={opt.key}
                              type="button"
                              onClick={() => {
                                setDestType(opt.key);
                                setDestId('');
                              }}
                              className={`py-2 px-2 rounded-xl text-[11px] sm:text-xs font-extrabold border transition-all cursor-pointer ${
                                active
                                  ? opt.activeCls
                                  : 'bg-white/95 text-slate-800 border-slate-200/80 hover:bg-white hover:border-slate-300'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="lg:col-span-6">
                      {destType !== 'CONTINGENCY' ? (
                        <div className="animate-in fade-in">
                          <label className="flex items-center justify-between gap-1.5 text-[10.5px] font-black text-slate-700 uppercase tracking-wider mb-1.5">
                            <span className="inline-flex items-center gap-1.5">
                              <Send size={13} className="text-cyan-600" />
                              <span>
                                {destType === 'WH'
                                  ? 'Destination Warehouse *'
                                  : 'Target Partner / NGO *'}
                              </span>
                            </span>
                            {!destId && (
                              <span className="text-[9.5px] font-black text-amber-700 normal-case">
                                Required
                              </span>
                            )}
                          </label>
                          <select
                            value={destId}
                            onChange={(e) => setDestId(e.target.value)}
                            className={`w-full px-3.5 py-2.5 rounded-2xl text-xs sm:text-sm font-black outline-none shadow-2xs cursor-pointer h-[46px] transition-all border-2 ${
                              !destId
                                ? 'bg-amber-50/70 border-amber-400 text-slate-800 focus:border-indigo-600 focus:bg-white'
                                : 'bg-white border-indigo-300 text-slate-950 focus:border-indigo-600 focus:ring-2 focus:ring-indigo-100'
                            }`}
                          >
                            <option value="">
                              {destType === 'WH'
                                ? '-- Select Receiving Warehouse --'
                                : '-- Select Target Partner --'}
                            </option>
                            {destType === 'WH'
                              ? allWarehouses
                                  .filter((w) => w.id !== sourceWh)
                                  .map((w) => (
                                    <option key={w.id} value={w.id}>
                                      {w.code ? `[${w.code}] ` : ''}
                                      {w.name}
                                    </option>
                                  ))
                              : partners.map((p) => (
                                  <option key={p.id} value={p.id}>
                                    {p.name} {p.type ? `(${p.type})` : ''}
                                  </option>
                                ))}
                          </select>
                        </div>
                      ) : (
                        <div className="w-full px-4 py-3 rounded-2xl bg-gradient-to-r from-amber-50 to-orange-50/75 border border-amber-200 text-xs font-bold text-amber-950 flex items-center gap-2 min-h-[46px]">
                          <Sparkles size={14} className="text-amber-600 shrink-0" />
                          <span>
                            Stock will be issued directly from source warehouse to Contingency
                            Reserve.
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* FULL-WIDTH REUSABLE 2-COLUMN SPORTY GRADIENT PRODUCT BUILDER */}
            <WarehouseProductBuilder
              mode="transfer"
              isLoading={isLoading}
              leftTitle="Available in Source"
              leftSubtitle="Drag or click + to issue"
              searchPlaceholder="Search available source stock by name, code or type..."
              searchValue={productSearch}
              onSearchChange={setProductSearch}
              searchDisabled={!sourceWh}
              availableItems={filteredAvailableItems}
              emptyAvailableMessage={
                !sourceWh
                  ? 'Select a source warehouse above to view available stock.'
                  : availableStock.length === 0
                  ? 'No stock available in this source warehouse.'
                  : `No products match "${productSearch}".`
              }
              enableDragDrop={true}
              bagTitle="Issue & Transfer Bag"
              bagEmptyTitle="Issue Bag is empty"
              bagEmptyHint="Drag products here or click the glowing + button on source items"
              qtyLabel="Transfer Qty:"
              qtySign=""
              bagItems={transferItems}
              onAddItem={handleAddToBag}
              onUpdateQty={handleUpdateTransferQty}
              onRemoveItem={handleRemoveFromBag}
              footerContent={
                <form onSubmit={handleInitiateTransfer} className="space-y-3.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[10px] font-black text-slate-700 uppercase tracking-wider mb-1">
                        Remarks / Vehicle Details
                      </label>
                      <input
                        type="text"
                        value={remarks}
                        onChange={(e) => setRemarks(e.target.value)}
                        placeholder="e.g. Sent via Truck DHA-11"
                        className="w-full px-3 py-2 bg-white border-2 border-slate-300 rounded-xl text-xs text-slate-950 placeholder:text-slate-400 font-bold outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-200 shadow-2xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-black text-slate-700 uppercase tracking-wider mb-1">
                        PO / Ref No (Optional)
                      </label>
                      <input
                        type="text"
                        value={referenceNo}
                        onChange={(e) => setReferenceNo(e.target.value)}
                        placeholder="Leave blank if N/A"
                        className="w-full px-3 py-2 bg-white border-2 border-slate-300 rounded-xl text-xs text-slate-950 placeholder:text-slate-400 font-bold outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-200 shadow-2xs"
                      />
                    </div>
                  </div>

                  {overMaxBagItems.length > 0 && (
                    <div className="px-3.5 py-2.5 rounded-xl bg-rose-600 text-white text-xs font-extrabold flex items-center gap-2 shadow-sm animate-in fade-in">
                      <AlertTriangle size={15} className="text-amber-300 shrink-0" />
                      <span>
                        {overMaxBagItems.length} item(s) exceed available source stock. Please fix
                        the highlighted red quantity before continuing.
                      </span>
                    </div>
                  )}

                  <WarehouseLaserButton
                    type="submit"
                    variant="indigo"
                    disabled={isSubmitting || transferItems.length === 0 || overMaxBagItems.length > 0}
                    label={`Review & Confirm Direct Transfer (${transferItems.length} Item${
                      transferItems.length === 1 ? '' : 's'
                    })`}
                    icon={<Truck size={15} className="text-cyan-300" />}
                  />
                </form>
              }
            />

            {/* BOTTOM SECTION: Recent Transfers History (NO overflow-hidden SO FILTER CALENDAR DISPLAYS) */}
            <div className="relative z-10 bg-white rounded-2xl border border-slate-200 shadow-sm flex flex-col shrink-0">
              <div className="p-4 border-b border-slate-200 bg-slate-50/80 rounded-t-2xl space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-black text-slate-900 uppercase tracking-wide flex flex-wrap items-center gap-2">
                      <span>🚚</span> Recent Transfers / Issues ({filteredTransfers.length})
                      <span className="text-[11px] font-black px-2.5 py-0.5 rounded-full bg-indigo-100 text-indigo-800 border border-indigo-200 tabular-nums">
                        {filteredCompletedUnits.toLocaleString()} Active Units
                      </span>
                      {cancelledCountInView > 0 && (
                        <span className="text-[10.5px] font-black px-2.5 py-0.5 rounded-full bg-rose-100 text-rose-700 border border-rose-200">
                          {cancelledCountInView} Cancelled
                        </span>
                      )}
                    </h3>
                    <p className="text-[11px] text-slate-500 font-semibold mt-0.5">
                      Edits and cancellations adjust both Source &amp; Destination stock atomically;
                      exports place cancelled items in a separate column
                    </p>
                  </div>

                  <div className="flex gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={handleExportExcel}
                      disabled={filteredTransfers.length === 0 || exportingExcel}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-extrabold rounded-xl hover:bg-emerald-100 transition-colors disabled:opacity-40 cursor-pointer"
                    >
                      <FileSpreadsheet size={14} />
                      <span>{exportingExcel ? 'Exporting...' : 'Excel'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleExportPDF}
                      disabled={filteredTransfers.length === 0}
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
                      className="w-full px-3 py-2.5 bg-white border-2 border-slate-200 rounded-2xl text-xs font-bold text-slate-900 outline-none focus:border-indigo-500 cursor-pointer"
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
                      className="w-full px-3 py-2.5 bg-white border-2 border-slate-200 rounded-2xl text-xs font-bold text-slate-900 outline-none focus:border-indigo-500 cursor-pointer"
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
                      placeholder="Search TXN, Product, WH..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="w-full pl-9 pr-3 py-2.5 bg-white border-2 border-slate-200 rounded-2xl text-xs font-bold text-slate-900 outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto w-full custom-scrollbar">
                <table className="w-full text-left border-collapse table-auto min-w-[920px]">
                  <thead className="bg-slate-100 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3.5 text-[11px] font-black text-slate-600 uppercase w-36">
                        Date &amp; TXN
                      </th>
                      <th className="px-4 py-3.5 text-[11px] font-black text-slate-600 uppercase">
                        Source
                      </th>
                      <th className="px-4 py-3.5 text-[11px] font-black text-slate-600 uppercase">
                        Destination
                      </th>
                      <th className="px-3 py-3.5 text-[11px] font-black text-slate-600 uppercase text-center w-14">
                        Sign
                      </th>
                      <th className="px-4 py-3.5 text-[11px] font-black text-slate-600 uppercase text-right">
                        Items / Qty
                      </th>
                      <th className="px-4 py-3.5 text-[11px] font-black text-slate-600 uppercase text-center w-28">
                        Status
                      </th>
                      <th className="px-4 py-3.5 text-[11px] font-black text-slate-600 uppercase text-right w-44">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {isLoading ? (
                      <tr>
                        <td colSpan={7} className="p-10 text-center">
                          <Loader2 size={24} className="animate-spin text-indigo-600 mx-auto" />
                        </td>
                      </tr>
                    ) : paginatedTransfers.length === 0 ? (
                      <tr>
                        <td
                          colSpan={7}
                          className="p-10 text-center text-sm text-slate-500 font-semibold"
                        >
                          No recent transfers found matching your filters.
                        </td>
                      </tr>
                    ) : (
                      paginatedTransfers.map((t) => {
                        const isCancelled = t.status === 'Cancelled' || t.status === 'Rejected';
                        const disableMutate = isCancelled || t.can_manage === false;
                        const txnId = `TXN-${t.id.split('-')[0].toUpperCase()}`;
                        const totalQty =
                          t.stock_transfer_items?.reduce(
                            (sum, i) => sum + (Number(i.quantity) || 0),
                            0
                          ) || 0;
                        const itemCount = t.stock_transfer_items?.length || 0;
                        const singleItemBalance =
                          itemCount === 1 &&
                          typeof t.stock_transfer_items?.[0]?.source_balance_after === 'number'
                            ? t.stock_transfer_items[0].source_balance_after
                            : null;

                        return (
                          <tr
                            key={t.id}
                            className={`group transition-colors ${
                              isCancelled
                                ? 'bg-rose-50/45 hover:bg-rose-50/70 opacity-80'
                                : 'hover:bg-slate-50'
                            }`}
                          >
                            <td className="px-4 py-3 align-top">
                              <p className="font-extrabold text-slate-900 text-sm">
                                {formatGmt6DisplayDate(t.transfer_date || t.created_at)}
                              </p>
                              <p className="text-[10px] text-slate-400 font-semibold">
                                {formatGmt6DisplayTime(t.created_at)}
                              </p>
                              <p
                                className={`text-[10px] font-mono mt-0.5 font-bold ${
                                  isCancelled ? 'text-rose-600 line-through' : 'text-indigo-600'
                                }`}
                              >
                                {txnId}
                              </p>
                              {t.reference_no && (
                                <p className="text-[9.5px] text-slate-500 mt-0.5 font-semibold">
                                  PO: {t.reference_no}
                                </p>
                              )}
                            </td>

                            <td className="px-4 py-3 align-top">
                              <p className="font-bold text-slate-900 text-sm">
                                {t.from_warehouse?.name || 'Unknown'}
                              </p>
                              <p className="text-[10px] text-slate-500 font-mono mt-0.5">
                                Code: {t.from_warehouse?.code || 'N/A'}
                              </p>
                            </td>

                            <td className="px-4 py-3 align-top">
                              {t.destination_type === 'WH' && (
                                <>
                                  <span className="text-[8.5px] font-black bg-indigo-50 text-indigo-700 px-1.5 py-0.5 rounded border border-indigo-200 mb-1 inline-block uppercase">
                                    WAREHOUSE
                                  </span>
                                  <p className="font-bold text-slate-900 text-sm">
                                    {t.to_warehouse?.name || 'Unknown'}
                                  </p>
                                </>
                              )}
                              {t.destination_type === 'PARTNER' && (
                                <>
                                  <span className="text-[8.5px] font-black bg-emerald-50 text-emerald-700 px-1.5 py-0.5 rounded border border-emerald-200 mb-1 inline-block uppercase">
                                    PARTNER / NGO
                                  </span>
                                  <p className="font-bold text-slate-900 text-sm">
                                    {t.to_partner?.name || 'Unknown'}
                                  </p>
                                </>
                              )}
                              {t.destination_type === 'CONTINGENCY' && (
                                <>
                                  <span className="text-[8.5px] font-black bg-rose-50 text-rose-700 px-1.5 py-0.5 rounded border border-rose-200 mb-1 inline-block uppercase">
                                    CONTINGENCY
                                  </span>
                                  <p className="font-bold text-slate-900 text-sm">
                                    Contingency Stock
                                  </p>
                                </>
                              )}
                            </td>

                            <td className="px-3 py-3 align-top text-center">
                              <span
                                className={`inline-flex items-center justify-center w-7 h-7 rounded-lg font-black text-sm border mt-0.5 ${
                                  isCancelled
                                    ? 'bg-emerald-100 text-emerald-700 border-emerald-300'
                                    : 'bg-rose-100 text-rose-700 border-rose-200'
                                }`}
                                title={
                                  isCancelled
                                    ? 'Restored to source (+)'
                                    : 'Issued out from source (-)'
                                }
                              >
                                {isCancelled ? '+' : '-'}
                              </span>
                            </td>

                            <td className="px-4 py-3 text-right align-top">
                              <div className="flex flex-col items-end justify-start">
                                <div className="flex items-baseline space-x-1">
                                  <span
                                    className={`font-black text-lg tabular-nums ${
                                      isCancelled
                                        ? 'text-slate-500 line-through'
                                        : 'text-rose-600'
                                    }`}
                                  >
                                    {totalQty.toLocaleString()}
                                  </span>
                                  <span className="text-[10px] text-slate-500 uppercase font-bold">
                                    Units
                                  </span>
                                </div>
                                <div className="flex flex-wrap justify-end gap-1 mt-1">
                                  <span className="text-[9px] font-extrabold bg-indigo-50 text-indigo-700 px-1.5 py-0.5 rounded border border-indigo-200 uppercase">
                                    {itemCount} Item{itemCount === 1 ? '' : 's'}
                                  </span>
                                  {singleItemBalance !== null && (
                                    <span className="text-[9px] font-black font-mono bg-blue-50 text-blue-800 px-1.5 py-0.5 rounded border border-blue-200 tabular-nums">
                                      Src Final: {singleItemBalance.toLocaleString()}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </td>

                            <td className="px-4 py-3 align-top text-center">
                              <span
                                className={`text-[10px] font-black px-2.5 py-1 rounded-full border inline-block mt-1 ${
                                  t.status === 'Completed'
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    : 'bg-rose-100 text-rose-700 border-rose-300'
                                }`}
                              >
                                {t.status}
                              </span>
                            </td>

                            <td className="px-4 py-3 align-top text-right">
                              <div className="flex justify-end items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedTransferDetails(t);
                                    setDetailsModalOpen(true);
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 rounded-lg text-[10px] font-extrabold border border-indigo-200 transition-colors whitespace-nowrap cursor-pointer"
                                >
                                  <Eye size={12} />
                                  <span>Details</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openEditModal(t)}
                                  disabled={disableMutate}
                                  className={`p-1.5 rounded-lg transition-colors border ${
                                    disableMutate
                                      ? 'text-slate-300 border-transparent cursor-not-allowed'
                                      : 'text-indigo-600 hover:bg-indigo-50 border-transparent hover:border-indigo-200 cursor-pointer'
                                  }`}
                                  title={
                                    isCancelled
                                      ? 'Cancelled'
                                      : t.can_manage === false
                                      ? 'Only source warehouse staff can edit'
                                      : 'Edit Quantities & Date'
                                  }
                                >
                                  <Edit3 size={15} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openCancelModal(t)}
                                  disabled={disableMutate}
                                  className={`p-1.5 rounded-lg transition-colors border ${
                                    disableMutate
                                      ? 'text-slate-300 border-transparent cursor-not-allowed'
                                      : 'text-rose-500 hover:bg-rose-50 border-transparent hover:border-rose-200 cursor-pointer'
                                  }`}
                                  title={
                                    isCancelled
                                      ? 'Cancelled'
                                      : t.can_manage === false
                                      ? 'Only source warehouse staff can cancel'
                                      : 'Cancel & Revert Stock'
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

              {totalPages > 1 && (
                <div className="p-4 border-t border-slate-200 bg-slate-50 rounded-b-2xl flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-slate-500 font-semibold">
                    Showing{' '}
                    <span className="font-black text-slate-900">
                      {(currentPage - 1) * itemsPerPage + 1}
                    </span>{' '}
                    to{' '}
                    <span className="font-black text-slate-900">
                      {Math.min(currentPage * itemsPerPage, filteredTransfers.length)}
                    </span>{' '}
                    of <span className="font-black text-slate-900">{filteredTransfers.length}</span>{' '}
                    entries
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
                            ? 'bg-indigo-600 text-white shadow-xs'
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

      {/* --- SPORTY CONFIRM DIRECT TRANSFER MODAL (SINGLE SMOOTH POPUP SCROLL) --- */}
      {confirmTransferOpen && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4"
          onClick={() => !isSubmitting && setConfirmTransferOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-3xl p-[2px] bg-gradient-to-br from-indigo-400 via-cyan-400 to-emerald-400 wh-flow-border shadow-2xl animate-in zoom-in-95"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-white w-full rounded-[22px] overflow-hidden flex flex-col max-h-[88vh]">
              <div className="p-5 bg-gradient-to-r from-slate-950 via-indigo-950 to-blue-950 text-white flex justify-between items-center shrink-0">
                <div>
                  <h3 className="font-black text-base tracking-tight">
                    Confirm Direct Stock Transfer
                  </h3>
                  <p className="text-xs font-bold text-indigo-200 mt-0.5">
                    {formatGmt6DisplayDate(transferDate)} •{' '}
                    <span className="text-amber-300">{destType}</span>
                  </p>
                </div>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => setConfirmTransferOpen(false)}
                  className="p-1.5 bg-white/15 hover:bg-white/25 rounded-xl text-white cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="p-5 overflow-y-auto flex-1 space-y-3.5 text-xs custom-scrollbar">
                <div className="p-3.5 rounded-2xl bg-gradient-to-r from-indigo-50/75 via-white to-emerald-50/75 border border-indigo-200/80 grid grid-cols-1 sm:grid-cols-11 gap-2 items-center">
                  <div className="sm:col-span-5 bg-white p-2.5 rounded-xl border border-slate-200 shadow-2xs">
                    <span className="text-[9.5px] font-black text-slate-400 uppercase block">
                      From (Source WH)
                    </span>
                    <span className="font-black text-slate-900 text-xs mt-0.5 block break-words">
                      {selectedSourceObj?.name || 'Source WH'}
                    </span>
                  </div>

                  <div className="sm:col-span-1 flex items-center justify-center">
                    <span className="w-7 h-7 rounded-full bg-gradient-to-r from-indigo-600 to-cyan-600 text-white flex items-center justify-center shadow-xs rotate-90 sm:rotate-0">
                      <ArrowRight size={14} strokeWidth={3} />
                    </span>
                  </div>

                  <div className="sm:col-span-5 bg-white p-2.5 rounded-xl border border-indigo-200 shadow-2xs">
                    <span className="text-[9.5px] font-black text-indigo-600 uppercase block">
                      To ({destType})
                    </span>
                    <span className="font-black text-indigo-950 text-xs mt-0.5 block break-words">
                      {selectedDestLabel}
                    </span>
                  </div>
                </div>

                {(referenceNo || remarks) && (
                  <div className="grid grid-cols-2 gap-2.5 bg-slate-50 p-3 rounded-xl border border-slate-200">
                    <div>
                      <span className="text-[9.5px] font-black text-slate-400 uppercase block">
                        PO / Ref No
                      </span>
                      <span className="font-bold text-slate-900">{referenceNo || 'N/A'}</span>
                    </div>
                    <div>
                      <span className="text-[9.5px] font-black text-slate-400 uppercase block">
                        Remarks
                      </span>
                      <span className="font-bold text-slate-900 break-words">
                        {remarks || '-'}
                      </span>
                    </div>
                  </div>
                )}

                <div className="border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
                  <div className="px-3.5 py-2.5 bg-slate-900 text-white flex justify-between text-[10px] font-black uppercase tracking-wider">
                    <span>Items to Transfer ({transferItems.length})</span>
                    <span className="text-cyan-300">
                      Total: {bagTotalQty.toLocaleString()} Units
                    </span>
                  </div>
                  <div className="divide-y divide-white">
                    {transferItems.map((item, idx) => (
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
                        <span className="font-black text-indigo-800 bg-white/90 border border-indigo-200 px-2.5 py-0.5 rounded-lg shrink-0 tabular-nums">
                          {Number(item.qty).toLocaleString()} {item.unit_type}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="p-4 bg-slate-50 border-t border-slate-200 flex flex-col gap-2.5 shrink-0">
                <WarehouseLaserButton
                  variant="teal"
                  disabled={isSubmitting}
                  loading={isSubmitting}
                  loadingText="Executing Atomic Transfer..."
                  label="Yes, Execute Direct Transfer"
                  icon={<ShieldCheck size={16} className="text-cyan-300" />}
                  onClick={handleConfirmDirectTransfer}
                />
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => setConfirmTransferOpen(false)}
                  className="w-full py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 font-bold text-xs cursor-pointer"
                >
                  Back to Edit
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* --- INTERACTIVE TRUCK TRANSFER GRAPHICAL SUCCESS MODAL --- */}
      <WarehouseSuccessModal payload={successPopup} onClose={() => setSuccessPopup(null)} />

      {/* --- INTERACTIVE GRAPHICAL EDIT / CANCEL CHANGE SUMMARY MODAL --- */}
      <WarehouseMutationSuccessModal
        payload={mutationPopup}
        onClose={() => setMutationPopup(null)}
      />

      {/* --- DETAILS MODAL (WITH ITEM FINAL STOCKS) --- */}
      {detailsModalOpen && selectedTransferDetails && (
        <div
          className="fixed inset-0 z-[105] flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4"
          onClick={() => setDetailsModalOpen(false)}
        >
          <div
            className="bg-white w-full max-w-md rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 bg-gradient-to-r from-slate-950 via-indigo-950 to-slate-900 text-white flex justify-between items-center shrink-0">
              <div>
                <h3 className="font-black text-base">Transfer Details</h3>
                <p className="text-[10.5px] text-cyan-300 font-mono font-bold mt-0.5">
                  TXN-{selectedTransferDetails.id.split('-')[0].toUpperCase()}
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
              <div className="grid grid-cols-2 gap-3.5 bg-slate-50 p-4 rounded-xl border border-slate-200">
                <div>
                  <p className="text-[9.5px] font-bold text-slate-400 uppercase">Transfer Date</p>
                  <p className="text-sm font-extrabold text-slate-900">
                    {formatGmt6DisplayDate(
                      selectedTransferDetails.transfer_date || selectedTransferDetails.created_at
                    )}
                  </p>
                </div>
                <div>
                  <p className="text-[9.5px] font-bold text-slate-400 uppercase">Status</p>
                  <p
                    className={`text-xs font-black ${
                      selectedTransferDetails.status === 'Completed'
                        ? 'text-emerald-600'
                        : 'text-rose-600'
                    }`}
                  >
                    {selectedTransferDetails.status}
                  </p>
                </div>
                <div className="col-span-2 pt-2 border-t border-slate-200">
                  <p className="text-[9.5px] font-bold text-slate-400 uppercase">
                    Source Warehouse
                  </p>
                  <p className="text-sm font-extrabold text-slate-900">
                    {selectedTransferDetails.from_warehouse?.name || 'Unknown'}
                  </p>
                </div>
                <div className="col-span-2 pt-2 border-t border-slate-200">
                  <p className="text-[9.5px] font-bold text-slate-400 uppercase">
                    Target Destination ({selectedTransferDetails.destination_type})
                  </p>
                  <p className="text-sm font-extrabold text-indigo-800">
                    {selectedTransferDetails.destination_type === 'WH' &&
                      (selectedTransferDetails.to_warehouse?.name || 'Unknown')}
                    {selectedTransferDetails.destination_type === 'PARTNER' &&
                      (selectedTransferDetails.to_partner?.name || 'Unknown')}
                    {selectedTransferDetails.destination_type === 'CONTINGENCY' &&
                      'Contingency Stock'}
                  </p>
                </div>
              </div>

              <div>
                <p className="text-[10px] font-extrabold text-slate-500 uppercase mb-2">
                  Items Included ({selectedTransferDetails.stock_transfer_items?.length || 0})
                </p>
                <div className="space-y-2">
                  {selectedTransferDetails.stock_transfer_items?.map((item) => (
                    <div
                      key={item.id}
                      className="bg-white border border-slate-200 p-3 rounded-xl shadow-2xs space-y-1.5"
                    >
                      <div className="flex justify-between items-center gap-2">
                        <div className="min-w-0 pr-2">
                          <p className="text-xs font-extrabold text-slate-900 truncate">
                            {item.products?.name || 'Unknown'}
                          </p>
                          <p className="text-[9.5px] text-slate-500 font-mono mt-0.5">
                            Code: {item.products?.code || '-'}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="font-black text-rose-600 text-base tabular-nums">
                            {item.quantity.toLocaleString()}
                          </span>
                          <span className="text-[9.5px] font-bold text-slate-500 uppercase ml-1">
                            {item.products?.unit_type || 'pcs'}
                          </span>
                        </div>
                      </div>
                      {(typeof item.source_balance_after === 'number' ||
                        typeof item.dest_balance_after === 'number') && (
                        <div className="flex flex-wrap gap-1.5 pt-1.5 border-t border-slate-100">
                          {typeof item.source_balance_after === 'number' && (
                            <span className="text-[9.5px] font-mono font-black px-2 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200">
                              Src Final: {item.source_balance_after.toLocaleString()}
                            </span>
                          )}
                          {typeof item.dest_balance_after === 'number' && (
                            <span className="text-[9.5px] font-mono font-black px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200">
                              Dest Final: {item.dest_balance_after.toLocaleString()}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {selectedTransferDetails.remarks && (
                <div>
                  <p className="text-[10px] font-extrabold text-slate-500 uppercase mb-1">
                    Remarks
                  </p>
                  <p className="text-xs font-semibold text-slate-700 bg-slate-50 p-3 rounded-xl border border-slate-200">
                    {selectedTransferDetails.remarks}
                  </p>
                </div>
              )}

              <div className="text-[10px] text-slate-500 font-mono border-t border-slate-100 pt-3 space-y-0.5">
                <p>Logged By: {selectedTransferDetails.created_by_email || 'System'}</p>
                {selectedTransferDetails.updated_by_email && (
                  <p>Last Updated By: {selectedTransferDetails.updated_by_email}</p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* --- EDIT MODAL (WITH INTERACTIVE RED MAX-CAPACITY VALIDATION) --- */}
      {editModalOpen && transferToEdit && (
        <div
          className="fixed inset-0 z-[105] flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4"
          onClick={() => !isSubmitting && setEditModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-3xl p-[2px] bg-gradient-to-br from-indigo-400 via-cyan-400 to-emerald-400 wh-flow-border shadow-2xl animate-in zoom-in-95"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-white w-full rounded-[22px] overflow-hidden flex flex-col max-h-[88vh]">
              <div className="p-5 bg-gradient-to-r from-slate-950 via-indigo-950 to-slate-900 text-white flex justify-between items-center shrink-0">
                <div>
                  <h3 className="font-black text-base">Edit Transfer Details</h3>
                  <p className="text-[10.5px] text-cyan-300 font-mono font-bold mt-0.5">
                    TXN-{transferToEdit.id.split('-')[0].toUpperCase()}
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

              <form
                onSubmit={handleSaveEdit}
                className="p-5 space-y-4 overflow-y-auto custom-scrollbar"
              >
                <SportyDatePicker
                  label="Transfer Date (GMT+6)"
                  value={editDate}
                  onChange={setEditDate}
                  compact
                  required
                />

                <div>
                  <label className="block text-[10px] font-extrabold text-slate-600 uppercase mb-1.5">
                    Transferred Items
                  </label>
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-3">
                    {loadingEditItems ? (
                      <div className="text-center text-xs text-slate-500 py-5 flex items-center justify-center gap-2">
                        <Loader2 size={15} className="animate-spin text-indigo-600" /> Loading live
                        capacities...
                      </div>
                    ) : editItems.length === 0 ? (
                      <div className="text-center text-xs text-slate-400 py-4">No items found.</div>
                    ) : (
                      editItems.map((item, idx) => {
                        const isOverMax =
                          item.quantity !== '' && Number(item.quantity) > item.max_capacity;
                        return (
                          <div
                            key={item.id}
                            className={`rounded-xl p-2.5 border transition-colors ${
                              isOverMax
                                ? 'bg-rose-50 border-rose-400'
                                : 'bg-white border-slate-200'
                            }`}
                          >
                            <div className="flex justify-between items-center text-sm gap-2">
                              <div className="min-w-0">
                                <span className="font-extrabold text-slate-900 block text-xs truncate">
                                  {item.products?.name}
                                </span>
                                <span className="text-[10px] font-bold text-slate-500 mt-0.5 block">
                                  Source Max:{' '}
                                  <span
                                    className={`font-black ${
                                      isOverMax ? 'text-rose-700' : 'text-emerald-700'
                                    }`}
                                  >
                                    {item.max_capacity.toLocaleString()}
                                  </span>{' '}
                                  (Avail: {item.current_stock} + Sent: {item.original_qty})
                                </span>
                                {item.dest_stock !== null && (
                                  <span className="text-[9.5px] font-semibold text-indigo-700 block">
                                    Destination Live Stock: {item.dest_stock.toLocaleString()}
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center space-x-1.5 shrink-0">
                                <input
                                  type="number"
                                  inputMode="numeric"
                                  min={1}
                                  value={item.quantity}
                                  onChange={(e) => {
                                    const raw = e.target.value;
                                    const parsed = parseInt(raw, 10);
                                    const val =
                                      raw === '' || isNaN(parsed) ? '' : Math.max(0, parsed);
                                    setEditItems((prev) =>
                                      prev.map((row, currIdx) =>
                                        currIdx === idx ? { ...row, quantity: val } : row
                                      )
                                    );
                                  }}
                                  onWheel={(e) => e.currentTarget.blur()}
                                  onKeyDown={preventArrowStep}
                                  className={`w-20 text-right px-2 py-1.5 rounded-lg text-xs font-black font-mono outline-none ${NO_SPINNER_CLS} ${
                                    isOverMax
                                      ? 'bg-white border-2 border-rose-600 text-rose-700 ring-2 ring-rose-200'
                                      : 'bg-white border-2 border-slate-300 text-slate-950 focus:border-indigo-600'
                                  }`}
                                />
                                <span className="text-[10px] text-slate-500 uppercase font-bold w-8">
                                  {item.products?.unit_type || 'pcs'}
                                </span>
                              </div>
                            </div>

                            {isOverMax && (
                              <p className="mt-1.5 text-[10px] font-extrabold text-rose-700 flex items-center gap-1">
                                <AlertTriangle size={11} className="shrink-0" />
                                <span>
                                  Cannot exceed Source Max ({item.max_capacity.toLocaleString()}).
                                </span>
                              </p>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-extrabold text-slate-600 uppercase mb-1.5">
                    Remarks / Details
                  </label>
                  <input
                    type="text"
                    value={editRemarks}
                    onChange={(e) => setEditRemarks(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-white border-2 border-slate-200 rounded-xl text-xs text-slate-900 font-bold outline-none focus:border-indigo-500"
                  />
                </div>

                <WarehouseLaserButton
                  type="submit"
                  variant="indigo"
                  disabled={isSubmitting || loadingEditItems || editOverMaxCount > 0}
                  loading={isSubmitting}
                  loadingText="Saving Atomically..."
                  label="Save Changes & Update Stock"
                  icon={<Edit3 size={15} className="text-cyan-300" />}
                />
              </form>
            </div>
          </div>
        </div>
      )}

      {/* --- CANCEL & REVERT MODAL --- */}
      {cancelModalOpen && transferToCancel && (
        <div
          className="fixed inset-0 z-[105] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4"
          onClick={() => !isSubmitting && setCancelModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-3xl p-[2px] bg-gradient-to-br from-rose-500 via-orange-400 to-amber-400 wh-flow-fast shadow-2xl animate-in zoom-in-95"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-white w-full rounded-[22px] overflow-hidden flex flex-col">
              <div className="p-5 bg-gradient-to-r from-slate-950 via-rose-950 to-red-950 text-white flex justify-between items-center">
                <h3 className="font-black text-base">Cancel &amp; Revert Transfer</h3>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => setCancelModalOpen(false)}
                  className="text-white bg-white/15 hover:bg-white/25 p-1.5 rounded-lg cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="p-6 text-center space-y-4">
                <div className="w-16 h-16 bg-rose-100 text-rose-600 rounded-2xl flex items-center justify-center mx-auto shadow-inner">
                  <RotateCcw size={30} />
                </div>
                <div>
                  <h4 className="text-base font-black text-slate-900 mb-1.5">
                    Revert Transfer Stock?
                  </h4>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Cancelling{' '}
                    <strong className="text-slate-900">
                      TXN-{transferToCancel.id.split('-')[0].toUpperCase()}
                    </strong>{' '}
                    will atomically revert stock from Destination back to{' '}
                    <strong className="text-slate-900">
                      {transferToCancel.from_warehouse?.name}
                    </strong>
                    . (Automatically blocked if destination warehouse has already distributed those
                    units.)
                  </p>
                </div>

                <div className="space-y-2 pt-1">
                  <WarehouseLaserButton
                    variant="crimson"
                    disabled={isSubmitting}
                    loading={isSubmitting}
                    loadingText="Reverting Atomically..."
                    label="Yes, Cancel & Revert Transfer"
                    icon={<RotateCcw size={15} className="text-amber-300" />}
                    onClick={confirmCancelTransfer}
                  />
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => setCancelModalOpen(false)}
                    className="w-full bg-slate-100 text-slate-700 hover:bg-slate-200 font-bold py-2.5 rounded-xl text-xs transition-all cursor-pointer"
                  >
                    Keep Transfer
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