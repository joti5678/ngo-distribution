'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Icons } from '../components/Icons';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  StyledExcelColumn,
  exportStyledExcelWorkbook,
} from '@/lib/styledExcel';

const STANDARD_UNITS = [
  'Piece',
  'Box',
  'Packet',
  'Bag',
  'Kg',
  'Liter',
  'Cylinder',
  'Set',
  'Kit',
  'Carton',
  'Bundle',
  'Others',
];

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

function getGmt6NowDisplay(): string {
  const nowGmt6 = new Date(Date.now() + 6 * 60 * 60 * 1000);
  const yyyy = nowGmt6.getUTCFullYear();
  const mm = String(nowGmt6.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(nowGmt6.getUTCDate()).padStart(2, '0');
  const hh24 = nowGmt6.getUTCHours();
  const min = String(nowGmt6.getUTCMinutes()).padStart(2, '0');
  const ampm = hh24 >= 12 ? 'PM' : 'AM';
  const hh12 = String(hh24 % 12 || 12).padStart(2, '0');
  return `${dd}/${mm}/${yyyy}, ${hh12}:${min} ${ampm} (GMT+6)`;
}

export default function CatalogPage() {
  const [products, setProducts] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [isReordering, setIsReordering] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'NFI' | 'LPG'>('ALL');
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Form States
  const [newProdName, setNewProdName] = useState('');
  const [newProdCode, setNewProdCode] = useState('');
  const [newProdUnit, setNewProdUnit] = useState('Piece');
  const [customUnit, setCustomUnit] = useState('');
  const [newProdPieces, setNewProdPieces] = useState<number | ''>(1);
  const [newProdType, setNewProdType] = useState('NFI');
  const [newProdStatus, setNewProdStatus] = useState('Active');
  const [newIsOpenStock, setNewIsOpenStock] = useState(false);
  const [isCreating, setIsCreating] = useState(false);

  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Edit Modal States
  const [editingProduct, setEditingProduct] = useState<any>(null);
  const [editName, setEditName] = useState('');
  const [editUnit, setEditUnit] = useState('Piece');
  const [editCustomUnit, setEditCustomUnit] = useState('');
  const [editPieces, setEditPieces] = useState<number | ''>(1);
  const [editType, setEditType] = useState('NFI');
  const [editStatus, setEditStatus] = useState('Active');
  const [editIsOpenStock, setEditIsOpenStock] = useState(false);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // 2-Step Delete Modal States
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [productToDelete, setProductToDelete] = useState<any>(null);
  const [deleteStep, setDeleteStep] = useState(1);

  // Bulk Upload States
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [previewData, setPreviewData] = useState<any[]>([]);

  // Drag and Drop States
  const [draggedIdx, setDraggedIdx] = useState<number | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);

  const showSuccess = (text: string) => {
    setErrorMsg('');
    setSuccessMsg(text);
    setTimeout(() => setSuccessMsg(''), 4000);
  };

  const showError = (text: string) => {
    setSuccessMsg('');
    setErrorMsg(text);
    setTimeout(() => setErrorMsg(''), 5500);
  };

  const callApi = async (action: string, payload?: any) => {
    const res = await fetch('/api/catalog/products', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify({ action, payload }),
    });
    if (res.status === 401) {
      window.location.replace('/login');
      throw new Error('Session expired. Please sign in again.');
    }
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Operation failed.');
    return data;
  };

  const fetchData = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetch('/api/catalog/products', { cache: 'no-store' });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load catalog.');
      setProducts(data.products || []);
    } catch (err: any) {
      showError(err?.message || 'Unable to load product catalog.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const resetForm = () => {
    setEditingProduct(null);
    setNewProdName('');
    setNewProdCode('');
    setNewProdPieces(1);
    setNewProdType('NFI');
    setNewProdUnit('Piece');
    setCustomUnit('');
    setNewProdStatus('Active');
    setNewIsOpenStock(false);
  };

  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    if (!newProdName.trim() || !newProdCode.trim()) {
      showError('Please fill all required fields.');
      return;
    }
    const finalUnit = newProdUnit === 'Others' ? customUnit.trim() : newProdUnit;
    if (!finalUnit) {
      showError('Please specify the unit type.');
      return;
    }

    setIsCreating(true);
    try {
      const res = await callApi('create', {
        name: newProdName.trim(),
        code: newProdCode.trim(),
        unit_type: finalUnit,
        pieces_per_pack: Math.max(1, Number(newProdPieces) || 1),
        product_type: newProdType,
        status: newProdStatus,
        is_open_stock: newIsOpenStock,
      });

      if (res.product && res.product.status === 'Active') {
        setProducts((prev) => [...prev, res.product]);
      }
      showSuccess(res.message || 'Product created successfully!');
      resetForm();
    } catch (err: any) {
      showError(err?.message || 'Failed to add product.');
    } finally {
      setIsCreating(false);
    }
  };

  const handleEditClick = (prod: any) => {
    setEditingProduct(prod);
    setEditName(prod.name || '');
    setEditPieces(prod.pieces_per_pack || 1);
    setEditType(prod.product_type || 'NFI');
    setEditStatus(prod.status || 'Active');
    setEditIsOpenStock(Boolean(prod.is_open_stock));

    if (STANDARD_UNITS.includes(prod.unit_type)) {
      setEditUnit(prod.unit_type);
      setEditCustomUnit('');
    } else {
      setEditUnit('Others');
      setEditCustomUnit(prod.unit_type || '');
    }
    setEditModalOpen(true);
  };

  const submitEditProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProduct) return;

    const finalUnit = editUnit === 'Others' ? editCustomUnit.trim() : editUnit;
    if (!finalUnit) {
      showError('Please specify the unit type.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await callApi('update', {
        id: editingProduct.id,
        name: editName.trim(),
        unit_type: finalUnit,
        pieces_per_pack: Math.max(1, Number(editPieces) || 1),
        product_type: editType,
        status: editStatus,
        is_open_stock: editIsOpenStock,
      });

      showSuccess(res.message || 'Product updated successfully!');
      setEditModalOpen(false);
      setEditingProduct(null);
      await fetchData();
    } catch (err: any) {
      showError(err?.message || 'Failed to update product.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const initiateDelete = (prod: any) => {
    setProductToDelete(prod);
    setDeleteStep(1);
    setDeleteModalOpen(true);
  };

  const confirmDelete = async () => {
    if (!productToDelete) return;
    setIsSubmitting(true);
    try {
      const res = await callApi('soft_delete', { id: productToDelete.id });
      setProducts((prev) => prev.filter((p) => p.id !== productToDelete.id));
      showSuccess(res.message || 'Product soft-deleted successfully.');
      setDeleteModalOpen(false);
      setProductToDelete(null);
    } catch (err: any) {
      showError(err?.message || 'Failed to delete product.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const persistReorder = async (reorderedItems: any[]) => {
    setProducts(reorderedItems);
    setIsReordering(true);
    try {
      await callApi('reorder', {
        ordered_ids: reorderedItems.map((item) => item.id),
      });
    } catch (err: any) {
      showError(err?.message || 'Failed to save product sequence.');
      await fetchData();
    } finally {
      setIsReordering(false);
    }
  };

  const isFiltering = searchQuery.trim().length > 0 || typeFilter !== 'ALL';

  const handleDrop = async (dropIndex: number) => {
    if (isFiltering || draggedIdx === null || draggedIdx === dropIndex) {
      setDraggedIdx(null);
      setDragOverIdx(null);
      return;
    }
    const updatedItems = [...products];
    const [movedItem] = updatedItems.splice(draggedIdx, 1);
    updatedItems.splice(dropIndex, 0, movedItem);

    const reorderedItems = updatedItems.map((item, index) => ({
      ...item,
      sort_order: index + 1,
    }));
    setDraggedIdx(null);
    setDragOverIdx(null);
    await persistReorder(reorderedItems);
  };

  const handleMoveItem = async (idx: number, direction: 'up' | 'down') => {
    if (isFiltering || isReordering) return;
    const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= products.length) return;

    const updatedItems = [...products];
    const [movedItem] = updatedItems.splice(idx, 1);
    updatedItems.splice(targetIdx, 0, movedItem);
    const reorderedItems = updatedItems.map((item, index) => ({
      ...item,
      sort_order: index + 1,
    }));
    await persistReorder(reorderedItems);
  };

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      const matchType =
        typeFilter === 'ALL' ||
        String(p.product_type || 'NFI').toUpperCase() === typeFilter;
      const matchSearch =
        !q ||
        String(p.name || '').toLowerCase().includes(q) ||
        String(p.code || '').toLowerCase().includes(q) ||
        String(p.unit_type || '').toLowerCase().includes(q);
      return matchType && matchSearch;
    });
  }, [products, searchQuery, typeFilter]);

  // Styled Excel Export
  const handleExportExcel = async () => {
    if (filteredProducts.length === 0) return;
    setExportingExcel(true);
    try {
      const cols: StyledExcelColumn[] = [
        { key: 'sl', header: 'SL', width: 7, align: 'center' },
        { key: 'code', header: 'Product Code', width: 18, align: 'center' },
        { key: 'name', header: 'Product Name', width: 36, align: 'left' },
        { key: 'product_type', header: 'Item Type', width: 12, align: 'center' },
        { key: 'unit_type', header: 'Unit Type', width: 14, align: 'center' },
        {
          key: 'pieces_per_pack',
          header: 'Qty Per Pack',
          width: 14,
          align: 'right',
          numFmt: '#,##0',
        },
        { key: 'status', header: 'Status', width: 12, align: 'center' },
        { key: 'open_stock', header: 'Open Stock', width: 13, align: 'center' },
      ];

      const rows = filteredProducts.map((p, i) => ({
        sl: i + 1,
        code: p.code || '-',
        name: p.name || '-',
        product_type: p.product_type || 'NFI',
        unit_type: p.unit_type || 'Piece',
        pieces_per_pack: Number(p.pieces_per_pack) || 1,
        status: p.status || 'Active',
        open_stock: p.is_open_stock ? 'Yes' : 'No',
      }));

      await exportStyledExcelWorkbook(`Product_Catalog_${getTodayGmt6()}.xlsx`, [
        {
          sheetName: 'Product Catalog',
          title: 'Master Product Catalog (NFI & LPG)',
          subtitle: `Filter: ${typeFilter}  |  Total Active Products: ${rows.length}  |  Generated: ${getGmt6NowDisplay()}`,
          columns: cols,
          rows,
        },
      ]);
    } finally {
      setExportingExcel(false);
    }
  };

  const handleExportPDF = () => {
    if (filteredProducts.length === 0) return;
    const doc = new jsPDF('portrait');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(15, 23, 42);
    doc.text('Master Product Catalog', 14, 15);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Items: ${filteredProducts.length} | Generated: ${getGmt6NowDisplay()}`,
      14,
      21
    );

    const tableColumn = ['SL', 'Type', 'Product Code', 'Product Name', 'Unit', 'Open Stock'];
    const tableRows = filteredProducts.map((p, i) => [
      i + 1,
      p.product_type || 'NFI',
      p.code || '-',
      p.name || '-',
      p.unit_type || 'Piece',
      p.is_open_stock ? 'Yes' : 'No',
    ]);

    autoTable(doc, {
      head: [tableColumn],
      body: tableRows,
      startY: 26,
      theme: 'grid',
      styles: { fontSize: 8.5, textColor: [15, 23, 42] },
      headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], fontStyle: 'bold' },
    });
    doc.save(`Product_Catalog_${getTodayGmt6()}.pdf`);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const data = new Uint8Array(event.target?.result as ArrayBuffer);
        const workbook = XLSX.read(data, { type: 'array' });
        const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
        const matrix = XLSX.utils.sheet_to_json(firstSheet, { header: 1 }) as any[][];

        // StyledExcel শিট বা সাধারণ এক্সেল—উভয় থেকেই হেডার রো শনাক্ত করা
        const headerIdx = matrix.findIndex(
          (row) =>
            Array.isArray(row) &&
            row.some((c) => String(c || '').trim().toLowerCase() === 'product code')
        );
        const rows: any[] =
          headerIdx > 0
            ? XLSX.utils.sheet_to_json(firstSheet, { range: headerIdx })
            : XLSX.utils.sheet_to_json(firstSheet);

        const codeRes = await fetch('/api/catalog/products?mode=codes', { cache: 'no-store' });
        if (codeRes.status === 401) {
          window.location.replace('/login');
          return;
        }
        const codeJson = await codeRes.json();
        const dbProducts: { id: string; code: string }[] = codeJson.codes || [];
        const codeMap = new Map(
          dbProducts
            .filter((p) => p.code)
            .map((p) => [String(p.code).trim().toLowerCase(), p.id])
        );

        const parsedData = rows.map((row) => {
          const code = row['Product Code']?.toString().trim() || '';
          const name = row['Product Name']?.toString().trim() || '';
          const type =
            row['Item Type']?.toString().trim().toUpperCase() === 'LPG' ? 'LPG' : 'NFI';
          const unit = row['Unit Type']?.toString().trim() || 'Piece';
          const qty = Math.max(1, parseInt(row['Qty Per Pack'], 10) || 1);
          const openStockRaw = row['Open Stock']?.toString().trim().toLowerCase();
          const isOpenStock =
            openStockRaw === 'yes' || openStockRaw === 'true' || openStockRaw === '1';

          let status: 'NEW' | 'UPDATE' | 'ERROR' = 'NEW';
          let existingId: string | null = null;

          if (!code || !name) {
            status = 'ERROR';
          } else if (codeMap.has(code.toLowerCase())) {
            status = 'UPDATE';
            existingId = codeMap.get(code.toLowerCase()) || null;
          }

          return {
            code,
            name,
            product_type: type,
            unit_type: unit,
            pieces_per_pack: qty,
            status,
            existingId,
            is_open_stock: isOpenStock,
          };
        });

        setPreviewData(parsedData);
        setIsPreviewOpen(true);
      } catch {
        showError('Failed to parse uploaded Excel file.');
      } finally {
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const handleConfirmBulkUpload = async () => {
    const validItems = previewData.filter((d) => d.status !== 'ERROR');
    if (validItems.length === 0) return;

    setIsSubmitting(true);
    try {
      const res = await callApi('bulk_upload', {
        items: validItems.map((item) => ({
          code: item.code,
          name: item.name,
          product_type: item.product_type,
          unit_type: item.unit_type,
          pieces_per_pack: item.pieces_per_pack,
          is_open_stock: item.is_open_stock,
        })),
      });

      setIsPreviewOpen(false);
      showSuccess(res.message || `${validItems.length} products processed successfully!`);
      await fetchData();
    } catch (err: any) {
      showError(err?.message || 'Bulk upload failed.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col h-full bg-slate-50 w-full animate-in fade-in duration-500 relative">
      <header className="flex flex-col md:flex-row h-auto md:h-20 bg-white border-b border-slate-200 md:items-center justify-between px-4 md:px-6 py-4 md:py-0 shrink-0 shadow-xs z-10 gap-3 md:gap-0">
        <div className="flex items-center min-w-0">
          <button
            type="button"
            onClick={() => window.history.back()}
            className="mr-3 md:mr-4 p-2 rounded-full hover:bg-slate-100 text-slate-600 transition-colors shrink-0"
            title="Go Back"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M10 19l-7-7m0 0l7-7m-7 7h18"
              />
            </svg>
          </button>
          <div className="min-w-0">
            <h2 className="text-xl md:text-2xl font-black text-slate-900 leading-tight truncate">
              Product Catalog
            </h2>
            <p className="text-[11px] md:text-xs text-slate-500 font-semibold truncate">
              Manage NFI &amp; LPG inventory definitions and display sequence
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={filteredProducts.length === 0 || exportingExcel}
            className="flex items-center px-3 py-2 bg-emerald-50 border border-emerald-200 text-emerald-700 hover:bg-emerald-100 text-xs font-extrabold rounded-xl transition-all shadow-2xs disabled:opacity-45"
          >
            <Icons.Download />{' '}
            <span className="ml-1">{exportingExcel ? 'Exporting...' : 'Excel Export'}</span>
          </button>
          <button
            type="button"
            onClick={handleExportPDF}
            disabled={filteredProducts.length === 0}
            className="flex items-center px-3 py-2 bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100 text-xs font-extrabold rounded-xl transition-all shadow-2xs disabled:opacity-45"
          >
            <Icons.Download /> <span className="ml-1">PDF</span>
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center px-4 py-2 bg-indigo-600 text-white hover:bg-indigo-700 text-xs font-extrabold rounded-xl transition-all shadow-xs"
          >
            <Icons.Upload /> <span className="ml-1">Bulk Upload</span>
          </button>
          <input
            type="file"
            accept=".xlsx, .xls"
            ref={fileInputRef}
            onChange={handleFileUpload}
            className="hidden"
          />
        </div>
      </header>

      <div className="flex-1 overflow-y-auto p-4 md:p-6 custom-scrollbar">
        {errorMsg && (
          <div className="mb-4 p-3.5 bg-rose-50 text-rose-800 text-xs sm:text-sm font-bold rounded-xl border border-rose-200 flex items-center justify-between gap-2">
            <span>⚠️ {errorMsg}</span>
            <button type="button" onClick={() => setErrorMsg('')} className="font-black">
              ✕
            </button>
          </div>
        )}
        {successMsg && (
          <div className="mb-4 p-3.5 bg-emerald-50 text-emerald-800 text-xs sm:text-sm font-bold rounded-xl border border-emerald-200 flex items-center justify-between gap-2">
            <span>✅ {successMsg}</span>
            <button type="button" onClick={() => setSuccessMsg('')} className="font-black">
              ✕
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 xl:grid-cols-4 gap-6 items-start">
          {/* Add Product Form */}
          <div className="bg-white p-5 md:p-6 rounded-2xl border border-slate-200 shadow-sm xl:col-span-1 h-fit xl:sticky xl:top-0">
            <h3 className="text-base font-black text-slate-900 mb-4 flex items-center">
              <div className="w-8 h-8 rounded-lg flex items-center justify-center mr-3 bg-indigo-50 text-indigo-600 border border-indigo-100">
                <Icons.Plus />
              </div>
              Add Product
            </h3>

            <form onSubmit={handleCreateProduct} className="space-y-4">
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                <label className="block text-[11px] font-extrabold text-slate-600 uppercase mb-2">
                  Item Type
                </label>
                <div className="flex space-x-4">
                  <label className="flex items-center space-x-2 cursor-pointer">
                    <input
                      type="radio"
                      value="NFI"
                      checked={newProdType === 'NFI'}
                      onChange={(e) => setNewProdType(e.target.value)}
                      className="w-4 h-4 accent-indigo-600"
                    />
                    <span className="text-xs font-extrabold text-slate-800">NFI Item</span>
                  </label>
                  <label className="flex items-center space-x-2 cursor-pointer">
                    <input
                      type="radio"
                      value="LPG"
                      checked={newProdType === 'LPG'}
                      onChange={(e) => setNewProdType(e.target.value)}
                      className="w-4 h-4 accent-orange-600"
                    />
                    <span className="text-xs font-extrabold text-slate-800">LPG Item</span>
                  </label>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-extrabold text-slate-500 uppercase mb-1.5">
                  Product Name *
                </label>
                <input
                  type="text"
                  value={newProdName}
                  onChange={(e) => setNewProdName(e.target.value)}
                  required
                  placeholder="e.g. LPG Cylinder 12KG"
                  className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-sm text-slate-900 font-bold outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-extrabold text-slate-500 uppercase mb-1.5">
                  SKU / Code (Unique) *
                </label>
                <input
                  type="text"
                  value={newProdCode}
                  onChange={(e) => setNewProdCode(e.target.value)}
                  required
                  placeholder="e.g. LPG-012"
                  className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-sm text-slate-900 font-bold font-mono outline-none focus:border-indigo-500"
                />
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-[11px] font-extrabold text-slate-500 uppercase mb-1.5">
                    Unit Type
                  </label>
                  <select
                    value={newProdUnit}
                    onChange={(e) => setNewProdUnit(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-sm text-slate-900 font-bold outline-none focus:border-indigo-500"
                  >
                    {STANDARD_UNITS.map((unit) => (
                      <option key={unit} value={unit}>
                        {unit}
                      </option>
                    ))}
                  </select>
                  {newProdUnit === 'Others' && (
                    <input
                      type="text"
                      value={customUnit}
                      onChange={(e) => setCustomUnit(e.target.value)}
                      required
                      placeholder="Custom unit..."
                      className="w-full mt-2 px-3.5 py-2.5 bg-indigo-50 border border-indigo-200 rounded-xl text-sm text-slate-900 font-bold outline-none focus:border-indigo-500"
                    />
                  )}
                </div>

                <div>
                  <label className="block text-[11px] font-extrabold text-slate-500 uppercase mb-1.5">
                    Qty per pack
                  </label>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={1}
                    value={newProdPieces}
                    onChange={(e) =>
                      setNewProdPieces(
                        e.target.value === ''
                          ? ''
                          : Math.max(1, parseInt(e.target.value, 10) || 1)
                      )
                    }
                    onWheel={(e) => e.currentTarget.blur()}
                    onKeyDown={preventArrowStep}
                    required
                    className={`w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-sm text-slate-900 font-bold outline-none focus:border-indigo-500 ${NO_SPINNER_CLS}`}
                  />
                </div>
              </div>

              <div className="p-3 bg-amber-50/50 rounded-xl border border-amber-200 space-y-3">
                <div>
                  <label className="block text-[11px] font-extrabold text-amber-800 uppercase mb-1.5">
                    Visibility Status
                  </label>
                  <select
                    value={newProdStatus}
                    onChange={(e) => setNewProdStatus(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-amber-200 rounded-lg text-xs text-slate-900 font-bold outline-none focus:border-amber-500"
                  >
                    <option value="Active">Active (Visible)</option>
                    <option value="Inactive">Inactive (Hidden)</option>
                  </select>
                  <p className="text-[10px] text-slate-500 mt-1">
                    Inactive items won&apos;t show in distribution menus.
                  </p>
                </div>

                <div className="border-t border-amber-200/60 pt-3">
                  <label className="flex items-start space-x-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newIsOpenStock}
                      onChange={(e) => setNewIsOpenStock(e.target.checked)}
                      className="mt-0.5 w-4 h-4 accent-amber-600 rounded"
                    />
                    <div>
                      <p className="text-xs font-extrabold text-amber-900 uppercase">
                        Allow Open Stock
                      </p>
                      <p className="text-[10px] text-amber-700 leading-tight mt-0.5">
                        If checked, this item can be distributed without requiring warehouse stock
                        (e.g., Vendor Direct / Drop-ship).
                      </p>
                    </div>
                  </label>
                </div>
              </div>

              <button
                type="submit"
                disabled={isCreating}
                className="w-full text-white py-3 rounded-xl text-sm font-black shadow-md hover:shadow-lg transition-all bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50"
              >
                {isCreating ? 'Saving...' : 'Add to Catalog'}
              </button>
            </form>
          </div>

          {/* Product List Table */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm xl:col-span-3 overflow-hidden flex flex-col h-fit">
            <div className="p-4 border-b border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-black text-slate-900 uppercase tracking-wide">
                  Active Products ({filteredProducts.length})
                </h3>
                <p className="text-[11px] text-slate-500 font-semibold">
                  {isFiltering
                    ? 'Clear filters to drag-and-drop reorder catalog sequence'
                    : isReordering
                    ? 'Saving catalog sequence...'
                    : 'Drag ⋮⋮ or use ▲▼ arrows to set global product sequence'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-xl bg-slate-200/70 p-0.5 text-[11px] font-extrabold">
                  {(['ALL', 'NFI', 'LPG'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setTypeFilter(t)}
                      className={`px-3 py-1.5 rounded-lg transition ${
                        typeFilter === t
                          ? 'bg-slate-900 text-white shadow-2xs'
                          : 'text-slate-600 hover:bg-white'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>

                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search name, code, unit..."
                  className="px-3.5 py-2 bg-white border border-slate-300 rounded-xl text-xs font-bold text-slate-900 outline-none focus:border-indigo-500 sm:w-56"
                />
              </div>
            </div>

            <div className="overflow-x-auto w-full custom-scrollbar">
              <table className="w-full text-left min-w-[700px]">
                <thead className="bg-slate-100 border-b border-slate-200">
                  <tr>
                    <th className="p-4 text-[11px] font-black text-slate-600 uppercase w-28 text-center">
                      SL / Order
                    </th>
                    <th className="p-4 text-[11px] font-black text-slate-600 uppercase">
                      Product Details
                    </th>
                    <th className="p-4 text-[11px] font-black text-slate-600 uppercase">
                      Unit &amp; Qty
                    </th>
                    <th className="p-4 text-[11px] font-black text-slate-600 uppercase text-right">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {isLoading ? (
                    <tr>
                      <td colSpan={4} className="p-10 text-center">
                        <Icons.Spinner />
                      </td>
                    </tr>
                  ) : filteredProducts.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="p-10 text-center text-slate-500 font-semibold text-sm">
                        No active products found.
                      </td>
                    </tr>
                  ) : (
                    filteredProducts.map((prod, index) => {
                      const isDragged = draggedIdx === index;
                      const isDragOver = dragOverIdx === index;
                      return (
                        <tr
                          key={prod.id}
                          draggable={!isFiltering}
                          onDragStart={() => !isFiltering && setDraggedIdx(index)}
                          onDragOver={(e) => {
                            if (isFiltering) return;
                            e.preventDefault();
                            setDragOverIdx(index);
                          }}
                          onDrop={() => handleDrop(index)}
                          onDragEnd={() => {
                            setDraggedIdx(null);
                            setDragOverIdx(null);
                          }}
                          className={`transition-all group ${
                            !isFiltering ? 'cursor-grab active:cursor-grabbing' : ''
                          } ${isDragged ? 'opacity-40 bg-indigo-50' : 'hover:bg-slate-50'} ${
                            isDragOver ? 'border-t-2 border-indigo-600 bg-indigo-50/40' : ''
                          }`}
                        >
                          <td className="p-4 text-center">
                            <div className="flex items-center justify-center gap-1.5">
                              {!isFiltering && (
                                <span className="text-slate-300 group-hover:text-indigo-500 select-none">
                                  ⋮⋮
                                </span>
                              )}
                              <span className="text-xs font-black text-slate-600 bg-slate-100 border border-slate-200 px-2 py-1 rounded-md min-w-[28px]">
                                {index + 1}
                              </span>
                              {!isFiltering && (
                                <div className="flex flex-col">
                                  <button
                                    type="button"
                                    disabled={index === 0 || isReordering}
                                    onClick={() => handleMoveItem(index, 'up')}
                                    className="text-[9px] leading-none px-1 py-0.5 text-slate-400 hover:text-indigo-700 disabled:opacity-25"
                                    title="Move Up"
                                  >
                                    ▲
                                  </button>
                                  <button
                                    type="button"
                                    disabled={index === products.length - 1 || isReordering}
                                    onClick={() => handleMoveItem(index, 'down')}
                                    className="text-[9px] leading-none px-1 py-0.5 text-slate-400 hover:text-indigo-700 disabled:opacity-25"
                                    title="Move Down"
                                  >
                                    ▼
                                  </button>
                                </div>
                              )}
                            </div>
                          </td>
                          <td className="p-4">
                            <div className="flex items-start space-x-3">
                              <span
                                className={`px-2 py-0.5 mt-0.5 text-[9px] font-black uppercase rounded border shrink-0 ${
                                  prod.product_type === 'LPG'
                                    ? 'bg-orange-50 text-orange-700 border-orange-200'
                                    : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                }`}
                              >
                                {prod.product_type || 'NFI'}
                              </span>
                              <div>
                                <div className="flex flex-wrap items-center gap-2">
                                  <p className="font-extrabold text-slate-900 text-sm leading-tight">
                                    {prod.name}
                                  </p>
                                  {prod.is_open_stock && (
                                    <span className="px-1.5 py-0.5 text-[8.5px] bg-amber-100 text-amber-800 border border-amber-200 rounded font-black uppercase">
                                      Open Stock
                                    </span>
                                  )}
                                </div>
                                <p className="text-[11px] text-slate-500 font-mono mt-1">
                                  Code: {prod.code}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="p-4">
                            <p className="text-sm font-bold text-slate-800">{prod.unit_type}</p>
                            <p className="text-[10px] text-slate-500 uppercase font-bold mt-0.5">
                              {prod.pieces_per_pack} per pack
                            </p>
                          </td>
                          <td className="p-4 text-right">
                            <div className="flex justify-end space-x-1.5">
                              <button
                                type="button"
                                onClick={() => handleEditClick(prod)}
                                className="p-2 text-indigo-500 hover:text-indigo-700 hover:bg-indigo-50 rounded-lg transition-colors"
                                title="Edit Product"
                              >
                                <Icons.Edit />
                              </button>
                              <button
                                type="button"
                                onClick={() => initiateDelete(prod)}
                                className="p-2 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition-colors"
                                title="Delete Product"
                              >
                                <Icons.Trash />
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
          </div>
        </div>
      </div>

      {/* Edit Modal */}
      {editModalOpen && editingProduct && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4"
          onClick={() => !isSubmitting && setEditModalOpen(false)}
        >
          <div
            className="bg-white w-full max-w-lg rounded-2xl shadow-2xl p-6 animate-in zoom-in-95"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-between items-center mb-5 border-b border-slate-100 pb-4">
              <h4 className="font-black text-lg text-slate-900 flex items-center">
                <span className="w-8 h-8 bg-amber-100 text-amber-600 rounded-lg flex items-center justify-center mr-3 text-sm">
                  <Icons.Edit />
                </span>
                Edit Product
              </h4>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => setEditModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 bg-slate-50 hover:bg-slate-100 p-2 rounded-lg transition-colors"
              >
                <Icons.Close />
              </button>
            </div>

            <form
              onSubmit={submitEditProduct}
              className="space-y-4 max-h-[70vh] overflow-y-auto custom-scrollbar pr-1"
            >
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                <label className="block text-[11px] font-extrabold text-slate-600 uppercase mb-2">
                  Item Type
                </label>
                <div className="flex space-x-4">
                  <label className="flex items-center space-x-2 cursor-pointer">
                    <input
                      type="radio"
                      value="NFI"
                      checked={editType === 'NFI'}
                      onChange={(e) => setEditType(e.target.value)}
                      className="w-4 h-4 accent-indigo-600"
                    />
                    <span className="text-xs font-extrabold text-slate-800">NFI Item</span>
                  </label>
                  <label className="flex items-center space-x-2 cursor-pointer">
                    <input
                      type="radio"
                      value="LPG"
                      checked={editType === 'LPG'}
                      onChange={(e) => setEditType(e.target.value)}
                      className="w-4 h-4 accent-orange-600"
                    />
                    <span className="text-xs font-extrabold text-slate-800">LPG Item</span>
                  </label>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-extrabold text-slate-500 uppercase mb-1.5">
                  Product Name *
                </label>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  required
                  className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-sm text-slate-900 font-bold outline-none focus:border-amber-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-extrabold text-slate-500 uppercase mb-1.5 flex justify-between">
                  <span>SKU / Code</span>
                  <span className="text-rose-500 font-semibold normal-case">
                    Code modification restricted
                  </span>
                </label>
                <input
                  type="text"
                  value={editingProduct.code}
                  disabled
                  className="w-full px-3.5 py-2.5 bg-slate-100 border border-slate-200 rounded-xl text-sm text-slate-500 font-bold font-mono cursor-not-allowed"
                />
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-[11px] font-extrabold text-slate-500 uppercase mb-1.5">
                    Unit Type
                  </label>
                  <select
                    value={editUnit}
                    onChange={(e) => setEditUnit(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-sm text-slate-900 font-bold outline-none focus:border-amber-500"
                  >
                    {STANDARD_UNITS.map((unit) => (
                      <option key={unit} value={unit}>
                        {unit}
                      </option>
                    ))}
                  </select>
                  {editUnit === 'Others' && (
                    <input
                      type="text"
                      value={editCustomUnit}
                      onChange={(e) => setEditCustomUnit(e.target.value)}
                      required
                      placeholder="Custom unit..."
                      className="w-full mt-2 px-3.5 py-2.5 bg-amber-50 border border-amber-200 rounded-xl text-sm text-slate-900 font-bold outline-none focus:border-amber-500"
                    />
                  )}
                </div>

                <div>
                  <label className="block text-[11px] font-extrabold text-slate-500 uppercase mb-1.5">
                    Qty per pack
                  </label>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={1}
                    value={editPieces}
                    onChange={(e) =>
                      setEditPieces(
                        e.target.value === ''
                          ? ''
                          : Math.max(1, parseInt(e.target.value, 10) || 1)
                      )
                    }
                    onWheel={(e) => e.currentTarget.blur()}
                    onKeyDown={preventArrowStep}
                    required
                    className={`w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-sm text-slate-900 font-bold outline-none focus:border-amber-500 ${NO_SPINNER_CLS}`}
                  />
                </div>
              </div>

              <div className="p-3 bg-amber-50/50 rounded-xl border border-amber-200 space-y-3">
                <div>
                  <label className="block text-[11px] font-extrabold text-amber-800 uppercase mb-1.5">
                    Visibility Status
                  </label>
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-amber-200 rounded-lg text-xs text-slate-900 font-bold outline-none focus:border-amber-500"
                  >
                    <option value="Active">Active (Visible)</option>
                    <option value="Inactive">Inactive (Hidden)</option>
                  </select>
                </div>

                <div className="border-t border-amber-200/60 pt-3">
                  <label className="flex items-start space-x-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editIsOpenStock}
                      onChange={(e) => setEditIsOpenStock(e.target.checked)}
                      className="mt-0.5 w-4 h-4 accent-amber-600 rounded"
                    />
                    <div>
                      <p className="text-xs font-extrabold text-amber-900 uppercase">
                        Allow Open Stock
                      </p>
                      <p className="text-[10px] text-amber-700 leading-tight mt-0.5">
                        If checked, this item can be distributed without requiring warehouse stock
                        (e.g., Vendor Direct).
                      </p>
                    </div>
                  </label>
                </div>
              </div>

              <div className="flex space-x-3 pt-3">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => setEditModalOpen(false)}
                  className="flex-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold py-3 rounded-xl text-sm transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="flex-1 bg-amber-500 hover:bg-amber-600 text-white font-black py-3 rounded-xl text-sm shadow-md transition-colors disabled:opacity-50"
                >
                  {isSubmitting ? 'Saving...' : 'Update Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 2-Step Delete Modal */}
      {deleteModalOpen && productToDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4"
          onClick={() => !isSubmitting && setDeleteModalOpen(false)}
        >
          <div
            className="bg-white w-full max-w-md rounded-2xl shadow-2xl p-6 text-center animate-in zoom-in-95"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-16 h-16 bg-rose-100 text-rose-600 rounded-full flex items-center justify-center mx-auto mb-4 text-3xl">
              ⚠️
            </div>

            {deleteStep === 1 ? (
              <>
                <h4 className="font-black text-xl mb-2 text-slate-900">Delete Product?</h4>
                <p className="text-xs sm:text-sm text-slate-500 mb-6 leading-relaxed">
                  You are about to delete <strong>{productToDelete.name}</strong>. It will be hidden
                  from the system but kept in audit history.
                </p>
                <button
                  type="button"
                  onClick={() => setDeleteStep(2)}
                  className="w-full bg-rose-500 hover:bg-rose-600 text-white font-black py-3 rounded-xl mb-2.5 text-sm shadow-md transition-colors"
                >
                  Proceed to Delete
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteModalOpen(false)}
                  className="w-full bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold py-2.5 rounded-xl text-xs transition-colors"
                >
                  Cancel
                </button>
              </>
            ) : (
              <>
                <h4 className="font-black text-xl mb-2 text-rose-600">Final Confirmation</h4>
                <p className="text-xs sm:text-sm text-slate-600 mb-6 bg-rose-50 p-3 rounded-xl border border-rose-100">
                  Click below to permanently soft-delete <strong>{productToDelete.name}</strong>.
                </p>
                <button
                  type="button"
                  onClick={confirmDelete}
                  disabled={isSubmitting}
                  className="w-full bg-rose-600 hover:bg-rose-700 text-white font-black py-3 rounded-xl mb-2.5 text-sm shadow-md transition-colors disabled:opacity-50"
                >
                  {isSubmitting ? 'Deleting...' : 'Confirm Deletion'}
                </button>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => setDeleteModalOpen(false)}
                  className="w-full bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold py-2.5 rounded-xl text-xs transition-colors"
                >
                  Cancel
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* Bulk Upload Preview Modal */}
      {isPreviewOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4"
          onClick={() => !isSubmitting && setIsPreviewOpen(false)}
        >
          <div
            className="bg-white w-full max-w-4xl rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh] animate-in zoom-in-95"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 border-b border-slate-200 bg-slate-50 flex justify-between items-center shrink-0">
              <div>
                <h3 className="font-black text-lg text-slate-900">Bulk Upload Preview</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Review your Excel data before saving via secure API
                </p>
              </div>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => setIsPreviewOpen(false)}
                className="bg-white border border-slate-200 p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <Icons.Close />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-0 custom-scrollbar">
              <table className="w-full text-left text-sm border-collapse">
                <thead className="bg-slate-100 border-b border-slate-200 sticky top-0">
                  <tr>
                    <th className="p-3 text-xs font-black text-slate-600 uppercase">Status</th>
                    <th className="p-3 text-xs font-black text-slate-600 uppercase">Product Code</th>
                    <th className="p-3 text-xs font-black text-slate-600 uppercase">Product Name</th>
                    <th className="p-3 text-xs font-black text-slate-600 uppercase">Type</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {previewData.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="p-6 text-center text-slate-500">
                        No valid data found in Excel.
                      </td>
                    </tr>
                  ) : (
                    previewData.map((item, idx) => (
                      <tr
                        key={idx}
                        className={
                          item.status === 'ERROR'
                            ? 'bg-rose-50/50'
                            : item.status === 'UPDATE'
                            ? 'bg-amber-50/30'
                            : ''
                        }
                      >
                        <td className="p-3">
                          {item.status === 'NEW' && (
                            <span className="text-[10px] font-black bg-emerald-100 text-emerald-700 px-2 py-1 rounded border border-emerald-200">
                              NEW
                            </span>
                          )}
                          {item.status === 'UPDATE' && (
                            <span className="text-[10px] font-black bg-amber-100 text-amber-700 px-2 py-1 rounded border border-amber-200">
                              UPDATE
                            </span>
                          )}
                          {item.status === 'ERROR' && (
                            <span className="text-[10px] font-black bg-rose-100 text-rose-700 px-2 py-1 rounded border border-rose-200">
                              INVALID
                            </span>
                          )}
                        </td>
                        <td className="p-3 font-mono text-xs font-bold text-slate-700">
                          {item.code || 'N/A'}
                        </td>
                        <td className="p-3 font-bold text-slate-900 text-xs">
                          {item.name || 'Missing Name'}
                          {item.is_open_stock && (
                            <span className="ml-2 px-1.5 py-0.5 text-[8px] bg-amber-100 text-amber-800 border border-amber-200 rounded font-black uppercase">
                              Open Stock
                            </span>
                          )}
                        </td>
                        <td className="p-3 text-xs font-bold text-slate-600">{item.product_type}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="p-5 border-t border-slate-200 bg-slate-50 shrink-0 flex justify-between items-center">
              <p className="text-xs font-bold text-slate-500">
                Valid Items:{' '}
                <span className="text-indigo-600 font-black">
                  {previewData.filter((d) => d.status !== 'ERROR').length}
                </span>
              </p>
              <button
                type="button"
                onClick={handleConfirmBulkUpload}
                disabled={
                  isSubmitting || previewData.filter((d) => d.status !== 'ERROR').length === 0
                }
                className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-black rounded-xl shadow-md transition-all disabled:opacity-50 flex items-center"
              >
                {isSubmitting ? (
                  <>
                    <Icons.Spinner /> <span className="ml-2">Saving...</span>
                  </>
                ) : (
                  'Confirm & Save'
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}