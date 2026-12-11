import ExcelJS from 'exceljs';
import { saveAs } from 'file-saver';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

export interface UnifiedWhOption {
  key: string;
  system_wh_id: string | null;
  code: string;
  name: string;
  donor_codes: string[];
}

export interface PartnerLite {
  id: string;
  name: string;
  type: string | null;
}

export type ReconciliationStatus =
  | 'MATCHED'
  | 'MISMATCHED'
  | 'MISSING_IN_CUBOID'
  | 'MISSING_IN_OUR_WH';

export interface ReconciliationRow {
  row_key: string;
  from_date: string;
  to_date: string;
  wh_code: string;
  wh_name: string;
  cuboid_product_code: string;
  cuboid_product_name: string;
  wh_product_code: string;
  wh_product_name: string;
  unit: string;
  product_type: string;
  has_cuboid: boolean;
  has_cuboid_closing: boolean;
  has_our: boolean;
  display_product_name: string;
  sort_code: string;
  sort_order: number;
  values: Record<string, number>;
  status: ReconciliationStatus;
}

export type ColumnGroupId =
  | 'identity'
  | 'opening'
  | 'entry'
  | 'transfer'
  | 'distribution'
  | 'closing'
  | 'custom';

export interface CustomFormulaColumn {
  id: string; // e.g. custom_1733900000
  label: string;
  shortLabel?: string;
  formula: string; // e.g. [our_opening] + [entry_bulk] - [distributed_qty]
  decimals?: number;
  suffix?: string;
}

export interface ReconciliationColumnDef {
  key: string;
  group: ColumnGroupId;
  groupLabel: string;
  label: string;
  shortLabel: string;
  kind: 'text' | 'number' | 'diff' | 'status' | 'formula';
  align: 'left' | 'center' | 'right';
  formula?: string;
  decimals?: number;
  suffix?: string;
  stickyLeft?: boolean;
  minWidthPx?: number;
}

export interface ReportSettingsConfig {
  selectedColumnKeys: string[];
  columnOrder: string[];
  customColumns: CustomFormulaColumn[];
  hideZeroValueColumns: boolean;
}

export interface SavedPresetRecord {
  id: string;
  name: string;
  config: ReportSettingsConfig;
  updated_by?: string | null;
  updated_at?: string | null;
  source?: 'db' | 'local';
}

export const GROUP_META: Record<
  ColumnGroupId,
  {
    label: string;
    short: string;
    uiHeaderBg: string;
    uiSubBg: string;
    uiText: string;
    excelHex: string;
    excelSubHex: string;
    pdfRgb: [number, number, number];
  }
> = {
  identity: {
    label: 'Identity & Product Info',
    short: 'Identity',
    uiHeaderBg: 'bg-slate-800 text-white',
    uiSubBg: 'bg-slate-100 text-slate-700',
    uiText: 'text-slate-900',
    excelHex: 'FF1E293B',
    excelSubHex: 'FF334155',
    pdfRgb: [30, 41, 59],
  },
  opening: {
    label: 'Opening Stock (Prev. Day Closing)',
    short: 'Opening',
    uiHeaderBg: 'bg-teal-700 text-white',
    uiSubBg: 'bg-teal-50 text-teal-900',
    uiText: 'text-teal-800',
    excelHex: 'FF0F766E',
    excelSubHex: 'FF115E59',
    pdfRgb: [15, 118, 110],
  },
  entry: {
    label: 'Warehouse Stock Entry (Inbound)',
    short: 'Stock Entry',
    uiHeaderBg: 'bg-emerald-700 text-white',
    uiSubBg: 'bg-emerald-50 text-emerald-900',
    uiText: 'text-emerald-800',
    excelHex: 'FF047857',
    excelSubHex: 'FF065F46',
    pdfRgb: [4, 120, 87],
  },
  transfer: {
    label: 'Warehouse Stock Transfer',
    short: 'Transfers',
    uiHeaderBg: 'bg-sky-700 text-white',
    uiSubBg: 'bg-sky-50 text-sky-900',
    uiText: 'text-sky-900',
    excelHex: 'FF0369A1',
    excelSubHex: 'FF075985',
    pdfRgb: [3, 105, 161],
  },
  distribution: {
    label: 'Distribution & Shortage',
    short: 'Dist. & Gap',
    uiHeaderBg: 'bg-amber-600 text-white',
    uiSubBg: 'bg-amber-50 text-amber-950',
    uiText: 'text-amber-900',
    excelHex: 'FFD97706',
    excelSubHex: 'FFB45309',
    pdfRgb: [180, 83, 9],
  },
  closing: {
    label: 'Closing Stock & Reconciliation',
    short: 'Closing & Diff',
    uiHeaderBg: 'bg-indigo-700 text-white',
    uiSubBg: 'bg-indigo-50 text-indigo-950',
    uiText: 'text-indigo-900',
    excelHex: 'FF4338CA',
    excelSubHex: 'FF3730A3',
    pdfRgb: [55, 48, 163],
  },
  custom: {
    label: 'Custom Formula Columns',
    short: 'Formulas',
    uiHeaderBg: 'bg-fuchsia-700 text-white',
    uiSubBg: 'bg-fuchsia-50 text-fuchsia-950',
    uiText: 'text-fuchsia-900',
    excelHex: 'FFA21CAF',
    excelSubHex: 'FF86198F',
    pdfRgb: [162, 28, 175],
  },
};

export function formatDisplayDate(dateStr?: string | null): string {
  if (!dateStr) return '';
  const clean = String(dateStr).split('T')[0];
  const [y, m, d] = clean.split('-');
  return y && m && d ? `${d}.${m}.${y}` : clean;
}

export function getStatusLabel(status: string): string {
  if (status === 'MATCHED') return 'Matched';
  if (status === 'MISMATCHED') return 'Mismatched';
  if (status === 'MISSING_IN_OUR_WH') return 'Missing in Our WH';
  if (status === 'MISSING_IN_CUBOID') return 'Missing in CUBOID';
  return status;
}

export function buildAllColumnDefs(
  partners: PartnerLite[],
  customColumns: CustomFormulaColumn[]
): ReconciliationColumnDef[] {
  const cols: ReconciliationColumnDef[] = [
    // Identity
    {
      key: 'sl_date',
      group: 'identity',
      groupLabel: GROUP_META.identity.label,
      label: 'SL / Date',
      shortLabel: 'SL / Date',
      kind: 'text',
      align: 'center',
      stickyLeft: true,
      minWidthPx: 92,
    },
    {
      key: 'wh_name',
      group: 'identity',
      groupLabel: GROUP_META.identity.label,
      label: 'Warehouse Name',
      shortLabel: 'Warehouse',
      kind: 'text',
      align: 'left',
      stickyLeft: true,
      minWidthPx: 155,
    },
    {
      key: 'cuboid_product',
      group: 'identity',
      groupLabel: GROUP_META.identity.label,
      label: 'CUBOID Product',
      shortLabel: 'CUBOID Prod.',
      kind: 'text',
      align: 'left',
      minWidthPx: 165,
    },
    {
      key: 'our_product',
      group: 'identity',
      groupLabel: GROUP_META.identity.label,
      label: 'Our WH Product',
      shortLabel: 'Our WH Prod.',
      kind: 'text',
      align: 'left',
      stickyLeft: true,
      minWidthPx: 175,
    },

    // Opening Stock
    {
      key: 'cuboid_opening',
      group: 'opening',
      groupLabel: GROUP_META.opening.label,
      label: 'CUBOID Opening Stock',
      shortLabel: 'CUBOID Open',
      kind: 'number',
      align: 'right',
      minWidthPx: 105,
    },
    {
      key: 'our_opening',
      group: 'opening',
      groupLabel: GROUP_META.opening.label,
      label: 'Our WH Opening Stock',
      shortLabel: 'Our WH Open',
      kind: 'number',
      align: 'right',
      minWidthPx: 105,
    },

    // Warehouse Stock Entry (Dynamic per partner + Contingency + Initial Bulk)
    ...partners.map<ReconciliationColumnDef>((p) => ({
      key: `entry_partner_${p.id}`,
      group: 'entry',
      groupLabel: GROUP_META.entry.label,
      label: `WH Stock Entry (${p.name})`,
      shortLabel: `Entry: ${p.name}`,
      kind: 'number',
      align: 'right',
      minWidthPx: 105,
    })),
    {
      key: 'entry_contingency',
      group: 'entry',
      groupLabel: GROUP_META.entry.label,
      label: 'WH Stock Entry (Contingency Stock)',
      shortLabel: 'Entry: Contingency',
      kind: 'number',
      align: 'right',
      minWidthPx: 112,
    },
    {
      key: 'entry_bulk',
      group: 'entry',
      groupLabel: GROUP_META.entry.label,
      label: 'WH Stock Entry (Initial Bulk Entry)',
      shortLabel: 'Entry: Initial Bulk',
      kind: 'number',
      align: 'right',
      minWidthPx: 112,
    },

    // Warehouse Stock Transfer (Camp In/Out + Dynamic Issued to Partner + Contingency + Total Donor/Partner)
    {
      key: 'transfer_in_camp',
      group: 'transfer',
      groupLabel: GROUP_META.transfer.label,
      label: 'WH Stock Transfer (Received from Other Camp)',
      shortLabel: 'Trf In (Camp)',
      kind: 'number',
      align: 'right',
      minWidthPx: 105,
    },
    {
      key: 'transfer_out_camp',
      group: 'transfer',
      groupLabel: GROUP_META.transfer.label,
      label: 'WH Stock Transfer (Transfer To Other Camp)',
      shortLabel: 'Trf Out (Camp)',
      kind: 'number',
      align: 'right',
      minWidthPx: 105,
    },
    ...partners.map<ReconciliationColumnDef>((p) => ({
      key: `transfer_partner_${p.id}`,
      group: 'transfer',
      groupLabel: GROUP_META.transfer.label,
      label: `WH Stock Transfer (Issued to ${p.name})`,
      shortLabel: `Issued: ${p.name}`,
      kind: 'number',
      align: 'right',
      minWidthPx: 105,
    })),
    {
      key: 'transfer_contingency',
      group: 'transfer',
      groupLabel: GROUP_META.transfer.label,
      label: 'WH Stock Transfer (Contingency Stock)',
      shortLabel: 'Trf: Contingency',
      kind: 'number',
      align: 'right',
      minWidthPx: 110,
    },
    {
      key: 'transfer_to_donor_partner',
      group: 'transfer',
      groupLabel: GROUP_META.transfer.label,
      label: 'WH Stock Transfer (To Donor/Partner Total)',
      shortLabel: 'Trf: Donor/Part.',
      kind: 'number',
      align: 'right',
      minWidthPx: 115,
    },

    // Distribution & Shortage
    {
      key: 'distributed_qty',
      group: 'distribution',
      groupLabel: GROUP_META.distribution.label,
      label: 'Total Distributed Quantity',
      shortLabel: 'Distributed',
      kind: 'number',
      align: 'right',
      minWidthPx: 105,
    },
    {
      key: 'shortage_gap',
      group: 'distribution',
      groupLabel: GROUP_META.distribution.label,
      label: 'Shortage & Gap',
      shortLabel: 'Shortage & Gap',
      kind: 'number',
      align: 'right',
      minWidthPx: 105,
    },

    // Closing & Reconciliation
    {
      key: 'cuboid_closing',
      group: 'closing',
      groupLabel: GROUP_META.closing.label,
      label: 'CUBOID Closing Stock',
      shortLabel: 'CUBOID Close',
      kind: 'number',
      align: 'right',
      minWidthPx: 108,
    },
    {
      key: 'our_closing',
      group: 'closing',
      groupLabel: GROUP_META.closing.label,
      label: 'Our WH Closing Stock',
      shortLabel: 'Our WH Close',
      kind: 'number',
      align: 'right',
      minWidthPx: 108,
    },
    {
      key: 'difference',
      group: 'closing',
      groupLabel: GROUP_META.closing.label,
      label: 'Difference (Our WH - CUBOID)',
      shortLabel: 'Difference',
      kind: 'diff',
      align: 'right',
      minWidthPx: 100,
    },
    {
      key: 'status',
      group: 'closing',
      groupLabel: GROUP_META.closing.label,
      label: 'Status',
      shortLabel: 'Status',
      kind: 'status',
      align: 'center',
      minWidthPx: 115,
    },
  ];

  // User-created custom calculated columns (+, -, *, /)
  for (const cc of customColumns || []) {
    cols.push({
      key: cc.id,
      group: 'custom',
      groupLabel: GROUP_META.custom.label,
      label: cc.label || 'Calculated Column',
      shortLabel: cc.shortLabel || cc.label || 'Formula',
      kind: 'formula',
      align: 'right',
      formula: cc.formula,
      decimals: cc.decimals ?? 0,
      suffix: cc.suffix || '',
      minWidthPx: 115,
    });
  }

  return cols;
}

/**
 * Safe recursive-descent math expression evaluator supporting +, -, *, /, parentheses,
 * numbers, and [column_key] references. Zero eval() / Function() usage.
 */
export function evaluateSafeFormula(
  expression: string,
  valuesMap: Record<string, number>
): number {
  const substituted = String(expression || '').replace(/\[([a-zA-Z0-9_-]+)\]/g, (_, key) => {
    const v = Number(valuesMap[key]);
    return Number.isFinite(v) ? `(${v})` : '(0)';
  });

  const tokens = substituted.match(/(\d+\.?\d*|\.\d+|[+\-*/()])/g);
  if (!tokens || tokens.length === 0) return 0;

  let pos = 0;

  const parseExpr = (): number => {
    let left = parseTerm();
    while (pos < tokens.length && (tokens[pos] === '+' || tokens[pos] === '-')) {
      const op = tokens[pos++];
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  };

  const parseTerm = (): number => {
    let left = parseFactor();
    while (pos < tokens.length && (tokens[pos] === '*' || tokens[pos] === '/')) {
      const op = tokens[pos++];
      const right = parseFactor();
      if (op === '*') left *= right;
      else left = right === 0 ? 0 : left / right;
    }
    return left;
  };

  const parseFactor = (): number => {
    if (tokens[pos] === '+') {
      pos++;
      return parseFactor();
    }
    if (tokens[pos] === '-') {
      pos++;
      return -parseFactor();
    }
    if (tokens[pos] === '(') {
      pos++;
      const val = parseExpr();
      if (tokens[pos] === ')') pos++;
      return val;
    }
    const raw = tokens[pos++];
    const num = Number(raw);
    return Number.isFinite(num) ? num : 0;
  };

  try {
    const out = parseExpr();
    return Number.isFinite(out) ? Math.round(out * 100) / 100 : 0;
  } catch {
    return 0;
  }
}

export function computeRowAllNumericValues(
  row: ReconciliationRow,
  customColumns: CustomFormulaColumn[]
): Record<string, number> {
  const combined: Record<string, number> = { ...(row.values || {}) };
  for (const cc of customColumns || []) {
    combined[cc.id] = evaluateSafeFormula(cc.formula, combined);
  }
  return combined;
}

export function formatNumericDisplay(val: number, decimals = 0, suffix = ''): string {
  const safe = Number.isFinite(val) ? val : 0;
  const formatted =
    decimals > 0
      ? safe.toLocaleString(undefined, {
          minimumFractionDigits: decimals,
          maximumFractionDigits: decimals,
        })
      : Math.round(safe).toLocaleString();
  return suffix ? `${formatted}${suffix}` : formatted;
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

interface ExportColSpec {
  exportKey: string;
  sourceColKey: string;
  group: ColumnGroupId;
  groupLabel: string;
  header: string;
  width: number;
  kind: 'sl' | 'text' | 'code' | 'number' | 'diff' | 'status' | 'formula';
  align: 'left' | 'center' | 'right';
  formula?: string;
  decimals?: number;
  suffix?: string;
}

/**
 * Expands UI columns into dedicated separate columns for Excel / PDF export:
 * e.g. SL / Date -> SL, From Date, To Date; Warehouse -> WH Code, WH Name;
 * CUBOID Product -> CUBOID Code, CUBOID Product Name; Our WH Product -> Our WH Code, Our WH Product Name.
 */
function expandColumnsForExport(visibleCols: ReconciliationColumnDef[]): ExportColSpec[] {
  const out: ExportColSpec[] = [];

  for (const col of visibleCols) {
    if (col.key === 'sl_date') {
      out.push(
        {
          exportKey: 'sl',
          sourceColKey: 'sl_date',
          group: 'identity',
          groupLabel: GROUP_META.identity.label,
          header: 'SL',
          width: 6,
          kind: 'sl',
          align: 'center',
        },
        {
          exportKey: 'from_date',
          sourceColKey: 'sl_date',
          group: 'identity',
          groupLabel: GROUP_META.identity.label,
          header: 'From Date',
          width: 12,
          kind: 'code',
          align: 'center',
        },
        {
          exportKey: 'to_date',
          sourceColKey: 'sl_date',
          group: 'identity',
          groupLabel: GROUP_META.identity.label,
          header: 'To Date',
          width: 12,
          kind: 'code',
          align: 'center',
        }
      );
    } else if (col.key === 'wh_name') {
      out.push(
        {
          exportKey: 'wh_code',
          sourceColKey: 'wh_name',
          group: 'identity',
          groupLabel: GROUP_META.identity.label,
          header: 'WH Code',
          width: 11,
          kind: 'code',
          align: 'center',
        },
        {
          exportKey: 'wh_name',
          sourceColKey: 'wh_name',
          group: 'identity',
          groupLabel: GROUP_META.identity.label,
          header: 'Warehouse Name',
          width: 28,
          kind: 'text',
          align: 'left',
        }
      );
    } else if (col.key === 'cuboid_product') {
      out.push(
        {
          exportKey: 'cuboid_code',
          sourceColKey: 'cuboid_product',
          group: 'identity',
          groupLabel: GROUP_META.identity.label,
          header: 'CUBOID Code',
          width: 14,
          kind: 'code',
          align: 'center',
        },
        {
          exportKey: 'cuboid_name',
          sourceColKey: 'cuboid_product',
          group: 'identity',
          groupLabel: GROUP_META.identity.label,
          header: 'CUBOID Product Name',
          width: 28,
          kind: 'text',
          align: 'left',
        }
      );
    } else if (col.key === 'our_product') {
      out.push(
        {
          exportKey: 'our_code',
          sourceColKey: 'our_product',
          group: 'identity',
          groupLabel: GROUP_META.identity.label,
          header: 'Our WH Code',
          width: 14,
          kind: 'code',
          align: 'center',
        },
        {
          exportKey: 'our_name',
          sourceColKey: 'our_product',
          group: 'identity',
          groupLabel: GROUP_META.identity.label,
          header: 'Our WH Product Name',
          width: 28,
          kind: 'text',
          align: 'left',
        }
      );
    } else {
      out.push({
        exportKey: col.key,
        sourceColKey: col.key,
        group: col.group,
        groupLabel: col.groupLabel,
        header: col.label,
        width: col.kind === 'status' ? 19 : 15,
        kind: col.kind === 'text' ? 'text' : col.kind,
        align: col.align,
        formula: col.formula,
        decimals: col.decimals,
        suffix: col.suffix,
      });
    }
  }

  return out;
}

// =========================================================================
// STYLED EXCEL EXPORT (2-Row Group Headers + Live Formulas + SUBTOTAL(109))
// =========================================================================
export async function exportReconciliationExcel(params: {
  rows: ReconciliationRow[];
  visibleColumns: ReconciliationColumnDef[];
  customColumns: CustomFormulaColumn[];
  fromDate: string;
  toDate: string;
  cuboidOpeningDate: string;
  warehouseLabel: string;
  warehouseFileTag: string;
}) {
  const {
    rows,
    visibleColumns,
    customColumns,
    fromDate,
    toDate,
    cuboidOpeningDate,
    warehouseLabel,
    warehouseFileTag,
  } = params;

  const exportCols = expandColumnsForExport(visibleColumns);
  if (rows.length === 0 || exportCols.length === 0) return;

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'NGO Distribution System';
  workbook.created = new Date();

  const freezeIdentityCols = exportCols.filter((c) => c.group === 'identity').length;
  const sheet = workbook.addWorksheet('Stock Reconciliation', {
    views: [
      {
        state: 'frozen',
        ySplit: 4,
        xSplit: Math.min(freezeIdentityCols, 5),
      },
    ],
    pageSetup: {
      paperSize: 8, // A3 Landscape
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

  sheet.columns = exportCols.map((c) => ({ key: c.exportKey, width: c.width }));
  const totalColCount = exportCols.length;
  const lastColLetter = colIndexToLetter(totalColCount);

  // Row 1: Report Title Banner
  const titleRow = sheet.addRow([
    `STOCK RECONCILIATION AUDIT REPORT  |  ${formatDisplayDate(fromDate)} → ${formatDisplayDate(
      toDate
    )} (GMT+6)`,
  ]);
  sheet.mergeCells(`A1:${lastColLetter}1`);
  titleRow.height = 28;
  const titleCell = sheet.getCell('A1');
  titleCell.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FFFFFFFF' } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

  // Row 2: Subtitle / Metadata Banner
  const subRow = sheet.addRow([
    `Warehouse: ${warehouseLabel}   |   Opening Basis: ${formatDisplayDate(
      cuboidOpeningDate
    )} (Prev. Day Closing)   |   Closing Date: ${formatDisplayDate(toDate)}   |   Items: ${
      rows.length
    }`,
  ]);
  sheet.mergeCells(`A2:${lastColLetter}2`);
  subRow.height = 20;
  const subCell = sheet.getCell('A2');
  subCell.font = { name: 'Calibri', size: 9.5, italic: true, color: { argb: 'FFE2E8F0' } };
  subCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
  subCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

  // Row 3: Colored Group Header Row (merged spans per adjacent group)
  const groupHeaderValues = exportCols.map((c) => GROUP_META[c.group].label);
  const groupRow = sheet.addRow(groupHeaderValues);
  groupRow.height = 22;

  let runStart = 0;
  while (runStart < exportCols.length) {
    let runEnd = runStart;
    while (
      runEnd + 1 < exportCols.length &&
      exportCols[runEnd + 1].group === exportCols[runStart].group
    ) {
      runEnd++;
    }
    const gMeta = GROUP_META[exportCols[runStart].group];
    if (runEnd > runStart) {
      sheet.mergeCells(3, runStart + 1, 3, runEnd + 1);
    }
    for (let cIdx = runStart + 1; cIdx <= runEnd + 1; cIdx++) {
      const cell = groupRow.getCell(cIdx);
      cell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: gMeta.excelHex } };
      cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
      cell.border = strongBorder;
    }
    runStart = runEnd + 1;
  }

  // Row 4: Exact Column Headers (AutoFilter target row)
  const colHeaderRow = sheet.addRow(exportCols.map((c) => c.header));
  colHeaderRow.height = 34;

  const colLetterByKey = new Map<string, string>();
  exportCols.forEach((c, idx) => {
    const colNum = idx + 1;
    colLetterByKey.set(c.exportKey, colIndexToLetter(colNum));
    const cell = colHeaderRow.getCell(colNum);
    const gMeta = GROUP_META[c.group];
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: gMeta.excelSubHex } };
    cell.alignment = {
      vertical: 'middle',
      horizontal: c.align === 'left' ? 'left' : c.align === 'right' ? 'right' : 'center',
      wrapText: true,
    };
    cell.border = strongBorder;
  });

  const firstDataRowIdx = 5;
  const fromDisplay = formatDisplayDate(fromDate);
  const toDisplay = formatDisplayDate(toDate);

  const colSums: Record<string, number> = {};
  exportCols.forEach((c) => {
    colSums[c.exportKey] = 0;
  });

  rows.forEach((row, rIdx) => {
    const excelRowNum = firstDataRowIdx + rIdx;
    const allVals = computeRowAllNumericValues(row, customColumns);

    const rowCells = exportCols.map((c) => {
      if (c.kind === 'sl') return rIdx + 1;
      if (c.exportKey === 'from_date') return fromDisplay;
      if (c.exportKey === 'to_date') return toDisplay;
      if (c.exportKey === 'wh_code') return row.wh_code || '-';
      if (c.exportKey === 'wh_name') return row.wh_name || '-';
      if (c.exportKey === 'cuboid_code') return row.cuboid_product_code || '-';
      if (c.exportKey === 'cuboid_name') return row.cuboid_product_name || '-';
      if (c.exportKey === 'our_code') return row.wh_product_code || '-';
      if (c.exportKey === 'our_name') return row.wh_product_name || '-';
      if (c.kind === 'status') return getStatusLabel(row.status);

      const numVal = Number(allVals[c.exportKey] ?? 0);
      colSums[c.exportKey] = (colSums[c.exportKey] || 0) + numVal;

      if (c.kind === 'diff') {
        const ourLetter = colLetterByKey.get('our_closing');
        const cubLetter = colLetterByKey.get('cuboid_closing');
        if (ourLetter && cubLetter) {
          return { formula: `${ourLetter}${excelRowNum}-${cubLetter}${excelRowNum}`, result: numVal };
        }
        return numVal;
      }

      if (c.kind === 'formula' && c.formula) {
        let allRefsAvailable = true;
        const translated = c.formula.replace(/\[([a-zA-Z0-9_-]+)\]/g, (_, refKey) => {
          const ltr = colLetterByKey.get(refKey);
          if (!ltr) {
            allRefsAvailable = false;
            return '0';
          }
          return `${ltr}${excelRowNum}`;
        });
        if (allRefsAvailable && translated.trim()) {
          return { formula: `IFERROR(${translated},0)`, result: numVal };
        }
        return numVal;
      }

      return numVal;
    });

    const dataRow = sheet.addRow(rowCells);
    dataRow.height = 24;
    const isEven = rIdx % 2 === 0;
    const baseBg = isEven ? 'FFFFFFFF' : 'FFF8FAFC';

    exportCols.forEach((c, idx) => {
      const cell = dataRow.getCell(idx + 1);
      cell.border = thinBorder;

      let bg = baseBg;
      let fontColor = 'FF0F172A';
      let isBold = false;

      if (c.group === 'opening') {
        bg = isEven ? 'FFF0FDFA' : 'FFCCFBF1';
        fontColor = 'FF115E59';
        isBold = true;
      } else if (c.group === 'entry') {
        bg = isEven ? 'FFF0FDF4' : 'FFDCFCE7';
        fontColor = 'FF047857';
        isBold = Number(allVals[c.exportKey] ?? 0) !== 0;
      } else if (c.group === 'transfer') {
        bg = isEven ? 'FFF0F9FF' : 'FFE0F2FE';
        fontColor = 'FF0369A1';
        isBold = Number(allVals[c.exportKey] ?? 0) !== 0;
      } else if (c.group === 'distribution') {
        bg = isEven ? 'FFFFFBEB' : 'FFFEF3C7';
        fontColor = c.exportKey === 'shortage_gap' ? 'FFBE123C' : 'FFB45309';
        isBold = Number(allVals[c.exportKey] ?? 0) !== 0;
      } else if (c.exportKey === 'cuboid_closing') {
        bg = isEven ? 'FFF0FDF4' : 'FFDCFCE7';
        fontColor = 'FF047857';
        isBold = true;
      } else if (c.exportKey === 'our_closing') {
        bg = isEven ? 'FFEEF2FF' : 'FFE0E7FF';
        fontColor = 'FF3730A3';
        isBold = true;
      } else if (c.kind === 'diff') {
        const diffVal = Number(allVals.difference ?? 0);
        bg = diffVal === 0 ? baseBg : diffVal > 0 ? 'FFFFFBEB' : 'FFFFF1F2';
        fontColor = diffVal === 0 ? 'FF64748B' : diffVal > 0 ? 'FFB45309' : 'FFBE123C';
        isBold = true;
      } else if (c.kind === 'status') {
        if (row.status === 'MATCHED') {
          bg = 'FFECFDF5';
          fontColor = 'FF047857';
        } else if (row.status === 'MISMATCHED') {
          bg = 'FFFFF1F2';
          fontColor = 'FFBE123C';
        } else if (row.status === 'MISSING_IN_CUBOID') {
          bg = 'FFFFFBEB';
          fontColor = 'FFB45309';
        } else {
          bg = 'FFFAF5FF';
          fontColor = 'FF7E22CE';
        }
        isBold = true;
      } else if (c.kind === 'formula') {
        bg = isEven ? 'FFFDF4FF' : 'FFFAE8FF';
        fontColor = 'FF86198F';
        isBold = true;
      }

      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
      cell.font = {
        name: c.kind === 'code' ? 'Consolas' : 'Calibri',
        size: 10,
        bold: isBold || c.kind === 'code' || c.exportKey === 'wh_name',
        color: { argb: fontColor },
      };
      cell.alignment = {
        vertical: 'middle',
        horizontal: c.align === 'left' ? 'left' : c.align === 'right' ? 'right' : 'center',
        wrapText: true,
      };

      if (c.kind === 'diff') {
        cell.numFmt = '+#,##0;-#,##0;0';
      } else if (c.kind === 'number' || c.kind === 'formula') {
        cell.numFmt = c.decimals && c.decimals > 0 ? '#,##0.00' : '#,##0';
      }
    });
  });

  const lastDataRowIdx = firstDataRowIdx + rows.length - 1;
  sheet.autoFilter = {
    from: { row: 4, column: 1 },
    to: { row: lastDataRowIdx, column: totalColCount },
  };

  // Grand Totals Row using SUBTOTAL(109, ...) so Excel AutoFilter recalculates automatically
  const totalValues = exportCols.map((c, idx) => {
    if (idx === 0) return `TOTAL (${rows.length})`;
    if (c.kind === 'number' || c.kind === 'diff' || c.kind === 'formula') {
      const ltr = colIndexToLetter(idx + 1);
      return {
        formula: `SUBTOTAL(109,${ltr}${firstDataRowIdx}:${ltr}${lastDataRowIdx})`,
        result: Math.round((colSums[c.exportKey] || 0) * 100) / 100,
      };
    }
    return '';
  });

  const totalRow = sheet.addRow(totalValues);
  totalRow.height = 28;
  totalRow.eachCell((cell, colNum) => {
    const spec = exportCols[colNum - 1];
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    cell.border = strongBorder;
    let color = 'FFFFFFFF';
    if (spec?.group === 'opening') color = 'FF5EEAD4';
    else if (spec?.group === 'entry') color = 'FF34D399';
    else if (spec?.group === 'transfer') color = 'FF38BDF8';
    else if (spec?.group === 'distribution') color = 'FFFBBF24';
    else if (spec?.exportKey === 'cuboid_closing') color = 'FF34D399';
    else if (spec?.exportKey === 'our_closing') color = 'FFA5B4FC';
    else if (spec?.kind === 'diff') color = 'FFFDE047';
    else if (spec?.kind === 'formula') color = 'FFF0ABFC';

    cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: color } };
    cell.alignment = {
      vertical: 'middle',
      horizontal: spec?.align === 'right' ? 'right' : colNum === 1 ? 'left' : 'center',
    };
    if (spec?.kind === 'diff') {
      cell.numFmt = '+#,##0;-#,##0;0';
    } else if (spec?.kind === 'number' || spec?.kind === 'formula') {
      cell.numFmt = spec.decimals && spec.decimals > 0 ? '#,##0.00' : '#,##0';
    }
  });

  const buffer = await workbook.xlsx.writeBuffer();
  saveAs(
    new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    `Stock_Reconciliation_${warehouseFileTag}_${fromDate}_to_${toDate}.xlsx`
  );
}

// =========================================================================
// AUTO-SCALE PDF EXPORT (A4 or A3 Landscape based on selected column count)
// =========================================================================
export function exportReconciliationPdf(params: {
  rows: ReconciliationRow[];
  visibleColumns: ReconciliationColumnDef[];
  customColumns: CustomFormulaColumn[];
  fromDate: string;
  toDate: string;
  cuboidOpeningDate: string;
  warehouseLabel: string;
  warehouseFileTag: string;
}) {
  const {
    rows,
    visibleColumns,
    customColumns,
    fromDate,
    toDate,
    cuboidOpeningDate,
    warehouseLabel,
    warehouseFileTag,
  } = params;

  const exportCols = expandColumnsForExport(visibleColumns);
  if (rows.length === 0 || exportCols.length === 0) return;

  const format = exportCols.length > 13 ? 'a3' : 'a4';
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  doc.text(
    `Stock Reconciliation Report (${formatDisplayDate(fromDate)} to ${formatDisplayDate(toDate)})`,
    12,
    13
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Warehouse: ${warehouseLabel}  |  Opening Basis: ${formatDisplayDate(
      cuboidOpeningDate
    )}  |  Closing Date: ${formatDisplayDate(toDate)}  |  Total Rows: ${rows.length}`,
    12,
    19
  );

  const fromDisp = formatDisplayDate(fromDate);
  const toDisp = formatDisplayDate(toDate);

  // Build 2-row group header for AutoTable
  const groupHeadRow: any[] = [];
  let i = 0;
  while (i < exportCols.length) {
    let j = i;
    while (j + 1 < exportCols.length && exportCols[j + 1].group === exportCols[i].group) {
      j++;
    }
    const gMeta = GROUP_META[exportCols[i].group];
    groupHeadRow.push({
      content: gMeta.short.toUpperCase(),
      colSpan: j - i + 1,
      styles: {
        fillColor: gMeta.pdfRgb,
        textColor: [255, 255, 255],
        halign: 'center',
        fontStyle: 'bold',
      },
    });
    i = j + 1;
  }

  const colHeadRow = exportCols.map((c) => ({
    content: c.header,
    styles: {
      fillColor: GROUP_META[c.group].pdfRgb,
      textColor: [255, 255, 255],
      halign: c.align,
      fontStyle: 'bold',
    },
  }));

  const colSums: Record<string, number> = {};
  const bodyRows = rows.map((row, rIdx) => {
    const allVals = computeRowAllNumericValues(row, customColumns);
    return exportCols.map((c) => {
      if (c.kind === 'sl') return String(rIdx + 1);
      if (c.exportKey === 'from_date') return fromDisp;
      if (c.exportKey === 'to_date') return toDisp;
      if (c.exportKey === 'wh_code') return row.wh_code || '-';
      if (c.exportKey === 'wh_name') return row.wh_name || '-';
      if (c.exportKey === 'cuboid_code') return row.cuboid_product_code || '-';
      if (c.exportKey === 'cuboid_name') return row.cuboid_product_name || '-';
      if (c.exportKey === 'our_code') return row.wh_product_code || '-';
      if (c.exportKey === 'our_name') return row.wh_product_name || '-';
      if (c.kind === 'status') return getStatusLabel(row.status);

      const numVal = Number(allVals[c.exportKey] ?? 0);
      colSums[c.exportKey] = (colSums[c.exportKey] || 0) + numVal;

      if (c.kind === 'diff') {
        return numVal > 0 ? `+${numVal.toLocaleString()}` : numVal.toLocaleString();
      }
      return formatNumericDisplay(numVal, c.decimals ?? 0, c.suffix || '');
    });
  });

  const footRow = exportCols.map((c, idx) => {
    if (idx === 0) return 'TOTAL';
    if (c.kind === 'diff') {
      const s = Math.round(colSums[c.exportKey] || 0);
      return s > 0 ? `+${s.toLocaleString()}` : s.toLocaleString();
    }
    if (c.kind === 'number' || c.kind === 'formula') {
      return formatNumericDisplay(colSums[c.exportKey] || 0, c.decimals ?? 0, c.suffix || '');
    }
    return '';
  });

  const columnStyles: Record<number, any> = {};
  exportCols.forEach((c, idx) => {
    columnStyles[idx] = {
      halign: c.align,
      fontStyle:
        c.kind === 'number' || c.kind === 'diff' || c.kind === 'formula' || c.kind === 'status'
          ? 'bold'
          : 'normal',
    };
  });

  const fontSize = exportCols.length > 22 ? 5.8 : exportCols.length > 15 ? 6.5 : 7.2;

  autoTable(doc, {
    head: [groupHeadRow, colHeadRow],
    body: bodyRows,
    foot: [footRow],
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
    footStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles,
    didParseCell: (data) => {
      if (data.section === 'body') {
        const spec = exportCols[data.column.index];
        if (spec?.kind === 'status') {
          const val = String(data.cell.raw || '');
          if (val === 'Matched') data.cell.styles.textColor = [4, 120, 87];
          else if (val === 'Mismatched') data.cell.styles.textColor = [190, 18, 60];
          else if (val === 'Missing in CUBOID') data.cell.styles.textColor = [180, 83, 9];
          else if (val === 'Missing in Our WH') data.cell.styles.textColor = [126, 34, 206];
        }
      }
    },
  });

  doc.save(`Stock_Reconciliation_${warehouseFileTag}_${fromDate}_to_${toDate}.pdf`);
}