'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx-js-style';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import SportyDatePicker from '@/app/components/SportyDatePicker';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ClipboardCopy,
  FileSpreadsheet,
  FileText,
  Loader2,
  Package,
  RefreshCw,
  Save,
  Search,
  Warehouse,
  X,
  XCircle,
} from 'lucide-react';

interface WarehouseItem {
  id: string;
  name: string;
  code: string;
  donor_codes: string[];
}

interface ProductItem {
  id: string;
  name: string;
  code: string;
  unit_type: string;
  product_type: string;
}

interface MismatchItem {
  id: string;
  wh_id: string;
  wh_code: string;
  wh_name: string;
  product_code: string;
  product_name: string;
  unit: string;
  our_qty: number;
  cuboid_qty: number;
  diff: number;
  issue_type: 'MISMATCH' | 'MISSING_IN_CUBOID' | 'MISSING_IN_OUR_WH';
}

function formatDisplayDate(dateStr: string): string {
  if (!dateStr) return '';
  const clean = String(dateStr).split('T')[0];
  const [y, m, d] = clean.split('-');
  return y && m && d ? `${d}.${m}.${y}` : clean;
}

function getGmt6NowDisplay(): string {
  return (
    new Date().toLocaleString('en-GB', {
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

export default function WarehouseStockReportPage() {
  const [warehouses, setWarehouses] = useState<WarehouseItem[]>([]);
  const [allProducts, setAllProducts] = useState<ProductItem[]>([]);
  const [recentCuboidDates, setRecentCuboidDates] = useState<string[]>([]);

  // Main Filters
  const [targetDate, setTargetDate] = useState('');
  const [selectedWhs, setSelectedWhs] = useState<string[]>([]);
  const [selectedProducts, setSelectedProducts] = useState<string[]>([]);

  // Inline Selector Searches
  const [whSearch, setWhSearch] = useState('');
  const [prodSearch, setProdSearch] = useState('');

  // Table View Filters
  const [tableSearch, setTableSearch] = useState('');
  const [showCuboidCompare, setShowCuboidCompare] = useState(true);
  const [onlyMismatchedRows, setOnlyMismatchedRows] = useState(false);
  const [mismatchWhFilter, setMismatchWhFilter] = useState('ALL');
  const [mismatchTypeFilter, setMismatchTypeFilter] = useState('ALL');

  // Report Data & Reconciliation State
  const [reportData, setReportData] = useState<any[]>([]);
  const [reportWhs, setReportWhs] = useState<WarehouseItem[]>([]);
  const [mismatches, setMismatches] = useState<MismatchItem[]>([]);
  const [cuboidHasData, setCuboidHasData] = useState(false);
  const [whMismatchCounts, setWhMismatchCounts] = useState<Record<string, number>>({});
  const [hasGenerated, setHasGenerated] = useState(false);

  // UI & Modals
  const [isInitLoading, setIsInitLoading] = useState(true);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const [exportConfirmOpen, setExportConfirmOpen] = useState(false);
  const [pendingExportType, setPendingExportType] = useState<'excel' | 'pdf' | null>(null);
  const [msg, setMsg] = useState<{ text: string; type: 'success' | 'error' | '' }>({
    text: '',
    type: '',
  });

  const showMessage = (text: string, type: 'success' | 'error' = 'success') => {
    setMsg({ text, type });
    setTimeout(() => setMsg({ text: '', type: '' }), 4500);
  };

  const fetchInitialData = useCallback(async () => {
    setIsInitLoading(true);
    try {
      const res = await fetch('/api/reporting/warehouse-stock', { cache: 'no-store' });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load warehouse stock setup.');

      setWarehouses(data.warehouses || []);
      setAllProducts(data.products || []);
      setRecentCuboidDates(data.recent_cuboid_dates || []);
      setSelectedWhs(data.selected_wh_ids || []);
      setSelectedProducts(data.selected_product_ids || []);
      if (typeof data.show_cuboid_compare === 'boolean') {
        setShowCuboidCompare(data.show_cuboid_compare);
      }
      if (data.today_gmt6) {
        setTargetDate((prev) => prev || data.today_gmt6);
      }
    } catch (err: any) {
      showMessage(err?.message || 'Failed to load master data.', 'error');
    } finally {
      setIsInitLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchInitialData();
  }, [fetchInitialData]);

  const handleSaveGlobalSettings = async () => {
    setIsSavingSettings(true);
    try {
      const res = await fetch('/api/reporting/warehouse-stock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({
          action: 'save_settings',
          payload: {
            selected_wh_ids: selectedWhs,
            selected_product_ids: selectedProducts,
            show_cuboid_compare: showCuboidCompare,
          },
        }),
      });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save global settings.');
      showMessage(data.message || 'Global settings saved for all users!', 'success');
    } catch (err: any) {
      showMessage(err?.message || 'Failed to save global settings.', 'error');
    } finally {
      setIsSavingSettings(false);
    }
  };

  const handleGenerateReport = async (overrideDate?: string) => {
    const activeDate = overrideDate || targetDate;
    if (!activeDate) {
      showMessage('Please select a target date.', 'error');
      return;
    }
    if (selectedWhs.length === 0) {
      showMessage('Please select at least one warehouse.', 'error');
      return;
    }
    if (selectedProducts.length === 0) {
      showMessage('Please select at least one product.', 'error');
      return;
    }

    setIsGenerating(true);
    try {
      const res = await fetch('/api/reporting/warehouse-stock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({
          action: 'generate',
          payload: {
            target_date: activeDate,
            selected_wh_ids: selectedWhs,
            selected_product_ids: selectedProducts,
          },
        }),
      });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to generate stock report.');

      const foundMismatches: MismatchItem[] = data.mismatches || [];
      const hasCuboid = Boolean(data.cuboid_has_data);

      setReportWhs(data.report_whs || []);
      setReportData(data.report_data || []);
      setMismatches(foundMismatches);
      setWhMismatchCounts(data.wh_mismatch_counts || {});
      setCuboidHasData(hasCuboid);
      setHasGenerated(true);
      setMismatchWhFilter('ALL');
      setMismatchTypeFilter('ALL');

      if (!hasCuboid) {
        showMessage(
          `Our stock calculated, but no CUBOID data found for ${formatDisplayDate(activeDate)}.`,
          'error'
        );
      } else if (foundMismatches.length === 0) {
        showMessage(
          `All selected products matched 100% with CUBOID for ${formatDisplayDate(activeDate)}!`,
          'success'
        );
      } else {
        showMessage(
          `Report ready — ${foundMismatches.length} mismatch/missing item(s) among selected products.`,
          'error'
        );
      }
    } catch (err: any) {
      showMessage(err?.message || 'Failed to generate report.', 'error');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleWhToggle = (whId: string) => {
    setSelectedWhs((prev) =>
      prev.includes(whId) ? prev.filter((id) => id !== whId) : [...prev, whId]
    );
  };

  const handleProductToggle = (prodId: string) => {
    setSelectedProducts((prev) =>
      prev.includes(prodId) ? prev.filter((id) => id !== prodId) : [...prev, prodId]
    );
  };

  const productTypes = useMemo(() => {
    const typeSet = new Set<string>();
    allProducts.forEach((p) => {
      const t = String(p.product_type || '').trim();
      if (t) typeSet.add(t);
    });
    return Array.from(typeSet).sort();
  }, [allProducts]);

  const handleSelectByProductType = (typeName: string) => {
    const typeIds = allProducts
      .filter((p) => p.product_type.toLowerCase() === typeName.toLowerCase())
      .map((p) => p.id);
    setSelectedProducts(typeIds);
  };

  const isExactTypeSelected = (typeName: string): boolean => {
    const typeIds = allProducts
      .filter((p) => p.product_type.toLowerCase() === typeName.toLowerCase())
      .map((p) => p.id);
    if (typeIds.length === 0 || selectedProducts.length !== typeIds.length) return false;
    return typeIds.every((id) => selectedProducts.includes(id));
  };

  // Pre-export verification gate
  const requestExport = (type: 'excel' | 'pdf') => {
    if (reportData.length === 0) return;
    if (mismatches.length > 0 || !cuboidHasData) {
      setPendingExportType(type);
      setExportConfirmOpen(true);
    } else {
      if (type === 'excel') executeExportExcel();
      else executeExportPDF();
    }
  };

  const confirmProceedExport = () => {
    const typeToRun = pendingExportType;
    setExportConfirmOpen(false);
    setPendingExportType(null);
    if (typeToRun === 'excel') executeExportExcel();
    else if (typeToRun === 'pdf') executeExportPDF();
  };

  // EXCEL EXPORT (Our Warehouse Stock Only — "TOTAL" placed in top cell of merged column)
  const executeExportExcel = () => {
    if (reportData.length === 0) return;
    const wb = XLSX.utils.book_new();

    const borderStyle = {
      top: { style: 'thin', color: { rgb: '000000' } },
      bottom: { style: 'thin', color: { rgb: '000000' } },
      left: { style: 'thin', color: { rgb: '000000' } },
      right: { style: 'thin', color: { rgb: '000000' } },
    };

    const activeWhs = reportWhs;
    const aoa: any[][] = [];

    const header1 = ['SL', 'Goods Name', 'Unit'];
    const header2 = ['', '', ''];

    activeWhs.forEach((wh) => {
      header1.push('CUBOID & Physical Qty');
      header2.push(wh.name);
    });

    header1.push('TOTAL');
    header2.push('');

    aoa.push([`Stock Summary Reports (As of ${formatDisplayDate(targetDate)})`]);
    aoa.push([`Generated: ${getGmt6NowDisplay()}`]);
    aoa.push(header1);
    aoa.push(header2);

    reportData.forEach((row) => {
      const rowData = [row.sl, row.product_name, row.unit];
      activeWhs.forEach((wh) => rowData.push(row[wh.name]));
      rowData.push(row.Total);
      aoa.push(rowData);
    });

    const ws = XLSX.utils.aoa_to_sheet(aoa) as any;

    for (const key in ws) {
      if (key[0] === '!') continue;
      const cell = ws[key];
      const rowNum = parseInt(key.replace(/[^\d]/g, ''), 10) - 1;

      cell.s = { alignment: { vertical: 'center', horizontal: 'center', wrapText: true } };

      if (rowNum === 0) {
        cell.s.font = { bold: true, sz: 14, color: { rgb: '000000' } };
        cell.s.alignment = { horizontal: 'left', vertical: 'center' };
      } else if (rowNum === 1) {
        cell.s.font = { italic: true, sz: 9, color: { rgb: '64748B' } };
        cell.s.alignment = { horizontal: 'left', vertical: 'center' };
      } else {
        cell.s.border = borderStyle;
        if (rowNum === 2 || rowNum === 3) {
          cell.s.font = { bold: true, color: { rgb: '000000' } };
          cell.s.fill = { fgColor: { rgb: 'E2E8F0' } };
        } else {
          cell.s.font = { color: { rgb: '000000' } };
          if (cell.v === 0) cell.s.font.color = { rgb: '94A3B8' };
        }
      }
    }

    if (!ws['!merges']) ws['!merges'] = [];
    ws['!merges'].push({ s: { r: 2, c: 0 }, e: { r: 3, c: 0 } });
    ws['!merges'].push({ s: { r: 2, c: 1 }, e: { r: 3, c: 1 } });
    ws['!merges'].push({ s: { r: 2, c: 2 }, e: { r: 3, c: 2 } });

    if (activeWhs.length > 0) {
      ws['!merges'].push({ s: { r: 2, c: 3 }, e: { r: 2, c: 3 + activeWhs.length - 1 } });
    }
    ws['!merges'].push({
      s: { r: 2, c: 3 + activeWhs.length },
      e: { r: 3, c: 3 + activeWhs.length },
    });

    const colWidths = aoa[2].map((_, colIndex) => {
      let maxLength = colIndex === 0 ? 5 : 10;
      for (let r = 2; r < aoa.length; r++) {
        const val = aoa[r][colIndex] !== undefined ? String(aoa[r][colIndex]) : '';
        if (val.length > maxLength) maxLength = val.length;
      }
      return { wch: Math.min(maxLength + 2, 40) };
    });
    ws['!cols'] = colWidths;

    XLSX.utils.book_append_sheet(wb, ws, 'Stocks');
    XLSX.writeFile(wb, `Stock_Summary_Report_${targetDate}.xlsx`);
    showMessage('Our Warehouse Stock Excel exported successfully!', 'success');
  };

  // PDF EXPORT (Our Warehouse Stock Only)
  const executeExportPDF = () => {
    if (reportData.length === 0) return;
    const doc = new jsPDF('landscape');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(15, 23, 42);
    doc.text('Stock Summary Reports', 14, 15);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `As of Date: ${formatDisplayDate(targetDate)} | Generated: ${getGmt6NowDisplay()}`,
      14,
      21
    );

    const activeWhs = reportWhs;
    const head1: any[] = [
      { content: 'SL', rowSpan: 2 },
      { content: 'Goods Name', rowSpan: 2 },
      { content: 'Unit', rowSpan: 2 },
    ];

    if (activeWhs.length > 0) {
      head1.push({
        content: 'CUBOID & Physical Qty',
        colSpan: activeWhs.length,
        styles: { halign: 'center' },
      });
    }
    head1.push({
      content: 'TOTAL',
      rowSpan: 2,
      styles: { halign: 'center', fillColor: [226, 232, 240], textColor: [0, 0, 0] },
    });

    const head2 = activeWhs.map((wh) => wh.name);
    const body = reportData.map((row) => {
      const r = [row.sl, row.product_name, row.unit];
      activeWhs.forEach((wh) => r.push(row[wh.name]));
      r.push(row.Total);
      return r;
    });

    autoTable(doc, {
      head: [head1, head2],
      body,
      startY: 26,
      styles: {
        fontSize: 7,
        cellPadding: 2,
        textColor: [0, 0, 0],
        lineColor: [200, 200, 200],
        lineWidth: 0.1,
      },
      headStyles: { fillColor: [241, 245, 249], textColor: [0, 0, 0] },
      theme: 'grid',
    });

    doc.save(`Stock_Summary_Report_${targetDate}.pdf`);
    showMessage('Our Warehouse Stock PDF exported successfully!', 'success');
  };

  const getIssueLabel = (type: MismatchItem['issue_type']) => {
    if (type === 'MISMATCH') return 'Qty Mismatch';
    if (type === 'MISSING_IN_CUBOID') return 'Missing in CUBOID';
    if (type === 'MISSING_IN_OUR_WH') return 'Missing in Our WH';
    return type;
  };

  const handleCopyMismatchLog = async () => {
    if (mismatches.length === 0) return;
    const lines = [
      `Stock Reconciliation Discrepancies (${formatDisplayDate(targetDate)})`,
      `Total Issues (Selected Products): ${mismatches.length}`,
      '----------------------------------------',
      ...mismatches.map(
        (m, idx) =>
          `${idx + 1}. [${m.wh_code}] ${m.wh_name} | [${m.product_code}] ${
            m.product_name
          } -> Our WH: ${m.our_qty}, CUBOID: ${m.cuboid_qty}, Diff: ${
            m.diff > 0 ? `+${m.diff}` : m.diff
          } (${getIssueLabel(m.issue_type)})`
      ),
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      showMessage('Mismatch details copied to clipboard!', 'success');
    } catch {
      showMessage('Could not copy automatically.', 'error');
    }
  };

  const filteredWhOptions = useMemo(() => {
    const q = whSearch.trim().toLowerCase();
    if (!q) return warehouses;
    return warehouses.filter(
      (wh) => wh.name.toLowerCase().includes(q) || wh.code.toLowerCase().includes(q)
    );
  }, [warehouses, whSearch]);

  const filteredProdOptions = useMemo(() => {
    const q = prodSearch.trim().toLowerCase();
    if (!q) return allProducts;
    return allProducts.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q) ||
        p.product_type.toLowerCase().includes(q)
    );
  }, [allProducts, prodSearch]);

  const filteredReportRows = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    return reportData.filter((row) => {
      const matchSearch =
        !q ||
        String(row.product_name || '').toLowerCase().includes(q) ||
        String(row.product_code || '').toLowerCase().includes(q);
      const matchMismatch = !onlyMismatchedRows || row.row_has_mismatch;
      return matchSearch && matchMismatch;
    });
  }, [reportData, tableSearch, onlyMismatchedRows]);

  const filteredMismatches = useMemo(
    () =>
      mismatches.filter((m) => {
        const matchWh = mismatchWhFilter === 'ALL' || m.wh_id === mismatchWhFilter;
        const matchType = mismatchTypeFilter === 'ALL' || m.issue_type === mismatchTypeFilter;
        return matchWh && matchType;
      }),
    [mismatches, mismatchWhFilter, mismatchTypeFilter]
  );

  const grandOurTotal = useMemo(
    () => reportData.reduce((sum, r) => sum + (Number(r.Total) || 0), 0),
    [reportData]
  );
  const grandCuboidTotal = useMemo(
    () => reportData.reduce((sum, r) => sum + (Number(r.CuboidTotal) || 0), 0),
    [reportData]
  );
  const grandDiff = grandOurTotal - grandCuboidTotal;

  const qtyMismatchCount = mismatches.filter((m) => m.issue_type === 'MISMATCH').length;
  const missingCuboidCount = mismatches.filter((m) => m.issue_type === 'MISSING_IN_CUBOID').length;
  const missingOurWhCount = mismatches.filter((m) => m.issue_type === 'MISSING_IN_OUR_WH').length;

  return (
    <div className="min-h-screen bg-slate-100/80 text-slate-800 pb-10">
      {/* Floating Gradient Toast */}
      {msg.text && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-[120] w-[92%] max-w-lg animate-in slide-in-from-top-2">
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
      <header className="bg-gradient-to-r from-slate-950 via-emerald-950 to-indigo-950 text-white border-b border-emerald-900/50 px-4 md:px-6 py-3.5 sticky top-0 z-30 shadow-md">
        <div className="max-w-[1640px] mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => window.history.back()}
              className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition shrink-0 cursor-pointer"
              title="Go Back"
            >
              <ArrowLeft size={18} />
            </button>
            <div className="w-9 h-9 rounded-xl bg-emerald-500/25 border border-emerald-400/50 flex items-center justify-center text-emerald-300 shrink-0">
              <Warehouse size={20} />
            </div>
            <div className="min-w-0">
              <h1 className="text-base md:text-xl font-black tracking-tight truncate">
                Warehouse Stock Report
              </h1>
              <p className="text-[11px] font-semibold text-emerald-200/85 truncate">
                Our Warehouse Closing Stock verified against CUBOID before export (Global Settings)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => requestExport('excel')}
              disabled={reportData.length === 0 || isGenerating}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black shadow-sm transition disabled:opacity-40 cursor-pointer"
            >
              <FileSpreadsheet size={14} />
              <span>Export Excel</span>
            </button>
            <button
              type="button"
              onClick={() => requestExport('pdf')}
              disabled={reportData.length === 0 || isGenerating}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black shadow-sm transition disabled:opacity-40 cursor-pointer"
            >
              <FileText size={14} />
              <span>Export PDF</span>
            </button>
          </div>
        </div>
      </header>

      <div className="max-w-[1640px] mx-auto p-3.5 sm:p-5 space-y-5">
        {/* 1. FILTER BAR + SIDE-BY-SIDE WAREHOUSE & PRODUCT SELECTION */}
        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
          <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4 border-b border-slate-100 pb-4">
            <div className="flex flex-col lg:flex-row lg:items-end gap-3.5 flex-1">
              <div className="w-full sm:w-80 shrink-0">
                <SportyDatePicker
                  label="Target Date (Closing As Of • GMT+6)"
                  value={targetDate}
                  onChange={setTargetDate}
                  required
                />
              </div>

              {recentCuboidDates.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pb-1">
                  <span className="text-[10px] font-black text-slate-400 uppercase mr-1">
                    CUBOID Dates:
                  </span>
                  {recentCuboidDates.map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => {
                        setTargetDate(d);
                        handleGenerateReport(d);
                      }}
                      className={`px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold border transition cursor-pointer ${
                        targetDate === d
                          ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-indigo-50 hover:text-indigo-700'
                      }`}
                    >
                      {formatDisplayDate(d)}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleSaveGlobalSettings}
                disabled={isSavingSettings || isInitLoading}
                className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-4 py-3 bg-slate-900 hover:bg-black text-white text-xs font-extrabold rounded-xl shadow-xs transition disabled:opacity-45 cursor-pointer"
              >
                {isSavingSettings ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <Save size={14} />
                )}
                <span>{isSavingSettings ? 'Saving...' : 'Save Global Settings'}</span>
              </button>

              <button
                type="button"
                onClick={() => handleGenerateReport()}
                disabled={isGenerating || isInitLoading}
                className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-6 py-3 bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-700 hover:to-blue-700 text-white text-xs sm:text-sm font-black rounded-xl shadow-md transition disabled:opacity-45 cursor-pointer"
              >
                {isGenerating ? (
                  <>
                    <Loader2 size={15} className="animate-spin" />
                    <span>Calculating...</span>
                  </>
                ) : (
                  <>
                    <RefreshCw size={14} />
                    <span>Generate &amp; Compare</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* 2-Column Side-by-Side Selection: Warehouses (Left) & Products (Right) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* LEFT: Warehouse Selection */}
            <div className="flex flex-col border border-slate-200 rounded-2xl bg-slate-50/70 overflow-hidden">
              <div className="p-3 bg-white border-b border-slate-200 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-[10.5px] font-black text-slate-600 uppercase tracking-wider">
                      Select Warehouses (Columns)
                    </span>
                    <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                      {selectedWhs.length} / {warehouses.length}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSelectedWhs(warehouses.map((w) => w.id))}
                      className="px-2 py-1 text-[10px] font-extrabold text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-lg hover:bg-indigo-100 cursor-pointer"
                    >
                      Select All
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedWhs([])}
                      className="px-2 py-1 text-[10px] font-extrabold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg hover:bg-rose-100 cursor-pointer"
                    >
                      Clear All
                    </button>
                  </div>
                </div>

                <div className="relative">
                  <Search
                    size={13}
                    className="text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  />
                  <input
                    type="text"
                    placeholder="Search warehouse name or code..."
                    value={whSearch}
                    onChange={(e) => setWhSearch(e.target.value)}
                    className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:border-emerald-500 focus:bg-white"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5 content-start h-44 overflow-y-auto custom-scrollbar p-2.5">
                {isInitLoading ? (
                  <span className="text-xs text-slate-400 p-1 font-bold">
                    Loading Warehouses...
                  </span>
                ) : filteredWhOptions.length === 0 ? (
                  <span className="text-xs text-slate-400 p-1 font-bold">
                    No matching warehouses.
                  </span>
                ) : (
                  filteredWhOptions.map((wh) => {
                    const isChecked = selectedWhs.includes(wh.id);
                    const whErrCount = hasGenerated ? whMismatchCounts[wh.id] || 0 : 0;
                    return (
                      <label
                        key={wh.id}
                        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border cursor-pointer text-xs font-bold transition ${
                          isChecked
                            ? 'bg-emerald-100/80 border-emerald-300 text-emerald-950'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => handleWhToggle(wh.id)}
                          className="w-3.5 h-3.5 accent-emerald-600 rounded"
                        />
                        <span className="font-mono text-[10px] text-slate-500">[{wh.code}]</span>
                        <span>{wh.name}</span>
                        {hasGenerated && isChecked && whErrCount > 0 && (
                          <span className="ml-0.5 px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[9px] font-black">
                            {whErrCount}
                          </span>
                        )}
                      </label>
                    );
                  })
                )}
              </div>
            </div>

            {/* RIGHT: Product Selection (With Product Type Buttons: All LPG / All NFI) */}
            <div className="flex flex-col border border-slate-200 rounded-2xl bg-slate-50/70 overflow-hidden">
              <div className="p-3 bg-white border-b border-slate-200 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-[10.5px] font-black text-slate-600 uppercase tracking-wider">
                      Select Products (Rows)
                    </span>
                    <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800">
                      {selectedProducts.length} / {allProducts.length}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSelectedProducts(allProducts.map((p) => p.id))}
                      className="px-2 py-1 text-[10px] font-extrabold text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-lg hover:bg-indigo-100 cursor-pointer"
                    >
                      Select All
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedProducts([])}
                      className="px-2 py-1 text-[10px] font-extrabold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg hover:bg-rose-100 cursor-pointer"
                    >
                      Clear All
                    </button>

                    {productTypes.map((typeName) => {
                      const typeCount = allProducts.filter(
                        (p) => p.product_type.toLowerCase() === typeName.toLowerCase()
                      ).length;
                      const isActive = isExactTypeSelected(typeName);
                      const isLpg = typeName.toUpperCase() === 'LPG';

                      return (
                        <button
                          key={typeName}
                          type="button"
                          onClick={() => handleSelectByProductType(typeName)}
                          className={`px-2 py-1 text-[10px] font-black rounded-lg border transition cursor-pointer ${
                            isActive
                              ? isLpg
                                ? 'bg-orange-600 text-white border-orange-600 shadow-2xs'
                                : 'bg-emerald-600 text-white border-emerald-600 shadow-2xs'
                              : isLpg
                              ? 'bg-orange-50 text-orange-700 border-orange-200 hover:bg-orange-100'
                              : 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                          }`}
                        >
                          All {typeName} ({typeCount})
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="relative">
                  <Search
                    size={13}
                    className="text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  />
                  <input
                    type="text"
                    placeholder="Search product name, code, or type..."
                    value={prodSearch}
                    onChange={(e) => setProdSearch(e.target.value)}
                    className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:border-indigo-500 focus:bg-white"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5 content-start h-44 overflow-y-auto custom-scrollbar p-2.5">
                {isInitLoading ? (
                  <span className="text-xs text-slate-400 p-1 font-bold">Loading Products...</span>
                ) : filteredProdOptions.length === 0 ? (
                  <span className="text-xs text-slate-400 p-1 font-bold">
                    No matching products.
                  </span>
                ) : (
                  filteredProdOptions.map((prod) => {
                    const isChecked = selectedProducts.includes(prod.id);
                    const isLpg = prod.product_type.toUpperCase() === 'LPG';
                    return (
                      <label
                        key={prod.id}
                        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border cursor-pointer text-xs font-bold transition ${
                          isChecked
                            ? 'bg-indigo-100/80 border-indigo-300 text-indigo-950'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => handleProductToggle(prod.id)}
                          className="w-3.5 h-3.5 accent-indigo-600 rounded"
                        />
                        {prod.product_type && (
                          <span
                            className={`text-[8px] font-black px-1 py-0.5 rounded uppercase ${
                              isLpg
                                ? 'bg-orange-100 text-orange-700'
                                : 'bg-emerald-100 text-emerald-700'
                            }`}
                          >
                            {prod.product_type}
                          </span>
                        )}
                        <span className="font-mono text-[10px] text-slate-500">[{prod.code}]</span>
                        <span>{prod.name}</span>
                      </label>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </div>

        {/* 2. COMPACT RECONCILIATION SUMMARY BAR */}
        {hasGenerated && (
          <div className="bg-gradient-to-r from-slate-950 via-slate-900 to-indigo-950 px-4 md:px-5 py-3.5 rounded-2xl border border-slate-800 shadow-md text-white">
            <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <span className="text-xs font-black text-cyan-300 uppercase tracking-wider whitespace-nowrap">
                  As of {formatDisplayDate(targetDate)}
                </span>
                {!cuboidHasData ? (
                  <span className="text-[10px] font-black bg-amber-500/20 text-amber-300 border border-amber-400/30 px-2.5 py-0.5 rounded-full whitespace-nowrap">
                    No CUBOID Data Found
                  </span>
                ) : mismatches.length === 0 ? (
                  <span className="text-[10px] font-black bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 px-2.5 py-0.5 rounded-full whitespace-nowrap">
                    ✓ 100% Matched with CUBOID
                  </span>
                ) : (
                  <span className="text-[10px] font-black bg-rose-500/20 text-rose-300 border border-rose-400/30 px-2.5 py-0.5 rounded-full whitespace-nowrap animate-pulse">
                    ⚠ {mismatches.length} Mismatch / Missing Found
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 sm:flex sm:flex-wrap sm:items-center sm:justify-end gap-2 sm:gap-x-5 sm:gap-y-2 tabular-nums">
                <div className="flex items-baseline justify-between sm:justify-start gap-1.5 bg-white/5 sm:bg-transparent px-3 py-1 sm:p-0 rounded-lg">
                  <span className="text-[10px] text-slate-400 font-bold uppercase">Products</span>
                  <span className="text-base font-black text-white">{reportData.length}</span>
                </div>
                <div className="hidden sm:block h-4 w-px bg-slate-700/80" />
                <div className="flex items-baseline justify-between sm:justify-start gap-1.5 bg-white/5 sm:bg-transparent px-3 py-1 sm:p-0 rounded-lg">
                  <span className="text-[10px] text-indigo-300 font-bold uppercase">Our Total</span>
                  <span className="text-base font-black text-indigo-300">
                    {grandOurTotal.toLocaleString()}
                  </span>
                </div>
                <div className="hidden sm:block h-4 w-px bg-slate-700/80" />
                <div className="flex items-baseline justify-between sm:justify-start gap-1.5 bg-white/5 sm:bg-transparent px-3 py-1 sm:p-0 rounded-lg">
                  <span className="text-[10px] text-emerald-400 font-bold uppercase">
                    CUBOID Total
                  </span>
                  <span className="text-base font-black text-emerald-400">
                    {grandCuboidTotal.toLocaleString()}
                  </span>
                </div>
                <div className="hidden sm:block h-4 w-px bg-slate-700/80" />
                <div className="flex items-baseline justify-between sm:justify-start gap-1.5 bg-white/5 sm:bg-transparent px-3 py-1 sm:p-0 rounded-lg">
                  <span className="text-[10px] text-slate-300 font-bold uppercase">Net Diff</span>
                  <span
                    className={`text-base font-black ${
                      grandDiff === 0
                        ? 'text-emerald-400'
                        : grandDiff > 0
                        ? 'text-amber-400'
                        : 'text-rose-400'
                    }`}
                  >
                    {grandDiff > 0 ? `+${grandDiff.toLocaleString()}` : grandDiff.toLocaleString()}
                  </span>
                </div>
                <div className="hidden sm:block h-4 w-px bg-slate-700/80" />
                <div className="col-span-2 sm:col-span-1 flex items-baseline justify-between sm:justify-start gap-1.5 bg-white/5 sm:bg-transparent px-3 py-1 sm:p-0 rounded-lg">
                  <span className="text-[10px] text-rose-400 font-bold uppercase">Issues</span>
                  <span
                    className={`text-base font-black ${
                      mismatches.length === 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {mismatches.length}
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 3. MATRIX REPORT PREVIEW */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col min-h-[420px]">
          <div className="p-3.5 md:p-4 border-b border-slate-200 bg-slate-50 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <h3 className="font-black text-slate-900 text-xs md:text-sm uppercase tracking-wide flex items-center gap-2">
                <Package size={16} className="text-indigo-600" />
                <span>Stock Matrix Preview</span>
              </h3>
              <p className="text-[10.5px] text-slate-500 font-semibold mt-0.5">
                Preview compares Our WH vs CUBOID per warehouse — Excel &amp; PDF export Our WH
                Stock only
              </p>
            </div>

            {hasGenerated && (
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 sm:flex-none sm:w-52">
                  <Search
                    size={13}
                    className="text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  />
                  <input
                    type="text"
                    placeholder="Filter Product or Code..."
                    value={tableSearch}
                    onChange={(e) => setTableSearch(e.target.value)}
                    className="w-full pl-8 pr-3 py-1.5 bg-white border border-slate-300 rounded-xl text-xs font-bold text-slate-800 outline-none focus:border-indigo-500"
                  />
                </div>

                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-300 rounded-xl text-xs font-bold text-slate-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={showCuboidCompare}
                    onChange={(e) => setShowCuboidCompare(e.target.checked)}
                    className="accent-emerald-600 rounded cursor-pointer"
                  />
                  Show CUBOID Cols
                </label>

                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-rose-200 rounded-xl text-xs font-bold text-rose-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={onlyMismatchedRows}
                    onChange={(e) => setOnlyMismatchedRows(e.target.checked)}
                    className="accent-rose-600 rounded cursor-pointer"
                  />
                  Mismatches Only
                </label>
              </div>
            )}
          </div>

          <div className="flex-1 overflow-auto custom-scrollbar bg-white relative max-h-[560px]">
            {isGenerating ? (
              <div className="p-16 flex flex-col items-center justify-center gap-2 text-slate-500">
                <Loader2 size={28} className="animate-spin text-indigo-600" />
                <span className="text-xs font-black uppercase tracking-wider">
                  Calculating our stock &amp; comparing with CUBOID...
                </span>
              </div>
            ) : !hasGenerated ? (
              <div className="p-16 flex flex-col items-center justify-center text-slate-400 text-center">
                <span className="text-5xl mb-3 opacity-60">📦</span>
                <p className="font-black text-slate-700 text-sm">
                  Select date, warehouses &amp; products, then click Generate &amp; Compare
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  Only selected products will be exported and checked against CUBOID
                </p>
              </div>
            ) : filteredReportRows.length === 0 ? (
              <div className="p-12 text-center text-sm font-bold text-slate-500">
                No products match your current filter.
              </div>
            ) : (
              <table className="w-full text-left border-collapse min-w-max">
                <thead className="sticky top-0 z-20 bg-white shadow-xs">
                  <tr>
                    <th
                      rowSpan={showCuboidCompare ? 2 : 1}
                      className="p-2.5 bg-slate-100 border border-slate-300 text-[10px] font-black text-slate-700 text-center w-12 uppercase md:sticky md:left-0 md:z-30"
                    >
                      SL
                    </th>
                    <th
                      rowSpan={showCuboidCompare ? 2 : 1}
                      className="p-2.5 bg-slate-100 border border-slate-300 text-[10px] font-black text-slate-700 text-center w-24 uppercase md:sticky md:left-12 md:z-30"
                    >
                      Code
                    </th>
                    <th
                      rowSpan={showCuboidCompare ? 2 : 1}
                      className="p-2.5 bg-slate-100 border border-slate-300 text-[10px] font-black text-slate-700 w-56 uppercase md:sticky md:left-[144px] md:z-30"
                    >
                      Goods Name
                    </th>
                    <th
                      rowSpan={showCuboidCompare ? 2 : 1}
                      className="p-2.5 bg-slate-100 border border-slate-300 text-[10px] font-black text-slate-700 text-center w-14 uppercase"
                    >
                      Unit
                    </th>

                    {reportWhs.map((wh) => {
                      const errCount = whMismatchCounts[wh.id] || 0;
                      return (
                        <th
                          key={wh.id}
                          colSpan={showCuboidCompare ? 2 : 1}
                          className={`p-2 border border-slate-300 text-[10px] font-black text-center leading-tight ${
                            errCount > 0
                              ? 'bg-rose-50 text-rose-900'
                              : 'bg-indigo-50 text-indigo-950'
                          }`}
                        >
                          <div className="max-w-[160px] mx-auto break-words">
                            [{wh.code}] {wh.name}
                          </div>
                          {errCount > 0 && (
                            <span className="inline-block mt-1 px-1.5 py-0.5 rounded bg-rose-600 text-white text-[9px] font-black">
                              {errCount} Issue{errCount > 1 ? 's' : ''}
                            </span>
                          )}
                        </th>
                      );
                    })}

                    <th
                      colSpan={showCuboidCompare ? 2 : 1}
                      className="p-2 bg-slate-900 border border-slate-700 text-[10px] font-black text-white text-center uppercase"
                    >
                      TOTAL
                    </th>
                  </tr>

                  {showCuboidCompare && (
                    <tr>
                      {reportWhs.map((wh) => (
                        <React.Fragment key={`sub-${wh.id}`}>
                          <th className="py-1.5 px-2 bg-indigo-100/70 border border-slate-300 text-[9px] font-black text-indigo-900 text-center uppercase w-20">
                            Our WH
                          </th>
                          <th className="py-1.5 px-2 bg-emerald-100/70 border border-slate-300 text-[9px] font-black text-emerald-900 text-center uppercase w-20">
                            CUBOID
                          </th>
                        </React.Fragment>
                      ))}
                      <th className="py-1.5 px-2 bg-slate-800 border border-slate-700 text-[9px] font-black text-indigo-200 text-center uppercase w-20">
                        Our WH
                      </th>
                      <th className="py-1.5 px-2 bg-slate-800 border border-slate-700 text-[9px] font-black text-emerald-300 text-center uppercase w-20">
                        CUBOID
                      </th>
                    </tr>
                  )}
                </thead>

                <tbody>
                  {filteredReportRows.map((row, idx) => (
                    <tr
                      key={row.product_id}
                      className={`${
                        idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/70'
                      } hover:bg-indigo-50/30 transition-colors`}
                    >
                      <td className="p-2.5 border border-slate-200 text-xs font-bold text-slate-500 text-center md:sticky md:left-0 bg-inherit md:z-10">
                        {row.sl}
                      </td>
                      <td className="p-2.5 border border-slate-200 text-center md:sticky md:left-12 bg-inherit md:z-10">
                        <span className="text-[11px] font-mono font-bold text-slate-700 bg-slate-100 border border-slate-200 px-1.5 py-0.5 rounded">
                          {row.product_code}
                        </span>
                      </td>
                      <td className="p-2.5 border border-slate-200 md:sticky md:left-[144px] bg-inherit md:z-10 max-w-[240px]">
                        <p className="font-bold text-slate-900 text-xs leading-snug break-words">
                          {row.product_name}
                        </p>
                      </td>
                      <td className="p-2.5 border border-slate-200 text-[11px] font-bold text-slate-600 text-center">
                        {row.unit}
                      </td>

                      {reportWhs.map((wh) => {
                        const cell = row.wh_values[wh.id] || {
                          our_qty: 0,
                          cuboid_qty: 0,
                          has_cuboid: false,
                          diff: 0,
                          status: 'MATCHED',
                        };
                        const isDiff = cell.diff !== 0;

                        return (
                          <React.Fragment key={`val-${row.product_id}-${wh.id}`}>
                            <td
                              className={`p-2 border border-slate-200 text-right font-bold text-xs whitespace-nowrap tabular-nums ${
                                isDiff
                                  ? 'bg-rose-50/70 text-rose-700'
                                  : cell.our_qty === 0
                                  ? 'text-slate-400'
                                  : 'text-indigo-700'
                              }`}
                            >
                              {cell.our_qty.toLocaleString()}
                            </td>

                            {showCuboidCompare && (
                              <td
                                className={`p-2 border border-slate-200 text-right font-bold text-xs whitespace-nowrap tabular-nums ${
                                  isDiff
                                    ? 'bg-amber-50/80 text-amber-900'
                                    : cell.cuboid_qty === 0
                                    ? 'text-slate-400 bg-emerald-50/15'
                                    : 'text-emerald-700 bg-emerald-50/25'
                                }`}
                                title={
                                  isDiff
                                    ? `Our WH: ${cell.our_qty} vs CUBOID: ${cell.cuboid_qty} (Diff: ${
                                        cell.diff > 0 ? `+${cell.diff}` : cell.diff
                                      })`
                                    : 'Matched'
                                }
                              >
                                <div className="flex flex-col items-end">
                                  <span>
                                    {cell.has_cuboid ? cell.cuboid_qty.toLocaleString() : '0'}
                                  </span>
                                  {isDiff && (
                                    <span
                                      className={`text-[9px] font-black px-1 rounded mt-0.5 ${
                                        cell.diff > 0
                                          ? 'bg-amber-200/80 text-amber-900'
                                          : 'bg-rose-200/80 text-rose-900'
                                      }`}
                                    >
                                      {cell.diff > 0 ? `+${cell.diff}` : cell.diff}
                                    </span>
                                  )}
                                </div>
                              </td>
                            )}
                          </React.Fragment>
                        );
                      })}

                      <td className="p-2.5 border border-slate-200 text-xs font-black text-indigo-900 text-right bg-slate-100 whitespace-nowrap tabular-nums">
                        {Number(row.Total).toLocaleString()}
                      </td>
                      {showCuboidCompare && (
                        <td
                          className={`p-2.5 border border-slate-200 text-xs font-black text-right whitespace-nowrap tabular-nums ${
                            row.TotalDiff !== 0
                              ? 'bg-rose-100/70 text-rose-800'
                              : 'bg-emerald-50/60 text-emerald-800'
                          }`}
                        >
                          {Number(row.CuboidTotal).toLocaleString()}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        {/* 4. BOTTOM NOTIFICATION SECTION: SELECTED PRODUCTS MISMATCHES ONLY */}
        {hasGenerated && (
          <div
            className={`rounded-2xl border shadow-sm overflow-hidden ${
              !cuboidHasData
                ? 'bg-amber-50 border-amber-200'
                : mismatches.length === 0
                ? 'bg-emerald-50 border-emerald-200'
                : 'bg-white border-rose-200'
            }`}
          >
            {!cuboidHasData ? (
              <div className="p-4 md:p-5 flex items-start gap-3">
                <AlertTriangle size={22} className="text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <h4 className="font-black text-amber-900 text-sm">
                    No CUBOID Stock Found for {formatDisplayDate(targetDate)}
                  </h4>
                  <p className="text-xs text-amber-800 mt-1">
                    Our Warehouse Stock was calculated accurately from transactions, but no CUBOID
                    portal snapshot exists for this date. You can pick one of the recent CUBOID
                    dates above or still export Our Warehouse Stock.
                  </p>
                </div>
              </div>
            ) : mismatches.length === 0 ? (
              <div className="p-4 md:p-5 flex items-center gap-3">
                <CheckCircle2 size={22} className="text-emerald-600 shrink-0" />
                <div>
                  <h4 className="font-black text-emerald-900 text-sm">
                    Reconciliation Passed — 0 Mismatches Found ({formatDisplayDate(targetDate)})
                  </h4>
                  <p className="text-xs text-emerald-700 mt-0.5">
                    All {reportData.length} selected product(s) across {reportWhs.length} selected
                    warehouse(s) match CUBOID stock. Ready for export!
                  </p>
                </div>
              </div>
            ) : (
              <div>
                <div className="p-4 bg-rose-50 border-b border-rose-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <AlertTriangle size={20} className="text-rose-600 shrink-0" />
                    <div>
                      <h4 className="font-black text-rose-950 text-xs md:text-sm uppercase tracking-wide">
                        CUBOID Verification Alerts — {mismatches.length} Mismatch / Missing Item(s)
                      </h4>
                      <p className="text-[11px] text-rose-700 font-semibold mt-0.5">
                        Checking selected products only — unselected products are ignored
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={mismatchWhFilter}
                      onChange={(e) => setMismatchWhFilter(e.target.value)}
                      className="px-2.5 py-1.5 bg-white border border-rose-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:border-rose-500 cursor-pointer"
                    >
                      <option value="ALL">All Warehouses ({mismatches.length})</option>
                      {reportWhs
                        .filter((w) => (whMismatchCounts[w.id] || 0) > 0)
                        .map((w) => (
                          <option key={w.id} value={w.id}>
                            [{w.code}] {w.name} ({whMismatchCounts[w.id]})
                          </option>
                        ))}
                    </select>

                    <select
                      value={mismatchTypeFilter}
                      onChange={(e) => setMismatchTypeFilter(e.target.value)}
                      className="px-2.5 py-1.5 bg-white border border-rose-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:border-rose-500 cursor-pointer"
                    >
                      <option value="ALL">All Issue Types</option>
                      <option value="MISMATCH">Qty Mismatch ({qtyMismatchCount})</option>
                      <option value="MISSING_IN_CUBOID">
                        Missing in CUBOID ({missingCuboidCount})
                      </option>
                      <option value="MISSING_IN_OUR_WH">
                        Missing in Our WH ({missingOurWhCount})
                      </option>
                    </select>

                    <button
                      type="button"
                      onClick={handleCopyMismatchLog}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-rose-100 text-rose-800 border border-rose-300 rounded-xl text-xs font-extrabold transition shadow-2xs cursor-pointer"
                    >
                      <ClipboardCopy size={13} />
                      <span>Copy Log</span>
                    </button>
                  </div>
                </div>

                <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto custom-scrollbar">
                  {filteredMismatches.map((m, idx) => (
                    <div
                      key={m.id}
                      className={`px-4 py-2.5 flex flex-col md:flex-row md:items-center justify-between gap-2 text-xs ${
                        idx % 2 === 0 ? 'bg-white' : 'bg-rose-50/25'
                      }`}
                    >
                      <div className="flex flex-wrap items-center gap-1.5 leading-relaxed">
                        <span className="font-black text-slate-400 w-6">{idx + 1}.</span>
                        <span className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 font-bold text-slate-800">
                          [{m.wh_code}] {m.wh_name}
                        </span>
                        <span className="text-slate-400 font-bold">→</span>
                        <span className="font-mono font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 px-1.5 py-0.5 rounded">
                          {m.product_code}
                        </span>
                        <span className="font-bold text-slate-900">{m.product_name}</span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0 pl-7 md:pl-0 tabular-nums">
                        <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-800 font-bold border border-indigo-100">
                          Our WH: {m.our_qty.toLocaleString()} {m.unit}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 font-bold border border-emerald-100">
                          CUBOID: {m.cuboid_qty.toLocaleString()} {m.unit}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded font-black border ${
                            m.diff > 0
                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                              : 'bg-rose-50 text-rose-800 border-rose-200'
                          }`}
                        >
                          Diff: {m.diff > 0 ? `+${m.diff.toLocaleString()}` : m.diff.toLocaleString()}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-black uppercase border ${
                            m.issue_type === 'MISMATCH'
                              ? 'bg-rose-100 text-rose-800 border-rose-200'
                              : m.issue_type === 'MISSING_IN_CUBOID'
                              ? 'bg-amber-100 text-amber-800 border-amber-200'
                              : 'bg-purple-100 text-purple-800 border-purple-200'
                          }`}
                        >
                          {getIssueLabel(m.issue_type)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* PRE-EXPORT MISMATCH CONFIRMATION MODAL */}
      {exportConfirmOpen && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4"
          onClick={() => {
            setExportConfirmOpen(false);
            setPendingExportType(null);
          }}
        >
          <div
            className="bg-white w-full max-w-2xl rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh] animate-in zoom-in-95"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 bg-gradient-to-r from-rose-700 to-red-700 text-white flex justify-between items-center shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                  <AlertTriangle size={20} />
                </div>
                <div>
                  <h3 className="font-black text-base leading-tight">
                    {!cuboidHasData && mismatches.length === 0
                      ? 'CUBOID Data Not Found for This Date'
                      : 'Stock Mismatch / Missing Items Detected'}
                  </h3>
                  <p className="text-xs text-rose-100 font-semibold mt-0.5">
                    {!cuboidHasData
                      ? `No CUBOID snapshot exists for ${formatDisplayDate(targetDate)} to verify against.`
                      : `${mismatches.length} discrepancy item(s) found among your selected products.`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setExportConfirmOpen(false);
                  setPendingExportType(null);
                }}
                className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-5 overflow-y-auto flex-1 space-y-4 custom-scrollbar">
              {mismatches.length > 0 && (
                <>
                  <div className="grid grid-cols-3 gap-2.5 text-center">
                    <div className="bg-rose-50 border border-rose-200 rounded-xl p-2.5">
                      <p className="text-[10px] font-bold text-rose-600 uppercase">Qty Mismatch</p>
                      <p className="text-xl font-black text-rose-700">{qtyMismatchCount}</p>
                    </div>
                    <div className="bg-amber-50 border border-amber-200 rounded-xl p-2.5">
                      <p className="text-[10px] font-bold text-amber-700 uppercase">
                        Missing in CUBOID
                      </p>
                      <p className="text-xl font-black text-amber-700">{missingCuboidCount}</p>
                    </div>
                    <div className="bg-purple-50 border border-purple-200 rounded-xl p-2.5">
                      <p className="text-[10px] font-bold text-purple-700 uppercase">
                        Missing in Our WH
                      </p>
                      <p className="text-xl font-black text-purple-700">{missingOurWhCount}</p>
                    </div>
                  </div>

                  <div className="border border-slate-200 rounded-xl overflow-hidden">
                    <div className="bg-slate-100 px-3.5 py-2 text-[10px] font-black text-slate-600 uppercase border-b border-slate-200">
                      Discrepancy Summary ({mismatches.length} Lines)
                    </div>
                    <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 bg-white custom-scrollbar">
                      {mismatches.map((m, i) => (
                        <div
                          key={m.id}
                          className="px-3.5 py-2.5 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-1.5"
                        >
                          <div className="min-w-0">
                            <span className="font-black text-slate-400 mr-1.5">{i + 1}.</span>
                            <span className="font-bold text-slate-900">
                              [{m.wh_code}] {m.wh_name}
                            </span>
                            <span className="mx-1.5 text-slate-400">•</span>
                            <span className="font-mono font-bold text-indigo-700">
                              {m.product_code}
                            </span>{' '}
                            <span className="font-semibold text-slate-700">{m.product_name}</span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0 text-[11px] font-bold tabular-nums">
                            <span className="text-indigo-700">
                              Our: {m.our_qty.toLocaleString()}
                            </span>
                            <span className="text-emerald-700">
                              CUBOID: {m.cuboid_qty.toLocaleString()}
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-black ${
                                m.diff > 0
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-rose-100 text-rose-800'
                              }`}
                            >
                              {m.diff > 0
                                ? `+${m.diff.toLocaleString()}`
                                : m.diff.toLocaleString()}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              )}

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 text-xs text-slate-700 font-medium leading-relaxed">
                The exported{' '}
                <strong>{pendingExportType === 'excel' ? 'Excel' : 'PDF'}</strong> file will contain{' '}
                <strong>Our Warehouse Stock only</strong> (as of{' '}
                <strong>{formatDisplayDate(targetDate)}</strong>). Do you still want to proceed?
              </div>
            </div>

            <div className="p-4 border-t border-slate-200 bg-slate-50 flex flex-col-reverse sm:flex-row justify-end gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setExportConfirmOpen(false);
                  setPendingExportType(null);
                }}
                className="px-5 py-2.5 bg-white border border-slate-300 text-slate-700 font-bold rounded-xl hover:bg-slate-100 text-xs transition cursor-pointer"
              >
                Cancel &amp; Review
              </button>
              <button
                type="button"
                onClick={confirmProceedExport}
                className="px-6 py-2.5 bg-rose-600 hover:bg-rose-700 text-white font-black rounded-xl text-xs shadow-md transition cursor-pointer"
              >
                Yes, Proceed &amp; Export {pendingExportType === 'excel' ? 'Excel' : 'PDF'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}