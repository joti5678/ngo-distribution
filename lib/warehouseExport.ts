import ExcelJS from 'exceljs';
import { saveAs } from 'file-saver';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

export interface WarehouseExportColumn {
  key: string;
  header: string;
  width: number;
  align?: 'left' | 'center' | 'right';
  type?: 'text' | 'date' | 'time' | 'number' | 'sign' | 'status' | 'code';
  /** true হলে Excel-এ গ্র্যান্ড টোটাল রো-তে অটো SUM ফর্মুলা যুক্ত হবে */
  sumTotal?: boolean;
  /** PDF-এ কলাম দেখাবেন কি না (ডিফল্ট true) */
  includeInPdf?: boolean;
  pdfWidth?: number;
}

export interface WarehouseExportConfig {
  fileNameBase: string;
  sheetName: string;
  title: string;
  subtitle: string;
  accentArgb: string; // e.g. 'FF059669' (Emerald), 'FF312E81' (Indigo), 'FFBE123C' (Rose)
  pdfHeaderRgb: [number, number, number];
  columns: WarehouseExportColumn[];
  rows: Record<string, any>[];
}

/** GMT+6 আজকের তারিখ (YYYY-MM-DD) */
export function getExportTodayGmt6(): string {
  const shifted = new Date(Date.now() + 6 * 60 * 60 * 1000);
  const yyyy = shifted.getUTCFullYear();
  const mm = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(shifted.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

/** GMT+6 বর্তমান তারিখ ও সময় ডিসপ্লে */
export function getExportNowDisplayGmt6(): string {
  const shifted = new Date(Date.now() + 6 * 60 * 60 * 1000);
  const yyyy = shifted.getUTCFullYear();
  const mm = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(shifted.getUTCDate()).padStart(2, '0');
  const hh24 = shifted.getUTCHours();
  const min = String(shifted.getUTCMinutes()).padStart(2, '0');
  const ampm = hh24 >= 12 ? 'PM' : 'AM';
  const hh12 = String(hh24 % 12 || 12).padStart(2, '0');
  return `${dd}/${mm}/${yyyy}, ${hh12}:${min} ${ampm} (GMT+6)`;
}

/** ISO স্ট্রিং বা YYYY-MM-DD থেকে নেটিভ Excel Date অবজেক্ট (GMT+6) */
export function toNativeExcelDateGmt6(iso?: string | null): Date | string {
  if (!iso) return '-';
  const raw = String(iso).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const [y, m, d] = raw.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d, 0, 0, 0));
  }
  const dt = new Date(raw);
  if (isNaN(dt.getTime())) return '-';
  const shifted = new Date(dt.getTime() + 6 * 60 * 60 * 1000);
  return new Date(
    Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate(), 0, 0, 0)
  );
}

/** ISO স্ট্রিং থেকে নেটিভ Excel Time ভগ্নাংশ (0..1, GMT+6) */
export function toNativeExcelTimeGmt6(iso?: string | null): number | string {
  if (!iso) return '-';
  const dt = new Date(String(iso).trim());
  if (isNaN(dt.getTime())) return '-';
  const shifted = new Date(dt.getTime() + 6 * 60 * 60 * 1000);
  const secs =
    shifted.getUTCHours() * 3600 +
    shifted.getUTCMinutes() * 60 +
    shifted.getUTCSeconds();
  return secs / 86400;
}

/** পিডিএফ ডিসপ্লের জন্য GMT+6 তারিখ (DD/MM/YYYY) */
export function formatPdfDateGmt6(iso?: string | null): string {
  if (!iso) return '-';
  const raw = String(iso).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const [y, m, d] = raw.split('-');
    return `${d}/${m}/${y}`;
  }
  const dt = new Date(raw);
  if (isNaN(dt.getTime())) return '-';
  const shifted = new Date(dt.getTime() + 6 * 60 * 60 * 1000);
  const yyyy = shifted.getUTCFullYear();
  const mm = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(shifted.getUTCDate()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy}`;
}

/** পিডিএফ ডিসপ্লের জন্য GMT+6 সময় (hh:mm AM/PM) */
export function formatPdfTimeGmt6(iso?: string | null): string {
  if (!iso) return '-';
  const dt = new Date(String(iso).trim());
  if (isNaN(dt.getTime())) return '-';
  const shifted = new Date(dt.getTime() + 6 * 60 * 60 * 1000);
  const hh24 = shifted.getUTCHours();
  const min = String(shifted.getUTCMinutes()).padStart(2, '0');
  const ampm = hh24 >= 12 ? 'PM' : 'AM';
  const hh12 = String(hh24 % 12 || 12).padStart(2, '0');
  return `${hh12}:${min} ${ampm}`;
}

function colIndexToLetter(colNum: number): string {
  let letter = '';
  let n = colNum;
  while (n > 0) {
    const rem = (n - 1) % 26;
    letter = String.fromCharCode(65 + rem) + letter;
    n = Math.floor((n - 1) / 26);
  }
  return letter;
}

/**
 * প্রিমিয়াম স্টাইল্ড ExcelJS ওয়ার্কবুক এক্সপোর্ট
 * - নেটিভ Excel Date (dd-mmm-yyyy) ও Time (hh:mm AM/PM)
 * - আলাদা Sign (+/-), Qty, Cancelled Qty, Final Stock কলাম
 * - অটো SUM ফর্মুলা ও ক্যান্সেল্ড রো হাইলাইট
 */
export async function exportWarehouseExcel(config: WarehouseExportConfig): Promise<void> {
  if (config.rows.length === 0) return;

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'ACTED Distribution System';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet(config.sheetName.slice(0, 31), {
    views: [{ state: 'frozen', ySplit: 4 }],
    pageSetup: {
      paperSize: 9,
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
  });

  const colCount = config.columns.length;
  const lastColLetter = colIndexToLetter(colCount);

  sheet.columns = config.columns.map((c) => ({ key: c.key, width: c.width }));

  const thinBorder: Partial<ExcelJS.Borders> = {
    top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  };
  const headerBorder: Partial<ExcelJS.Borders> = {
    top: { style: 'medium', color: { argb: 'FF0F172A' } },
    left: { style: 'thin', color: { argb: 'FF475569' } },
    bottom: { style: 'medium', color: { argb: 'FF0F172A' } },
    right: { style: 'thin', color: { argb: 'FF475569' } },
  };

  // Row 1: Main Title
  const r1 = sheet.addRow([config.title.toUpperCase()]);
  sheet.mergeCells(`A1:${lastColLetter}1`);
  r1.height = 28;
  const c1 = sheet.getCell('A1');
  c1.font = { name: 'Calibri', size: 13.5, bold: true, color: { argb: 'FFFFFFFF' } };
  c1.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
  c1.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

  // Row 2: Subtitle + Generated Time
  const r2 = sheet.addRow([`${config.subtitle}  |  Generated: ${getExportNowDisplayGmt6()}`]);
  sheet.mergeCells(`A2:${lastColLetter}2`);
  r2.height = 20;
  const c2 = sheet.getCell('A2');
  c2.font = { name: 'Calibri', size: 9.5, italic: true, color: { argb: 'FFE2E8F0' } };
  c2.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
  c2.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

  // Row 3: Spacer
  const r3 = sheet.addRow([]);
  r3.height = 6;

  // Row 4: Table Headers
  const headerRow = sheet.addRow(config.columns.map((c) => c.header));
  headerRow.height = 28;
  headerRow.eachCell((cell) => {
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: config.accentArgb } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = headerBorder;
  });

  const firstDataRowIdx = 5;

  // Data Rows
  config.rows.forEach((rawRow, idx) => {
    const statusText = String(rawRow.status || 'Completed');
    const isCancelled = statusText.toLowerCase() === 'cancelled';

    const rowValues = config.columns.map((col) => {
      const val = rawRow[col.key];
      if (col.type === 'date') return toNativeExcelDateGmt6(val);
      if (col.type === 'time') return toNativeExcelTimeGmt6(val);
      if (col.type === 'number') {
        if (val === null || val === undefined || val === '' || val === '-') return '';
        const n = Number(val);
        return Number.isFinite(n) ? n : '';
      }
      return val ?? '-';
    });

    const row = sheet.addRow(rowValues);
    row.height = 22;
    const isEven = idx % 2 === 0;

    row.eachCell((cell, colNum) => {
      const colDef = config.columns[colNum - 1];
      cell.border = thinBorder;

      let bgArgb = isCancelled ? 'FFFFF1F2' : isEven ? 'FFFFFFFF' : 'FFF8FAFC';
      let fontColor = isCancelled ? 'FF9F1239' : 'FF0F172A';
      let isBold = false;

      if (colDef.type === 'sign') {
        isBold = true;
        const sv = String(cell.value || '').trim();
        if (sv === '+') {
          bgArgb = isCancelled ? 'FFF1F5F9' : 'FFECFDF5';
          fontColor = isCancelled ? 'FF64748B' : 'FF047857';
        } else if (sv === '-') {
          bgArgb = isCancelled ? 'FFF1F5F9' : 'FFFFF1F2';
          fontColor = isCancelled ? 'FF64748B' : 'FFBE123C';
        }
      } else if (colDef.type === 'status') {
        isBold = true;
        if (isCancelled) {
          bgArgb = 'FFFFE4E6';
          fontColor = 'FFBE123C';
        } else {
          bgArgb = 'FFECFDF5';
          fontColor = 'FF047857';
        }
      } else if (colDef.type === 'number') {
        isBold = true;
        if (colDef.key === 'cancelled_qty' && Number(cell.value || 0) > 0) {
          bgArgb = 'FFFFE4E6';
          fontColor = 'FFBE123C';
        } else if (colDef.key === 'final_stock' || colDef.key === 'source_final_stock' || colDef.key === 'dest_final_stock') {
          bgArgb = isCancelled ? 'FFF8FAFC' : 'FFEFF6FF';
          fontColor = isCancelled ? 'FF475569' : 'FF1D4ED8';
        }
      } else if (colDef.key === 'item_name') {
        isBold = true;
      }

      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bgArgb } };
      cell.font = {
        name: colDef.type === 'code' ? 'Consolas' : 'Calibri',
        size: 10,
        bold: isBold,
        strike: isCancelled && (colDef.key === 'item_name' || colDef.key === 'txn_id'),
        color: { argb: fontColor },
      };
      cell.alignment = {
        vertical: 'middle',
        horizontal:
          colDef.align ||
          (colDef.type === 'number'
            ? 'right'
            : colDef.type === 'date' ||
              colDef.type === 'time' ||
              colDef.type === 'sign' ||
              colDef.type === 'status' ||
              colDef.type === 'code'
            ? 'center'
            : 'left'),
        wrapText: true,
      };

      if (colDef.type === 'date' && cell.value instanceof Date) {
        cell.numFmt = 'dd-mmm-yyyy';
      } else if (colDef.type === 'time' && typeof cell.value === 'number') {
        cell.numFmt = 'hh:mm AM/PM';
      } else if (colDef.type === 'number' && typeof cell.value === 'number') {
        cell.numFmt = '#,##0';
      }
    });
  });

  const lastDataRowIdx = firstDataRowIdx + config.rows.length - 1;

  // Grand Total Row with native Excel SUM formulas
  const hasAnySum = config.columns.some((c) => c.sumTotal);
  if (hasAnySum) {
    const totalValues = config.columns.map((col, idx) => {
      if (idx === 0) return '';
      if (idx === 1) return 'GRAND TOTAL';
      if (idx === 2) return `${config.rows.length} Rows`;
      if (col.sumTotal) {
        const letter = colIndexToLetter(idx + 1);
        return { formula: `SUM(${letter}${firstDataRowIdx}:${letter}${lastDataRowIdx})` };
      }
      return '';
    });

    const totalRow = sheet.addRow(totalValues);
    totalRow.height = 25;
    totalRow.eachCell((cell, colNum) => {
      const colDef = config.columns[colNum - 1];
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
      cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FFFFFFFF' } };
      cell.border = headerBorder;
      cell.alignment = {
        vertical: 'middle',
        horizontal: colDef.type === 'number' ? 'right' : 'center',
      };
      if (colDef.sumTotal) {
        cell.numFmt = '#,##0';
      }
    });
  }

  sheet.autoFilter = {
    from: { row: 4, column: 1 },
    to: { row: lastDataRowIdx, column: colCount },
  };

  const buffer = await workbook.xlsx.writeBuffer();
  saveAs(
    new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    `${config.fileNameBase}_${getExportTodayGmt6()}.xlsx`
  );
}

/**
 * প্রফেশনাল ল্যান্ডস্কেপ PDF এক্সপোর্ট (আলাদা Date, Time, Item Code, Item Name, Sign, Qty, Cancelled Qty, Final Stock, Status)
 */
export function exportWarehousePdf(config: WarehouseExportConfig): void {
  if (config.rows.length === 0) return;

  const pdfCols = config.columns.filter((c) => c.includeInPdf !== false);
  const doc = new jsPDF('landscape', 'mm', 'a4');

  // Header Banner
  doc.setFillColor(15, 23, 42);
  doc.rect(10, 8, 277, 16, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12.5);
  doc.setTextColor(255, 255, 255);
  doc.text(config.title, 14, 15);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(203, 213, 225);
  doc.text(`${config.subtitle}  |  Generated: ${getExportNowDisplayGmt6()}`, 14, 20.5);

  const head = [pdfCols.map((c) => c.header)];

  const body = config.rows.map((rawRow) =>
    pdfCols.map((col) => {
      const val = rawRow[col.key];
      if (col.type === 'date') return formatPdfDateGmt6(val);
      if (col.type === 'time') return formatPdfTimeGmt6(val);
      if (col.type === 'number') {
        if (val === null || val === undefined || val === '' || val === '-') return '-';
        const n = Number(val);
        return Number.isFinite(n) ? n.toLocaleString() : '-';
      }
      return val !== null && val !== undefined && val !== '' ? String(val) : '-';
    })
  );

  // Totals Footer Row
  const hasAnySum = pdfCols.some((c) => c.sumTotal);
  const foot = hasAnySum
    ? [
        pdfCols.map((col, idx) => {
          if (idx === 0) return '';
          if (idx === 1) return 'TOTAL';
          if (col.sumTotal) {
            const sum = config.rows.reduce((acc, r) => {
              const n = Number(r[col.key]);
              return acc + (Number.isFinite(n) ? n : 0);
            }, 0);
            return sum.toLocaleString();
          }
          return '';
        }),
      ]
    : undefined;

  const columnStyles: Record<number, any> = {};
  pdfCols.forEach((col, idx) => {
    const halign =
      col.align ||
      (col.type === 'number'
        ? 'right'
        : col.type === 'date' ||
          col.type === 'time' ||
          col.type === 'sign' ||
          col.type === 'status' ||
          col.type === 'code'
        ? 'center'
        : 'left');
    columnStyles[idx] = {
      halign,
      ...(col.pdfWidth ? { cellWidth: col.pdfWidth } : {}),
    };
  });

  autoTable(doc, {
    head,
    body,
    foot,
    startY: 27,
    margin: { left: 10, right: 10 },
    theme: 'grid',
    styles: {
      fontSize: 7,
      cellPadding: 1.9,
      overflow: 'linebreak',
      textColor: [15, 23, 42],
      lineColor: [203, 213, 225],
      lineWidth: 0.15,
    },
    headStyles: {
      fillColor: config.pdfHeaderRgb,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      halign: 'center',
    },
    footStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    columnStyles,
    didParseCell: (hookData) => {
      if (hookData.section !== 'body') return;
      const rawRow = config.rows[hookData.row.index];
      const colDef = pdfCols[hookData.column.index];
      const isCancelled = String(rawRow?.status || '').toLowerCase() === 'cancelled';

      if (isCancelled) {
        hookData.cell.styles.fillColor = [255, 241, 242];
        hookData.cell.styles.textColor = [159, 18, 57];
      }

      if (colDef.type === 'sign') {
        hookData.cell.styles.fontStyle = 'bold';
        const s = String(hookData.cell.text?.[0] || '').trim();
        if (s === '+' && !isCancelled) hookData.cell.styles.textColor = [4, 120, 87];
        if (s === '-' && !isCancelled) hookData.cell.styles.textColor = [190, 18, 60];
      } else if (colDef.type === 'status') {
        hookData.cell.styles.fontStyle = 'bold';
        hookData.cell.styles.textColor = isCancelled ? [190, 18, 60] : [4, 120, 87];
      } else if (colDef.type === 'number') {
        hookData.cell.styles.fontStyle = 'bold';
        if (
          colDef.key === 'final_stock' ||
          colDef.key === 'source_final_stock' ||
          colDef.key === 'dest_final_stock'
        ) {
          hookData.cell.styles.textColor = isCancelled ? [71, 85, 105] : [29, 78, 216];
        }
      }
    },
  });

  doc.save(`${config.fileNameBase}_${getExportTodayGmt6()}.pdf`);
}