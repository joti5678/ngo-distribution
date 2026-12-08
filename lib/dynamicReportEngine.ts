export type CubeDomain = 'unified' | 'distribution' | 'warehouse' | 'database';

export type DistDimensionKey =
  | 'dp'
  | 'stream'
  | 'manifest_type'
  | 'manifest'
  | 'product'
  | 'date'
  | 'month';

export type WhDimensionKey =
  | 'warehouse'
  | 'from_wh'
  | 'to_wh'
  | 'tx_type'
  | 'destination_type'
  | 'partner'
  | 'product'
  | 'reference_no'
  | 'date'
  | 'month'
  | 'cuboid_wh';

export type DimensionKey = string;

export type DistMetricKey =
  | 'total_manifest_target'
  | 'total_manifest_distributed'
  | 'total_achievement_pct'
  | 'previous_distribution'
  | 'range_target'
  | 'range_achieved'
  | 'range_achievement_pct'
  | 'distributed_qty'
  | 'prev_distributed_qty'
  | 'total_distributed_qty'
  | 'item_hh'
  | 'prev_item_hh'
  | 'manifest_hh'
  | 'lpg_refill_target'
  | 'lpg_refill_daily_target'
  | 'lpg_refill_backlog';

export type WhMetricKey =
  | 'wh_entry_qty'
  | 'wh_transfer_in_qty'
  | 'wh_transfer_out_qty'
  | 'wh_gap_damage_qty'
  | 'wh_dist_out_qty'
  | 'wh_tx_qty'
  | 'our_wh_stock'
  | 'cuboid_stock'
  | 'stock_mismatch';

export type MetricKey = string;

export type HhCalcMode = 'max_item_hh' | 'sum_item_hh' | 'manual_required';
export type DimSortMode = 'db' | 'asc' | 'desc' | 'custom';
export type MetricTone = 'slate' | 'emerald' | 'amber' | 'indigo' | 'sky' | 'orange' | 'violet';

export type QueryOperator =
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'eq'
  | 'neq'
  | 'between'
  | 'contains'
  | 'not_contains'
  | 'starts_with'
  | 'is_empty'
  | 'is_not_empty';

export interface QueryRuleDef {
  id: string;
  fieldKind: 'metric' | 'dimension';
  fieldKey: string;
  operator: QueryOperator;
  value: string;
  value2?: string;
}

export interface CalculatedFieldDef {
  id: string;
  label: string;
  expression: string;
  isPercentage?: boolean;
  tone?: MetricTone;
}

export interface CustomMergedHeader {
  id: string;
  title: string;
  targetColIds: string[];
  tone?: 'indigo' | 'emerald' | 'amber' | 'slate' | 'sky';
}

export const SEVEN_COL_METRICS: DistMetricKey[] = [
  'total_manifest_target',
  'total_manifest_distributed',
  'total_achievement_pct',
  'previous_distribution',
  'range_target',
  'range_achieved',
  'range_achievement_pct',
];

export const DIST_DIMENSION_META: Record<
  DistDimensionKey,
  { label: string; short: string; description: string }
> = {
  dp: {
    label: 'Distribution Point',
    short: 'Distribution Point',
    description: 'Group by Distribution Point',
  },
  stream: {
    label: 'Stream (LPG / NFI)',
    short: 'Stream (LPG / NFI)',
    description: 'Split between LPG and NFI',
  },
  manifest_type: {
    label: 'Manifest Type',
    short: 'Manifest Type',
    description: 'Group by Manifest Category / Type',
  },
  manifest: {
    label: 'Manifest Name',
    short: 'Manifest Name',
    description: 'Individual Manifest breakdown',
  },
  product: {
    label: 'Product Name',
    short: 'Product Name',
    description: 'Warehouse & Distribution Product',
  },
  date: {
    label: 'Date (Daily)',
    short: 'Date (Daily)',
    description: 'Day-by-day dates within selected range',
  },
  month: {
    label: 'Month',
    short: 'Month',
    description: 'Month-by-month grouping',
  },
};

export const WH_DIMENSION_META: Record<
  WhDimensionKey,
  { label: string; short: string; description: string }
> = {
  warehouse: {
    label: 'Warehouse Name',
    short: 'Warehouse Name',
    description: 'Primary Internal Warehouse',
  },
  from_wh: {
    label: 'From Warehouse',
    short: 'From Warehouse',
    description: 'Source / Sending Warehouse',
  },
  to_wh: {
    label: 'To Warehouse / Destination',
    short: 'To Warehouse / Destination',
    description: 'Receiving Warehouse, DP, or Partner',
  },
  tx_type: {
    label: 'Transaction Type',
    short: 'Transaction Type',
    description: 'Stock Entry, Transfer, Gap/Damage, Distribution Out, Contingency',
  },
  destination_type: {
    label: 'Received To / Destination Type',
    short: 'Received To / Destination Type',
    description: 'Warehouse, Distribution Point, Partner, Contingency',
  },
  partner: {
    label: 'Partner / Received From',
    short: 'Partner / Received From',
    description: 'Supplier, Donor, or Partner Name',
  },
  product: {
    label: 'Product Name',
    short: 'Product Name',
    description: 'Inventory Product',
  },
  reference_no: {
    label: 'Reference / Transaction No',
    short: 'Reference / Transaction No',
    description: 'Transfer or Entry Reference Number',
  },
  date: {
    label: 'Date (Daily)',
    short: 'Date (Daily)',
    description: 'Transaction or Stock Date',
  },
  month: {
    label: 'Month',
    short: 'Month',
    description: 'Transaction Month',
  },
  cuboid_wh: {
    label: 'CUBOID Warehouse Name',
    short: 'CUBOID Warehouse Name',
    description: 'Donor Portal (CUBOID) Warehouse Name',
  },
};

export const DIST_METRIC_META: Record<
  DistMetricKey,
  {
    label: string;
    short: string;
    isPct?: boolean;
    tone: MetricTone;
    group: 'hh7' | 'qty' | 'hh' | 'refill';
  }
> = {
  total_manifest_target: {
    label: 'Total Manifest Target',
    short: 'Total Manifest Target',
    tone: 'slate',
    group: 'hh7',
  },
  total_manifest_distributed: {
    label: 'Total Manifest Distributed',
    short: 'Total Manifest Distributed',
    tone: 'emerald',
    group: 'hh7',
  },
  total_achievement_pct: {
    label: 'Total Achievement (%)',
    short: 'Total Achievement (%)',
    isPct: true,
    tone: 'slate',
    group: 'hh7',
  },
  previous_distribution: {
    label: 'Previous Distribution',
    short: 'Previous Distribution',
    tone: 'amber',
    group: 'hh7',
  },
  range_target: {
    label: 'Target within Date Range',
    short: 'Target within Date Range',
    tone: 'indigo',
    group: 'hh7',
  },
  range_achieved: {
    label: 'Achievement within Date Range',
    short: 'Achievement within Date Range',
    tone: 'sky',
    group: 'hh7',
  },
  range_achievement_pct: {
    label: 'Achievement (%) within Date Range',
    short: 'Achievement (%) within Date Range',
    isPct: true,
    tone: 'indigo',
    group: 'hh7',
  },
  distributed_qty: {
    label: 'Distributed Quantity (Period)',
    short: 'Distributed Quantity (Period)',
    tone: 'emerald',
    group: 'qty',
  },
  prev_distributed_qty: {
    label: 'Previous Distributed Quantity',
    short: 'Previous Distributed Quantity',
    tone: 'amber',
    group: 'qty',
  },
  total_distributed_qty: {
    label: 'Total Distributed Quantity',
    short: 'Total Distributed Quantity',
    tone: 'emerald',
    group: 'qty',
  },
  item_hh: {
    label: 'Distributed Item Household (Period)',
    short: 'Distributed Item Household (Period)',
    tone: 'sky',
    group: 'hh',
  },
  prev_item_hh: {
    label: 'Previous Item Household',
    short: 'Previous Item Household',
    tone: 'amber',
    group: 'hh',
  },
  manifest_hh: {
    label: 'Manifest Household (Period)',
    short: 'Manifest Household (Period)',
    tone: 'indigo',
    group: 'hh',
  },
  lpg_refill_target: {
    label: 'LPG Refill Target (Including Backlog)',
    short: 'LPG Refill Target (Including Backlog)',
    tone: 'orange',
    group: 'refill',
  },
  lpg_refill_daily_target: {
    label: 'LPG Refill Daily Target',
    short: 'LPG Refill Daily Target',
    tone: 'orange',
    group: 'refill',
  },
  lpg_refill_backlog: {
    label: 'LPG Monthly Backlog',
    short: 'LPG Monthly Backlog',
    tone: 'amber',
    group: 'refill',
  },
};

export const WH_METRIC_META: Record<
  WhMetricKey,
  { label: string; short: string; isPct?: boolean; tone: MetricTone; group: 'tx' | 'stock' }
> = {
  wh_entry_qty: {
    label: 'Stock Entry / Received Quantity',
    short: 'Stock Entry / Received Quantity',
    tone: 'emerald',
    group: 'tx',
  },
  wh_transfer_in_qty: {
    label: 'Transfer In Quantity',
    short: 'Transfer In Quantity',
    tone: 'sky',
    group: 'tx',
  },
  wh_transfer_out_qty: {
    label: 'Transfer Out Quantity',
    short: 'Transfer Out Quantity',
    tone: 'indigo',
    group: 'tx',
  },
  wh_gap_damage_qty: {
    label: 'Gap / Damage Quantity',
    short: 'Gap / Damage Quantity',
    tone: 'amber',
    group: 'tx',
  },
  wh_dist_out_qty: {
    label: 'Distribution Out Quantity',
    short: 'Distribution Out Quantity',
    tone: 'orange',
    group: 'tx',
  },
  wh_tx_qty: {
    label: 'Net Warehouse Movement',
    short: 'Net Warehouse Movement',
    tone: 'slate',
    group: 'tx',
  },
  our_wh_stock: {
    label: 'Our Warehouse Live Stock',
    short: 'Our Warehouse Live Stock',
    tone: 'emerald',
    group: 'stock',
  },
  cuboid_stock: {
    label: 'CUBOID Auto-Saved Stock',
    short: 'CUBOID Auto-Saved Stock',
    tone: 'indigo',
    group: 'stock',
  },
  stock_mismatch: {
    label: 'Stock Mismatch (Our Stock − CUBOID)',
    short: 'Stock Mismatch (Our Stock − CUBOID)',
    tone: 'amber',
    group: 'stock',
  },
};

export interface DynamicReportTab {
  id: string;
  title: string;
  domain?: CubeDomain;
  dbTableName?: string;
  customReportTitle?: string;
  customSubtitle?: string;
  rows: DimensionKey[];
  columns: DimensionKey[];
  summaryMetrics: MetricKey[];
  values: MetricKey[];
  calculatedFields: CalculatedFieldDef[];
  customMergedHeaders: CustomMergedHeader[];
  customLeafOrder: string[];
  customRowOrder: string[];
  dimSortModes: Record<string, DimSortMode>;
  customDimOrder: Record<string, string[]>;
  dimFilters: Record<string, string[]>;
  queryMatchMode?: 'AND' | 'OR';
  queryRules?: QueryRuleDef[];
  showRowGroupTotals: boolean;
  showColGroupTotals: boolean;
  showRowTotal: boolean;
  showColTotal: boolean;
  hideZeroRows: boolean;
}

export interface LeafColumnSpec {
  id: string;
  topCustomBanner: string;
  topCustomTone?: 'indigo' | 'emerald' | 'amber' | 'slate' | 'sky';
  groupPath: string[];
  metricLabel: string;
  metricKey: MetricKey;
  isPct: boolean;
  tone: MetricTone;
  kind: 'summary' | 'pivot_leaf' | 'col_group_total' | 'row_total';
}

export interface PivotHeaderCell {
  label: string;
  colSpan: number;
  rowSpan: number;
  kind:
    | 'dim'
    | 'custom_banner'
    | 'summary'
    | 'pivot_group'
    | 'pivot_leaf'
    | 'col_group_total'
    | 'row_total';
  tone?: MetricTone;
  leafColId?: string;
  dimKey?: string;
}

export interface PivotOutputRow {
  id: string;
  rowKey: string;
  rowType: 'data' | 'row_group_total' | 'grand_total';
  groupLevel: number;
  sl: number | string;
  dimValues: string[];
  cells: Record<string, number | string>;
}

export interface PivotTableResult {
  tabId: string;
  tabTitle: string;
  domain: CubeDomain;
  customReportTitle: string;
  customSubtitle: string;
  rangeLabel: string;
  rowDimensions: DimensionKey[];
  rowHeaders: string[];
  hasCustomTopBanner: boolean;
  headerRows: PivotHeaderCell[][];
  leafColumns: LeafColumnSpec[];
  bodyRows: PivotOutputRow[];
  totalRow: PivotOutputRow | null;
  meta: {
    activeRecordCount: number;
    dataRowCount: number;
    subtotalRowCount: number;
    leafColumnCount: number;
    truncatedColumns?: boolean;
    queryFilteredOutCount?: number;
  };
}

export interface NormalizedManifest {
  id: string;
  title: string;
  sortOrder: number;
  dpId: string;
  dpName: string;
  dpOrder: number;
  manifestType: string;
  typeOrder: number;
  stream: 'LPG' | 'NFI';
  hhMode: HhCalcMode;
  targetTotalHh: number;
  validFrom: string;
  validTo: string;
  productIds: Set<string>;
}

export interface NormalizedDistLine {
  distId: string;
  date: string;
  month: string;
  dpId: string;
  dpName: string;
  dpOrder: number;
  manifestId: string;
  manifestTitle: string;
  manifestOrder: number;
  manifestType: string;
  typeOrder: number;
  stream: 'LPG' | 'NFI';
  hhMode: HhCalcMode;
  productId: string;
  productName: string;
  productOrder: number;
  qty: number;
  itemHh: number;
  manifestTotalHh: number | null;
}

export interface NormalizedRefillTarget {
  dpId: string;
  date: string;
  month: string;
  qty: number;
}

export interface NormalizedWhTransaction {
  id: string;
  date: string;
  month: string;
  warehouseId: string;
  warehouseName: string;
  fromWhId: string;
  fromWhName: string;
  toWhId: string;
  toWhName: string;
  txType: string;
  txCategory: 'entry' | 'transfer_in' | 'transfer_out' | 'gap_damage' | 'dist_out' | 'other';
  destinationType: string;
  partnerId: string;
  partnerName: string;
  productId: string;
  productName: string;
  productOrder: number;
  referenceNo: string;
  cuboidWhName: string;
  qty: number;
  signedQty: number;
}

export interface NormalizedWhStockRow {
  warehouseId: string;
  warehouseName: string;
  warehouseOrder: number;
  productId: string;
  productName: string;
  productOrder: number;
  cuboidWhName: string;
  ourStock: number;
  cuboidStock: number;
}

export interface EngineDataSource {
  fromDate: string;
  toDate: string;
  dps: {
    id: string;
    name: string;
    code: string | null;
    lpg_warehouse_id?: string | null;
    nfi_warehouse_id?: string | null;
    sort_order: number;
  }[];
  manifestTypes: { id: string; name: string; sort_order: number }[];
  products: { id: string; name: string; code: string | null; sort_order: number }[];
  warehouses: { id: string; name: string; code: string | null; sort_order: number }[];
  partners: { id: string; name: string; type: string | null }[];
  manifests: NormalizedManifest[];
  rangeLines: NormalizedDistLine[];
  pastLines: NormalizedDistLine[];
  refillTargets: NormalizedRefillTarget[];
  monthlyBacklogByDp: Map<string, number>;
  whTransactions: NormalizedWhTransaction[];
  whStocks: NormalizedWhStockRow[];
  dbTableRows?: Record<string, any[]>;
  dbTableDateCols?: Record<string, string>;
}

interface DimOption {
  key: string;
  label: string;
  sortKey: string;
  sortNum: number;
}

type ConstraintMap = Record<string, string>;

const MONTHS_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

const MAX_SAFE_LEAF_COLS = 350;

export function formatDateDMY(iso: string): string {
  const clean = String(iso || '').split('T')[0].trim();
  const [y, m, d] = clean.split('-');
  return y && m && d ? `${d}/${m}/${y}` : clean;
}

export function formatMonthLabel(ym: string): string {
  const [y, m] = String(ym || '').split('-').map(Number);
  if (!y || !m || m < 1 || m > 12) return ym;
  return `${MONTHS_SHORT[m - 1]} ${y}`;
}

export function formatRangeLabel(fromDate: string, toDate: string): string {
  const f = formatDateDMY(fromDate);
  const t = formatDateDMY(toDate);
  if (!f && !t) return 'Selected Period';
  if (f === t) return f;
  return `${f} to ${t}`;
}

export function isCalcMetricKey(mk: MetricKey): boolean {
  return String(mk).startsWith('calc:');
}

export function isDbMetricKey(mk: MetricKey): boolean {
  return String(mk).startsWith('db:');
}

export function isDbDimKey(dim: DimensionKey): boolean {
  return String(dim).startsWith('dbcol:');
}

export function parseDbDimKey(dim: string): { table: string; col: string } | null {
  if (!dim.startsWith('dbcol:')) return null;
  const parts = dim.split(':');
  if (parts.length < 3) return null;
  return { table: parts[1], col: parts.slice(2).join(':') };
}

export function parseDbMetricKey(
  mk: string,
  fallbackTable?: string
): { table: string; agg: string; col: string } | null {
  if (!mk.startsWith('db:')) return null;
  const parts = mk.split(':');
  if (parts.length >= 4) {
    return { table: parts[1], agg: parts[2], col: parts.slice(3).join(':') };
  }
  if (parts.length === 3 && fallbackTable) {
    return { table: fallbackTable, agg: parts[1], col: parts[2] };
  }
  return null;
}

export function getDimensionLabel(_domainOrDim: string, maybeDim?: string): string {
  const dim = maybeDim !== undefined ? maybeDim : _domainOrDim;
  if (dim in DIST_DIMENSION_META) {
    return DIST_DIMENSION_META[dim as DistDimensionKey].label;
  }
  if (dim in WH_DIMENSION_META) {
    return WH_DIMENSION_META[dim as WhDimensionKey].label;
  }
  const dbParsed = parseDbDimKey(dim);
  if (dbParsed) {
    const niceTable = dbParsed.table.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    const niceCol = dbParsed.col.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    return `${niceTable}: ${niceCol}`;
  }
  return dim.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export function resolveMetricDisplayInfo(
  _domain: CubeDomain,
  mk: MetricKey,
  rangeLabel: string,
  calcFields: CalculatedFieldDef[],
  fallbackDbTable?: string
): { label: string; short: string; isPct: boolean; tone: MetricTone } {
  if (isCalcMetricKey(mk)) {
    const calcId = mk.slice(5);
    const found = calcFields.find((c) => c.id === calcId);
    if (found) {
      return {
        label: found.label,
        short: found.label,
        isPct: Boolean(found.isPercentage),
        tone: found.tone || 'violet',
      };
    }
    return { label: 'Calculated Field', short: 'Calculated Field', isPct: false, tone: 'violet' };
  }

  const dbParsed = parseDbMetricKey(mk, fallbackDbTable);
  if (dbParsed) {
    const niceTable = dbParsed.table.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    if (dbParsed.agg === 'count') {
      return {
        label: `Row Count (${niceTable})`,
        short: `Row Count (${niceTable})`,
        isPct: false,
        tone: 'violet',
      };
    }
    const cleanCol = dbParsed.col.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    const aggLbl = dbParsed.agg.toUpperCase();
    return {
      label: `${aggLbl} of ${cleanCol} (${niceTable})`,
      short: `${aggLbl} of ${cleanCol} (${niceTable})`,
      isPct: false,
      tone: dbParsed.agg === 'sum' ? 'emerald' : 'sky',
    };
  }

  if (mk in WH_METRIC_META) {
    const meta = WH_METRIC_META[mk as WhMetricKey];
    return {
      label: meta.label,
      short: meta.label,
      isPct: Boolean(meta.isPct),
      tone: meta.tone,
    };
  }

  if (mk === 'range_target') {
    return {
      label: `Target within (${rangeLabel})`,
      short: 'Target within Date Range',
      isPct: false,
      tone: 'indigo',
    };
  }
  if (mk === 'range_achieved') {
    return {
      label: `Achievement within (${rangeLabel})`,
      short: 'Achievement within Date Range',
      isPct: false,
      tone: 'sky',
    };
  }
  if (mk === 'range_achievement_pct') {
    return {
      label: `Achievement (%) within (${rangeLabel})`,
      short: 'Achievement (%) within Date Range',
      isPct: true,
      tone: 'indigo',
    };
  }

  if (mk in DIST_METRIC_META) {
    const meta = DIST_METRIC_META[mk as DistMetricKey];
    return {
      label: meta.label,
      short: meta.label,
      isPct: Boolean(meta.isPct),
      tone: meta.tone,
    };
  }

  return { label: mk, short: mk, isPct: false, tone: 'slate' };
}

function formatPct(achieved: number, target: number): string {
  if (target > 0) return `${((achieved / target) * 100).toFixed(2)}%`;
  if (achieved > 0) return '100.00%';
  return '0.00%';
}

function normalizeSortOrder(val: any): number {
  const num = Number(val);
  return Number.isFinite(num) && num > 0 ? num : 999999;
}

// ============================================================================
// SAFE RECURSIVE-DESCENT MATH & CONDITIONAL FORMULA EVALUATOR
// Supports: [metric], [calc:id], numbers, +, -, *, /, ( ), >, >=, <, <=, =, !=
// Functions: SUM(...), AVG(...), MAX(...), MIN(...), ABS(...), IF(cond, t, f)
// ============================================================================

export function extractExpressionMetricKeys(expression: string): string[] {
  const keys: string[] = [];
  const regex = /\[([^\]]+)\]/g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(expression || '')) !== null) {
    const k = m[1].trim();
    if (k && !keys.includes(k)) keys.push(k);
  }
  return keys;
}

export function validateFormulaSyntax(expression: string): string | null {
  const s = String(expression || '').trim();
  if (!s) return 'Enter a formula expression.';
  let parenDepth = 0;
  let bracketOpen = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '[') {
      if (bracketOpen) return 'Nested "[" is not allowed inside a field reference.';
      bracketOpen = true;
    } else if (ch === ']') {
      if (!bracketOpen) return 'Unmatched "]" bracket.';
      bracketOpen = false;
    } else if (!bracketOpen) {
      if (ch === '(') parenDepth++;
      else if (ch === ')') {
        parenDepth--;
        if (parenDepth < 0) return 'Unmatched ")" parenthesis.';
      }
    }
  }
  if (bracketOpen) return 'Unclosed "[" field bracket.';
  if (parenDepth !== 0) return 'Unclosed "(" parenthesis.';
  return null;
}

type ExprToken =
  | { type: 'num'; value: number }
  | { type: 'op'; value: '+' | '-' | '*' | '/' | '>' | '>=' | '<' | '<=' | '=' | '!=' }
  | { type: 'paren'; value: '(' | ')' }
  | { type: 'comma' }
  | { type: 'fn'; value: string };

function tokenizeExpression(expr: string, valuesMap: Record<string, number>): ExprToken[] {
  const tokens: ExprToken[] = [];
  let i = 0;
  const s = String(expr || '');

  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (ch === '[') {
      const end = s.indexOf(']', i + 1);
      if (end === -1) break;
      const key = s.slice(i + 1, end).trim();
      const val = valuesMap[key];
      tokens.push({ type: 'num', value: Number.isFinite(val) ? val : 0 });
      i = end + 1;
      continue;
    }
    const two = s.slice(i, i + 2);
    if (two === '>=' || two === '<=' || two === '!=' || two === '==') {
      tokens.push({ type: 'op', value: two === '==' ? '=' : (two as any) });
      i += 2;
      continue;
    }
    if (
      ch === '>' ||
      ch === '<' ||
      ch === '=' ||
      ch === '+' ||
      ch === '-' ||
      ch === '*' ||
      ch === '/'
    ) {
      tokens.push({ type: 'op', value: ch as any });
      i++;
      continue;
    }
    if (ch === '(' || ch === ')') {
      tokens.push({ type: 'paren', value: ch });
      i++;
      continue;
    }
    if (ch === ',') {
      tokens.push({ type: 'comma' });
      i++;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let j = i;
      while (j < s.length && /[0-9.]/.test(s[j])) j++;
      const num = parseFloat(s.slice(i, j));
      tokens.push({ type: 'num', value: Number.isFinite(num) ? num : 0 });
      i = j;
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      let j = i;
      while (j < s.length && /[a-zA-Z0-9_]/.test(s[j])) j++;
      tokens.push({ type: 'fn', value: s.slice(i, j).toUpperCase() });
      i = j;
      continue;
    }
    i++;
  }
  return tokens;
}

export function evaluateFormulaExpression(
  expression: string,
  baseValues: Record<string, number | string>
): number {
  const numMap: Record<string, number> = {};
  for (const [k, v] of Object.entries(baseValues)) {
    if (typeof v === 'number') {
      numMap[k] = Number.isFinite(v) ? v : 0;
    } else {
      const parsed = parseFloat(String(v || '0').replace(/[%,]/g, ''));
      numMap[k] = Number.isFinite(parsed) ? parsed : 0;
    }
  }

  const tokens = tokenizeExpression(expression, numMap);
  if (tokens.length === 0) return 0;

  let pos = 0;
  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  const parseComparison = (): number => {
    let left = parseExpr();
    while (
      peek()?.type === 'op' &&
      ['>', '>=', '<', '<=', '=', '!='].includes((peek() as any).value)
    ) {
      const op = (consume() as any).value as '>' | '>=' | '<' | '<=' | '=' | '!=';
      const right = parseExpr();
      if (op === '>') left = left > right ? 1 : 0;
      else if (op === '>=') left = left >= right ? 1 : 0;
      else if (op === '<') left = left < right ? 1 : 0;
      else if (op === '<=') left = left <= right ? 1 : 0;
      else if (op === '=') left = Math.abs(left - right) < 1e-9 ? 1 : 0;
      else if (op === '!=') left = Math.abs(left - right) >= 1e-9 ? 1 : 0;
    }
    return left;
  };

  const parseExpr = (): number => {
    let left = parseTerm();
    while (
      peek()?.type === 'op' &&
      ((peek() as any).value === '+' || (peek() as any).value === '-')
    ) {
      const op = (consume() as { type: 'op'; value: '+' | '-' }).value;
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  };

  const parseTerm = (): number => {
    let left = parseFactor();
    while (
      peek()?.type === 'op' &&
      ((peek() as any).value === '*' || (peek() as any).value === '/')
    ) {
      const op = (consume() as { type: 'op'; value: '*' | '/' }).value;
      const right = parseFactor();
      if (op === '*') left = left * right;
      else left = right === 0 ? 0 : left / right;
    }
    return left;
  };

  const parseFactor = (): number => {
    const t = peek();
    if (!t) return 0;

    if (t.type === 'op' && (t.value === '+' || t.value === '-')) {
      consume();
      const val = parseFactor();
      return t.value === '-' ? -val : val;
    }

    if (t.type === 'num') {
      consume();
      return t.value;
    }

    if (t.type === 'paren' && t.value === '(') {
      consume();
      const val = parseComparison();
      if (peek()?.type === 'paren' && (peek() as any).value === ')') consume();
      return val;
    }

    if (t.type === 'fn') {
      consume();
      const fnName = t.value;
      const args: number[] = [];
      if (peek()?.type === 'paren' && (peek() as any).value === '(') {
        consume();
        if (!(peek()?.type === 'paren' && (peek() as any).value === ')')) {
          args.push(parseComparison());
          while (peek()?.type === 'comma') {
            consume();
            args.push(parseComparison());
          }
        }
        if (peek()?.type === 'paren' && (peek() as any).value === ')') consume();
      }
      if (args.length === 0) return 0;
      if (fnName === 'IF') return args[0] !== 0 ? (args[1] ?? 0) : (args[2] ?? 0);
      if (fnName === 'SUM') return args.reduce((a, b) => a + b, 0);
      if (fnName === 'MAX') return Math.max(...args);
      if (fnName === 'MIN') return Math.min(...args);
      if (fnName === 'ABS') return Math.abs(args[0]);
      if (fnName === 'AVG') return args.reduce((a, b) => a + b, 0) / args.length;
      return args[0];
    }

    consume();
    return 0;
  };

  try {
    const res = parseComparison();
    if (!Number.isFinite(res)) return 0;
    return Math.round(res * 100) / 100;
  } catch {
    return 0;
  }
}

// ============================================================================
// QUERY CONDITION EVALUATOR (>, >=, <, <=, =, !=, Between, Contains, etc.)
// ============================================================================

function parseNumericVal(raw: number | string | undefined): number {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0;
  const n = parseFloat(String(raw || '0').replace(/[%,]/g, '').trim());
  return Number.isFinite(n) ? n : 0;
}

function evaluateSingleQueryRule(
  rule: QueryRuleDef,
  rowMetricValues: Record<string, number | string>,
  rowDimLabels: Record<string, string>
): boolean {
  const op = rule.operator;

  if (rule.fieldKind === 'dimension') {
    const rawText = String(rowDimLabels[rule.fieldKey] ?? '').trim();
    const lowText = rawText.toLowerCase();
    const target = String(rule.value || '').trim().toLowerCase();

    if (op === 'is_empty') return rawText === '' || rawText === '-' || rawText === '(Empty)';
    if (op === 'is_not_empty') return rawText !== '' && rawText !== '-' && rawText !== '(Empty)';
    if (!target) return true;
    if (op === 'contains') return lowText.includes(target);
    if (op === 'not_contains') return !lowText.includes(target);
    if (op === 'starts_with') return lowText.startsWith(target);
    if (op === 'eq') return lowText === target;
    if (op === 'neq') return lowText !== target;
    return true;
  }

  const numVal = parseNumericVal(rowMetricValues[rule.fieldKey]);
  if (op === 'is_empty') return numVal === 0;
  if (op === 'is_not_empty') return numVal !== 0;

  const target1 = parseFloat(String(rule.value ?? '').replace(/[%,]/g, '').trim());
  if (!Number.isFinite(target1)) return true;

  if (op === 'gt') return numVal > target1;
  if (op === 'gte') return numVal >= target1;
  if (op === 'lt') return numVal < target1;
  if (op === 'lte') return numVal <= target1;
  if (op === 'eq') return Math.abs(numVal - target1) < 1e-6;
  if (op === 'neq') return Math.abs(numVal - target1) >= 1e-6;
  if (op === 'between') {
    const target2 = parseFloat(String(rule.value2 ?? '').replace(/[%,]/g, '').trim());
    if (!Number.isFinite(target2)) return numVal >= target1;
    const lo = Math.min(target1, target2);
    const hi = Math.max(target1, target2);
    return numVal >= lo && numVal <= hi;
  }
  return true;
}

// ============================================================================
// DOMAIN HELPERS
// ============================================================================

function isManifestActiveOnDateOrMonth(
  m: NormalizedManifest,
  dateKey?: string,
  monthKey?: string
): boolean {
  if (!dateKey && !monthKey) return true;
  const vf = m.validFrom;
  const vt = m.validTo;
  if (dateKey) {
    if (vf && vt) return dateKey >= vf && dateKey <= vt;
    if (vt) return dateKey <= vt;
    if (vf) return dateKey >= vf;
    return true;
  }
  if (monthKey) {
    const [y, mo] = monthKey.split('-').map(Number);
    if (!y || !mo) return true;
    const lastDay = new Date(Date.UTC(y, mo, 0)).getUTCDate();
    const mStart = `${y}-${String(mo).padStart(2, '0')}-01`;
    const mEnd = `${y}-${String(mo).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
    if (vf && vt) return vf <= mEnd && vt >= mStart;
    if (vt) return vt >= mStart;
    if (vf) return vf <= mEnd;
    return true;
  }
  return true;
}

function computeDedupHhFromLines(lines: NormalizedDistLine[]): number {
  if (lines.length === 0) return 0;
  const grouped = new Map<
    string,
    { hhMode: HhCalcMode; explicitHh: number | null; itemHhs: number[] }
  >();

  for (const l of lines) {
    if (!l.manifestId) continue;
    const gk = `${l.distId}__${l.manifestId}`;
    let grp = grouped.get(gk);
    if (!grp) {
      grp = { hhMode: l.hhMode, explicitHh: null, itemHhs: [] };
      grouped.set(gk, grp);
    }
    if (l.manifestTotalHh !== null && l.manifestTotalHh > 0) {
      grp.explicitHh =
        grp.explicitHh === null ? l.manifestTotalHh : Math.max(grp.explicitHh, l.manifestTotalHh);
    }
    const cand = l.itemHh > 0 ? l.itemHh : l.qty;
    if (cand > 0) grp.itemHhs.push(cand);
  }

  let total = 0;
  for (const grp of grouped.values()) {
    if (grp.explicitHh !== null && grp.explicitHh > 0) {
      total += grp.explicitHh;
      continue;
    }
    if (grp.itemHhs.length === 0) continue;
    if (grp.hhMode === 'sum_item_hh') {
      total += grp.itemHhs.reduce((s, v) => s + v, 0);
    } else {
      total += grp.itemHhs.reduce((mx, v) => Math.max(mx, v), 0);
    }
  }
  return total;
}

function extractRowDateIso(row: any, preferredDateCol?: string): string {
  const raw =
    (preferredDateCol && row?.[preferredDateCol]) ||
    row?.distribution_date ||
    row?.transfer_date ||
    row?.stock_date ||
    row?.target_date ||
    row?.report_date ||
    row?.begin_date ||
    row?.created_at ||
    '';
  if (!raw) return '';
  const s = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const dt = new Date(s);
  if (isNaN(dt.getTime())) return '';
  const gmt6 = new Date(dt.getTime() + 6 * 60 * 60 * 1000);
  return `${gmt6.getUTCFullYear()}-${String(gmt6.getUTCMonth() + 1).padStart(2, '0')}-${String(
    gmt6.getUTCDate()
  ).padStart(2, '0')}`;
}

// ============================================================================
// UNIFIED CROSS-DOMAIN N-LEVEL PIVOT ENGINE WITH DYNAMIC QUERY SUBTOTALS
// ============================================================================

export function buildDynamicPivotTable(
  tab: DynamicReportTab,
  source: EngineDataSource
): PivotTableResult {
  const rangeLabel = formatRangeLabel(source.fromDate, source.toDate);
  const calcFields = Array.isArray(tab.calculatedFields) ? tab.calculatedFields : [];
  const calcFieldMap = new Map(calcFields.map((c) => [c.id, c]));
  const dimFilters = tab.dimFilters || {};
  const fallbackDbTable = tab.dbTableName;

  const activeQueryRules = (tab.queryRules || []).filter((r) => {
    if (!r || !r.fieldKey) return false;
    if (r.operator === 'is_empty' || r.operator === 'is_not_empty') return true;
    return String(r.value ?? '').trim() !== '';
  });
  const queryMatchMode: 'AND' | 'OR' = tab.queryMatchMode === 'OR' ? 'OR' : 'AND';
  const hasActiveQueryRules = activeQueryRules.length > 0;

  const dpObjMap = new Map(source.dps.map((d) => [d.id, d]));
  const whIdsByDp = new Map<string, Set<string>>();
  const dpStreamsByWh = new Map<string, { dpId: string; stream: 'LPG' | 'NFI' }[]>();

  for (const dp of source.dps) {
    const whSet = new Set<string>();
    if (dp.lpg_warehouse_id) {
      whSet.add(dp.lpg_warehouse_id);
      const arr = dpStreamsByWh.get(dp.lpg_warehouse_id) || [];
      arr.push({ dpId: dp.id, stream: 'LPG' });
      dpStreamsByWh.set(dp.lpg_warehouse_id, arr);
    }
    if (dp.nfi_warehouse_id) {
      whSet.add(dp.nfi_warehouse_id);
      const arr = dpStreamsByWh.get(dp.nfi_warehouse_id) || [];
      arr.push({ dpId: dp.id, stream: 'NFI' });
      dpStreamsByWh.set(dp.nfi_warehouse_id, arr);
    }
    whIdsByDp.set(dp.id, whSet);
  }

  const getLinkedWhIdsForDp = (dpId: string, stream?: string): Set<string> => {
    const dp = dpObjMap.get(dpId);
    const out = new Set<string>();
    if (!dp) return out;
    if (stream === 'LPG') {
      if (dp.lpg_warehouse_id) out.add(dp.lpg_warehouse_id);
    } else if (stream === 'NFI') {
      if (dp.nfi_warehouse_id) out.add(dp.nfi_warehouse_id);
    } else {
      if (dp.lpg_warehouse_id) out.add(dp.lpg_warehouse_id);
      if (dp.nfi_warehouse_id) out.add(dp.nfi_warehouse_id);
    }
    return out;
  };

  const getFilterSet = (dim: string): Set<string> | null => {
    const arr = dimFilters[dim];
    if (!Array.isArray(arr) || arr.length === 0) return null;
    return new Set(arr.map(String));
  };

  const dpFilter = getFilterSet('dp');
  const streamFilter = getFilterSet('stream');
  const typeFilter = getFilterSet('manifest_type');
  const typeFilterLower = typeFilter
    ? new Set(Array.from(typeFilter).map((s) => s.toLowerCase()))
    : null;
  const manifestFilter = getFilterSet('manifest');
  const prodFilter = getFilterSet('product');
  const dateFilter = getFilterSet('date');
  const monthFilter = getFilterSet('month');

  const whFilter = getFilterSet('warehouse');
  const fromWhFilter = getFilterSet('from_wh');
  const toWhFilter = getFilterSet('to_wh');
  const txTypeFilter = getFilterSet('tx_type');
  const destTypeFilter = getFilterSet('destination_type');
  const partnerFilter = getFilterSet('partner');
  const refFilter = getFilterSet('reference_no');
  const cuboidWhFilter = getFilterSet('cuboid_wh');

  const whIdsAllowedByDpFilter = dpFilter
    ? new Set(Array.from(dpFilter).flatMap((dpId) => Array.from(whIdsByDp.get(dpId) || [])))
    : null;

  const dpIdsAllowedByWhFilter = whFilter
    ? new Set(
        Array.from(whFilter).flatMap((wId) => (dpStreamsByWh.get(wId) || []).map((x) => x.dpId))
      )
    : null;

  const distRangeLines = source.rangeLines.filter((l) => {
    if (dpFilter && !dpFilter.has(l.dpId)) return false;
    if (
      dpIdsAllowedByWhFilter &&
      dpIdsAllowedByWhFilter.size > 0 &&
      !dpIdsAllowedByWhFilter.has(l.dpId)
    )
      return false;
    if (streamFilter && !streamFilter.has(l.stream)) return false;
    if (typeFilterLower && !typeFilterLower.has(l.manifestType.toLowerCase())) return false;
    if (manifestFilter && !manifestFilter.has(l.manifestId)) return false;
    if (prodFilter && !prodFilter.has(l.productId)) return false;
    if (dateFilter && !dateFilter.has(l.date)) return false;
    if (monthFilter && !monthFilter.has(l.month)) return false;
    return true;
  });

  const rangeManifestProductsMap = new Map<string, Set<string>>();
  for (const l of distRangeLines) {
    if (!l.manifestId || !l.productId) continue;
    if (!rangeManifestProductsMap.has(l.manifestId)) {
      rangeManifestProductsMap.set(l.manifestId, new Set());
    }
    rangeManifestProductsMap.get(l.manifestId)!.add(l.productId);
  }

  const distManifests = source.manifests.filter((m) => {
    if (dpFilter && !dpFilter.has(m.dpId)) return false;
    if (
      dpIdsAllowedByWhFilter &&
      dpIdsAllowedByWhFilter.size > 0 &&
      !dpIdsAllowedByWhFilter.has(m.dpId)
    )
      return false;
    if (streamFilter && !streamFilter.has(m.stream)) return false;
    if (typeFilterLower && !typeFilterLower.has(m.manifestType.toLowerCase())) return false;
    if (manifestFilter && !manifestFilter.has(m.id)) return false;
    if (prodFilter) {
      const hasAssigned = Array.from(m.productIds).some((pid) => prodFilter.has(pid));
      const distProds = rangeManifestProductsMap.get(m.id);
      const hasDist = distProds ? Array.from(distProds).some((pid) => prodFilter.has(pid)) : false;
      if (!hasAssigned && !hasDist) return false;
    }
    return true;
  });

  const distManifestIdSet = new Set(distManifests.map((m) => m.id));
  const distPastLines = source.pastLines.filter((l) => {
    if (!distManifestIdSet.has(l.manifestId)) return false;
    if (dpFilter && !dpFilter.has(l.dpId)) return false;
    if (prodFilter && !prodFilter.has(l.productId)) return false;
    return true;
  });

  const distRefillTargets = source.refillTargets.filter((rt) => {
    if (dpFilter && !dpFilter.has(rt.dpId)) return false;
    if (dateFilter && !dateFilter.has(rt.date)) return false;
    if (monthFilter && !monthFilter.has(rt.month)) return false;
    return true;
  });

  const whTxs = source.whTransactions.filter((t) => {
    if (whFilter && !whFilter.has(t.warehouseId)) return false;
    if (
      whIdsAllowedByDpFilter &&
      whIdsAllowedByDpFilter.size > 0 &&
      !whIdsAllowedByDpFilter.has(t.warehouseId)
    )
      return false;
    if (fromWhFilter && !fromWhFilter.has(t.fromWhId)) return false;
    if (toWhFilter && !toWhFilter.has(t.toWhId)) return false;
    if (txTypeFilter && !txTypeFilter.has(t.txType)) return false;
    if (destTypeFilter && !destTypeFilter.has(t.destinationType)) return false;
    if (partnerFilter && !partnerFilter.has(t.partnerId)) return false;
    if (prodFilter && !prodFilter.has(t.productId)) return false;
    if (refFilter && !refFilter.has(t.referenceNo)) return false;
    if (dateFilter && !dateFilter.has(t.date)) return false;
    if (monthFilter && !monthFilter.has(t.month)) return false;
    if (cuboidWhFilter && !cuboidWhFilter.has(t.cuboidWhName)) return false;
    return true;
  });

  const whStocks = source.whStocks.filter((s) => {
    if (whFilter && !whFilter.has(s.warehouseId)) return false;
    if (
      whIdsAllowedByDpFilter &&
      whIdsAllowedByDpFilter.size > 0 &&
      !whIdsAllowedByDpFilter.has(s.warehouseId)
    )
      return false;
    if (prodFilter && !prodFilter.has(s.productId)) return false;
    if (cuboidWhFilter && !cuboidWhFilter.has(s.cuboidWhName)) return false;
    return true;
  });

  const matchesDistLineWithBridge = (line: NormalizedDistLine, c: ConstraintMap): boolean => {
    if (c.dp && line.dpId !== c.dp) return false;
    if (c.warehouse) {
      const pairs = dpStreamsByWh.get(c.warehouse) || [];
      if (!pairs.some((p) => p.dpId === line.dpId && p.stream === line.stream)) return false;
    }
    if (c.stream && line.stream !== c.stream) return false;
    if (c.manifest_type && line.manifestType !== c.manifest_type) return false;
    if (c.manifest && line.manifestId !== c.manifest) return false;
    if (c.product && line.productId !== c.product) return false;
    if (c.date && line.date !== c.date) return false;
    if (c.month && line.month !== c.month) return false;
    return true;
  };

  const matchesWhTxWithBridge = (tx: NormalizedWhTransaction, c: ConstraintMap): boolean => {
    if (c.warehouse && tx.warehouseId !== c.warehouse) return false;
    if (!c.warehouse && c.dp) {
      const linkedWhs = getLinkedWhIdsForDp(c.dp, c.stream);
      if (linkedWhs.size === 0 || !linkedWhs.has(tx.warehouseId)) return false;
    }
    if (c.from_wh && tx.fromWhId !== c.from_wh) return false;
    if (c.to_wh && tx.toWhId !== c.to_wh) return false;
    if (c.tx_type && tx.txType !== c.tx_type) return false;
    if (c.destination_type && tx.destinationType !== c.destination_type) return false;
    if (c.partner && tx.partnerId !== c.partner) return false;
    if (c.product && tx.productId !== c.product) return false;
    if (c.reference_no && tx.referenceNo !== c.reference_no) return false;
    if (c.date && tx.date !== c.date) return false;
    if (c.month && tx.month !== c.month) return false;
    if (c.cuboid_wh && tx.cuboidWhName !== c.cuboid_wh) return false;
    return true;
  };

  const matchesWhStockWithBridge = (st: NormalizedWhStockRow, c: ConstraintMap): boolean => {
    if (c.warehouse && st.warehouseId !== c.warehouse) return false;
    if (!c.warehouse && c.dp) {
      const linkedWhs = getLinkedWhIdsForDp(c.dp, c.stream);
      if (linkedWhs.size === 0 || !linkedWhs.has(st.warehouseId)) return false;
    }
    if (c.from_wh && st.warehouseId !== c.from_wh) return false;
    if (c.to_wh && st.warehouseId !== c.to_wh) return false;
    if (c.product && st.productId !== c.product) return false;
    if (c.cuboid_wh && st.cuboidWhName !== c.cuboid_wh) return false;
    return true;
  };

  const matchesDbRowWithBridge = (tableName: string, row: any, c: ConstraintMap): boolean => {
    for (const [k, expected] of Object.entries(c)) {
      const dbp = parseDbDimKey(k);
      if (dbp && dbp.table === tableName) {
        if (String(row?.[dbp.col] ?? '(Empty)') !== expected) return false;
      }
    }
    if (c.dp) {
      const rowDp = row?.distribution_point_id ?? row?.dp_id;
      if (rowDp !== undefined && rowDp !== null && String(rowDp) !== c.dp) return false;
      if (rowDp === undefined && row?.warehouse_id) {
        const linkedWhs = getLinkedWhIdsForDp(c.dp, c.stream);
        if (linkedWhs.size > 0 && !linkedWhs.has(String(row.warehouse_id))) return false;
      }
    }
    if (c.warehouse) {
      const rowWh = row?.warehouse_id ?? row?.from_warehouse_id;
      if (rowWh !== undefined && rowWh !== null && String(rowWh) !== c.warehouse) return false;
    }
    if (c.product && row?.product_id !== undefined && row?.product_id !== null) {
      if (String(row.product_id) !== c.product) return false;
    }
    if (c.manifest && row?.manifest_id !== undefined && row?.manifest_id !== null) {
      if (String(row.manifest_id) !== c.manifest) return false;
    }
    if (c.partner) {
      const rowPartner = row?.partner_id ?? row?.to_partner_id;
      if (rowPartner !== undefined && rowPartner !== null && String(rowPartner) !== c.partner) {
        return false;
      }
    }
    if (c.date || c.month) {
      const dtIso = extractRowDateIso(row, source.dbTableDateCols?.[tableName]);
      if (dtIso) {
        if (c.date && dtIso !== c.date) return false;
        if (c.month && dtIso.slice(0, 7) !== c.month) return false;
      }
    }
    return true;
  };

  const expandMetricDependencies = (
    requested: Set<MetricKey>
  ): { baseNeeded: Set<string>; orderedCalcs: CalculatedFieldDef[] } => {
    const baseNeeded = new Set<string>();
    const orderedCalcs: CalculatedFieldDef[] = [];
    const visitedCalcIds = new Set<string>();
    const inStack = new Set<string>();

    const visitMetric = (mk: string) => {
      if (isCalcMetricKey(mk)) {
        const cid = mk.slice(5);
        if (visitedCalcIds.has(cid) || inStack.has(cid)) return;
        const cf = calcFieldMap.get(cid);
        if (!cf) return;
        inStack.add(cid);
        for (const dep of extractExpressionMetricKeys(cf.expression)) {
          visitMetric(dep);
        }
        inStack.delete(cid);
        visitedCalcIds.add(cid);
        orderedCalcs.push(cf);
      } else {
        baseNeeded.add(mk);
      }
    };

    for (const mk of requested) visitMetric(mk);
    return { baseNeeded, orderedCalcs };
  };

  const evaluateCell = (
    c: ConstraintMap,
    neededMetrics: Set<MetricKey>
  ): Record<string, number | string> => {
    const out: Record<string, number | string> = {};
    const { baseNeeded, orderedCalcs } = expandMetricDependencies(neededMetrics);

    const needsDistProgress =
      SEVEN_COL_METRICS.some((k) => baseNeeded.has(k)) || baseNeeded.has('manifest_hh');
    const needsDistQty =
      baseNeeded.has('distributed_qty') ||
      baseNeeded.has('prev_distributed_qty') ||
      baseNeeded.has('total_distributed_qty') ||
      baseNeeded.has('item_hh') ||
      baseNeeded.has('prev_item_hh');
    const needsDistRefill =
      baseNeeded.has('lpg_refill_target') ||
      baseNeeded.has('lpg_refill_daily_target') ||
      baseNeeded.has('lpg_refill_backlog');

    if (needsDistProgress || needsDistQty) {
      const matchingRangeLines = distRangeLines.filter((l) => matchesDistLineWithBridge(l, c));

      if (needsDistQty) {
        let rangeQty = 0;
        let rangeItemHh = 0;
        for (const l of matchingRangeLines) {
          rangeQty += l.qty;
          rangeItemHh += l.itemHh;
        }
        let prevQty = 0;
        let prevItemHh = 0;
        if (
          baseNeeded.has('prev_distributed_qty') ||
          baseNeeded.has('total_distributed_qty') ||
          baseNeeded.has('prev_item_hh')
        ) {
          const pastC: ConstraintMap = { ...c };
          delete pastC.date;
          delete pastC.month;
          for (const l of distPastLines) {
            if (matchesDistLineWithBridge(l, pastC)) {
              prevQty += l.qty;
              prevItemHh += l.itemHh;
            }
          }
        }
        out.distributed_qty = rangeQty;
        out.prev_distributed_qty = prevQty;
        out.total_distributed_qty = prevQty + rangeQty;
        out.item_hh = rangeItemHh;
        out.prev_item_hh = prevItemHh;
      }

      if (needsDistProgress) {
        const distManifestIdsInCell = new Set(
          matchingRangeLines.map((l) => l.manifestId).filter(Boolean)
        );

        const cellManifests = distManifests.filter((m) => {
          if (c.dp && m.dpId !== c.dp) return false;
          if (c.warehouse) {
            const pairs = dpStreamsByWh.get(c.warehouse) || [];
            if (!pairs.some((p) => p.dpId === m.dpId && p.stream === m.stream)) return false;
          }
          if (c.stream && m.stream !== c.stream) return false;
          if (c.manifest_type && m.manifestType !== c.manifest_type) return false;
          if (c.manifest && m.id !== c.manifest) return false;
          if (c.product) {
            const hasProd =
              m.productIds.has(c.product) ||
              (rangeManifestProductsMap.get(m.id)?.has(c.product) ?? false);
            if (!hasProd) return false;
          }
          if (c.date || c.month) {
            if (
              !distManifestIdsInCell.has(m.id) &&
              !isManifestActiveOnDateOrMonth(m, c.date, c.month)
            ) {
              return false;
            }
          }
          return true;
        });

        const cellManifestIds = new Set<string>();
        let totalManifestTarget = 0;
        for (const m of cellManifests) {
          if (cellManifestIds.has(m.id)) continue;
          cellManifestIds.add(m.id);
          totalManifestTarget += m.targetTotalHh;
        }

        const cellPastLines = distPastLines.filter((l) => cellManifestIds.has(l.manifestId));
        const cellRangeManifestLines = distRangeLines.filter((l) => {
          if (!cellManifestIds.has(l.manifestId)) return false;
          if (c.dp && l.dpId !== c.dp) return false;
          if (c.date && l.date !== c.date) return false;
          if (c.month && l.month !== c.month) return false;
          return true;
        });

        const prevDistributed = computeDedupHhFromLines(cellPastLines);
        const rangeAchieved = computeDedupHhFromLines(cellRangeManifestLines);
        const totalRangeForManifests =
          c.date || c.month
            ? computeDedupHhFromLines(
                distRangeLines.filter((l) => cellManifestIds.has(l.manifestId))
              )
            : rangeAchieved;

        const totalDistributed = prevDistributed + totalRangeForManifests;
        const rangeTarget = Math.max(0, totalManifestTarget - prevDistributed);

        out.total_manifest_target = totalManifestTarget;
        out.total_manifest_distributed = totalDistributed;
        out.total_achievement_pct = formatPct(totalDistributed, totalManifestTarget);
        out.previous_distribution = prevDistributed;
        out.range_target = rangeTarget;
        out.range_achieved = rangeAchieved;
        out.range_achievement_pct = formatPct(rangeAchieved, rangeTarget);
        out.manifest_hh = rangeAchieved;
      }
    }

    if (needsDistRefill) {
      const blockedByStream = c.stream && c.stream !== 'LPG';
      const blockedByType =
        c.manifest_type && !c.manifest_type.toLowerCase().includes('refill');
      if (blockedByStream || blockedByType) {
        out.lpg_refill_daily_target = 0;
        out.lpg_refill_backlog = 0;
        out.lpg_refill_target = 0;
      } else {
        const whLinkedDpIds = c.warehouse
          ? new Set(
              (dpStreamsByWh.get(c.warehouse) || [])
                .filter((p) => p.stream === 'LPG')
                .map((p) => p.dpId)
            )
          : null;

        let sumDaily = 0;
        for (const rt of distRefillTargets) {
          if (c.dp && rt.dpId !== c.dp) continue;
          if (whLinkedDpIds && !whLinkedDpIds.has(rt.dpId)) continue;
          if (c.date && rt.date !== c.date) continue;
          if (c.month && rt.month !== c.month) continue;
          sumDaily += rt.qty;
        }
        let sumBacklog = 0;
        if (!c.date) {
          const targetDpIds = c.dp
            ? [c.dp]
            : whLinkedDpIds
            ? Array.from(whLinkedDpIds)
            : source.dps.filter((d) => !dpFilter || dpFilter.has(d.id)).map((d) => d.id);
          for (const dpId of targetDpIds) {
            sumBacklog += source.monthlyBacklogByDp.get(dpId) || 0;
          }
        }
        out.lpg_refill_daily_target = sumDaily;
        out.lpg_refill_backlog = sumBacklog;
        out.lpg_refill_target = sumDaily + sumBacklog;
      }
    }

    const needsWhTx =
      baseNeeded.has('wh_entry_qty') ||
      baseNeeded.has('wh_transfer_in_qty') ||
      baseNeeded.has('wh_transfer_out_qty') ||
      baseNeeded.has('wh_gap_damage_qty') ||
      baseNeeded.has('wh_dist_out_qty') ||
      baseNeeded.has('wh_tx_qty');

    if (needsWhTx) {
      const matchingTxs = whTxs.filter((t) => matchesWhTxWithBridge(t, c));
      let entryQty = 0;
      let trInQty = 0;
      let trOutQty = 0;
      let gapQty = 0;
      let distOutQty = 0;
      let netMove = 0;

      for (const t of matchingTxs) {
        if (t.txCategory === 'entry') entryQty += t.qty;
        else if (t.txCategory === 'transfer_in') trInQty += t.qty;
        else if (t.txCategory === 'transfer_out') trOutQty += t.qty;
        else if (t.txCategory === 'gap_damage') gapQty += t.qty;
        else if (t.txCategory === 'dist_out') distOutQty += t.qty;
        netMove += t.signedQty;
      }

      out.wh_entry_qty = entryQty;
      out.wh_transfer_in_qty = trInQty;
      out.wh_transfer_out_qty = trOutQty;
      out.wh_gap_damage_qty = gapQty;
      out.wh_dist_out_qty = distOutQty;
      out.wh_tx_qty = netMove;
    }

    if (
      baseNeeded.has('our_wh_stock') ||
      baseNeeded.has('cuboid_stock') ||
      baseNeeded.has('stock_mismatch')
    ) {
      const matchingStocks = whStocks.filter((s) => matchesWhStockWithBridge(s, c));
      let ourSum = 0;
      let cuboidSum = 0;
      for (const s of matchingStocks) {
        ourSum += s.ourStock;
        cuboidSum += s.cuboidStock;
      }
      out.our_wh_stock = ourSum;
      out.cuboid_stock = cuboidSum;
      out.stock_mismatch = ourSum - cuboidSum;
    }

    const dbCacheByTable = new Map<string, any[]>();
    for (const mk of baseNeeded) {
      const dbParsed = parseDbMetricKey(mk, fallbackDbTable);
      if (!dbParsed) continue;
      let matching = dbCacheByTable.get(dbParsed.table);
      if (!matching) {
        const rawRows = source.dbTableRows?.[dbParsed.table] || [];
        matching = rawRows.filter((row) => matchesDbRowWithBridge(dbParsed.table, row, c));
        dbCacheByTable.set(dbParsed.table, matching);
      }

      if (dbParsed.agg === 'count') {
        out[mk] = matching.length;
      } else {
        const nums = matching
          .map((r) => Number(r?.[dbParsed.col]))
          .filter((n) => Number.isFinite(n));
        if (nums.length === 0) out[mk] = 0;
        else if (dbParsed.agg === 'sum')
          out[mk] = Math.round(nums.reduce((a, b) => a + b, 0) * 100) / 100;
        else if (dbParsed.agg === 'avg')
          out[mk] = Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 100) / 100;
        else if (dbParsed.agg === 'min') out[mk] = Math.min(...nums);
        else if (dbParsed.agg === 'max') out[mk] = Math.max(...nums);
        else out[mk] = 0;
      }
    }

    for (const cf of orderedCalcs) {
      const val = evaluateFormulaExpression(cf.expression, out);
      out[`calc:${cf.id}`] = cf.isPercentage ? `${val.toFixed(2)}%` : val;
    }

    return out;
  };

  // --- Distinct Dimension Options ---
  const typeSortMap = new Map<string, number>();
  for (const t of source.manifestTypes || []) {
    if (t.name) typeSortMap.set(t.name.trim().toLowerCase(), normalizeSortOrder(t.sort_order));
  }
  const prodLookup = new Map(source.products.map((p) => [p.id, p]));
  const whLookup = new Map(source.warehouses.map((w) => [w.id, w]));

  const getDistinctDimOptions = (dim: DimensionKey, parentC: ConstraintMap): DimOption[] => {
    const map = new Map<string, DimOption>();
    const addOpt = (key: string, label: string, sortNum: number, sortKey: string) => {
      if (!key || map.has(key)) return;
      map.set(key, { key, label, sortNum: normalizeSortOrder(sortNum), sortKey });
    };

    const dbDim = parseDbDimKey(dim);
    if (dbDim) {
      const rows = (source.dbTableRows?.[dbDim.table] || []).filter((r) =>
        matchesDbRowWithBridge(dbDim.table, r, parentC)
      );
      const allowedDbFilter = getFilterSet(dim);
      for (const r of rows) {
        const val = String(r?.[dbDim.col] ?? '(Empty)');
        if (allowedDbFilter && !allowedDbFilter.has(val)) continue;
        addOpt(val, val, 1, val);
      }
    } else if (dim === 'dp') {
      const whLinkedDps = parentC.warehouse
        ? new Set((dpStreamsByWh.get(parentC.warehouse) || []).map((p) => p.dpId))
        : null;
      for (const d of source.dps) {
        if (dpFilter && !dpFilter.has(d.id)) continue;
        if (parentC.dp && d.id !== parentC.dp) continue;
        if (whLinkedDps && !whLinkedDps.has(d.id)) continue;
        addOpt(d.id, d.name, d.sort_order, d.name);
      }
    } else if (dim === 'stream') {
      for (const s of ['LPG', 'NFI'] as const) {
        if (streamFilter && !streamFilter.has(s)) continue;
        const hasAny =
          distManifests.some((m) => m.stream === s && (!parentC.dp || m.dpId === parentC.dp)) ||
          distRangeLines.some((l) => l.stream === s && matchesDistLineWithBridge(l, parentC));
        if (hasAny) addOpt(s, s, s === 'LPG' ? 1 : 2, s);
      }
    } else if (dim === 'manifest_type') {
      for (const m of distManifests) {
        if (parentC.dp && m.dpId !== parentC.dp) continue;
        if (parentC.stream && m.stream !== parentC.stream) continue;
        if (parentC.product && !m.productIds.has(parentC.product)) continue;
        const lbl = m.manifestType || 'Uncategorized';
        addOpt(lbl, lbl, typeSortMap.get(lbl.toLowerCase()) ?? m.typeOrder, lbl);
      }
      for (const l of distRangeLines) {
        if (!matchesDistLineWithBridge(l, parentC)) continue;
        const lbl = l.manifestType || 'Uncategorized';
        addOpt(lbl, lbl, typeSortMap.get(lbl.toLowerCase()) ?? l.typeOrder, lbl);
      }
    } else if (dim === 'manifest') {
      for (const m of distManifests) {
        if (parentC.dp && m.dpId !== parentC.dp) continue;
        if (parentC.stream && m.stream !== parentC.stream) continue;
        if (parentC.manifest_type && m.manifestType !== parentC.manifest_type) continue;
        if (
          parentC.product &&
          !m.productIds.has(parentC.product) &&
          !(rangeManifestProductsMap.get(m.id)?.has(parentC.product) ?? false)
        ) {
          continue;
        }
        addOpt(m.id, m.title, m.sortOrder, m.title);
      }
    } else if (dim === 'warehouse') {
      const dpWhs = parentC.dp ? getLinkedWhIdsForDp(parentC.dp, parentC.stream) : null;
      const relTxs = whTxs.filter((t) => matchesWhTxWithBridge(t, parentC));
      const relStocks = whStocks.filter((s) => matchesWhStockWithBridge(s, parentC));
      for (const w of source.warehouses) {
        if (whFilter && !whFilter.has(w.id)) continue;
        if (parentC.warehouse && w.id !== parentC.warehouse) continue;
        if (dpWhs && !dpWhs.has(w.id)) continue;
        const used =
          relTxs.some((t) => t.warehouseId === w.id) ||
          relStocks.some((s) => s.warehouseId === w.id);
        if (used || Object.keys(parentC).length === 0 || Boolean(dpWhs)) {
          addOpt(w.id, w.name, w.sort_order, w.name);
        }
      }
    } else if (dim === 'from_wh') {
      for (const t of whTxs.filter((x) => matchesWhTxWithBridge(x, parentC))) {
        if (!t.fromWhId) continue;
        addOpt(t.fromWhId, t.fromWhName, whLookup.get(t.fromWhId)?.sort_order ?? 999, t.fromWhName);
      }
    } else if (dim === 'to_wh') {
      for (const t of whTxs.filter((x) => matchesWhTxWithBridge(x, parentC))) {
        if (!t.toWhId) continue;
        addOpt(t.toWhId, t.toWhName, whLookup.get(t.toWhId)?.sort_order ?? 999, t.toWhName);
      }
    } else if (dim === 'tx_type') {
      for (const t of whTxs.filter((x) => matchesWhTxWithBridge(x, parentC))) {
        addOpt(t.txType, t.txType, 1, t.txType);
      }
    } else if (dim === 'destination_type') {
      for (const t of whTxs.filter((x) => matchesWhTxWithBridge(x, parentC))) {
        addOpt(t.destinationType, t.destinationType, 1, t.destinationType);
      }
    } else if (dim === 'partner') {
      for (const t of whTxs.filter((x) => matchesWhTxWithBridge(x, parentC))) {
        if (t.partnerId) addOpt(t.partnerId, t.partnerName, 1, t.partnerName);
      }
    } else if (dim === 'reference_no') {
      for (const t of whTxs.filter((x) => matchesWhTxWithBridge(x, parentC))) {
        if (t.referenceNo) addOpt(t.referenceNo, t.referenceNo, 1, t.referenceNo);
      }
    } else if (dim === 'cuboid_wh') {
      for (const s of whStocks.filter((x) => matchesWhStockWithBridge(x, parentC))) {
        if (s.cuboidWhName) addOpt(s.cuboidWhName, s.cuboidWhName, 1, s.cuboidWhName);
      }
      for (const t of whTxs.filter((x) => matchesWhTxWithBridge(x, parentC))) {
        if (t.cuboidWhName) addOpt(t.cuboidWhName, t.cuboidWhName, 1, t.cuboidWhName);
      }
    } else if (dim === 'product') {
      for (const l of distRangeLines) {
        if (!matchesDistLineWithBridge(l, parentC) || !l.productId) continue;
        const p = prodLookup.get(l.productId);
        addOpt(
          l.productId,
          p?.name || l.productName,
          p?.sort_order ?? l.productOrder,
          p?.name || l.productName
        );
      }
      for (const m of distManifests) {
        if (parentC.dp && m.dpId !== parentC.dp) continue;
        if (parentC.stream && m.stream !== parentC.stream) continue;
        if (parentC.manifest_type && m.manifestType !== parentC.manifest_type) continue;
        if (parentC.manifest && m.id !== parentC.manifest) continue;
        for (const pid of m.productIds) {
          if (prodFilter && !prodFilter.has(pid)) continue;
          const p = prodLookup.get(pid);
          if (p) addOpt(p.id, p.name, p.sort_order, p.name);
        }
      }
      for (const t of whTxs) {
        if (!matchesWhTxWithBridge(t, parentC) || !t.productId) continue;
        const p = prodLookup.get(t.productId);
        addOpt(
          t.productId,
          p?.name || t.productName,
          p?.sort_order ?? t.productOrder,
          p?.name || t.productName
        );
      }
      for (const s of whStocks) {
        if (!matchesWhStockWithBridge(s, parentC) || !s.productId) continue;
        const p = prodLookup.get(s.productId);
        addOpt(
          s.productId,
          p?.name || s.productName,
          p?.sort_order ?? s.productOrder,
          p?.name || s.productName
        );
      }
      if (prodFilter && Object.keys(parentC).length === 0) {
        for (const pid of prodFilter) {
          const p = prodLookup.get(pid);
          if (p) addOpt(p.id, p.name, p.sort_order, p.name);
        }
      }
    } else if (dim === 'date') {
      const set = new Set<string>();
      for (const l of distRangeLines)
        if (matchesDistLineWithBridge(l, parentC) && l.date) set.add(l.date);
      for (const t of whTxs) if (matchesWhTxWithBridge(t, parentC) && t.date) set.add(t.date);
      for (const rt of distRefillTargets) {
        if (parentC.dp && rt.dpId !== parentC.dp) continue;
        if (parentC.month && rt.month !== parentC.month) continue;
        if (rt.date) set.add(rt.date);
      }
      for (const dt of set) addOpt(dt, formatDateDMY(dt), 1, dt);
    } else if (dim === 'month') {
      const set = new Set<string>();
      for (const l of distRangeLines)
        if (matchesDistLineWithBridge(l, parentC) && l.month) set.add(l.month);
      for (const t of whTxs) if (matchesWhTxWithBridge(t, parentC) && t.month) set.add(t.month);
      for (const rt of distRefillTargets) {
        if (parentC.dp && rt.dpId !== parentC.dp) continue;
        if (rt.month) set.add(rt.month);
      }
      for (const mo of set) addOpt(mo, formatMonthLabel(mo), 1, mo);
    }

    const sortMode: DimSortMode = tab.dimSortModes?.[dim] || 'db';
    const customList = tab.customDimOrder?.[dim] || [];
    const customIdx = new Map(customList.map((k, i) => [k, i]));

    return Array.from(map.values()).sort((a, b) => {
      if (sortMode === 'custom' && customIdx.size > 0) {
        const ia = customIdx.has(a.key) ? customIdx.get(a.key)! : 999999;
        const ib = customIdx.has(b.key) ? customIdx.get(b.key)! : 999999;
        if (ia !== ib) return ia - ib;
      }
      if (sortMode === 'asc') return a.label.localeCompare(b.label);
      if (sortMode === 'desc') return b.label.localeCompare(a.label);
      if (dim === 'date' || dim === 'month') return a.sortKey.localeCompare(b.sortKey);
      if (a.sortNum !== b.sortNum) return a.sortNum - b.sortNum;
      return a.sortKey.localeCompare(b.sortKey);
    });
  };

  // --- Unlimited N-Level Column Tree Builder ---
  const rowDims: DimensionKey[] = tab.rows.length > 0 ? [...tab.rows] : ['dp'];
  const colDims: DimensionKey[] = [...(tab.columns || [])];
  const valueMetrics: MetricKey[] = tab.values.length > 0 ? [...tab.values] : ['distributed_qty'];
  const summaryMetrics: MetricKey[] = colDims.length > 0 ? [...(tab.summaryMetrics || [])] : [];
  const queryMetricKeys = activeQueryRules
    .filter((r) => r.fieldKind === 'metric')
    .map((r) => r.fieldKey);

  const allNeededMetrics = new Set<MetricKey>([
    ...summaryMetrics,
    ...valueMetrics,
    ...queryMetricKeys,
  ]);
  const { orderedCalcs: allOrderedCalcs } = expandMetricDependencies(allNeededMetrics);

  interface LeafEvalSpec {
    spec: LeafColumnSpec;
    colConstraint: ConstraintMap;
    colConstraintKey: string;
  }

  let leafEvals: LeafEvalSpec[] = [];
  let truncatedColumns = false;
  const rowHeaders = rowDims.map((d) => getDimensionLabel(d));

  for (const mk of summaryMetrics) {
    const info = resolveMetricDisplayInfo('unified', mk, rangeLabel, calcFields, fallbackDbTable);
    const padPath = colDims.map((_, idx) => (idx === 0 ? 'Summary' : ''));
    leafEvals.push({
      spec: {
        id: `sum__${mk}`,
        topCustomBanner: '',
        groupPath: padPath,
        metricLabel: info.label,
        metricKey: mk,
        isPct: info.isPct,
        tone: info.tone,
        kind: 'summary',
      },
      colConstraint: {},
      colConstraintKey: '{}',
    });
  }

  if (colDims.length === 0) {
    for (const mk of valueMetrics) {
      const info = resolveMetricDisplayInfo('unified', mk, rangeLabel, calcFields, fallbackDbTable);
      leafEvals.push({
        spec: {
          id: `val__${mk}`,
          topCustomBanner: '',
          groupPath: [],
          metricLabel: info.label,
          metricKey: mk,
          isPct: info.isPct,
          tone: info.tone,
          kind: 'pivot_leaf',
        },
        colConstraint: {},
        colConstraintKey: '{}',
      });
    }
  } else {
    const traverseColLevel = (
      level: number,
      parentC: ConstraintMap,
      pathLabels: string[],
      pathKeys: string[]
    ) => {
      if (leafEvals.length >= MAX_SAFE_LEAF_COLS) {
        truncatedColumns = true;
        return;
      }
      const dim = colDims[level];
      const options = getDistinctDimOptions(dim, parentC);

      for (const opt of options) {
        if (leafEvals.length >= MAX_SAFE_LEAF_COLS) {
          truncatedColumns = true;
          return;
        }
        const nextC: ConstraintMap = { ...parentC, [dim]: opt.key };
        const nextCKey = JSON.stringify(nextC);
        const nextLabels = [...pathLabels, opt.label];
        const nextKeys = [...pathKeys, opt.key];

        if (level === colDims.length - 1) {
          for (const mk of valueMetrics) {
            const info = resolveMetricDisplayInfo(
              'unified',
              mk,
              rangeLabel,
              calcFields,
              fallbackDbTable
            );
            leafEvals.push({
              spec: {
                id: `p_${nextKeys.join('__')}__${mk}`,
                topCustomBanner: '',
                groupPath: nextLabels,
                metricLabel: info.label,
                metricKey: mk,
                isPct: info.isPct,
                tone: info.tone,
                kind: 'pivot_leaf',
              },
              colConstraint: nextC,
              colConstraintKey: nextCKey,
            });
          }
        } else {
          const beforeCount = leafEvals.length;
          traverseColLevel(level + 1, nextC, nextLabels, nextKeys);
          const addedChildren = leafEvals.length > beforeCount;

          if (tab.showColGroupTotals && addedChildren && leafEvals.length < MAX_SAFE_LEAF_COLS) {
            const subtotalPath = colDims.map((_, idx) => {
              if (idx <= level) return nextLabels[idx] || '';
              if (idx === level + 1) return `${opt.label} Total`;
              return 'Subtotal';
            });
            for (const mk of valueMetrics) {
              const info = resolveMetricDisplayInfo(
                'unified',
                mk,
                rangeLabel,
                calcFields,
                fallbackDbTable
              );
              leafEvals.push({
                spec: {
                  id: `cgt_${level}_${nextKeys.join('__')}__${mk}`,
                  topCustomBanner: '',
                  groupPath: subtotalPath,
                  metricLabel: info.label,
                  metricKey: mk,
                  isPct: info.isPct,
                  tone: info.tone,
                  kind: 'col_group_total',
                },
                colConstraint: nextC,
                colConstraintKey: nextCKey,
              });
            }
          }
        }
      }
    };

    traverseColLevel(0, {}, [], []);

    if (tab.showRowTotal && leafEvals.length > summaryMetrics.length) {
      const rtPath = colDims.map((_, idx) => (idx === 0 ? 'Row Total' : 'All'));
      for (const mk of valueMetrics) {
        const info = resolveMetricDisplayInfo(
          'unified',
          mk,
          rangeLabel,
          calcFields,
          fallbackDbTable
        );
        leafEvals.push({
          spec: {
            id: `rtot__${mk}`,
            topCustomBanner: '',
            groupPath: rtPath,
            metricLabel: info.label,
            metricKey: mk,
            isPct: info.isPct,
            tone: info.tone,
            kind: 'row_total',
          },
          colConstraint: {},
          colConstraintKey: '{}',
        });
      }
    }
  }

  if (Array.isArray(tab.customLeafOrder) && tab.customLeafOrder.length > 0) {
    const orderIdx = new Map(tab.customLeafOrder.map((id, i) => [id, i]));
    leafEvals = [...leafEvals].sort((a, b) => {
      const ia = orderIdx.has(a.spec.id) ? orderIdx.get(a.spec.id)! : 999999;
      const ib = orderIdx.has(b.spec.id) ? orderIdx.get(b.spec.id)! : 999999;
      return ia - ib;
    });
  }

  const bannerByColId = new Map<
    string,
    { title: string; tone?: 'indigo' | 'emerald' | 'amber' | 'slate' | 'sky' }
  >();
  for (const ch of tab.customMergedHeaders || []) {
    const cleanTitle = String(ch.title || '').trim();
    if (!cleanTitle || !Array.isArray(ch.targetColIds)) continue;
    for (const cid of ch.targetColIds) {
      bannerByColId.set(cid, { title: cleanTitle, tone: ch.tone || 'indigo' });
    }
  }

  let hasCustomTopBanner = false;
  for (const le of leafEvals) {
    const b = bannerByColId.get(le.spec.id);
    if (b) {
      le.spec.topCustomBanner = b.title;
      le.spec.topCustomTone = b.tone;
      hasCustomTopBanner = true;
    }
  }

  // --- N-Level Multi-Row Header Matrix ---
  const leafColumns = leafEvals.map((le) => le.spec);
  const groupLevels = colDims.length;
  const totalHeaderDepth = (hasCustomTopBanner ? 1 : 0) + groupLevels + 1;
  const headerRows: PivotHeaderCell[][] = Array.from({ length: totalHeaderDepth }, () => []);

  headerRows[0].push({ label: 'SL', colSpan: 1, rowSpan: totalHeaderDepth, kind: 'dim' });
  rowDims.forEach((dimKey, idx) => {
    headerRows[0].push({
      label: rowHeaders[idx],
      colSpan: 1,
      rowSpan: totalHeaderDepth,
      kind: 'dim',
      dimKey,
    });
  });

  let rowOffset = 0;
  if (hasCustomTopBanner) {
    let i = 0;
    while (i < leafColumns.length) {
      const start = leafColumns[i];
      let span = 1;
      while (
        i + span < leafColumns.length &&
        leafColumns[i + span].topCustomBanner === start.topCustomBanner
      ) {
        span++;
      }
      headerRows[0].push({
        label: start.topCustomBanner || '',
        colSpan: span,
        rowSpan: 1,
        kind: 'custom_banner',
        tone: start.topCustomTone,
      });
      i += span;
    }
    rowOffset = 1;
  }

  for (let lvl = 0; lvl < groupLevels; lvl++) {
    let i = 0;
    while (i < leafColumns.length) {
      const start = leafColumns[i];
      const prefixMatch = (a: LeafColumnSpec, b: LeafColumnSpec) => {
        if (a.kind !== b.kind && !(a.kind === 'pivot_leaf' && b.kind === 'col_group_total')) {
          return false;
        }
        for (let k = 0; k <= lvl; k++) {
          if ((a.groupPath[k] || '') !== (b.groupPath[k] || '')) return false;
        }
        return true;
      };
      let span = 1;
      while (i + span < leafColumns.length && prefixMatch(start, leafColumns[i + span])) span++;
      headerRows[rowOffset + lvl].push({
        label: start.groupPath[lvl] || '',
        colSpan: span,
        rowSpan: 1,
        kind:
          start.kind === 'summary'
            ? 'summary'
            : start.kind === 'row_total'
            ? 'row_total'
            : start.kind === 'col_group_total' && (start.groupPath[lvl] || '').includes('Total')
            ? 'col_group_total'
            : 'pivot_group',
      });
      i += span;
    }
  }

  for (const lc of leafColumns) {
    headerRows[rowOffset + groupLevels].push({
      label: lc.metricLabel,
      colSpan: 1,
      rowSpan: 1,
      kind: lc.kind,
      tone: lc.tone,
      leafColId: lc.id,
    });
  }

  // --- Row Evaluator + Dynamic Filtered Subtotal / Grand Total Aggregator ---
  interface EvaluatedRowPack {
    cells: Record<string, number | string>;
    hasNonZero: boolean;
    rawByColKey: Map<string, Record<string, number | string>>;
  }

  const buildRowPack = (rowConstraint: ConstraintMap): EvaluatedRowPack => {
    const cells: Record<string, number | string> = {};
    const rawByColKey = new Map<string, Record<string, number | string>>();
    let hasNonZero = false;

    for (const le of leafEvals) {
      let vals = rawByColKey.get(le.colConstraintKey);
      if (!vals) {
        const mergedC: ConstraintMap = { ...rowConstraint, ...le.colConstraint };
        vals = evaluateCell(mergedC, allNeededMetrics);
        rawByColKey.set(le.colConstraintKey, vals);
      }
      const cellVal = vals[le.spec.metricKey] ?? (le.spec.isPct ? '0.00%' : 0);
      cells[le.spec.id] = cellVal;
      if (!le.spec.isPct && Number(cellVal) !== 0) hasNonZero = true;
    }

    return { cells, hasNonZero, rawByColKey };
  };

  const aggregateCellsFromSurvivingPacks = (
    packs: EvaluatedRowPack[]
  ): Record<string, number | string> => {
    const aggByColKey = new Map<string, Record<string, number | string>>();
    const cells: Record<string, number | string> = {};

    for (const le of leafEvals) {
      let summed = aggByColKey.get(le.colConstraintKey);
      if (!summed) {
        const numSums: Record<string, number> = {};
        for (const p of packs) {
          const raw = p.rawByColKey.get(le.colConstraintKey);
          if (!raw) continue;
          for (const [k, v] of Object.entries(raw)) {
            if (typeof v === 'number' && Number.isFinite(v)) {
              numSums[k] = (numSums[k] || 0) + v;
            }
          }
        }

        summed = { ...numSums };
        if (
          numSums.total_manifest_target !== undefined ||
          numSums.total_manifest_distributed !== undefined
        ) {
          summed.total_achievement_pct = formatPct(
            numSums.total_manifest_distributed || 0,
            numSums.total_manifest_target || 0
          );
        }
        if (numSums.range_target !== undefined || numSums.range_achieved !== undefined) {
          summed.range_achievement_pct = formatPct(
            numSums.range_achieved || 0,
            numSums.range_target || 0
          );
        }
        if (numSums.our_wh_stock !== undefined || numSums.cuboid_stock !== undefined) {
          summed.stock_mismatch = (numSums.our_wh_stock || 0) - (numSums.cuboid_stock || 0);
        }
        for (const cf of allOrderedCalcs) {
          const val = evaluateFormulaExpression(cf.expression, summed);
          summed[`calc:${cf.id}`] = cf.isPercentage ? `${val.toFixed(2)}%` : val;
        }
        aggByColKey.set(le.colConstraintKey, summed);
      }

      cells[le.spec.id] = summed[le.spec.metricKey] ?? (le.spec.isPct ? '0.00%' : 0);
    }

    return cells;
  };

  let bodyRows: PivotOutputRow[] = [];
  const allSurvivingPacks: EvaluatedRowPack[] = [];
  let serialCounter = 1;
  let dataRowCount = 0;
  let subtotalRowCount = 0;
  let queryFilteredOutCount = 0;

  const traverseRowLevel = (
    level: number,
    parentC: ConstraintMap,
    parentLabels: string[],
    parentKeys: string[]
  ): EvaluatedRowPack[] => {
    const dim = rowDims[level];
    const options = getDistinctDimOptions(dim, parentC);
    const survivingInBranch: EvaluatedRowPack[] = [];

    for (const opt of options) {
      const nextC: ConstraintMap = { ...parentC, [dim]: opt.key };
      const nextLabels = [...parentLabels, opt.label];
      const nextKeys = [...parentKeys, opt.key];

      if (level === rowDims.length - 1) {
        const pack = buildRowPack(nextC);
        if (tab.hideZeroRows && !pack.hasNonZero) continue;

        if (hasActiveQueryRules) {
          const rowDimLabelMap: Record<string, string> = {};
          rowDims.forEach((dKey, idx) => {
            rowDimLabelMap[dKey] = nextLabels[idx] || '';
          });
          const rowOverallMetrics =
            pack.rawByColKey.get('{}') || evaluateCell(nextC, allNeededMetrics);

          const passed =
            queryMatchMode === 'AND'
              ? activeQueryRules.every((r) =>
                  evaluateSingleQueryRule(r, rowOverallMetrics, rowDimLabelMap)
                )
              : activeQueryRules.some((r) =>
                  evaluateSingleQueryRule(r, rowOverallMetrics, rowDimLabelMap)
                );

          if (!passed) {
            queryFilteredOutCount += 1;
            continue;
          }
        }

        const rKey = `d::${nextKeys.join('||')}`;
        bodyRows.push({
          id: `${rKey}_${serialCounter}`,
          rowKey: rKey,
          rowType: 'data',
          groupLevel: -1,
          sl: serialCounter++,
          dimValues: nextLabels,
          cells: pack.cells,
        });
        dataRowCount += 1;
        survivingInBranch.push(pack);
        allSurvivingPacks.push(pack);
      } else {
        const childPacks = traverseRowLevel(level + 1, nextC, nextLabels, nextKeys);
        survivingInBranch.push(...childPacks);

        if (tab.showRowGroupTotals && childPacks.length > 0) {
          const subCells = hasActiveQueryRules
            ? aggregateCellsFromSurvivingPacks(childPacks)
            : buildRowPack(nextC).cells;

          const subtotalDimValues = rowDims.map((_, idx) => {
            if (idx < level) return nextLabels[idx] || '';
            if (idx === level) return `${opt.label} — Subtotal`;
            return '';
          });
          const sKey = `s::${level}::${nextKeys.join('||')}`;
          bodyRows.push({
            id: `${sKey}_${subtotalRowCount}`,
            rowKey: sKey,
            rowType: 'row_group_total',
            groupLevel: level,
            sl: '∑',
            dimValues: subtotalDimValues,
            cells: subCells,
          });
          subtotalRowCount += 1;
        }
      }
    }

    return survivingInBranch;
  };

  traverseRowLevel(0, {}, [], []);

  if (Array.isArray(tab.customRowOrder) && tab.customRowOrder.length > 0) {
    const rOrder = new Map(tab.customRowOrder.map((rk, i) => [rk, i]));
    bodyRows = [...bodyRows].sort((a, b) => {
      const ia = rOrder.has(a.rowKey) ? rOrder.get(a.rowKey)! : 999999;
      const ib = rOrder.has(b.rowKey) ? rOrder.get(b.rowKey)! : 999999;
      return ia - ib;
    });
    let sl = 1;
    bodyRows = bodyRows.map((r) => (r.rowType === 'data' ? { ...r, sl: sl++ } : r));
  }

  let totalRow: PivotOutputRow | null = null;
  if (tab.showColTotal && allSurvivingPacks.length > 0) {
    const grandCells = hasActiveQueryRules
      ? aggregateCellsFromSurvivingPacks(allSurvivingPacks)
      : buildRowPack({}).cells;

    const dimValues = rowDims.map((_, idx) =>
      idx === 0
        ? `GRAND TOTAL (${dataRowCount} Row${dataRowCount > 1 ? 's' : ''}${
            hasActiveQueryRules ? ' • Filtered' : ''
          })`
        : ''
    );
    totalRow = {
      id: 'grand_total_row',
      rowKey: 'grand_total_row',
      rowType: 'grand_total',
      groupLevel: -1,
      sl: '∑',
      dimValues,
      cells: grandCells,
    };
  }

  return {
    tabId: tab.id,
    tabTitle: tab.title,
    domain: 'unified',
    customReportTitle: (tab.customReportTitle || '').trim() || tab.title,
    customSubtitle: (tab.customSubtitle || '').trim(),
    rangeLabel,
    rowDimensions: rowDims,
    rowHeaders,
    hasCustomTopBanner,
    headerRows,
    leafColumns,
    bodyRows,
    totalRow,
    meta: {
      activeRecordCount: distManifests.length + whTxs.length + whStocks.length,
      dataRowCount,
      subtotalRowCount,
      leafColumnCount: leafColumns.length,
      truncatedColumns,
      queryFilteredOutCount,
    },
  };
}