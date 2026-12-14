import { NextRequest, NextResponse } from 'next/server';
import { getGdtAdminSupabase } from '@/lib/gdtServer';
import { resolveWarehouseAuth } from '@/lib/warehouseServer';
import { normalizeManifestKey } from '@/lib/gdtV2/engine';

export const maxDuration = 60;

export interface CountingRuleConfig {
  target_source: 'gdt_manifest' | 'lpg_monthly_db';
  carry_over_mode: 'reduce_prior' | 'monthly_reset' | 'none';
  counting_method: 'single_product' | 'anchor_product' | 'manifest_total_hh' | 'sum_all_products';
  metric: 'qty' | 'hh';
  anchor_product_id?: string | null;
  selected_product_ids?: string[];
  fallback_method?: 'max_hh' | 'first_product_qty' | 'sum_hh' | 'none';
}

export interface DashboardSettingsData {
  verified_alert_threshold: number;
  type_rules: Record<string, CountingRuleConfig>;
  manifest_overrides: Record<string, CountingRuleConfig>;
  updated_by_name?: string | null;
  updated_at?: string | null;
}

interface ParsedGdtStatus {
  delivered: number;
  pending_delivery: number;
  litigation: number;
  verified: number;
  total: number;
  fetched_at: string | null;
}

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

function getTodayGmt6(): string {
  const nowGmt6 = new Date(Date.now() + 6 * 60 * 60 * 1000);
  const yyyy = nowGmt6.getUTCFullYear();
  const mm = String(nowGmt6.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(nowGmt6.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function getMonthRangeForDate(dateStr: string): { start: string; end: string } {
  const [yStr, mStr] = String(dateStr || '').split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!y || !m || m < 1 || m > 12) {
    return { start: dateStr, end: dateStr };
  }
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const mm = String(m).padStart(2, '0');
  return {
    start: `${y}-${mm}-01`,
    end: `${y}-${mm}-${String(lastDay).padStart(2, '0')}`,
  };
}

function getMonthsInRange(
  startDate: string,
  endDate: string
): { ym: string; monYear: string; start: string; end: string }[] {
  const [sy, sm] = startDate.split('-').map(Number);
  const [ey, em] = endDate.split('-').map(Number);
  if (!sy || !sm || !ey || !em) return [];

  const result: { ym: string; monYear: string; start: string; end: string }[] = [];
  let y = sy;
  let m = sm;
  let guard = 0;

  while ((y < ey || (y === ey && m <= em)) && guard < 36) {
    guard++;
    const mm = String(m).padStart(2, '0');
    const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
    result.push({
      ym: `${y}-${mm}`,
      monYear: `${SHORT_MONTHS[m - 1]} ${y}`,
      start: `${y}-${mm}-01`,
      end: `${y}-${mm}-${String(lastDay).padStart(2, '0')}`,
    });
    m++;
    if (m > 12) {
      m = 1;
      y++;
    }
  }
  return result;
}

function getProductCatalogOrder(p: any): number {
  const raw =
    p?.sort_order ??
    p?.display_order ??
    p?.sequence ??
    p?.seq ??
    p?.order_index ??
    p?.serial_no ??
    p?.position ??
    0;
  const num = Number(raw);
  return Number.isFinite(num) && num > 0 ? num : 0;
}

function isManifestActiveInRange(
  m: {
    valid_from?: string | null;
    valid_to?: string | null;
    status_override?: string | null;
    status?: string | null;
    is_active?: boolean | null;
  },
  startDate: string,
  endDate: string
): boolean {
  if (m.status_override === 'force_active') return true;
  if (m.status_override === 'force_inactive') return false;
  const st = String(m.status || '').trim().toLowerCase();
  if (st === 'hold' || st === 'inactive') return false;

  const vf = m.valid_from ? String(m.valid_from).split('T')[0] : null;
  const vt = m.valid_to ? String(m.valid_to).split('T')[0] : null;
  if (vf && vt) return vf <= endDate && vt >= startDate;
  if (vt) return vt >= startDate;
  if (vf) return vf <= endDate;
  return Boolean(m.is_active ?? st === 'active');
}

function detectStream(
  m: { manifest_type?: string | null; title?: string | null; portal_site_id?: string | null },
  sitesById: Map<string, { site_name: string; site_code: string }>
): 'LPG' | 'NFI' {
  if (m.portal_site_id) {
    const portal = sitesById.get(m.portal_site_id);
    if (portal) {
      const lbl = `${portal.site_name} ${portal.site_code || ''}`.toLowerCase();
      if (lbl.includes('lpg')) return 'LPG';
      if (lbl.includes('nfi')) return 'NFI';
    }
  }
  const txt = `${m.manifest_type || ''} ${m.title || ''}`.toLowerCase();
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

function looksLikeLpgRefill(typeName: string, title = ''): boolean {
  const txt = `${typeName} ${title}`.toLowerCase();
  if (txt.includes('pressure cooker') || txt.includes('pcrep') || txt.includes('stove')) {
    return false;
  }
  return txt.includes('lpg') || txt.includes('refill');
}

function buildAutoDefaultRule(
  typeName: string,
  reportCategory: string | null | undefined,
  mappedItemCount: number,
  title = ''
): CountingRuleConfig {
  if (looksLikeLpgRefill(typeName, title)) {
    return {
      target_source: 'lpg_monthly_db',
      carry_over_mode: 'monthly_reset',
      counting_method: 'single_product',
      metric: 'hh',
      anchor_product_id: null,
      selected_product_ids: [],
      fallback_method: 'max_hh',
    };
  }
  if (reportCategory === 'column_mapped') {
    return {
      target_source: 'gdt_manifest',
      carry_over_mode: 'reduce_prior',
      counting_method: 'sum_all_products',
      metric: 'hh',
      anchor_product_id: null,
      selected_product_ids: [],
      fallback_method: 'max_hh',
    };
  }
  if (mappedItemCount > 1) {
    return {
      target_source: 'gdt_manifest',
      carry_over_mode: 'reduce_prior',
      counting_method: 'manifest_total_hh',
      metric: 'hh',
      anchor_product_id: null,
      selected_product_ids: [],
      fallback_method: 'max_hh',
    };
  }
  return {
    target_source: 'gdt_manifest',
    carry_over_mode: 'reduce_prior',
    counting_method: 'single_product',
    metric: 'hh',
    anchor_product_id: null,
    selected_product_ids: [],
    fallback_method: 'max_hh',
  };
}

function sanitizeRule(raw: any, fallback: CountingRuleConfig): CountingRuleConfig {
  if (!raw || typeof raw !== 'object') return fallback;
  const target_source =
    raw.target_source === 'lpg_monthly_db' || raw.target_source === 'gdt_manifest'
      ? raw.target_source
      : fallback.target_source;
  const carry_over_mode =
    raw.carry_over_mode === 'reduce_prior' ||
    raw.carry_over_mode === 'monthly_reset' ||
    raw.carry_over_mode === 'none'
      ? raw.carry_over_mode
      : fallback.carry_over_mode;
  const counting_method =
    raw.counting_method === 'single_product' ||
    raw.counting_method === 'anchor_product' ||
    raw.counting_method === 'manifest_total_hh' ||
    raw.counting_method === 'sum_all_products'
      ? raw.counting_method
      : fallback.counting_method;
  const metric = raw.metric === 'qty' || raw.metric === 'hh' ? raw.metric : fallback.metric;
  const fallback_method =
    raw.fallback_method === 'max_hh' ||
    raw.fallback_method === 'first_product_qty' ||
    raw.fallback_method === 'sum_hh' ||
    raw.fallback_method === 'none'
      ? raw.fallback_method
      : fallback.fallback_method || 'max_hh';

  return {
    target_source,
    carry_over_mode,
    counting_method,
    metric,
    anchor_product_id: raw.anchor_product_id ? String(raw.anchor_product_id) : null,
    selected_product_ids: Array.isArray(raw.selected_product_ids)
      ? raw.selected_product_ids.map((id: any) => String(id)).filter(Boolean)
      : [],
    fallback_method,
  };
}

function readMetric(row: any, metric: 'qty' | 'hh'): number {
  if (metric === 'qty') return Math.max(0, Number(row.quantity) || 0);
  return Math.max(0, Number(row.total_hh) || 0);
}

function applyFallback(
  rows: any[],
  fallbackMethod: CountingRuleConfig['fallback_method']
): number {
  if (!rows.length || fallbackMethod === 'none') return 0;
  if (fallbackMethod === 'first_product_qty') {
    return Math.max(0, Number(rows[0]?.quantity) || 0);
  }
  if (fallbackMethod === 'sum_hh') {
    return rows.reduce((s, r) => s + Math.max(0, Number(r.total_hh) || 0), 0);
  }
  return rows.reduce(
    (mx, r) =>
      Math.max(mx, Math.max(0, Number(r.total_hh) || 0), Math.max(0, Number(r.quantity) || 0)),
    0
  );
}

function evaluateDistributionForManifest(
  rows: any[],
  rule: CountingRuleConfig,
  primaryProductId: string | null
): number {
  if (!rows || rows.length === 0) return 0;

  if (rule.counting_method === 'manifest_total_hh') {
    const withManifestHh = rows.find(
      (r) => typeof r.manifest_total_hh === 'number' && r.manifest_total_hh > 0
    );
    if (withManifestHh) {
      return Math.max(0, Number(withManifestHh.manifest_total_hh) || 0);
    }
    return applyFallback(rows, rule.fallback_method || 'max_hh');
  }

  if (rule.counting_method === 'anchor_product') {
    if (rule.anchor_product_id) {
      const matched = rows.filter((r) => r.product_id === rule.anchor_product_id);
      if (matched.length > 0) {
        return matched.reduce((sum, r) => sum + readMetric(r, rule.metric), 0);
      }
    }
    return applyFallback(rows, rule.fallback_method || 'max_hh');
  }

  if (rule.counting_method === 'sum_all_products') {
    const selectedSet =
      Array.isArray(rule.selected_product_ids) && rule.selected_product_ids.length > 0
        ? new Set(rule.selected_product_ids)
        : null;
    const filtered = selectedSet ? rows.filter((r) => selectedSet.has(r.product_id)) : rows;
    return filtered.reduce((sum, r) => sum + readMetric(r, rule.metric), 0);
  }

  const distinctProds = new Set(rows.map((r) => r.product_id).filter(Boolean));
  if (distinctProds.size <= 1) {
    return rows.reduce((sum, r) => sum + readMetric(r, rule.metric), 0);
  }
  const targetProd = primaryProductId || rows[0]?.product_id;
  const primaryRows = rows.filter((r) => r.product_id === targetProd);
  if (primaryRows.length > 0) {
    return primaryRows.reduce((sum, r) => sum + readMetric(r, rule.metric), 0);
  }
  return rows.reduce((sum, r) => sum + readMetric(r, rule.metric), 0);
}

function parseLiveBeneficiaryStatus(row: any): ParsedGdtStatus | null {
  if (!row) return null;
  const bs = row.beneficiary_status;
  if (bs && typeof bs === 'object') {
    const delivered = Math.max(0, Number(bs.delivered ?? bs.Delivered) || 0);
    const pending_delivery = Math.max(
      0,
      Number(bs.pending_delivery ?? bs['Pending Delivery'] ?? bs.pending ?? bs.Pending) || 0
    );
    const litigation = Math.max(0, Number(bs.litigation ?? bs.Litigation) || 0);
    const verified = Math.max(0, Number(bs.verified ?? bs.Verified) || 0);
    const explicitTotal = Math.max(
      0,
      Number(bs.total ?? bs.total_beneficiaries ?? bs.Total) || 0
    );
    const total = explicitTotal || delivered + pending_delivery + litigation + verified;
    if (total > 0) {
      return {
        delivered,
        pending_delivery,
        litigation,
        verified,
        total,
        fetched_at: bs.fetched_at || row.finalized_at || row.updated_at || row.created_at || null,
      };
    }
  }

  const sum = row.status_summary;
  if (sum && typeof sum === 'object' && Object.keys(sum).length > 0) {
    let delivered = 0;
    let pending_delivery = 0;
    let litigation = 0;
    let verified = 0;
    let total = 0;
    for (const [k, v] of Object.entries(sum)) {
      const lk = String(k).trim().toLowerCase();
      const num = Math.max(0, Number(v) || 0);
      if (lk === 'delivered') delivered = num;
      else if (lk === 'litigation') litigation = num;
      else if (lk.includes('pending')) pending_delivery = num;
      else if (lk.includes('verified')) verified = num;
      else if (lk === 'total' || lk === 'grand total') total = num;
    }
    if (total === 0) total = delivered + pending_delivery + litigation + verified;
    if (total > 0) {
      return {
        delivered,
        pending_delivery,
        litigation,
        verified,
        total,
        fetched_at: row.updated_at || row.created_at || null,
      };
    }
  }
  return null;
}

function pickNewerGdtStatus(
  a: ParsedGdtStatus | null,
  b: ParsedGdtStatus | null
): ParsedGdtStatus | null {
  if (!a) return b;
  if (!b) return a;
  const tA = a.fetched_at ? new Date(a.fetched_at).getTime() : 0;
  const tB = b.fetched_at ? new Date(b.fetched_at).getTime() : 0;
  return tB > tA ? b : a;
}

async function fetchAllDistributionsUpTo(
  supabase: ReturnType<typeof getGdtAdminSupabase>,
  endDate: string,
  scopedDpIds: string[]
) {
  const allRows: any[] = [];
  const pageSize = 1000;
  let offset = 0;

  while (offset < 10000) {
    let q = supabase
      .from('distributions')
      .select(
        `
        id, distribution_point_id, distribution_date,
        distribution_items (
          id, manifest_id, product_id, quantity, total_hh, manifest_total_hh,
          manifests (title)
        )
      `
      )
      .lte('distribution_date', endDate)
      .order('distribution_date', { ascending: false })
      .range(offset, offset + pageSize - 1);

    if (scopedDpIds.length > 0) {
      q = q.in('distribution_point_id', scopedDpIds);
    }

    const { data, error } = await q;
    if (error) throw error;
    if (!data || data.length === 0) break;
    allRows.push(...data);
    if (data.length < pageSize) break;
    offset += pageSize;
  }

  return allRows;
}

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
    const todayDhaka = getTodayGmt6();
    const defaultMonth = getMonthRangeForDate(todayDhaka);

    const rawStart = (req.nextUrl.searchParams.get('startDate') || defaultMonth.start).split('T')[0];
    const rawEnd = (req.nextUrl.searchParams.get('endDate') || defaultMonth.end).split('T')[0];
    const startDate = rawStart <= rawEnd ? rawStart : rawEnd;
    const endDate = rawStart <= rawEnd ? rawEnd : rawStart;
    const includeInactive = req.nextUrl.searchParams.get('includeInactive') === 'true';

    let scopedDpIds: string[] = [];
    let hasDpScope = false;
    let isNoAccess = false;

    if (auth.isSuperAdmin) {
      const dpIdsParam = req.nextUrl.searchParams.get('dpIds') || '';
      const requested = dpIdsParam
        .split(',')
        .map((s) => s.trim())
        .filter((s) => s && s !== 'NONE-NO-ACCESS');
      if (requested.length > 0) {
        scopedDpIds = requested;
        hasDpScope = true;
      }
    } else {
      scopedDpIds = auth.assignedDpIds;
      hasDpScope = true;
      if (scopedDpIds.length === 0) {
        isNoAccess = true;
      }
    }

    const authUserPayload = {
      id: auth.userId,
      name: auth.userName,
      email: auth.userEmail || '',
      role_name: auth.roleName,
      is_super_admin: auth.isSuperAdmin,
      no_dp_assigned: isNoAccess,
    };

    if (isNoAccess) {
      return NextResponse.json(
        {
          ok: true,
          auth_user: authUserPayload,
          today_dhaka: todayDhaka,
          date_range: { startDate, endDate },
          settings: {
            verified_alert_threshold: 1,
            type_rules: {},
            manifest_overrides: {},
          },
          effective_type_rules: {},
          overall: {
            gdt_target: 0,
            gdt_delivered: 0,
            gdt_pending_delivery: 0,
            gdt_litigation: 0,
            gdt_verified: 0,
            gdt_total_pending: 0,
            verified_alert_manifests: 0,
            range_target: 0,
            prior_reduced: 0,
            distributed_in_range: 0,
            remaining_in_range: 0,
            manifest_count: 0,
            dp_count: 0,
          },
          by_type: [],
          by_dp: [],
          manifests: [],
          daily_report_entries: [],
          distribution_points: [],
          manifest_types: [],
          products: [],
          sites: [],
          lpg_monthly_by_dp: {},
        },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    let dpsQuery = supabase
      .from('distribution_points')
      .select('id, name, code, lpg_warehouse_id, nfi_warehouse_id, sort_order')
      .order('sort_order', { ascending: true })
      .order('name', { ascending: true });
    if (hasDpScope) dpsQuery = dpsQuery.in('id', scopedDpIds);

    let manifestsQuery = supabase
      .from('manifests')
      .select('*')
      .is('deleted_at', null)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: false });
    if (hasDpScope) manifestsQuery = manifestsQuery.in('distribution_point_id', scopedDpIds);

    const [
      { data: sites },
      { data: dps },
      { data: manifestTypes },
      { data: rawProducts },
      { data: manifests },
      { data: manifestItems },
      { data: settingsRow },
      { data: liveResults },
      v2StatusRes,
      { data: lpgTargets },
      { data: lpgBacklogs },
      distributions,
    ] = await Promise.all([
      supabase
        .from('gdt_sites')
        .select('id, site_name, site_code, sort_order')
        .order('sort_order', { ascending: true }),
      dpsQuery,
      supabase
        .from('manifest_types')
        .select('id, name, sort_order, is_active, default_report_category')
        .order('sort_order', { ascending: true }),
      supabase.from('products').select('*'),
      manifestsQuery,
      supabase
        .from('manifest_items')
        .select('id, manifest_id, product_id, qty_per_hh, target_qty, distributed_qty, sort_order')
        .order('sort_order', { ascending: true }),
      supabase.from('dp_dashboard_settings').select('*').eq('id', 1).maybeSingle(),
      supabase
        .from('gdt_live_results')
        .select('site_id, manifest_name, beneficiary_status, status_summary, created_at, updated_at')
        .order('updated_at', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(1000),
      supabase
        .from('gdt_v2_daily_store')
        .select('manifest_id, manifest_name, portal_site_id, beneficiary_status, updated_at, finalized_at')
        .not('beneficiary_status', 'is', null)
        .order('updated_at', { ascending: false })
        .limit(1000),
      supabase
        .from('lpg_refill_targets')
        .select('target_date, target_month, dp_id, target_quantity, final_target'),
      supabase.from('lpg_monthly_backlogs').select('target_month, dp_id, backlog_quantity'),
      fetchAllDistributionsUpTo(supabase, endDate, hasDpScope ? scopedDpIds : []),
    ]);

    const products = (rawProducts || [])
      .map((p: any) => ({
        id: p.id,
        name: p.name || 'Unknown Product',
        code: p.code || null,
        unit_type: p.unit_type || null,
        product_type: p.product_type || null,
        sort_order: getProductCatalogOrder(p),
      }))
      .sort((a, b) => {
        if (a.sort_order !== b.sort_order) {
          if (a.sort_order <= 0) return 1;
          if (b.sort_order <= 0) return -1;
          return a.sort_order - b.sort_order;
        }
        return a.name.localeCompare(b.name);
      });

    const settings: DashboardSettingsData = {
      verified_alert_threshold: Math.max(1, Number(settingsRow?.verified_alert_threshold) || 1),
      type_rules:
        settingsRow?.type_rules && typeof settingsRow.type_rules === 'object'
          ? settingsRow.type_rules
          : {},
      manifest_overrides:
        settingsRow?.manifest_overrides && typeof settingsRow.manifest_overrides === 'object'
          ? settingsRow.manifest_overrides
          : {},
      updated_by_name: settingsRow?.updated_by_name || null,
      updated_at: settingsRow?.updated_at || null,
    };

    const sitesById = new Map<string, { site_name: string; site_code: string }>();
    for (const s of sites || []) {
      sitesById.set(s.id, { site_name: s.site_name, site_code: s.site_code || '' });
    }

    const dpsById = new Map<string, any>();
    for (const d of dps || []) {
      dpsById.set(d.id, d);
    }

    const productsById = new Map<string, (typeof products)[number]>();
    for (const p of products) {
      productsById.set(p.id, p);
    }

    const manifestsById = new Map<string, any>();
    for (const m of manifests || []) {
      manifestsById.set(m.id, m);
    }

    const itemsByManifest = new Map<string, any[]>();
    for (const mi of manifestItems || []) {
      const list = itemsByManifest.get(mi.manifest_id) || [];
      list.push(mi);
      itemsByManifest.set(mi.manifest_id, list);
    }

    // Build latest GDT status lookup from legacy gdt_live_results
    const latestLiveStatusMap = new Map<string, ParsedGdtStatus>();
    for (const lr of liveResults || []) {
      const parsed = parseLiveBeneficiaryStatus(lr);
      if (!parsed) continue;
      const mKey = String(lr.manifest_name || '').trim().toLowerCase();
      if (!mKey) continue;
      const exactKey = `${lr.site_id || ''}::${mKey}`;
      if (!latestLiveStatusMap.has(exactKey)) {
        latestLiveStatusMap.set(exactKey, parsed);
      }
      const fallbackKey = `ANY::${mKey}`;
      if (!latestLiveStatusMap.has(fallbackKey)) {
        latestLiveStatusMap.set(fallbackKey, parsed);
      }
    }

    // Build latest GDT status lookup from new GDT V2 Daily Store
    const latestV2StatusByManifestId = new Map<string, ParsedGdtStatus>();
    const latestV2StatusByNormName = new Map<string, ParsedGdtStatus>();
    const v2StatusRows = v2StatusRes?.error ? [] : v2StatusRes?.data || [];
    for (const v2r of v2StatusRows) {
      const parsed = parseLiveBeneficiaryStatus(v2r);
      if (!parsed) continue;
      if (v2r.manifest_id) {
        const prev = latestV2StatusByManifestId.get(String(v2r.manifest_id)) || null;
        const winner = pickNewerGdtStatus(prev, parsed);
        if (winner) latestV2StatusByManifestId.set(String(v2r.manifest_id), winner);
      }
      const normName = normalizeManifestKey(v2r.manifest_name);
      if (normName) {
        const prev = latestV2StatusByNormName.get(normName) || null;
        const winner = pickNewerGdtStatus(prev, parsed);
        if (winner) latestV2StatusByNormName.set(normName, winner);
      }
    }

    const monthsInRange = getMonthsInRange(startDate, endDate);
    const validYmSet = new Set(monthsInRange.map((m) => m.ym));
    const validMonYearSet = new Set(monthsInRange.map((m) => m.monYear.toLowerCase()));

    const lpgMonthlyByDp: Record<
      string,
      { daily_sum: number; backlog_sum: number; total_target: number; months: string[] }
    > = {};

    for (const row of lpgTargets || []) {
      const dpId = String(row.dp_id || '').trim();
      if (!dpId) continue;
      const tDateYm = row.target_date ? String(row.target_date).slice(0, 7) : '';
      const tMonthLow = String(row.target_month || '').trim().toLowerCase();
      if (!validYmSet.has(tDateYm) && !validMonYearSet.has(tMonthLow) && !validYmSet.has(tMonthLow)) {
        continue;
      }
      if (!lpgMonthlyByDp[dpId]) {
        lpgMonthlyByDp[dpId] = {
          daily_sum: 0,
          backlog_sum: 0,
          total_target: 0,
          months: monthsInRange.map((m) => m.monYear),
        };
      }
      const qty = Math.max(0, Number(row.final_target ?? row.target_quantity ?? 0) || 0);
      lpgMonthlyByDp[dpId].daily_sum += qty;
    }

    for (const row of lpgBacklogs || []) {
      const dpId = String(row.dp_id || '').trim();
      if (!dpId) continue;
      const tMonthLow = String(row.target_month || '').trim().toLowerCase();
      if (!validMonYearSet.has(tMonthLow) && !validYmSet.has(tMonthLow)) continue;
      if (!lpgMonthlyByDp[dpId]) {
        lpgMonthlyByDp[dpId] = {
          daily_sum: 0,
          backlog_sum: 0,
          total_target: 0,
          months: monthsInRange.map((m) => m.monYear),
        };
      }
      lpgMonthlyByDp[dpId].backlog_sum += Math.max(0, Number(row.backlog_quantity) || 0);
    }

    for (const dpId of Object.keys(lpgMonthlyByDp)) {
      lpgMonthlyByDp[dpId].total_target =
        lpgMonthlyByDp[dpId].daily_sum + lpgMonthlyByDp[dpId].backlog_sum;
    }

    const effectiveTypeRules: Record<string, CountingRuleConfig> = {};
    for (const mt of manifestTypes || []) {
      const autoDef = buildAutoDefaultRule(mt.name, mt.default_report_category, 1);
      effectiveTypeRules[mt.name] = sanitizeRule(settings.type_rules[mt.name], autoDef);
    }

    const distEntriesByManifest = new Map<string, { distDate: string; rows: any[] }[]>();
    const dailyMatrixAcc = new Map<
      string,
      {
        dp_id: string;
        dp_name: string;
        distribution_date: string;
        product_id: string;
        product_name: string;
        product_code: string;
        product_sort_order: number;
        unit_type: string;
        stream: 'LPG' | 'NFI';
        manifest_id: string | null;
        manifest_title: string;
        quantity: number;
        total_hh: number;
      }
    >();

    for (const dist of distributions || []) {
      const distDate = String(dist.distribution_date || '').split('T')[0];
      const dpId = dist.distribution_point_id || 'UNASSIGNED';
      const dpName = dpsById.get(dpId)?.name || 'Unknown DP';
      const inSelectedRange = distDate >= startDate && distDate <= endDate;

      const byManInDist = new Map<string, any[]>();
      for (const item of dist.distribution_items || []) {
        if (item.manifest_id) {
          const list = byManInDist.get(item.manifest_id) || [];
          list.push(item);
          byManInDist.set(item.manifest_id, list);
        }

        if (inSelectedRange && item.product_id) {
          const qty = Math.max(0, Number(item.quantity) || 0);
          const hh = Math.max(0, Number(item.total_hh) || 0);
          if (qty <= 0 && hh <= 0) continue;

          const prod = productsById.get(item.product_id);
          const manObj = item.manifest_id ? manifestsById.get(item.manifest_id) : null;
          const joinedTitle = Array.isArray(item.manifests)
            ? item.manifests[0]?.title
            : item.manifests?.title;
          const manifestTitle = String(
            manObj?.title || joinedTitle || 'Unlinked Manifest'
          ).trim();

          const stream: 'LPG' | 'NFI' = manObj
            ? detectStream(manObj, sitesById)
            : String(prod?.product_type || prod?.name || '')
                .toLowerCase()
                .includes('lpg')
            ? 'LPG'
            : 'NFI';

          const mKey = `${dpId}::${distDate}::${item.product_id}::${item.manifest_id || manifestTitle}`;
          const existing = dailyMatrixAcc.get(mKey);
          if (existing) {
            existing.quantity += qty;
            existing.total_hh += hh;
          } else {
            dailyMatrixAcc.set(mKey, {
              dp_id: dpId,
              dp_name: dpName,
              distribution_date: distDate,
              product_id: item.product_id,
              product_name: prod?.name || 'Unknown Product',
              product_code: prod?.code || '',
              product_sort_order: prod?.sort_order || 0,
              unit_type: prod?.unit_type || 'pcs',
              stream,
              manifest_id: item.manifest_id || null,
              manifest_title: manifestTitle,
              quantity: qty,
              total_hh: hh,
            });
          }
        }
      }

      for (const [mId, rows] of byManInDist.entries()) {
        const list = distEntriesByManifest.get(mId) || [];
        list.push({ distDate, rows });
        distEntriesByManifest.set(mId, list);
      }
    }

    const daily_report_entries = Array.from(dailyMatrixAcc.values()).sort((a, b) => {
      const dateCmp = a.distribution_date.localeCompare(b.distribution_date);
      if (dateCmp !== 0) return dateCmp;
      if (a.product_sort_order !== b.product_sort_order) {
        if (a.product_sort_order <= 0) return 1;
        if (b.product_sort_order <= 0) return -1;
        return a.product_sort_order - b.product_sort_order;
      }
      return a.product_name.localeCompare(b.product_name);
    });

    const firstMonthStart = `${startDate.slice(0, 7)}-01`;

    const scopedManifests = (manifests || []).filter((m) => {
      const activeInRange = isManifestActiveInRange(m, startDate, endDate);
      if (includeInactive) return true;
      if (activeInRange) return true;
      const dEntries = distEntriesByManifest.get(m.id) || [];
      return dEntries.some((e) => e.distDate >= startDate && e.distDate <= endDate);
    });

    const prelimManifests = scopedManifests.map((m) => {
      const typeName = (m.manifest_type || 'Uncategorized').trim();
      const mappedItems = itemsByManifest.get(m.id) || [];
      const primaryProductId = mappedItems[0]?.product_id || null;
      const stream = detectStream(m, sitesById);

      const autoDef = buildAutoDefaultRule(
        typeName,
        m.report_category,
        mappedItems.length,
        m.title || ''
      );
      const typeRule = effectiveTypeRules[typeName]
        ? sanitizeRule(settings.type_rules[typeName], effectiveTypeRules[typeName])
        : sanitizeRule(settings.type_rules[typeName], autoDef);
      const hasManifestOverride = Boolean(settings.manifest_overrides[m.id]);
      const activeRule = hasManifestOverride
        ? sanitizeRule(settings.manifest_overrides[m.id], typeRule)
        : typeRule;

      const portalKey = `${m.portal_site_id || ''}::${String(
        m.portal_manifest_name || m.title || ''
      )
        .trim()
        .toLowerCase()}`;
      const anyKey = `ANY::${String(m.portal_manifest_name || m.title || '')
        .trim()
        .toLowerCase()}`;
      const legacyLiveStat =
        latestLiveStatusMap.get(portalKey) || latestLiveStatusMap.get(anyKey) || null;

      const v2Stat =
        latestV2StatusByManifestId.get(String(m.id)) ||
        latestV2StatusByNormName.get(normalizeManifestKey(m.portal_manifest_name)) ||
        latestV2StatusByNormName.get(normalizeManifestKey(m.title)) ||
        null;

      const bestSyncedStat = pickNewerGdtStatus(legacyLiveStat, v2Stat);

      let gdt_target = Math.max(0, Number(m.target_total) || 0);
      let gdt_delivered = Math.max(0, Number(m.delivered_count) || 0);
      let gdt_pending_delivery = Math.max(0, Number(m.pending_count) || 0);
      let gdt_litigation = Math.max(0, Number(m.litigation_count) || 0);
      let gdt_verified = Math.max(0, Number(m.verified_count) || 0);
      let last_gdt_synced_at: string | null = m.last_status_synced_at || null;

      if (bestSyncedStat) {
        const masterTime = m.last_status_synced_at
          ? new Date(m.last_status_synced_at).getTime()
          : 0;
        const syncedTime = bestSyncedStat.fetched_at
          ? new Date(bestSyncedStat.fetched_at).getTime()
          : 0;

        if (
          syncedTime >= masterTime ||
          (gdt_target === 0 && bestSyncedStat.total > 0) ||
          (gdt_verified === 0 && bestSyncedStat.verified > 0)
        ) {
          gdt_delivered = bestSyncedStat.delivered;
          gdt_pending_delivery = bestSyncedStat.pending_delivery;
          gdt_litigation = bestSyncedStat.litigation;
          gdt_verified = bestSyncedStat.verified;
          if (bestSyncedStat.total > 0) gdt_target = bestSyncedStat.total;
          last_gdt_synced_at = bestSyncedStat.fetched_at || last_gdt_synced_at;
        }
      }

      const gdt_total_pending = gdt_pending_delivery + gdt_litigation + gdt_verified;

      const dEntries = distEntriesByManifest.get(m.id) || [];
      let distributed_in_range = 0;
      let distributed_prior_all = 0;
      let distributed_prior_in_month = 0;

      for (const entry of dEntries) {
        const counted = evaluateDistributionForManifest(entry.rows, activeRule, primaryProductId);
        if (entry.distDate >= startDate && entry.distDate <= endDate) {
          distributed_in_range += counted;
        } else if (entry.distDate < startDate) {
          distributed_prior_all += counted;
          if (entry.distDate >= firstMonthStart) {
            distributed_prior_in_month += counted;
          }
        }
      }

      return {
        manifest: m,
        dp_id: m.distribution_point_id || 'UNASSIGNED',
        dp_name: m.distribution_point_id
          ? dpsById.get(m.distribution_point_id)?.name || 'Unknown DP'
          : 'Unassigned DP',
        dp_code: m.distribution_point_id
          ? dpsById.get(m.distribution_point_id)?.code || null
          : null,
        stream,
        type_name: typeName,
        active_in_range: isManifestActiveInRange(m, startDate, endDate),
        rule: activeRule,
        has_manifest_override: hasManifestOverride,
        mapped_products: mappedItems.map((mi) => ({
          product_id: mi.product_id,
          name: productsById.get(mi.product_id)?.name || 'Unknown Product',
          unit_type: productsById.get(mi.product_id)?.unit_type || 'pcs',
        })),
        gdt_target,
        gdt_delivered,
        gdt_pending_delivery,
        gdt_litigation,
        gdt_verified,
        gdt_total_pending,
        verified_alert: gdt_verified >= settings.verified_alert_threshold,
        last_gdt_synced_at,
        distributed_in_range,
        distributed_prior_all,
        distributed_prior_in_month,
      };
    });

    const lpgDbManifestsByDp = new Map<string, typeof prelimManifests>();
    for (const pm of prelimManifests) {
      if (pm.rule.target_source === 'lpg_monthly_db' && pm.dp_id !== 'UNASSIGNED') {
        const list = lpgDbManifestsByDp.get(pm.dp_id) || [];
        list.push(pm);
        lpgDbManifestsByDp.set(pm.dp_id, list);
      }
    }

    const primaryLpgManifestIdByDp = new Map<string, string>();
    const dpLpgCombinedStats = new Map<
      string,
      {
        monthly_target: number;
        prior_in_month: number;
        distributed_in_range: number;
        range_target: number;
        remaining_in_range: number;
        count: number;
      }
    >();

    for (const [dpId, list] of lpgDbManifestsByDp.entries()) {
      const lpgMonthly = lpgMonthlyByDp[dpId];
      if (!lpgMonthly || lpgMonthly.total_target <= 0) continue;

      const sorted = [...list].sort((a, b) => {
        const aIsRc = /\brc\b|_rc\b/i.test(a.manifest.title || '') ? 1 : 0;
        const bIsRc = /\brc\b|_rc\b/i.test(b.manifest.title || '') ? 1 : 0;
        if (aIsRc !== bIsRc) return aIsRc - bIsRc;
        return (Number(a.manifest.sort_order) || 999) - (Number(b.manifest.sort_order) || 999);
      });
      primaryLpgManifestIdByDp.set(dpId, sorted[0].manifest.id);

      const totalPriorInMonth = list.reduce((s, x) => s + x.distributed_prior_in_month, 0);
      const totalDistInRange = list.reduce((s, x) => s + x.distributed_in_range, 0);
      const anyNoCarry = sorted[0].rule.carry_over_mode === 'none';
      const priorToSubtract = anyNoCarry ? 0 : totalPriorInMonth;
      const rangeTarget = Math.max(0, lpgMonthly.total_target - priorToSubtract);
      const remaining = Math.max(0, rangeTarget - totalDistInRange);

      dpLpgCombinedStats.set(dpId, {
        monthly_target: lpgMonthly.total_target,
        prior_in_month: priorToSubtract,
        distributed_in_range: totalDistInRange,
        range_target: rangeTarget,
        remaining_in_range: remaining,
        count: list.length,
      });
    }

    const manifestRows = prelimManifests.map((pm) => {
      let base_target = pm.gdt_target;
      let prior_reduced = 0;
      let range_target = 0;
      let remaining_in_range = 0;
      let target_source_used:
        | 'gdt_manifest'
        | 'lpg_monthly_db'
        | 'lpg_monthly_shared_secondary'
        | 'gdt_fallback' = 'gdt_manifest';
      let dp_shared_lpg_info: {
        monthly_target: number;
        combined_distributed: number;
        combined_remaining: number;
        manifest_count: number;
      } | null = null;

      if (pm.rule.target_source === 'lpg_monthly_db') {
        const dpCombined = dpLpgCombinedStats.get(pm.dp_id);
        if (dpCombined) {
          const isPrimary = primaryLpgManifestIdByDp.get(pm.dp_id) === pm.manifest.id;
          if (isPrimary) {
            target_source_used = 'lpg_monthly_db';
            base_target = dpCombined.monthly_target;
            prior_reduced = dpCombined.prior_in_month;
            range_target = dpCombined.range_target;
            remaining_in_range = dpCombined.remaining_in_range;
            if (dpCombined.count > 1) {
              dp_shared_lpg_info = {
                monthly_target: dpCombined.monthly_target,
                combined_distributed: dpCombined.distributed_in_range,
                combined_remaining: dpCombined.remaining_in_range,
                manifest_count: dpCombined.count,
              };
            }
          } else {
            target_source_used = 'lpg_monthly_shared_secondary';
            base_target = 0;
            prior_reduced = 0;
            range_target = 0;
            remaining_in_range = 0;
            dp_shared_lpg_info = {
              monthly_target: dpCombined.monthly_target,
              combined_distributed: dpCombined.distributed_in_range,
              combined_remaining: dpCombined.remaining_in_range,
              manifest_count: dpCombined.count,
            };
          }
        } else {
          target_source_used = 'gdt_fallback';
          base_target = pm.gdt_target;
          prior_reduced =
            pm.rule.carry_over_mode === 'reduce_prior'
              ? pm.distributed_prior_all
              : pm.rule.carry_over_mode === 'monthly_reset'
              ? pm.distributed_prior_in_month
              : 0;
          range_target = Math.max(0, base_target - prior_reduced);
          remaining_in_range = Math.max(0, range_target - pm.distributed_in_range);
        }
      } else {
        target_source_used = 'gdt_manifest';
        base_target = pm.gdt_target;
        prior_reduced =
          pm.rule.carry_over_mode === 'reduce_prior'
            ? pm.distributed_prior_all
            : pm.rule.carry_over_mode === 'monthly_reset'
            ? pm.distributed_prior_in_month
            : 0;
        range_target = Math.max(0, base_target - prior_reduced);
        remaining_in_range = Math.max(0, range_target - pm.distributed_in_range);
      }

      const gdt_progress_pct =
        pm.gdt_target > 0
          ? Math.min(100, Math.round((pm.gdt_delivered / pm.gdt_target) * 1000) / 10)
          : 0;
      const dist_progress_pct =
        dp_shared_lpg_info && target_source_used === 'lpg_monthly_db'
          ? range_target > 0
            ? Math.min(
                100,
                Math.round((dp_shared_lpg_info.combined_distributed / range_target) * 1000) / 10
              )
            : 0
          : range_target > 0
          ? Math.min(100, Math.round((pm.distributed_in_range / range_target) * 1000) / 10)
          : 0;

      return {
        id: pm.manifest.id,
        title: pm.manifest.title,
        manifest_code: pm.manifest.manifest_code || null,
        dp_id: pm.dp_id,
        dp_name: pm.dp_name,
        dp_code: pm.dp_code,
        stream: pm.stream,
        type_name: pm.type_name,
        valid_from: pm.manifest.valid_from || null,
        valid_to: pm.manifest.valid_to || null,
        active_in_range: pm.active_in_range,
        portal_linked: Boolean(pm.manifest.portal_site_id && pm.manifest.portal_manifest_name),
        mapped_products: pm.mapped_products,
        rule: pm.rule,
        has_manifest_override: pm.has_manifest_override,
        target_source_used,
        dp_shared_lpg_info,
        gdt_target: pm.gdt_target,
        gdt_delivered: pm.gdt_delivered,
        gdt_pending_delivery: pm.gdt_pending_delivery,
        gdt_litigation: pm.gdt_litigation,
        gdt_verified: pm.gdt_verified,
        gdt_total_pending: pm.gdt_total_pending,
        gdt_progress_pct,
        verified_alert: pm.verified_alert,
        last_gdt_synced_at: pm.last_gdt_synced_at,
        base_target,
        prior_reduced,
        range_target,
        distributed_in_range: pm.distributed_in_range,
        remaining_in_range,
        dist_progress_pct,
      };
    });

    const buildSummaryBucket = (rows: typeof manifestRows) => {
      const gdt_target = rows.reduce((s, r) => s + r.gdt_target, 0);
      const gdt_delivered = rows.reduce((s, r) => s + r.gdt_delivered, 0);
      const gdt_pending_delivery = rows.reduce((s, r) => s + r.gdt_pending_delivery, 0);
      const gdt_litigation = rows.reduce((s, r) => s + r.gdt_litigation, 0);
      const gdt_verified = rows.reduce((s, r) => s + r.gdt_verified, 0);
      const gdt_total_pending = gdt_pending_delivery + gdt_litigation + gdt_verified;
      const verified_alert_manifests = rows.filter((r) => r.verified_alert).length;

      const range_target = rows.reduce((s, r) => s + r.range_target, 0);
      const prior_reduced = rows.reduce((s, r) => s + r.prior_reduced, 0);
      const distributed_in_range = rows.reduce((s, r) => s + r.distributed_in_range, 0);
      const remaining_in_range = Math.max(0, range_target - distributed_in_range);

      const gdt_progress_pct =
        gdt_target > 0 ? Math.min(100, Math.round((gdt_delivered / gdt_target) * 1000) / 10) : 0;
      const dist_progress_pct =
        range_target > 0
          ? Math.min(100, Math.round((distributed_in_range / range_target) * 1000) / 10)
          : 0;

      return {
        gdt_target,
        gdt_delivered,
        gdt_pending_delivery,
        gdt_litigation,
        gdt_verified,
        gdt_total_pending,
        verified_alert_manifests,
        range_target,
        prior_reduced,
        distributed_in_range,
        remaining_in_range,
        gdt_progress_pct,
        dist_progress_pct,
        manifest_count: rows.length,
        dp_count: new Set(rows.map((r) => r.dp_id).filter((id) => id !== 'UNASSIGNED')).size,
      };
    };

    const overall = buildSummaryBucket(manifestRows);

    const rowsByType = new Map<string, typeof manifestRows>();
    for (const r of manifestRows) {
      const list = rowsByType.get(r.type_name) || [];
      list.push(r);
      rowsByType.set(r.type_name, list);
    }

    const typeOrderMap = new Map<string, number>();
    (manifestTypes || []).forEach((mt, idx) => typeOrderMap.set(mt.name, idx));

    const by_type = Array.from(rowsByType.entries())
      .sort(([a], [b]) => (typeOrderMap.get(a) ?? 999) - (typeOrderMap.get(b) ?? 999))
      .map(([type_name, rows]) => {
        const dpSubMap = new Map<string, typeof manifestRows>();
        for (const r of rows) {
          const list = dpSubMap.get(r.dp_id) || [];
          list.push(r);
          dpSubMap.set(r.dp_id, list);
        }

        const dp_breakdown = Array.from(dpSubMap.entries())
          .map(([dp_id, dpRows]) => ({
            dp_id,
            dp_name: dpRows[0]?.dp_name || 'Unknown DP',
            dp_code: dpRows[0]?.dp_code || null,
            ...buildSummaryBucket(dpRows),
          }))
          .sort((a, b) => a.dp_name.localeCompare(b.dp_name));

        const streams = Array.from(new Set(rows.map((r) => r.stream)));
        return {
          type_name,
          stream_label: streams.length === 2 ? 'LPG & NFI' : streams[0] || 'NFI',
          rule: effectiveTypeRules[type_name] || rows[0]?.rule,
          ...buildSummaryBucket(rows),
          dp_breakdown,
        };
      });

    const rowsByDp = new Map<string, typeof manifestRows>();
    for (const r of manifestRows) {
      const list = rowsByDp.get(r.dp_id) || [];
      list.push(r);
      rowsByDp.set(r.dp_id, list);
    }

    const dpOrderMap = new Map<string, number>();
    (dps || []).forEach((d, idx) => dpOrderMap.set(d.id, idx));

    const by_dp = Array.from(rowsByDp.entries())
      .sort(([a], [b]) => (dpOrderMap.get(a) ?? 999) - (dpOrderMap.get(b) ?? 999))
      .map(([dp_id, rows]) => {
        const typesInDp = Array.from(new Set(rows.map((r) => r.type_name)));
        return {
          dp_id,
          dp_name: rows[0]?.dp_name || 'Unknown DP',
          dp_code: rows[0]?.dp_code || null,
          types: typesInDp,
          lpg_monthly_info: lpgMonthlyByDp[dp_id] || null,
          ...buildSummaryBucket(rows),
        };
      });

    return NextResponse.json(
      {
        ok: true,
        auth_user: authUserPayload,
        today_dhaka: todayDhaka,
        date_range: { startDate, endDate, months: monthsInRange.map((m) => m.monYear) },
        settings,
        effective_type_rules: effectiveTypeRules,
        overall,
        by_type,
        by_dp,
        manifests: manifestRows,
        daily_report_entries,
        distribution_points: dps || [],
        manifest_types: manifestTypes || [],
        products,
        sites: sites || [],
        lpg_monthly_by_dp: lpgMonthlyByDp,
      },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to compute dashboard metrics.' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await resolveWarehouseAuth(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json(
        { error: 'Authentication required. Please sign in again.' },
        { status: 401 }
      );
    }
    if (!auth.isSuperAdmin) {
      return NextResponse.json(
        { error: 'Only Admin / Super Admin accounts can modify global dashboard settings.' },
        { status: 403 }
      );
    }

    const body = await req.json();
    const { action, payload } = body || {};

    if (action !== 'save_settings') {
      return NextResponse.json({ error: 'Unknown dashboard action.' }, { status: 400 });
    }

    const supabase = getGdtAdminSupabase();
    const verifiedThreshold = Math.max(
      1,
      Math.min(10000, parseInt(String(payload?.verified_alert_threshold ?? 1), 10) || 1)
    );
    const typeRules =
      payload?.type_rules && typeof payload.type_rules === 'object' ? payload.type_rules : {};
    const manifestOverrides =
      payload?.manifest_overrides && typeof payload.manifest_overrides === 'object'
        ? payload.manifest_overrides
        : {};
    const updatedByName = auth.userName || 'Admin';

    const { error } = await supabase.from('dp_dashboard_settings').upsert(
      {
        id: 1,
        verified_alert_threshold: verifiedThreshold,
        type_rules: typeRules,
        manifest_overrides: manifestOverrides,
        updated_by_name: updatedByName,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' }
    );

    if (error) throw error;

    return NextResponse.json(
      {
        ok: true,
        message: 'Global dashboard counting & target settings saved successfully!',
      },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to save dashboard settings.' },
      { status: 500 }
    );
  }
}