'use client';

import React, { useEffect, useState } from 'react';
import ExcelJS from 'exceljs';
import { saveAs } from 'file-saver';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  Check,
  Columns,
  FileSpreadsheet,
  FileText,
  Layers,
  Loader2,
  X,
} from 'lucide-react';

export type GranularTxSubType =
  | 'entry_partner'
  | 'entry_contingency'
  | 'entry_bulk'
  | 'entry_return'
  | 'entry_direct'
  | 'transfer_in_camp'
  | 'transfer_out_camp'
  | 'transfer_out_partner'
  | 'transfer_out_contingency'
  | 'distribution'
  | 'damage_gap'
  | 'other_out';

export type TxHistoryViewTab =
  | 'general'
  | 'dp_wise'
  | 'wh_wise'
  | 'product_wise'
  | 'dp_manifest'
  | 'manifest_type_flat';

export interface StockTransactionItem {
  id: string;
  warehouse_id: string;
  warehouse_name: string;
  warehouse_code: string | null;
  dp_id: string;
  dp_name: string;
  dp_code: string | null;
  dp_sort_order: number;
  manifest_id: string | null;
  manifest_title: string;
  manifest_type: string;
  product_id: string;
  product_name: string;
  product_code: string | null;
  product_type: string | null;
  unit_type: string | null;
  created_at: string;
  tx_date_gmt6: string;
  raw_type: string;
  display_type: string;
  sub_type: GranularTxSubType;
  category: 'entry' | 'transfer_in' | 'transfer_out' | 'distribution' | 'damage' | 'out';
  direction: 'IN' | 'OUT';
  quantity: number;
  signed_qty: number;
  running_balance: number;
  from_location: string;
  to_location: string;
  partner_name: string | null;
  counterpart: string;
  reference_no: string;
  remarks: string;
  operator: string;
}

export interface TxExportColumnDef {
  key: string;
  label: string;
  width: number;
  align: 'left' | 'center' | 'right';
  kind?: 'sl' | 'date' | 'time' | 'code' | 'text' | 'sign' | 'qty' | 'balance';
}

export const ALL_TX_EXPORT_COLUMNS: TxExportColumnDef[] = [
  { key: 'sl', label: 'SL', width: 6, align: 'center', kind: 'sl' },
  { key: 'tx_date', label: 'Date (GMT+6)', width: 14, align: 'center', kind: 'date' },
  { key: 'tx_time', label: 'Time (GMT+6)', width: 12, align: 'center', kind: 'time' },
  { key: 'dp_name', label: 'Distribution Point (DP)', width: 25, align: 'left', kind: 'text' },
  { key: 'wh_code', label: 'WH Code', width: 10, align: 'center', kind: 'code' },
  { key: 'wh_name', label: 'Warehouse Name', width: 25, align: 'left', kind: 'text' },
  { key: 'manifest_type', label: 'Manifest Type', width: 18, align: 'center', kind: 'text' },
  { key: 'manifest_title', label: 'Manifest Name', width: 32, align: 'left', kind: 'text' },
  { key: 'prod_code', label: 'Product Code', width: 13, align: 'center', kind: 'code' },
  { key: 'prod_name', label: 'Product Name', width: 30, align: 'left', kind: 'text' },
  { key: 'unit', label: 'Unit', width: 9, align: 'center', kind: 'text' },
  { key: 'display_type', label: 'Transaction Type (Detailed)', width: 24, align: 'center', kind: 'text' },
  { key: 'direction', label: 'IN / OUT', width: 10, align: 'center', kind: 'code' },
  { key: 'from_location', label: 'From (Source)', width: 24, align: 'left', kind: 'text' },
  { key: 'to_location', label: 'To (Destination)', width: 24, align: 'left', kind: 'text' },
  { key: 'partner_name', label: 'Donor / Partner', width: 18, align: 'center', kind: 'text' },
  { key: 'reference_no', label: 'Ref / TXN No', width: 17, align: 'center', kind: 'code' },
  { key: 'sign', label: 'Sign (+/-)', width: 10, align: 'center', kind: 'sign' },
  { key: 'qty', label: 'Quantity', width: 13, align: 'right', kind: 'qty' },
  { key: 'running_balance', label: 'Running Balance', width: 15, align: 'right', kind: 'balance' },
  { key: 'remarks', label: 'Remarks', width: 28, align: 'left', kind: 'text' },
  { key: 'operator', label: 'Logged By', width: 14, align: 'center', kind: 'text' },
];

export const VIEW_TAB_LABELS: Record<TxHistoryViewTab, string> = {
  general: 'General Transaction History (All Latest)',
  dp_wise: 'DP-Wise Transaction History',
  wh_wise: 'Warehouse-Wise Transaction History',
  product_wise: 'Product-Wise Transaction History',
  dp_manifest: 'DP & Manifest-Wise Transaction History',
  manifest_type_flat: 'Manifest Type + DP + Manifest Flat Ledger',
};

export function getGmt6WallParts(iso?: string | null) {
  if (!iso) return null;
  const dt = new Date(iso);
  if (isNaN(dt.getTime())) return null;
  const shifted = new Date(dt.getTime() + 6 * 60 * 60 * 1000);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hours: shifted.getUTCHours(),
    minutes: shifted.getUTCMinutes(),
    seconds: shifted.getUTCSeconds(),
  };
}

/** True native Excel Date object for GMT+6 date (enables native Year -> Month -> Day Excel filtering) */
export function toExcelGmt6Date(iso?: string | null): Date | string {
  const p = getGmt6WallParts(iso);
  if (!p) return '-';
  return new Date(Date.UTC(p.year, p.month - 1, p.day, 0, 0, 0));
}

/** True native Excel Time fraction [0..1) for GMT+6 wall time (enables native Excel time sorting/filtering) */
export function toExcelGmt6Time(iso?: string | null): number | string {
  const p = getGmt6WallParts(iso);
  if (!p) return '-';
  return (p.hours * 3600 + p.minutes * 60 + p.seconds) / 86400;
}

function formatDateOnlyGmt6(iso?: string | null): string {
  if (!iso) return '-';
  const dt = new Date(iso);
  if (isNaN(dt.getTime())) return String(iso).slice(0, 10);
  return dt.toLocaleDateString('en-GB', {
    timeZone: 'Asia/Dhaka',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatTimeOnlyGmt6(iso?: string | null): string {
  if (!iso) return '-';
  const dt = new Date(iso);
  if (isNaN(dt.getTime())) return '';
  return dt.toLocaleTimeString('en-GB', {
    timeZone: 'Asia/Dhaka',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

function colIndexToLetter(colIdx1Based: number): string {
  let n = colIdx1Based;
  let letters = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters;
}

function getTxCellValueForExcel(
  tx: StockTransactionItem,
  key: string,
  sl: number
): string | number | Date {
  switch (key) {
    case 'sl':
      return sl;
    case 'tx_date':
      return toExcelGmt6Date(tx.created_at);
    case 'tx_time':
      return toExcelGmt6Time(tx.created_at);
    case 'dp_name':
      return tx.dp_name || '-';
    case 'wh_code':
      return tx.warehouse_code || '-';
    case 'wh_name':
      return tx.warehouse_name || '-';
    case 'manifest_type':
      return tx.manifest_type || '-';
    case 'manifest_title':
      return tx.manifest_title || '-';
    case 'prod_code':
      return tx.product_code || '-';
    case 'prod_name':
      return tx.product_name || '-';
    case 'unit':
      return tx.unit_type || 'pcs';
    case 'display_type':
      return tx.display_type || '-';
    case 'direction':
      return tx.direction;
    case 'from_location':
      return tx.from_location || '-';
    case 'to_location':
      return tx.to_location || '-';
    case 'partner_name':
      return tx.partner_name || '-';
    case 'reference_no':
      return tx.reference_no || '-';
    case 'sign':
      return tx.direction === 'IN' ? '+' : '-';
    case 'qty':
      return Math.abs(Number(tx.quantity) || 0);
    case 'running_balance':
      return Number(tx.running_balance) || 0;
    case 'remarks':
      return tx.remarks || '-';
    case 'operator':
      return tx.operator || '-';
    default:
      return '-';
  }
}

function getTxCellValueForPdf(tx: StockTransactionItem, key: string, sl: number): string {
  switch (key) {
    case 'sl':
      return String(sl);
    case 'tx_date':
      return formatDateOnlyGmt6(tx.created_at);
    case 'tx_time':
      return formatTimeOnlyGmt6(tx.created_at);
    case 'sign':
      return tx.direction === 'IN' ? '+' : '-';
    case 'qty':
      return Math.abs(Number(tx.quantity) || 0).toLocaleString();
    case 'running_balance':
      return (Number(tx.running_balance) || 0).toLocaleString();
    default: {
      const v = getTxCellValueForExcel(tx, key, sl);
      return String(v);
    }
  }
}

interface TransactionExportModalProps {
  open: boolean;
  initialFormat: 'excel' | 'pdf';
  activeViewTab: TxHistoryViewTab;
  orderedForCurrentView: StockTransactionItem[];
  chronologicalRows: StockTransactionItem[];
  periodLabel: string;
  filterSummary: string;
  fileDateTag: string;
  onClose: () => void;
  onExportDone: (info: { format: 'excel' | 'pdf'; rowCount: number; colCount: number }) => void;
}

export default function TransactionExportModal({
  open,
  initialFormat,
  activeViewTab,
  orderedForCurrentView,
  chronologicalRows,
  periodLabel,
  filterSummary,
  fileDateTag,
  onClose,
  onExportDone,
}: TransactionExportModalProps) {
  const [format, setFormat] = useState<'excel' | 'pdf'>(initialFormat);
  const [arrangement, setArrangement] = useState<'current_view' | 'chronological'>('current_view');
  const [includeSummarySheet, setIncludeSummarySheet] = useState<boolean>(true);
  const [selectedKeys, setSelectedKeys] = useState<string[]>(() =>
    ALL_TX_EXPORT_COLUMNS.map((c) => c.key)
  );
  const [isExporting, setIsExporting] = useState<boolean>(false);

  useEffect(() => {
    if (open) {
      setFormat(initialFormat);
    }
  }, [open, initialFormat]);

  if (!open) return null;

  const activeCols = ALL_TX_EXPORT_COLUMNS.filter((c) => selectedKeys.includes(c.key));
  const targetRows =
    arrangement === 'current_view' ? orderedForCurrentView : chronologicalRows;

  const toggleCol = (key: string) => {
    setSelectedKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const applyPreset = (kind: 'all' | 'manifest_audit' | 'compact') => {
    if (kind === 'all') {
      setSelectedKeys(ALL_TX_EXPORT_COLUMNS.map((c) => c.key));
    } else if (kind === 'manifest_audit') {
      setSelectedKeys([
        'sl',
        'tx_date',
        'tx_time',
        'manifest_type',
        'dp_name',
        'manifest_title',
        'wh_name',
        'prod_code',
        'prod_name',
        'display_type',
        'from_location',
        'to_location',
        'sign',
        'qty',
        'running_balance',
        'reference_no',
      ]);
    } else {
      setSelectedKeys([
        'sl',
        'tx_date',
        'tx_time',
        'dp_name',
        'wh_name',
        'prod_code',
        'prod_name',
        'display_type',
        'from_location',
        'to_location',
        'sign',
        'qty',
        'running_balance',
      ]);
    }
  };

  const runExcelExport = async () => {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'NGO Distribution System';
    workbook.created = new Date();

    const sheet = workbook.addWorksheet('Transaction History', {
      views: [{ state: 'frozen', ySplit: 3 }],
      pageSetup: {
        paperSize: activeCols.length > 13 ? 8 : 9,
        orientation: 'landscape',
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 0,
      },
    });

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

    sheet.columns = activeCols.map((c) => ({ key: c.key, width: c.width }));
    const lastColLetter = colIndexToLetter(activeCols.length);

    let totalIn = 0;
    let totalOut = 0;
    let totalAbsQty = 0;
    targetRows.forEach((tx) => {
      const q = Math.abs(Number(tx.quantity) || 0);
      totalAbsQty += q;
      if (tx.direction === 'IN') totalIn += q;
      else totalOut += q;
    });
    const netQty = totalIn - totalOut;

    // Row 1: Title Banner
    const r1 = sheet.addRow([
      `WAREHOUSE TRANSACTION HISTORY — ${
        arrangement === 'current_view' ? VIEW_TAB_LABELS[activeViewTab] : 'All Chronological'
      }`,
    ]);
    sheet.mergeCells(`A1:${lastColLetter}1`);
    r1.height = 28;
    const c1 = sheet.getCell('A1');
    c1.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FFFFFFFF' } };
    c1.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    c1.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

    // Row 2: Metadata Banner
    const r2 = sheet.addRow([
      `Period: ${periodLabel}   |   ${filterSummary}   |   Records: ${targetRows.length}   |   Total IN: ${totalIn.toLocaleString()}   |   Total OUT: ${totalOut.toLocaleString()}   |   Net: ${netQty.toLocaleString()}`,
    ]);
    sheet.mergeCells(`A2:${lastColLetter}2`);
    r2.height = 20;
    const c2 = sheet.getCell('A2');
    c2.font = { name: 'Calibri', size: 9.5, italic: true, color: { argb: 'FFE2E8F0' } };
    c2.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
    c2.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

    // Row 3: Colored Column Headers (AutoFilter Target)
    const headerRow = sheet.addRow(activeCols.map((c) => c.label));
    headerRow.height = 30;
    activeCols.forEach((col, idx) => {
      const cell = headerRow.getCell(idx + 1);
      let bg = 'FF1E293B';
      if (col.key === 'dp_name' || col.key === 'manifest_type' || col.key === 'manifest_title') {
        bg = 'FF4338CA';
      } else if (col.key === 'display_type' || col.key === 'direction') {
        bg = 'FF0369A1';
      } else if (col.key === 'sign' || col.key === 'qty' || col.key === 'running_balance') {
        bg = 'FF047857';
      }
      cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
      cell.alignment = {
        vertical: 'middle',
        horizontal: col.align === 'left' ? 'left' : col.align === 'right' ? 'right' : 'center',
        wrapText: true,
      };
      cell.border = strongBorder;
    });

    const firstDataRow = 4;
    targetRows.forEach((tx, idx) => {
      const values = activeCols.map((c) => getTxCellValueForExcel(tx, c.key, idx + 1));
      const row = sheet.addRow(values);
      row.height = 23;
      const isEven = idx % 2 === 0;
      const baseBg = isEven ? 'FFFFFFFF' : 'FFF8FAFC';

      activeCols.forEach((col, cIdx) => {
        const cell = row.getCell(cIdx + 1);
        cell.border = thinBorder;

        let bg = baseBg;
        let color = 'FF0F172A';
        let bold = false;

        if (col.kind === 'date') {
          bold = true;
          color = 'FF334155';
          if (cell.value instanceof Date) {
            cell.numFmt = 'dd-mmm-yyyy';
          }
        } else if (col.kind === 'time') {
          color = 'FF475569';
          if (typeof cell.value === 'number') {
            cell.numFmt = 'hh:mm AM/PM';
          }
        } else if (col.key === 'display_type') {
          bold = true;
          if (tx.category === 'entry') {
            bg = 'FFECFDF5';
            color = 'FF047857';
          } else if (tx.category === 'transfer_in') {
            bg = 'FFECFEFF';
            color = 'FF0E7490';
          } else if (tx.category === 'transfer_out') {
            bg = 'FFEEF2FF';
            color = 'FF3730A3';
          } else if (tx.category === 'distribution') {
            bg = 'FFFFFBEB';
            color = 'FFB45309';
          } else if (tx.category === 'damage') {
            bg = 'FFFFF1F2';
            color = 'FFBE123C';
          }
        } else if (col.key === 'direction') {
          bold = true;
          bg = tx.direction === 'IN' ? 'FFDCFCE7' : 'FFFFE4E6';
          color = tx.direction === 'IN' ? 'FF047857' : 'FFBE123C';
        } else if (col.key === 'sign') {
          bold = true;
          bg = tx.direction === 'IN' ? 'FFDCFCE7' : 'FFFFE4E6';
          color = tx.direction === 'IN' ? 'FF047857' : 'FFBE123C';
        } else if (col.key === 'qty') {
          bold = true;
          bg = tx.direction === 'IN' ? 'FFF0FDF4' : 'FFFFF1F2';
          color = tx.direction === 'IN' ? 'FF047857' : 'FFBE123C';
          cell.numFmt = '#,##0';
        } else if (col.key === 'running_balance') {
          bold = true;
          bg = isEven ? 'FFEEF2FF' : 'FFE0E7FF';
          color = 'FF3730A3';
          cell.numFmt = '#,##0';
        } else if (col.key === 'manifest_type' && tx.manifest_type !== 'Warehouse Ops') {
          bold = true;
          color = 'FF4338CA';
        } else if (col.kind === 'code') {
          bold = true;
          color = 'FF334155';
        }

        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
        cell.font = {
          name: col.kind === 'code' ? 'Consolas' : 'Calibri',
          size: col.key === 'sign' ? 11.5 : 10,
          bold: bold || col.key === 'prod_name',
          color: { argb: color },
        };
        cell.alignment = {
          vertical: 'middle',
          horizontal: col.align === 'left' ? 'left' : col.align === 'right' ? 'right' : 'center',
          wrapText: true,
        };
      });
    });

    const lastDataRow = firstDataRow + targetRows.length - 1;
    sheet.autoFilter = {
      from: { row: 3, column: 1 },
      to: { row: lastDataRow, column: activeCols.length },
    };

    // Grand Total Row with SUBTOTAL(109, ...) on unsigned Quantity
    const totalVals = activeCols.map((c, idx) => {
      if (idx === 0) return 'TOTAL';
      if (c.key === 'prod_name') return `${targetRows.length} Record(s)`;
      if (c.key === 'display_type') {
        return `IN: ${totalIn.toLocaleString()} | OUT: ${totalOut.toLocaleString()}`;
      }
      if (c.key === 'sign') return 'SUM';
      if (c.key === 'qty') {
        const ltr = colIndexToLetter(idx + 1);
        return {
          formula: `SUBTOTAL(109,${ltr}${firstDataRow}:${ltr}${lastDataRow})`,
          result: totalAbsQty,
        };
      }
      return '';
    });

    const tRow = sheet.addRow(totalVals);
    tRow.height = 28;
    tRow.eachCell((cell, colNum) => {
      const spec = activeCols[colNum - 1];
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
      cell.border = strongBorder;
      cell.font = {
        name: 'Calibri',
        size: 10.5,
        bold: true,
        color: {
          argb: spec?.key === 'qty' ? 'FF34D399' : 'FFFFFFFF',
        },
      };
      cell.alignment = {
        vertical: 'middle',
        horizontal: spec?.align === 'right' ? 'right' : colNum === 1 ? 'center' : 'left',
      };
      if (spec?.key === 'qty') cell.numFmt = '#,##0';
    });

    // Optional Sheet 2: Grouped Summary Breakdown (Supports WH-Wise, DP-Wise, Product-Wise & Manifest Views)
    if (includeSummarySheet) {
      const sumSheet = workbook.addWorksheet('Grouped Summary', {
        views: [{ state: 'frozen', ySplit: 3 }],
      });

      const summaryModeLabel =
        activeViewTab === 'product_wise'
          ? 'Product'
          : activeViewTab === 'wh_wise'
          ? 'Warehouse'
          : activeViewTab === 'dp_manifest' || activeViewTab === 'manifest_type_flat'
          ? 'Manifest Type & Manifest'
          : 'Distribution Point (DP)';

      sumSheet.columns = [
        { key: 'sl', width: 7 },
        { key: 'grp1', width: 28 },
        { key: 'grp2', width: 32 },
        { key: 'tx_count', width: 14 },
        { key: 'total_in', width: 16 },
        { key: 'total_out', width: 16 },
        { key: 'net', width: 16 },
      ];

      const sR1 = sumSheet.addRow([`TRANSACTION SUMMARY BY ${summaryModeLabel.toUpperCase()}`]);
      sumSheet.mergeCells('A1:G1');
      sR1.height = 26;
      sumSheet.getCell('A1').font = { name: 'Calibri', size: 12, bold: true, color: { argb: 'FFFFFFFF' } };
      sumSheet.getCell('A1').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF312E81' } };
      sumSheet.getCell('A1').alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

      const sR2 = sumSheet.addRow([`Period: ${periodLabel}  |  ${filterSummary}`]);
      sumSheet.mergeCells('A2:G2');
      sR2.height = 19;
      sumSheet.getCell('A2').font = { name: 'Calibri', size: 9.5, italic: true, color: { argb: 'FFE2E8F0' } };
      sumSheet.getCell('A2').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
      sumSheet.getCell('A2').alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

      const sHead = sumSheet.addRow([
        'SL',
        activeViewTab === 'product_wise'
          ? 'Product Code'
          : activeViewTab === 'wh_wise'
          ? 'Warehouse Code'
          : activeViewTab === 'manifest_type_flat'
          ? 'Manifest Type'
          : 'Distribution Point',
        activeViewTab === 'product_wise'
          ? 'Product Name'
          : activeViewTab === 'wh_wise'
          ? 'Warehouse Name'
          : activeViewTab === 'dp_manifest' || activeViewTab === 'manifest_type_flat'
          ? 'Manifest Title'
          : 'Primary Warehouse(s)',
        'Transactions',
        'Total IN',
        'Total OUT',
        'Net Change',
      ]);
      sHead.height = 26;
      sHead.eachCell((cell) => {
        cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
        cell.border = strongBorder;
      });

      const acc = new Map<
        string,
        { g1: string; g2: string; count: number; inQty: number; outQty: number }
      >();

      for (const tx of targetRows) {
        let key = '';
        let g1 = '';
        let g2 = '';
        if (activeViewTab === 'product_wise') {
          key = tx.product_id;
          g1 = tx.product_code || '-';
          g2 = tx.product_name;
        } else if (activeViewTab === 'wh_wise') {
          key = tx.warehouse_id;
          g1 = tx.warehouse_code || '-';
          g2 = tx.warehouse_name;
        } else if (activeViewTab === 'dp_manifest') {
          key = `${tx.dp_id}__${tx.manifest_title}`;
          g1 = tx.dp_name;
          g2 = tx.manifest_title;
        } else if (activeViewTab === 'manifest_type_flat') {
          key = `${tx.manifest_type}__${tx.dp_name}__${tx.manifest_title}`;
          g1 = `${tx.manifest_type} (${tx.dp_name})`;
          g2 = tx.manifest_title;
        } else {
          key = tx.dp_id;
          g1 = tx.dp_name;
          g2 = tx.warehouse_name;
        }

        const cur = acc.get(key) || { g1, g2, count: 0, inQty: 0, outQty: 0 };
        cur.count += 1;
        const q = Math.abs(Number(tx.quantity) || 0);
        if (tx.direction === 'IN') cur.inQty += q;
        else cur.outQty += q;
        acc.set(key, cur);
      }

      const sumList = Array.from(acc.values()).sort((a, b) =>
        a.g1.localeCompare(b.g1, undefined, { numeric: true })
      );
      const sFirst = 4;
      sumList.forEach((s, i) => {
        const rn = sFirst + i;
        const row = sumSheet.addRow([
          i + 1,
          s.g1,
          s.g2,
          s.count,
          s.inQty,
          s.outQty,
          { formula: `E${rn}-F${rn}`, result: s.inQty - s.outQty },
        ]);
        row.height = 22;
        row.eachCell((cell, cn) => {
          cell.border = thinBorder;
          cell.font = {
            name: 'Calibri',
            size: 10,
            bold: cn >= 4,
            color: {
              argb: cn === 5 ? 'FF047857' : cn === 6 ? 'FFBE123C' : 'FF0F172A',
            },
          };
          cell.alignment = {
            vertical: 'middle',
            horizontal: cn === 1 ? 'center' : cn >= 4 ? 'right' : 'left',
          };
          if (cn >= 4) cell.numFmt = '#,##0';
        });
      });

      const sLast = sFirst + sumList.length - 1;
      if (sumList.length > 0) {
        const stRow = sumSheet.addRow([
          'TOTAL',
          `${sumList.length} Group(s)`,
          '',
          { formula: `SUM(D${sFirst}:D${sLast})`, result: targetRows.length },
          { formula: `SUM(E${sFirst}:E${sLast})`, result: totalIn },
          { formula: `SUM(F${sFirst}:F${sLast})`, result: totalOut },
          { formula: `SUM(G${sFirst}:G${sLast})`, result: netQty },
        ]);
        stRow.height = 26;
        stRow.eachCell((cell, cn) => {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
          cell.font = {
            name: 'Calibri',
            size: 10.5,
            bold: true,
            color: {
              argb: cn === 5 ? 'FF34D399' : cn === 6 ? 'FFFB7185' : 'FFFFFFFF',
            },
          };
          cell.alignment = { vertical: 'middle', horizontal: cn >= 4 ? 'right' : 'left' };
          if (cn >= 4) cell.numFmt = '#,##0';
        });
      }
    }

    const buffer = await workbook.xlsx.writeBuffer();
    saveAs(
      new Blob([buffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      }),
      `Transaction_History_${activeViewTab}_${fileDateTag}.xlsx`
    );
  };

  const runPdfExport = () => {
    const pageFormat = activeCols.length > 11 ? 'a3' : 'a4';
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: pageFormat });

    let totalIn = 0;
    let totalOut = 0;
    let totalAbsQty = 0;
    targetRows.forEach((tx) => {
      const q = Math.abs(Number(tx.quantity) || 0);
      totalAbsQty += q;
      if (tx.direction === 'IN') totalIn += q;
      else totalOut += q;
    });
    const netQty = totalIn - totalOut;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(15, 23, 42);
    doc.text(
      `Warehouse Transaction History — ${
        arrangement === 'current_view' ? VIEW_TAB_LABELS[activeViewTab] : 'All Chronological'
      }`,
      12,
      13
    );

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(71, 85, 105);
    doc.text(
      `Period: ${periodLabel}  |  Records: ${targetRows.length}  |  Total IN: ${totalIn.toLocaleString()}  |  Total OUT: ${totalOut.toLocaleString()}  |  Net: ${netQty.toLocaleString()}`,
      12,
      19
    );

    const head = [activeCols.map((c) => c.label)];
    const body = targetRows.map((tx, idx) =>
      activeCols.map((c) => getTxCellValueForPdf(tx, c.key, idx + 1))
    );

    const foot = [
      activeCols.map((c, idx) => {
        if (idx === 0) return 'TOTAL';
        if (c.key === 'prod_name') return `${targetRows.length} Txns`;
        if (c.key === 'sign') return 'SUM';
        if (c.key === 'qty') return totalAbsQty.toLocaleString();
        return '';
      }),
    ];

    const colStyles: Record<number, any> = {};
    activeCols.forEach((c, idx) => {
      colStyles[idx] = {
        halign: c.align,
        fontStyle:
          c.key === 'sign' ||
          c.key === 'qty' ||
          c.key === 'running_balance' ||
          c.key === 'display_type'
            ? 'bold'
            : 'normal',
      };
    });

    const fontSize = activeCols.length > 16 ? 5.8 : activeCols.length > 11 ? 6.6 : 7.3;

    autoTable(doc, {
      head,
      body,
      foot,
      startY: 23,
      margin: { left: 8, right: 8, bottom: 10 },
      theme: 'grid',
      styles: {
        fontSize,
        cellPadding: 1.5,
        overflow: 'linebreak',
        valign: 'middle',
        textColor: [15, 23, 42],
      },
      headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], fontStyle: 'bold' },
      footStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: colStyles,
      didParseCell: (data) => {
        if (data.section === 'body') {
          const spec = activeCols[data.column.index];
          const rowTx = targetRows[data.row.index];
          if (!rowTx) return;
          if (spec?.key === 'sign' || spec?.key === 'qty') {
            data.cell.styles.textColor =
              rowTx.direction === 'IN' ? [5, 150, 105] : [225, 29, 72];
          }
        }
      },
    });

    doc.save(`Transaction_History_${activeViewTab}_${fileDateTag}.pdf`);
  };

  const handleRunExport = async () => {
    if (activeCols.length === 0 || targetRows.length === 0) return;
    setIsExporting(true);
    try {
      if (format === 'excel') {
        await runExcelExport();
      } else {
        runPdfExport();
      }
      onClose();
      onExportDone({
        format,
        rowCount: targetRows.length,
        colCount: activeCols.length,
      });
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[125] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-3 sm:p-4"
      onClick={() => !isExporting && onClose()}
    >
      <div
        className="bg-white w-full max-w-3xl rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 bg-gradient-to-r from-slate-950 via-indigo-950 to-emerald-950 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center text-emerald-300 shrink-0">
              {format === 'excel' ? <FileSpreadsheet size={18} /> : <FileText size={18} />}
            </span>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-black truncate">
                Interactive Transaction Export Studio
              </h3>
              <p className="text-[11px] text-indigo-200/85 font-semibold truncate">
                Native Excel Date/Time, আলাদা Sign (+/-) কলাম ও সাইন-মুক্ত Quantity
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isExporting}
            onClick={onClose}
            className="p-2 rounded-xl bg-white/15 hover:bg-white/25 text-white cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        <div className="p-5 overflow-y-auto flex-1 space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
              <span className="block text-[10px] font-black uppercase text-slate-500">
                1. Export File Format
              </span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setFormat('excel')}
                  className={`py-2 px-3 rounded-xl font-black border inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
                    format === 'excel'
                      ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-emerald-50'
                  }`}
                >
                  <FileSpreadsheet size={14} />
                  <span>Excel (.xlsx)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setFormat('pdf')}
                  className={`py-2 px-3 rounded-xl font-black border inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
                    format === 'pdf'
                      ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-rose-50'
                  }`}
                >
                  <FileText size={14} />
                  <span>PDF (.pdf)</span>
                </button>
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
              <span className="block text-[10px] font-black uppercase text-slate-500">
                2. Row Arrangement Order
              </span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setArrangement('current_view')}
                  className={`py-2 px-2.5 rounded-xl font-black border inline-flex items-center justify-center gap-1 text-[11px] transition cursor-pointer ${
                    arrangement === 'current_view'
                      ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-indigo-50'
                  }`}
                >
                  <Layers size={13} />
                  <span>Current Tab View</span>
                </button>
                <button
                  type="button"
                  onClick={() => setArrangement('chronological')}
                  className={`py-2 px-2.5 rounded-xl font-black border inline-flex items-center justify-center gap-1 text-[11px] transition cursor-pointer ${
                    arrangement === 'chronological'
                      ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  <Columns size={13} />
                  <span>Flat Latest First</span>
                </button>
              </div>
            </div>
          </div>

          {format === 'excel' && (
            <label className="flex items-center gap-2.5 p-3 rounded-2xl bg-emerald-50/70 border border-emerald-200 font-extrabold text-emerald-950 cursor-pointer">
              <input
                type="checkbox"
                checked={includeSummarySheet}
                onChange={(e) => setIncludeSummarySheet(e.target.checked)}
                className="w-4 h-4 accent-emerald-600 rounded"
              />
              <span>
                Include 2nd Excel Sheet: Grouped Summary Breakdown (IN, OUT, Net Totals with live
                SUM formulas)
              </span>
            </label>
          )}

          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-black text-slate-800 uppercase text-[10.5px]">
                3. Choose Columns to Export ({activeCols.length}/{ALL_TX_EXPORT_COLUMNS.length})
              </span>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => applyPreset('all')}
                  className="px-2.5 py-1 rounded-lg bg-slate-900 text-white font-black text-[10.5px] cursor-pointer"
                >
                  Select All
                </button>
                <button
                  type="button"
                  onClick={() => applyPreset('manifest_audit')}
                  className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-800 border border-indigo-200 font-black text-[10.5px] hover:bg-indigo-100 cursor-pointer"
                >
                  Manifest Audit Preset
                </button>
                <button
                  type="button"
                  onClick={() => applyPreset('compact')}
                  className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 border border-slate-300 font-black text-[10.5px] hover:bg-slate-200 cursor-pointer"
                >
                  Compact Essential
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 p-3 rounded-2xl bg-slate-50 border border-slate-200 max-h-60 overflow-y-auto">
              {ALL_TX_EXPORT_COLUMNS.map((col) => {
                const checked = selectedKeys.includes(col.key);
                return (
                  <label
                    key={col.key}
                    className={`flex items-center gap-2 px-2.5 py-2 rounded-xl border font-bold cursor-pointer transition select-none ${
                      checked
                        ? 'bg-white border-indigo-300 text-slate-900 shadow-2xs'
                        : 'bg-slate-100/60 border-slate-200 text-slate-400'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleCol(col.key)}
                      className="w-3.5 h-3.5 accent-indigo-600 rounded shrink-0"
                    />
                    <span className="truncate">{col.label}</span>
                  </label>
                );
              })}
            </div>
          </div>
        </div>

        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <span className="text-[11px] font-bold text-slate-600">
            Ready to export <strong className="text-slate-950">{targetRows.length}</strong> row(s) ×{' '}
            <strong className="text-indigo-700">{activeCols.length}</strong> column(s)
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isExporting}
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-300 bg-white font-bold text-xs cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isExporting || activeCols.length === 0 || targetRows.length === 0}
              onClick={handleRunExport}
              className={`inline-flex items-center gap-1.5 px-5 py-2 rounded-xl text-white font-black text-xs shadow-md disabled:opacity-45 cursor-pointer ${
                format === 'excel'
                  ? 'bg-gradient-to-r from-emerald-600 to-teal-600 hover:brightness-110'
                  : 'bg-gradient-to-r from-rose-600 to-red-600 hover:brightness-110'
              }`}
            >
              {isExporting ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
              <span>
                {isExporting
                  ? 'Generating File...'
                  : format === 'excel'
                  ? 'Download Excel (.xlsx)'
                  : 'Download PDF (.pdf)'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}