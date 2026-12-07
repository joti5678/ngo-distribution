import { NextRequest, NextResponse } from 'next/server';
import { getGdtAdminSupabase } from '@/lib/gdtServer';
import { resolveWarehouseAuth } from '@/lib/warehouseServer';
import { verifyGlobalMasterPassword } from '@/lib/masterPassword';
import {
  CalculatedFieldDef,
  DIST_METRIC_META,
  DynamicReportTab,
  EngineDataSource,
  HhCalcMode,
  NormalizedDistLine,
  NormalizedManifest,
  NormalizedRefillTarget,
  NormalizedWhStockRow,
  NormalizedWhTransaction,
  PivotTableResult,
  SEVEN_COL_METRICS,
  WH_DIMENSION_META,
  WH_METRIC_META,
  buildDynamicPivotTable,
  extractExpressionMetricKeys,
  formatRangeLabel,
  parseDbDimKey,
  parseDbMetricKey,
} from '@/lib/dynamicReportEngine';

export const maxDuration = 60;

const WORKSPACE_SETTINGS_ID = 'dynamic_pivot_report';
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const DIRECT_DB_TABLES: {
  name: string;
  label: string;
  category: 'Distribution' | 'Warehouse' | 'Master' | 'Automation';
  dateColumn?: string;
}[] = [
  { name: 'distributions', label: 'Distributions (Daily Reports)', category: 'Distribution', dateColumn: 'distribution_date' },
  { name: 'distribution_items', label: 'Distribution Items (Line Details)', category: 'Distribution', dateColumn: 'created_at' },
  { name: 'manifests', label: 'Master Manifests', category: 'Distribution' },
  { name: 'manifest_items', label: 'Manifest Product Rules', category: 'Distribution' },
  { name: 'manifest_types', label: 'Manifest Types', category: 'Distribution' },
  { name: 'lpg_refill_targets', label: 'LPG Refill Daily Targets', category: 'Distribution', dateColumn: 'target_date' },
  { name: 'lpg_monthly_backlogs', label: 'LPG Monthly Backlogs', category: 'Distribution' },
  { name: 'distribution_report_drafts', label: 'Daily Report Drafts', category: 'Distribution', dateColumn: 'report_date' },
  { name: 'warehouses', label: 'Warehouses', category: 'Warehouse' },
  { name: 'inventory', label: 'Our Warehouse Live Inventory', category: 'Warehouse' },
  { name: 'warehouse_stocks', label: 'Warehouse Stocks (Legacy)', category: 'Warehouse' },
  { name: 'inventory_transactions', label: 'Inventory Transactions Ledger', category: 'Warehouse', dateColumn: 'created_at' },
  { name: 'stock_transfers', label: 'Stock Transfers (Header)', category: 'Warehouse', dateColumn: 'transfer_date' },
  { name: 'stock_transfer_items', label: 'Stock Transfer Items', category: 'Warehouse' },
  { name: 'stock_transactions', label: 'Stock Transactions', category: 'Warehouse', dateColumn: 'created_at' },
  { name: 'donor_warehouse_stock', label: 'CUBOID Auto-Saved Stock', category: 'Warehouse', dateColumn: 'stock_date' },
  { name: 'partners', label: 'Partners / Suppliers', category: 'Master' },
  { name: 'distribution_points', label: 'Distribution Points (DPs)', category: 'Master' },
  { name: 'products', label: 'Products Catalog', category: 'Master' },
  { name: 'gdt_camps', label: 'GDT Camps Routing', category: 'Automation' },
  { name: 'gdt_live_results', label: 'GDT Live Portal Results', category: 'Automation', dateColumn: 'begin_date' },
  { name: 'dynamic_report_formats', label: 'Saved Dynamic Report Formats', category: 'Automation' },
  { name: 'saved_dynamic_reports', label: 'Saved Final Report Archives', category: 'Automation', dateColumn: 'from_date' },
];

const ALLOWED_DB_TABLE_MAP = new Map(DIRECT_DB_TABLES.map((t) => [t.name, t]));
const SENSITIVE_COL_REGEX = /(password|secret|token|hash|salt|pin|api_key|private_key|auth_key)/i;

const MONTH_NAME_TO_NUM: Record<string, string> = {
  jan: '01', january: '01', feb: '02', february: '02',
  mar: '03', march: '03', apr: '04', april: '04',
  may: '05', jun: '06', june: '06', jul: '07', july: '07',
  aug: '08', august: '08', sep: '09', sept: '09', september: '09',
  oct: '10', october: '10', nov: '11', november: '11', dec: '12', december: '12',
};

function isValidHhCalcMode(val: any): val is HhCalcMode {
  return val === 'max_item_hh' || val === 'sum_item_hh' || val === 'manual_required';
}

function getGmt6Now() {
  const shifted = new Date(Date.now() + 6 * 60 * 60 * 1000);
  const yyyy = shifted.getUTCFullYear();
  const mm = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(shifted.getUTCDate()).padStart(2, '0');
  const hh24 = shifted.getUTCHours();
  const min = String(shifted.getUTCMinutes()).padStart(2, '0');
  const ampm = hh24 >= 12 ? 'PM' : 'AM';
  const hh12 = String(hh24 % 12 || 12).padStart(2, '0');
  return {
    todayIso: `${yyyy}-${mm}-${dd}`,
    monthStartIso: `${yyyy}-${mm}-01`,
    displayDateTime: `${dd}/${mm}/${yyyy}, ${hh12}:${min} ${ampm} (GMT+6)`,
  };
}

function isoTimestampToGmt6Date(rawIso?: string | null): string {
  if (!rawIso) return '';
  const s = String(rawIso).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const dt = new Date(s);
  if (isNaN(dt.getTime())) return s.slice(0, 10);
  const gmt6 = new Date(dt.getTime() + 6 * 60 * 60 * 1000);
  return `${gmt6.getUTCFullYear()}-${String(gmt6.getUTCMonth() + 1).padStart(2, '0')}-${String(
    gmt6.getUTCDate()
  ).padStart(2, '0')}`;
}

function getMonthsInRange(fromDate: string, toDate: string): Set<string> {
  const months = new Set<string>();
  const [sy, sm] = fromDate.split('-').map(Number);
  const [ey, em] = toDate.split('-').map(Number);
  if (!sy || !sm || !ey || !em) return months;
  const cur = new Date(Date.UTC(sy, sm - 1, 1));
  const end = new Date(Date.UTC(ey, em - 1, 1));
  while (cur <= end) {
    months.add(`${cur.getUTCFullYear()}-${String(cur.getUTCMonth() + 1).padStart(2, '0')}`);
    cur.setUTCMonth(cur.getUTCMonth() + 1);
  }
  return months;
}

function normalizeMonthKey(raw: any): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  const isoMatch = s.match(/^(\d{4})-(\d{1,2})/);
  if (isoMatch) return `${isoMatch[1]}-${isoMatch[2].padStart(2, '0')}`;
  const wordMatch = s.match(/^([A-Za-z]+)[\s-]+(\d{4})$/);
  if (wordMatch) {
    const mNum = MONTH_NAME_TO_NUM[wordMatch[1].toLowerCase()];
    if (mNum) return `${wordMatch[2]}-${mNum}`;
  }
  const revWordMatch = s.match(/^(\d{4})[\s-]+([A-Za-z]+)$/);
  if (revWordMatch) {
    const mNum = MONTH_NAME_TO_NUM[revWordMatch[2].toLowerCase()];
    if (mNum) return `${revWordMatch[1]}-${mNum}`;
  }
  const slashMatch = s.match(/^(\d{1,2})[/-](\d{4})$/);
  if (slashMatch) return `${slashMatch[2]}-${slashMatch[1].padStart(2, '0')}`;
  return '';
}

function isManifestActiveInRange(m: any, fromDate: string, toDate: string): boolean {
  if (m.status_override === 'force_active') return true;
  if (m.status_override === 'force_inactive') return false;
  const statusLow = String(m.status || '').trim().toLowerCase();
  if (statusLow === 'hold') return false;

  const vf = m.valid_from ? String(m.valid_from).split('T')[0].trim() : '';
  const vt = m.valid_to ? String(m.valid_to).split('T')[0].trim() : '';

  if (vf && vt) return vf <= toDate && vt >= fromDate;
  if (vt) return vt >= fromDate;
  if (vf) return vf <= toDate;

  if (statusLow === 'inactive') return false;
  return Boolean(m.is_active ?? statusLow === 'active');
}

function detectStream(
  m: any,
  siteLabelMap: Map<string, string>,
  fallbackProdType?: string | null
): 'LPG' | 'NFI' {
  const siteLbl = m?.portal_site_id ? siteLabelMap.get(String(m.portal_site_id)) || '' : '';
  if (siteLbl.includes('lpg')) return 'LPG';
  if (siteLbl.includes('nfi')) return 'NFI';

  const txt = `${m?.manifest_type || ''} ${m?.title || ''} ${fallbackProdType || ''}`.toLowerCase();
  if (
    txt.includes('lpg') ||
    txt.includes('refill') ||
    txt.includes('pressure cooker') ||
    txt.includes('pcrep')
  ) {
    return 'LPG';
  }
  return 'NFI';
}

function getManifestTargetHh(m: any, hhMode: HhCalcMode): number {
  const masterTarget = Math.max(0, Number(m?.target_total) || 0);
  if (masterTarget > 0) return masterTarget;

  const directLegacy = Math.max(
    0,
    Number(m?.target_hh ?? m?.total_hh ?? m?.beneficiary_count ?? m?.total_beneficiaries ?? 0) || 0
  );
  if (directLegacy > 0) return directLegacy;

  const items = Array.isArray(m?.manifest_items) ? m.manifest_items : [];
  if (items.length === 0) return 0;

  if (hhMode === 'sum_item_hh') {
    return items.reduce((sum: number, mi: any) => sum + Math.max(0, Number(mi.target_qty) || 0), 0);
  }
  return items.reduce(
    (mx: number, mi: any) => Math.max(mx, Math.max(0, Number(mi.target_qty) || 0)),
    0
  );
}

function classifyWhTxType(
  rawType: string,
  remarks?: string | null
): { label: string; category: NormalizedWhTransaction['txCategory'] } {
  const low = `${rawType || ''} ${remarks || ''}`.toLowerCase();
  const typeOnly = String(rawType || '').trim().toLowerCase();

  if (typeOnly.includes('transfer_in') || (typeOnly.includes('transfer') && typeOnly.includes('in'))) {
    return { label: 'Transfer In', category: 'transfer_in' };
  }
  if (typeOnly.includes('transfer_out') || (typeOnly.includes('transfer') && typeOnly.includes('out'))) {
    return { label: 'Transfer Out', category: 'transfer_out' };
  }
  if (typeOnly.includes('transfer')) {
    return { label: 'Stock Transfer', category: 'transfer_out' };
  }
  if (
    typeOnly.includes('gap') ||
    typeOnly.includes('damage') ||
    typeOnly.includes('loss') ||
    typeOnly.includes('shortage') ||
    typeOnly.includes('broken')
  ) {
    return { label: 'Gap / Damage', category: 'gap_damage' };
  }
  if (typeOnly.includes('dist') || typeOnly.includes('issue')) {
    return { label: 'Distribution Out', category: 'dist_out' };
  }
  if (typeOnly.includes('conting') || low.includes('conting')) {
    return { label: 'Contingency', category: 'other' };
  }
  if (
    typeOnly.includes('entry') ||
    typeOnly.includes('receive') ||
    typeOnly.includes('stock_in') ||
    typeOnly === 'in' ||
    typeOnly.includes('opening') ||
    typeOnly.includes('purchase') ||
    typeOnly.includes('restore') ||
    typeOnly.includes('return')
  ) {
    return { label: 'Stock Entry / Receive', category: 'entry' };
  }
  const nice = String(rawType || 'Other')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
  return { label: nice, category: 'other' };
}

function normalizeNameKey(s?: string | null): string {
  return String(s || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
}

function getDefaultTabs(): DynamicReportTab[] {
  return [
    {
      id: 'dyn-tab-1',
      title: 'Manifest Progress (7-Col)',
      domain: 'unified',
      customReportTitle: '',
      customSubtitle: '',
      rows: ['dp', 'manifest'],
      columns: [],
      summaryMetrics: [],
      values: [...SEVEN_COL_METRICS],
      calculatedFields: [],
      customMergedHeaders: [],
      customLeafOrder: [],
      customRowOrder: [],
      dimSortModes: {},
      customDimOrder: {},
      dimFilters: {},
      showRowGroupTotals: true,
      showColGroupTotals: false,
      showRowTotal: false,
      showColTotal: true,
      hideZeroRows: false,
    },
  ];
}

function normalizeTabConfig(raw: any, fallbackIdx: number): DynamicReportTab {
  const dimFilters: Record<string, string[]> =
    raw?.dimFilters && typeof raw.dimFilters === 'object' ? { ...raw.dimFilters } : {};
  if (raw?.filters && typeof raw.filters === 'object' && Object.keys(dimFilters).length === 0) {
    if (Array.isArray(raw.filters.dpIds) && raw.filters.dpIds.length > 0)
      dimFilters.dp = raw.filters.dpIds.map(String);
    if (Array.isArray(raw.filters.manifestTypes) && raw.filters.manifestTypes.length > 0)
      dimFilters.manifest_type = raw.filters.manifestTypes.map(String);
    if (Array.isArray(raw.filters.manifestIds) && raw.filters.manifestIds.length > 0)
      dimFilters.manifest = raw.filters.manifestIds.map(String);
    if (Array.isArray(raw.filters.productIds) && raw.filters.productIds.length > 0)
      dimFilters.product = raw.filters.productIds.map(String);
    if (Array.isArray(raw.filters.streams) && raw.filters.streams.length > 0)
      dimFilters.stream = raw.filters.streams.map(String);
  }

  const calculatedFields: CalculatedFieldDef[] = Array.isArray(raw?.calculatedFields)
    ? raw.calculatedFields.map((cf: any) => ({
        id: String(cf?.id || `calc_${Date.now()}`),
        label: String(cf?.label || 'Formula'),
        expression: String(cf?.expression || '[distributed_qty]'),
        isPercentage: Boolean(cf?.isPercentage),
        tone: cf?.tone || 'violet',
      }))
    : [];

  return {
    id: String(raw?.id || `dyn-tab-${fallbackIdx + 1}`),
    title: String(raw?.title || `Report Sheet ${fallbackIdx + 1}`),
    domain: 'unified',
    dbTableName: raw?.dbTableName ? String(raw.dbTableName) : undefined,
    customReportTitle: String(raw?.customReportTitle || ''),
    customSubtitle: String(raw?.customSubtitle || ''),
    rows: Array.isArray(raw?.rows) && raw.rows.length > 0 ? raw.rows.map(String) : ['dp'],
    columns: Array.isArray(raw?.columns) ? raw.columns.map(String) : [],
    summaryMetrics: Array.isArray(raw?.summaryMetrics) ? raw.summaryMetrics.map(String) : [],
    values:
      Array.isArray(raw?.values) && raw.values.length > 0
        ? raw.values.map(String)
        : ['distributed_qty'],
    calculatedFields,
    customMergedHeaders: Array.isArray(raw?.customMergedHeaders) ? raw.customMergedHeaders : [],
    customLeafOrder: Array.isArray(raw?.customLeafOrder) ? raw.customLeafOrder.map(String) : [],
    customRowOrder: Array.isArray(raw?.customRowOrder) ? raw.customRowOrder.map(String) : [],
    dimSortModes: raw?.dimSortModes && typeof raw.dimSortModes === 'object' ? raw.dimSortModes : {},
    customDimOrder:
      raw?.customDimOrder && typeof raw.customDimOrder === 'object' ? raw.customDimOrder : {},
    dimFilters,
    showRowGroupTotals: raw?.showRowGroupTotals !== false,
    showColGroupTotals: raw?.showColGroupTotals !== false,
    showRowTotal: Boolean(raw?.showRowTotal),
    showColTotal: raw?.showColTotal !== false,
    hideZeroRows: Boolean(raw?.hideZeroRows),
  };
}

// Inspect all tabs to know exactly which data domains & DB tables to fetch
function detectNeededSources(tabs: DynamicReportTab[]) {
  let needsDist = false;
  let needsWh = false;
  const dbTables = new Set<string>();

  const whOnlyDims = new Set(
    Object.keys(WH_DIMENSION_META).filter((k) => k !== 'product' && k !== 'date' && k !== 'month')
  );

  for (const tab of tabs) {
    const allDims = [...(tab.rows || []), ...(tab.columns || []), ...Object.keys(tab.dimFilters || {})];
    const allMetrics = [
      ...(tab.values || []),
      ...(tab.summaryMetrics || []),
      ...(tab.calculatedFields || []).flatMap((cf) => extractExpressionMetricKeys(cf.expression)),
    ];

    for (const d of allDims) {
      const dbd = parseDbDimKey(d);
      if (dbd) {
        dbTables.add(dbd.table);
      } else if (whOnlyDims.has(d)) {
        needsWh = true;
      } else if (d === 'dp' || d === 'manifest' || d === 'manifest_type' || d === 'stream') {
        needsDist = true;
      }
    }

    for (const m of allMetrics) {
      const dbm = parseDbMetricKey(m, tab.dbTableName);
      if (dbm) {
        dbTables.add(dbm.table);
      } else if (m in WH_METRIC_META) {
        needsWh = true;
      } else if (m in DIST_METRIC_META) {
        needsDist = true;
      }
    }
  }

  if (!needsDist && !needsWh && dbTables.size === 0) needsDist = true;

  return { needsDist, needsWh, dbTables: Array.from(dbTables) };
}

async function fetchAllDistributions(
  supabase: ReturnType<typeof getGdtAdminSupabase>,
  mode: 'range' | 'past',
  fromDate: string,
  toDate: string
) {
  const rows: any[] = [];
  const batchSize = 1000;
  let offset = 0;
  while (offset < 60000) {
    let q = supabase
      .from('distributions')
      .select(
        'id, distribution_point_id, distribution_date, distribution_items(quantity, total_hh, manifest_total_hh, manifest_id, product_id, products(id, name, product_type, sort_order), manifests(id, title, manifest_type, portal_site_id, hh_calc_mode, sort_order))'
      )
      .order('id', { ascending: true })
      .range(offset, offset + batchSize - 1);

    if (mode === 'range') q = q.gte('distribution_date', fromDate).lte('distribution_date', toDate);
    else q = q.lt('distribution_date', fromDate);

    const { data, error } = await q;
    if (error) throw error;
    if (!data || data.length === 0) break;
    rows.push(...data);
    if (data.length < batchSize) break;
    offset += batchSize;
  }
  return rows;
}

async function fetchAllManifests(supabase: ReturnType<typeof getGdtAdminSupabase>) {
  const rows: any[] = [];
  const batchSize = 1000;
  let offset = 0;
  while (offset < 25000) {
    const { data, error } = await supabase
      .from('manifests')
      .select('*, manifest_items(product_id, target_qty, products(id, name, sort_order))')
      .order('sort_order', { ascending: true })
      .order('id', { ascending: true })
      .range(offset, offset + batchSize - 1);
    if (error) throw error;
    if (!data || data.length === 0) break;
    rows.push(...data);
    if (data.length < batchSize) break;
    offset += batchSize;
  }
  return rows;
}

async function fetchAllLpgRefillTargets(
  supabase: ReturnType<typeof getGdtAdminSupabase>,
  fromDate: string,
  toDate: string
) {
  const rows: any[] = [];
  const batchSize = 1000;
  let offset = 0;
  while (offset < 25000) {
    const { data, error } = await supabase
      .from('lpg_refill_targets')
      .select('*')
      .gte('target_date', fromDate)
      .lte('target_date', toDate)
      .order('target_date', { ascending: true })
      .range(offset, offset + batchSize - 1);
    if (error) break;
    if (!data || data.length === 0) break;
    rows.push(...data);
    if (data.length < batchSize) break;
    offset += batchSize;
  }
  return rows;
}

async function fetchAllPagedTable(
  supabase: ReturnType<typeof getGdtAdminSupabase>,
  tableName: string,
  maxRows = 15000
) {
  const rows: any[] = [];
  const batchSize = 1000;
  let offset = 0;
  while (offset < maxRows) {
    const { data, error } = await supabase
      .from(tableName)
      .select('*')
      .range(offset, offset + batchSize - 1);
    if (error) break;
    if (!data || data.length === 0) break;
    rows.push(...data);
    if (data.length < batchSize) break;
    offset += batchSize;
  }
  return rows;
}

function sanitizeDbRow(row: any): Record<string, any> {
  const clean: Record<string, any> = {};
  for (const [k, v] of Object.entries(row || {})) {
    if (SENSITIVE_COL_REGEX.test(k)) continue;
    if (v !== null && typeof v === 'object') {
      clean[k] = JSON.stringify(v).slice(0, 120);
    } else {
      clean[k] = v;
    }
  }
  return clean;
}

// ============================================================================
// GET HANDLER
// ============================================================================

export async function GET(req: NextRequest) {
  try {
    const auth = await resolveWarehouseAuth(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json(
        { error: 'Authentication required. Please sign in again.' },
        { status: 401 }
      );
    }

    const supabase = getGdtAdminSupabase();
    const savedReportId = (req.nextUrl.searchParams.get('savedReportId') || '').trim();
    const inspectTable = (req.nextUrl.searchParams.get('inspectTable') || '').trim();

    if (savedReportId) {
      const { data: row, error } = await supabase
        .from('saved_dynamic_reports')
        .select('*')
        .eq('id', savedReportId)
        .maybeSingle();

      if (error || !row) {
        return NextResponse.json({ error: 'Saved report not found.' }, { status: 404 });
      }
      return NextResponse.json(
        { ok: true, saved_report: row },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    if (inspectTable) {
      if (!auth.isSuperAdmin) {
        return NextResponse.json(
          { error: 'Only Admin / Super Admin can inspect raw database tables.' },
          { status: 403 }
        );
      }
      if (!ALLOWED_DB_TABLE_MAP.has(inspectTable)) {
        return NextResponse.json({ error: 'Table is not in allowed catalog.' }, { status: 400 });
      }

      const { data: sampleRows, error } = await supabase
        .from(inspectTable)
        .select('*')
        .limit(120);
      if (error) throw error;

      const colStats = new Map<string, { numericHits: number; nonNullHits: number }>();
      for (const r of sampleRows || []) {
        for (const [k, v] of Object.entries(r || {})) {
          if (SENSITIVE_COL_REGEX.test(k)) continue;
          const st = colStats.get(k) || { numericHits: 0, nonNullHits: 0 };
          if (v !== null && v !== undefined && v !== '') {
            st.nonNullHits += 1;
            if (typeof v === 'number' || (typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v.trim()))) {
              st.numericHits += 1;
            }
          }
          colStats.set(k, st);
        }
      }

      const columns = Array.from(colStats.entries()).map(([name, st]) => ({
        name,
        isNumeric:
          st.nonNullHits > 0 &&
          st.numericHits === st.nonNullHits &&
          !name.endsWith('_id') &&
          name !== 'id',
      }));

      return NextResponse.json(
        { ok: true, table: inspectTable, columns, sample_count: (sampleRows || []).length },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    const [
      dpRes,
      typeRes,
      prodRes,
      mnfLiteRes,
      whRes,
      partnerRes,
      cuboidWhRes,
      workspaceRes,
      formatsRes,
      savedReportsRes,
    ] = await Promise.all([
      supabase
        .from('distribution_points')
        .select('id, name, code, lpg_warehouse_id, nfi_warehouse_id, sort_order')
        .order('sort_order', { ascending: true })
        .order('name', { ascending: true }),
      supabase
        .from('manifest_types')
        .select('id, name, hh_calc_mode, sort_order, is_active')
        .eq('is_active', true)
        .order('sort_order', { ascending: true })
        .order('name', { ascending: true }),
      supabase
        .from('products')
        .select('id, name, code, unit_type, product_type, sort_order')
        .eq('status', 'Active')
        .order('sort_order', { ascending: true })
        .order('name', { ascending: true }),
      supabase
        .from('manifests')
        .select('id, title, manifest_type, distribution_point_id, sort_order, valid_from, valid_to')
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: false })
        .limit(1200),
      supabase
        .from('warehouses')
        .select('id, name, code, location, location_name')
        .order('name', { ascending: true }),
      supabase.from('partners').select('id, name, type, status').order('name', { ascending: true }),
      supabase.from('donor_warehouse_stock').select('warehouse_name').limit(2000),
      supabase
        .from('report_builder_settings')
        .select('report_settings')
        .eq('id', WORKSPACE_SETTINGS_ID)
        .maybeSingle(),
      supabase
        .from('dynamic_report_formats')
        .select('*')
        .order('is_default', { ascending: false })
        .order('updated_at', { ascending: false })
        .limit(100),
      supabase
        .from('saved_dynamic_reports')
        .select(
          'id, report_title, period_label, from_date, to_date, notes, tab_count, created_by_name, created_at_gmt6, created_at'
        )
        .order('created_at', { ascending: false })
        .limit(100),
    ]);

    if (dpRes.error) throw dpRes.error;

    const savedWorkspace = workspaceRes.data?.report_settings || {};
    const rawTabs = Array.isArray(savedWorkspace.tabs) ? savedWorkspace.tabs : [];
    const tabs: DynamicReportTab[] =
      rawTabs.length > 0
        ? rawTabs.map((t: any, idx: number) => normalizeTabConfig(t, idx))
        : getDefaultTabs();

    const cuboidWarehouses = Array.from(
      new Set(
        (cuboidWhRes.data || [])
          .map((r: any) => String(r.warehouse_name || '').trim())
          .filter(Boolean)
      )
    ).sort();

    const nowInfo = getGmt6Now();

    return NextResponse.json(
      {
        ok: true,
        is_super_admin: auth.isSuperAdmin,
        today_gmt6: nowInfo.todayIso,
        month_start_gmt6: nowInfo.monthStartIso,
        distribution_points: dpRes.data || [],
        manifest_types: typeRes.data || [],
        products: prodRes.data || [],
        manifests: mnfLiteRes.data || [],
        warehouses: whRes.data || [],
        partners: partnerRes.data || [],
        cuboid_warehouses: cuboidWarehouses,
        direct_db_tables: auth.isSuperAdmin ? DIRECT_DB_TABLES : [],
        tabs,
        saved_formats: formatsRes.error ? [] : formatsRes.data || [],
        saved_reports: savedReportsRes.error ? [] : savedReportsRes.data || [],
        archive_warning: formatsRes.error?.message || savedReportsRes.error?.message || null,
      },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to load Dynamic Report Builder.' },
      { status: 500 }
    );
  }
}

// ============================================================================
// POST HANDLER
// ============================================================================

export async function POST(req: NextRequest) {
  try {
    const auth = await resolveWarehouseAuth(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json(
        { error: 'Authentication required. Please sign in again.' },
        { status: 401 }
      );
    }

    const body = await req.json();
    const { action, payload, masterPassword } = body || {};
    const supabase = getGdtAdminSupabase();
    const nowInfo = getGmt6Now();
    const operatorName = auth.userName || auth.userEmail || 'User';
    const safeUserUuid = UUID_REGEX.test(String(auth.userId || '')) ? String(auth.userId) : null;

    // ১. ওয়ার্কস্পেস ডিফল্ট ট্যাব সেভ
    if (action === 'save_workspace') {
      const tabs = Array.isArray(payload?.tabs)
        ? payload.tabs.map((t: any, idx: number) => normalizeTabConfig(t, idx))
        : getDefaultTabs();

      const { error } = await supabase.from('report_builder_settings').upsert(
        [
          {
            id: WORKSPACE_SETTINGS_ID,
            report_settings: { tabs },
            updated_by: operatorName,
            updated_at: new Date().toISOString(),
          },
        ],
        { onConflict: 'id' }
      );
      if (error) throw error;

      return NextResponse.json({ ok: true, message: 'Default workspace saved globally!' });
    }

    // ২. Reusable Format সেভ / আপডেট
    if (action === 'save_format') {
      const formatId = String(payload?.id || '').trim();
      const formatName = String(payload?.format_name || '').trim();
      const description = String(payload?.description || '').trim();
      const isDefault = Boolean(payload?.is_default);
      const tabs = Array.isArray(payload?.tabs_config)
        ? payload.tabs_config.map((t: any, idx: number) => normalizeTabConfig(t, idx))
        : [];

      if (!formatName) {
        return NextResponse.json({ error: 'Format name is required.' }, { status: 400 });
      }
      if (tabs.length === 0) {
        return NextResponse.json(
          { error: 'At least one tab is required to save a format.' },
          { status: 400 }
        );
      }

      if (isDefault) {
        await supabase
          .from('dynamic_report_formats')
          .update({ is_default: false })
          .eq('is_default', true);
      }

      const record = {
        format_name: formatName,
        description: description || null,
        tabs_config: tabs,
        is_default: isDefault,
        updated_by_name: operatorName,
        updated_at_gmt6: nowInfo.displayDateTime,
        updated_at: new Date().toISOString(),
      };

      let savedRow: any = null;
      if (formatId && UUID_REGEX.test(formatId)) {
        const { data, error } = await supabase
          .from('dynamic_report_formats')
          .update(record)
          .eq('id', formatId)
          .select('*')
          .single();
        if (error) throw error;
        savedRow = data;
      } else {
        const { data, error } = await supabase
          .from('dynamic_report_formats')
          .insert([record])
          .select('*')
          .single();
        if (error) throw error;
        savedRow = data;
      }

      const { data: allFormats } = await supabase
        .from('dynamic_report_formats')
        .select('*')
        .order('is_default', { ascending: false })
        .order('updated_at', { ascending: false })
        .limit(100);

      return NextResponse.json({
        ok: true,
        format: savedRow,
        saved_formats: allFormats || [savedRow],
        message: `Report format "${formatName}" saved successfully!`,
      });
    }

    // ৩. Reusable Format ডিলিট (Common Master Password Protected)
    if (action === 'delete_format') {
      const valid = await verifyGlobalMasterPassword(String(masterPassword || ''));
      if (!valid) {
        return NextResponse.json(
          { error: 'Incorrect Common Master Password!' },
          { status: 403 }
        );
      }
      const id = String(payload?.id || '').trim();
      if (!id) return NextResponse.json({ error: 'Format ID is required.' }, { status: 400 });

      const { error } = await supabase.from('dynamic_report_formats').delete().eq('id', id);
      if (error) throw error;

      return NextResponse.json({ ok: true, message: 'Report format deleted permanently.' });
    }

    // ৪. মাসিক / পিরিয়ড ফাইনাল রিপোর্ট আর্কাইভ সেভ
    if (action === 'save_final_report') {
      const reportTitle = String(payload?.report_title || '').trim();
      const fromDate = String(payload?.from_date || '').split('T')[0].trim();
      const toDate = String(payload?.to_date || '').split('T')[0].trim();
      const notes = String(payload?.notes || '').trim();
      const tabsConfig = Array.isArray(payload?.tabs_config) ? payload.tabs_config : [];
      const snapshotData =
        payload?.snapshot_data && typeof payload.snapshot_data === 'object'
          ? payload.snapshot_data
          : {};

      if (!reportTitle) {
        return NextResponse.json({ error: 'Final report title is required.' }, { status: 400 });
      }
      if (!fromDate || !toDate) {
        return NextResponse.json({ error: 'From Date and To Date are required.' }, { status: 400 });
      }

      const { data: saved, error } = await supabase
        .from('saved_dynamic_reports')
        .insert([
          {
            report_title: reportTitle,
            period_label: formatRangeLabel(fromDate, toDate),
            from_date: fromDate,
            to_date: toDate,
            notes: notes || null,
            tab_count: tabsConfig.length || Object.keys(snapshotData).length,
            tabs_config: tabsConfig,
            snapshot_data: snapshotData,
            created_by_id: safeUserUuid,
            created_by_name: operatorName,
            created_by_email: auth.userEmail || null,
            created_at_gmt6: nowInfo.displayDateTime,
          },
        ])
        .select(
          'id, report_title, period_label, from_date, to_date, notes, tab_count, created_by_name, created_at_gmt6, created_at'
        )
        .single();

      if (error) throw error;

      const { data: allSavedReports } = await supabase
        .from('saved_dynamic_reports')
        .select(
          'id, report_title, period_label, from_date, to_date, notes, tab_count, created_by_name, created_at_gmt6, created_at'
        )
        .order('created_at', { ascending: false })
        .limit(100);

      return NextResponse.json({
        ok: true,
        saved_report: saved,
        saved_reports: allSavedReports || [saved],
        message: `Final report "${reportTitle}" archived successfully!`,
      });
    }

    // ৫. সেভড ফাইনাল রিপোর্ট ডিলিট (Common Master Password Protected)
    if (action === 'delete_saved_report') {
      const valid = await verifyGlobalMasterPassword(String(masterPassword || ''));
      if (!valid) {
        return NextResponse.json(
          { error: 'Incorrect Common Master Password!' },
          { status: 403 }
        );
      }
      const id = String(payload?.id || '').trim();
      if (!id) return NextResponse.json({ error: 'Report ID is required.' }, { status: 400 });

      const { error } = await supabase.from('saved_dynamic_reports').delete().eq('id', id);
      if (error) throw error;

      return NextResponse.json({ ok: true, message: 'Archived report deleted permanently.' });
    }

    // ৬. UNIFIED CROSS-DOMAIN PIVOT GENERATE (ALL 3 SOURCES IN 1 FORMAT)
    if (action === 'generate') {
      const fromDate = String(payload?.from_date || '').split('T')[0].trim();
      const toDate = String(payload?.to_date || '').split('T')[0].trim();
      const rawTabs: any[] = Array.isArray(payload?.tabs) ? payload.tabs : [];

      if (!fromDate || !toDate || toDate < fromDate) {
        return NextResponse.json(
          { error: 'Please select a valid From Date and To Date.' },
          { status: 400 }
        );
      }
      if (rawTabs.length === 0) {
        return NextResponse.json({ error: 'No tabs configured.' }, { status: 400 });
      }

      const tabs: DynamicReportTab[] = rawTabs.map((t, idx) => normalizeTabConfig(t, idx));
      const { needsDist, needsWh, dbTables } = detectNeededSources(tabs);

      if (dbTables.length > 0 && !auth.isSuperAdmin) {
        return NextResponse.json(
          { error: 'Only Admin / Super Admin accounts can query Direct Database Tables.' },
          { status: 403 }
        );
      }

      // মাস্টার রেফারেন্স টেবিল (DP-র lpg_warehouse_id ও nfi_warehouse_id সহ রিলেশনাল জয়েনের জন্য)
      const [dpRes, typeRes, prodRes, whRes, partnerRes] = await Promise.all([
        supabase
          .from('distribution_points')
          .select('id, name, code, lpg_warehouse_id, nfi_warehouse_id, sort_order')
          .order('sort_order', { ascending: true })
          .order('name', { ascending: true }),
        supabase
          .from('manifest_types')
          .select('id, name, hh_calc_mode, sort_order')
          .order('sort_order', { ascending: true })
          .order('name', { ascending: true }),
        supabase
          .from('products')
          .select('id, name, code, sort_order')
          .order('sort_order', { ascending: true })
          .order('name', { ascending: true }),
        supabase.from('warehouses').select('id, name, code').order('name', { ascending: true }),
        supabase.from('partners').select('id, name, type').order('name', { ascending: true }),
      ]);

      const dps = (dpRes.data || []).map((d: any, idx: number) => ({
        id: String(d.id),
        name: String(d.name || 'Unknown DP'),
        code: d.code || null,
        lpg_warehouse_id: d.lpg_warehouse_id ? String(d.lpg_warehouse_id) : null,
        nfi_warehouse_id: d.nfi_warehouse_id ? String(d.nfi_warehouse_id) : null,
        sort_order: Number(d.sort_order) > 0 ? Number(d.sort_order) : idx + 1,
      }));
      const dpMap = new Map(dps.map((d) => [d.id, d]));

      const manifestTypes = (typeRes.data || []).map((t: any, idx: number) => ({
        id: String(t.id),
        name: String(t.name || ''),
        hh_calc_mode: isValidHhCalcMode(t.hh_calc_mode) ? t.hh_calc_mode : ('sum_item_hh' as HhCalcMode),
        sort_order: Number(t.sort_order) > 0 ? Number(t.sort_order) : idx + 1,
      }));
      const typeMapByLower = new Map(manifestTypes.map((t) => [t.name.trim().toLowerCase(), t]));

      const products = (prodRes.data || []).map((p: any, idx: number) => ({
        id: String(p.id),
        name: String(p.name || 'Unknown Product'),
        code: p.code || null,
        sort_order: Number(p.sort_order) > 0 ? Number(p.sort_order) : idx + 1,
      }));
      const prodMap = new Map(products.map((p) => [p.id, p]));
      const prodByCode = new Map<string, (typeof products)[number]>();
      const prodByNormName = new Map<string, (typeof products)[number]>();
      for (const p of products) {
        if (p.code) prodByCode.set(p.code.trim().toLowerCase(), p);
        prodByNormName.set(normalizeNameKey(p.name), p);
      }

      const warehouses = (whRes.data || []).map((w: any, idx: number) => ({
        id: String(w.id),
        name: String(w.name || 'Unknown WH'),
        code: w.code || null,
        sort_order: idx + 1,
      }));
      const whMap = new Map(warehouses.map((w) => [w.id, w]));
      const whByCode = new Map<string, (typeof warehouses)[number]>();
      const whByNormName = new Map<string, (typeof warehouses)[number]>();
      for (const w of warehouses) {
        if (w.code) whByCode.set(w.code.trim().toLowerCase(), w);
        whByNormName.set(normalizeNameKey(w.name), w);
      }

      const partners = (partnerRes.data || []).map((p: any) => ({
        id: String(p.id),
        name: String(p.name || 'Unknown Partner'),
        type: p.type || null,
      }));
      const partnerMap = new Map(partners.map((p) => [p.id, p]));

      // --- Parallel Load Needed Sources ---
      let normalizedManifests: NormalizedManifest[] = [];
      let rangeLines: NormalizedDistLine[] = [];
      let pastLines: NormalizedDistLine[] = [];
      let refillTargets: NormalizedRefillTarget[] = [];
      const monthlyBacklogByDp = new Map<string, number>();
      const whTransactions: NormalizedWhTransaction[] = [];
      const whStocks: NormalizedWhStockRow[] = [];
      const dbTableRows: Record<string, any[]> = {};
      const dbTableDateCols: Record<string, string> = {};

      await Promise.all([
        // A. Distribution Loader
        (async () => {
          if (!needsDist) return;
          const [sitesRes, rawManifests, rawRangeDists, rawPastDists, rawRefillTargets, backlogRes] =
            await Promise.all([
              supabase.from('gdt_sites').select('id, site_name, site_code'),
              fetchAllManifests(supabase),
              fetchAllDistributions(supabase, 'range', fromDate, toDate),
              fetchAllDistributions(supabase, 'past', fromDate, toDate),
              fetchAllLpgRefillTargets(supabase, fromDate, toDate),
              supabase.from('lpg_monthly_backlogs').select('*'),
            ]);

          const siteLabelMap = new Map<string, string>();
          for (const s of sitesRes.data || []) {
            siteLabelMap.set(String(s.id), `${s.site_name || ''} ${s.site_code || ''}`.toLowerCase());
          }

          const rangeDistManifestIds = new Set<string>();
          for (const d of rawRangeDists) {
            for (const di of d.distribution_items || []) {
              const mId = String(di.manifest_id || di.manifests?.id || '').trim();
              if (mId) rangeDistManifestIds.add(mId);
            }
          }

          const manifestOrderMap = new Map<string, number>();
          for (let i = 0; i < rawManifests.length; i++) {
            const m = rawManifests[i];
            const mId = String(m.id);
            const mSort = Number(m.sort_order) > 0 ? Number(m.sort_order) : i + 1;
            manifestOrderMap.set(mId, mSort);

            if (!isManifestActiveInRange(m, fromDate, toDate) && !rangeDistManifestIds.has(mId)) {
              continue;
            }

            const dpId = String(m.distribution_point_id || '');
            const dpObj = dpMap.get(dpId);
            const mTypeName = String(m.manifest_type || 'Uncategorized').trim() || 'Uncategorized';
            const typeObj = typeMapByLower.get(mTypeName.toLowerCase());
            const hhMode: HhCalcMode = isValidHhCalcMode(m.hh_calc_mode)
              ? m.hh_calc_mode
              : typeObj?.hh_calc_mode || 'sum_item_hh';

            const prodIds = new Set<string>();
            for (const mi of m.manifest_items || []) {
              const pid = String(mi.product_id || mi.products?.id || '').trim();
              if (pid) prodIds.add(pid);
            }

            normalizedManifests.push({
              id: mId,
              title: String(m.title || 'Untitled Manifest'),
              sortOrder: mSort,
              dpId,
              dpName: dpObj?.name || 'Unassigned DP',
              dpOrder: dpObj?.sort_order ?? 999999,
              manifestType: mTypeName,
              typeOrder: typeObj?.sort_order ?? 999999,
              stream: detectStream(m, siteLabelMap),
              hhMode,
              targetTotalHh: getManifestTargetHh(m, hhMode),
              validFrom: m.valid_from ? String(m.valid_from).split('T')[0].trim() : '',
              validTo: m.valid_to ? String(m.valid_to).split('T')[0].trim() : '',
              productIds: prodIds,
            });
          }

          const normalizeDistRows = (dists: any[]): NormalizedDistLine[] => {
            const lines: NormalizedDistLine[] = [];
            for (const d of dists) {
              const distId = String(d.id);
              const dpId = String(d.distribution_point_id || '');
              const dpObj = dpMap.get(dpId);
              const dateStr = String(d.distribution_date || '').split('T')[0].trim();
              const monthStr = dateStr.slice(0, 7);

              for (const di of d.distribution_items || []) {
                const mObj = di.manifests || null;
                const mId = String(di.manifest_id || mObj?.id || '').trim();
                const mTypeName =
                  String(mObj?.manifest_type || 'Uncategorized').trim() || 'Uncategorized';
                const typeObj = typeMapByLower.get(mTypeName.toLowerCase());
                const hhMode: HhCalcMode = isValidHhCalcMode(mObj?.hh_calc_mode)
                  ? mObj.hh_calc_mode
                  : typeObj?.hh_calc_mode || 'sum_item_hh';

                const prodId = String(di.product_id || di.products?.id || '').trim();
                const prodObj = prodMap.get(prodId);
                const parsedManifestHh =
                  di.manifest_total_hh !== null && di.manifest_total_hh !== undefined
                    ? Number(di.manifest_total_hh)
                    : null;

                lines.push({
                  distId,
                  date: dateStr,
                  month: monthStr,
                  dpId,
                  dpName: dpObj?.name || 'Unknown DP',
                  dpOrder: dpObj?.sort_order ?? 999999,
                  manifestId: mId,
                  manifestTitle: String(mObj?.title || 'Unlinked Manifest'),
                  manifestOrder:
                    manifestOrderMap.get(mId) ??
                    (Number(mObj?.sort_order) > 0 ? Number(mObj.sort_order) : 999999),
                  manifestType: mTypeName,
                  typeOrder: typeObj?.sort_order ?? 999999,
                  stream: detectStream(mObj, siteLabelMap, di.products?.product_type),
                  hhMode,
                  productId: prodId,
                  productName: String(di.products?.name || prodObj?.name || 'Unknown Product'),
                  productOrder:
                    prodObj?.sort_order ??
                    (Number(di.products?.sort_order) > 0 ? Number(di.products.sort_order) : 999999),
                  qty: Math.max(0, Number(di.quantity) || 0),
                  itemHh: Math.max(0, Number(di.total_hh) || 0),
                  manifestTotalHh:
                    parsedManifestHh !== null && Number.isFinite(parsedManifestHh)
                      ? parsedManifestHh
                      : null,
                });
              }
            }
            return lines;
          };

          rangeLines = normalizeDistRows(rawRangeDists);
          pastLines = normalizeDistRows(rawPastDists);

          refillTargets = rawRefillTargets.map((r: any) => {
            const dt = String(r.target_date || '').split('T')[0].trim();
            return {
              dpId: String(r.dp_id || ''),
              date: dt,
              month: dt.slice(0, 7),
              qty: Math.max(0, Number(r.final_target ?? r.target_quantity ?? 0) || 0),
            };
          });

          const coveredMonths = getMonthsInRange(fromDate, toDate);
          for (const b of backlogRes.data || []) {
            const dpId = String(b.dp_id || b.distribution_point_id || '').trim();
            if (!dpId) continue;
            const mKey = normalizeMonthKey(b.target_month || b.month || b.month_year);
            if (!mKey || !coveredMonths.has(mKey)) continue;
            const qty = Math.max(0, Number(b.backlog_quantity ?? b.backlog_qty ?? 0) || 0);
            monthlyBacklogByDp.set(dpId, (monthlyBacklogByDp.get(dpId) || 0) + qty);
          }
        })(),

        // B. Warehouse & Stock Loader
        (async () => {
          if (!needsWh) return;
          const [invRes, invTxRaw, transfersRaw, transferItemsRaw, donorStockRaw] =
            await Promise.all([
              supabase.from('inventory').select('warehouse_id, product_id, quantity'),
              fetchAllPagedTable(supabase, 'inventory_transactions', 25000),
              fetchAllPagedTable(supabase, 'stock_transfers', 10000),
              fetchAllPagedTable(supabase, 'stock_transfer_items', 25000),
              fetchAllPagedTable(supabase, 'donor_warehouse_stock', 20000),
            ]);

          const transferById = new Map<string, any>();
          for (const tr of transfersRaw) transferById.set(String(tr.id), tr);
          const seenTransferIds = new Set<string>();

          for (const row of invTxRaw) {
            const tr = row.transfer_id ? transferById.get(String(row.transfer_id)) : null;
            if (row.transfer_id) seenTransferIds.add(String(row.transfer_id));

            const txDate = tr?.transfer_date
              ? String(tr.transfer_date).split('T')[0]
              : isoTimestampToGmt6Date(row.created_at);
            if (!txDate || txDate < fromDate || txDate > toDate) continue;

            const whId = String(row.warehouse_id || '');
            const whObj = whMap.get(whId);
            const prodId = String(row.product_id || '');
            const prodObj = prodMap.get(prodId);

            const { label: txLabel, category: txCat } = classifyWhTxType(
              row.transaction_type,
              row.remarks || tr?.remarks
            );

            const rawQty = Number(row.quantity) || 0;
            const absQty = Math.abs(rawQty);
            const signedQty =
              rawQty < 0
                ? rawQty
                : txCat === 'transfer_out' || txCat === 'gap_damage' || txCat === 'dist_out'
                ? -absQty
                : absQty;

            const fromWhId = tr?.from_warehouse_id ? String(tr.from_warehouse_id) : whId;
            const fromWhName = whMap.get(fromWhId)?.name || whObj?.name || '-';

            let toWhId = '';
            let toWhName = '-';
            if (tr?.to_warehouse_id) {
              toWhId = String(tr.to_warehouse_id);
              toWhName = whMap.get(toWhId)?.name || 'Warehouse';
            } else if (tr?.to_dp_id) {
              toWhId = String(tr.to_dp_id);
              toWhName = dpMap.get(toWhId)?.name || 'Distribution Point';
            } else if (tr?.to_partner_id) {
              toWhId = String(tr.to_partner_id);
              toWhName = partnerMap.get(toWhId)?.name || 'Partner';
            } else if (txCat === 'entry' || txCat === 'transfer_in') {
              toWhId = whId;
              toWhName = whObj?.name || '-';
            }

            const partnerId = String(row.partner_id || tr?.to_partner_id || '');
            const partnerName = partnerId ? partnerMap.get(partnerId)?.name || 'Partner' : '-';

            const destType = tr?.destination_type
              ? String(tr.destination_type)
              : txLabel === 'Contingency'
              ? 'Contingency'
              : txCat === 'dist_out'
              ? 'Distribution Point'
              : txCat === 'entry'
              ? 'Warehouse Entry'
              : txCat === 'gap_damage'
              ? 'Gap / Damage'
              : 'Warehouse';

            whTransactions.push({
              id: String(row.id),
              date: txDate,
              month: txDate.slice(0, 7),
              warehouseId: whId,
              warehouseName: whObj?.name || 'Unknown WH',
              fromWhId,
              fromWhName,
              toWhId,
              toWhName,
              txType: txLabel,
              txCategory: txCat,
              destinationType: destType,
              partnerId,
              partnerName,
              productId: prodId,
              productName: prodObj?.name || 'Unknown Product',
              productOrder: prodObj?.sort_order ?? 999999,
              referenceNo: String(row.reference_no || tr?.reference_no || '-'),
              cuboidWhName: whObj?.name || '',
              qty: absQty,
              signedQty,
            });
          }

          const itemsByTransfer = new Map<string, any[]>();
          for (const ti of transferItemsRaw) {
            const tid = String(ti.transfer_id || '');
            if (!tid) continue;
            const arr = itemsByTransfer.get(tid) || [];
            arr.push(ti);
            itemsByTransfer.set(tid, arr);
          }

          for (const tr of transfersRaw) {
            const tid = String(tr.id);
            if (seenTransferIds.has(tid)) continue;
            const trDate = tr.transfer_date
              ? String(tr.transfer_date).split('T')[0]
              : isoTimestampToGmt6Date(tr.created_at);
            if (!trDate || trDate < fromDate || trDate > toDate) continue;

            const items = itemsByTransfer.get(tid) || [];
            const fromId = String(tr.from_warehouse_id || '');
            const fromName = whMap.get(fromId)?.name || '-';
            const toId = String(tr.to_warehouse_id || tr.to_dp_id || tr.to_partner_id || '');
            const toName = tr.to_warehouse_id
              ? whMap.get(String(tr.to_warehouse_id))?.name || 'Warehouse'
              : tr.to_dp_id
              ? dpMap.get(String(tr.to_dp_id))?.name || 'DP'
              : tr.to_partner_id
              ? partnerMap.get(String(tr.to_partner_id))?.name || 'Partner'
              : '-';
            const partnerId = String(tr.to_partner_id || '');
            const partnerName = partnerId ? partnerMap.get(partnerId)?.name || 'Partner' : '-';

            for (const ti of items) {
              const pid = String(ti.product_id || '');
              const prodObj = prodMap.get(pid);
              const qty = Math.abs(Number(ti.quantity) || 0);
              whTransactions.push({
                id: `tr_${tid}_${ti.id}`,
                date: trDate,
                month: trDate.slice(0, 7),
                warehouseId: fromId,
                warehouseName: fromName,
                fromWhId: fromId,
                fromWhName: fromName,
                toWhId: toId,
                toWhName: toName,
                txType: 'Transfer Out',
                txCategory: 'transfer_out',
                destinationType: String(tr.destination_type || 'Transfer'),
                partnerId,
                partnerName,
                productId: pid,
                productName: prodObj?.name || 'Unknown Product',
                productOrder: prodObj?.sort_order ?? 999999,
                referenceNo: String(tr.reference_no || '-'),
                cuboidWhName: fromName,
                qty,
                signedQty: -qty,
              });
            }
          }

          const latestCuboidByKey = new Map<
            string,
            {
              whId: string;
              whName: string;
              whOrder: number;
              cuboidWhName: string;
              prodId: string;
              prodName: string;
              prodOrder: number;
              qty: number;
              dateRank: string;
            }
          >();

          for (const dRow of donorStockRaw) {
            const sDate = dRow.stock_date
              ? String(dRow.stock_date).split('T')[0]
              : isoTimestampToGmt6Date(dRow.fetch_date || dRow.created_at);
            if (sDate && sDate > toDate) continue;

            const cWhCode = String(dRow.warehouse_code || '').trim().toLowerCase();
            const cWhName = String(dRow.warehouse_name || '').trim();
            const matchedWh =
              (cWhCode && whByCode.get(cWhCode)) ||
              whByNormName.get(normalizeNameKey(cWhName)) ||
              null;

            const cProdCode = String(dRow.product_code || '').trim().toLowerCase();
            const cProdName = String(dRow.product_name || '').trim();
            const matchedProd =
              (cProdCode && prodByCode.get(cProdCode)) ||
              prodByNormName.get(normalizeNameKey(cProdName)) ||
              null;

            const whKey = matchedWh ? matchedWh.id : `cuboid_wh::${cWhName || cWhCode}`;
            const prodKey = matchedProd ? matchedProd.id : `cuboid_prod::${cProdName || cProdCode}`;
            const pairKey = `${whKey}::${prodKey}`;
            const rank = `${sDate || '0000-00-00'}|${dRow.fetch_date || dRow.created_at || ''}`;

            const existing = latestCuboidByKey.get(pairKey);
            if (!existing || rank >= existing.dateRank) {
              latestCuboidByKey.set(pairKey, {
                whId: whKey,
                whName: matchedWh?.name || cWhName || 'CUBOID WH',
                whOrder: matchedWh?.sort_order ?? 9999,
                cuboidWhName: cWhName || matchedWh?.name || '',
                prodId: prodKey,
                prodName: matchedProd?.name || cProdName || 'CUBOID Product',
                prodOrder: matchedProd?.sort_order ?? 999999,
                qty: Number(dRow.quantity) || 0,
                dateRank: rank,
              });
            }
          }

          const stockMergedMap = new Map<string, NormalizedWhStockRow>();
          for (const inv of invRes.data || []) {
            const wId = String(inv.warehouse_id || '');
            const pId = String(inv.product_id || '');
            if (!wId || !pId) continue;
            const wObj = whMap.get(wId);
            const pObj = prodMap.get(pId);
            const pairKey = `${wId}::${pId}`;
            const cub = latestCuboidByKey.get(pairKey);

            stockMergedMap.set(pairKey, {
              warehouseId: wId,
              warehouseName: wObj?.name || 'Unknown WH',
              warehouseOrder: wObj?.sort_order ?? 9999,
              productId: pId,
              productName: pObj?.name || 'Unknown Product',
              productOrder: pObj?.sort_order ?? 999999,
              cuboidWhName: cub?.cuboidWhName || wObj?.name || '',
              ourStock: Number(inv.quantity) || 0,
              cuboidStock: cub ? cub.qty : 0,
            });
          }

          for (const [pairKey, cub] of latestCuboidByKey.entries()) {
            if (stockMergedMap.has(pairKey)) continue;
            stockMergedMap.set(pairKey, {
              warehouseId: cub.whId,
              warehouseName: cub.whName,
              warehouseOrder: cub.whOrder,
              productId: cub.prodId,
              productName: cub.prodName,
              productOrder: cub.prodOrder,
              cuboidWhName: cub.cuboidWhName,
              ourStock: 0,
              cuboidStock: cub.qty,
            });
          }

          whStocks.push(...stockMergedMap.values());
        })(),

        // C. Direct Database Tables Loader (supports multiple DB tables simultaneously)
        (async () => {
          if (dbTables.length === 0) return;
          await Promise.all(
            dbTables.map(async (tName) => {
              const meta = ALLOWED_DB_TABLE_MAP.get(tName);
              if (!meta) return;
              if (meta.dateColumn) dbTableDateCols[tName] = meta.dateColumn;

              let q = supabase.from(tName).select('*');
              if (meta.dateColumn) {
                if (meta.dateColumn === 'created_at') {
                  q = q
                    .gte('created_at', `${fromDate}T00:00:00+06:00`)
                    .lte('created_at', `${toDate}T23:59:59+06:00`);
                } else {
                  q = q.gte(meta.dateColumn, fromDate).lte(meta.dateColumn, toDate);
                }
              }
              const { data, error } = await q.limit(5000);
              dbTableRows[tName] = !error && Array.isArray(data) ? data.map(sanitizeDbRow) : [];
            })
          );
        })(),
      ]);

      const source: EngineDataSource = {
        fromDate,
        toDate,
        dps,
        manifestTypes,
        products,
        warehouses,
        partners,
        manifests: normalizedManifests,
        rangeLines,
        pastLines,
        refillTargets,
        monthlyBacklogByDp,
        whTransactions,
        whStocks,
        dbTableRows,
        dbTableDateCols,
      };

      const results: Record<string, PivotTableResult> = {};
      for (const tab of tabs) {
        results[tab.id] = buildDynamicPivotTable(tab, source);
      }

      return NextResponse.json(
        { ok: true, results },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    return NextResponse.json({ error: `Unsupported action: ${action}` }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Dynamic report operation failed.' },
      { status: 500 }
    );
  }
}