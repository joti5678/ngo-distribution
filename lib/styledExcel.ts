'use client';

export interface StyledExcelColumn {
  key: string;
  header: string;
  width?: number;
  align?: 'left' | 'center' | 'right';
  numFmt?: string;
  group?: 'info' | 'gdt' | 'dist';
  isProgressBar?: boolean;
  progressColor?: string; // ARGB hex e.g. 'FF2563EB' or 'FF059669'
  isAlertCol?: boolean;
}

export interface StyledExcelSheetConfig {
  sheetName: string;
  title: string;
  subtitle: string;
  gdtGroupTitle?: string;
  distGroupTitle?: string;
  columns: StyledExcelColumn[];
  rows: Record<string, any>[];
  totalsRow?: Record<string, any> | null;
}

const THIN_BORDER = {
  top: { style: 'thin' as const, color: { argb: 'FFCBD5E1' } },
  left: { style: 'thin' as const, color: { argb: 'FFCBD5E1' } },
  bottom: { style: 'thin' as const, color: { argb: 'FFCBD5E1' } },
  right: { style: 'thin' as const, color: { argb: 'FFCBD5E1' } },
};

const HEADER_BORDER = {
  top: { style: 'thin' as const, color: { argb: 'FF94A3B8' } },
  left: { style: 'thin' as const, color: { argb: 'FF94A3B8' } },
  bottom: { style: 'medium' as const, color: { argb: 'FF0F172A' } },
  right: { style: 'thin' as const, color: { argb: 'FF94A3B8' } },
};

const TOTAL_BORDER = {
  top: { style: 'medium' as const, color: { argb: 'FF0F172A' } },
  left: { style: 'thin' as const, color: { argb: 'FF94A3B8' } },
  bottom: { style: 'double' as const, color: { argb: 'FF0F172A' } },
  right: { style: 'thin' as const, color: { argb: 'FF94A3B8' } },
};

export function colIndexToLetter(colNum: number): string {
  let letter = '';
  let n = colNum;
  while (n > 0) {
    const mod = (n - 1) % 26;
    letter = String.fromCharCode(65 + mod) + letter;
    n = Math.floor((n - 1) / 26);
  }
  return letter;
}

export async function exportStyledExcelWorkbook(
  filename: string,
  sheets: StyledExcelSheetConfig[]
): Promise<void> {
  const ExcelJSModule = await import('exceljs');
  const ExcelJS = ExcelJSModule.default || ExcelJSModule;

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'DP Distribution Management System';
  workbook.created = new Date();

  for (const cfg of sheets) {
    const safeName = cfg.sheetName.replace(/[\\/*?:[\]]/g, '').slice(0, 31) || 'Report';
    const ws = workbook.addWorksheet(safeName, {
      views: [{ showGridLines: true }],
      pageSetup: {
        orientation: 'landscape',
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 0,
      },
    });

    const totalCols = cfg.columns.length;
    const lastColLetter = colIndexToLetter(totalCols);

    // 1. Title Banner Row (Row 1)
    ws.mergeCells(`A1:${lastColLetter}1`);
    const titleCell = ws.getCell('A1');
    titleCell.value = cfg.title;
    titleCell.font = { name: 'Calibri', size: 15, bold: true, color: { argb: 'FFFFFFFF' } };
    titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    ws.getRow(1).height = 30;

    // 2. Subtitle / Date Range & Filter Strip (Row 2)
    ws.mergeCells(`A2:${lastColLetter}2`);
    const subCell = ws.getCell('A2');
    subCell.value = cfg.subtitle;
    subCell.font = { name: 'Calibri', size: 10, bold: true, italic: true, color: { argb: 'FF334155' } };
    subCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
    subCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    ws.getRow(2).height = 22;

    // Blank spacer row (Row 3)
    ws.getRow(3).height = 8;

    // 3. Optional Grouped Super-Header Row (Row 4)
    const hasGroups = cfg.columns.some((c) => c.group === 'gdt' || c.group === 'dist');
    let headerRowNum = 4;

    if (hasGroups) {
      const superRow = ws.getRow(4);
      superRow.height = 24;

      // Find contiguous ranges for each group
      let idx = 0;
      while (idx < totalCols) {
        const g = cfg.columns[idx].group || 'info';
        let end = idx;
        while (end + 1 < totalCols && (cfg.columns[end + 1].group || 'info') === g) {
          end++;
        }
        const startCol = colIndexToLetter(idx + 1);
        const endCol = colIndexToLetter(end + 1);
        if (end > idx) {
          ws.mergeCells(`${startCol}4:${endCol}4`);
        }
        const cell = ws.getCell(`${startCol}4`);
        if (g === 'gdt') {
          cell.value = cfg.gdtGroupTitle || 'GDT PROGRESS';
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1D4ED8' } };
          cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
        } else if (g === 'dist') {
          cell.value = cfg.distGroupTitle || 'DISTRIBUTION PROGRESS';
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF047857' } };
          cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
        } else {
          cell.value = 'MANIFEST DETAILS';
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF334155' } };
          cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
        }
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
        for (let c = idx + 1; c <= end + 1; c++) {
          ws.getCell(4, c).border = THIN_BORDER;
        }
        idx = end + 1;
      }
      headerRowNum = 5;
    }

    // 4. Column Header Row
    const headerRow = ws.getRow(headerRowNum);
    headerRow.height = 28;

    cfg.columns.forEach((col, i) => {
      const colIdx = i + 1;
      const cell = headerRow.getCell(colIdx);
      cell.value = col.header;
      cell.alignment = {
        vertical: 'middle',
        horizontal: col.align || 'center',
        wrapText: true,
      };
      cell.border = HEADER_BORDER;

      if (col.group === 'gdt') {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDBEAFE' } };
        cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF1E3A8A' } };
      } else if (col.group === 'dist') {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD1FAE5' } };
        cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF065F46' } };
      } else {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
        cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF0F172A' } };
      }
    });

    // 5. Data Rows
    const firstDataRow = headerRowNum + 1;
    cfg.rows.forEach((rowObj, rIdx) => {
      const excelRowNum = firstDataRow + rIdx;
      const row = ws.getRow(excelRowNum);
      row.height = 22;
      const isAlt = rIdx % 2 === 1;

      cfg.columns.forEach((col, cIdx) => {
        const cell = row.getCell(cIdx + 1);
        const rawVal = rowObj[col.key];
        cell.value = rawVal !== undefined && rawVal !== null ? rawVal : '';
        cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF0F172A' } };
        cell.alignment = {
          vertical: 'middle',
          horizontal: col.align || (typeof rawVal === 'number' ? 'right' : 'left'),
          wrapText: col.align === 'left',
        };
        if (col.numFmt && (typeof rawVal === 'number' || (rawVal && typeof rawVal === 'object' && 'formula' in rawVal))) {
          cell.numFmt = col.numFmt;
        }
        cell.border = THIN_BORDER;

        // Subtle group-tinted zebra background
        if (col.group === 'gdt') {
          cell.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: isAlt ? 'FFEFF6FF' : 'FFF8FAFC' },
          };
        } else if (col.group === 'dist') {
          cell.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: isAlt ? 'FFECFDF5' : 'FFF7FEE7' },
          };
        } else if (isAlt) {
          cell.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: 'FFF8FAFC' },
          };
        }

        // Highlight Verified Alert > 0
        if (col.isAlertCol && typeof rawVal === 'number' && rawVal > 0) {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF3C7' } };
          cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFB91C1C' } };
        }

        // Bold progress percentage cells
        if (col.isProgressBar) {
          cell.font = {
            name: 'Calibri',
            size: 10,
            bold: true,
            color: { argb: col.group === 'gdt' ? 'FF1E40AF' : 'FF065F46' },
          };
        }
      });
    });

    const lastDataRow = firstDataRow + cfg.rows.length - 1;

    // 6. Native Excel Data Bars on Progress Columns
    if (cfg.rows.length > 0) {
      cfg.columns.forEach((col, cIdx) => {
        if (!col.isProgressBar) return;
        const letter = colIndexToLetter(cIdx + 1);
        ws.addConditionalFormatting({
          ref: `${letter}${firstDataRow}:${letter}${lastDataRow}`,
          rules: [
            {
              type: 'dataBar',
              priority: 1,
              minLength: 0,
              maxLength: 100,
              showValue: true,
              gradient: true,
              border: false,
              cfvo: [
                { type: 'num', value: 0 },
                { type: 'num', value: 1 },
              ],
              color: {
                argb: col.progressColor || (col.group === 'gdt' ? 'FF3B82F6' : 'FF10B981'),
              },
            } as any,
          ],
        });
      });
    }

    // 7. Bold Interactive Totals Row (Supports live Excel formulas)
    if (cfg.totalsRow && cfg.rows.length > 0) {
      const totalRowNum = lastDataRow + 1;
      const totRow = ws.getRow(totalRowNum);
      totRow.height = 26;

      cfg.columns.forEach((col, cIdx) => {
        const cell = totRow.getCell(cIdx + 1);
        const val = cfg.totalsRow![col.key];
        cell.value = val !== undefined && val !== null ? val : '';
        cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF0F172A' } };
        cell.alignment = {
          vertical: 'middle',
          horizontal: col.align || (typeof val === 'number' ? 'right' : 'left'),
        };
        if (col.numFmt && (typeof val === 'number' || (val && typeof val === 'object' && 'formula' in val))) {
          cell.numFmt = col.numFmt;
        }
        cell.border = TOTAL_BORDER;
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: {
            argb:
              col.group === 'gdt'
                ? 'FFBFDBFE'
                : col.group === 'dist'
                ? 'FFA7F3D0'
                : 'FFE2E8F0',
          },
        };
      });
    }

    // 8. Column Widths, AutoFilter & Freeze Panes
    cfg.columns.forEach((col, cIdx) => {
      const wsCol = ws.getColumn(cIdx + 1);
      if (col.width) {
        wsCol.width = col.width;
      } else {
        const headerLen = String(col.header || '').length;
        const maxDataLen = cfg.rows.reduce((mx, r) => {
          const v = r[col.key];
          const str = v && typeof v === 'object' && 'result' in v ? String(v.result ?? '') : String(v ?? '');
          return Math.max(mx, str.length);
        }, 0);
        wsCol.width = Math.min(46, Math.max(12, Math.max(headerLen, maxDataLen) + 4));
      }
    });

    ws.autoFilter = {
      from: { row: headerRowNum, column: 1 },
      to: { row: headerRowNum, column: totalCols },
    };

    ws.views = [
      {
        state: 'frozen',
        ySplit: headerRowNum,
        showGridLines: true,
      },
    ];
  }

  // Trigger browser download
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}