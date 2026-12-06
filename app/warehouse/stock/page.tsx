'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Icons } from '../../components/Icons';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  StyledExcelColumn,
  exportStyledExcelWorkbook,
} from '@/lib/styledExcel';

interface WarehouseLite {
  id: string;
  name: string;
  code: string | null;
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

export default function CurrentStockPage() {
  const [inventory, setInventory] = useState<StockRow[]>([]);
  const [warehouses, setWarehouses] = useState<WarehouseLite[]>([]);
  const [todayGmt6, setTodayGmt6] = useState<string>('');
  const [noWhAssigned, setNoWhAssigned] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [exportingExcel, setExportingExcel] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');

  // Interactive Filters
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedWh, setSelectedWh] = useState<string>('');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | 'LPG' | 'NFI'>('ALL');
  const [lowStockOnly, setLowStockOnly] = useState<boolean>(false);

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
      setInventory(data.inventory || []);
      setNoWhAssigned(Boolean(data.no_wh_assigned));
      if (data.today_gmt6) setTodayGmt6(data.today_gmt6);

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

  useEffect(() => {
    fetchStockData();
  }, [fetchStockData]);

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

  const handleExportExcel = async () => {
    if (filteredInventory.length === 0) return;
    setExportingExcel(true);
    try {
      const cols: StyledExcelColumn[] = [
        { key: 'sl', header: 'SL', width: 7, align: 'center' },
        { key: 'warehouse', header: 'Warehouse', width: 28, align: 'left' },
        { key: 'wh_code', header: 'WH Code', width: 12, align: 'center' },
        { key: 'prod_code', header: 'Product Code', width: 15, align: 'center' },
        { key: 'prod_name', header: 'Product Name', width: 34, align: 'left' },
        { key: 'category', header: 'Category', width: 12, align: 'center' },
        { key: 'quantity', header: 'Available Stock', width: 16, align: 'right', numFmt: '#,##0' },
        { key: 'unit', header: 'Unit', width: 10, align: 'center' },
        { key: 'status', header: 'Stock Status', width: 14, align: 'center' },
        { key: 'updated', header: 'Last Updated (GMT+6)', width: 22, align: 'center' },
      ];

      const firstDataRow = 5;
      const rows = filteredInventory.map((item, idx) => ({
        sl: idx + 1,
        warehouse: item.warehouses?.name || 'Unknown',
        wh_code: item.warehouses?.code || '-',
        prod_code: item.products?.code || '-',
        prod_name: item.products?.name || 'Unknown',
        category: item.products?.product_type || '-',
        quantity: item.quantity,
        unit: item.products?.unit_type || 'pcs',
        status: item.quantity < 10 ? 'LOW STOCK' : 'OK',
        updated: formatGmt6DateTime(item.last_updated),
      }));
      const lastDataRow = firstDataRow + rows.length - 1;

      await exportStyledExcelWorkbook(
        `Current_Stock_Report_${todayGmt6 || new Date().toISOString().slice(0, 10)}.xlsx`,
        [
          {
            sheetName: 'Current Stock',
            title: `Warehouse Current Stock Overview — ${selectedWhLabel}`,
            subtitle: `Category: ${categoryFilter}  |  Filter: ${
              lowStockOnly ? 'Low Stock Only (<10)' : 'All Available Stock'
            }  |  Generated: ${getGmt6NowString()}`,
            columns: cols,
            rows,
            totalsRow: {
              sl: '',
              warehouse: 'GRAND TOTAL',
              wh_code: '',
              prod_code: '',
              prod_name: `${rows.length} Item(s)`,
              category: '',
              quantity: { formula: `SUM(G${firstDataRow}:G${lastDataRow})` },
              unit: '',
              status: lowStockCount > 0 ? `${lowStockCount} Low` : 'Healthy',
              updated: '',
            },
          },
        ]
      );
    } finally {
      setExportingExcel(false);
    }
  };

  const handleExportPDF = () => {
    if (filteredInventory.length === 0) return;
    const doc = new jsPDF('landscape');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(15, 23, 42);
    doc.text(`Warehouse Current Stock Report — ${selectedWhLabel}`, 14, 15);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Category: ${categoryFilter} | Items: ${totalUniqueItems} | Total Units: ${totalUnits.toLocaleString()} | Generated: ${getGmt6NowString()}`,
      14,
      21
    );

    const tableRows = filteredInventory.map((item, idx) => [
      idx + 1,
      `${item.warehouses?.name || 'Unknown'}${
        item.warehouses?.code ? ` [${item.warehouses.code}]` : ''
      }`,
      item.products?.code || '-',
      item.products?.name || 'Unknown',
      item.products?.product_type || '-',
      `${item.quantity.toLocaleString()} ${item.products?.unit_type || ''}`,
      item.quantity < 10 ? 'LOW STOCK' : 'OK',
      formatGmt6DateTime(item.last_updated),
    ]);

    autoTable(doc, {
      head: [
        [
          'SL',
          'Warehouse',
          'Code',
          'Product Name',
          'Category',
          'Available Stock',
          'Status',
          'Last Updated (GMT+6)',
        ],
      ],
      body: tableRows,
      startY: 26,
      theme: 'grid',
      styles: { fontSize: 7.5, cellPadding: 2.5, overflow: 'linebreak', textColor: [15, 23, 42] },
      headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: {
        0: { halign: 'center', cellWidth: 12 },
        5: { halign: 'right', fontStyle: 'bold', textColor: [5, 150, 105] },
      },
    });

    doc.save(`Current_Stock_Report_${todayGmt6 || new Date().toISOString().slice(0, 10)}.pdf`);
  };

  return (
    <div className="flex flex-col h-full bg-slate-100/80 w-full animate-in fade-in duration-500 relative">
      {/* Sporty Dark Gradient Header */}
      <header className="bg-gradient-to-r from-slate-950 via-indigo-950 to-slate-900 text-white border-b border-indigo-900/50 px-4 md:px-6 py-3.5 shrink-0 shadow-md z-10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => window.history.back()}
              className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors shrink-0 cursor-pointer"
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
              <h2 className="text-base sm:text-xl font-black tracking-tight truncate">
                Current Stock Overview
              </h2>
              <p className="text-[11px] text-indigo-200/85 font-semibold hidden sm:block truncate">
                Real-time inventory balances ordered by product catalog sequence
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={fetchStockData}
            disabled={isLoading}
            className="text-xs font-extrabold px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/15 transition disabled:opacity-50 shrink-0 cursor-pointer"
          >
            {isLoading ? 'Refreshing...' : '↻ Refresh'}
          </button>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto p-3.5 sm:p-5 md:p-6 flex flex-col space-y-5 custom-scrollbar">
        {errorMsg && (
          <div className="px-4 py-3 rounded-xl bg-rose-50 border border-rose-300 text-rose-900 text-xs sm:text-sm font-bold flex items-center justify-between gap-2 shadow-xs">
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
            {/* Sporty KPI Summary Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div className="bg-white rounded-2xl border border-slate-200 border-t-4 border-t-indigo-600 p-4 shadow-xs">
                <p className="text-[10px] font-extrabold text-slate-500 uppercase tracking-wider">
                  Total Stock Lines
                </p>
                <p className="text-2xl sm:text-3xl font-black text-indigo-700 mt-1 tabular-nums">
                  {totalUniqueItems.toLocaleString()}
                </p>
              </div>
              <div className="bg-white rounded-2xl border border-emerald-200 border-t-4 border-t-emerald-500 p-4 shadow-xs">
                <p className="text-[10px] font-extrabold text-emerald-700 uppercase tracking-wider">
                  Total Available Units
                </p>
                <p className="text-2xl sm:text-3xl font-black text-emerald-600 mt-1 tabular-nums">
                  {totalUnits.toLocaleString()}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLowStockOnly((v) => !v)}
                className={`rounded-2xl border-2 border-t-4 p-4 text-left shadow-xs transition cursor-pointer ${
                  lowStockOnly
                    ? 'bg-rose-600 text-white border-rose-700 border-t-rose-900'
                    : lowStockCount > 0
                    ? 'bg-rose-50/80 border-rose-200 border-t-rose-500 hover:border-rose-400'
                    : 'bg-white border-slate-200 border-t-slate-400'
                }`}
              >
                <p
                  className={`text-[10px] font-extrabold uppercase tracking-wider ${
                    lowStockOnly ? 'text-rose-100' : 'text-rose-600'
                  }`}
                >
                  Low Stock (&lt; 10) {lowStockOnly ? '• Active' : ''}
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
              <div className="bg-gradient-to-br from-slate-900 to-indigo-950 text-white rounded-2xl border border-indigo-800 p-4 shadow-sm">
                <p className="text-[10px] font-extrabold text-indigo-300 uppercase tracking-wider">
                  Assigned Warehouses
                </p>
                <p className="text-2xl sm:text-3xl font-black text-cyan-300 mt-1 tabular-nums">
                  {warehouses.length}
                </p>
              </div>
            </div>

            {/* Filters & Export Toolbar */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-4 flex flex-col xl:flex-row gap-3 justify-between items-stretch xl:items-center shrink-0">
              <div className="flex flex-col sm:flex-row flex-wrap gap-2.5 flex-1">
                <div className="relative flex-1 min-w-[200px]">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                    <Icons.Search />
                  </div>
                  <input
                    type="text"
                    placeholder="Search Product, Code, Warehouse..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900 outline-none focus:border-indigo-500 focus:bg-white transition-colors"
                  />
                </div>

                <select
                  value={selectedWh}
                  onChange={(e) => setSelectedWh(e.target.value)}
                  className="sm:w-56 px-3.5 py-2.5 bg-indigo-50/40 border-2 border-indigo-200 rounded-xl text-xs font-extrabold text-slate-900 outline-none focus:border-indigo-600 cursor-pointer"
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

                <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200 text-xs">
                  {(['ALL', 'LPG', 'NFI'] as const).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategoryFilter(cat)}
                      className={`px-3 py-1.5 rounded-lg font-extrabold transition cursor-pointer ${
                        categoryFilter === cat
                          ? cat === 'LPG'
                            ? 'bg-orange-600 text-white shadow-xs'
                            : cat === 'NFI'
                            ? 'bg-emerald-600 text-white shadow-xs'
                            : 'bg-slate-900 text-white shadow-xs'
                          : 'text-slate-700 hover:bg-white'
                      }`}
                    >
                      {cat === 'ALL' ? 'All' : cat}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleExportExcel}
                  disabled={filteredInventory.length === 0 || exportingExcel}
                  className="flex-1 sm:flex-none flex justify-center items-center px-4 py-2.5 bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-extrabold rounded-xl hover:bg-emerald-100 transition-colors shadow-2xs disabled:opacity-40 whitespace-nowrap cursor-pointer"
                >
                  <Icons.Download />{' '}
                  <span className="ml-1.5">{exportingExcel ? 'Exporting...' : 'Excel'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportPDF}
                  disabled={filteredInventory.length === 0}
                  className="flex-1 sm:flex-none flex justify-center items-center px-4 py-2.5 bg-rose-50 text-rose-700 border border-rose-200 text-xs font-extrabold rounded-xl hover:bg-rose-100 transition-colors shadow-2xs disabled:opacity-40 whitespace-nowrap cursor-pointer"
                >
                  <Icons.Download /> <span className="ml-1.5">PDF</span>
                </button>
              </div>
            </div>

            {/* Stock Data Table */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm flex flex-col flex-1 overflow-hidden min-h-[460px]">
              <div className="overflow-x-auto w-full flex-1 custom-scrollbar">
                <table className="w-full text-left border-collapse table-auto min-w-[820px]">
                  <thead className="bg-slate-100 border-b border-slate-200 sticky top-0 z-10">
                    <tr>
                      <th className="px-4 py-3.5 text-[11px] font-black text-slate-600 uppercase text-center w-12">
                        SL
                      </th>
                      <th className="px-4 py-3.5 text-[11px] font-black text-slate-600 uppercase tracking-wider">
                        Product Name &amp; Code
                      </th>
                      <th className="px-4 py-3.5 text-[11px] font-black text-slate-600 uppercase tracking-wider">
                        Category
                      </th>
                      <th className="px-4 py-3.5 text-[11px] font-black text-slate-600 uppercase tracking-wider">
                        Warehouse Location
                      </th>
                      <th className="px-4 py-3.5 text-[11px] font-black text-slate-600 uppercase tracking-wider">
                        Last Updated (GMT+6)
                      </th>
                      <th className="px-5 py-3.5 text-[11px] font-black text-slate-600 uppercase tracking-wider text-right">
                        Available Stock
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {isLoading ? (
                      <tr>
                        <td colSpan={6} className="p-10 text-center">
                          <Icons.Spinner />
                        </td>
                      </tr>
                    ) : filteredInventory.length === 0 ? (
                      <tr>
                        <td
                          colSpan={6}
                          className="p-10 text-center text-sm text-slate-500 font-semibold"
                        >
                          No stock available matching your current filters.
                        </td>
                      </tr>
                    ) : (
                      filteredInventory.map((item, idx) => {
                        const isLpg = String(item.products?.product_type || '')
                          .toUpperCase()
                          .includes('LPG');
                        const isLow = item.quantity < 10;

                        return (
                          <tr
                            key={item.id}
                            className={`transition-colors group ${
                              isLow
                                ? 'bg-rose-50/30 hover:bg-rose-50/60'
                                : 'hover:bg-indigo-50/30'
                            }`}
                          >
                            <td className="px-4 py-3.5 text-center text-xs font-black text-slate-400">
                              {idx + 1}
                            </td>

                            <td className="px-4 py-3.5 align-middle">
                              <p className="font-extrabold text-slate-900 text-sm group-hover:text-indigo-700 transition-colors">
                                {item.products?.name || 'Unknown'}
                              </p>
                              <p className="text-[10px] text-slate-500 font-mono mt-0.5">
                                Code:{' '}
                                <span className="font-bold text-slate-700">
                                  {item.products?.code || 'N/A'}
                                </span>
                              </p>
                            </td>

                            <td className="px-4 py-3.5 align-middle">
                              <span
                                className={`text-[9px] font-extrabold px-2.5 py-1 rounded-full border uppercase ${
                                  isLpg
                                    ? 'bg-orange-50 text-orange-700 border-orange-200'
                                    : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                }`}
                              >
                                {item.products?.product_type || 'N/A'}
                              </span>
                            </td>

                            <td className="px-4 py-3.5 align-middle">
                              <div className="flex items-center space-x-2">
                                <span className="text-lg opacity-60">🏢</span>
                                <div>
                                  <p className="font-bold text-slate-800 text-sm">
                                    {item.warehouses?.name || 'Unknown'}
                                  </p>
                                  <p className="text-[10px] text-slate-400 font-mono font-bold uppercase">
                                    {item.warehouses?.code || '-'}
                                  </p>
                                </div>
                              </div>
                            </td>

                            <td className="px-4 py-3.5 align-middle text-xs font-semibold text-slate-500 whitespace-nowrap">
                              {formatGmt6DateTime(item.last_updated)}
                            </td>

                            <td className="px-5 py-3.5 text-right align-middle">
                              <div className="flex flex-col items-end justify-center">
                                <div className="flex items-baseline space-x-1.5">
                                  <span
                                    className={`font-black text-2xl tabular-nums ${
                                      isLow ? 'text-rose-600' : 'text-emerald-600'
                                    }`}
                                  >
                                    {item.quantity.toLocaleString()}
                                  </span>
                                  <span className="text-[10px] font-bold text-slate-500 uppercase">
                                    {item.products?.unit_type || 'pcs'}
                                  </span>
                                </div>
                                {isLow && (
                                  <span className="text-[9px] font-black bg-rose-100 text-rose-700 px-1.5 py-0.5 rounded border border-rose-200 mt-1 inline-block uppercase animate-pulse">
                                    Low Stock
                                  </span>
                                )}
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
          </>
        )}
      </div>
    </div>
  );
}