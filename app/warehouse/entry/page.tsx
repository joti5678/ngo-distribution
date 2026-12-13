'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import SportyDatePicker from '@/app/components/SportyDatePicker';
import { exportStyledExcelWorkbook } from '@/lib/styledExcel';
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
  ArrowLeft,
  Building2,
  CheckCircle2,
  Download,
  Edit3,
  FileSpreadsheet,
  FileText,
  KeyRound,
  Layers,
  Loader2,
  Lock,
  PackagePlus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Unlock,
  Upload,
  Users,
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

interface EntryTxn {
  id: string;
  archive_id?: string;
  warehouse_id: string;
  product_id: string;
  partner_id: string | null;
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
  partners?: { name: string } | null;
}

const NO_SPINNER_CLS =
  '[appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none';

const CONFIRM_ROW_TINTS = [
  'bg-emerald-50/80 border-l-emerald-500',
  'bg-sky-50/80 border-l-sky-500',
  'bg-amber-50/80 border-l-amber-500',
  'bg-violet-50/80 border-l-violet-500',
  'bg-cyan-50/80 border-l-cyan-500',
  'bg-pink-50/80 border-l-pink-500',
];

const PRIMARY_SOURCE_OPTIONS = [
  {
    key: 'DONOR_PARTNER',
    label: 'Donor / Partner',
    activeCls:
      'bg-gradient-to-r from-emerald-600 to-teal-600 text-white border-emerald-600 shadow-sm',
  },
  {
    key: 'CONTINGENCY',
    label: 'Contingency Stock',
    activeCls:
      'bg-gradient-to-r from-amber-500 to-orange-500 text-white border-amber-500 shadow-sm',
  },
] as const;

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

  // Master Password Protection for "Initial Bulk Entry"
  const [initialBulkMasterPwd, setInitialBulkMasterPwd] = useState<string>('');
  const [initialPwdModalOpen, setInitialPwdModalOpen] = useState<boolean>(false);
  const [initialPwdInput, setInitialPwdInput] = useState<string>('');
  const [initialPwdError, setInitialPwdError] = useState<string>('');
  const [verifyingInitialPwd, setVerifyingInitialPwd] = useState<boolean>(false);

  // Builder States
  const [bagItems, setBagItems] = useState<BuilderBagItem[]>([]);
  const [productSearch, setProductSearch] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  // Confirm, Graphical Success & Edit/Cancel Mutation Popups
  const [confirmSaveOpen, setConfirmSaveOpen] = useState<boolean>(false);
  const [pendingClientReqId, setPendingClientReqId] = useState<string>('');
  const [successPopup, setSuccessPopup] = useState<WarehouseSuccessPayload | null>(null);
  const [mutationPopup, setMutationPopup] = useState<WarehouseMutationPayload | null>(null);

  // History Table Filters
  const [searchTable, setSearchTable] = useState<string>('');
  const [historyWhFilter, setHistoryWhFilter] = useState<string>('ALL');
  const [historyDateFilter, setHistoryDateFilter] = useState<string>('');
  const [historyStatusFilter, setHistoryStatusFilter] = useState<'ALL' | 'Completed' | 'Cancelled'>(
    'ALL'
  );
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
  const [excelPreviewData, setExcelPreviewData] = useState<BuilderBagItem[]>([]);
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

      if (allowedWhs.length > 0) {
        setBulkWarehouseId((prev) =>
          prev && allowedWhs.some((w) => w.id === prev) ? prev : allowedWhs[0].id
        );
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
  }, [searchTable, historyWhFilter, historyDateFilter, historyStatusFilter]);

  const handleClickInitialBulkEntry = () => {
    if (receiveSourceType === 'BULK_ENTRY') return;
    if (initialBulkMasterPwd) {
      setReceiveSourceType('BULK_ENTRY');
      setBulkPartnerId('');
      return;
    }
    setInitialPwdInput('');
    setInitialPwdError('');
    setInitialPwdModalOpen(true);
  };

  const handleVerifyInitialBulkPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPwd = initialPwdInput.trim();
    if (!cleanPwd) {
      setInitialPwdError('Please enter the Common Master Password.');
      return;
    }

    setVerifyingInitialPwd(true);
    setInitialPwdError('');
    try {
      const headers = buildAuthHeaders();
      const res = await fetch('/api/warehouse/entry', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({
          action: 'verify_initial_bulk_password',
          masterPassword: cleanPwd,
        }),
      });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        setInitialPwdError(data.error || 'Incorrect Common Master Password!');
        return;
      }

      setInitialBulkMasterPwd(cleanPwd);
      setReceiveSourceType('BULK_ENTRY');
      setBulkPartnerId('');
      setInitialPwdModalOpen(false);
      setInitialPwdInput('');
      showMessage('Initial Bulk Entry unlocked for Admin.', 'success');
    } catch (err: any) {
      setInitialPwdError(err?.message || 'Verification failed.');
    } finally {
      setVerifyingInitialPwd(false);
    }
  };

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
        qty: '',
      },
    ]);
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
    if (receiveSourceType === 'DONOR_PARTNER' && !bulkPartnerId) {
      showMessage('Please select a Donor / Partner before saving stock.', 'error');
      return;
    }
    if (receiveSourceType === 'BULK_ENTRY' && !initialBulkMasterPwd) {
      setInitialPwdInput('');
      setInitialPwdError('');
      setInitialPwdModalOpen(true);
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
          masterPassword: receiveSourceType === 'BULK_ENTRY' ? initialBulkMasterPwd : undefined,
          payload: {
            client_request_id: pendingClientReqId || generateClientRequestId(),
            entry_date: entryDate,
            source_type: receiveSourceType,
            partner_id: receiveSourceType === 'DONOR_PARTNER' ? bulkPartnerId : null,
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
      const partnerName = partners.find((p) => p.id === bulkPartnerId)?.name;
      const sourceLabel =
        receiveSourceType === 'DONOR_PARTNER'
          ? partnerName || 'Donor / Partner'
          : receiveSourceType === 'CONTINGENCY'
          ? 'Contingency Stock'
          : 'Initial Bulk Entry (Admin)';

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
      const refSnapshot = bulkRefNo.trim() || null;

      setConfirmSaveOpen(false);
      setSuccessPopup({
        mode: 'entry',
        title: 'Stock Added to Warehouse!',
        subtitle: `Successfully recorded ${snapshotItems.length} product(s) atomically into inventory.`,
        dateStr: formatGmt6DisplayDate(`${entryDate}T12:00:00+06:00`),
        referenceNo: refSnapshot,
        fromLabel: sourceLabel,
        fromCaption: 'Received From (Source)',
        toLabel: whName,
        toCaption: 'Target Warehouse',
        totalQty,
        qtySign: '+',
        items: snapshotItems,
      });

      setBagItems([]);
      setBulkRemarks('');
      setBulkRefNo('');
      setPendingClientReqId('');

      if (receiveSourceType === 'BULK_ENTRY') {
        setInitialBulkMasterPwd('');
        setReceiveSourceType('DONOR_PARTNER');
      }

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

  // Smart Excel Reader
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

        const validItems: BuilderBagItem[] = [];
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
            validItems.push({
              product_id: product.id,
              name: product.name,
              code: product.code,
              unit_type: product.unit_type,
              product_type: product.product_type,
              qty,
            });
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
    if (txn.status === 'Cancelled') return;
    setEditingTxn(txn);
    setEditQty(txn.quantity);
    setEditRemarks(txn.remarks || '');
    setEditRefNo(txn.reference_no || '');
    setIsEditModalOpen(true);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTxn || editingTxn.status === 'Cancelled') return;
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

      const oldQty = Number(data.old_quantity ?? editingTxn.quantity) || 0;
      const delta = Number(data.delta ?? newQty - oldQty);
      const finalBal = typeof data.balance_after === 'number' ? data.balance_after : null;

      setIsEditModalOpen(false);
      setMutationPopup({
        action: 'edit',
        module: 'entry',
        title: 'Stock Entry Updated!',
        subtitle: 'Entry quantity and warehouse stock balance have been recalculated atomically.',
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
            stockDeltaSign: delta > 0 ? '+' : delta < 0 ? '-' : '',
            stockDeltaVal: Math.abs(delta),
            finalStock: finalBal,
          },
        ],
        remarksBefore: editingTxn.remarks,
        remarksAfter: editRemarks.trim() || null,
      });

      await fetchEntryData();
    } catch (err: any) {
      showMessage(err?.message || 'Failed to edit entry.', 'error');
    } finally {
      setIsSavingEdit(false);
    }
  };

  const confirmRevertTransaction = async () => {
    if (!txnToRevert || txnToRevert.status === 'Cancelled') return;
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

      const revertedQty = Number(data.reverted_quantity ?? txnToRevert.quantity) || 0;
      const finalBal = typeof data.balance_after === 'number' ? data.balance_after : null;
      const snapTxn = txnToRevert;

      setRevertModalOpen(false);
      setTxnToRevert(null);
      setMutationPopup({
        action: 'cancel',
        module: 'entry',
        title: 'Entry Cancelled & Stock Reverted!',
        subtitle:
          'Record archived for future reference and warehouse inventory has been adjusted safely.',
        txnCode: `TXN-${snapTxn.id.split('-')[0].toUpperCase()}`,
        warehouseName: snapTxn.warehouses?.name || 'Warehouse',
        dateStr: formatGmt6DisplayDate(snapTxn.created_at),
        changes: [
          {
            itemName: snapTxn.products?.name || 'Product',
            itemCode: snapTxn.products?.code || null,
            unit: snapTxn.products?.unit_type || 'pcs',
            oldQty: revertedQty,
            newQty: 0,
            stockDeltaSign: '-',
            stockDeltaVal: revertedQty,
            finalStock: finalBal,
          },
        ],
      });

      await fetchEntryData();
    } catch (err: any) {
      showMessage(err?.message || 'Revert failed.', 'error');
    } finally {
      setIsSavingEdit(false);
    }
  };

  // --- FILTERING & PAGINATION ---
  const filteredAvailableItems: BuilderAvailableItem[] = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    const list = !q
      ? products
      : products.filter(
          (p) =>
            p.name.toLowerCase().includes(q) ||
            String(p.code || '').toLowerCase().includes(q) ||
            String(p.product_type || '').toLowerCase().includes(q)
        );
    return list.map((p) => ({
      id: p.id,
      product_id: p.id,
      name: p.name,
      code: p.code,
      unit_type: p.unit_type,
      product_type: p.product_type,
    }));
  }, [products, productSearch]);

  const filteredTransactions = useMemo(() => {
    const q = searchTable.trim().toLowerCase();
    return transactions.filter((t) => {
      const txnId = `txn-${t.id.split('-')[0]}`.toLowerCase();
      const statusNorm = t.status === 'Cancelled' ? 'Cancelled' : 'Completed';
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
      const statusMatch = historyStatusFilter === 'ALL' || statusNorm === historyStatusFilter;
      return searchMatch && whMatch && dateMatch && statusMatch;
    });
  }, [transactions, searchTable, historyWhFilter, historyDateFilter, historyStatusFilter]);

  const cancelledCountInView = useMemo(
    () => filteredTransactions.filter((t) => t.status === 'Cancelled').length,
    [filteredTransactions]
  );

  const filteredTotalQty = useMemo(
    () =>
      filteredTransactions.reduce(
        (sum, t) => sum + (t.status === 'Cancelled' ? 0 : Number(t.quantity) || 0),
        0
      ),
    [filteredTransactions]
  );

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

  // --- STANDARDIZED EXCEL & PDF EXPORT CONFIG ---
  const buildEntryExportConfig = () => {
    const hasCancelled = filteredTransactions.some((t) => t.status === 'Cancelled');

    const columns: WarehouseExportColumn[] = [
      { key: 'sl', header: 'SL', width: 6, align: 'center', pdfWidth: 8 },
      { key: 'date', header: 'Date', width: 13, type: 'date', pdfWidth: 18 },
      { key: 'time', header: 'Time', width: 12, type: 'time', pdfWidth: 15 },
      { key: 'txn_id', header: 'TXN ID', width: 15, type: 'code', pdfWidth: 21 },
      { key: 'ref_no', header: 'PO / Ref', width: 14, align: 'center', includeInPdf: false },
      { key: 'warehouse', header: 'Warehouse', width: 24, align: 'left', pdfWidth: 34 },
      { key: 'item_code', header: 'Item Code', width: 13, type: 'code', pdfWidth: 17 },
      { key: 'item_name', header: 'Item Name', width: 30, align: 'left', pdfWidth: 42 },
      { key: 'sign', header: 'Sign', width: 7, type: 'sign', pdfWidth: 9 },
      { key: 'qty', header: 'Added Qty', width: 13, type: 'number', sumTotal: true, pdfWidth: 16 },
      ...(hasCancelled
        ? [
            {
              key: 'cancelled_qty',
              header: 'Cancelled Qty',
              width: 14,
              type: 'number' as const,
              sumTotal: true,
              pdfWidth: 17,
            },
          ]
        : []),
      { key: 'unit', header: 'Unit', width: 9, align: 'center', pdfWidth: 12 },
      { key: 'final_stock', header: 'Final Stock', width: 13, type: 'number', pdfWidth: 17 },
      { key: 'status', header: 'Status', width: 12, type: 'status', pdfWidth: 16 },
      { key: 'remarks', header: 'Source / Remarks', width: 28, align: 'left' },
      { key: 'logged_by', header: 'Logged By', width: 22, align: 'left', includeInPdf: false },
    ];

    const rows = filteredTransactions.map((t, idx) => {
      const isCancelled = t.status === 'Cancelled';
      const sourcePrefix = t.partners?.name ? `[${t.partners.name}] ` : '';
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
        sign: isCancelled ? '-' : '+',
        qty: isCancelled ? '' : t.quantity,
        cancelled_qty: isCancelled ? t.quantity : '',
        unit: t.products?.unit_type || 'pcs',
        final_stock: typeof t.balance_after === 'number' ? t.balance_after : '',
        status: isCancelled ? 'Cancelled' : 'Completed',
        remarks: `${sourcePrefix}${t.remarks || '-'}${cancelNote}`,
        logged_by: t.created_by_email || 'System',
      };
    });

    const whLabel =
      historyWhFilter === 'ALL'
        ? 'All Assigned Warehouses'
        : warehouses.find((w) => w.id === historyWhFilter)?.name || 'Selected WH';

    return {
      fileNameBase: 'Warehouse_Stock_Entry_Report',
      sheetName: 'Stock Entry Audit',
      title: 'Warehouse Direct Stock Entry (Bulk) — Audit Report',
      subtitle: `Warehouse: ${whLabel}  |  Status: ${historyStatusFilter}  |  Date Filter: ${
        historyDateFilter || 'All Dates'
      }  |  Records: ${rows.length}`,
      accentArgb: 'FF059669',
      pdfHeaderRgb: [5, 150, 105] as [number, number, number],
      columns,
      rows,
    };
  };

  const handleExportExcel = async () => {
    if (filteredTransactions.length === 0) return;
    setExportingExcel(true);
    try {
      await exportWarehouseExcel(buildEntryExportConfig());
    } finally {
      setExportingExcel(false);
    }
  };

  const handleExportPDF = () => {
    if (filteredTransactions.length === 0) return;
    exportWarehousePdf(buildEntryExportConfig());
  };

  const bagTotalQty = useMemo(
    () => bagItems.reduce((sum, item) => sum + (Number(item.qty) || 0), 0),
    [bagItems]
  );

  const selectedWhObj = warehouses.find((w) => w.id === bulkWarehouseId);
  const selectedPartnerObj = partners.find((p) => p.id === bulkPartnerId);
  const isInitialBulkSelected = receiveSourceType === 'BULK_ENTRY';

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
            {/* INTERACTIVE SPORTY TOP SETTINGS CARD (NO overflow-hidden SO FULL CALENDAR DISPLAYS) */}
            <div className="relative z-20 rounded-3xl p-[2px] bg-gradient-to-r from-emerald-400 via-cyan-400 to-indigo-500 wh-flow-border shadow-md">
              <div className="rounded-[22px] bg-gradient-to-br from-emerald-50/75 via-white to-sky-50/75">
                <div className="rounded-t-[22px] px-4 sm:px-5 py-2.5 bg-gradient-to-r from-slate-900 via-emerald-950 to-slate-900 text-white flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-black tracking-wide">
                    <Sparkles size={14} className="text-amber-300" />
                    <span>Inbound Stock Receipt Setup</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[10.5px] font-bold">
                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-200">
                      {selectedWhObj ? `📍 ${selectedWhObj.name}` : 'Select Target Warehouse'}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-white/10 border border-white/15 text-amber-200">
                      {warehouses.length} Assigned WH
                    </span>
                  </div>
                </div>

                <div className="p-4 sm:p-5 space-y-4">
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
                    <div className="lg:col-span-7">
                      <label className="flex items-center gap-1.5 text-[10.5px] font-black text-emerald-800 uppercase tracking-wider mb-1.5">
                        <Building2 size={13} className="text-emerald-600" />
                        <span>Receiving Warehouse *</span>
                      </label>
                      <select
                        value={bulkWarehouseId}
                        onChange={(e) => setBulkWarehouseId(e.target.value)}
                        className="w-full px-3.5 py-2.5 bg-white border-2 border-emerald-300 rounded-2xl text-xs sm:text-sm text-slate-950 font-black outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-200 shadow-2xs cursor-pointer h-[48px] transition-all"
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
                        label="Entry Date (GMT+6)"
                        value={entryDate}
                        onChange={setEntryDate}
                        align="right"
                        required
                      />
                    </div>
                  </div>

                  {/* Interactive Source Type Selector + Mandatory Donor / Partner Dropdown */}
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-3.5 border-t border-emerald-200/70 items-end">
                    <div className="lg:col-span-7">
                      <label className="flex items-center justify-between gap-2 text-[10.5px] font-black text-slate-700 uppercase tracking-wider mb-1.5">
                        <span className="inline-flex items-center gap-1.5">
                          <Layers size={13} className="text-indigo-600" />
                          <span>Receipt Source Type</span>
                        </span>
                        <span className="text-[9.5px] font-bold text-slate-400 normal-case">
                          Initial entry is Admin Master Password protected
                        </span>
                      </label>
                      <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 p-1.5 rounded-2xl bg-slate-200/70 border border-slate-300/70">
                        {PRIMARY_SOURCE_OPTIONS.map((opt) => {
                          const active = receiveSourceType === opt.key;
                          return (
                            <button
                              key={opt.key}
                              type="button"
                              onClick={() => {
                                setReceiveSourceType(opt.key);
                                setBulkPartnerId('');
                              }}
                              className={`flex-1 py-2 px-3 rounded-xl text-[11px] sm:text-xs font-extrabold border transition-all cursor-pointer whitespace-nowrap ${
                                active
                                  ? opt.activeCls
                                  : 'bg-white/95 text-slate-800 border-slate-200/80 hover:bg-white hover:border-slate-300'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}

                        <button
                          type="button"
                          onClick={handleClickInitialBulkEntry}
                          title="Admin Only — Requires Common Master Password to enter initial opening stock"
                          className={`py-2 px-2.5 rounded-xl text-[10.5px] font-bold border transition-all inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer whitespace-nowrap ${
                            isInitialBulkSelected
                              ? 'bg-slate-800 text-amber-200 border-amber-400/60 shadow-sm'
                              : 'bg-slate-100/55 text-slate-400 border-dashed border-slate-300/90 opacity-65 hover:opacity-95 hover:text-slate-600 hover:bg-white/75'
                          }`}
                        >
                          {isInitialBulkSelected ? (
                            <Unlock size={11} className="text-amber-300 shrink-0" />
                          ) : (
                            <Lock size={11} className="text-slate-400 shrink-0" />
                          )}
                          <span>Initial Bulk Entry</span>
                        </button>
                      </div>
                    </div>

                    <div className="lg:col-span-5">
                      {receiveSourceType === 'DONOR_PARTNER' ? (
                        <div className="animate-in fade-in">
                          <label className="flex items-center justify-between gap-1.5 text-[10.5px] font-black text-slate-700 uppercase tracking-wider mb-1.5">
                            <span className="inline-flex items-center gap-1.5">
                              <Users size={13} className="text-teal-600" />
                              <span>Select Donor / Partner *</span>
                            </span>
                            {!bulkPartnerId && (
                              <span className="text-[9.5px] font-black text-amber-700 normal-case">
                                Required
                              </span>
                            )}
                          </label>
                          <select
                            value={bulkPartnerId}
                            onChange={(e) => setBulkPartnerId(e.target.value)}
                            required
                            className={`w-full px-3.5 py-2.5 rounded-2xl text-xs sm:text-sm font-bold outline-none shadow-2xs cursor-pointer h-[46px] transition-all border-2 ${
                              !bulkPartnerId
                                ? 'bg-amber-50/70 border-amber-400 text-slate-800 focus:border-emerald-600 focus:bg-white'
                                : 'bg-white border-emerald-400 text-slate-950 focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100'
                            }`}
                          >
                            <option value="">-- Select Donor / Partner --</option>
                            {partners.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      ) : receiveSourceType === 'CONTINGENCY' ? (
                        <div className="w-full px-4 py-3 rounded-2xl bg-gradient-to-r from-amber-50 to-orange-50/70 border border-amber-200 text-xs font-bold text-amber-950 flex items-center gap-2 min-h-[46px]">
                          <Sparkles size={14} className="text-amber-600 shrink-0" />
                          <span>Recording direct receipt from Contingency Stock reserve.</span>
                        </div>
                      ) : (
                        <div className="w-full px-3.5 py-2.5 rounded-2xl bg-slate-900 text-amber-200 border border-amber-400/50 text-xs font-bold flex items-center justify-between gap-2 min-h-[46px]">
                          <span className="inline-flex items-center gap-2 min-w-0">
                            <Unlock size={14} className="text-amber-300 shrink-0" />
                            <span className="truncate">
                              Admin Mode: Initial Opening Stock Unlocked
                            </span>
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setInitialBulkMasterPwd('');
                              setReceiveSourceType('DONOR_PARTNER');
                            }}
                            className="px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[10px] font-black text-white shrink-0 cursor-pointer"
                          >
                            Lock
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* REUSABLE 2-COLUMN SPORTY GRADIENT PRODUCT BUILDER */}
            <WarehouseProductBuilder
              mode="entry"
              isLoading={isLoading}
              leftTitle="Available Products"
              leftSubtitle="Drag or click + to add"
              searchPlaceholder="Search by name, code or type..."
              searchValue={productSearch}
              onSearchChange={setProductSearch}
              availableItems={filteredAvailableItems}
              emptyAvailableMessage="No matching products found."
              enableDragDrop={true}
              bagTitle="Entry Bag"
              bagEmptyTitle="Drag & Drop products here"
              bagEmptyHint="Or click the glowing + button / use Excel Upload above"
              qtyLabel="Received Qty:"
              qtySign="+"
              bagItems={bagItems}
              onAddItem={handleAddToBag}
              onUpdateQty={handleUpdateQty}
              onRemoveItem={handleRemoveFromBag}
              footerContent={
                <form onSubmit={handleInitiateSubmit} className="space-y-3.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[10px] font-black text-slate-700 uppercase tracking-wider mb-1">
                        Remarks / Details
                      </label>
                      <input
                        type="text"
                        value={bulkRemarks}
                        onChange={(e) => setBulkRemarks(e.target.value)}
                        placeholder="e.g. Received via Truck"
                        className="w-full px-3 py-2 bg-white border-2 border-slate-300 rounded-xl text-xs text-slate-950 placeholder:text-slate-400 font-bold outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-200 shadow-2xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-black text-slate-700 uppercase tracking-wider mb-1">
                        PO / Reference No (Optional)
                      </label>
                      <input
                        type="text"
                        value={bulkRefNo}
                        onChange={(e) => setBulkRefNo(e.target.value)}
                        placeholder="Leave blank if N/A"
                        className="w-full px-3 py-2 bg-white border-2 border-slate-300 rounded-xl text-xs text-slate-950 placeholder:text-slate-400 font-bold outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-200 shadow-2xs"
                      />
                    </div>
                  </div>

                  <WarehouseLaserButton
                    type="submit"
                    variant="emerald"
                    disabled={isSubmitting || bagItems.length === 0}
                    label={`Review & Save Stock (${bagItems.length} Item${
                      bagItems.length === 1 ? '' : 's'
                    })`}
                    icon={<PackagePlus size={15} className="text-emerald-300" />}
                  />
                </form>
              }
            />

            {/* --- BOTTOM SECTION: Recent Bulk Entries History (NO overflow-hidden SO FILTER CALENDAR DISPLAYS) --- */}
            <div className="relative z-10 bg-white rounded-2xl border border-slate-200 shadow-sm flex flex-col shrink-0">
              <div className="p-4 border-b border-slate-200 bg-slate-50/80 rounded-t-2xl space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-black text-slate-900 uppercase tracking-wide flex flex-wrap items-center gap-2">
                      <span>📋</span> Recent Bulk Entries ({filteredTransactions.length})
                      <span className="text-[11px] font-black px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 tabular-nums">
                        +{filteredTotalQty.toLocaleString()} Active Units
                      </span>
                      {cancelledCountInView > 0 && (
                        <span className="text-[10.5px] font-black px-2.5 py-0.5 rounded-full bg-rose-100 text-rose-700 border border-rose-200">
                          {cancelledCountInView} Cancelled
                        </span>
                      )}
                    </h3>
                    <p className="text-[11px] text-slate-500 font-semibold mt-0.5">
                      Cancelled entries are archived safely for audit reference without affecting
                      reporting totals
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

                {/* Dedicated Filter Row (Date + Warehouse + Status + Search) */}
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
                      className="w-full px-3 py-2.5 bg-white border-2 border-slate-200 rounded-2xl text-xs font-bold text-slate-900 outline-none focus:border-emerald-500 cursor-pointer"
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
                      className="w-full px-3 py-2.5 bg-white border-2 border-slate-200 rounded-2xl text-xs font-bold text-slate-900 outline-none focus:border-emerald-500 cursor-pointer"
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
                      placeholder="Search TXN, Product, Code..."
                      value={searchTable}
                      onChange={(e) => setSearchTable(e.target.value)}
                      className="w-full pl-9 pr-3 py-2.5 bg-white border-2 border-slate-200 rounded-2xl text-xs font-bold text-slate-900 outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto w-full custom-scrollbar">
                <table className="w-full text-left border-collapse table-auto min-w-[960px]">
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
                      <th className="px-3 py-3.5 text-[11px] font-black text-slate-600 uppercase text-center w-14">
                        Sign
                      </th>
                      <th className="px-4 py-3.5 text-[11px] font-black text-slate-600 uppercase text-right">
                        Qty &amp; Final Stock
                      </th>
                      <th className="px-3 py-3.5 text-[11px] font-black text-slate-600 uppercase text-center w-24">
                        Status
                      </th>
                      <th className="px-4 py-3.5 text-[11px] font-black text-slate-600 uppercase text-right w-24">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {isLoading ? (
                      <tr>
                        <td colSpan={8} className="p-10 text-center">
                          <Loader2 size={24} className="animate-spin text-emerald-600 mx-auto" />
                        </td>
                      </tr>
                    ) : paginatedTransactions.length === 0 ? (
                      <tr>
                        <td
                          colSpan={8}
                          className="p-10 text-center text-sm text-slate-500 font-semibold"
                        >
                          No bulk entries found matching your filters.
                        </td>
                      </tr>
                    ) : (
                      paginatedTransactions.map((t) => {
                        const isCancelled = t.status === 'Cancelled';
                        const txnId = `TXN-${t.id.split('-')[0].toUpperCase()}`;
                        const isLpg = String(t.products?.product_type || '')
                          .toUpperCase()
                          .includes('LPG');

                        return (
                          <tr
                            key={t.archive_id || t.id}
                            className={`group transition-colors ${
                              isCancelled
                                ? 'bg-rose-50/45 hover:bg-rose-50/70 opacity-80'
                                : 'hover:bg-slate-50'
                            }`}
                          >
                            <td className="px-4 py-3 align-top">
                              <p className="font-extrabold text-slate-900 text-sm">
                                {formatGmt6DisplayDate(t.created_at)}
                              </p>
                              <p className="text-[10px] text-slate-400 font-semibold">
                                {formatGmt6DisplayTime(t.created_at)}
                              </p>
                              <p
                                className={`text-[10px] font-mono mt-0.5 font-bold ${
                                  isCancelled
                                    ? 'text-rose-600 line-through'
                                    : 'text-emerald-600'
                                }`}
                              >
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
                              <p
                                className={`font-extrabold text-sm ${
                                  isCancelled ? 'text-slate-600 line-through' : 'text-slate-900'
                                }`}
                              >
                                {t.products?.name || 'Unknown'}
                              </p>
                              <p className="text-[10px] text-slate-500 font-mono mt-0.5">
                                Code: {t.products?.code || 'N/A'}
                              </p>
                            </td>

                            <td className="px-4 py-3 align-top max-w-[230px]">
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
                              {isCancelled && t.cancelled_by_email && (
                                <p className="text-[9.5px] text-rose-600 font-bold mt-0.5">
                                  Cancelled by: {t.cancelled_by_email}
                                  {t.cancelled_at
                                    ? ` (${formatGmt6DisplayDate(t.cancelled_at)})`
                                    : ''}
                                </p>
                              )}
                            </td>

                            <td className="px-3 py-3 align-top text-center">
                              <span
                                className={`inline-flex items-center justify-center w-7 h-7 rounded-lg font-black text-sm border mt-0.5 ${
                                  isCancelled
                                    ? 'bg-rose-100 text-rose-700 border-rose-200'
                                    : 'bg-emerald-100 text-emerald-700 border-emerald-300'
                                }`}
                                title={isCancelled ? 'Reverted (-)' : 'Added (+)'}
                              >
                                {isCancelled ? '-' : '+'}
                              </span>
                            </td>

                            <td className="px-4 py-3 text-right align-top">
                              <div className="flex flex-col items-end justify-start">
                                <div className="flex items-baseline space-x-1">
                                  <span
                                    className={`font-black text-lg tabular-nums ${
                                      isCancelled
                                        ? 'text-rose-600 line-through'
                                        : 'text-emerald-600'
                                    }`}
                                  >
                                    {t.quantity.toLocaleString()}
                                  </span>
                                  <span className="text-[10px] text-slate-500 uppercase font-bold">
                                    {t.products?.unit_type || 'pcs'}
                                  </span>
                                </div>
                                {typeof t.balance_after === 'number' && (
                                  <span className="text-[9.5px] font-black font-mono bg-blue-50 text-blue-800 px-2 py-0.5 rounded border border-blue-200 mt-1 inline-block tabular-nums">
                                    Final: {t.balance_after.toLocaleString()}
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

                            <td className="px-4 py-3 align-top text-right">
                              <div className="flex justify-end items-center gap-1">
                                <button
                                  type="button"
                                  disabled={isCancelled}
                                  onClick={() => openEditModal(t)}
                                  className={`p-1.5 rounded-lg transition-colors border ${
                                    isCancelled
                                      ? 'text-slate-300 border-transparent cursor-not-allowed'
                                      : 'text-emerald-600 hover:bg-emerald-50 border-transparent hover:border-emerald-200 cursor-pointer'
                                  }`}
                                  title={isCancelled ? 'Cancelled record' : 'Edit Entry'}
                                >
                                  <Edit3 size={15} />
                                </button>
                                <button
                                  type="button"
                                  disabled={isCancelled}
                                  onClick={() => {
                                    setTxnToRevert(t);
                                    setRevertModalOpen(true);
                                  }}
                                  className={`p-1.5 rounded-lg transition-colors border ${
                                    isCancelled
                                      ? 'text-slate-300 border-transparent cursor-not-allowed'
                                      : 'text-rose-500 hover:bg-rose-50 border-transparent hover:border-rose-200 cursor-pointer'
                                  }`}
                                  title={
                                    isCancelled ? 'Already cancelled' : 'Cancel & Revert Stock'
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

      {/* --- MASTER PASSWORD MODAL FOR INITIAL BULK ENTRY (ADMIN ONLY) --- */}
      {initialPwdModalOpen && (
        <div
          className="fixed inset-0 z-[125] flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4"
          onClick={() => !verifyingInitialPwd && setInitialPwdModalOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-3xl p-[2px] bg-gradient-to-r from-amber-400 via-indigo-500 to-cyan-400 wh-flow-fast shadow-2xl animate-in zoom-in-95"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-white rounded-[22px] overflow-hidden">
              <div className="p-5 bg-gradient-to-r from-slate-950 via-indigo-950 to-slate-900 text-white flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="w-9 h-9 rounded-xl bg-amber-400/20 border border-amber-300/40 text-amber-300 flex items-center justify-center shrink-0">
                    <Lock size={17} />
                  </span>
                  <div>
                    <p className="text-[10px] font-black uppercase tracking-widest text-amber-300">
                      Admin Restricted Mode
                    </p>
                    <h3 className="text-sm font-black mt-0.5">Unlock Initial Bulk Entry</h3>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={verifyingInitialPwd}
                  onClick={() => setInitialPwdModalOpen(false)}
                  className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white cursor-pointer"
                >
                  <X size={15} />
                </button>
              </div>

              <form onSubmit={handleVerifyInitialBulkPassword} className="p-5 space-y-4 text-xs">
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 font-semibold leading-relaxed">
                  <strong>Initial Bulk Entry</strong> is strictly for opening warehouse stock setup
                  by an Admin. Enter the <strong>Common Master Password</strong> to continue.
                </div>

                {initialPwdError && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-300 text-rose-800 font-bold">
                    ⚠️ {initialPwdError}
                  </div>
                )}

                <div>
                  <label className="flex items-center gap-1.5 text-[10.5px] font-black uppercase text-slate-600 mb-1.5">
                    <KeyRound size={12} className="text-indigo-600" />
                    <span>Common Master Password *</span>
                  </label>
                  <input
                    type="password"
                    autoFocus
                    required
                    value={initialPwdInput}
                    onChange={(e) => {
                      setInitialPwdInput(e.target.value);
                      setInitialPwdError('');
                    }}
                    placeholder="Enter Common Master Password"
                    className="w-full px-3.5 py-2.5 rounded-xl border-2 border-slate-300 focus:border-indigo-600 text-sm font-black text-slate-950 outline-none"
                  />
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={verifyingInitialPwd}
                    onClick={() => setInitialPwdModalOpen(false)}
                    className="flex-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={verifyingInitialPwd || !initialPwdInput.trim()}
                    className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-slate-900 hover:brightness-110 text-white font-black shadow-md inline-flex items-center justify-center gap-1.5 disabled:opacity-45 cursor-pointer"
                  >
                    {verifyingInitialPwd ? (
                      <>
                        <Loader2 size={14} className="animate-spin" />
                        <span>Verifying...</span>
                      </>
                    ) : (
                      <>
                        <Unlock size={13} />
                        <span>Unlock Mode</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* --- SPORTY CONFIRM SAVE MODAL (SINGLE SMOOTH POPUP SCROLL) --- */}
      {confirmSaveOpen && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4"
          onClick={() => !isSubmitting && setConfirmSaveOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-3xl p-[2px] bg-gradient-to-br from-emerald-400 via-cyan-400 to-indigo-500 wh-flow-border shadow-2xl animate-in zoom-in-95"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-white w-full rounded-[22px] overflow-hidden flex flex-col max-h-[88vh]">
              <div className="p-5 bg-gradient-to-r from-slate-950 via-emerald-950 to-teal-950 text-white flex justify-between items-center shrink-0">
                <div>
                  <h3 className="font-black text-base tracking-tight">Confirm Bulk Stock Entry</h3>
                  <p className="text-xs font-bold text-emerald-200 mt-0.5">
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
                <div className="grid grid-cols-2 gap-2.5 bg-gradient-to-r from-slate-50 via-indigo-50/40 to-emerald-50/50 p-3.5 rounded-2xl border border-slate-200">
                  <div>
                    <span className="text-[10px] font-black text-slate-400 uppercase block">
                      Received From
                    </span>
                    <span className="font-extrabold text-slate-900">
                      {receiveSourceType === 'DONOR_PARTNER'
                        ? selectedPartnerObj?.name || 'Donor / Partner'
                        : receiveSourceType === 'CONTINGENCY'
                        ? 'Contingency Stock'
                        : 'Initial Bulk Entry (Admin)'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] font-black text-slate-400 uppercase block">
                      Ref / PO No
                    </span>
                    <span className="font-extrabold text-slate-900">{bulkRefNo || 'N/A'}</span>
                  </div>
                </div>

                <div className="border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
                  <div className="px-3.5 py-2.5 bg-slate-900 text-white flex justify-between text-[10px] font-black uppercase tracking-wider">
                    <span>Items to Add ({bagItems.length})</span>
                    <span className="text-emerald-300">Total: +{bagTotalQty.toLocaleString()}</span>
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
                        <span className="font-black text-emerald-800 bg-white/90 border border-emerald-200 px-2.5 py-0.5 rounded-lg shrink-0 tabular-nums">
                          +{Number(item.qty).toLocaleString()} {item.unit_type}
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
                  loadingText="Adding to Warehouse Stock..."
                  label="Yes, Confirm & Add to Stock"
                  icon={<ShieldCheck size={16} className="text-cyan-300" />}
                  onClick={handleConfirmStockEntry}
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

      {/* --- INTERACTIVE GRAPHICAL CREATE SUCCESS MODAL --- */}
      <WarehouseSuccessModal payload={successPopup} onClose={() => setSuccessPopup(null)} />

      {/* --- INTERACTIVE GRAPHICAL EDIT / CANCEL CHANGE SUMMARY MODAL --- */}
      <WarehouseMutationSuccessModal
        payload={mutationPopup}
        onClose={() => setMutationPopup(null)}
      />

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
          className="fixed inset-0 z-[105] flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4"
          onClick={() => !isSavingEdit && setIsEditModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-3xl p-[2px] bg-gradient-to-br from-indigo-400 via-cyan-400 to-emerald-400 wh-flow-border shadow-2xl animate-in zoom-in-95"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-white w-full rounded-[22px] flex flex-col overflow-hidden">
              <div className="p-5 bg-gradient-to-r from-slate-950 via-indigo-950 to-slate-900 text-white flex justify-between items-center">
                <div>
                  <h3 className="font-black text-base">Edit Stock Entry</h3>
                  <p className="text-[10.5px] text-cyan-300 font-bold font-mono mt-0.5">
                    TXN-{editingTxn.id.split('-')[0].toUpperCase()}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={isSavingEdit}
                  onClick={() => setIsEditModalOpen(false)}
                  className="p-1.5 bg-white/15 hover:bg-white/25 rounded-lg text-white cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              <form onSubmit={handleSaveEdit} className="p-5 space-y-4">
                <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200">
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
                  <label className="block text-[10px] font-extrabold text-slate-600 uppercase mb-1.5">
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
                          e.target.value === ''
                            ? ''
                            : Math.max(0, parseInt(e.target.value, 10) || 0)
                        )
                      }
                      onWheel={(e) => e.currentTarget.blur()}
                      onKeyDown={preventArrowStep}
                      required
                      className={`w-full text-lg font-black text-slate-950 px-4 py-2 border-2 border-slate-300 rounded-xl outline-none focus:border-indigo-500 text-center font-mono ${NO_SPINNER_CLS}`}
                    />
                    <span className="text-xs font-bold text-slate-500 uppercase">
                      {editingTxn.products?.unit_type || 'pcs'}
                    </span>
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-extrabold text-slate-600 uppercase mb-1">
                    Reference / PO No
                  </label>
                  <input
                    type="text"
                    value={editRefNo}
                    onChange={(e) => setEditRefNo(e.target.value)}
                    className="w-full px-3 py-2 border-2 border-slate-200 rounded-xl text-xs font-bold text-slate-900 outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-extrabold text-slate-600 uppercase mb-1">
                    Remarks
                  </label>
                  <input
                    type="text"
                    value={editRemarks}
                    onChange={(e) => setEditRemarks(e.target.value)}
                    className="w-full px-3 py-2 border-2 border-slate-200 rounded-xl text-xs font-bold text-slate-900 outline-none focus:border-indigo-500"
                  />
                </div>

                <WarehouseLaserButton
                  type="submit"
                  variant="indigo"
                  disabled={isSavingEdit}
                  loading={isSavingEdit}
                  loadingText="Updating Stock Atomically..."
                  label="Update Entry & Stock"
                  icon={<Edit3 size={15} className="text-cyan-300" />}
                />
              </form>
            </div>
          </div>
        </div>
      )}

      {/* --- CANCEL & REVERT CONFIRMATION MODAL --- */}
      {revertModalOpen && txnToRevert && (
        <div
          className="fixed inset-0 z-[105] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4"
          onClick={() => !isSavingEdit && setRevertModalOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-3xl p-[2px] bg-gradient-to-br from-rose-500 via-orange-400 to-amber-400 wh-flow-fast shadow-2xl animate-in zoom-in-95"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-white w-full rounded-[22px] flex flex-col overflow-hidden">
              <div className="p-5 bg-gradient-to-r from-slate-950 via-rose-950 to-red-950 text-white flex justify-between items-center">
                <h3 className="font-black text-base">Cancel &amp; Revert Entry</h3>
                <button
                  type="button"
                  disabled={isSavingEdit}
                  onClick={() => setRevertModalOpen(false)}
                  className="p-1.5 bg-white/15 hover:bg-white/25 rounded-lg text-white cursor-pointer"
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
                    Cancel &amp; Archive This Entry?
                  </h4>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    This will deduct{' '}
                    <strong className="text-rose-700">
                      -{txnToRevert.quantity.toLocaleString()} {txnToRevert.products?.unit_type}
                    </strong>{' '}
                    of <strong className="text-slate-900">{txnToRevert.products?.name}</strong>{' '}
                    from <strong className="text-slate-900">{txnToRevert.warehouses?.name}</strong>{' '}
                    and archive the record as <strong>Cancelled</strong> for future reference.
                    (Blocked automatically if stock has already been used.)
                  </p>
                </div>

                <div className="space-y-2 pt-1">
                  <WarehouseLaserButton
                    variant="crimson"
                    disabled={isSavingEdit}
                    loading={isSavingEdit}
                    loadingText="Reverting Stock..."
                    label="Yes, Cancel & Revert Stock"
                    icon={<RotateCcw size={15} className="text-amber-300" />}
                    onClick={confirmRevertTransaction}
                  />
                  <button
                    type="button"
                    disabled={isSubmitting || isSavingEdit}
                    onClick={() => setRevertModalOpen(false)}
                    className="w-full bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold py-2.5 rounded-xl text-xs cursor-pointer"
                  >
                    Keep Entry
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