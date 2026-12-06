'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  FileSpreadsheet,
  FileText,
  Loader2,
  RefreshCw,
  Scale,
  Search,
  XCircle,
} from 'lucide-react';

interface WarehouseOption {
  id: string;
  name: string;
  code: string | null;
}

interface ReconciliationRow {
  wh_id: string;
  wh_name: string;
  donor_code: string;
  product_id: string;
  product_name: string;
  product_code: string;
  product_type: string;
  unit: string;
  our_stock: number;
  donor_stock: number | null;
  difference: number;
  status: 'MATCHED' | 'MISMATCH' | 'MISSING_IN_CUBOID' | string;
  fetch_date: string | null;
}

function formatDisplayDate(dateStr: string): string {
  if (!dateStr) return '';
  const clean = String(dateStr).split('T')[0];
  const [y, m, d] = clean.split('-');
  return y && m && d ? `${d}.${m}.${y}` : clean;
}

function formatGmt6DateTime(iso?: string | null): string {
  if (!iso) return 'N/A';
  const dt = new Date(iso);
  if (isNaN(dt.getTime())) return 'N/A';
  return (
    dt.toLocaleString('en-GB', {
      timeZone: 'Asia/Dhaka',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }) + ' (GMT+6)'
  );
}

function getGmt6NowDisplay(): string {
  return formatGmt6DateTime(new Date().toISOString());
}

export default function ReconciliationPage() {
  const [warehouses, setWarehouses] = useState<WarehouseOption[]>([]);
  const [recentDates, setRecentDates] = useState<string[]>([]);

  // Main Filters
  const [selectedWh, setSelectedWh] = useState('ALL_SUM');
  const [filterDate, setFilterDate] = useState('');

  // Table Filters
  const [selectedProducts, setSelectedProducts] = useState<string[]>([]);
  const [isProductDropdownOpen, setIsProductDropdownOpen] = useState(false);
  const productDropdownRef = useRef<HTMLDivElement>(null);

  const [filterSearch, setFilterSearch] = useState('');
  const [filterProductCode, setFilterProductCode] = useState('');
  const [filterDifference, setFilterDifference] = useState('');
  const [filterStatus, setFilterStatus] = useState('ALL');

  const [reconciliationData, setReconciliationData] = useState<ReconciliationRow[]>([]);
  const [summary, setSummary] = useState({ total: 0, matched: 0, mismatched: 0, missing: 0 });
  const [isLoading, setIsLoading] = useState(true);
  const [isExportingExcel, setIsExportingExcel] = useState(false);
  const [msg, setMsg] = useState<{ text: string; type: 'success' | 'error' | '' }>({
    text: '',
    type: '',
  });

  const showMessage = (text: string, type: 'success' | 'error' = 'success') => {
    setMsg({ text, type });
    setTimeout(() => setMsg({ text: '', type: '' }), 4500);
  };

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (productDropdownRef.current && !productDropdownRef.current.contains(event.target as Node)) {
        setIsProductDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const loadReconciliationData = useCallback(async (targetWhId: string, targetDate: string) => {
    if (!targetWhId || !targetDate) return;
    setIsLoading(true);
    try {
      const params = new URLSearchParams({
        mode: 'reconciliation_data',
        whId: targetWhId,
        date: targetDate,
      });
      const res = await fetch(`/api/automation/stock-analytics?${params.toString()}`, {
        cache: 'no-store',
      });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to compute stock reconciliation.');

      const rows: ReconciliationRow[] = data.rows || [];
      setReconciliationData(rows);
      setSummary(data.summary || { total: 0, matched: 0, mismatched: 0, missing: 0 });
      setSelectedProducts([]);

      if (rows.length === 0) {
        showMessage(`No internal stock records found for ${formatDisplayDate(targetDate)}.`, 'error');
      }
    } catch (err: any) {
      showMessage(err?.message || 'Error loading reconciliation data.', 'error');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const init = async () => {
      setIsLoading(true);
      try {
        const res = await fetch('/api/automation/stock-analytics?mode=reconciliation_meta', {
          cache: 'no-store',
        });
        if (res.status === 401) {
          window.location.replace('/login');
          return;
        }
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to load reconciliation setup.');

        const whs: WarehouseOption[] = data.warehouses || [];
        const dates: string[] = data.recent_dates || [];
        const initialDate = dates[0] || data.today_gmt6 || '';

        setWarehouses(whs);
        setRecentDates(dates);
        setFilterDate(initialDate);

        if (initialDate && whs.length > 0) {
          await loadReconciliationData('ALL_SUM', initialDate);
        } else {
          setIsLoading(false);
        }
      } catch (err: any) {
        showMessage(err?.message || 'Unable to load initial data.', 'error');
        setIsLoading(false);
      }
    };
    init();
  }, [loadReconciliationData]);

  const uniqueProductNames = useMemo(
    () => Array.from(new Set(reconciliationData.map((item) => item.product_name))).sort(),
    [reconciliationData]
  );

  const handleApplyFilters = () => {
    if (!selectedWh || !filterDate) {
      showMessage('Please select a warehouse and closing date.', 'error');
      return;
    }
    loadReconciliationData(selectedWh, filterDate);
  };

  const handleQuickDateClick = (dateStr: string) => {
    setFilterDate(dateStr);
    loadReconciliationData(selectedWh, dateStr);
  };

  const handleProductSelect = (productName: string) => {
    setSelectedProducts((prev) =>
      prev.includes(productName)
        ? prev.filter((p) => p !== productName)
        : [...prev, productName]
    );
  };

  const handleSelectAllProducts = () => {
    if (selectedProducts.length === uniqueProductNames.length) {
      setSelectedProducts([]);
    } else {
      setSelectedProducts([...uniqueProductNames]);
    }
  };

  const clearTableFilters = () => {
    setSelectedProducts([]);
    setFilterSearch('');
    setFilterProductCode('');
    setFilterDifference('');
    setFilterStatus('ALL');
  };

  const hasActiveFilters =
    selectedProducts.length > 0 ||
    filterSearch.trim() !== '' ||
    filterProductCode.trim() !== '' ||
    filterDifference.trim() !== '' ||
    filterStatus !== 'ALL';

  const filteredData = useMemo(() => {
    const q = filterSearch.trim().toLowerCase();
    const codeQueries = filterProductCode
      .toLowerCase()
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    return reconciliationData.filter((item) => {
      const matchStatus = filterStatus === 'ALL' ? true : item.status === filterStatus;
      const matchName =
        selectedProducts.length === 0 || selectedProducts.includes(item.product_name);
      const matchSearch =
        !q ||
        item.product_name.toLowerCase().includes(q) ||
        item.wh_name.toLowerCase().includes(q) ||
        item.donor_code.toLowerCase().includes(q);
      const matchCode =
        codeQueries.length === 0 ||
        codeQueries.some((c) => item.product_code.toLowerCase().includes(c));
      const matchDiff =
        filterDifference.trim() === '' ||
        item.difference.toString().includes(filterDifference.trim());

      return matchStatus && matchName && matchSearch && matchCode && matchDiff;
    });
  }, [
    reconciliationData,
    filterStatus,
    selectedProducts,
    filterSearch,
    filterProductCode,
    filterDifference,
  ]);

  const handleExportExcel = async () => {
    if (filteredData.length === 0) return;
    setIsExportingExcel(true);
    try {
      const cols: StyledExcelColumn[] = [
        { key: 'sl', header: 'SL', width: 7, align: 'center' },
        { key: 'wh_name', header: 'Warehouse Name', width: 28, align: 'left' },
        { key: 'wh_code', header: 'WH Code', width: 13, align: 'center' },
        { key: 'prod_code', header: 'Product Code', width: 15, align: 'center' },
        { key: 'prod_name', header: 'Product Name', width: 34, align: 'left' },
        { key: 'prod_type', header: 'Type', width: 10, align: 'center' },
        { key: 'our_stock', header: 'Our Stock (System)', width: 16, align: 'right', numFmt: '#,##0' },
        { key: 'cuboid_stock', header: 'CUBOID Stock', width: 15, align: 'right', numFmt: '#,##0' },
        { key: 'diff', header: 'Difference', width: 14, align: 'right', numFmt: '+#,##0;-#,##0;0' },
        { key: 'status', header: 'Status', width: 18, align: 'center' },
        { key: 'fetched', header: 'Last Fetched (GMT+6)', width: 24, align: 'center' },
      ];

      const firstRow = 5;
      const rows = filteredData.map((item, idx) => ({
        sl: idx + 1,
        wh_name: item.wh_name,
        wh_code: item.donor_code,
        prod_code: item.product_code,
        prod_name: item.product_name,
        prod_type: item.product_type,
        our_stock: item.our_stock,
        cuboid_stock: item.donor_stock !== null ? item.donor_stock : 'N/A',
        diff: item.difference,
        status: item.status === 'MISSING_IN_CUBOID' ? 'MISSING IN CUBOID' : item.status,
        fetched: formatGmt6DateTime(item.fetch_date),
      }));
      const lastRow = firstRow + rows.length - 1;

      await exportStyledExcelWorkbook(`Stock_Reconciliation_${filterDate}.xlsx`, [
        {
          sheetName: 'Reconciliation',
          title: `Warehouse Stock Reconciliation Report — ${formatDisplayDate(filterDate)}`,
          subtitle: `Total: ${summary.total}  |  Matched: ${summary.matched}  |  Mismatched: ${summary.mismatched}  |  Missing: ${summary.missing}  |  Generated: ${getGmt6NowDisplay()}`,
          columns: cols,
          rows,
          totalsRow: {
            sl: '',
            wh_name: 'GRAND TOTAL',
            wh_code: '',
            prod_code: '',
            prod_name: `${rows.length} Item(s)`,
            prod_type: '',
            our_stock: { formula: `SUM(G${firstRow}:G${lastRow})` },
            cuboid_stock: { formula: `SUM(H${firstRow}:H${lastRow})` },
            diff: { formula: `SUM(I${firstRow}:I${lastRow})` },
            status: '',
            fetched: '',
          },
        },
      ]);
      showMessage('Styled Excel report exported successfully!', 'success');
    } finally {
      setIsExportingExcel(false);
    }
  };

  const handleExportPDF = () => {
    if (filteredData.length === 0) return;
    const doc = new jsPDF('landscape');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(15, 23, 42);
    doc.text(`Stock Reconciliation Report — ${formatDisplayDate(filterDate)}`, 14, 15);

    const whNameTitle =
      selectedWh === 'ALL_SUM'
        ? 'All Warehouses (Sum)'
        : selectedWh === 'ALL_SEP'
        ? 'All Warehouses (Separate)'
        : warehouses.find((w) => w.id === selectedWh)?.name || 'Selected Warehouse';

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Warehouse: ${whNameTitle} | Matched: ${summary.matched} | Mismatched: ${summary.mismatched} | Missing: ${summary.missing} | Generated: ${getGmt6NowDisplay()}`,
      14,
      21
    );

    const tableRows = filteredData.map((item, i) => [
      i + 1,
      item.donor_code,
      item.wh_name,
      item.product_code,
      item.product_name,
      `${item.our_stock.toLocaleString()} ${item.unit}`,
      item.donor_stock !== null ? `${item.donor_stock.toLocaleString()} ${item.unit}` : 'N/A',
      item.difference > 0 ? `+${item.difference.toLocaleString()}` : item.difference.toLocaleString(),
      item.status === 'MISSING_IN_CUBOID' ? 'MISSING' : item.status,
    ]);

    autoTable(doc, {
      head: [
        [
          'SL',
          'WH Code',
          'Warehouse',
          'Code',
          'Product Name',
          'Our Stock',
          'CUBOID',
          'Diff.',
          'Status',
        ],
      ],
      body: tableRows,
      startY: 26,
      theme: 'grid',
      styles: { fontSize: 7.5, cellPadding: 2.2, overflow: 'linebreak', textColor: [15, 23, 42] },
      headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], fontStyle: 'bold' },
    });
    doc.save(`Stock_Reconciliation_${filterDate}.pdf`);
  };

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

      {/* Sporty Dark Header */}
      <header className="bg-gradient-to-r from-slate-950 via-indigo-950 to-slate-900 text-white border-b border-indigo-900/50 px-4 md:px-6 py-3.5 sticky top-0 z-30 shadow-md">
        <div className="max-w-[1580px] mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => window.history.back()}
              className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition shrink-0 cursor-pointer"
              title="Go Back"
            >
              <ArrowLeft size={18} />
            </button>
            <div className="w-9 h-9 rounded-xl bg-indigo-500/25 border border-indigo-400/50 flex items-center justify-center text-cyan-300 shrink-0">
              <Scale size={20} />
            </div>
            <div className="min-w-0">
              <h1 className="text-base md:text-xl font-black tracking-tight truncate">
                Stock Reconciliation
              </h1>
              <p className="text-[11px] font-semibold text-indigo-200/85 truncate">
                Compare internal closing stock against fetched CUBOID portal data (GMT+6)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExportExcel}
              disabled={filteredData.length === 0 || isExportingExcel}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black shadow-sm transition disabled:opacity-40 cursor-pointer"
            >
              {isExportingExcel ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <FileSpreadsheet size={14} />
              )}
              <span>{isExportingExcel ? 'Exporting...' : 'Excel'}</span>
            </button>
            <button
              type="button"
              onClick={handleExportPDF}
              disabled={filteredData.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black shadow-sm transition disabled:opacity-40 cursor-pointer"
            >
              <FileText size={14} />
              <span>PDF</span>
            </button>
          </div>
        </div>
      </header>

      <div className="max-w-[1580px] mx-auto p-3.5 sm:p-5 space-y-5">
        {/* Top Filter & Interactive Summary Grid */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
          {/* Spacious Stacked Filter Controls (5 cols — Full Width Warehouse + Full Width SportyDatePicker) */}
          <div className="xl:col-span-5 bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-col justify-between gap-3.5">
            <div className="space-y-3.5">
              {/* Row 1: Full-width Internal Warehouse */}
              <div>
                <label className="block text-[10.5px] font-black text-slate-600 uppercase tracking-wider mb-1.5">
                  Internal Warehouse
                </label>
                <select
                  value={selectedWh}
                  onChange={(e) => setSelectedWh(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border-2 border-slate-300 rounded-2xl text-xs sm:text-sm text-slate-900 font-black outline-none focus:border-indigo-500 focus:bg-white cursor-pointer"
                >
                  {warehouses.map((w) => (
                    <option key={w.id} value={w.id}>
                      [{w.code}] {w.name}
                    </option>
                  ))}
                  <option disabled>──────────</option>
                  <option value="ALL_SUM">All Warehouses (Sum)</option>
                  <option value="ALL_SEP">All Warehouses (Separate)</option>
                </select>
              </div>

              {/* Row 2: Full-width Spacious SportyDatePicker (No truncation!) */}
              <SportyDatePicker
                label="Closing Date (GMT+6)"
                value={filterDate}
                onChange={setFilterDate}
                required
              />

              {/* Row 3: Quick CUBOID Date Chips */}
              {recentDates.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <span className="text-[10px] font-black text-slate-400 uppercase mr-1">
                    CUBOID Dates:
                  </span>
                  {recentDates.map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => handleQuickDateClick(d)}
                      className={`px-2.5 py-1 rounded-xl text-[11px] font-extrabold border transition cursor-pointer ${
                        filterDate === d
                          ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-indigo-50 hover:text-indigo-700'
                      }`}
                    >
                      {formatDisplayDate(d)}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleApplyFilters}
              disabled={isLoading || !selectedWh || !filterDate}
              className="w-full py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-700 hover:to-blue-700 text-white font-black text-xs sm:text-sm shadow-md transition disabled:opacity-45 flex items-center justify-center gap-2 cursor-pointer"
            >
              {isLoading ? (
                <>
                  <Loader2 size={15} className="animate-spin" />
                  <span>Comparing Stock...</span>
                </>
              ) : (
                <>
                  <RefreshCw size={14} />
                  <span>Apply &amp; Compare Stock</span>
                </>
              )}
            </button>
          </div>

          {/* Clickable Sporty Summary KPI Panel (7 cols) */}
          <div className="xl:col-span-7 bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-950 p-5 rounded-2xl border border-slate-800 shadow-lg text-white flex flex-col justify-between gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-[10px] font-black uppercase tracking-widest text-cyan-300">
                  Live Reconciliation Scoreboard
                </p>
                <h2 className="text-base sm:text-lg font-black mt-0.5">
                  Closing Balance As Of {formatDisplayDate(filterDate) || 'N/A'}
                </h2>
              </div>
              <span className="text-[10.5px] font-bold px-3 py-1 rounded-full bg-white/10 border border-white/15 text-indigo-200">
                Click any card to filter
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 tabular-nums">
              <button
                type="button"
                onClick={() => setFilterStatus('ALL')}
                className={`p-3.5 rounded-2xl border text-left transition cursor-pointer ${
                  filterStatus === 'ALL'
                    ? 'bg-white/15 border-cyan-400 ring-1 ring-cyan-400'
                    : 'bg-white/5 border-white/10 hover:bg-white/10'
                }`}
              >
                <span className="text-[10px] font-black uppercase text-slate-300">
                  Total Products
                </span>
                <p className="text-2xl sm:text-3xl font-black text-white mt-1">{summary.total}</p>
              </button>

              <button
                type="button"
                onClick={() => setFilterStatus('MATCHED')}
                className={`p-3.5 rounded-2xl border text-left transition cursor-pointer ${
                  filterStatus === 'MATCHED'
                    ? 'bg-emerald-500/25 border-emerald-400 ring-1 ring-emerald-400'
                    : 'bg-white/5 border-white/10 hover:bg-emerald-500/15'
                }`}
              >
                <span className="text-[10px] font-black uppercase text-emerald-300">
                  Perfect Match
                </span>
                <p className="text-2xl sm:text-3xl font-black text-emerald-400 mt-1">
                  {summary.matched}
                </p>
              </button>

              <button
                type="button"
                onClick={() => setFilterStatus('MISMATCH')}
                className={`p-3.5 rounded-2xl border text-left transition cursor-pointer ${
                  filterStatus === 'MISMATCH'
                    ? 'bg-rose-500/25 border-rose-400 ring-1 ring-rose-400'
                    : 'bg-white/5 border-white/10 hover:bg-rose-500/15'
                }`}
              >
                <span className="text-[10px] font-black uppercase text-rose-300">Mismatched</span>
                <p className="text-2xl sm:text-3xl font-black text-rose-400 mt-1">
                  {summary.mismatched}
                </p>
              </button>

              <button
                type="button"
                onClick={() => setFilterStatus('MISSING_IN_CUBOID')}
                className={`p-3.5 rounded-2xl border text-left transition cursor-pointer ${
                  filterStatus === 'MISSING_IN_CUBOID'
                    ? 'bg-amber-500/25 border-amber-400 ring-1 ring-amber-400'
                    : 'bg-white/5 border-white/10 hover:bg-amber-500/15'
                }`}
              >
                <span className="text-[10px] font-black uppercase text-amber-300">
                  Missing CUBOID
                </span>
                <p className="text-2xl sm:text-3xl font-black text-amber-400 mt-1">
                  {summary.missing}
                </p>
              </button>
            </div>
          </div>
        </div>

        {/* Reconciliation Comparison Card */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col w-full">
          {/* Toolbar */}
          <div className="p-4 border-b border-slate-200 bg-slate-50 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
            <h3 className="font-black text-slate-900 text-xs sm:text-sm uppercase tracking-wide flex items-center gap-2">
              <span>🔎</span> Stock Comparison Details ({filteredData.length})
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 xl:flex xl:flex-row items-stretch sm:items-center gap-2">
              <div className="relative xl:w-44" ref={productDropdownRef}>
                <button
                  type="button"
                  onClick={() => setIsProductDropdownOpen((v) => !v)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl font-bold text-slate-700 bg-white hover:border-indigo-500 flex justify-between items-center cursor-pointer"
                >
                  <span className="truncate">
                    {selectedProducts.length === 0
                      ? 'All Products'
                      : `${selectedProducts.length} Selected`}
                  </span>
                  <span className="text-[10px] text-slate-400 ml-2">▼</span>
                </button>

                {isProductDropdownOpen && (
                  <div className="absolute top-full left-0 mt-1.5 w-full sm:w-64 bg-white border border-slate-200 rounded-xl shadow-xl z-50 max-h-60 overflow-y-auto custom-scrollbar">
                    <div
                      className="p-2.5 border-b border-slate-100 hover:bg-slate-50 cursor-pointer flex items-center sticky top-0 bg-white z-10"
                      onClick={handleSelectAllProducts}
                    >
                      <input
                        type="checkbox"
                        checked={
                          selectedProducts.length === uniqueProductNames.length &&
                          uniqueProductNames.length > 0
                        }
                        readOnly
                        className="mr-2 accent-indigo-600 pointer-events-none"
                      />
                      <span className="text-xs font-bold text-slate-800">
                        Select All ({uniqueProductNames.length})
                      </span>
                    </div>
                    {uniqueProductNames.map((name) => (
                      <div
                        key={name}
                        className="p-2.5 border-b border-slate-50 hover:bg-indigo-50/40 cursor-pointer flex items-center"
                        onClick={() => handleProductSelect(name)}
                      >
                        <input
                          type="checkbox"
                          checked={selectedProducts.includes(name)}
                          readOnly
                          className="mr-2 accent-indigo-600 shrink-0 pointer-events-none"
                        />
                        <span className="text-xs font-medium text-slate-700 truncate">{name}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="relative xl:w-44">
                <Search
                  size={13}
                  className="text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                />
                <input
                  type="text"
                  placeholder="Search Product / WH..."
                  value={filterSearch}
                  onChange={(e) => setFilterSearch(e.target.value)}
                  className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-xl font-bold text-slate-800 outline-none focus:border-indigo-500"
                />
              </div>

              <input
                type="text"
                placeholder="Code (e.g. 2303)..."
                value={filterProductCode}
                onChange={(e) => setFilterProductCode(e.target.value)}
                className="xl:w-36 px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl font-bold text-slate-800 outline-none focus:border-indigo-500"
              />

              <input
                type="text"
                placeholder="Diff..."
                value={filterDifference}
                onChange={(e) => setFilterDifference(e.target.value)}
                className="xl:w-24 px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl font-bold text-slate-800 outline-none focus:border-indigo-500"
              />

              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="xl:w-36 px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl font-bold text-slate-800 outline-none focus:border-indigo-500 cursor-pointer"
              >
                <option value="ALL">All Status</option>
                <option value="MATCHED">Matched</option>
                <option value="MISMATCH">Mismatched</option>
                <option value="MISSING_IN_CUBOID">Missing</option>
              </select>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={clearTableFilters}
                  className="px-3 py-2 text-xs font-extrabold text-rose-600 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-xl cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          {isLoading ? (
            <div className="p-14 text-center flex flex-col items-center justify-center gap-2 text-slate-500">
              <Loader2 size={26} className="animate-spin text-indigo-600" />
              <span className="text-xs font-black uppercase tracking-wider">
                Computing reconciliation...
              </span>
            </div>
          ) : filteredData.length === 0 ? (
            <div className="p-14 text-center text-sm font-bold text-slate-500">
              No reconciliation records match your current filters.
            </div>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto custom-scrollbar">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-100 border-b border-slate-200 text-[10px] font-black text-slate-600 uppercase tracking-wider">
                      <th className="py-3.5 px-3 w-14 text-center border-r border-slate-200/70">
                        SL
                      </th>
                      <th className="py-3.5 px-3.5 border-r border-slate-200/70">
                        Product &amp; Warehouse
                      </th>
                      <th className="py-3.5 px-3 w-28 text-center border-r border-slate-200/70">
                        Code
                      </th>
                      <th className="py-3.5 px-3 w-36 text-right border-r border-slate-200/70 bg-indigo-50/70 text-indigo-900">
                        Our Stock
                      </th>
                      <th className="py-3.5 px-3 w-36 text-right border-r border-slate-200/70 bg-emerald-50/70 text-emerald-900">
                        CUBOID Stock
                      </th>
                      <th className="py-3.5 px-3 w-28 text-right border-r border-slate-200/70">
                        Difference
                      </th>
                      <th className="py-3.5 px-3 w-36 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/70">
                    {filteredData.map((item, idx) => (
                      <tr
                        key={`${item.wh_id}-${item.product_id}-${idx}`}
                        className={`${
                          idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/60'
                        } hover:bg-indigo-50/35 transition-colors`}
                      >
                        <td className="py-3 px-3 text-center text-xs font-bold text-slate-400 border-r border-slate-200/50">
                          {idx + 1}
                        </td>
                        <td className="py-3 px-3.5 border-r border-slate-200/50">
                          <div className="flex items-center gap-2">
                            <span
                              className={`text-[9px] font-black px-1.5 py-0.5 rounded uppercase border shrink-0 ${
                                String(item.product_type || '').toUpperCase().includes('LPG')
                                  ? 'bg-orange-50 text-orange-700 border-orange-200'
                                  : 'bg-slate-100 text-slate-600 border-slate-200'
                              }`}
                            >
                              {item.product_type}
                            </span>
                            <p className="font-extrabold text-slate-900 text-sm">
                              {item.product_name}
                            </p>
                          </div>
                          <p className="text-[11px] font-semibold text-indigo-600/85 mt-0.5">
                            📍 {item.wh_name} ({item.donor_code})
                          </p>
                        </td>
                        <td className="py-3 px-3 text-center border-r border-slate-200/50">
                          <span className="font-mono text-xs font-bold text-slate-700 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded">
                            {item.product_code}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right border-r border-slate-200/50 bg-indigo-50/15 tabular-nums">
                          <span className="text-base font-black text-indigo-700">
                            {item.our_stock.toLocaleString()}
                          </span>
                          <span className="text-[9.5px] font-bold text-slate-400 ml-1 uppercase">
                            {item.unit}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right border-r border-slate-200/50 bg-emerald-50/15 tabular-nums">
                          {item.donor_stock !== null ? (
                            <>
                              <span className="text-base font-black text-emerald-700">
                                {item.donor_stock.toLocaleString()}
                              </span>
                              <span className="text-[9.5px] font-bold text-slate-400 ml-1 uppercase">
                                {item.unit}
                              </span>
                            </>
                          ) : (
                            <span className="text-xs font-black text-amber-600">N/A</span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right border-r border-slate-200/50 tabular-nums">
                          {item.difference === 0 ? (
                            <span className="text-xs font-bold text-slate-300">-</span>
                          ) : (
                            <span
                              className={`inline-block text-xs font-black px-2 py-0.5 rounded-lg border ${
                                item.difference > 0
                                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                                  : 'bg-rose-50 text-rose-700 border-rose-200'
                              }`}
                            >
                              {item.difference > 0
                                ? `+${item.difference.toLocaleString()}`
                                : item.difference.toLocaleString()}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-center">
                          {item.status === 'MATCHED' && (
                            <span className="text-[10px] font-black bg-emerald-50 border border-emerald-200 text-emerald-700 px-2.5 py-1 rounded-lg uppercase">
                              Matched
                            </span>
                          )}
                          {item.status === 'MISMATCH' && (
                            <span className="text-[10px] font-black bg-rose-50 border border-rose-200 text-rose-700 px-2.5 py-1 rounded-lg uppercase animate-pulse">
                              Mismatch
                            </span>
                          )}
                          {item.status === 'MISSING_IN_CUBOID' && (
                            <span className="text-[10px] font-black bg-amber-50 border border-amber-200 text-amber-800 px-2.5 py-1 rounded-lg uppercase">
                              Missing
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile Card List */}
              <div className="md:hidden divide-y divide-slate-200">
                {filteredData.map((item, idx) => (
                  <div
                    key={`${item.wh_id}-${item.product_id}-${idx}`}
                    className={`p-3.5 space-y-2.5 ${idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/70'}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] font-black text-slate-400">#{idx + 1}</span>
                        <span className="text-[10px] font-mono font-bold bg-slate-100 border border-slate-200 text-slate-700 px-1.5 py-0.5 rounded">
                          {item.product_code}
                        </span>
                      </div>
                      {item.status === 'MATCHED' && (
                        <span className="text-[9.5px] font-black bg-emerald-50 border border-emerald-200 text-emerald-700 px-2 py-0.5 rounded uppercase">
                          Matched
                        </span>
                      )}
                      {item.status === 'MISMATCH' && (
                        <span className="text-[9.5px] font-black bg-rose-50 border border-rose-200 text-rose-700 px-2 py-0.5 rounded uppercase">
                          Mismatch
                        </span>
                      )}
                      {item.status === 'MISSING_IN_CUBOID' && (
                        <span className="text-[9.5px] font-black bg-amber-50 border border-amber-200 text-amber-800 px-2 py-0.5 rounded uppercase">
                          Missing
                        </span>
                      )}
                    </div>

                    <div>
                      <p className="font-extrabold text-slate-900 text-sm leading-snug">
                        {item.product_name}
                      </p>
                      <p className="text-[11px] font-semibold text-indigo-600 mt-0.5">
                        📍 {item.wh_name} ({item.donor_code})
                      </p>
                    </div>

                    <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-200/70 tabular-nums text-center">
                      <div className="bg-indigo-50/70 border border-indigo-200 rounded-xl p-2">
                        <span className="block text-[9px] font-bold text-indigo-700 uppercase">
                          Our Stock
                        </span>
                        <span className="text-sm font-black text-indigo-900">
                          {item.our_stock.toLocaleString()}
                        </span>
                      </div>
                      <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-2">
                        <span className="block text-[9px] font-bold text-emerald-700 uppercase">
                          CUBOID
                        </span>
                        <span className="text-sm font-black text-emerald-900">
                          {item.donor_stock !== null ? item.donor_stock.toLocaleString() : 'N/A'}
                        </span>
                      </div>
                      <div
                        className={`rounded-xl p-2 border ${
                          item.difference === 0
                            ? 'bg-slate-50 border-slate-200 text-slate-400'
                            : item.difference > 0
                            ? 'bg-amber-50 border-amber-200 text-amber-800'
                            : 'bg-rose-50 border-rose-200 text-rose-700'
                        }`}
                      >
                        <span className="block text-[9px] font-bold uppercase opacity-80">
                          Diff
                        </span>
                        <span className="text-sm font-black">
                          {item.difference > 0
                            ? `+${item.difference.toLocaleString()}`
                            : item.difference.toLocaleString()}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}