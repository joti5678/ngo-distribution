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
  ArrowLeft,
  ArrowRightLeft,
  CheckCircle2,
  Edit3,
  Eye,
  FileSpreadsheet,
  FileText,
  Loader2,
  Package,
  Plus,
  RefreshCw,
  Search,
  Send,
  Trash2,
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

interface TransferBagItem {
  product_id: string;
  products: ProductMeta;
  max_qty: number;
  transfer_qty: number | '';
}

interface TransferLineItem {
  id: string;
  product_id: string;
  quantity: number;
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

  // Builder States
  const [transferItems, setTransferItems] = useState<TransferBagItem[]>([]);
  const [productSearch, setProductSearch] = useState<string>('');

  // Confirm & Success Popups (Idempotency Key bound to confirmation)
  const [confirmTransferOpen, setConfirmTransferOpen] = useState<boolean>(false);
  const [pendingClientReqId, setPendingClientReqId] = useState<string>('');
  const [successPopup, setSuccessPopup] = useState<{
    txnCode: string;
    sourceName: string;
    destLabel: string;
    itemCount: number;
    totalQty: number;
    dateStr: string;
  } | null>(null);

  // History Filters & Pagination
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [historyWhFilter, setHistoryWhFilter] = useState<string>('ALL');
  const [historyDateFilter, setHistoryDateFilter] = useState<string>('');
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

      if (allowedWhs.length === 1) {
        setSourceWh((prev) => prev || allowedWhs[0].id);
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
  }, [searchQuery, historyWhFilter, historyDateFilter]);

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

  const filteredAvailableStock = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return availableStock;
    return availableStock.filter(
      (stock) =>
        (stock.products?.name || '').toLowerCase().includes(q) ||
        (stock.products?.code || '').toLowerCase().includes(q) ||
        (stock.products?.product_type || '').toLowerCase().includes(q) ||
        (stock.products?.unit_type || '').toLowerCase().includes(q)
    );
  }, [availableStock, productSearch]);

  const handleAddToBag = (stockItem: StockItem) => {
    if (transferItems.some((item) => item.product_id === stockItem.product_id)) {
      showMessage('Item is already in the Issue Bag.', 'error');
      return;
    }
    setTransferItems((prev) => [
      ...prev,
      {
        product_id: stockItem.product_id,
        products: stockItem.products,
        max_qty: stockItem.quantity,
        transfer_qty: '',
      },
    ]);
  };

  const handleUpdateTransferQty = (productId: string, qtyStr: string) => {
    setTransferItems((prev) =>
      prev.map((item) => {
        if (item.product_id !== productId) return item;
        if (qtyStr === '') return { ...item, transfer_qty: '' };
        const parsed = parseInt(qtyStr, 10) || 0;
        const clamped = parsed > item.max_qty ? item.max_qty : parsed < 0 ? 0 : parsed;
        return { ...item, transfer_qty: clamped };
      })
    );
  };

  const handleRemoveFromBag = (productId: string) => {
    setTransferItems((prev) => prev.filter((i) => i.product_id !== productId));
  };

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
      showMessage('Please select the target destination.', 'error');
      return;
    }
    if (destType === 'WH' && destId === sourceWh) {
      showMessage('Source and destination warehouse cannot be the same.', 'error');
      return;
    }
    if (transferItems.some((i) => !i.transfer_qty || Number(i.transfer_qty) <= 0)) {
      showMessage('Transfer quantities must be greater than 0 for all items.', 'error');
      return;
    }
    if (transferItems.some((i) => Number(i.transfer_qty) > i.max_qty)) {
      showMessage('Transfer quantity cannot exceed available source stock.', 'error');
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
              quantity: Number(i.transfer_qty),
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
      const totalQty = transferItems.reduce((s, i) => s + (Number(i.transfer_qty) || 0), 0);

      setConfirmTransferOpen(false);
      setSuccessPopup({
        txnCode: data?.data?.txn_code || 'COMPLETED',
        sourceName: srcName,
        destLabel: dstLabel,
        itemCount: transferItems.length,
        totalQty,
        dateStr: formatGmt6DisplayDate(transferDate),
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

      showMessage(
        data.message || 'Transfer cancelled and stock reverted safely back to source.',
        'success'
      );
      setCancelModalOpen(false);
      setTransferToCancel(null);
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

      showMessage(
        data.message || 'Transfer details updated and stock re-adjusted atomically!',
        'success'
      );
      setEditModalOpen(false);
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

      return searchMatch && whMatch && dateMatch;
    });
  }, [recentTransfers, searchQuery, historyWhFilter, historyDateFilter]);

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

  // --- STYLED EXCEL & PDF EXPORTS ---
  const handleExportExcel = async () => {
    if (filteredTransfers.length === 0) return;
    setExportingExcel(true);
    try {
      const cols: StyledExcelColumn[] = [
        { key: 'sl', header: 'SL', width: 7, align: 'center' },
        { key: 'date', header: 'Transfer Date', width: 15, align: 'center' },
        { key: 'txn_id', header: 'System TXN ID', width: 16, align: 'center' },
        { key: 'ref_no', header: 'PO / Ref No', width: 16, align: 'center' },
        { key: 'source_wh', header: 'Source Warehouse', width: 26, align: 'left' },
        { key: 'dest_type', header: 'Dest. Type', width: 14, align: 'center' },
        { key: 'destination', header: 'Destination', width: 26, align: 'left' },
        { key: 'items', header: 'Transferred Items', width: 42, align: 'left' },
        { key: 'total_qty', header: 'Total Units', width: 14, align: 'right', numFmt: '#,##0' },
        { key: 'status', header: 'Status', width: 13, align: 'center' },
        { key: 'remarks', header: 'Remarks', width: 28, align: 'left' },
        { key: 'logged_by', header: 'Logged By', width: 24, align: 'left' },
      ];

      const firstDataRow = 5;
      const rows = filteredTransfers.map((t, idx) => {
        const destName =
          t.destination_type === 'WH'
            ? t.to_warehouse?.name || 'Unknown WH'
            : t.destination_type === 'PARTNER'
            ? t.to_partner?.name || 'Unknown Partner'
            : 'Contingency Stock';
        const itemsText = (t.stock_transfer_items || [])
          .map(
            (i) =>
              `${i.products?.name || 'Item'} (${i.quantity} ${i.products?.unit_type || 'pcs'})`
          )
          .join(', ');
        const totalQty = (t.stock_transfer_items || []).reduce(
          (sum, i) => sum + (Number(i.quantity) || 0),
          0
        );
        return {
          sl: idx + 1,
          date: formatGmt6DisplayDate(t.transfer_date || t.created_at),
          txn_id: `TXN-${t.id.split('-')[0].toUpperCase()}`,
          ref_no: t.reference_no || '-',
          source_wh: t.from_warehouse?.name || 'Unknown',
          dest_type: t.destination_type,
          destination: destName,
          items: itemsText || '-',
          total_qty: totalQty,
          status: t.status || 'Completed',
          remarks: t.remarks || '-',
          logged_by: t.created_by_email || 'System',
        };
      });

      const lastRow = firstDataRow + rows.length - 1;

      await exportStyledExcelWorkbook(`Warehouse_Transfers_${getTodayGmt6()}.xlsx`, [
        {
          sheetName: 'Direct Transfers',
          title: 'Warehouse Direct Stock Transfers & Issues Report',
          subtitle: `Warehouse Filter: ${
            historyWhFilter === 'ALL'
              ? 'All Assigned Warehouses'
              : warehouses.find((w) => w.id === historyWhFilter)?.name || 'Selected WH'
          }  |  Date Filter: ${historyDateFilter || 'All Dates'}  |  Records: ${rows.length}`,
          columns: cols,
          rows,
          totalsRow: {
            sl: '',
            date: 'ACTIVE TOTAL',
            txn_id: `${rows.length} Record(s)`,
            ref_no: '',
            source_wh: '',
            dest_type: '',
            destination: '',
            items: 'Sum of Completed Transfers Only',
            total_qty: {
              formula: `SUMIF(J${firstDataRow}:J${lastRow},"Completed",I${firstDataRow}:I${lastRow})`,
            },
            status: '',
            remarks: '',
            logged_by: '',
          },
        },
      ]);
    } finally {
      setExportingExcel(false);
    }
  };

  const handleExportPDF = () => {
    if (filteredTransfers.length === 0) return;
    const doc = new jsPDF('landscape');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(15, 23, 42);
    doc.text('Warehouse Direct Stock Transfers & Issues Report', 14, 15);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Records: ${filteredTransfers.length} | Date Filter: ${
        historyDateFilter || 'All Dates'
      } | Generated (GMT+6): ${formatGmt6DisplayDate(new Date().toISOString())}`,
      14,
      21
    );

    const bodyRows = filteredTransfers.map((t, idx) => {
      const destName =
        t.destination_type === 'WH'
          ? t.to_warehouse?.name || 'Unknown WH'
          : t.destination_type === 'PARTNER'
          ? t.to_partner?.name || 'Unknown Partner'
          : 'Contingency Stock';
      const itemsText = (t.stock_transfer_items || [])
        .map((i) => `${i.products?.name || 'Item'}: ${i.quantity} ${i.products?.unit_type || ''}`)
        .join('\n');
      const totalQty = (t.stock_transfer_items || []).reduce(
        (sum, i) => sum + (Number(i.quantity) || 0),
        0
      );
      return [
        idx + 1,
        `${formatGmt6DisplayDate(t.transfer_date || t.created_at)}\nTXN-${t.id
          .split('-')[0]
          .toUpperCase()}`,
        t.from_warehouse?.name || 'Unknown',
        `[${t.destination_type}] ${destName}`,
        itemsText || '-',
        totalQty.toLocaleString(),
        t.status,
      ];
    });

    autoTable(doc, {
      head: [['SL', 'Date & TXN', 'Source', 'Destination', 'Items & Qty', 'Total', 'Status']],
      body: bodyRows,
      startY: 26,
      theme: 'grid',
      styles: { fontSize: 7.5, cellPadding: 2.3, overflow: 'linebreak', textColor: [15, 23, 42] },
      headStyles: { fillColor: [49, 46, 129], textColor: [255, 255, 255], fontStyle: 'bold' },
      columnStyles: {
        0: { halign: 'center', cellWidth: 11 },
        5: { halign: 'right', fontStyle: 'bold' },
      },
    });

    doc.save(`Warehouse_Transfers_${getTodayGmt6()}.pdf`);
  };

  const bagTotalQty = useMemo(
    () => transferItems.reduce((sum, i) => sum + (Number(i.transfer_qty) || 0), 0),
    [transferItems]
  );

  const selectedSourceObj = warehouses.find((w) => w.id === sourceWh);
  const selectedDestLabel =
    destType === 'WH'
      ? allWarehouses.find((w) => w.id === destId)?.name || 'Target Warehouse'
      : destType === 'PARTNER'
      ? partners.find((p) => p.id === destId)?.name || 'Target Partner'
      : 'Contingency Stock';

  return (
    <div className="min-h-screen bg-slate-100/80 text-slate-800 pb-10">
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
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
              {/* Left Form Card (4 cols — Full Width SportyDatePicker) */}
              <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm xl:col-span-4 h-fit flex flex-col">
                <h3 className="text-sm font-black text-slate-900 uppercase tracking-wide mb-4 flex items-center gap-2.5">
                  <span className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center border border-indigo-200 shrink-0">
                    <Send size={15} />
                  </span>
                  <span>Issue &amp; Transfer Details</span>
                </h3>

                <form id="transfer-form" onSubmit={handleInitiateTransfer} className="space-y-4">
                  <SportyDatePicker
                    label="Transfer Date (GMT+6)"
                    value={transferDate}
                    onChange={setTransferDate}
                    required
                  />

                  <div>
                    <label className="block text-[10.5px] font-black text-indigo-700 uppercase tracking-wider mb-1.5">
                      Source Warehouse *
                    </label>
                    <select
                      value={sourceWh}
                      onChange={(e) => handleSelectSourceWh(e.target.value)}
                      required
                      className="w-full px-3.5 py-2.5 bg-indigo-50/50 border-2 border-indigo-300 rounded-2xl text-xs sm:text-sm text-slate-900 font-black outline-none focus:border-indigo-600 focus:bg-white transition-colors cursor-pointer"
                    >
                      {warehouses.length > 1 && <option value="">-- Select Origin --</option>}
                      {warehouses.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.code ? `[${w.code}] ` : ''}
                          {w.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-3.5">
                    <div>
                      <label className="block text-[10.5px] font-black text-slate-600 uppercase tracking-wider mb-1.5">
                        Destination Type
                      </label>
                      <select
                        value={destType}
                        onChange={(e) => {
                          setDestType(e.target.value as 'WH' | 'PARTNER' | 'CONTINGENCY');
                          setDestId('');
                        }}
                        className="w-full px-3.5 py-2.5 bg-white border-2 border-slate-200 rounded-xl text-xs sm:text-sm text-slate-900 font-bold outline-none focus:border-indigo-500 cursor-pointer"
                      >
                        <option value="WH">Another Warehouse (Direct Transfer)</option>
                        <option value="PARTNER">Issued to Other Partner / Inst.</option>
                        <option value="CONTINGENCY">Issued to Contingency Stock</option>
                      </select>
                    </div>

                    {destType !== 'CONTINGENCY' && (
                      <div className="animate-in fade-in">
                        <label className="block text-[10.5px] font-black text-slate-600 uppercase tracking-wider mb-1.5">
                          Select Target *
                        </label>
                        <select
                          value={destId}
                          onChange={(e) => setDestId(e.target.value)}
                          required
                          className="w-full px-3.5 py-2.5 bg-white border-2 border-slate-200 rounded-xl text-xs sm:text-sm text-slate-900 font-bold outline-none focus:border-indigo-500 cursor-pointer"
                        >
                          <option value="">-- Choose Target --</option>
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
                    )}
                  </div>

                  <div>
                    <label className="block text-[10.5px] font-black text-slate-600 uppercase tracking-wider mb-1.5">
                      Remarks / Details
                    </label>
                    <input
                      type="text"
                      value={remarks}
                      onChange={(e) => setRemarks(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-white border-2 border-slate-200 rounded-xl text-xs sm:text-sm text-slate-900 font-bold outline-none focus:border-indigo-500"
                      placeholder="e.g. Sent via Truck DHA-11"
                    />
                  </div>

                  <div>
                    <label className="block text-[10.5px] font-black text-slate-600 uppercase tracking-wider mb-1.5">
                      PO / Ref No (Optional)
                    </label>
                    <input
                      type="text"
                      value={referenceNo}
                      onChange={(e) => setReferenceNo(e.target.value)}
                      placeholder="Leave blank if N/A"
                      className="w-full px-3.5 py-2.5 bg-white border-2 border-slate-200 rounded-xl text-xs sm:text-sm text-slate-900 font-bold outline-none focus:border-indigo-500 transition-colors"
                    />
                  </div>
                </form>
              </div>

              {/* Right 2-Column Stock & Issue Bag Builder (8 cols) */}
              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm xl:col-span-8 flex flex-col min-h-[540px] overflow-hidden">
                <div className="flex-1 flex flex-col md:flex-row overflow-hidden">
                  {/* Available in Source */}
                  <div className="w-full md:w-1/2 flex flex-col border-b md:border-b-0 md:border-r border-slate-200 bg-slate-50/50 min-h-[360px]">
                    <div className="p-4 border-b border-slate-200 bg-white shrink-0 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <div>
                          <h4 className="font-black text-slate-800 text-xs uppercase tracking-wide">
                            Available in Source
                          </h4>
                          <p className="text-[10px] text-slate-500 font-semibold mt-0.5">
                            {sourceWh
                              ? `${filteredAvailableStock.length} of ${availableStock.length} item(s) shown`
                              : 'Select a source warehouse first.'}
                          </p>
                        </div>
                      </div>

                      <div className="relative">
                        <Search
                          size={14}
                          className="text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                        />
                        <input
                          type="text"
                          placeholder="Search by name, code, or type..."
                          value={productSearch}
                          onChange={(e) => setProductSearch(e.target.value)}
                          disabled={!sourceWh}
                          className="w-full pl-9 pr-8 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-bold text-slate-900 outline-none focus:border-indigo-500 focus:bg-white disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                        />
                        {productSearch && (
                          <button
                            type="button"
                            onClick={() => setProductSearch('')}
                            className="absolute inset-y-0 right-0 pr-2.5 flex items-center text-slate-400 hover:text-slate-600 cursor-pointer"
                            title="Clear search"
                          >
                            <X size={14} />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="flex-1 overflow-y-auto p-3 space-y-2 max-h-[420px] md:max-h-[470px] custom-scrollbar">
                      {isLoading ? (
                        <div className="p-10 flex flex-col items-center justify-center gap-2 text-slate-400">
                          <Loader2 size={24} className="animate-spin text-indigo-600" />
                          <span className="text-xs font-bold">Loading source stock...</span>
                        </div>
                      ) : !sourceWh ? (
                        <div className="text-center p-8 text-slate-400 text-xs font-bold border-2 border-dashed border-slate-200 rounded-xl m-2">
                          Select Source Warehouse
                        </div>
                      ) : availableStock.length === 0 ? (
                        <div className="text-center p-8 text-slate-400 text-xs font-bold">
                          No stock available in this warehouse.
                        </div>
                      ) : filteredAvailableStock.length === 0 ? (
                        <div className="text-center p-8 text-slate-400 text-xs font-bold">
                          No products match &ldquo;{productSearch}&rdquo;.
                        </div>
                      ) : (
                        filteredAvailableStock.map((stock) => {
                          const alreadyAdded = transferItems.some(
                            (b) => b.product_id === stock.product_id
                          );
                          const isLpg = String(stock.products?.product_type || '')
                            .toUpperCase()
                            .includes('LPG');
                          return (
                            <div
                              key={stock.id}
                              className={`flex items-center justify-between p-3 border rounded-xl bg-white shadow-2xs transition-colors ${
                                alreadyAdded
                                  ? 'border-indigo-300 bg-indigo-50/30'
                                  : 'border-slate-200 hover:border-indigo-400'
                              }`}
                            >
                              <div className="truncate pr-2">
                                <div className="flex items-center space-x-2">
                                  <span
                                    className={`text-[8.5px] font-black px-1.5 py-0.5 rounded uppercase shrink-0 ${
                                      isLpg
                                        ? 'bg-orange-100 text-orange-700'
                                        : 'bg-emerald-100 text-emerald-700'
                                    }`}
                                  >
                                    {stock.products?.product_type}
                                  </span>
                                  <p className="font-extrabold text-slate-900 text-xs truncate">
                                    {stock.products?.name}
                                  </p>
                                </div>
                                <p className="text-[10px] text-slate-500 font-mono mt-1">
                                  Code:{' '}
                                  <span className="font-bold text-slate-700">
                                    {stock.products?.code || '-'}
                                  </span>{' '}
                                  | Avail:{' '}
                                  <span className="font-black text-indigo-700">
                                    {stock.quantity.toLocaleString()}
                                  </span>{' '}
                                  {stock.products?.unit_type}
                                </p>
                              </div>
                              <button
                                type="button"
                                disabled={alreadyAdded}
                                onClick={() => handleAddToBag(stock)}
                                className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 transition-colors shadow-2xs ${
                                  alreadyAdded
                                    ? 'bg-indigo-600 text-white border-indigo-600 cursor-default'
                                    : 'bg-indigo-50 border-indigo-200 text-indigo-600 hover:bg-indigo-600 hover:text-white cursor-pointer'
                                }`}
                                title={alreadyAdded ? 'Already in bag' : 'Add to Issue Bag'}
                              >
                                {alreadyAdded ? (
                                  <span className="text-xs font-black">✓</span>
                                ) : (
                                  <Plus size={15} />
                                )}
                              </button>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>

                  {/* Issue Bag */}
                  <div className="w-full md:w-1/2 flex flex-col bg-white min-h-[400px]">
                    <div className="p-4 border-b border-indigo-200 bg-gradient-to-r from-indigo-50 to-blue-50 shrink-0 flex justify-between items-center">
                      <h4 className="font-black text-indigo-950 text-xs uppercase flex items-center gap-2">
                        <Package size={15} className="text-indigo-600" />
                        <span>Issue Bag</span>
                      </h4>
                      <div className="flex items-center gap-2">
                        {bagTotalQty > 0 && (
                          <span className="text-[10px] font-black px-2.5 py-0.5 rounded-full bg-white text-indigo-800 border border-indigo-200 tabular-nums">
                            Total: {bagTotalQty.toLocaleString()}
                          </span>
                        )}
                        <span className="bg-indigo-600 text-white text-[10px] font-black px-2.5 py-0.5 rounded-full">
                          {transferItems.length} Items
                        </span>
                      </div>
                    </div>

                    <div className="flex-1 overflow-y-auto p-3 space-y-2.5 max-h-[400px] md:max-h-[440px] custom-scrollbar relative">
                      {transferItems.length === 0 ? (
                        <div className="h-full min-h-[240px] flex flex-col items-center justify-center text-slate-400 text-center p-4">
                          <span className="text-4xl mb-3 opacity-50">📦</span>
                          <p className="text-xs font-extrabold text-slate-600">Issue Bag is empty</p>
                          <p className="text-[11px] mt-1">
                            Click + on source products to prepare transfer
                          </p>
                        </div>
                      ) : (
                        transferItems.map((item) => (
                          <div
                            key={item.product_id}
                            className="bg-slate-50 p-3 rounded-xl border border-indigo-200/80 shadow-2xs relative"
                          >
                            <div className="flex justify-between items-start mb-2 pr-8">
                              <div>
                                <p className="font-extrabold text-slate-900 text-xs leading-tight">
                                  {item.products.name}
                                </p>
                                <p className="text-[10px] font-mono text-slate-500 mt-0.5">
                                  {item.products.code || '-'}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleRemoveFromBag(item.product_id)}
                                className="text-rose-500 hover:text-rose-700 bg-rose-50 p-1.5 rounded-lg transition-colors absolute top-2.5 right-2.5 cursor-pointer"
                                title="Remove"
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                            <div className="flex items-center justify-between mt-2 pt-2 border-t border-slate-200">
                              <div className="text-[10px] font-extrabold text-slate-500">
                                MAX:{' '}
                                <span className="text-slate-900">
                                  {item.max_qty.toLocaleString()}
                                </span>
                              </div>
                              <div className="flex items-center space-x-2">
                                <span className="text-[10px] font-extrabold text-indigo-700 uppercase">
                                  Qty:
                                </span>
                                <input
                                  type="number"
                                  inputMode="numeric"
                                  min={1}
                                  max={item.max_qty}
                                  value={item.transfer_qty}
                                  onChange={(e) =>
                                    handleUpdateTransferQty(item.product_id, e.target.value)
                                  }
                                  onWheel={(e) => e.currentTarget.blur()}
                                  onKeyDown={preventArrowStep}
                                  className={`w-24 text-right px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-black text-emerald-700 outline-none focus:border-emerald-600 ${NO_SPINNER_CLS}`}
                                  placeholder="0"
                                />
                                <span className="text-[10px] font-bold text-slate-500 uppercase w-9">
                                  {item.products.unit_type}
                                </span>
                              </div>
                            </div>
                          </div>
                        ))
                      )}
                    </div>

                    <div className="p-4 border-t border-slate-200 bg-slate-50 shrink-0 mt-auto">
                      <button
                        type="submit"
                        form="transfer-form"
                        disabled={isSubmitting || transferItems.length === 0 || !sourceWh}
                        className="w-full bg-gradient-to-r from-slate-900 to-indigo-950 hover:from-black hover:to-indigo-900 text-white font-black py-3 rounded-xl text-sm transition-all shadow-md flex justify-center disabled:opacity-45 cursor-pointer"
                      >
                        Review &amp; Confirm Direct Transfer ({transferItems.length} Item
                        {transferItems.length === 1 ? '' : 's'})
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* BOTTOM SECTION: Recent Transfers History */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col shrink-0">
              <div className="p-4 border-b border-slate-200 bg-slate-50/80 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-black text-slate-900 uppercase tracking-wide flex items-center gap-2">
                      <span>🚚</span> Recent Transfers / Issues ({filteredTransfers.length})
                      <span className="text-[11px] font-black px-2.5 py-0.5 rounded-full bg-indigo-100 text-indigo-800 border border-indigo-200 tabular-nums">
                        {filteredCompletedUnits.toLocaleString()} Active Units
                      </span>
                    </h3>
                    <p className="text-[11px] text-slate-500 font-semibold mt-0.5">
                      Edits and cancellations adjust both Source &amp; Destination stock atomically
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

                {/* Dedicated Spacious Filter Row (No Congested Date Picker) */}
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                  <div className="md:col-span-4">
                    <SportyDatePicker
                      value={historyDateFilter}
                      onChange={setHistoryDateFilter}
                      placeholder="Filter by Transfer Date"
                      allowClear
                      compact
                    />
                  </div>

                  <div className="md:col-span-4">
                    <select
                      value={historyWhFilter}
                      onChange={(e) => setHistoryWhFilter(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-white border-2 border-slate-200 rounded-2xl text-xs font-bold text-slate-900 outline-none focus:border-indigo-500 cursor-pointer"
                    >
                      <option value="ALL">All Assigned Warehouses</option>
                      {warehouses.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name}
                        </option>
                      ))}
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
                <table className="w-full text-left border-collapse table-auto min-w-[840px]">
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
                        <td colSpan={6} className="p-10 text-center">
                          <Loader2 size={24} className="animate-spin text-indigo-600 mx-auto" />
                        </td>
                      </tr>
                    ) : paginatedTransfers.length === 0 ? (
                      <tr>
                        <td
                          colSpan={6}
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

                        return (
                          <tr
                            key={t.id}
                            className={`hover:bg-slate-50 group transition-colors ${
                              isCancelled ? 'grayscale opacity-65' : ''
                            }`}
                          >
                            <td className="px-4 py-3 align-top">
                              <p className="font-extrabold text-slate-900 text-sm">
                                {formatGmt6DisplayDate(t.transfer_date || t.created_at)}
                              </p>
                              <p className="text-[10px] text-slate-400 font-semibold">
                                {formatGmt6DisplayTime(t.created_at)}
                              </p>
                              <p className="text-[10px] text-indigo-600 font-mono mt-0.5 font-bold">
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

                            <td className="px-4 py-3 text-right align-top">
                              <div className="flex flex-col items-end justify-start">
                                <div className="flex items-baseline space-x-1">
                                  <span className="font-black text-rose-600 text-lg tabular-nums">
                                    {totalQty.toLocaleString()}
                                  </span>
                                  <span className="text-[10px] text-slate-500 uppercase font-bold">
                                    Units
                                  </span>
                                </div>
                                <span className="text-[9px] font-extrabold bg-rose-50 text-rose-700 px-1.5 py-0.5 rounded border border-rose-200 mt-1 inline-block uppercase">
                                  {itemCount} Item{itemCount === 1 ? '' : 's'} • OUT
                                </span>
                              </div>
                            </td>

                            <td className="px-4 py-3 align-top text-center">
                              <span
                                className={`text-[10px] font-black px-2.5 py-1 rounded-full border inline-block mt-1 ${
                                  t.status === 'Completed'
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    : 'bg-slate-100 text-slate-500 border-slate-200'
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
                <div className="p-4 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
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

      {/* --- CONFIRM DIRECT TRANSFER MODAL --- */}
      {confirmTransferOpen && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-900/70 backdrop-blur-sm p-4"
          onClick={() => !isSubmitting && setConfirmTransferOpen(false)}
        >
          <div
            className="bg-white w-full max-w-lg rounded-2xl shadow-2xl overflow-hidden border border-indigo-200 flex flex-col max-h-[88vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 bg-indigo-50 border-b border-indigo-200 flex justify-between items-center shrink-0">
              <div>
                <h3 className="font-black text-indigo-950 text-base">
                  Confirm Direct Stock Transfer
                </h3>
                <p className="text-xs font-bold text-indigo-700 mt-0.5">
                  Date: {formatGmt6DisplayDate(transferDate)} • {destType}
                </p>
              </div>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => setConfirmTransferOpen(false)}
                className="p-1.5 bg-white border border-indigo-200 rounded-lg text-indigo-700 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-3 text-xs">
              <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-2">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 font-bold">From (Source):</span>
                  <span className="font-black text-slate-900 text-right">
                    {selectedSourceObj?.name || 'Source WH'}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 font-bold">To ({destType}):</span>
                  <span className="font-black text-indigo-700 text-right">{selectedDestLabel}</span>
                </div>
                {referenceNo && (
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500 font-bold">PO / Ref No:</span>
                    <span className="font-bold text-slate-800">{referenceNo}</span>
                  </div>
                )}
              </div>

              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-3.5 py-2 bg-slate-100 border-b border-slate-200 flex justify-between text-[10px] font-black uppercase text-slate-600">
                  <span>Items to Transfer ({transferItems.length})</span>
                  <span>Total: {bagTotalQty.toLocaleString()} Units</span>
                </div>
                <div className="divide-y divide-slate-100 max-h-52 overflow-y-auto">
                  {transferItems.map((item) => (
                    <div
                      key={item.product_id}
                      className="px-3.5 py-2.5 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="font-bold text-slate-900 truncate">{item.products.name}</p>
                        <p className="text-[10px] font-mono text-slate-500">
                          {item.products.code || '-'}
                        </p>
                      </div>
                      <span className="font-black text-indigo-700 shrink-0 tabular-nums">
                        {Number(item.transfer_qty).toLocaleString()} {item.products.unit_type}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="p-4 bg-slate-50 border-t border-slate-200 flex flex-col gap-2 shrink-0">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleConfirmDirectTransfer}
                className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-black text-sm shadow-md flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    <span>Transferring Atomically...</span>
                  </>
                ) : (
                  '✓ Yes, Execute Direct Transfer'
                )}
              </button>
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
      )}

      {/* --- BIG GREEN TICK SUCCESS POPUP --- */}
      {successPopup && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-900/75 backdrop-blur-sm p-4"
          onClick={() => setSuccessPopup(null)}
        >
          <div
            className="bg-white w-full max-w-sm rounded-3xl shadow-2xl overflow-hidden border border-emerald-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="pt-7 pb-5 px-6 bg-gradient-to-b from-emerald-50 to-white flex flex-col items-center text-center">
              <div className="w-20 h-20 rounded-full bg-emerald-100 flex items-center justify-center ring-8 ring-emerald-50 mb-4">
                <div className="w-14 h-14 rounded-full bg-emerald-600 text-white flex items-center justify-center text-3xl font-black shadow-lg">
                  ✓
                </div>
              </div>
              <h3 className="text-xl font-black text-slate-900">Transfer Completed!</h3>
              <p className="text-[11px] font-mono font-black text-indigo-700 bg-indigo-50 border border-indigo-200 px-3 py-0.5 rounded-full mt-2">
                {successPopup.txnCode}
              </p>
              <p className="text-xs font-semibold text-slate-600 mt-2.5 leading-relaxed">
                Transferred <strong>{successPopup.itemCount}</strong> item(s) totaling{' '}
                <strong className="text-emerald-700">
                  {successPopup.totalQty.toLocaleString()} units
                </strong>{' '}
                from <strong>{successPopup.sourceName}</strong> →{' '}
                <strong>{successPopup.destLabel}</strong> ({successPopup.dateStr}).
              </p>
            </div>
            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setSuccessPopup(null)}
                className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-sm shadow-md cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* --- DETAILS MODAL --- */}
      {detailsModalOpen && selectedTransferDetails && (
        <div
          className="fixed inset-0 z-[105] flex items-center justify-center bg-slate-900/65 backdrop-blur-sm p-4"
          onClick={() => setDetailsModalOpen(false)}
        >
          <div
            className="bg-white w-full max-w-md rounded-2xl shadow-2xl overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 border-b border-slate-200 bg-slate-50 flex justify-between items-center">
              <div>
                <h3 className="font-black text-slate-900">Transfer Details</h3>
                <p className="text-[10px] text-indigo-600 font-mono font-bold mt-0.5">
                  TXN-{selectedTransferDetails.id.split('-')[0].toUpperCase()}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailsModalOpen(false)}
                className="text-slate-500 hover:text-slate-800 bg-white p-1.5 rounded-lg border border-slate-200 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto custom-scrollbar">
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
                        : 'text-slate-500'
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
                      className="flex justify-between items-center bg-white border border-slate-200 p-3 rounded-xl shadow-2xs"
                    >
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

      {/* --- EDIT MODAL (WITH SPORTY DATE PICKER) --- */}
      {editModalOpen && transferToEdit && (
        <div
          className="fixed inset-0 z-[105] flex items-center justify-center bg-slate-900/65 backdrop-blur-sm p-4"
          onClick={() => !isSubmitting && setEditModalOpen(false)}
        >
          <div
            className="bg-white w-full max-w-md rounded-2xl shadow-2xl overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 border-b border-slate-200 bg-slate-50 flex justify-between items-center">
              <div>
                <h3 className="font-black text-slate-900">Edit Transfer Details</h3>
                <p className="text-[10px] text-indigo-600 font-mono font-bold mt-0.5">
                  TXN-{transferToEdit.id.split('-')[0].toUpperCase()}
                </p>
              </div>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => setEditModalOpen(false)}
                className="text-slate-500 hover:text-slate-800 bg-white p-1.5 rounded-lg border border-slate-200 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <form
              onSubmit={handleSaveEdit}
              className="p-5 space-y-4 max-h-[78vh] overflow-y-auto custom-scrollbar"
            >
              <SportyDatePicker
                label="Transfer Date (GMT+6)"
                value={editDate}
                onChange={setEditDate}
                compact
                required
              />

              <div>
                <label className="block text-[10px] font-extrabold text-slate-500 uppercase mb-1.5">
                  Transferred Items
                </label>
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 max-h-56 overflow-y-auto space-y-3 custom-scrollbar">
                  {loadingEditItems ? (
                    <div className="text-center text-xs text-slate-500 py-5 flex items-center justify-center gap-2">
                      <Loader2 size={15} className="animate-spin text-indigo-600" /> Loading live
                      capacities...
                    </div>
                  ) : editItems.length === 0 ? (
                    <div className="text-center text-xs text-slate-400 py-4">No items found.</div>
                  ) : (
                    editItems.map((item, idx) => (
                      <div
                        key={item.id}
                        className="flex justify-between items-center text-sm border-b border-slate-200 pb-3 last:border-0 last:pb-0 gap-2"
                      >
                        <div className="min-w-0">
                          <span className="font-extrabold text-slate-900 block text-xs truncate">
                            {item.products?.name}
                          </span>
                          <span className="text-[10px] font-bold text-slate-500 mt-0.5 block">
                            Source Max:{' '}
                            <span className="text-emerald-700 font-black">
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
                            max={item.max_capacity}
                            value={item.quantity}
                            onChange={(e) => {
                              const raw = e.target.value;
                              const val = raw === '' ? '' : Math.max(0, parseInt(raw, 10) || 0);
                              setEditItems((prev) =>
                                prev.map((row, currIdx) =>
                                  currIdx === idx ? { ...row, quantity: val } : row
                                )
                              );
                            }}
                            onWheel={(e) => e.currentTarget.blur()}
                            onKeyDown={preventArrowStep}
                            className={`w-20 text-right px-2 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-black text-indigo-700 outline-none focus:border-indigo-600 ${NO_SPINNER_CLS}`}
                          />
                          <span className="text-[10px] text-slate-500 uppercase font-bold w-8">
                            {item.products?.unit_type || 'pcs'}
                          </span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-extrabold text-slate-500 uppercase mb-1.5">
                  Remarks / Details
                </label>
                <input
                  type="text"
                  value={editRemarks}
                  onChange={(e) => setEditRemarks(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-xs text-slate-900 font-bold outline-none focus:border-indigo-500"
                />
              </div>

              <button
                type="submit"
                disabled={isSubmitting || loadingEditItems}
                className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-black py-3 rounded-xl text-sm transition-all shadow-md flex justify-center items-center disabled:opacity-50 cursor-pointer"
              >
                {isSubmitting ? 'Saving Atomically...' : 'Save Changes & Update Stock'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* --- CANCEL & REVERT MODAL --- */}
      {cancelModalOpen && transferToCancel && (
        <div
          className="fixed inset-0 z-[105] flex items-center justify-center bg-slate-900/65 backdrop-blur-sm p-4"
          onClick={() => !isSubmitting && setCancelModalOpen(false)}
        >
          <div
            className="bg-white w-full max-w-md rounded-2xl shadow-2xl overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 border-b border-rose-100 bg-rose-50 flex justify-between items-center">
              <h3 className="font-black text-rose-900">Cancel &amp; Revert Transfer</h3>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => setCancelModalOpen(false)}
                className="text-rose-500 hover:text-rose-700 bg-white p-1.5 rounded-lg border border-rose-200 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-6 text-center">
              <div className="w-16 h-16 bg-rose-100 text-rose-600 rounded-full flex items-center justify-center mx-auto mb-4 text-2xl">
                ⚠️
              </div>
              <h4 className="text-lg font-black text-slate-900 mb-2">Revert Transfer Stock?</h4>
              <p className="text-xs text-slate-600 mb-6 leading-relaxed">
                Cancelling{' '}
                <strong className="text-slate-900">
                  TXN-{transferToCancel.id.split('-')[0].toUpperCase()}
                </strong>{' '}
                will atomically revert stock from Destination back to{' '}
                <strong className="text-slate-900">{transferToCancel.from_warehouse?.name}</strong>.
                (Automatically blocked if destination warehouse has already distributed those
                units.)
              </p>
              <button
                type="button"
                onClick={confirmCancelTransfer}
                disabled={isSubmitting}
                className="w-full bg-rose-600 hover:bg-rose-700 text-white font-black py-3 rounded-xl shadow-md transition-all flex justify-center items-center text-sm disabled:opacity-50 cursor-pointer"
              >
                {isSubmitting ? 'Reverting Atomically...' : 'Yes, Cancel & Revert Transfer'}
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => setCancelModalOpen(false)}
                className="w-full bg-slate-100 text-slate-700 hover:bg-slate-200 font-bold py-2.5 rounded-xl mt-2.5 text-xs transition-all cursor-pointer"
              >
                Keep Transfer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}