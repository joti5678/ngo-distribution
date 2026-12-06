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
  ArrowLeft,
  CheckCircle2,
  Edit3,
  Eye,
  FileSpreadsheet,
  FileText,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';

const INCIDENT_TYPES = [
  'Damaged / Broken',
  'Missing / Shortage (Gap)',
  'Expired / Unusable',
  'Cylinder Leaked / Defective (LPG)',
  'Other Loss',
];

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

interface BagItem {
  product_id: string;
  products: StockItem['products'];
  max_qty: number;
  loss_qty: number | '';
}

interface DamageLog {
  id: string;
  warehouse_id: string;
  product_id: string;
  quantity: number;
  reference_no: string | null;
  remarks: string | null;
  created_at: string;
  created_by_email?: string | null;
  updated_at?: string | null;
  updated_by_email?: string | null;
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
  const [incidentType, setIncidentType] = useState<string>(INCIDENT_TYPES[0]);
  const [reportedBy, setReportedBy] = useState<string>('');
  const [remarks, setRemarks] = useState<string>('');
  const [referenceNo, setReferenceNo] = useState<string>('');

  // Builder States
  const [bagItems, setBagItems] = useState<BagItem[]>([]);
  const [stockSearch, setStockSearch] = useState<string>('');

  // Confirm & Success Popups (with Idempotency Key)
  const [confirmSaveOpen, setConfirmSaveOpen] = useState<boolean>(false);
  const [pendingClientReqId, setPendingClientReqId] = useState<string>('');
  const [successPopup, setSuccessPopup] = useState<{
    warehouseName: string;
    incidentType: string;
    itemCount: number;
    totalQty: number;
    dateStr: string;
  } | null>(null);

  // History Filters & Pagination
  const [tableSearch, setTableSearch] = useState<string>('');
  const [historyWhFilter, setHistoryWhFilter] = useState<string>('ALL');
  const [historyDateFilter, setHistoryDateFilter] = useState<string>('');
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

      if (allowedWhs.length === 1) {
        setSelectedWh((prev) => prev || allowedWhs[0].id);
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
  }, [tableSearch, historyWhFilter, historyDateFilter]);

  const handleSelectWarehouse = (whId: string) => {
    setSelectedWh(whId);
    setBagItems([]);
    setStockSearch('');
  };

  const availableStock = useMemo(() => {
    if (!selectedWh) return [];
    return allInventory.filter((item) => item.warehouse_id === selectedWh && item.quantity > 0);
  }, [allInventory, selectedWh]);

  const filteredStock = useMemo(() => {
    const q = stockSearch.trim().toLowerCase();
    if (!q) return availableStock;
    return availableStock.filter(
      (s) =>
        s.products.name.toLowerCase().includes(q) ||
        s.products.code.toLowerCase().includes(q) ||
        s.products.product_type.toLowerCase().includes(q)
    );
  }, [availableStock, stockSearch]);

  const handleAddToBag = (stockItem: StockItem) => {
    if (bagItems.some((item) => item.product_id === stockItem.product_id)) {
      showMessage('Item is already in the deduction bag.', 'error');
      return;
    }
    setBagItems((prev) => [
      ...prev,
      {
        product_id: stockItem.product_id,
        products: stockItem.products,
        max_qty: stockItem.quantity,
        loss_qty: '',
      },
    ]);
  };

  const handleUpdateBagQty = (productId: string, qtyStr: string) => {
    setBagItems((prev) =>
      prev.map((item) => {
        if (item.product_id !== productId) return item;
        if (qtyStr === '') return { ...item, loss_qty: '' };
        const parsed = parseInt(qtyStr, 10) || 0;
        const clamped = parsed > item.max_qty ? item.max_qty : parsed < 0 ? 0 : parsed;
        return { ...item, loss_qty: clamped };
      })
    );
  };

  const handleRemoveFromBag = (productId: string) => {
    setBagItems((prev) => prev.filter((i) => i.product_id !== productId));
  };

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
    if (bagItems.some((i) => !i.loss_qty || Number(i.loss_qty) <= 0)) {
      showMessage('Loss/Damage quantities must be greater than 0 for all items.', 'error');
      return;
    }
    if (bagItems.some((i) => Number(i.loss_qty) > i.max_qty)) {
      showMessage('Loss quantity cannot exceed available warehouse stock.', 'error');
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
              quantity: Number(i.loss_qty),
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
      const totalQty = bagItems.reduce((s, i) => s + (Number(i.loss_qty) || 0), 0);

      setConfirmSaveOpen(false);
      setSuccessPopup({
        warehouseName: whName,
        incidentType,
        itemCount: bagItems.length,
        totalQty,
        dateStr: formatGmt6DisplayDate(`${entryDate}T12:00:00+06:00`),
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
    if (!editingTxn) return;

    const newQty = Math.floor(Number(editQty));
    if (isNaN(newQty) || newQty <= 0) {
      showMessage('Quantity must be greater than 0.', 'error');
      return;
    }
    if (!loadingEditStock && newQty > editMaxCapacity) {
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

      showMessage(data.message || 'Record updated and stock adjusted atomically.', 'success');
      setEditModalOpen(false);
      await fetchGapDamageData();
    } catch (err: any) {
      showMessage(err?.message || 'Update failed.', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const confirmRevert = async () => {
    if (!txnToRevert) return;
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

      showMessage(data.message || 'Record deleted and stock restored safely.', 'success');
      setRevertModalOpen(false);
      setTxnToRevert(null);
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
      return matchSearch && matchWh && matchDate;
    });
  }, [damageLogs, tableSearch, historyWhFilter, historyDateFilter]);

  const filteredTotalLoss = useMemo(
    () => filteredLogs.reduce((sum, t) => sum + (Number(t.quantity) || 0), 0),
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

  // --- STYLED EXCEL & PDF EXPORTS ---
  const handleExportExcel = async () => {
    if (filteredLogs.length === 0) return;
    setExportingExcel(true);
    try {
      const cols: StyledExcelColumn[] = [
        { key: 'sl', header: 'SL', width: 7, align: 'center' },
        { key: 'date', header: 'Date (GMT+6)', width: 14, align: 'center' },
        { key: 'time', header: 'Time (GMT+6)', width: 13, align: 'center' },
        { key: 'txn_id', header: 'System TXN ID', width: 16, align: 'center' },
        { key: 'ref_no', header: 'Ref / Report No', width: 16, align: 'center' },
        { key: 'warehouse', header: 'Warehouse', width: 26, align: 'left' },
        { key: 'prod_code', header: 'Product Code', width: 15, align: 'center' },
        { key: 'product', header: 'Product Name', width: 32, align: 'left' },
        { key: 'type', header: 'Category', width: 11, align: 'center' },
        { key: 'qty', header: 'Deducted Qty (LOSS)', width: 17, align: 'right', numFmt: '#,##0' },
        { key: 'unit', header: 'Unit', width: 10, align: 'center' },
        { key: 'remarks', header: 'Incident & Remarks', width: 38, align: 'left' },
        { key: 'logged_by', header: 'Logged By', width: 24, align: 'left' },
        { key: 'updated_by', header: 'Last Updated By', width: 24, align: 'left' },
      ];

      const firstDataRow = 5;
      const rows = filteredLogs.map((t, idx) => ({
        sl: idx + 1,
        date: formatGmt6DisplayDate(t.created_at),
        time: formatGmt6DisplayTime(t.created_at),
        txn_id: `TXN-${t.id.split('-')[0].toUpperCase()}`,
        ref_no: t.reference_no || '-',
        warehouse: t.warehouses?.name || 'Unknown',
        prod_code: t.products?.code || '-',
        product: t.products?.name || 'Unknown',
        type: t.products?.product_type || '-',
        qty: t.quantity,
        unit: t.products?.unit_type || 'pcs',
        remarks: t.remarks || '-',
        logged_by: t.created_by_email || 'System',
        updated_by: t.updated_by_email || '-',
      }));
      const lastRow = firstDataRow + rows.length - 1;

      await exportStyledExcelWorkbook(`Gap_Damage_Report_${getTodayGmt6()}.xlsx`, [
        {
          sheetName: 'Gap & Damage Audit',
          title: 'Warehouse Gap, Damage & Loss — Audit Report',
          subtitle: `Warehouse: ${
            historyWhFilter === 'ALL'
              ? 'All Assigned Warehouses'
              : warehouses.find((w) => w.id === historyWhFilter)?.name || 'Selected WH'
          }  |  Date Filter: ${historyDateFilter || 'All Dates'}  |  Records: ${rows.length}`,
          columns: cols,
          rows,
          totalsRow: {
            sl: '',
            date: 'GRAND TOTAL',
            time: '',
            txn_id: `${rows.length} Record(s)`,
            ref_no: '',
            warehouse: '',
            prod_code: '',
            product: '',
            type: '',
            qty: { formula: `SUM(J${firstDataRow}:J${lastRow})` },
            unit: '',
            remarks: '',
            logged_by: '',
            updated_by: '',
          },
        },
      ]);
    } finally {
      setExportingExcel(false);
    }
  };

  const handleExportPDF = () => {
    if (filteredLogs.length === 0) return;
    const doc = new jsPDF('landscape');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(30, 41, 59);
    doc.text('Warehouse Gap, Damage & Loss — Audit Report', 14, 15);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Records: ${filteredLogs.length} | Date Filter: ${
        historyDateFilter || 'All Dates'
      } | Generated (GMT+6): ${formatGmt6DateTime(new Date().toISOString())}`,
      14,
      21
    );

    const tableRows = filteredLogs.map((t, idx) => {
      const txnId = `TXN-${t.id.split('-')[0].toUpperCase()}`;
      const createdAudit = `Log: ${t.created_by_email || 'System'}`;
      const updatedAudit = t.updated_by_email ? `\nUpd: ${t.updated_by_email}` : '';
      return [
        idx + 1,
        `${formatGmt6DisplayDate(t.created_at)}\n${formatGmt6DisplayTime(t.created_at)}`,
        `${txnId}${t.reference_no ? `\nRef: ${t.reference_no}` : ''}`,
        t.warehouses?.name || 'Unknown',
        `${t.products?.name || 'Unknown'}\n[${t.products?.code || '-'}]`,
        `-${t.quantity.toLocaleString()} ${t.products?.unit_type || ''}`,
        t.remarks || '-',
        `${createdAudit}${updatedAudit}`,
      ];
    });

    autoTable(doc, {
      head: [
        [
          'SL',
          'Date & Time',
          'TXN & Ref',
          'Warehouse',
          'Product Details',
          'Qty (Loss)',
          'Incident & Remarks',
          'User Audit',
        ],
      ],
      body: tableRows,
      startY: 26,
      theme: 'grid',
      styles: { fontSize: 7.5, cellPadding: 2.3, overflow: 'linebreak', textColor: [15, 23, 42] },
      headStyles: { fillColor: [225, 29, 72], textColor: [255, 255, 255], fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [255, 241, 242] },
      columnStyles: {
        0: { halign: 'center', cellWidth: 11 },
        5: { halign: 'right', fontStyle: 'bold', textColor: [225, 29, 72] },
      },
    });

    doc.save(`Gap_Damage_Report_${getTodayGmt6()}.pdf`);
  };

  const bagTotalLoss = useMemo(
    () => bagItems.reduce((sum, item) => sum + (Number(item.loss_qty) || 0), 0),
    [bagItems]
  );

  const selectedWhObj = warehouses.find((w) => w.id === selectedWh);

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
            {/* Spacious 2-Row Settings Card (Zero Date Picker Congestion) */}
            <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
              {/* Row 1: Affected Warehouse + Spacious SportyDatePicker */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
                <div className="lg:col-span-7">
                  <label className="block text-[10.5px] font-black text-rose-700 uppercase tracking-wider mb-1.5">
                    Affected Warehouse *
                  </label>
                  <select
                    value={selectedWh}
                    onChange={(e) => handleSelectWarehouse(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-rose-50/40 border-2 border-rose-300 rounded-2xl text-xs sm:text-sm text-slate-900 font-black outline-none focus:border-rose-600 focus:bg-white cursor-pointer h-[48px]"
                  >
                    {warehouses.length > 1 && (
                      <option value="">-- Choose Affected Warehouse --</option>
                    )}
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

              {/* Row 2: Incident Type + Live Warehouse Context */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-slate-100 items-end">
                <div>
                  <label className="block text-[10.5px] font-black text-slate-600 uppercase tracking-wider mb-1.5">
                    Incident / Loss Type
                  </label>
                  <select
                    value={incidentType}
                    onChange={(e) => setIncidentType(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border-2 border-slate-300 rounded-2xl text-xs sm:text-sm text-slate-900 font-bold outline-none focus:border-rose-500 focus:bg-white cursor-pointer"
                  >
                    {INCIDENT_TYPES.map((type) => (
                      <option key={type} value={type}>
                        {type}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="px-3.5 py-2.5 rounded-2xl bg-rose-50/60 border border-rose-200/80 flex items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-rose-900 flex items-center gap-1.5">
                    <AlertTriangle size={14} className="text-rose-600 shrink-0" />
                    <span>
                      {selectedWhObj
                        ? `${availableStock.length} active product(s) available in ${selectedWhObj.name}`
                        : 'Select an affected warehouse to view available stock'}
                    </span>
                  </span>
                  <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-white text-rose-700 border border-rose-200 shrink-0">
                    Atomic Out
                  </span>
                </div>
              </div>
            </div>

            {/* 2-Column Interactive Builder */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm flex flex-col md:flex-row min-h-[560px] overflow-hidden">
              {/* Left Column: Catalog-Ordered Available Stock */}
              <div className="w-full md:w-1/2 flex flex-col border-b md:border-b-0 md:border-r border-slate-200 bg-slate-50/50 min-h-[360px]">
                <div className="p-4 border-b border-slate-200 bg-white shrink-0">
                  <div className="flex items-center justify-between mb-2.5">
                    <h4 className="font-black text-slate-800 text-xs uppercase tracking-wide">
                      Available Stock in Warehouse
                    </h4>
                    {selectedWh && (
                      <span className="text-[10px] font-bold text-slate-500">
                        {filteredStock.length} item(s)
                      </span>
                    )}
                  </div>
                  <div className="relative">
                    <Search
                      size={14}
                      className="text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    />
                    <input
                      type="text"
                      placeholder="Search available items by name or code..."
                      value={stockSearch}
                      onChange={(e) => setStockSearch(e.target.value)}
                      disabled={!selectedWh}
                      className="w-full pl-9 pr-8 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-bold text-slate-900 outline-none focus:border-rose-500 focus:bg-white disabled:bg-slate-100 disabled:cursor-not-allowed"
                    />
                    {stockSearch && (
                      <button
                        type="button"
                        onClick={() => setStockSearch('')}
                        className="absolute inset-y-0 right-0 pr-2.5 flex items-center text-slate-400 hover:text-slate-600 cursor-pointer"
                        title="Clear search"
                      >
                        <X size={14} />
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto p-3 space-y-2 max-h-[420px] md:max-h-[500px] custom-scrollbar">
                  {isLoading ? (
                    <div className="p-10 flex flex-col items-center justify-center gap-2 text-slate-400">
                      <Loader2 size={24} className="animate-spin text-rose-600" />
                      <span className="text-xs font-bold">Loading warehouse stock...</span>
                    </div>
                  ) : !selectedWh ? (
                    <div className="text-center p-8 text-slate-400 text-xs font-bold border-2 border-dashed border-slate-200 rounded-xl m-2">
                      Select an affected warehouse above to view available stock.
                    </div>
                  ) : filteredStock.length === 0 ? (
                    <div className="text-center p-8 text-slate-400 text-xs font-bold">
                      No matching available stock in this warehouse.
                    </div>
                  ) : (
                    filteredStock.map((stock) => {
                      const alreadyAdded = bagItems.some((b) => b.product_id === stock.product_id);
                      const isLpg = String(stock.products.product_type || '')
                        .toUpperCase()
                        .includes('LPG');
                      return (
                        <div
                          key={stock.id}
                          className={`flex items-center justify-between p-3 border rounded-xl bg-white shadow-2xs transition-colors ${
                            alreadyAdded
                              ? 'border-rose-300 bg-rose-50/30'
                              : 'border-slate-200 hover:border-rose-400'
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
                                {stock.products.product_type}
                              </span>
                              <p className="font-extrabold text-slate-900 text-xs truncate">
                                {stock.products.name}
                              </p>
                            </div>
                            <p className="text-[10px] text-slate-500 font-mono mt-1">
                              Code: {stock.products.code || '-'} | In Stock:{' '}
                              <span className="font-black text-slate-800">
                                {stock.quantity.toLocaleString()}
                              </span>{' '}
                              {stock.products.unit_type}
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={alreadyAdded}
                            onClick={() => handleAddToBag(stock)}
                            className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 transition-colors shadow-2xs ${
                              alreadyAdded
                                ? 'bg-rose-600 text-white border-rose-600 cursor-default'
                                : 'bg-rose-50 border-rose-200 text-rose-600 hover:bg-rose-600 hover:text-white cursor-pointer'
                            }`}
                            title={alreadyAdded ? 'Already in bag' : 'Add to Deduction Bag'}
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

              {/* Right Column: Deduction Bag & Bottom Fields */}
              <div className="w-full md:w-1/2 flex flex-col bg-white min-h-[420px]">
                <div className="p-4 border-b border-rose-200 bg-gradient-to-r from-rose-50 to-orange-50 shrink-0 flex justify-between items-center">
                  <h4 className="font-black text-rose-950 text-xs uppercase tracking-wide flex items-center gap-2">
                    <AlertTriangle size={15} className="text-rose-600" />
                    <span>Loss / Damage Deduction Bag</span>
                  </h4>
                  <div className="flex items-center gap-2">
                    {bagTotalLoss > 0 && (
                      <span className="text-[10px] font-black px-2.5 py-0.5 rounded-full bg-white text-rose-800 border border-rose-200 tabular-nums">
                        Total: -{bagTotalLoss.toLocaleString()}
                      </span>
                    )}
                    <span className="bg-rose-600 text-white text-[10px] font-black px-2.5 py-0.5 rounded-full">
                      {bagItems.length} Items
                    </span>
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto p-3 space-y-2.5 max-h-[340px] md:max-h-[360px] custom-scrollbar relative">
                  {bagItems.length === 0 ? (
                    <div className="h-full min-h-[200px] flex flex-col items-center justify-center text-slate-400 text-center p-4">
                      <span className="text-4xl mb-3 opacity-50">🗑️</span>
                      <p className="text-xs font-extrabold text-slate-600">
                        No items selected for deduction
                      </p>
                      <p className="text-[11px] mt-1">
                        Click the + button on available stock items to add them here
                      </p>
                    </div>
                  ) : (
                    bagItems.map((item) => (
                      <div
                        key={item.product_id}
                        className="bg-slate-50 p-3 rounded-xl border border-rose-200/80 shadow-2xs relative"
                      >
                        <div className="flex justify-between items-start mb-2 pr-8 border-b border-slate-200/80 pb-2">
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
                        <div className="flex items-center justify-between mt-2">
                          <span className="text-[10px] font-extrabold text-slate-500 uppercase">
                            Max Avail:{' '}
                            <strong className="text-slate-800">
                              {item.max_qty.toLocaleString()}
                            </strong>
                          </span>
                          <div className="flex items-center space-x-2">
                            <span className="text-[10px] font-extrabold text-rose-700 uppercase">
                              Loss Qty:
                            </span>
                            <input
                              type="number"
                              inputMode="numeric"
                              min={1}
                              max={item.max_qty}
                              value={item.loss_qty}
                              onChange={(e) => handleUpdateBagQty(item.product_id, e.target.value)}
                              onWheel={(e) => e.currentTarget.blur()}
                              onKeyDown={preventArrowStep}
                              placeholder="0"
                              className={`w-24 text-right px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-black text-rose-700 outline-none focus:border-rose-600 ${NO_SPINNER_CLS}`}
                            />
                            <span className="text-[10px] font-bold text-slate-500 uppercase w-10">
                              {item.products.unit_type}
                            </span>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {/* Bottom Section: Reported By, Ref No, Remarks & Submit */}
                <form
                  onSubmit={handleInitiateSubmit}
                  className="p-4 border-t border-slate-200 bg-slate-50 shrink-0 space-y-3 mt-auto"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[10px] font-extrabold text-slate-500 uppercase tracking-wide mb-1">
                        Reported By
                      </label>
                      <input
                        type="text"
                        value={reportedBy}
                        onChange={(e) => setReportedBy(e.target.value)}
                        placeholder="Name / Designation"
                        className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900 font-bold outline-none focus:border-rose-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-extrabold text-slate-500 uppercase tracking-wide mb-1">
                        Incident / Ref No (Optional)
                      </label>
                      <input
                        type="text"
                        value={referenceNo}
                        onChange={(e) => setReferenceNo(e.target.value)}
                        placeholder="Leave blank if N/A"
                        className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900 font-bold outline-none focus:border-rose-500"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[10px] font-extrabold text-slate-500 uppercase tracking-wide mb-1">
                      Specific Cause / Detailed Remarks
                    </label>
                    <textarea
                      rows={2}
                      value={remarks}
                      onChange={(e) => setRemarks(e.target.value)}
                      placeholder="Write detailed explanation of the gap, damage, or loss..."
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900 font-semibold outline-none focus:border-rose-500 resize-none custom-scrollbar"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={isSubmitting || bagItems.length === 0 || !selectedWh}
                    className="w-full bg-gradient-to-r from-rose-600 to-red-600 hover:from-rose-700 hover:to-red-700 text-white font-black py-3 rounded-xl text-sm transition-all shadow-md flex items-center justify-center disabled:opacity-45 cursor-pointer"
                  >
                    Review &amp; Deduct Damaged Stock ({bagItems.length} Item
                    {bagItems.length === 1 ? '' : 's'})
                  </button>
                </form>
              </div>
            </div>

            {/* Bottom List: Historical Gap & Damage Logs with Spacious SportyDatePicker */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm flex flex-col overflow-hidden">
              <div className="p-4 border-b border-slate-200 bg-slate-50/80 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-black text-slate-900 text-sm uppercase tracking-wide flex items-center gap-2">
                      <span>📉</span> Recorded Gap &amp; Damage History ({filteredLogs.length})
                      <span className="text-[11px] font-black px-2.5 py-0.5 rounded-full bg-rose-100 text-rose-800 border border-rose-200 tabular-nums">
                        -{filteredTotalLoss.toLocaleString()} Units
                      </span>
                    </h3>
                    <p className="text-[11px] text-slate-500 font-semibold mt-0.5">
                      Editing or deleting restores/adjusts warehouse stock atomically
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

                {/* Dedicated Spacious Filter Row (No Congested Date Picker) */}
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                  <div className="md:col-span-4">
                    <SportyDatePicker
                      value={historyDateFilter}
                      onChange={setHistoryDateFilter}
                      placeholder="Filter by Incident Date"
                      allowClear
                      compact
                    />
                  </div>

                  <div className="md:col-span-4">
                    <select
                      value={historyWhFilter}
                      onChange={(e) => setHistoryWhFilter(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-white border-2 border-slate-200 rounded-2xl text-xs font-bold text-slate-900 outline-none focus:border-rose-500 cursor-pointer"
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
                      placeholder="Search TXN, Product, Cause..."
                      value={tableSearch}
                      onChange={(e) => setTableSearch(e.target.value)}
                      className="w-full pl-9 pr-3 py-2.5 bg-white border-2 border-slate-200 rounded-2xl text-xs font-bold text-slate-900 outline-none focus:border-rose-500"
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
                        Warehouse
                      </th>
                      <th className="px-4 py-3.5 text-[11px] font-black text-slate-600 uppercase">
                        Product Details
                      </th>
                      <th className="px-4 py-3.5 text-[11px] font-black text-slate-600 uppercase">
                        Incident / Cause
                      </th>
                      <th className="px-4 py-3.5 text-[11px] font-black text-slate-600 uppercase text-right">
                        Deducted Qty
                      </th>
                      <th className="px-4 py-3.5 text-[11px] font-black text-slate-600 uppercase text-right w-40">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {isLoading ? (
                      <tr>
                        <td colSpan={6} className="p-10 text-center">
                          <Loader2 size={24} className="animate-spin text-rose-600 mx-auto" />
                        </td>
                      </tr>
                    ) : paginatedLogs.length === 0 ? (
                      <tr>
                        <td
                          colSpan={6}
                          className="p-10 text-center text-sm text-slate-500 font-semibold"
                        >
                          No gap or damage records found matching your filters.
                        </td>
                      </tr>
                    ) : (
                      paginatedLogs.map((txn) => {
                        const txnId = `TXN-${txn.id.split('-')[0].toUpperCase()}`;
                        const isLpg = String(txn.products?.product_type || '')
                          .toUpperCase()
                          .includes('LPG');

                        return (
                          <tr key={txn.id} className="hover:bg-slate-50 transition-colors group">
                            <td className="px-4 py-3 align-top">
                              <p className="font-extrabold text-slate-900 text-sm">
                                {formatGmt6DisplayDate(txn.created_at)}
                              </p>
                              <p className="text-[10px] text-slate-400 font-semibold">
                                {formatGmt6DisplayTime(txn.created_at)}
                              </p>
                              <p className="text-[10px] text-indigo-600 font-mono font-bold mt-0.5">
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
                              <p className="font-extrabold text-slate-900 text-sm">
                                {txn.products?.name || 'Unknown'}
                              </p>
                              <p className="text-[10px] text-slate-500 font-mono mt-0.5">
                                Code: {txn.products?.code || 'N/A'}
                              </p>
                            </td>

                            <td className="px-4 py-3 align-top max-w-[280px]">
                              <span className="text-[8.5px] font-black bg-rose-50 text-rose-700 px-2 py-0.5 rounded border border-rose-200 inline-block mb-1 uppercase">
                                DAMAGE / LOSS
                              </span>
                              <p className="text-xs text-slate-700 font-semibold whitespace-pre-wrap [overflow-wrap:anywhere]">
                                {txn.remarks || '-'}
                              </p>
                            </td>

                            <td className="px-4 py-3 text-right align-top whitespace-nowrap">
                              <span className="font-black text-rose-600 text-lg tabular-nums">
                                -{txn.quantity.toLocaleString()}
                              </span>
                              <span className="text-[10px] text-slate-500 ml-1 uppercase font-bold">
                                {txn.products?.unit_type || 'pcs'}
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
                                  onClick={() => openEditModal(txn)}
                                  className="p-1.5 text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors cursor-pointer"
                                  title="Edit Quantity & Remarks"
                                >
                                  <Edit3 size={15} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setTxnToRevert(txn);
                                    setRevertModalOpen(true);
                                  }}
                                  className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                                  title="Delete & Restore Stock"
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
                <div className="p-4 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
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

      {/* --- CONFIRM DEDUCTION MODAL --- */}
      {confirmSaveOpen && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-900/70 backdrop-blur-sm p-4"
          onClick={() => !isSubmitting && setConfirmSaveOpen(false)}
        >
          <div
            className="bg-white w-full max-w-lg rounded-2xl shadow-2xl overflow-hidden border border-rose-200 flex flex-col max-h-[88vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 bg-rose-50 border-b border-rose-200 flex justify-between items-center shrink-0">
              <div>
                <h3 className="font-black text-rose-950 text-base">
                  Confirm Gap / Damage Deduction
                </h3>
                <p className="text-xs font-bold text-rose-700 mt-0.5">
                  {selectedWhObj?.name || 'Warehouse'} •{' '}
                  {formatGmt6DisplayDate(`${entryDate}T12:00:00+06:00`)}
                </p>
              </div>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => setConfirmSaveOpen(false)}
                className="p-1.5 bg-white border border-rose-200 rounded-lg text-rose-700 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2.5 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                <div>
                  <span className="text-[10px] font-bold text-slate-500 uppercase block">
                    Incident Type
                  </span>
                  <span className="font-extrabold text-rose-700">{incidentType}</span>
                </div>
                <div>
                  <span className="text-[10px] font-bold text-slate-500 uppercase block">
                    Reported By / Ref
                  </span>
                  <span className="font-extrabold text-slate-900">
                    {reportedBy || 'N/A'} {referenceNo ? `(${referenceNo})` : ''}
                  </span>
                </div>
              </div>

              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-3.5 py-2 bg-slate-100 border-b border-slate-200 flex justify-between text-[10px] font-black uppercase text-slate-600">
                  <span>Items to Deduct ({bagItems.length})</span>
                  <span className="text-rose-700">Total Loss: -{bagTotalLoss.toLocaleString()}</span>
                </div>
                <div className="divide-y divide-slate-100 max-h-52 overflow-y-auto">
                  {bagItems.map((item) => (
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
                      <span className="font-black text-rose-600 shrink-0 tabular-nums">
                        -{Number(item.loss_qty).toLocaleString()} {item.products.unit_type}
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
                onClick={handleConfirmLossDeduction}
                className="w-full py-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-black text-sm shadow-md flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    <span>Deducting Atomically...</span>
                  </>
                ) : (
                  '✓ Yes, Confirm & Deduct Stock'
                )}
              </button>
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
      )}

      {/* --- SUCCESS POPUP --- */}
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
              <h3 className="text-xl font-black text-slate-900">Loss Recorded Successfully!</h3>
              <p className="text-xs font-semibold text-slate-600 mt-1.5 leading-relaxed">
                Logged <strong>{successPopup.incidentType}</strong> for{' '}
                <strong>{successPopup.itemCount}</strong> product(s) totaling{' '}
                <strong className="text-rose-600">
                  -{successPopup.totalQty.toLocaleString()} units
                </strong>{' '}
                from <strong>{successPopup.warehouseName}</strong> ({successPopup.dateStr}).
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
      {detailsModalOpen && selectedTxnDetails && (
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
                <h3 className="font-black text-slate-900">Incident Details</h3>
                <p className="text-[10px] text-indigo-600 font-mono font-bold mt-0.5">
                  TXN-{selectedTxnDetails.id.split('-')[0].toUpperCase()}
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
            <div className="p-5 space-y-4">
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
                    <p className="text-[10px] font-bold text-rose-600 uppercase">Deducted Loss</p>
                    <p className="font-black text-rose-600 text-lg tabular-nums">
                      -{selectedTxnDetails.quantity.toLocaleString()}{' '}
                      <span className="text-xs text-slate-500">
                        {selectedTxnDetails.products?.unit_type || 'pcs'}
                      </span>
                    </p>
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
                {selectedTxnDetails.updated_by_email && (
                  <p>
                    Last Edited By: {selectedTxnDetails.updated_by_email} (
                    {formatGmt6DateTime(selectedTxnDetails.updated_at)})
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* --- EDIT MODAL --- */}
      {editModalOpen && editingTxn && (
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
                <h3 className="font-black text-slate-900">Edit Loss / Damage Record</h3>
                <p className="text-[10px] text-indigo-600 font-mono font-bold mt-0.5">
                  TXN-{editingTxn.id.split('-')[0].toUpperCase()}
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
            <form onSubmit={handleSaveEdit} className="p-5 space-y-4">
              <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200">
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
                      <span className="text-emerald-700 font-black">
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
                <label className="block text-[10px] font-extrabold text-slate-500 uppercase mb-1.5">
                  Adjusted Loss Quantity
                </label>
                <div className="flex items-center space-x-2">
                  <input
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={loadingEditStock ? undefined : editMaxCapacity}
                    value={editQty}
                    onChange={(e) =>
                      setEditQty(
                        e.target.value === '' ? '' : Math.max(0, parseInt(e.target.value, 10) || 0)
                      )
                    }
                    onWheel={(e) => e.currentTarget.blur()}
                    onKeyDown={preventArrowStep}
                    required
                    className={`w-full px-4 py-2.5 bg-white border-2 border-slate-200 rounded-xl text-base font-black text-rose-600 outline-none focus:border-indigo-500 text-right ${NO_SPINNER_CLS}`}
                  />
                  <span className="text-xs font-bold text-slate-500 uppercase w-12">
                    {editingTxn.products?.unit_type || 'pcs'}
                  </span>
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-extrabold text-slate-500 uppercase mb-1.5">
                  Incident Cause / Remarks
                </label>
                <textarea
                  rows={3}
                  value={editRemarks}
                  onChange={(e) => setEditRemarks(e.target.value)}
                  required
                  className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-xs font-semibold text-slate-900 outline-none focus:border-indigo-500 resize-none custom-scrollbar"
                />
              </div>

              <button
                type="submit"
                disabled={isSubmitting || loadingEditStock}
                className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-black py-3 rounded-xl text-sm shadow-md transition-all flex justify-center items-center disabled:opacity-50 cursor-pointer"
              >
                {isSubmitting ? 'Updating Atomically...' : 'Save Changes & Adjust Stock'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* --- REVERT CONFIRMATION MODAL --- */}
      {revertModalOpen && txnToRevert && (
        <div
          className="fixed inset-0 z-[105] flex items-center justify-center bg-slate-900/65 backdrop-blur-sm p-4"
          onClick={() => !isSubmitting && setRevertModalOpen(false)}
        >
          <div
            className="bg-white w-full max-w-md rounded-2xl shadow-2xl overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 border-b border-rose-100 bg-rose-50 flex justify-between items-center">
              <h3 className="font-black text-rose-900">Revert &amp; Restore Stock</h3>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => setRevertModalOpen(false)}
                className="text-rose-500 hover:text-rose-700 bg-white p-1.5 rounded-lg border border-rose-200 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            <div className="p-6 text-center">
              <div className="w-16 h-16 bg-rose-100 text-rose-600 rounded-full flex items-center justify-center mx-auto mb-4">
                <RotateCcw size={28} />
              </div>
              <h4 className="text-lg font-black text-slate-900 mb-2">Restore Damaged Stock?</h4>
              <p className="text-xs text-slate-600 mb-6 leading-relaxed">
                Deleting this record will restore{' '}
                <strong className="text-slate-900">
                  {txnToRevert.quantity.toLocaleString()} {txnToRevert.products?.unit_type}
                </strong>{' '}
                of <strong className="text-slate-900">{txnToRevert.products?.name}</strong> back to{' '}
                <strong className="text-slate-900">{txnToRevert.warehouses?.name}</strong>.
              </p>
              <button
                type="button"
                onClick={confirmRevert}
                disabled={isSubmitting}
                className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-black py-3 rounded-xl shadow-md transition-all flex justify-center items-center text-sm disabled:opacity-50 cursor-pointer"
              >
                {isSubmitting ? 'Restoring...' : 'Yes, Delete Record & Restore Stock'}
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => setRevertModalOpen(false)}
                className="w-full bg-slate-100 text-slate-700 hover:bg-slate-200 font-bold py-2.5 rounded-xl mt-2.5 text-xs transition-all cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}