'use client';

import React, { useEffect, useMemo, useState } from 'react';
import ExcelJS from 'exceljs';
import { saveAs } from 'file-saver';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import SportyDatePicker from '@/app/components/SportyDatePicker';
import {
  StockTransactionItem,
  toExcelGmt6Date,
  toExcelGmt6Time,
} from './TransactionExportModal';
import {
  CompactStockMiniLedger,
  PaginationBar,
  formatGmt6DateTime,
} from './TransactionTableView';
import {
  Building2,
  CalendarClock,
  Clock,
  FileSpreadsheet,
  FileText,
  History,
  Loader2,
  Minus,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';

export interface WarehouseLite {
  id: string;
  name: string;
  code: string | null;
}

export interface StockRow {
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

interface TxCacheEntry {
  loading: boolean;
  error?: string;
  transactions: StockTransactionItem[];
  summary?: {
    count: number;
    total_in: number;
    total_out: number;
    net_balance: number;
  };
}

interface CurrentStockTabProps {
  inventory: StockRow[];
  warehouses: WarehouseLite[];
  selectedWh: string;
  onSelectedWhChange: (whId: string) => void;
  stockDate: string;
  todayGmt6: string;
  isHistoricalStock: boolean;
  isLoading: boolean;
  cacheResetToken: number;
  onStockDateChange: (nextDate: string) => void;
  onNotice: (type: 'ok' | 'err', text: string) => void;
}

const TX_PER_PAGE = 10;
const INITIAL_VISIBLE_PAGES = 5;

function getGmt6NowString(): string {
  return formatGmt6DateTime(new Date().toISOString()) + ' (GMT+6)';
}

function formatIsoDateLabel(iso?: string | null): string {
  if (!iso) return '-';
  const clean = String(iso).split('T')[0];
  const [y, m, d] = clean.split('-').map(Number);
  if (!y || !m || !d) return clean;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function subtractDaysIso(isoDate: string, days: number): string {
  const [y, m, d] = String(isoDate || '').split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() - days);
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(
    dt.getUTCDate()
  ).padStart(2, '0')}`;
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
    // HttpOnly cookie handles auth automatically
  }
  return headers;
}

export default function CurrentStockTab({
  inventory,
  warehouses,
  selectedWh,
  onSelectedWhChange,
  stockDate,
  todayGmt6,
  isHistoricalStock,
  isLoading,
  cacheResetToken,
  onStockDateChange,
  onNotice,
}: CurrentStockTabProps) {
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | 'LPG' | 'NFI'>('ALL');
  const [lowStockOnly, setLowStockOnly] = useState<boolean>(false);
  const [includeTxInExport, setIncludeTxInExport] = useState<boolean>(false);
  const [exportingKind, setExportingKind] = useState<'excel' | 'pdf' | null>(null);

  const [expandedRowKeys, setExpandedRowKeys] = useState<Record<string, boolean>>({});
  const [txCache, setTxCache] = useState<Record<string, TxCacheEntry>>({});
  const [txPageByKey, setTxPageByKey] = useState<Record<string, number>>({});
  const [txVisiblePagesByKey, setTxVisiblePagesByKey] = useState<Record<string, number>>({});
  const [txDirFilterByKey, setTxDirFilterByKey] = useState<Record<string, 'ALL' | 'IN' | 'OUT'>>(
    {}
  );

  // Clear cached mini-ledgers whenever stock date changes or parent refreshes/adjusts
  useEffect(() => {
    setExpandedRowKeys({});
    setTxCache({});
  }, [stockDate, cacheResetToken]);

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

  const effectiveStockDateTag = stockDate || todayGmt6 || new Date().toISOString().slice(0, 10);
  const formattedStockDate = formatIsoDateLabel(effectiveStockDateTag);
  const yesterdayGmt6 = todayGmt6 ? subtractDaysIso(todayGmt6, 1) : '';
  const stockDateHeadingLabel = isHistoricalStock
    ? `Historical Closing Stock as of ${formattedStockDate} (GMT+6)`
    : `Live Current Stock as of ${formattedStockDate} (GMT+6)`;

  const loadTransactionsForRow = async (warehouseId: string, productId: string, force = false) => {
    const rowKey = `${warehouseId}__${productId}`;
    if (!force && txCache[rowKey] && !txCache[rowKey].loading && !txCache[rowKey].error) return;

    setTxCache((prev) => ({
      ...prev,
      [rowKey]: {
        loading: true,
        transactions: prev[rowKey]?.transactions || [],
        summary: prev[rowKey]?.summary,
      },
    }));

    try {
      const headers = buildAuthHeaders();
      const params = new URLSearchParams({
        mode: 'transactions',
        warehouseId,
        productId,
      });
      if (isHistoricalStock && stockDate) {
        params.set('asOfDate', stockDate);
      }

      const res = await fetch(`/api/warehouse/stock?${params.toString()}`, {
        headers,
        cache: 'no-store',
      });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load transactions.');

      setTxCache((prev) => ({
        ...prev,
        [rowKey]: {
          loading: false,
          transactions: data.transactions || [],
          summary: data.summary,
        },
      }));
    } catch (err: any) {
      setTxCache((prev) => ({
        ...prev,
        [rowKey]: {
          loading: false,
          error: err?.message || 'Unable to load transactions.',
          transactions: [],
        },
      }));
    }
  };

  const handleToggleRowTransactions = (item: StockRow) => {
    const rowKey = `${item.warehouse_id}__${item.product_id}`;
    const nextOpen = !expandedRowKeys[rowKey];
    setExpandedRowKeys((prev) => ({ ...prev, [rowKey]: nextOpen }));
    if (nextOpen) {
      setTxPageByKey((prev) => ({ ...prev, [rowKey]: prev[rowKey] || 1 }));
      setTxVisiblePagesByKey((prev) => ({
        ...prev,
        [rowKey]: prev[rowKey] || INITIAL_VISIBLE_PAGES,
      }));
      loadTransactionsForRow(item.warehouse_id, item.product_id, false);
    }
  };

  const fetchBulkTransactionsForExport = async (): Promise<
    Record<string, StockTransactionItem[]>
  > => {
    const keys = filteredInventory.map((item) => `${item.warehouse_id}__${item.product_id}`);
    const headers = { 'Content-Type': 'application/json', ...buildAuthHeaders() };
    const res = await fetch('/api/warehouse/stock', {
      method: 'POST',
      headers,
      cache: 'no-store',
      body: JSON.stringify({
        action: 'get_bulk_transactions',
        payload: {
          warehouse_id: selectedWh || undefined,
          keys,
          as_of_date: isHistoricalStock && stockDate ? stockDate : undefined,
        },
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to load transactions for export.');
    return data.transactions_by_key || {};
  };

  // Excel Export (Dedicated Native Excel Stock Date Column + True Updated Date/Time + Sign & Unsigned Qty)
  const handleExportStockExcel = async () => {
    if (filteredInventory.length === 0) return;
    setExportingKind('excel');
    try {
      const workbook = new ExcelJS.Workbook();
      workbook.creator = 'NGO Distribution System';
      workbook.created = new Date();

      const thinBorder: any = {
        top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      };
      const strongBorder: any = {
        top: { style: 'medium', color: { argb: 'FF0F172A' } },
        left: { style: 'thin', color: { argb: 'FF334155' } },
        bottom: { style: 'medium', color: { argb: 'FF0F172A' } },
        right: { style: 'thin', color: { argb: 'FF334155' } },
      };

      const excelStockDateObj = toExcelGmt6Date(`${effectiveStockDateTag}T00:00:00+06:00`);

      const sheet = workbook.addWorksheet(isHistoricalStock ? 'Stock Snapshot' : 'Current Stock', {
        views: [{ state: 'frozen', ySplit: 3 }],
        pageSetup: {
          paperSize: 9,
          orientation: 'landscape',
          fitToPage: true,
          fitToWidth: 1,
          fitToHeight: 0,
        },
      });

      sheet.columns = [
        { key: 'sl', width: 7 },
        { key: 'stock_date', width: 14 },
        { key: 'wh_code', width: 11 },
        { key: 'wh_name', width: 28 },
        { key: 'prod_code', width: 14 },
        { key: 'prod_name', width: 34 },
        { key: 'qty', width: 17 },
        { key: 'unit', width: 10 },
        { key: 'upd_date', width: 14 },
        { key: 'upd_time', width: 12 },
      ];

      const r1 = sheet.addRow([`WAREHOUSE STOCK — ${selectedWhLabel} (${stockDateHeadingLabel})`]);
      sheet.mergeCells('A1:J1');
      r1.height = 26;
      sheet.getCell('A1').font = { name: 'Calibri', size: 12.5, bold: true, color: { argb: 'FFFFFFFF' } };
      sheet.getCell('A1').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
      sheet.getCell('A1').alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

      const r2 = sheet.addRow([
        `Stock Date: ${formattedStockDate}  |  Filter: ${categoryFilter}${
          lowStockOnly ? ' • Low Stock (<10)' : ''
        }  |  Items: ${totalUniqueItems}  |  Total Units: ${totalUnits.toLocaleString()}  |  Generated: ${getGmt6NowString()}`,
      ]);
      sheet.mergeCells('A2:J2');
      r2.height = 19;
      sheet.getCell('A2').font = { name: 'Calibri', size: 9.5, italic: true, color: { argb: 'FFE2E8F0' } };
      sheet.getCell('A2').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
      sheet.getCell('A2').alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

      const headRow = sheet.addRow([
        'SL',
        'Stock Date',
        'WH Code',
        'Warehouse Name',
        'Product Code',
        'Product Name',
        isHistoricalStock ? 'Closing Stock' : 'Available Stock',
        'Unit',
        'Updated Date',
        'Updated Time',
      ]);
      headRow.height = 28;
      headRow.eachCell((cell, cn) => {
        cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: {
            argb: cn === 2 ? 'FF4338CA' : cn === 7 ? 'FF047857' : 'FF1E293B',
          },
        };
        cell.alignment = {
          vertical: 'middle',
          horizontal: cn === 4 || cn === 6 ? 'left' : cn === 7 ? 'right' : 'center',
        };
        cell.border = strongBorder;
      });

      const firstRow = 4;
      filteredInventory.forEach((item, idx) => {
        const row = sheet.addRow([
          idx + 1,
          excelStockDateObj,
          item.warehouses?.code || '-',
          item.warehouses?.name || 'Unknown',
          item.products?.code || '-',
          item.products?.name || 'Unknown',
          item.quantity,
          item.products?.unit_type || 'pcs',
          toExcelGmt6Date(item.last_updated),
          toExcelGmt6Time(item.last_updated),
        ]);
        row.height = 22;
        const isEven = idx % 2 === 0;
        row.eachCell((cell, cn) => {
          cell.border = thinBorder;
          cell.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: {
              argb:
                cn === 2
                  ? isEven
                    ? 'FFEEF2FF'
                    : 'FFE0E7FF'
                  : cn === 7
                  ? isEven
                    ? 'FFF0FDF4'
                    : 'FFDCFCE7'
                  : isEven
                  ? 'FFFFFFFF'
                  : 'FFF8FAFC',
            },
          };
          cell.font = {
            name: cn === 3 || cn === 5 ? 'Consolas' : 'Calibri',
            size: 10,
            bold: cn === 2 || cn === 3 || cn === 5 || cn === 6 || cn === 7,
            color: {
              argb:
                cn === 2
                  ? 'FF3730A3'
                  : cn === 7
                  ? item.quantity < 10
                    ? 'FFBE123C'
                    : 'FF047857'
                  : 'FF0F172A',
            },
          };
          cell.alignment = {
            vertical: 'middle',
            horizontal: cn === 4 || cn === 6 ? 'left' : cn === 7 ? 'right' : 'center',
          };
          if ((cn === 2 || cn === 9) && cell.value instanceof Date) cell.numFmt = 'dd-mmm-yyyy';
          if (cn === 7) cell.numFmt = '#,##0';
          if (cn === 10 && typeof cell.value === 'number') cell.numFmt = 'hh:mm AM/PM';
        });
      });

      const lastRow = firstRow + filteredInventory.length - 1;
      sheet.autoFilter = { from: { row: 3, column: 1 }, to: { row: lastRow, column: 10 } };

      const totRow = sheet.addRow([
        'TOTAL',
        excelStockDateObj,
        '',
        `${filteredInventory.length} Stock Line(s)`,
        '',
        '',
        { formula: `SUBTOTAL(109,G${firstRow}:G${lastRow})`, result: totalUnits },
        '',
        '',
        '',
      ]);
      totRow.height = 26;
      totRow.eachCell((cell, cn) => {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
        cell.border = strongBorder;
        cell.font = {
          name: 'Calibri',
          size: 10.5,
          bold: true,
          color: { argb: cn === 7 ? 'FF34D399' : cn === 2 ? 'FFA5B4FC' : 'FFFFFFFF' },
        };
        cell.alignment = {
          vertical: 'middle',
          horizontal: cn === 7 ? 'right' : cn === 4 ? 'left' : 'center',
        };
        if (cn === 2 && cell.value instanceof Date) cell.numFmt = 'dd-mmm-yyyy';
        if (cn === 7) cell.numFmt = '#,##0';
      });

      if (includeTxInExport) {
        const txMap = await fetchBulkTransactionsForExport();
        const txSheet = workbook.addWorksheet('Last Transactions', {
          views: [{ state: 'frozen', ySplit: 3 }],
          pageSetup: {
            paperSize: 8,
            orientation: 'landscape',
            fitToPage: true,
            fitToWidth: 1,
            fitToHeight: 0,
          },
        });
        txSheet.columns = [
          { key: 'sl', width: 7 },
          { key: 'date', width: 14 },
          { key: 'time', width: 12 },
          { key: 'dp', width: 24 },
          { key: 'wh', width: 24 },
          { key: 'code', width: 12 },
          { key: 'prod', width: 28 },
          { key: 'type', width: 22 },
          { key: 'manifest', width: 28 },
          { key: 'sign', width: 10 },
          { key: 'qty', width: 13 },
          { key: 'bal', width: 14 },
          { key: 'remarks', width: 26 },
        ];

        const tr1 = txSheet.addRow([
          `TRANSACTIONS UP TO ${formattedStockDate} — ${selectedWhLabel}`,
        ]);
        txSheet.mergeCells('A1:M1');
        tr1.height = 26;
        txSheet.getCell('A1').font = { name: 'Calibri', size: 12, bold: true, color: { argb: 'FFFFFFFF' } };
        txSheet.getCell('A1').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF312E81' } };
        txSheet.getCell('A1').alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

        const tr2 = txSheet.addRow([`Generated: ${getGmt6NowString()}`]);
        txSheet.mergeCells('A2:M2');
        tr2.height = 18;
        txSheet.getCell('A2').font = { name: 'Calibri', size: 9, italic: true, color: { argb: 'FFE2E8F0' } };
        txSheet.getCell('A2').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };

        const tHead = txSheet.addRow([
          'SL',
          'Date (GMT+6)',
          'Time (GMT+6)',
          'DP',
          'Warehouse',
          'Code',
          'Product',
          'Detailed Type',
          'Manifest',
          'Sign (+/-)',
          'Quantity',
          'Balance',
          'Remarks',
        ]);
        tHead.height = 28;
        tHead.eachCell((cell) => {
          cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
          cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
          cell.border = strongBorder;
        });

        let sl = 1;
        for (const item of filteredInventory) {
          const k = `${item.warehouse_id}__${item.product_id}`;
          for (const tx of txMap[k] || []) {
            const isIn = tx.direction === 'IN';
            const r = txSheet.addRow([
              sl++,
              toExcelGmt6Date(tx.created_at),
              toExcelGmt6Time(tx.created_at),
              tx.dp_name,
              item.warehouses?.name || 'Unknown',
              item.products?.code || '-',
              item.products?.name || 'Unknown',
              tx.display_type,
              tx.manifest_title,
              isIn ? '+' : '-',
              Math.abs(Number(tx.quantity) || 0),
              tx.running_balance,
              tx.remarks,
            ]);
            r.height = 21;
            r.eachCell((cell, cn) => {
              cell.border = thinBorder;
              cell.font = {
                name: cn === 6 ? 'Consolas' : 'Calibri',
                size: 10,
                bold: cn === 10 || cn === 11 || cn === 12,
                color: {
                  argb:
                    cn === 10 || cn === 11
                      ? isIn
                        ? 'FF047857'
                        : 'FFBE123C'
                      : cn === 12
                      ? 'FF3730A3'
                      : 'FF0F172A',
                },
              };
              cell.alignment = {
                vertical: 'middle',
                horizontal:
                  cn === 11 || cn === 12
                    ? 'right'
                    : cn === 4 || cn === 5 || cn === 7 || cn === 9 || cn === 13
                    ? 'left'
                    : 'center',
              };
              if (cn === 2 && cell.value instanceof Date) cell.numFmt = 'dd-mmm-yyyy';
              if (cn === 3 && typeof cell.value === 'number') cell.numFmt = 'hh:mm AM/PM';
              if (cn === 11 || cn === 12) cell.numFmt = '#,##0';
            });
          }
        }
        if (sl > 1) {
          txSheet.autoFilter = { from: { row: 3, column: 1 }, to: { row: 3 + sl - 1, column: 13 } };
        }
      }

      const buffer = await workbook.xlsx.writeBuffer();
      saveAs(
        new Blob([buffer], {
          type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        }),
        `Warehouse_Stock_${effectiveStockDateTag}${includeTxInExport ? '_With_Txns' : ''}.xlsx`
      );
      onNotice('ok', `Stock Excel exported for ${formattedStockDate}!`);
    } catch (err: any) {
      onNotice('err', err?.message || 'Excel export failed.');
    } finally {
      setExportingKind(null);
    }
  };

  // PDF Export (Dedicated Stock Date Column)
  const handleExportStockPDF = async () => {
    if (filteredInventory.length === 0) return;
    setExportingKind('pdf');
    try {
      const txMap = includeTxInExport ? await fetchBulkTransactionsForExport() : null;
      const doc = new jsPDF('landscape');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(13.5);
      doc.setTextColor(15, 23, 42);
      doc.text(`Warehouse Stock Report — ${selectedWhLabel}`, 14, 14);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(100, 116, 139);
      doc.text(
        `${stockDateHeadingLabel} | Filter: ${categoryFilter} | Items: ${totalUniqueItems} | Total Units: ${totalUnits.toLocaleString()}`,
        14,
        20
      );

      const tableRows = filteredInventory.map((item, idx) => [
        idx + 1,
        formattedStockDate,
        `${item.warehouses?.name || 'Unknown'}${
          item.warehouses?.code ? ` [${item.warehouses.code}]` : ''
        }`,
        item.products?.name || 'Unknown',
        item.products?.code || '-',
        `${item.quantity.toLocaleString()} ${item.products?.unit_type || 'pcs'}`,
        formatGmt6DateTime(item.last_updated),
      ]);

      autoTable(doc, {
        head: [
          [
            'SL',
            'Stock Date',
            'Warehouse',
            'Product Name',
            'Code',
            isHistoricalStock ? 'Closing Stock' : 'Available Stock',
            'Last Updated (GMT+6)',
          ],
        ],
        body: tableRows,
        foot: [
          [
            '',
            formattedStockDate,
            'GRAND TOTAL',
            `${totalUniqueItems} Item(s)`,
            '',
            totalUnits.toLocaleString(),
            '',
          ],
        ],
        startY: 24,
        theme: 'grid',
        styles: { fontSize: 7.8, cellPadding: 2.3, overflow: 'linebreak', textColor: [15, 23, 42] },
        headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], fontStyle: 'bold' },
        footStyles: { fillColor: [220, 252, 231], textColor: [15, 23, 42], fontStyle: 'bold' },
        alternateRowStyles: { fillColor: [248, 250, 252] },
        columnStyles: {
          0: { halign: 'center', cellWidth: 11 },
          1: { halign: 'center', cellWidth: 24, fontStyle: 'bold', textColor: [55, 48, 163] },
          4: { halign: 'center', cellWidth: 22 },
          5: { halign: 'right', fontStyle: 'bold', textColor: [5, 150, 105], cellWidth: 34 },
          6: { halign: 'center', cellWidth: 38 },
        },
      });

      if (includeTxInExport && txMap) {
        const txBody: any[] = [];
        const txDirections: ('IN' | 'OUT')[] = [];
        let txSl = 1;
        for (const item of filteredInventory) {
          const k = `${item.warehouse_id}__${item.product_id}`;
          for (const tx of txMap[k] || []) {
            txDirections.push(tx.direction);
            txBody.push([
              txSl++,
              tx.dp_name,
              item.warehouses?.name || 'Unknown',
              `${item.products?.name || 'Unknown'} (${item.products?.code || '-'})`,
              formatGmt6DateTime(tx.created_at),
              tx.display_type,
              tx.manifest_title,
              tx.direction === 'IN' ? '+' : '-',
              Math.abs(Number(tx.quantity) || 0).toLocaleString(),
              tx.running_balance.toLocaleString(),
            ]);
          }
        }
        if (txBody.length > 0) {
          doc.addPage();
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(13);
          doc.text(`Transactions Up To ${formattedStockDate} — ${selectedWhLabel}`, 14, 14);
          autoTable(doc, {
            head: [
              ['SL', 'DP', 'Warehouse', 'Product', 'Date (GMT+6)', 'Detailed Type', 'Manifest', 'Sign', 'Qty', 'Bal.'],
            ],
            body: txBody,
            startY: 20,
            theme: 'grid',
            styles: { fontSize: 6.6, cellPadding: 1.6, overflow: 'linebreak' },
            headStyles: { fillColor: [55, 48, 163], textColor: [255, 255, 255], fontStyle: 'bold' },
            columnStyles: {
              7: { halign: 'center', fontStyle: 'bold' },
              8: { halign: 'right', fontStyle: 'bold' },
              9: { halign: 'right', fontStyle: 'bold' },
            },
            didParseCell: (data) => {
              if (data.section === 'body' && (data.column.index === 7 || data.column.index === 8)) {
                const dir = txDirections[data.row.index];
                data.cell.styles.textColor = dir === 'IN' ? [5, 150, 105] : [225, 29, 72];
              }
            },
          });
        }
      }

      doc.save(
        `Warehouse_Stock_${effectiveStockDateTag}${includeTxInExport ? '_With_Txns' : ''}.pdf`
      );
      onNotice('ok', `Stock PDF exported for ${formattedStockDate}!`);
    } catch (err: any) {
      onNotice('err', err?.message || 'PDF export failed.');
    } finally {
      setExportingKind(null);
    }
  };

  const renderFoldingTransactions = (item: StockRow) => {
    const rowKey = `${item.warehouse_id}__${item.product_id}`;
    const entry = txCache[rowKey];
    const dirFilter = txDirFilterByKey[rowKey] || 'ALL';
    const currentPage = txPageByKey[rowKey] || 1;
    const visiblePageLimit = txVisiblePagesByKey[rowKey] || INITIAL_VISIBLE_PAGES;

    if (!entry || entry.loading) {
      return (
        <div className="py-6 flex items-center justify-center gap-2 text-indigo-700 text-xs font-extrabold">
          <Loader2 size={15} className="animate-spin" />
          <span>
            Loading transactions{isHistoricalStock ? ` up to ${formattedStockDate}` : ''}...
          </span>
        </div>
      );
    }

    if (entry.error) {
      return (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold flex items-center justify-between gap-2">
          <span>⚠️ {entry.error}</span>
          <button
            type="button"
            onClick={() => loadTransactionsForRow(item.warehouse_id, item.product_id, true)}
            className="px-3 py-1 rounded-lg bg-rose-600 text-white font-black cursor-pointer"
          >
            Retry
          </button>
        </div>
      );
    }

    const filteredTxns = entry.transactions.filter((t) =>
      dirFilter === 'ALL' ? true : t.direction === dirFilter
    );
    const totalPages = Math.max(1, Math.ceil(filteredTxns.length / TX_PER_PAGE));
    const safePage = Math.min(currentPage, totalPages);
    const startIdx = (safePage - 1) * TX_PER_PAGE;
    const pageRows = filteredTxns.slice(startIdx, startIdx + TX_PER_PAGE);
    const hasLedgerMismatch =
      entry.summary !== undefined && entry.summary.net_balance !== item.quantity;

    const goToPage = (p: number) => {
      const clamped = Math.max(1, Math.min(totalPages, p));
      setTxPageByKey((prev) => ({ ...prev, [rowKey]: clamped }));
      if (clamped > visiblePageLimit) {
        setTxVisiblePagesByKey((prev) => ({ ...prev, [rowKey]: Math.ceil(clamped / 5) * 5 }));
      }
    };

    const handleLoadMore = () => {
      const nextLimit = Math.min(totalPages, visiblePageLimit + 5);
      setTxVisiblePagesByKey((prev) => ({ ...prev, [rowKey]: nextLimit }));
      if (safePage === Math.min(totalPages, visiblePageLimit) && safePage < nextLimit) {
        setTxPageByKey((prev) => ({ ...prev, [rowKey]: safePage + 1 }));
      }
    };

    return (
      <div className="p-3 sm:p-3.5 bg-gradient-to-br from-indigo-50/75 via-slate-50 to-cyan-50/40 border-t border-indigo-200 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="inline-flex items-center gap-1 font-black text-indigo-950">
              <History size={13} className="text-indigo-600" />
              <span>
                Summary Ledger ({entry.summary?.count || 0})
                {isHistoricalStock ? ` • Up to ${formattedStockDate}` : ''}
              </span>
            </span>
            <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900 border border-emerald-200 font-extrabold tabular-nums">
              IN: {(entry.summary?.total_in || 0).toLocaleString()}
            </span>
            <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-900 border border-rose-200 font-extrabold tabular-nums">
              OUT: {(entry.summary?.total_out || 0).toLocaleString()}
            </span>
            <span
              className={`px-2 py-0.5 rounded-full border font-black tabular-nums ${
                hasLedgerMismatch
                  ? 'bg-amber-100 text-amber-950 border-amber-400'
                  : 'bg-indigo-100 text-indigo-950 border-indigo-200'
              }`}
            >
              Net: {(entry.summary?.net_balance || 0).toLocaleString()}
              {hasLedgerMismatch
                ? ` (Diff: ${(entry.summary?.net_balance || 0) - item.quantity})`
                : ' ✓'}
            </span>
          </div>

          <div className="flex items-center gap-1.5 text-[10.5px]">
            <div className="inline-flex rounded-lg bg-white p-0.5 border border-indigo-200">
              {(['ALL', 'IN', 'OUT'] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => {
                    setTxDirFilterByKey((prev) => ({ ...prev, [rowKey]: d }));
                    setTxPageByKey((prev) => ({ ...prev, [rowKey]: 1 }));
                    setTxVisiblePagesByKey((prev) => ({ ...prev, [rowKey]: INITIAL_VISIBLE_PAGES }));
                  }}
                  className={`px-2 py-0.5 rounded-md font-black transition cursor-pointer ${
                    dirFilter === d
                      ? d === 'IN'
                        ? 'bg-emerald-600 text-white'
                        : d === 'OUT'
                        ? 'bg-rose-600 text-white'
                        : 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {d}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => loadTransactionsForRow(item.warehouse_id, item.product_id, true)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white hover:bg-indigo-100 text-indigo-800 border border-indigo-200 font-extrabold cursor-pointer"
            >
              <RefreshCw size={10} />
              <span>Reload</span>
            </button>
          </div>
        </div>

        {pageRows.length === 0 ? (
          <div className="p-5 text-center text-xs font-bold text-slate-500 bg-white rounded-xl border border-dashed border-slate-300">
            No transactions recorded for this filter.
          </div>
        ) : (
          <CompactStockMiniLedger rows={pageRows} startIdx={startIdx} />
        )}

        <PaginationBar
          totalItems={filteredTxns.length}
          perPage={TX_PER_PAGE}
          currentPage={safePage}
          visiblePageLimit={visiblePageLimit}
          onGoToPage={goToPage}
          onLoadMorePages={handleLoadMore}
        />
      </div>
    );
  };

  return (
    <div className="space-y-4 animate-in fade-in duration-200">
      {/* Historical Date Mode Banner (Appears when viewing a past date) */}
      {isHistoricalStock && (
        <div className="px-4 py-3 rounded-2xl bg-gradient-to-r from-amber-50 via-orange-50 to-amber-50 border-2 border-amber-300 text-amber-950 flex flex-wrap items-center justify-between gap-2.5 shadow-xs">
          <div className="flex items-center gap-2.5 text-xs font-bold">
            <span className="w-8 h-8 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0">
              <CalendarClock size={16} />
            </span>
            <div>
              <p className="font-black text-amber-950 text-xs sm:text-sm">
                Viewing Historical Closing Stock — {formattedStockDate} (23:59 GMT+6)
              </p>
              <p className="text-[11px] text-amber-800 font-semibold">
                Calculated accurately from all transaction ledger movements up to this date.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onStockDateChange(todayGmt6)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-black shadow-xs cursor-pointer"
          >
            <RotateCcw size={13} />
            <span>Back to Live Today</span>
          </button>
        </div>
      )}

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white rounded-2xl border border-slate-200 border-t-4 border-t-indigo-600 p-4 shadow-xs">
          <p className="text-[10px] font-black text-slate-500 uppercase tracking-wider">
            Total Stock Lines
          </p>
          <p className="text-2xl sm:text-3xl font-black text-indigo-700 mt-1 tabular-nums">
            {totalUniqueItems.toLocaleString()}
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-emerald-200 border-t-4 border-t-emerald-500 p-4 shadow-xs">
          <p className="text-[10px] font-black text-emerald-700 uppercase tracking-wider">
            {isHistoricalStock ? `Closing Units (${formattedStockDate})` : 'Total Available Units'}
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
              ? 'bg-gradient-to-br from-rose-600 to-red-600 text-white border-rose-700 border-t-rose-900'
              : lowStockCount > 0
              ? 'bg-rose-50/80 border-rose-200 border-t-rose-500 hover:border-rose-400'
              : 'bg-white border-slate-200 border-t-slate-400'
          }`}
        >
          <p
            className={`text-[10px] font-black uppercase tracking-wider ${
              lowStockOnly ? 'text-rose-100' : 'text-rose-600'
            }`}
          >
            Low Stock (&lt; 10) {lowStockOnly ? '• Filtered' : ''}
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

        <div className="bg-gradient-to-br from-slate-950 via-indigo-950 to-slate-900 text-white rounded-2xl border border-indigo-800 p-4 shadow-sm">
          <p className="text-[10px] font-black text-indigo-300 uppercase tracking-wider">
            Assigned Warehouses
          </p>
          <p className="text-2xl sm:text-3xl font-black text-cyan-300 mt-1 tabular-nums">
            {warehouses.length}
          </p>
        </div>
      </div>

      {/* Filters, Stock Date Selector & Exports */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-3.5">
        {/* Row 1: Stock Date Picker + Quick Today / Yesterday + Warehouse + Category */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-4">
            <SportyDatePicker
              label="Stock Date (GMT+6 — Any Date)"
              value={stockDate || todayGmt6}
              onChange={onStockDateChange}
              compact
            />
          </div>

          <div className="md:col-span-3 flex flex-wrap items-center gap-1.5 h-[44px]">
            {todayGmt6 && (
              <button
                type="button"
                onClick={() => onStockDateChange(todayGmt6)}
                className={`px-3 py-2 rounded-xl text-xs font-black border transition cursor-pointer ${
                  !isHistoricalStock
                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                    : 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                }`}
              >
                Today (Live)
              </button>
            )}
            {yesterdayGmt6 && (
              <button
                type="button"
                onClick={() => onStockDateChange(yesterdayGmt6)}
                className={`px-3 py-2 rounded-xl text-xs font-black border transition cursor-pointer ${
                  stockDate === yesterdayGmt6
                    ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-amber-50 hover:text-amber-800'
                }`}
              >
                Yesterday
              </button>
            )}
          </div>

          <div className="md:col-span-3">
            <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
              Warehouse
            </label>
            <select
              value={selectedWh}
              onChange={(e) => onSelectedWhChange(e.target.value)}
              className="w-full h-[44px] px-3 bg-indigo-50/50 border-2 border-indigo-200 rounded-xl text-xs font-extrabold text-slate-900 outline-none focus:border-indigo-600 cursor-pointer"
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
          </div>

          <div className="md:col-span-2 flex justify-start md:justify-end">
            <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200 text-xs h-[44px] items-center">
              {(['ALL', 'LPG', 'NFI'] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`px-3 py-1.5 rounded-lg font-extrabold transition cursor-pointer ${
                    categoryFilter === cat
                      ? cat === 'LPG'
                        ? 'bg-gradient-to-r from-orange-600 to-amber-500 text-white shadow-xs'
                        : cat === 'NFI'
                        ? 'bg-gradient-to-r from-emerald-600 to-teal-500 text-white shadow-xs'
                        : 'bg-slate-900 text-white shadow-xs'
                      : 'text-slate-700 hover:bg-white'
                  }`}
                >
                  {cat === 'ALL' ? 'All' : cat}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Row 2: Search + Export Controls */}
        <div className="pt-3 border-t border-slate-100 flex flex-col lg:flex-row gap-3 justify-between items-stretch lg:items-center">
          <div className="relative flex-1 max-w-xl">
            <Search
              size={15}
              className="text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            />
            <input
              type="text"
              placeholder="Search Warehouse, Product Name, Code..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-8 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900 outline-none focus:border-indigo-500 focus:bg-white transition"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X size={14} />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <label
              className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-extrabold cursor-pointer select-none transition ${
                includeTxInExport
                  ? 'bg-indigo-50 border-indigo-400 text-indigo-950'
                  : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <input
                type="checkbox"
                checked={includeTxInExport}
                onChange={(e) => setIncludeTxInExport(e.target.checked)}
                className="w-4 h-4 accent-indigo-600 rounded cursor-pointer"
              />
              <span>Include Last Transactions</span>
            </label>

            <button
              type="button"
              onClick={handleExportStockExcel}
              disabled={filteredInventory.length === 0 || exportingKind !== null}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:brightness-110 text-white text-xs font-black rounded-xl shadow-sm disabled:opacity-40 cursor-pointer"
            >
              {exportingKind === 'excel' ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <FileSpreadsheet size={14} />
              )}
              <span>{exportingKind === 'excel' ? 'Exporting...' : 'Excel (Stock)'}</span>
            </button>

            <button
              type="button"
              onClick={handleExportStockPDF}
              disabled={filteredInventory.length === 0 || exportingKind !== null}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 bg-gradient-to-r from-rose-600 to-red-600 hover:brightness-110 text-white text-xs font-black rounded-xl shadow-sm disabled:opacity-40 cursor-pointer"
            >
              {exportingKind === 'pdf' ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <FileText size={14} />
              )}
              <span>{exportingKind === 'pdf' ? 'Exporting...' : 'PDF (Stock)'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Desktop Table (table-fixed w-full so + expansion NEVER overflows) */}
      <div className="hidden md:block bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <table className="w-full table-fixed text-left border-collapse">
          <thead>
            <tr className="bg-gradient-to-r from-slate-900 via-slate-800 to-indigo-950 text-white text-[11px] font-black uppercase tracking-wider">
              <th className="py-3.5 px-2.5 text-center w-[6%]">SL</th>
              <th className="py-3.5 px-3 w-[23%]">Warehouse</th>
              <th className="py-3.5 px-3 w-[25%]">Product Name</th>
              <th className="py-3.5 px-2.5 text-center w-[10%]">Code</th>
              <th className="py-3.5 px-3 text-right w-[14%]">
                {isHistoricalStock ? `Stock (${formattedStockDate})` : 'Available Stock'}
              </th>
              <th className="py-3.5 px-2.5 text-center w-[8%]">History</th>
              <th className="py-3.5 px-3 text-right w-[14%]">Last Updated</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/75 bg-white">
            {isLoading ? (
              <tr>
                <td colSpan={7} className="py-16 text-center">
                  <div className="inline-flex items-center gap-2 text-indigo-700 font-extrabold text-sm">
                    <Loader2 size={20} className="animate-spin" />
                    <span>
                      {isHistoricalStock
                        ? `Calculating closing stock for ${formattedStockDate}...`
                        : 'Loading live warehouse stock...'}
                    </span>
                  </div>
                </td>
              </tr>
            ) : filteredInventory.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-14 text-center text-sm text-slate-500 font-bold">
                  No stock found for {formattedStockDate} matching your current filters.
                </td>
              </tr>
            ) : (
              filteredInventory.map((item, idx) => {
                const rowKey = `${item.warehouse_id}__${item.product_id}`;
                const isExpanded = Boolean(expandedRowKeys[rowKey]);
                const isLow = item.quantity < 10;

                return (
                  <React.Fragment key={item.id}>
                    <tr
                      className={`transition-colors group ${
                        isExpanded
                          ? 'bg-indigo-50/70'
                          : isLow
                          ? 'bg-rose-50/35 hover:bg-rose-50/70'
                          : idx % 2 === 0
                          ? 'bg-white hover:bg-indigo-50/35'
                          : 'bg-slate-50/50 hover:bg-indigo-50/35'
                      }`}
                    >
                      <td className="py-3 px-2.5 text-center align-middle">
                        <span className="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-slate-100 text-slate-600 text-[11px] font-black">
                          {idx + 1}
                        </span>
                      </td>
                      <td className="py-3 px-3 align-middle">
                        <div className="flex items-start gap-2">
                          <span className="w-7 h-7 rounded-lg bg-indigo-50 border border-indigo-100 text-indigo-600 flex items-center justify-center shrink-0 mt-0.5">
                            <Building2 size={14} />
                          </span>
                          <div className="min-w-0">
                            <p className="font-extrabold text-slate-900 text-xs leading-snug break-words">
                              {item.warehouses?.name || 'Unknown'}
                            </p>
                            {item.warehouses?.code && (
                              <span className="inline-block text-[9.5px] font-mono font-bold text-indigo-700 bg-indigo-50 px-1.5 py-0.2 rounded mt-0.5">
                                {item.warehouses.code}
                              </span>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-3 align-middle">
                        <p className="font-extrabold text-slate-900 text-xs sm:text-sm group-hover:text-indigo-700 transition-colors leading-snug break-words">
                          {item.products?.name || 'Unknown'}
                        </p>
                      </td>
                      <td className="py-3 px-2.5 text-center align-middle">
                        <span className="inline-block font-mono text-[11px] font-extrabold text-slate-700 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-lg">
                          {item.products?.code || '-'}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right align-middle">
                        <div className="flex flex-col items-end">
                          <div className="flex items-baseline gap-1">
                            <span
                              className={`font-black text-xl tabular-nums ${
                                isLow ? 'text-rose-600' : 'text-emerald-600'
                              }`}
                            >
                              {item.quantity.toLocaleString()}
                            </span>
                            <span className="text-[9.5px] font-black text-slate-500 uppercase">
                              {item.products?.unit_type || 'pcs'}
                            </span>
                          </div>
                          {isLow && (
                            <span className="text-[8.5px] font-black bg-rose-100 text-rose-700 px-1.5 py-0.2 rounded-full border border-rose-200 mt-0.5 uppercase">
                              Low Stock
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-2.5 text-center align-middle">
                        <button
                          type="button"
                          onClick={() => handleToggleRowTransactions(item)}
                          className={`w-8 h-8 rounded-xl inline-flex items-center justify-center font-black shadow-xs transition-all duration-200 cursor-pointer ${
                            isExpanded
                              ? 'bg-gradient-to-br from-rose-600 to-orange-500 text-white shadow-md rotate-180'
                              : 'bg-gradient-to-br from-indigo-600 to-cyan-600 hover:brightness-110 text-white'
                          }`}
                          title={isExpanded ? 'Hide Summary' : 'Show Compact Summary'}
                        >
                          {isExpanded ? (
                            <Minus size={15} strokeWidth={3} />
                          ) : (
                            <Plus size={15} strokeWidth={3} />
                          )}
                        </button>
                      </td>
                      <td className="py-3 px-3 text-right align-middle">
                        <span className="inline-flex items-center gap-1 text-[10.5px] font-bold text-slate-600 bg-slate-100/80 border border-slate-200/80 px-2 py-1 rounded-lg">
                          <Clock size={11} className="text-slate-400 shrink-0" />
                          <span className="truncate">{formatGmt6DateTime(item.last_updated)}</span>
                        </span>
                      </td>
                    </tr>
                    {isExpanded && (
                      <tr>
                        <td colSpan={7} className="p-0">
                          {renderFoldingTransactions(item)}
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Mobile Cards */}
      <div className="md:hidden space-y-3">
        {isLoading ? (
          <div className="bg-white rounded-2xl p-10 text-center flex flex-col items-center gap-2 text-indigo-700 font-extrabold text-xs border border-slate-200">
            <Loader2 size={22} className="animate-spin" />
            <span>Loading stock for {formattedStockDate}...</span>
          </div>
        ) : filteredInventory.length === 0 ? (
          <div className="bg-white rounded-2xl p-10 text-center text-sm font-bold text-slate-500 border border-slate-200">
            No stock found for {formattedStockDate}.
          </div>
        ) : (
          filteredInventory.map((item, idx) => {
            const rowKey = `${item.warehouse_id}__${item.product_id}`;
            const isExpanded = Boolean(expandedRowKeys[rowKey]);
            const isLow = item.quantity < 10;

            return (
              <div
                key={item.id}
                className={`bg-white rounded-2xl border shadow-xs overflow-hidden ${
                  isLow ? 'border-rose-300' : 'border-slate-200'
                }`}
              >
                <div className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[10px] font-black bg-slate-900 text-white px-2 py-0.5 rounded-md">
                          #{idx + 1}
                        </span>
                        <span className="text-[10px] font-mono font-bold bg-slate-100 border border-slate-200 text-slate-700 px-2 py-0.5 rounded-md">
                          Code: {item.products?.code || '-'}
                        </span>
                      </div>
                      <h3 className="font-black text-slate-900 text-sm leading-snug">
                        {item.products?.name || 'Unknown'}
                      </h3>
                      <p className="text-xs font-bold text-indigo-700 flex items-center gap-1">
                        <Building2 size={12} />
                        <span>{item.warehouses?.name || 'Unknown'}</span>
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <span
                        className={`block font-black text-2xl tabular-nums leading-none ${
                          isLow ? 'text-rose-600' : 'text-emerald-600'
                        }`}
                      >
                        {item.quantity.toLocaleString()}
                      </span>
                      <span className="text-[10px] font-bold text-slate-500 uppercase">
                        {item.products?.unit_type || 'pcs'}
                      </span>
                    </div>
                  </div>

                  <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-500 inline-flex items-center gap-1">
                      <Clock size={11} />
                      {formatGmt6DateTime(item.last_updated)}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleToggleRowTransactions(item)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-black text-white cursor-pointer ${
                        isExpanded
                          ? 'bg-gradient-to-r from-rose-600 to-orange-500'
                          : 'bg-gradient-to-r from-indigo-600 to-cyan-600'
                      }`}
                    >
                      {isExpanded ? <Minus size={13} /> : <Plus size={13} />}
                      <span>{isExpanded ? 'Hide' : 'Summary'}</span>
                    </button>
                  </div>
                </div>
                {isExpanded && renderFoldingTransactions(item)}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}