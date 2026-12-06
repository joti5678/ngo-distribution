'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import SportyDatePicker from '@/app/components/SportyDatePicker';
import {
  StyledExcelColumn,
  exportStyledExcelWorkbook,
} from '@/lib/styledExcel';
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  Edit3,
  FileSpreadsheet,
  FileText,
  Loader2,
  PackagePlus,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
  XCircle,
} from 'lucide-react';

interface WarehouseLite {
  id: string;
  name: string;
  code: string | null;
}

interface ProductLite {
  id: string;
  name: string;
  code: string;
  unit_type: string;
  product_type: string;
  sort_order: number;
}

interface PartnerLite {
  id: string;
  name: string;
  type: string | null;
}

interface BagItem extends ProductLite {
  product_id: string;
  qty: number | '';
}

interface EntryTxn {
  id: string;
  warehouse_id: string;
  product_id: string;
  partner_id: string | null;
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
  partners?: { name: string } | null;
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

function generateClientRequestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `wh-entry-${crypto.randomUUID()}`;
  }
  return `wh-entry-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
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

export default function BulkEntryPage() {
  const [warehouses, setWarehouses] = useState<WarehouseLite[]>([]);
  const [products, setProducts] = useState<ProductLite[]>([]);
  const [partners, setPartners] = useState<PartnerLite[]>([]);
  const [transactions, setTransactions] = useState<EntryTxn[]>([]);
  const [noWhAssigned, setNoWhAssigned] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [msg, setMsg] = useState<{ text: string; type: 'success' | 'error' | '' }>({
    text: '',
    type: '',
  });

  // Form Settings
  const [entryDate, setEntryDate] = useState<string>('');
  const [receiveSourceType, setReceiveSourceType] = useState<string>('DONOR_PARTNER');
  const [bulkPartnerId, setBulkPartnerId] = useState<string>('');
  const [bulkWarehouseId, setBulkWarehouseId] = useState<string>('');
  const [bulkRefNo, setBulkRefNo] = useState<string>('');
  const [bulkRemarks, setBulkRemarks] = useState<string>('');

  // Builder States
  const [bagItems, setBagItems] = useState<BagItem[]>([]);
  const [productSearch, setProductSearch] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  // Confirm & Success Popups (Idempotency Key bound to confirmation)
  const [confirmSaveOpen, setConfirmSaveOpen] = useState<boolean>(false);
  const [pendingClientReqId, setPendingClientReqId] = useState<string>('');
  const [successPopup, setSuccessPopup] = useState<{
    warehouseName: string;
    itemCount: number;
    totalQty: number;
    dateStr: string;
  } | null>(null);

  // History Table Filters
  const [searchTable, setSearchTable] = useState<string>('');
  const [historyWhFilter, setHistoryWhFilter] = useState<string>('ALL');
  const [historyDateFilter, setHistoryDateFilter] = useState<string>('');
  const [exportingExcel, setExportingExcel] = useState<boolean>(false);

  // Pagination States
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageChunk, setPageChunk] = useState<number>(0);
  const itemsPerPage = 5;

  // Edit & Revert Modals
  const [isEditModalOpen, setIsEditModalOpen] = useState<boolean>(false);
  const [editingTxn, setEditingTxn] = useState<EntryTxn | null>(null);
  const [editQty, setEditQty] = useState<number | ''>('');
  const [editRemarks, setEditRemarks] = useState<string>('');
  const [editRefNo, setEditRefNo] = useState<string>('');
  const [isSavingEdit, setIsSavingEdit] = useState<boolean>(false);

  const [revertModalOpen, setRevertModalOpen] = useState<boolean>(false);
  const [txnToRevert, setTxnToRevert] = useState<EntryTxn | null>(null);

  // Excel Bulk Upload States
  const [isExcelPreviewOpen, setIsExcelPreviewOpen] = useState<boolean>(false);
  const [excelPreviewData, setExcelPreviewData] = useState<BagItem[]>([]);
  const [invalidExcelRows, setInvalidExcelRows] = useState<
    { row: number; code: string; error: string }[]
  >([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const showMessage = (text: string, type: 'success' | 'error' = 'success') => {
    setMsg({ text, type });
    setTimeout(() => setMsg({ text: '', type: '' }), 4500);
  };

  const fetchEntryData = useCallback(async () => {
    setIsLoading(true);
    try {
      const headers = buildAuthHeaders();
      const res = await fetch('/api/warehouse/entry', {
        headers,
        cache: 'no-store',
      });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load stock entry data.');

      const allowedWhs: WarehouseLite[] = data.warehouses || [];
      setWarehouses(allowedWhs);
      setProducts(data.products || []);
      setPartners(data.partners || []);
      setTransactions(data.transactions || []);
      setNoWhAssigned(Boolean(data.no_wh_assigned));

      if (data.today_gmt6) {
        setEntryDate((prev) => prev || data.today_gmt6);
      }

      if (allowedWhs.length === 1) {
        setBulkWarehouseId((prev) => prev || allowedWhs[0].id);
      }
    } catch (err: any) {
      showMessage(err?.message || 'Error loading stock entry module.', 'error');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    setEntryDate(getTodayGmt6());
    fetchEntryData();
  }, [fetchEntryData]);

  useEffect(() => {
    setCurrentPage(1);
    setPageChunk(0);
  }, [searchTable, historyWhFilter, historyDateFilter]);

  const handleAddToBag = (product: ProductLite) => {
    if (bagItems.some((item) => item.product_id === product.id)) {
      showMessage('Product is already in the Entry Bag.', 'error');
      return;
    }
    setBagItems((prev) => [...prev, { ...product, product_id: product.id, qty: '' }]);
  };

  const handleRemoveFromBag = (productId: string) => {
    setBagItems((prev) => prev.filter((i) => i.product_id !== productId));
  };

  const handleUpdateQty = (productId: string, val: string) => {
    setBagItems((prev) =>
      prev.map((item) =>
        item.product_id === productId
          ? { ...item, qty: val === '' ? '' : Math.max(0, parseInt(val, 10) || 0) }
          : item
      )
    );
  };

  const handleDragStart = (e: React.DragEvent, product: ProductLite) => {
    e.dataTransfer.setData('text/plain', JSON.stringify(product));
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    try {
      const product = JSON.parse(e.dataTransfer.getData('text/plain'));
      if (product?.id) handleAddToBag(product);
    } catch {
      // ignore invalid drag payload
    }
  };

  const handleInitiateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!entryDate) {
      showMessage('Please select an entry date.', 'error');
      return;
    }
    if (!bulkWarehouseId || bagItems.length === 0) {
      showMessage('Please select a receiving warehouse and add at least one product.', 'error');
      return;
    }
    const invalidItems = bagItems.filter((i) => !i.qty || Number(i.qty) <= 0);
    if (invalidItems.length > 0) {
      showMessage('Please enter a valid quantity greater than 0 for all items in the bag.', 'error');
      return;
    }
    setPendingClientReqId(generateClientRequestId());
    setConfirmSaveOpen(true);
  };

  const handleConfirmStockEntry = async () => {
    if (isSubmitting) return;
    setIsSubmitting(true);
    try {
      const headers = buildAuthHeaders();
      const res = await fetch('/api/warehouse/entry', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({
          action: 'create',
          payload: {
            client_request_id: pendingClientReqId || generateClientRequestId(),
            entry_date: entryDate,
            source_type: receiveSourceType,
            partner_id: receiveSourceType === 'DONOR_PARTNER' ? bulkPartnerId || null : null,
            warehouse_id: bulkWarehouseId,
            reference_no: bulkRefNo.trim() || null,
            remarks: bulkRemarks.trim() || null,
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
      if (!res.ok) throw new Error(data.error || 'Failed to save stock entry.');

      const whName =
        warehouses.find((w) => w.id === bulkWarehouseId)?.name || 'Selected Warehouse';
      const totalQty = bagItems.reduce((s, i) => s + (Number(i.qty) || 0), 0);

      setConfirmSaveOpen(false);
      setSuccessPopup({
        warehouseName: whName,
        itemCount: bagItems.length,
        totalQty,
        dateStr: formatGmt6DisplayDate(`${entryDate}T12:00:00+06:00`),
      });

      setBagItems([]);
      setBulkRemarks('');
      setBulkRefNo('');
      setPendingClientReqId('');

      await fetchEntryData();
    } catch (err: any) {
      setConfirmSaveOpen(false);
      showMessage(err?.message || 'Failed to process entry.', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Styled Demo Template Download
  const downloadDemoExcel = async () => {
    const sample1 = products[0] || { code: 'LPG-001', name: 'LPG Refill 12kg' };
    const sample2 = products[1] || { code: 'NFI-001', name: 'Sample NFI Item' };
    await exportStyledExcelWorkbook('Bulk_Entry_Upload_Template.xlsx', [
      {
        sheetName: 'Bulk_Upload_Template',
        title: 'Warehouse Bulk Stock Entry — Upload Template',
        subtitle:
          'Fill Product Code (must match DB Product Code) and Quantity (> 0). Product Name column is optional for reference.',
        columns: [
          { key: 'Product Code', header: 'Product Code', width: 20, align: 'center' },
          { key: 'Product Name', header: 'Product Name (Optional)', width: 34, align: 'left' },
          { key: 'Quantity', header: 'Quantity', width: 14, align: 'right', numFmt: '#,##0' },
        ],
        rows: [
          { 'Product Code': sample1.code || 'LPG-001', 'Product Name': sample1.name, Quantity: 50 },
          { 'Product Code': sample2.code || 'NFI-001', 'Product Name': sample2.name, Quantity: 25 },
        ],
      },
    ]);
  };

  // Smart Excel Reader (supports both Styled Template and plain Excel)
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const data = new Uint8Array(event.target?.result as ArrayBuffer);
        const workbook = XLSX.read(data, { type: 'array' });
        const sheet = workbook.Sheets[workbook.SheetNames[0]];
        const matrix = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' }) as any[][];

        const headerIdx = matrix.findIndex(
          (row) =>
            Array.isArray(row) &&
            row.some((cell) => {
              const txt = String(cell || '').trim().toLowerCase();
              return txt === 'product code' || txt === 'product_code' || txt === 'productcode';
            })
        );

        const startIdx = headerIdx >= 0 ? headerIdx : 0;
        const headers = (matrix[startIdx] || []).map((h) => String(h || '').trim().toLowerCase());
        const codeCol = headers.findIndex(
          (h) => h === 'product code' || h === 'product_code' || h === 'productcode' || h === 'code'
        );
        const qtyCol = headers.findIndex(
          (h) => h === 'quantity' || h === 'qty' || h.includes('quantity')
        );

        const validItems: BagItem[] = [];
        const invalidItems: { row: number; code: string; error: string }[] = [];

        matrix.slice(startIdx + 1).forEach((row, idx) => {
          if (!Array.isArray(row)) return;
          const codeStr = String(row[codeCol >= 0 ? codeCol : 0] ?? '').trim();
          const qtyRaw = row[qtyCol >= 0 ? qtyCol : 1];
          const qty = Math.floor(Number(qtyRaw));

          if (!codeStr && !qtyRaw) return;
          if (codeStr.toLowerCase().includes('total')) return;

          const excelRowNum = startIdx + idx + 2;
          if (!codeStr || isNaN(qty) || qty <= 0) {
            invalidItems.push({
              row: excelRowNum,
              code: codeStr || '(blank)',
              error: 'Missing code or invalid quantity',
            });
            return;
          }

          const product = products.find(
            (p) => String(p.code || '').trim().toLowerCase() === codeStr.toLowerCase()
          );
          if (product) {
            validItems.push({ ...product, product_id: product.id, qty });
          } else {
            invalidItems.push({
              row: excelRowNum,
              code: codeStr,
              error: 'Product code not found in database',
            });
          }
        });

        setExcelPreviewData(validItems);
        setInvalidExcelRows(invalidItems);
        setIsExcelPreviewOpen(true);
      } catch {
        showMessage('Failed to read Excel file. Please use the Demo Format.', 'error');
      }
    };
    reader.readAsArrayBuffer(file);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const confirmExcelImport = () => {
    setBagItems((prev) => {
      const next = [...prev];
      excelPreviewData.forEach((excelItem) => {
        const existingIdx = next.findIndex((b) => b.product_id === excelItem.product_id);
        if (existingIdx >= 0) {
          next[existingIdx] = {
            ...next[existingIdx],
            qty: Number(next[existingIdx].qty || 0) + Number(excelItem.qty || 0),
          };
        } else {
          next.push(excelItem);
        }
      });
      return next;
    });
    setIsExcelPreviewOpen(false);
    showMessage(`${excelPreviewData.length} product(s) added to Entry Bag!`, 'success');
  };

  const openEditModal = (txn: EntryTxn) => {
    setEditingTxn(txn);
    setEditQty(txn.quantity);
    setEditRemarks(txn.remarks || '');
    setEditRefNo(txn.reference_no || '');
    setIsEditModalOpen(true);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTxn) return;
    const newQty = Math.floor(Number(editQty));
    if (isNaN(newQty) || newQty <= 0) {
      showMessage('Please enter a valid quantity greater than 0.', 'error');
      return;
    }

    setIsSavingEdit(true);
    try {
      const headers = buildAuthHeaders();
      const res = await fetch('/api/warehouse/entry', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({
          action: 'edit',
          payload: {
            transaction_id: editingTxn.id,
            quantity: newQty,
            remarks: editRemarks.trim() || null,
            reference_no: editRefNo.trim() || null,
          },
        }),
      });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update transaction.');

      showMessage(data.message || 'Entry updated atomically.', 'success');
      setIsEditModalOpen(false);
      await fetchEntryData();
    } catch (err: any) {
      showMessage(err?.message || 'Failed to edit entry.', 'error');
    } finally {
      setIsSavingEdit(false);
    }
  };

  const confirmRevertTransaction = async () => {
    if (!txnToRevert) return;
    setIsSavingEdit(true);
    try {
      const headers = buildAuthHeaders();
      const res = await fetch('/api/warehouse/entry', {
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
      if (!res.ok) throw new Error(data.error || 'Failed to revert transaction.');

      showMessage(data.message || 'Entry deleted and stock reverted safely.', 'success');
      setRevertModalOpen(false);
      setTxnToRevert(null);
      await fetchEntryData();
    } catch (err: any) {
      showMessage(err?.message || 'Revert failed.', 'error');
    } finally {
      setIsSavingEdit(false);
    }
  };

  // --- FILTERING & PAGINATION ---
  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        String(p.code || '').toLowerCase().includes(q) ||
        String(p.product_type || '').toLowerCase().includes(q)
    );
  }, [products, productSearch]);

  const filteredTransactions = useMemo(() => {
    const q = searchTable.trim().toLowerCase();
    return transactions.filter((t) => {
      const txnId = `txn-${t.id.split('-')[0]}`.toLowerCase();
      const searchMatch =
        !q ||
        txnId.includes(q) ||
        (t.reference_no || '').toLowerCase().includes(q) ||
        (t.products?.name || '').toLowerCase().includes(q) ||
        (t.products?.code || '').toLowerCase().includes(q) ||
        (t.warehouses?.name || '').toLowerCase().includes(q) ||
        (t.remarks || '').toLowerCase().includes(q);

      const whMatch = historyWhFilter === 'ALL' || t.warehouse_id === historyWhFilter;
      const dateMatch = !historyDateFilter || toGmt6DateKey(t.created_at) === historyDateFilter;
      return searchMatch && whMatch && dateMatch;
    });
  }, [transactions, searchTable, historyWhFilter, historyDateFilter]);

  const totalPages = Math.ceil(filteredTransactions.length / itemsPerPage);
  const currentChunkStartPage = pageChunk * 5 + 1;
  const currentChunkEndPage = Math.min(currentChunkStartPage + 4, totalPages);
  const displayedPages = Array.from(
    { length: Math.max(0, currentChunkEndPage - currentChunkStartPage + 1) },
    (_, i) => currentChunkStartPage + i
  );

  const paginatedTransactions = filteredTransactions.slice(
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
    if (filteredTransactions.length === 0) return;
    setExportingExcel(true);
    try {
      const cols: StyledExcelColumn[] = [
        { key: 'sl', header: 'SL', width: 7, align: 'center' },
        { key: 'date', header: 'Entry Date (GMT+6)', width: 16, align: 'center' },
        { key: 'txn_id', header: 'System TXN ID', width: 16, align: 'center' },
        { key: 'ref_no', header: 'PO / Ref No', width: 16, align: 'center' },
        { key: 'warehouse', header: 'Target Warehouse', width: 26, align: 'left' },
        { key: 'prod_code', header: 'Product Code', width: 15, align: 'center' },
        { key: 'product', header: 'Product Name', width: 32, align: 'left' },
        { key: 'qty', header: 'Quantity Added (IN)', width: 16, align: 'right', numFmt: '#,##0' },
        { key: 'unit', header: 'Unit', width: 10, align: 'center' },
        { key: 'remarks', header: 'Source / Remarks', width: 30, align: 'left' },
        { key: 'logged_by', header: 'Logged By', width: 24, align: 'left' },
      ];

      const firstDataRow = 5;
      const rows = filteredTransactions.map((t, idx) => ({
        sl: idx + 1,
        date: formatGmt6DisplayDate(t.created_at),
        txn_id: `TXN-${t.id.split('-')[0].toUpperCase()}`,
        ref_no: t.reference_no || '-',
        warehouse: t.warehouses?.name || 'Unknown',
        prod_code: t.products?.code || '-',
        product: t.products?.name || 'Unknown',
        qty: t.quantity,
        unit: t.products?.unit_type || 'pcs',
        remarks: t.remarks || '-',
        logged_by: t.created_by_email || 'System',
      }));
      const lastRow = firstDataRow + rows.length - 1;

      await exportStyledExcelWorkbook(`Bulk_Entry_Report_${getTodayGmt6()}.xlsx`, [
        {
          sheetName: 'Bulk Stock Entries',
          title: 'Warehouse Direct Stock Entry (Bulk) — Audit Report',
          subtitle: `Filter: ${
            historyWhFilter === 'ALL'
              ? 'All Assigned Warehouses'
              : warehouses.find((w) => w.id === historyWhFilter)?.name || 'Selected WH'
          }  |  Date Filter: ${historyDateFilter || 'All Dates'}  |  Records: ${rows.length}`,
          columns: cols,
          rows,
          totalsRow: {
            sl: '',
            date: 'GRAND TOTAL',
            txn_id: `${rows.length} Entries`,
            ref_no: '',
            warehouse: '',
            prod_code: '',
            product: '',
            qty: { formula: `SUM(H${firstDataRow}:H${lastRow})` },
            unit: '',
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
    if (filteredTransactions.length === 0) return;
    const doc = new jsPDF('landscape');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(15, 23, 42);
    doc.text('Direct Stock Entry (Bulk) — History Report', 14, 15);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Records: ${filteredTransactions.length} | Date Filter: ${
        historyDateFilter || 'All Dates'
      } | Generated (GMT+6): ${formatGmt6DisplayDate(new Date().toISOString())}`,
      14,
      21
    );

    const tableRows = filteredTransactions.map((t, idx) => [
      idx + 1,
      `${formatGmt6DisplayDate(t.created_at)}\nTXN-${t.id.split('-')[0].toUpperCase()}`,
      t.warehouses?.name || 'Unknown',
      `${t.products?.name || 'Unknown'}\n[${t.products?.code || '-'}]`,
      `+${t.quantity.toLocaleString()} ${t.products?.unit_type || ''}`,
      t.remarks || '-',
      t.created_by_email || 'System',
    ]);

    autoTable(doc, {
      head: [
        ['SL', 'Date & TXN', 'Warehouse', 'Product', 'Qty (IN)', 'Source / Remarks', 'Logged By'],
      ],
      body: tableRows,
      startY: 26,
      theme: 'grid',
      styles: { fontSize: 7.5, cellPadding: 2.5, overflow: 'linebreak', textColor: [15, 23, 42] },
      headStyles: { fillColor: [5, 150, 105], textColor: [255, 255, 255], fontStyle: 'bold' },
      columnStyles: {
        0: { halign: 'center', cellWidth: 12 },
        4: { halign: 'right', fontStyle: 'bold', textColor: [5, 150, 105] },
      },
    });
    doc.save(`Bulk_Entry_Report_${getTodayGmt6()}.pdf`);
  };

  const bagTotalQty = useMemo(
    () => bagItems.reduce((sum, item) => sum + (Number(item.qty) || 0), 0),
    [bagItems]
  );

  const filteredTotalQty = useMemo(
    () => filteredTransactions.reduce((sum, t) => sum + (Number(t.quantity) || 0), 0),
    [filteredTransactions]
  );

  const selectedWhObj = warehouses.find((w) => w.id === bulkWarehouseId);
  const selectedPartnerObj = partners.find((p) => p.id === bulkPartnerId);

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
      <header className="bg-gradient-to-r from-slate-950 via-emerald-950 to-teal-950 text-white border-b border-emerald-900/50 px-4 md:px-6 py-3.5 sticky top-0 z-30 shadow-md">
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
            <div className="w-9 h-9 rounded-xl bg-emerald-500/25 border border-emerald-400/50 flex items-center justify-center text-emerald-300 shrink-0">
              <PackagePlus size={20} />
            </div>
            <div className="min-w-0">
              <h1 className="text-base sm:text-xl font-black tracking-tight truncate">
                Direct Stock Entry (Bulk)
              </h1>
              <p className="text-[11px] text-emerald-200/85 font-semibold hidden md:block truncate">
                Atomic inbound stock receipts from Donor, Partner or Contingency (GMT+6)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={fetchEntryData}
              disabled={isLoading}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white text-xs font-extrabold transition disabled:opacity-50 cursor-pointer"
              title="Refresh Data"
            >
              <RefreshCw size={13} className={isLoading ? 'animate-spin' : ''} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            <button
              type="button"
              onClick={downloadDemoExcel}
              className="hidden sm:inline-flex items-center gap-1.5 bg-white/10 border border-white/15 text-white hover:bg-white/20 font-extrabold py-2 px-3 rounded-xl text-xs transition-colors cursor-pointer"
            >
              <Download size={13} />
              <span>Demo Format</span>
            </button>
            <button
              type="button"
              disabled={noWhAssigned}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black py-2 px-3.5 rounded-xl text-xs shadow-sm transition-colors disabled:opacity-40 cursor-pointer"
            >
              <Upload size={14} />
              <span>Excel Upload</span>
            </button>
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileUpload}
              accept=".xlsx, .xls"
              className="hidden"
            />
          </div>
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
              Contact your administrator to assign warehouse permissions before recording stock
              entries.
            </p>
          </div>
        ) : (
          <>
            {/* Spacious 2-Row Settings Card (Zero Date Picker Congestion) */}
            <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
              {/* Row 1: Receiving Warehouse + Spacious SportyDatePicker */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
                <div className="lg:col-span-7">
                  <label className="block text-[10.5px] font-black text-emerald-700 uppercase tracking-wider mb-1.5">
                    Receiving Warehouse *
                  </label>
                  <select
                    value={bulkWarehouseId}
                    onChange={(e) => setBulkWarehouseId(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-emerald-50/40 border-2 border-emerald-300 rounded-2xl text-xs sm:text-sm text-slate-900 font-black outline-none focus:border-emerald-600 focus:bg-white cursor-pointer h-[48px]"
                  >
                    {warehouses.length > 1 && <option value="">-- Select Destination --</option>}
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
                    label="Entry Date (GMT+6)"
                    value={entryDate}
                    onChange={setEntryDate}
                    align="right"
                    required
                  />
                </div>
              </div>

              {/* Row 2: Source Type + Partner */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-slate-100">
                <div>
                  <label className="block text-[10.5px] font-black text-slate-600 uppercase tracking-wider mb-1.5">
                    Source Type
                  </label>
                  <select
                    value={receiveSourceType}
                    onChange={(e) => {
                      setReceiveSourceType(e.target.value);
                      setBulkPartnerId('');
                    }}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border-2 border-slate-300 rounded-2xl text-xs sm:text-sm text-slate-900 font-bold outline-none focus:border-emerald-500 focus:bg-white cursor-pointer"
                  >
                    <option value="DONOR_PARTNER">Donor / Partner</option>
                    <option value="CONTINGENCY">Contingency Stock</option>
                    <option value="BULK_ENTRY">Initial Bulk Entry</option>
                  </select>
                </div>

                {receiveSourceType === 'DONOR_PARTNER' ? (
                  <div className="animate-in fade-in">
                    <label className="block text-[10.5px] font-black text-slate-600 uppercase tracking-wider mb-1.5">
                      Select Partner
                    </label>
                    <select
                      value={bulkPartnerId}
                      onChange={(e) => setBulkPartnerId(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border-2 border-slate-300 rounded-2xl text-xs sm:text-sm text-slate-900 font-bold outline-none focus:border-emerald-500 focus:bg-white cursor-pointer"
                    >
                      <option value="">-- Internal / Direct --</option>
                      {partners.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div className="flex items-end">
                    <div className="w-full px-3.5 py-2.5 rounded-2xl bg-slate-50 border border-dashed border-slate-300 text-xs font-bold text-slate-500">
                      {receiveSourceType === 'CONTINGENCY'
                        ? 'Recording direct receipt from Contingency Stock reserve.'
                        : 'Recording initial / opening bulk warehouse stock balance.'}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* 2-Column Interactive Builder */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm flex flex-col md:flex-row min-h-[520px] overflow-hidden">
              {/* Left: Catalog-Ordered Available Products */}
              <div className="w-full md:w-1/2 flex flex-col border-b md:border-b-0 md:border-r border-slate-200 bg-slate-50/50 min-h-[360px]">
                <div className="p-4 border-b border-slate-200 bg-white shrink-0">
                  <div className="flex items-center justify-between mb-2.5">
                    <h4 className="font-black text-slate-800 text-xs uppercase tracking-wide">
                      Available Products ({filteredProducts.length})
                    </h4>
                    <span className="text-[10px] font-bold text-slate-400">
                      Drag or click + to add
                    </span>
                  </div>
                  <div className="relative">
                    <Search
                      size={14}
                      className="text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    />
                    <input
                      type="text"
                      placeholder="Search by name, code or type..."
                      value={productSearch}
                      onChange={(e) => setProductSearch(e.target.value)}
                      className="w-full pl-9 pr-3.5 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-bold text-slate-900 outline-none focus:border-emerald-500 focus:bg-white"
                    />
                  </div>
                </div>
                <div className="flex-1 overflow-y-auto p-3 space-y-2 max-h-[420px] md:max-h-[480px] custom-scrollbar">
                  {isLoading ? (
                    <div className="p-10 flex flex-col items-center justify-center gap-2 text-slate-400">
                      <Loader2 size={24} className="animate-spin text-emerald-600" />
                      <span className="text-xs font-bold">Loading catalog...</span>
                    </div>
                  ) : filteredProducts.length === 0 ? (
                    <div className="p-8 text-center text-xs font-bold text-slate-400">
                      No matching products found.
                    </div>
                  ) : (
                    filteredProducts.map((product) => {
                      const alreadyInBag = bagItems.some((b) => b.product_id === product.id);
                      const isLpg = String(product.product_type || '')
                        .toUpperCase()
                        .includes('LPG');
                      return (
                        <div
                          key={product.id}
                          draggable
                          onDragStart={(e) => handleDragStart(e, product)}
                          className={`flex items-center justify-between p-3 border rounded-xl bg-white shadow-2xs cursor-grab active:cursor-grabbing transition-colors ${
                            alreadyInBag
                              ? 'border-emerald-300 bg-emerald-50/30'
                              : 'border-slate-200 hover:border-emerald-400'
                          }`}
                        >
                          <div className="flex items-center space-x-2.5 truncate pr-2">
                            <span
                              className={`text-[8.5px] font-black px-1.5 py-0.5 rounded uppercase shrink-0 ${
                                isLpg
                                  ? 'bg-orange-100 text-orange-700'
                                  : 'bg-emerald-100 text-emerald-700'
                              }`}
                            >
                              {product.product_type}
                            </span>
                            <div className="truncate">
                              <p className="font-extrabold text-slate-900 text-xs truncate">
                                {product.name}
                              </p>
                              <p className="text-[10px] text-slate-500 font-mono mt-0.5">
                                Code: {product.code || '-'} | Unit: {product.unit_type}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={alreadyInBag}
                            onClick={() => handleAddToBag(product)}
                            className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 transition-colors shadow-2xs ${
                              alreadyInBag
                                ? 'bg-emerald-600 text-white border-emerald-600 cursor-default'
                                : 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-600 hover:text-white cursor-pointer'
                            }`}
                            title={alreadyInBag ? 'Already in bag' : 'Add to Entry Bag'}
                          >
                            {alreadyInBag ? (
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

              {/* Right: Entry Bag + Submit */}
              <div
                className="w-full md:w-1/2 flex flex-col bg-white min-h-[400px]"
                onDragOver={(e) => e.preventDefault()}
                onDrop={handleDrop}
              >
                <div className="p-4 border-b border-emerald-200 bg-gradient-to-r from-emerald-50 to-teal-50 shrink-0 flex justify-between items-center">
                  <h4 className="font-black text-emerald-950 text-xs uppercase tracking-wide flex items-center">
                    <span className="mr-2 text-base">📥</span> Entry Bag
                  </h4>
                  <div className="flex items-center gap-2">
                    {bagTotalQty > 0 && (
                      <span className="text-[10px] font-black px-2.5 py-0.5 rounded-full bg-white text-emerald-800 border border-emerald-200 tabular-nums">
                        Total: +{bagTotalQty.toLocaleString()}
                      </span>
                    )}
                    <span className="bg-emerald-600 text-white text-[10px] font-black px-2.5 py-0.5 rounded-full">
                      {bagItems.length} Added
                    </span>
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto p-3 space-y-2.5 max-h-[400px] md:max-h-[420px] custom-scrollbar relative">
                  {bagItems.length === 0 ? (
                    <div className="h-full min-h-[240px] flex flex-col items-center justify-center text-slate-400 text-center p-4">
                      <span className="text-4xl mb-3 opacity-50">📦</span>
                      <p className="text-xs font-extrabold text-slate-600">
                        Drag &amp; Drop products here
                      </p>
                      <p className="text-[11px] mt-1">Or click + / use Excel Upload above</p>
                    </div>
                  ) : (
                    bagItems.map((item) => (
                      <div
                        key={item.product_id}
                        className="bg-slate-50 p-3 rounded-xl border border-emerald-200/80 shadow-2xs relative"
                      >
                        <div className="flex justify-between items-start mb-2 pr-8 border-b border-slate-200/70 pb-2">
                          <div>
                            <p className="font-extrabold text-slate-900 text-xs leading-tight">
                              {item.name}
                            </p>
                            <p className="text-[10px] font-mono text-slate-500 mt-0.5">
                              {item.code || '-'}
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
                          <span className="text-[10px] font-extrabold text-slate-600 uppercase">
                            Received Qty:
                          </span>
                          <div className="flex items-center space-x-2">
                            <input
                              type="number"
                              inputMode="numeric"
                              min={1}
                              value={item.qty}
                              onChange={(e) => handleUpdateQty(item.product_id, e.target.value)}
                              onWheel={(e) => e.currentTarget.blur()}
                              onKeyDown={preventArrowStep}
                              className={`w-24 text-right px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-black text-emerald-700 outline-none focus:border-emerald-600 ${NO_SPINNER_CLS}`}
                              placeholder="0"
                            />
                            <span className="text-[10px] font-bold text-slate-500 uppercase w-10">
                              {item.unit_type}
                            </span>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {/* Bottom Fields & Action */}
                <form
                  onSubmit={handleInitiateSubmit}
                  className="p-4 border-t border-slate-200 bg-slate-50 shrink-0 space-y-3 mt-auto"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[10px] font-extrabold text-slate-500 uppercase tracking-wide mb-1">
                        Remarks / Details
                      </label>
                      <input
                        type="text"
                        value={bulkRemarks}
                        onChange={(e) => setBulkRemarks(e.target.value)}
                        placeholder="e.g. Received via Truck"
                        className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900 font-bold outline-none focus:border-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-extrabold text-slate-500 uppercase tracking-wide mb-1">
                        PO / Reference No (Optional)
                      </label>
                      <input
                        type="text"
                        value={bulkRefNo}
                        onChange={(e) => setBulkRefNo(e.target.value)}
                        placeholder="Leave blank if N/A"
                        className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900 font-bold outline-none focus:border-emerald-500"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={isSubmitting || bagItems.length === 0 || !bulkWarehouseId}
                    className="w-full bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white font-black py-3 rounded-xl text-sm transition-all shadow-md flex items-center justify-center disabled:opacity-45 cursor-pointer"
                  >
                    Review &amp; Save Stock ({bagItems.length} Item{bagItems.length === 1 ? '' : 's'})
                  </button>
                </form>
              </div>
            </div>

            {/* --- BOTTOM SECTION: Recent Bulk Entries History --- */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col shrink-0">
              <div className="p-4 border-b border-slate-200 bg-slate-50/80 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-black text-slate-900 uppercase tracking-wide flex items-center gap-2">
                      <span>📋</span> Recent Bulk Entries ({filteredTransactions.length})
                      <span className="text-[11px] font-black px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 tabular-nums">
                        +{filteredTotalQty.toLocaleString()} Units
                      </span>
                    </h3>
                    <p className="text-[11px] text-slate-500 font-semibold mt-0.5">
                      Edits and reverts update warehouse inventory atomically with stock protection
                    </p>
                  </div>

                  <div className="flex gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={handleExportExcel}
                      disabled={filteredTransactions.length === 0 || exportingExcel}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-extrabold rounded-xl hover:bg-emerald-100 transition-colors disabled:opacity-40 cursor-pointer"
                    >
                      <FileSpreadsheet size={14} />
                      <span>{exportingExcel ? 'Exporting...' : 'Excel'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleExportPDF}
                      disabled={filteredTransactions.length === 0}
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
                      placeholder="Filter by Entry Date"
                      allowClear
                      compact
                    />
                  </div>

                  <div className="md:col-span-4">
                    <select
                      value={historyWhFilter}
                      onChange={(e) => setHistoryWhFilter(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-white border-2 border-slate-200 rounded-2xl text-xs font-bold text-slate-900 outline-none focus:border-emerald-500 cursor-pointer"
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
                      placeholder="Search TXN, Product, Code..."
                      value={searchTable}
                      onChange={(e) => setSearchTable(e.target.value)}
                      className="w-full pl-9 pr-3 py-2.5 bg-white border-2 border-slate-200 rounded-2xl text-xs font-bold text-slate-900 outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto w-full custom-scrollbar">
                <table className="w-full text-left border-collapse table-auto min-w-[820px]">
                  <thead className="bg-slate-100 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3.5 text-[11px] font-black text-slate-600 uppercase w-36">
                        Date &amp; TXN
                      </th>
                      <th className="px-4 py-3.5 text-[11px] font-black text-slate-600 uppercase">
                        Target Warehouse
                      </th>
                      <th className="px-4 py-3.5 text-[11px] font-black text-slate-600 uppercase">
                        Product
                      </th>
                      <th className="px-4 py-3.5 text-[11px] font-black text-slate-600 uppercase">
                        Source / Remarks
                      </th>
                      <th className="px-4 py-3.5 text-[11px] font-black text-slate-600 uppercase text-right">
                        Added Qty
                      </th>
                      <th className="px-4 py-3.5 text-[11px] font-black text-slate-600 uppercase text-right w-28">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {isLoading ? (
                      <tr>
                        <td colSpan={6} className="p-10 text-center">
                          <Loader2 size={24} className="animate-spin text-emerald-600 mx-auto" />
                        </td>
                      </tr>
                    ) : paginatedTransactions.length === 0 ? (
                      <tr>
                        <td
                          colSpan={6}
                          className="p-10 text-center text-sm text-slate-500 font-semibold"
                        >
                          No recent bulk entries found.
                        </td>
                      </tr>
                    ) : (
                      paginatedTransactions.map((t) => {
                        const txnId = `TXN-${t.id.split('-')[0].toUpperCase()}`;
                        const isLpg = String(t.products?.product_type || '')
                          .toUpperCase()
                          .includes('LPG');

                        return (
                          <tr key={t.id} className="hover:bg-slate-50 group transition-colors">
                            <td className="px-4 py-3 align-top">
                              <p className="font-extrabold text-slate-900 text-sm">
                                {formatGmt6DisplayDate(t.created_at)}
                              </p>
                              <p className="text-[10px] text-slate-400 font-semibold">
                                {formatGmt6DisplayTime(t.created_at)}
                              </p>
                              <p className="text-[10px] text-emerald-600 font-mono mt-0.5 font-bold">
                                {txnId}
                              </p>
                              {t.reference_no && (
                                <p className="text-[9.5px] text-slate-500 mt-0.5 font-semibold">
                                  Ref: {t.reference_no}
                                </p>
                              )}
                            </td>

                            <td className="px-4 py-3 align-top">
                              <p className="font-bold text-slate-900 text-sm">
                                {t.warehouses?.name || 'Unknown'}
                              </p>
                              <p className="text-[10px] text-slate-500 font-mono mt-0.5">
                                Code: {t.warehouses?.code || 'N/A'}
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
                                {t.products?.product_type || 'NFI'}
                              </span>
                              <p className="font-extrabold text-slate-900 text-sm">
                                {t.products?.name || 'Unknown'}
                              </p>
                              <p className="text-[10px] text-slate-500 font-mono mt-0.5">
                                Code: {t.products?.code || 'N/A'}
                              </p>
                            </td>

                            <td className="px-4 py-3 align-top max-w-[240px]">
                              {t.partners?.name && (
                                <span className="text-[9.5px] font-extrabold px-2 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 inline-block mb-1">
                                  {t.partners.name}
                                </span>
                              )}
                              <p className="text-xs font-semibold text-slate-700 [overflow-wrap:anywhere]">
                                {t.remarks || '-'}
                              </p>
                              {t.created_by_email && (
                                <p className="text-[9.5px] text-slate-400 font-mono mt-1 truncate">
                                  By: {t.created_by_email}
                                </p>
                              )}
                            </td>

                            <td className="px-4 py-3 text-right align-top">
                              <div className="flex flex-col items-end justify-start">
                                <div className="flex items-baseline space-x-1">
                                  <span className="font-black text-emerald-600 text-lg tabular-nums">
                                    +{t.quantity.toLocaleString()}
                                  </span>
                                  <span className="text-[10px] text-slate-500 uppercase font-bold">
                                    {t.products?.unit_type || 'pcs'}
                                  </span>
                                </div>
                                <span className="text-[8.5px] font-black bg-emerald-50 text-emerald-700 px-1.5 py-0.5 rounded border border-emerald-200 mt-1 inline-block uppercase">
                                  STORE / IN
                                </span>
                              </div>
                            </td>

                            <td className="px-4 py-3 align-top text-right">
                              <div className="flex justify-end items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => openEditModal(t)}
                                  className="p-1.5 rounded-lg transition-colors border text-emerald-600 hover:bg-emerald-50 border-transparent hover:border-emerald-200 cursor-pointer"
                                  title="Edit Entry"
                                >
                                  <Edit3 size={15} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setTxnToRevert(t);
                                    setRevertModalOpen(true);
                                  }}
                                  className="p-1.5 rounded-lg transition-colors border text-rose-500 hover:bg-rose-50 border-transparent hover:border-rose-200 cursor-pointer"
                                  title="Delete & Revert Stock"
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
                      {Math.min(currentPage * itemsPerPage, filteredTransactions.length)}
                    </span>{' '}
                    of{' '}
                    <span className="font-black text-slate-900">{filteredTransactions.length}</span>{' '}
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
                            ? 'bg-emerald-600 text-white shadow-xs'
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

      {/* --- CONFIRM SAVE MODAL --- */}
      {confirmSaveOpen && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-900/70 backdrop-blur-sm p-4"
          onClick={() => !isSubmitting && setConfirmSaveOpen(false)}
        >
          <div
            className="bg-white w-full max-w-lg rounded-2xl shadow-2xl overflow-hidden border border-emerald-200 flex flex-col max-h-[88vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 bg-emerald-50 border-b border-emerald-200 flex justify-between items-center shrink-0">
              <div>
                <h3 className="font-black text-emerald-950 text-base">Confirm Bulk Stock Entry</h3>
                <p className="text-xs font-bold text-emerald-700 mt-0.5">
                  {selectedWhObj?.name || 'Warehouse'} •{' '}
                  {formatGmt6DisplayDate(`${entryDate}T12:00:00+06:00`)}
                </p>
              </div>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => setConfirmSaveOpen(false)}
                className="p-1.5 bg-white border border-emerald-200 rounded-lg text-emerald-700 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2.5 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                <div>
                  <span className="text-[10px] font-bold text-slate-500 uppercase block">
                    Source
                  </span>
                  <span className="font-extrabold text-slate-900">
                    {receiveSourceType === 'DONOR_PARTNER'
                      ? selectedPartnerObj?.name || 'Donor / Partner'
                      : receiveSourceType === 'CONTINGENCY'
                      ? 'Contingency Stock'
                      : 'Initial Bulk Entry'}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] font-bold text-slate-500 uppercase block">
                    Ref / PO
                  </span>
                  <span className="font-extrabold text-slate-900">{bulkRefNo || 'N/A'}</span>
                </div>
              </div>

              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-3.5 py-2 bg-slate-100 border-b border-slate-200 flex justify-between text-[10px] font-black uppercase text-slate-600">
                  <span>Items to Add ({bagItems.length})</span>
                  <span>Total: +{bagTotalQty.toLocaleString()}</span>
                </div>
                <div className="divide-y divide-slate-100 max-h-56 overflow-y-auto">
                  {bagItems.map((item) => (
                    <div
                      key={item.product_id}
                      className="px-3.5 py-2.5 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="font-bold text-slate-900 truncate">{item.name}</p>
                        <p className="text-[10px] font-mono text-slate-500">{item.code || '-'}</p>
                      </div>
                      <span className="font-black text-emerald-700 shrink-0 tabular-nums">
                        +{Number(item.qty).toLocaleString()} {item.unit_type}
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
                onClick={handleConfirmStockEntry}
                className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-sm shadow-md flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    <span>Saving Atomically...</span>
                  </>
                ) : (
                  '✓ Yes, Confirm & Add to Stock'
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
              <h3 className="text-xl font-black text-slate-900">Stock Added Successfully!</h3>
              <p className="text-xs font-semibold text-slate-600 mt-1.5">
                Recorded <strong>{successPopup.itemCount}</strong> product(s) totaling{' '}
                <strong className="text-emerald-700">
                  +{successPopup.totalQty.toLocaleString()} units
                </strong>{' '}
                into <strong>{successPopup.warehouseName}</strong> ({successPopup.dateStr}).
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

      {/* --- EXCEL PREVIEW MODAL --- */}
      {isExcelPreviewOpen && (
        <div className="fixed inset-0 z-[105] flex items-center justify-center bg-slate-900/70 backdrop-blur-sm p-4">
          <div className="bg-white w-full max-w-2xl rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
            <div className="p-5 border-b border-slate-200 bg-slate-50 flex justify-between items-center shrink-0">
              <div>
                <h3 className="font-black text-slate-900 text-lg">Excel Import Validation</h3>
                <p className="text-[10px] text-slate-500 font-bold mt-1 uppercase tracking-widest">
                  {excelPreviewData.length} Valid | {invalidExcelRows.length} Invalid
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsExcelPreviewOpen(false)}
                className="text-slate-500 hover:text-slate-800 bg-white p-2 rounded-lg border border-slate-200 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 bg-slate-50 custom-scrollbar space-y-5">
              {invalidExcelRows.length > 0 && (
                <div className="bg-rose-50 border border-rose-200 rounded-xl overflow-hidden">
                  <div className="bg-rose-100 px-4 py-2 font-black text-xs text-rose-800 uppercase">
                    Errors Found (Will be skipped)
                  </div>
                  <ul className="p-4 space-y-1.5 text-xs font-semibold text-rose-700">
                    {invalidExcelRows.map((err, i) => (
                      <li key={i}>
                        Row {err.row}: <span className="font-mono text-slate-900">{err.code}</span>{' '}
                        — {err.error}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {excelPreviewData.length > 0 ? (
                <div className="border border-emerald-200 rounded-xl overflow-hidden bg-white shadow-2xs">
                  <div className="bg-emerald-50 px-4 py-2 font-black text-xs text-emerald-900 uppercase border-b border-emerald-100 flex justify-between">
                    <span>Valid Products Ready for Entry</span>
                    <span>{excelPreviewData.length} Items</span>
                  </div>
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-slate-50 text-[10px] uppercase font-black text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="px-4 py-2">Code</th>
                        <th className="px-4 py-2">Product Name</th>
                        <th className="px-4 py-2 text-right">Quantity</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {excelPreviewData.map((item, idx) => (
                        <tr key={idx} className="hover:bg-slate-50">
                          <td className="px-4 py-2 font-mono text-xs text-slate-600">{item.code}</td>
                          <td className="px-4 py-2 text-xs font-bold text-slate-900">{item.name}</td>
                          <td className="px-4 py-2 text-xs font-black text-emerald-600 text-right tabular-nums">
                            +{Number(item.qty).toLocaleString()} {item.unit_type}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="text-center p-10 text-slate-400 font-bold text-sm">
                  No valid products found in the uploaded file.
                </div>
              )}
            </div>

            <div className="p-4 border-t border-slate-200 bg-white shrink-0 flex justify-end space-x-3">
              <button
                type="button"
                onClick={() => setIsExcelPreviewOpen(false)}
                className="px-5 py-2.5 rounded-xl border border-slate-300 text-slate-700 font-bold hover:bg-slate-50 text-xs cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmExcelImport}
                disabled={excelPreviewData.length === 0}
                className="px-5 py-2.5 rounded-xl bg-indigo-600 text-white font-black hover:bg-indigo-700 shadow-md text-xs disabled:opacity-45 cursor-pointer"
              >
                Add {excelPreviewData.length} Valid Items to Bag
              </button>
            </div>
          </div>
        </div>
      )}

      {/* --- EDIT MODAL --- */}
      {isEditModalOpen && editingTxn && (
        <div
          className="fixed inset-0 z-[105] flex items-center justify-center bg-slate-900/65 backdrop-blur-sm p-4"
          onClick={() => !isSavingEdit && setIsEditModalOpen(false)}
        >
          <div
            className="bg-white w-full max-w-md rounded-2xl shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 border-b border-slate-200 bg-slate-50 flex justify-between items-center">
              <div>
                <h3 className="font-black text-slate-900">Edit Stock Entry</h3>
                <p className="text-[10px] text-emerald-600 font-bold font-mono mt-0.5">
                  TXN-{editingTxn.id.split('-')[0].toUpperCase()}
                </p>
              </div>
              <button
                type="button"
                disabled={isSavingEdit}
                onClick={() => setIsEditModalOpen(false)}
                className="p-1.5 bg-white border border-slate-200 rounded-lg text-slate-500 hover:text-slate-700 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="p-5 space-y-4">
              <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                <p className="text-[10px] font-bold text-slate-500 uppercase">
                  Product &amp; Warehouse
                </p>
                <p className="text-sm font-black text-slate-900 mt-0.5">
                  {editingTxn.products?.name}
                </p>
                <p className="text-[11px] font-semibold text-slate-600">
                  {editingTxn.warehouses?.name}
                </p>
              </div>

              <div>
                <label className="block text-[10px] font-extrabold text-slate-500 uppercase mb-1.5">
                  Adjust Quantity (Previous: {editingTxn.quantity})
                </label>
                <div className="flex items-center space-x-3">
                  <input
                    type="number"
                    inputMode="numeric"
                    min={1}
                    value={editQty}
                    onChange={(e) =>
                      setEditQty(
                        e.target.value === '' ? '' : Math.max(0, parseInt(e.target.value, 10) || 0)
                      )
                    }
                    onWheel={(e) => e.currentTarget.blur()}
                    onKeyDown={preventArrowStep}
                    required
                    className={`w-full text-lg font-black text-emerald-700 px-4 py-2 border-2 border-slate-200 rounded-xl outline-none focus:border-emerald-500 text-center ${NO_SPINNER_CLS}`}
                  />
                  <span className="text-xs font-bold text-slate-500 uppercase">
                    {editingTxn.products?.unit_type || 'pcs'}
                  </span>
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-extrabold text-slate-500 uppercase mb-1">
                  Reference / PO No
                </label>
                <input
                  type="text"
                  value={editRefNo}
                  onChange={(e) => setEditRefNo(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-bold text-slate-900 outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-[10px] font-extrabold text-slate-500 uppercase mb-1">
                  Remarks
                </label>
                <input
                  type="text"
                  value={editRemarks}
                  onChange={(e) => setEditRemarks(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-bold text-slate-900 outline-none focus:border-emerald-500"
                />
              </div>

              <button
                type="submit"
                disabled={isSavingEdit}
                className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-black py-3 rounded-xl shadow-md transition-all flex justify-center disabled:opacity-50 text-sm cursor-pointer"
              >
                {isSavingEdit ? 'Updating Stock Atomically...' : 'Update Entry & Stock'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* --- REVERT CONFIRMATION MODAL --- */}
      {revertModalOpen && txnToRevert && (
        <div
          className="fixed inset-0 z-[105] flex items-center justify-center bg-slate-900/65 backdrop-blur-sm p-4"
          onClick={() => !isSavingEdit && setRevertModalOpen(false)}
        >
          <div
            className="bg-white w-full max-w-sm rounded-2xl shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 border-b border-rose-100 bg-rose-50 flex justify-between items-center">
              <h3 className="font-black text-rose-900">Delete &amp; Revert Entry</h3>
              <button
                type="button"
                disabled={isSavingEdit}
                onClick={() => setRevertModalOpen(false)}
                className="p-1.5 bg-white border border-rose-200 rounded-lg text-rose-500 hover:text-rose-700 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-6 text-center">
              <div className="w-16 h-16 bg-rose-100 text-rose-600 rounded-full flex items-center justify-center mx-auto mb-4 text-2xl">
                ⚠️
              </div>
              <h4 className="text-lg font-black text-slate-900 mb-2">Revert Stock Entry?</h4>
              <p className="text-xs text-slate-600 mb-6 leading-relaxed">
                This will delete the record and deduct{' '}
                <strong className="text-slate-900">
                  {txnToRevert.quantity.toLocaleString()} {txnToRevert.products?.unit_type}
                </strong>{' '}
                of <strong className="text-slate-900">{txnToRevert.products?.name}</strong> from{' '}
                <strong className="text-slate-900">{txnToRevert.warehouses?.name}</strong>.
                (Blocked automatically if stock has already been used.)
              </p>

              <button
                type="button"
                onClick={confirmRevertTransaction}
                disabled={isSavingEdit}
                className="w-full bg-rose-600 hover:bg-rose-700 text-white font-black py-3 rounded-xl shadow-md transition-all flex justify-center disabled:opacity-50 text-sm cursor-pointer"
              >
                {isSavingEdit ? 'Reverting...' : 'Yes, Delete & Revert Stock'}
              </button>
              <button
                type="button"
                disabled={isSavingEdit}
                onClick={() => setRevertModalOpen(false)}
                className="w-full mt-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold py-2.5 rounded-xl text-xs cursor-pointer"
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