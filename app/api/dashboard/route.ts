import { NextRequest, NextResponse } from 'next/server';
import { getGdtAdminSupabase } from '@/lib/gdtServer';
import { verifyGlobalMasterPassword } from '@/lib/masterPassword';
import { getTodayGmt6, resolveWarehouseAuth } from '@/lib/warehouseServer';

export const maxDuration = 60;

export type BuiltinCardId =
  | 'alert_center'
  | 'quick_counters'
  | 'distribution_tracker'
  | 'manifest_progress'
  | 'task_manager';

export type CustomVisualKind =
  | 'kpi_card'
  | 'formula_kpi'
  | 'db_query_kpi'
  | 'multi_kpi_strip'
  | 'comparison_card'
  | 'gauge_ring'
  | 'semi_gauge'
  | 'progress_bar'
  | 'bullet_chart'
  | 'funnel_chart'
  | 'bar_chart'
  | 'column_chart'
  | 'stacked_bar'
  | 'donut_chart'
  | 'pie_chart'
  | 'area_sparkline'
  | 'line_trend'
  | 'waterfall_chart'
  | 'leaderboard_list'
  | 'heatmap_grid'
  | 'treemap_tiles'
  | 'mini_table'
  | 'info_badge'
  | 'poster_banner'
  | 'row_divider'
  // Legacy aliases
  | 'kpi_cube'
  | 'progress_cube'
  | 'poster_cube';

export interface FunnelStageDef {
  label: string;
  sourceType: 'builtin_metric' | 'manual';
  metricKey?: string;
  manualValue?: number;
  color?: string;
}

export interface BarSeriesDef {
  label: string;
  metricKey: string;
  color?: string;
}

export interface CustomDashboardCard {
  id: string;
  kind: CustomVisualKind;
  title: string;
  subtitle: string;
  badgeText?: string;
  visibleToRoles: string[];
  enabled: boolean;
  sortOrder: number;
  width: '1' | '2' | '3'; // legacy fallback
  colSpan?: number; // dynamic column span (1..gridColumns)
  rowHeight?: 'compact' | 'normal' | 'tall';
  gradientPreset: string;
  borderEffect: 'none' | 'glow' | 'flash' | 'pulse';
  ctaLabel?: string;
  ctaHref?: string;
  sourceType?: 'builtin_metric' | 'formula' | 'table_metric' | 'manual';
  metricKey?: string;
  formulaExpression?: string;
  manualValue?: string;
  unitSuffix?: string;
  tableName?: string;
  tableAgg?: 'count' | 'sum';
  tableColumn?: string;
  filterColumn?: string;
  filterOp?: 'eq' | 'contains' | 'gt';
  filterValue?: string;
  targetSourceType?: 'builtin_metric' | 'manual';
  targetMetricKey?: string;
  targetManualValue?: number;
  funnelStages?: FunnelStageDef[];
  barDataMode?: 'custom_cubes' | 'dp_pending_days' | 'dp_lpg_progress' | 'manifest_type_progress';
  barSeries?: BarSeriesDef[];
  infoFields?: ('clock' | 'date' | 'user_name' | 'user_role' | 'assigned_dps' | 'holiday_status')[];
  tablePreset?: 'dp_summary' | 'manifest_summary' | 'pending_summary';
}

export interface BuiltinModuleSettings {
  headerGradient?: string;
  subtitle?: string;
  // Alert Center
  defaultExpanded?: boolean;
  showReportAlerts?: boolean;
  showTaskAlerts?: boolean;
  showStockAlerts?: boolean;
  // Quick Counters
  counterCols?: number; // 2..5
  showLpgCounter?: boolean;
  showNfiCounter?: boolean;
  showStockCounter?: boolean;
  showPendingCounter?: boolean;
  showTaskCounter?: boolean;
  // Distribution Tracker
  defaultTrackerFilter?: 'all' | 'pending' | 'submitted';
  layoutDensity?: 'compact_2line' | 'ultra_1line' | 'split_boxes';
  rowPadding?: 'tight' | 'normal' | 'relaxed';
  showLast5?: boolean;
  showHolidaysBadge?: boolean;
  rowTheme?: 'vibrant' | 'striped' | 'minimal';
  // Manifest Progress
  defaultStreamFilter?: 'ALL' | 'LPG' | 'NFI';
  enableProductDrilldown?: boolean;
  productGridCols?: number; // 2..6
  autoExpandDp?: boolean;
  // Task Manager
  defaultPageSize?: number;
  defaultTaskFilter?:
    | 'all'
    | 'active'
    | 'urgent'
    | 'pending'
    | 'in_progress'
    | 'solved'
    | 'cancelled';
  allowAllUsersCreateTask?: boolean;
  showManualGroups?: boolean;
}

export interface DashboardConfig {
  heroTitle: string;
  heroSubtitle: string;
  heroGradient: string;
  gridColumns: number; // 2, 3, 4, or 6 columns on desktop
  weeklyOffDays: number[];
  trackerLookbackDays: number;
  cards: {
    id: BuiltinCardId;
    title: string;
    enabled: boolean;
    visibleToRoles: string[];
    sortOrder: number;
    width?: '1' | '2' | '3';
    colSpan?: number;
    rowHeight?: 'compact' | 'normal' | 'tall';
    settings?: BuiltinModuleSettings;
  }[];
  customCards: CustomDashboardCard[];
}

export const DEFAULT_DASHBOARD_CONFIG: DashboardConfig = {
  heroTitle: 'Operations Command Dashboard',
  heroSubtitle:
    'Monthly DP submission tracking, holiday-aware alerts, manifest & product progress & team tasks (GMT+6)',
  heroGradient: 'from-slate-950 via-indigo-950 to-slate-900',
  gridColumns: 3,
  weeklyOffDays: [],
  trackerLookbackDays: 14,
  cards: [
    {
      id: 'alert_center',
      title: 'Live Alerts & Notifications',
      enabled: true,
      visibleToRoles: ['ALL'],
      sortOrder: 1,
      width: '3',
      colSpan: 3,
      settings: {
        headerGradient: 'from-slate-950 via-rose-950 to-slate-900',
        defaultExpanded: false,
        showReportAlerts: true,
        showTaskAlerts: true,
        showStockAlerts: true,
      },
    },
    {
      id: 'quick_counters',
      title: 'Operational Quick Counters',
      enabled: true,
      visibleToRoles: ['ALL'],
      sortOrder: 2,
      width: '3',
      colSpan: 3,
      settings: {
        counterCols: 5,
        showLpgCounter: true,
        showNfiCounter: true,
        showStockCounter: true,
        showPendingCounter: true,
        showTaskCounter: true,
      },
    },
    {
      id: 'distribution_tracker',
      title: 'Distribution Report Tracker (Last 5 & Pending Days)',
      enabled: true,
      visibleToRoles: ['ALL'],
      sortOrder: 3,
      width: '3',
      colSpan: 3,
      settings: {
        headerGradient: 'from-slate-950 via-indigo-950 to-blue-950',
        defaultTrackerFilter: 'all',
        layoutDensity: 'compact_2line',
        rowPadding: 'tight',
        showLast5: true,
        showHolidaysBadge: true,
        rowTheme: 'vibrant',
      },
    },
    {
      id: 'manifest_progress',
      title: 'Manifest Type Progress & DP Breakdown',
      enabled: true,
      visibleToRoles: ['ALL'],
      sortOrder: 4,
      width: '3',
      colSpan: 3,
      settings: {
        headerGradient: 'from-slate-950 via-emerald-950 to-teal-950',
        defaultStreamFilter: 'ALL',
        enableProductDrilldown: true,
        productGridCols: 4,
        autoExpandDp: false,
      },
    },
    {
      id: 'task_manager',
      title: 'Interactive Task Management',
      enabled: true,
      visibleToRoles: ['ALL'],
      sortOrder: 5,
      width: '3',
      colSpan: 3,
      settings: {
        headerGradient: 'from-slate-950 via-violet-950 to-indigo-950',
        defaultPageSize: 5,
        defaultTaskFilter: 'active',
        allowAllUsersCreateTask: true,
        showManualGroups: true,
      },
    },
  ],
  customCards: [],
};

const ALLOWED_METRIC_TABLES = new Set([
  'distributions',
  'distribution_items',
  'manifests',
  'manifest_items',
  'inventory',
  'inventory_transactions',
  'stock_transfers',
  'products',
  'distribution_points',
  'warehouses',
  'dashboard_tasks',
  'lpg_refill_targets',
  'lpg_monthly_backlogs',
]);

const MONTHS_SHORT_TITLE = [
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
const MONTHS_SHORT_LOWER = MONTHS_SHORT_TITLE.map((m) => m.toLowerCase());

function normalizeIsoDate(raw: any): string {
  if (!raw) return '';
  const str = String(raw).trim();
  const m = str.match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : '';
}

function toGmt6DateKey(raw: any): string {
  if (!raw) return '';
  const str = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  const dt = new Date(str);
  if (isNaN(dt.getTime())) return normalizeIsoDate(str);
  const shifted = new Date(dt.getTime() + 6 * 60 * 60 * 1000);
  return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(
    2,
    '0'
  )}-${String(shifted.getUTCDate()).padStart(2, '0')}`;
}

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(
    dt.getUTCDate()
  ).padStart(2, '0')}`;
}

function getMonthBounds(ym: string): { start: string; end: string; label: string } {
  const [yStr, mStr] = (ym || '').split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  if (!year || !month || month < 1 || month > 12) {
    return { start: '', end: '', label: ym };
  }
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const mm = String(month).padStart(2, '0');
  return {
    start: `${year}-${mm}-01`,
    end: `${year}-${mm}-${String(lastDay).padStart(2, '0')}`,
    label: `${MONTHS_SHORT_TITLE[month - 1]} ${year}`,
  };
}

function listSpannedMonths(startIso: string, endIso: string): string[] {
  const [sy, sm] = startIso.split('-').map(Number);
  const [ey, em] = endIso.split('-').map(Number);
  if (!sy || !sm || !ey || !em) return [];
  const out: string[] = [];
  let y = sy;
  let m = sm;
  let guard = 0;
  while ((y < ey || (y === ey && m <= em)) && guard < 24) {
    out.push(`${y}-${String(m).padStart(2, '0')}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
    guard += 1;
  }
  return out;
}

function buildDescendingDateList(startIso: string, endIso: string, maxDays = 93): string[] {
  if (!startIso || !endIso || startIso > endIso) return [];
  const out: string[] = [];
  let cur = endIso;
  let guard = 0;
  while (cur >= startIso && guard < maxDays) {
    out.push(cur);
    cur = shiftIsoDate(cur, -1);
    guard += 1;
  }
  return out;
}

function getDayOfWeekUtc(isoDate: string): number {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return -1;
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

function isRoleAllowed(
  allowedRoles: string[] | undefined,
  userRoleName: string,
  isSuperAdmin: boolean
): boolean {
  if (isSuperAdmin) return true;
  if (!Array.isArray(allowedRoles) || allowedRoles.length === 0) return true;
  const lowUser = String(userRoleName || '').trim().toLowerCase();
  return allowedRoles.some((r) => {
    const clean = String(r || '').trim().toLowerCase();
    return clean === 'all' || clean === lowUser;
  });
}

function isSuperAdminRoleLabel(roleName: string): boolean {
  const low = String(roleName || '')
    .trim()
    .toLowerCase()
    .replace(/[_-]+/g, ' ');
  return low === 'super admin' || low === 'superadmin' || low.includes('super admin');
}

function isManifestActiveInPeriod(m: any, periodStart: string, periodEnd: string): boolean {
  if (m.deleted_at) return false;
  if (m.status_override === 'force_active') return true;
  if (m.status_override === 'force_inactive') return false;
  const st = String(m.status || '').trim().toLowerCase();
  if (st === 'hold' || st === 'inactive') return false;
  const vf = normalizeIsoDate(m.valid_from);
  const vt = normalizeIsoDate(m.valid_to);
  if (vf && vt) return vf <= periodEnd && vt >= periodStart;
  if (vt) return vt >= periodStart;
  if (vf) return vf <= periodEnd;
  return Boolean(m.is_active ?? st === 'active');
}

function detectManifestStream(m: any): 'LPG' | 'NFI' {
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

function isLpgRefillType(typeName: string): boolean {
  const low = String(typeName || '').trim().toLowerCase();
  return low.includes('lpg') && low.includes('refill');
}

function rowMatchesMonth(row: any, ym: string): boolean {
  const [yrStr, moStr] = ym.split('-');
  const yrNum = Number(yrStr);
  const moNum = Number(moStr);
  const moShort = MONTHS_SHORT_LOWER[moNum - 1] || '';

  if (row.year !== undefined && row.month !== undefined && /^\d+$/.test(String(row.month))) {
    return Number(row.year) === yrNum && Number(row.month) === moNum;
  }

  const candidates = [
    row.target_month,
    row.month_key,
    row.month_year,
    row.backlog_month,
    row.for_month,
    row.month_str,
    row.month,
    row.target_date,
    row.date,
  ]
    .map((v) => String(v ?? '').trim())
    .filter(Boolean);

  if (candidates.length === 0) return true;

  return candidates.some((c) => {
    const low = c.toLowerCase();
    if (low.startsWith(ym)) return true;
    if (low === `${moStr}-${yrStr}` || low === `${moStr}/${yrStr}`) return true;
    if (low === `${yrStr}/${moStr}`) return true;
    if (moShort && low.includes(moShort) && low.includes(yrStr)) return true;
    if (/^\d{1,2}$/.test(low) && Number(low) === moNum) return true;
    return false;
  });
}

function extractBacklogNumericValue(row: any): number {
  const keys = [
    'backlog_quantity',
    'backlog_qty',
    'backlog_hh',
    'backlog_count',
    'total_backlog',
    'remaining_backlog',
    'carried_forward',
    'backlog_target',
    'backlog',
    'quantity',
    'qty',
    'amount',
    'value',
  ];
  for (const k of keys) {
    if (row[k] !== undefined && row[k] !== null && row[k] !== '') {
      const n = Number(row[k]);
      if (Number.isFinite(n)) return n;
    }
  }
  return 0;
}

function evaluateSafeFormula(expr: string, metrics: Record<string, number>): number {
  const substituted = String(expr || '').replace(/\[([a-zA-Z0-9_]+)\]/g, (_, key) => {
    const v = Number(metrics[key]);
    return Number.isFinite(v) ? String(v) : '0';
  });

  const tokens = substituted.match(/(\d+\.?\d*|\.\d+|[+\-*/()])/g);
  if (!tokens || tokens.length === 0) return 0;

  let pos = 0;

  const parseExpression = (): number => {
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
      const val = parseExpression();
      if (tokens[pos] === ')') pos++;
      return val;
    }
    const raw = tokens[pos++];
    const num = Number(raw);
    return Number.isFinite(num) ? num : 0;
  };

  try {
    const out = parseExpression();
    return Number.isFinite(out) ? Math.round(out * 100) / 100 : 0;
  } catch {
    return 0;
  }
}

async function computeTableMetric(
  supabase: ReturnType<typeof getGdtAdminSupabase>,
  card: CustomDashboardCard
): Promise<number> {
  const tableName = String(card.tableName || '').trim();
  if (!ALLOWED_METRIC_TABLES.has(tableName)) return 0;

  const agg = card.tableAgg === 'sum' ? 'sum' : 'count';
  const sumCol = String(card.tableColumn || '').trim();
  const filterCol = String(card.filterColumn || '').trim();
  const filterOp = card.filterOp || 'eq';
  const filterVal = String(card.filterValue ?? '').trim();

  const selectCols =
    agg === 'sum' && sumCol ? `${sumCol}${filterCol ? `, ${filterCol}` : ''}` : filterCol || 'id';

  let q = supabase.from(tableName).select(selectCols).limit(10000);
  if (tableName === 'manifests') {
    q = q.is('deleted_at', null);
  }
  if (filterCol && filterVal) {
    if (filterOp === 'eq') q = q.eq(filterCol, filterVal);
    else if (filterOp === 'contains') q = q.ilike(filterCol, `%${filterVal}%`);
    else if (filterOp === 'gt') q = q.gt(filterCol, Number(filterVal) || 0);
  }

  const { data, error } = await q;
  if (error || !data) return 0;

  if (agg === 'count') return data.length;
  if (!sumCol) return 0;
  return data.reduce((acc: number, row: any) => acc + (Number(row[sumCol]) || 0), 0);
}

// Accurate DB Users & Roles Loader (Reads real role/designation, separates Super Admin from Task Lists)
async function loadDirectoryUsersAndRoles(supabase: ReturnType<typeof getGdtAdminSupabase>) {
  const safeSelect = async (table: string): Promise<any[]> => {
    try {
      const { data, error } = await supabase.from(table).select('*').limit(1000);
      if (error || !data) return [];
      return data;
    } catch {
      return [];
    }
  };

  const [rolesRows, profilesRows, usersRows, userRolesRows, authListRes] = await Promise.all([
    safeSelect('roles'),
    safeSelect('profiles'),
    safeSelect('users'),
    safeSelect('user_roles'),
    supabase.auth.admin
      .listUsers({ page: 1, perPage: 500 })
      .then((r) => r.data?.users || [])
      .catch(() => [] as any[]),
  ]);

  const roleNameById = new Map<string, string>();
  const allRoleSet = new Set<string>();

  for (const r of rolesRows) {
    const rName = String(r.name || r.role_name || r.title || '').trim();
    if (r.id && rName) roleNameById.set(String(r.id), rName);
    if (rName) allRoleSet.add(rName);
  }

  // Collect ALL roles from user_roles junction table without overwriting
  const rolesFromJunctionByUserId = new Map<string, string[]>();
  for (const ur of userRolesRows) {
    const uid = String(ur.user_id || ur.profile_id || '').trim();
    const rName =
      String(ur.role_name || ur.role || '').trim() ||
      (ur.role_id ? roleNameById.get(String(ur.role_id)) || '' : '');
    if (uid && rName) {
      const arr = rolesFromJunctionByUserId.get(uid) || [];
      if (!arr.some((x) => x.toLowerCase() === rName.toLowerCase())) arr.push(rName);
      rolesFromJunctionByUserId.set(uid, arr);
      allRoleSet.add(rName);
    }
  }

  const mergedById = new Map<
    string,
    {
      id: string;
      name: string;
      email: string;
      role_name: string;
      all_roles: string[];
      designation: string;
      is_super_admin: boolean;
    }
  >();

  // 1. Seed from Supabase Auth
  for (const au of authListRes || []) {
    const id = String(au.id || '').trim();
    if (!id) continue;
    const email = String(au.email || '').trim();
    const meta = au.user_metadata || {};
    const appMeta = au.app_metadata || {};
    const name = String(
      meta.full_name || meta.name || meta.username || (email ? email.split('@')[0] : 'User')
    ).trim();
    const metaRole = String(meta.role_name || meta.role || appMeta.role || '').trim();
    const jRoles = rolesFromJunctionByUserId.get(id) || [];
    const combinedRoles = Array.from(new Set([metaRole, ...jRoles].filter(Boolean)));
    mergedById.set(id, {
      id,
      name,
      email,
      role_name: metaRole || jRoles[0] || '',
      all_roles: combinedRoles,
      designation: String(meta.designation || meta.position || meta.job_title || '').trim(),
      is_super_admin: combinedRoles.some(isSuperAdminRoleLabel),
    });
  }

  // 2. Overlay public.users & public.profiles (authoritative role_id / role / designation)
  const overlayRows = [...usersRows, ...profilesRows];
  for (const row of overlayRows) {
    if (row.is_active === false || row.status === 'rejected') continue;
    const id = String(row.id || row.user_id || '').trim();
    if (!id) continue;

    const existing = mergedById.get(id);
    const email = String(row.email || existing?.email || '').trim();
    const name = String(
      row.full_name ||
        row.name ||
        row.display_name ||
        row.username ||
        existing?.name ||
        (email ? email.split('@')[0] : 'User')
    ).trim();

    const designation = String(
      row.designation ||
        row.job_title ||
        row.position ||
        row.title ||
        existing?.designation ||
        ''
    ).trim();

    // Prioritize explicit role_id -> roles.name, then explicit role_name/role string, then junction roles
    const byRoleId = row.role_id ? roleNameById.get(String(row.role_id)) || '' : '';
    const directRoleStr = String(row.role_name || row.role || '').trim();
    const jRoles = rolesFromJunctionByUserId.get(id) || [];

    const allUserRoles = Array.from(
      new Set([byRoleId, directRoleStr, ...(existing?.all_roles || []), ...jRoles].filter(Boolean))
    );

    const isSuper =
      Boolean(row.is_super_admin) ||
      Boolean(existing?.is_super_admin) ||
      allUserRoles.some(isSuperAdminRoleLabel);

    // Choose best primary role (prefer non-generic operational role over "Dashboard Viewer" if multiple exist)
    const primaryRole =
      (isSuper ? 'Super Admin' : '') ||
      byRoleId ||
      directRoleStr ||
      allUserRoles.find((r) => r.toLowerCase() !== 'dashboard viewer') ||
      allUserRoles[0] ||
      existing?.role_name ||
      'User';

    if (primaryRole) allRoleSet.add(primaryRole);

    mergedById.set(id, {
      id,
      name: name || email || 'User',
      email,
      role_name: primaryRole,
      all_roles: allUserRoles.length > 0 ? allUserRoles : [primaryRole],
      designation,
      is_super_admin: isSuper,
    });
  }

  const allDirectoryUsers = Array.from(mergedById.values()).sort((a, b) =>
    a.name.localeCompare(b.name)
  );

  // Task Assignable Directory: EXCLUDE Super Admin accounts cleanly
  const taskDirectoryUsers = allDirectoryUsers.filter((u) => !u.is_super_admin);

  if (allRoleSet.size === 0) {
    ['Super Admin', 'Admin', 'Manager', 'User'].forEach((r) => allRoleSet.add(r));
  }

  const allRoleNames = Array.from(allRoleSet).sort((a, b) => a.localeCompare(b));

  // Task Auto Role Groups: EXCLUDE Super Admin & only keep real roles with members (or active DB roles)
  const taskAutoRoleGroups = allRoleNames
    .filter((role) => !isSuperAdminRoleLabel(role))
    .map((role) => ({
      role_name: role,
      member_count: taskDirectoryUsers.filter((u) =>
        u.all_roles.some((ur) => ur.toLowerCase() === role.toLowerCase())
      ).length,
    }))
    .filter((rg) => rg.member_count > 0);

  return {
    allDirectoryUsers,
    taskDirectoryUsers,
    allRoleNames,
    taskAutoRoleGroups,
  };
}

function mergeDashboardConfig(raw: any): DashboardConfig {
  const cfg = raw && typeof raw === 'object' ? raw : {};
  const gridColumns = [2, 3, 4, 6].includes(Number(cfg.gridColumns))
    ? Number(cfg.gridColumns)
    : DEFAULT_DASHBOARD_CONFIG.gridColumns;

  const savedCards: any[] = Array.isArray(cfg.cards) ? cfg.cards : [];
  const savedById = new Map<string, any>();
  for (const c of savedCards) {
    if (c?.id) savedById.set(c.id, c);
  }

  const mergedBuiltinCards = DEFAULT_DASHBOARD_CONFIG.cards
    .map((def) => {
      const ov = savedById.get(def.id);
      if (!ov) return { ...def, colSpan: gridColumns };
      const rawSpan = Number(ov.colSpan);
      const colSpan =
        rawSpan >= 1 ? Math.min(gridColumns, rawSpan) : gridColumns;
      return {
        ...def,
        title: String(ov.title || def.title),
        enabled: ov.enabled !== undefined ? Boolean(ov.enabled) : def.enabled,
        visibleToRoles: Array.isArray(ov.visibleToRoles) ? ov.visibleToRoles : def.visibleToRoles,
        sortOrder: Number(ov.sortOrder) || def.sortOrder,
        width: (ov.width === '1' || ov.width === '2' || ov.width === '3'
          ? ov.width
          : def.width || '3') as '1' | '2' | '3',
        colSpan,
        rowHeight: (ov.rowHeight === 'compact' || ov.rowHeight === 'tall'
          ? ov.rowHeight
          : 'normal') as 'compact' | 'normal' | 'tall',
        settings: {
          ...(def.settings || {}),
          ...(ov.settings && typeof ov.settings === 'object' ? ov.settings : {}),
        },
      };
    })
    .sort((a, b) => a.sortOrder - b.sortOrder);

  return {
    heroTitle: String(cfg.heroTitle || DEFAULT_DASHBOARD_CONFIG.heroTitle),
    heroSubtitle: String(cfg.heroSubtitle || DEFAULT_DASHBOARD_CONFIG.heroSubtitle),
    heroGradient: String(cfg.heroGradient || DEFAULT_DASHBOARD_CONFIG.heroGradient),
    gridColumns,
    weeklyOffDays: Array.isArray(cfg.weeklyOffDays)
      ? cfg.weeklyOffDays.map(Number).filter((n: number) => n >= 0 && n <= 6)
      : [],
    trackerLookbackDays: Math.min(
      31,
      Math.max(7, Number(cfg.trackerLookbackDays) || DEFAULT_DASHBOARD_CONFIG.trackerLookbackDays)
    ),
    cards: mergedBuiltinCards,
    customCards: Array.isArray(cfg.customCards) ? cfg.customCards : [],
  };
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
    const todayGmt6 = getTodayGmt6();
    const defaultCurrentMonth = todayGmt6.slice(0, 7);

    const mode = (req.nextUrl.searchParams.get('mode') || '').trim();
    const requestedPageKey = (req.nextUrl.searchParams.get('pageKey') || 'dashboard').trim();
    const requestedDpFilter = (req.nextUrl.searchParams.get('dpId') || 'ALL').trim();

    const rawPeriodMode = (req.nextUrl.searchParams.get('periodMode') || 'month').trim();
    const periodMode: 'month' | 'range' = rawPeriodMode === 'range' ? 'range' : 'month';
    const rawMonth = (req.nextUrl.searchParams.get('month') || '').trim();
    const activeMonth = /^\d{4}-\d{2}$/.test(rawMonth) ? rawMonth : defaultCurrentMonth;
    const rawFrom = normalizeIsoDate(req.nextUrl.searchParams.get('fromDate'));
    const rawTo = normalizeIsoDate(req.nextUrl.searchParams.get('toDate'));

    const monthBounds = getMonthBounds(activeMonth);
    let periodStart = monthBounds.start;
    let periodEnd = monthBounds.end;
    let periodLabel = monthBounds.label;

    if (periodMode === 'range' && rawFrom && rawTo) {
      if (rawFrom <= rawTo) {
        periodStart = rawFrom;
        periodEnd = rawTo;
      } else {
        periodStart = rawTo;
        periodEnd = rawFrom;
      }
      periodLabel = `${periodStart} → ${periodEnd}`;
    }

    const spannedMonths =
      periodMode === 'month' ? [activeMonth] : listSpannedMonths(periodStart, periodEnd);
    const isCurrentMonth = periodMode === 'month' && activeMonth === defaultCurrentMonth;
    const effectivePendingEnd = periodEnd > todayGmt6 ? todayGmt6 : periodEnd;
    const periodCheckDatesDesc =
      periodStart <= effectivePendingEnd
        ? buildDescendingDateList(periodStart, effectivePendingEnd, 93)
        : [];

    if (mode === 'page_configs') {
      const roleLow = String(auth.roleName || '').trim().toLowerCase();
      if (!auth.isSuperAdmin && !roleLow.includes('admin')) {
        return NextResponse.json(
          { error: 'Admin / Super Admin access required for Page Builder.' },
          { status: 403 }
        );
      }

      const [{ data: pages }, dirInfo] = await Promise.all([
        supabase
          .from('dashboard_layouts')
          .select('*')
          .order('is_template', { ascending: true })
          .order('updated_at', { ascending: false }),
        loadDirectoryUsersAndRoles(supabase),
      ]);

      const normalizedPages = (pages || []).map((p: any) => ({
        ...p,
        config: mergeDashboardConfig(p.config),
      }));

      return NextResponse.json(
        {
          ok: true,
          pages: normalizedPages,
          roles: dirInfo.allRoleNames,
          allowed_tables: Array.from(ALLOWED_METRIC_TABLES),
          default_dashboard_config: DEFAULT_DASHBOARD_CONFIG,
        },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    const { data: layoutRow } = await supabase
      .from('dashboard_layouts')
      .select('*')
      .eq('page_key', requestedPageKey)
      .maybeSingle();

    const config = mergeDashboardConfig(layoutRow?.config);

    let dpQuery = supabase
      .from('distribution_points')
      .select('id, name, code, lpg_warehouse_id, nfi_warehouse_id, sort_order')
      .order('sort_order', { ascending: true })
      .order('name', { ascending: true });

    if (!auth.isSuperAdmin && auth.assignedDpIds.length > 0) {
      dpQuery = dpQuery.in('id', auth.assignedDpIds);
    }

    const [
      { data: rawDps },
      { data: holidaysRaw },
      { data: manifestsRaw },
      { data: manifestItemsRaw },
      { data: productsRaw },
      { data: lpgTargetsRaw },
      { data: lpgBacklogsRaw },
      dirInfo,
      { data: tasksRaw },
      { data: taskGroupsRaw },
    ] = await Promise.all([
      auth.isSuperAdmin || auth.assignedDpIds.length > 0
        ? dpQuery
        : Promise.resolve({ data: [] as any[] }),
      supabase.from('holiday_calendar').select('*'),
      supabase.from('manifests').select('*').is('deleted_at', null),
      supabase
        .from('manifest_items')
        .select('id, manifest_id, product_id, target_qty, distributed_qty, qty_per_hh, sort_order')
        .order('sort_order', { ascending: true }),
      supabase.from('products').select('id, name, code, product_type, unit_type, status'),
      supabase.from('lpg_refill_targets').select('*'),
      supabase.from('lpg_monthly_backlogs').select('*'),
      loadDirectoryUsersAndRoles(supabase),
      supabase
        .from('dashboard_tasks')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(300),
      supabase.from('dashboard_task_groups').select('*').order('name', { ascending: true }),
    ]);

    const allAccessibleDps = rawDps || [];
    const allAccessibleDpIds = allAccessibleDps.map((d: any) => String(d.id));
    const allAccessibleDpSet = new Set(allAccessibleDpIds);

    const activeDpFilter =
      requestedDpFilter && requestedDpFilter !== 'ALL' && allAccessibleDpSet.has(requestedDpFilter)
        ? requestedDpFilter
        : 'ALL';

    const scopedDps =
      activeDpFilter === 'ALL'
        ? allAccessibleDps
        : allAccessibleDps.filter((d: any) => String(d.id) === activeDpFilter);

    const scopedDpIds = scopedDps.map((d: any) => String(d.id));
    const scopedDpIdSet = new Set(scopedDpIds);

    let scopedWhIds: string[] | null = auth.isSuperAdmin ? null : auth.assignedWhIds;
    if (activeDpFilter !== 'ALL' && scopedDps.length === 1) {
      const dpObj = scopedDps[0];
      const linkedWhs = [dpObj.lpg_warehouse_id, dpObj.nfi_warehouse_id]
        .filter(Boolean)
        .map(String);
      if (linkedWhs.length > 0) {
        scopedWhIds = auth.isSuperAdmin
          ? linkedWhs
          : linkedWhs.filter((w) => auth.assignedWhIds.includes(w));
      }
    }

    let invQuery = supabase
      .from('inventory')
      .select('id, warehouse_id, product_id, quantity')
      .gt('quantity', 0);
    if (scopedWhIds && scopedWhIds.length > 0) {
      invQuery = invQuery.in('warehouse_id', scopedWhIds);
    }

    let periodTxnQuery = supabase
      .from('inventory_transactions')
      .select('warehouse_id, transaction_type, quantity, created_at')
      .gte('created_at', `${shiftIsoDate(periodStart, -1)}T00:00:00Z`)
      .lte('created_at', `${shiftIsoDate(periodEnd, 1)}T23:59:59Z`)
      .limit(10000);
    if (scopedWhIds && scopedWhIds.length > 0) {
      periodTxnQuery = periodTxnQuery.in('warehouse_id', scopedWhIds);
    }

    const [{ data: invRowsRaw }, { data: periodTxnsRaw }] = await Promise.all([
      scopedWhIds === null || scopedWhIds.length > 0
        ? invQuery
        : Promise.resolve({ data: [] as any[] }),
      scopedWhIds === null || scopedWhIds.length > 0
        ? periodTxnQuery
        : Promise.resolve({ data: [] as any[] }),
    ]);

    let periodDistributionsRows: any[] = [];
    if (scopedDpIds.length > 0) {
      const { data: distData } = await supabase
        .from('distributions')
        .select('id, distribution_point_id, distribution_date')
        .in('distribution_point_id', scopedDpIds)
        .gte('distribution_date', periodStart)
        .lte('distribution_date', periodEnd)
        .order('distribution_date', { ascending: false })
        .limit(10000);
      periodDistributionsRows = distData || [];
    }

    const distById = new Map<string, { dpId: string; date: string }>();
    for (const d of periodDistributionsRows) {
      distById.set(String(d.id), {
        dpId: String(d.distribution_point_id),
        date: normalizeIsoDate(d.distribution_date),
      });
    }

    const scopedManifests = (manifestsRaw || []).filter(
      (m: any) =>
        !m.deleted_at &&
        m.distribution_point_id &&
        scopedDpIdSet.has(String(m.distribution_point_id))
    );
    const activeManifests = scopedManifests.filter((m: any) =>
      isManifestActiveInPeriod(m, periodStart, periodEnd)
    );

    const periodDistIds = periodDistributionsRows.map((d) => String(d.id));
    const periodDistItems: any[] = [];
    for (let i = 0; i < periodDistIds.length; i += 200) {
      const chunk = periodDistIds.slice(i, i + 200);
      let offset = 0;
      while (offset < 50000) {
        const { data: mRows } = await supabase
          .from('distribution_items')
          .select('id, distribution_id, manifest_id, product_id, quantity, total_hh, manifest_total_hh')
          .in('distribution_id', chunk)
          .range(offset, offset + 999);
        if (!mRows || mRows.length === 0) break;
        periodDistItems.push(...mRows);
        if (mRows.length < 1000) break;
        offset += 1000;
      }
    }

    // 1. HOLIDAY CALENDAR & TRACKER
    const holidayMap = new Map<string, { globalName: string | null; byDp: Map<string, string> }>();
    for (const h of holidaysRaw || []) {
      if (h.is_active === false) continue;
      const hDate = normalizeIsoDate(h.holiday_date || h.date || h.event_date || h.day_date);
      if (!hDate) continue;
      const hName = String(
        h.title || h.name || h.holiday_name || h.reason || h.description || 'Holiday'
      ).trim();
      const hDpId =
        h.distribution_point_id || h.dp_id ? String(h.distribution_point_id || h.dp_id) : null;

      let rec = holidayMap.get(hDate);
      if (!rec) {
        rec = { globalName: null, byDp: new Map() };
        holidayMap.set(hDate, rec);
      }
      if (hDpId) rec.byDp.set(hDpId, hName);
      else rec.globalName = hName;
    }

    const getHolidayForDpDate = (dpId: string, isoDate: string): string | null => {
      const rec = holidayMap.get(isoDate);
      if (rec) {
        if (rec.byDp.has(dpId)) return rec.byDp.get(dpId)!;
        if (rec.globalName) return rec.globalName;
      }
      if (config.weeklyOffDays.length > 0) {
        const dow = getDayOfWeekUtc(isoDate);
        if (config.weeklyOffDays.includes(dow)) {
          const dayNames = [
            'Sunday',
            'Monday',
            'Tuesday',
            'Wednesday',
            'Thursday',
            'Friday',
            'Saturday',
          ];
          return `Weekly Off (${dayNames[dow]})`;
        }
      }
      return null;
    };

    const todayGlobalHoliday = holidayMap.get(todayGmt6)?.globalName || null;

    const submittedDatesByDp = new Map<string, Set<string>>();
    for (const d of periodDistributionsRows) {
      const dpId = String(d.distribution_point_id);
      const dt = normalizeIsoDate(d.distribution_date);
      if (!dt) continue;
      if (!submittedDatesByDp.has(dpId)) submittedDatesByDp.set(dpId, new Set());
      submittedDatesByDp.get(dpId)!.add(dt);
    }

    const dpTrackerRows = scopedDps.map((dp: any) => {
      const dpId = String(dp.id);
      const subSet = submittedDatesByDp.get(dpId) || new Set<string>();
      const allSortedSubs = Array.from(subSet).sort((a, b) => b.localeCompare(a));
      const last5Submitted = allSortedSubs.slice(0, 5);

      const pendingDays: { date: string; is_today: boolean }[] = [];
      const holidayDays: { date: string; name: string }[] = [];

      for (const iso of periodCheckDatesDesc) {
        const holName = getHolidayForDpDate(dpId, iso);
        if (holName) {
          holidayDays.push({ date: iso, name: holName });
          continue;
        }
        if (!subSet.has(iso)) {
          pendingDays.push({ date: iso, is_today: iso === todayGmt6 });
        }
      }

      const refDate =
        periodStart <= todayGmt6 && todayGmt6 <= periodEnd ? todayGmt6 : effectivePendingEnd;
      const refHolidayName = refDate ? getHolidayForDpDate(dpId, refDate) : null;
      const todayStatus: 'submitted' | 'holiday' | 'pending' =
        refDate && subSet.has(refDate)
          ? 'submitted'
          : refHolidayName
          ? 'holiday'
          : pendingDays.length === 0
          ? 'submitted'
          : 'pending';

      return {
        dp_id: dpId,
        dp_name: dp.name,
        dp_code: dp.code || null,
        today_status: todayStatus,
        today_holiday_name: refHolidayName,
        last_5_submitted: last5Submitted,
        submitted_count_in_period: allSortedSubs.length,
        pending_days: pendingDays,
        pending_count: pendingDays.length,
        holiday_days: holidayDays,
        latest_submitted_date: last5Submitted[0] || null,
      };
    });

    const totalPendingReportDays = dpTrackerRows.reduce((s, r) => s + r.pending_count, 0);
    const submittedTodayDpCount = dpTrackerRows.filter((r) => r.today_status === 'submitted').length;
    const periodHolidays = Array.from(holidayMap.entries())
      .map(([date, info]) => ({
        date,
        name: info.globalName || Array.from(info.byDp.values())[0] || 'Holiday',
      }))
      .filter((h) => h.date >= periodStart && h.date <= periodEnd)
      .sort((a, b) => a.date.localeCompare(b.date));

    // 2. MANIFEST BREAKDOWN (MANIFEST TARGET vs DISTRIBUTED HH + DISTRIBUTED-ONLY PRODUCT ITEMS)
    const runningLpgManifestCount = activeManifests.filter(
      (m: any) => detectManifestStream(m) === 'LPG'
    ).length;
    const runningNfiManifestCount = activeManifests.filter(
      (m: any) => detectManifestStream(m) === 'NFI'
    ).length;

    const productMetaById = new Map<
      string,
      { name: string; code: string | null; product_type: string; unit_type: string | null }
    >();
    for (const p of productsRaw || []) {
      productMetaById.set(String(p.id), {
        name: String(p.name || 'Item'),
        code: p.code || null,
        product_type: String(p.product_type || 'NFI').toUpperCase(),
        unit_type: p.unit_type || null,
      });
    }

    const itemsByManifestId = new Map<string, any[]>();
    const itemTargetsByManifest = new Map<string, number>();
    for (const mi of manifestItemsRaw || []) {
      const mid = String(mi.manifest_id || '');
      if (!mid) continue;
      if (!itemsByManifestId.has(mid)) itemsByManifestId.set(mid, []);
      itemsByManifestId.get(mid)!.push(mi);
      itemTargetsByManifest.set(
        mid,
        Math.max(itemTargetsByManifest.get(mid) || 0, Number(mi.target_qty) || 0)
      );
    }

    const hhByDistManifest = new Map<
      string,
      { manifestId: string; dpId: string; date: string; hh: number }
    >();
    const achievedQtyByManifestProduct = new Map<string, number>();
    const dailyTrendMap = new Map<string, { date: string; qty: number; hhMap: Map<string, number> }>();

    let todayDistributedQty = 0;
    let periodDistributedQty = 0;
    const todayHhByDistMnf = new Map<string, number>();
    const periodHhByDistMnf = new Map<string, number>();

    for (const di of periodDistItems) {
      const distInfo = distById.get(String(di.distribution_id));
      if (!distInfo) continue;

      const qty = Number(di.quantity) || 0;
      const mTotalHh = Number(di.manifest_total_hh) || 0;
      const lineHh = mTotalHh > 0 ? mTotalHh : Number(di.total_hh) || qty;
      const mid = String(di.manifest_id || '');
      const pid = String(di.product_id || '');
      const dmKey = `${di.distribution_id}__${mid || 'none'}`;

      periodDistributedQty += qty;
      periodHhByDistMnf.set(dmKey, Math.max(periodHhByDistMnf.get(dmKey) || 0, lineHh));

      let dRec = dailyTrendMap.get(distInfo.date);
      if (!dRec) {
        dRec = { date: distInfo.date, qty: 0, hhMap: new Map() };
        dailyTrendMap.set(distInfo.date, dRec);
      }
      dRec.qty += qty;
      dRec.hhMap.set(dmKey, Math.max(dRec.hhMap.get(dmKey) || 0, lineHh));

      if (distInfo.date === todayGmt6) {
        todayDistributedQty += qty;
        todayHhByDistMnf.set(dmKey, Math.max(todayHhByDistMnf.get(dmKey) || 0, lineHh));
      }

      if (mid) {
        if (pid) {
          const mpKey = `${mid}__${pid}`;
          achievedQtyByManifestProduct.set(
            mpKey,
            (achievedQtyByManifestProduct.get(mpKey) || 0) + qty
          );
        }

        const cur = hhByDistManifest.get(dmKey);
        if (!cur) {
          hhByDistManifest.set(dmKey, {
            manifestId: mid,
            dpId: distInfo.dpId,
            date: distInfo.date,
            hh: lineHh,
          });
        } else if (mTotalHh > 0) {
          cur.hh = Math.max(cur.hh, mTotalHh);
        } else {
          cur.hh = Math.max(cur.hh, lineHh);
        }
      }
    }

    const periodAchievedByManifest = new Map<string, number>();
    for (const entry of hhByDistManifest.values()) {
      periodAchievedByManifest.set(
        entry.manifestId,
        (periodAchievedByManifest.get(entry.manifestId) || 0) + entry.hh
      );
    }

    const todayDistributedHh = Array.from(todayHhByDistMnf.values()).reduce((s, v) => s + v, 0);
    const periodDistributedHh = Array.from(periodHhByDistMnf.values()).reduce((s, v) => s + v, 0);

    const dailyTrendSeries = Array.from(dailyTrendMap.values())
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-14)
      .map((d) => ({
        date: d.date,
        qty: Math.round(d.qty),
        hh: Math.round(Array.from(d.hhMap.values()).reduce((s, v) => s + v, 0)),
      }));

    const dpNameLookup = new Map<string, { name: string; code: string | null }>();
    const dpIdByLowerName = new Map<string, string>();
    for (const d of scopedDps) {
      const id = String(d.id);
      dpNameLookup.set(id, { name: d.name, code: d.code || null });
      if (d.name) dpIdByLowerName.set(String(d.name).trim().toLowerCase(), id);
      if (d.code) dpIdByLowerName.set(String(d.code).trim().toLowerCase(), id);
    }

    const resolveDpIdFromRow = (row: any): string => {
      const rawId = String(row.distribution_point_id || row.dp_id || '').trim();
      if (rawId && scopedDpIdSet.has(rawId)) return rawId;
      const rawName = String(
        row.dp_name || row.distribution_point_name || row.pdf_dp_name || row.dp_code || ''
      )
        .trim()
        .toLowerCase();
      if (rawName && dpIdByLowerName.has(rawName)) return dpIdByLowerName.get(rawName)!;
      return '';
    };

    const lpgTargetByDp = new Map<string, number>();
    const lpgBacklogByDp = new Map<string, number>();

    for (const t of lpgTargetsRaw || []) {
      const dpId = resolveDpIdFromRow(t);
      if (!dpId) continue;
      const tExactDate = normalizeIsoDate(t.target_date || t.date);
      const matches =
        periodMode === 'range' && tExactDate
          ? tExactDate >= periodStart && tExactDate <= periodEnd
          : spannedMonths.some((ym) => rowMatchesMonth(t, ym));
      if (!matches) continue;

      const val =
        Number(t.final_target ?? t.target_quantity ?? t.target_qty ?? t.target ?? 0) || 0;
      lpgTargetByDp.set(dpId, (lpgTargetByDp.get(dpId) || 0) + val);

      const inlineBacklog = Number(t.backlog_quantity ?? t.backlog_qty ?? t.backlog ?? 0) || 0;
      if (inlineBacklog > 0) {
        lpgBacklogByDp.set(dpId, (lpgBacklogByDp.get(dpId) || 0) + inlineBacklog);
      }
    }

    const tableBacklogByDp = new Map<string, number>();
    for (const b of lpgBacklogsRaw || []) {
      const dpId = resolveDpIdFromRow(b);
      if (!dpId) continue;
      if (!spannedMonths.some((ym) => rowMatchesMonth(b, ym))) continue;
      const val = extractBacklogNumericValue(b);
      if (val !== 0) {
        tableBacklogByDp.set(dpId, (tableBacklogByDp.get(dpId) || 0) + val);
      }
    }
    for (const [dpId, bVal] of tableBacklogByDp.entries()) {
      lpgBacklogByDp.set(dpId, bVal);
    }

    const typeMap = new Map<
      string,
      {
        manifest_type: string;
        stream: 'LPG' | 'NFI';
        is_lpg_refill: boolean;
        dpBuckets: Map<
          string,
          { manifestCount: number; target: number; achieved: number; manifests: any[] }
        >;
      }
    >();

    for (const m of activeManifests) {
      const mId = String(m.id);
      const mType = String(m.manifest_type || 'General / Other').trim();
      const dpId = String(m.distribution_point_id);
      const isRefill = isLpgRefillType(mType);
      const stream = detectManifestStream(m);

      let tRec = typeMap.get(mType);
      if (!tRec) {
        tRec = {
          manifest_type: mType,
          stream,
          is_lpg_refill: isRefill,
          dpBuckets: new Map(),
        };
        typeMap.set(mType, tRec);
      }

      let dpB = tRec.dpBuckets.get(dpId);
      if (!dpB) {
        dpB = { manifestCount: 0, target: 0, achieved: 0, manifests: [] };
        tRec.dpBuckets.set(dpId, dpB);
      }

      dpB.manifestCount += 1;
      // Manifest Target = Manifest target HH; Achievement = Submitted Distributed HH; Pending = Target - Achieved
      const mTarget = Number(m.target_total) || itemTargetsByManifest.get(mId) || 0;
      const mAchieved = Math.round(periodAchievedByManifest.get(mId) || 0);
      dpB.achieved += mAchieved;
      if (!isRefill) {
        dpB.target += mTarget;
      }

      // Product Items: ONLY distributed quantities (no individual product targets!)
      const configuredItems = itemsByManifestId.get(mId) || [];
      const seenProductIds = new Set<string>();
      const productBreakdowns: {
        product_id: string;
        product_name: string;
        unit_type: string | null;
        distributed_qty: number;
      }[] = [];

      for (const mi of configuredItems) {
        const pid = String(mi.product_id || '');
        if (!pid || seenProductIds.has(pid)) continue;
        seenProductIds.add(pid);
        const pMeta = productMetaById.get(pid);
        const distQty = Math.round(achievedQtyByManifestProduct.get(`${mId}__${pid}`) || 0);
        productBreakdowns.push({
          product_id: pid,
          product_name: pMeta?.name || 'Product Item',
          unit_type: pMeta?.unit_type || null,
          distributed_qty: distQty,
        });
      }

      for (const [mpKey, qtyVal] of achievedQtyByManifestProduct.entries()) {
        if (!mpKey.startsWith(`${mId}__`)) continue;
        const pid = mpKey.slice(mId.length + 2);
        if (!pid || seenProductIds.has(pid)) continue;
        seenProductIds.add(pid);
        const pMeta = productMetaById.get(pid);
        productBreakdowns.push({
          product_id: pid,
          product_name: pMeta?.name || 'Product Item',
          unit_type: pMeta?.unit_type || null,
          distributed_qty: Math.round(qtyVal),
        });
      }

      const mPending = Math.max(0, mTarget - mAchieved);
      const mPct = mTarget > 0 ? Math.min(100, Math.round((mAchieved / mTarget) * 1000) / 10) : 0;

      dpB.manifests.push({
        id: mId,
        title: String(m.title || m.portal_manifest_name || 'Manifest'),
        valid_from: normalizeIsoDate(m.valid_from) || null,
        valid_to: normalizeIsoDate(m.valid_to) || null,
        target: mTarget,
        achieved: mAchieved,
        pending: mPending,
        remaining: mPending,
        pct: mPct,
        items: productBreakdowns,
      });
    }

    if (lpgTargetByDp.size > 0 || lpgBacklogByDp.size > 0) {
      const existingRefillKey = Array.from(typeMap.keys()).find((k) => isLpgRefillType(k));
      const refillKey = existingRefillKey || 'LPG Refill';
      let refillRec = typeMap.get(refillKey);
      if (!refillRec) {
        refillRec = {
          manifest_type: refillKey,
          stream: 'LPG',
          is_lpg_refill: true,
          dpBuckets: new Map(),
        };
        typeMap.set(refillKey, refillRec);
      }
      for (const dpId of new Set([...lpgTargetByDp.keys(), ...lpgBacklogByDp.keys()])) {
        if (!refillRec.dpBuckets.has(dpId)) {
          refillRec.dpBuckets.set(dpId, { manifestCount: 0, target: 0, achieved: 0, manifests: [] });
        }
      }
    }

    const manifestProgressList: any[] = [];
    let totalLpgRefillSetupTarget = 0;
    let totalLpgRefillBacklog = 0;
    let totalLpgRefillTarget = 0;
    let totalLpgRefillAchieved = 0;
    let grandManifestTarget = 0;
    let grandManifestAchieved = 0;

    for (const rec of typeMap.values()) {
      const byDp: any[] = [];
      let sumTarget = 0;
      let sumBaseTarget = 0;
      let sumBacklog = 0;
      let sumAchieved = 0;
      let sumManifests = 0;

      for (const [dpId, bucket] of rec.dpBuckets.entries()) {
        const dpMeta = dpNameLookup.get(dpId) || { name: 'Unknown DP', code: null };
        let finalTarget = bucket.target;
        let baseTarget: number | undefined;
        let backlogVal: number | undefined;

        if (rec.is_lpg_refill) {
          baseTarget = lpgTargetByDp.get(dpId) || 0;
          backlogVal = lpgBacklogByDp.get(dpId) || 0;
          finalTarget = baseTarget + backlogVal;
          if (finalTarget === 0) {
            finalTarget = activeManifests
              .filter(
                (m: any) =>
                  String(m.distribution_point_id) === dpId &&
                  isLpgRefillType(String(m.manifest_type || ''))
              )
              .reduce((s: number, m: any) => s + (Number(m.target_total) || 0), 0);
          }
          sumBaseTarget += baseTarget;
          sumBacklog += backlogVal;
        }

        const achieved = Math.round(bucket.achieved);
        const remaining = Math.max(0, finalTarget - achieved);
        const pct =
          finalTarget > 0 ? Math.min(100, Math.round((achieved / finalTarget) * 1000) / 10) : 0;

        sumTarget += finalTarget;
        sumAchieved += achieved;
        sumManifests += bucket.manifestCount;

        bucket.manifests.sort((a, b) => a.title.localeCompare(b.title));

        byDp.push({
          dp_id: dpId,
          dp_name: dpMeta.name,
          dp_code: dpMeta.code,
          manifest_count: bucket.manifestCount,
          target: finalTarget,
          base_target: baseTarget,
          backlog: backlogVal,
          achieved,
          remaining,
          pct,
          manifests: bucket.manifests,
        });
      }

      byDp.sort((a, b) => a.dp_name.localeCompare(b.dp_name));

      const totalRemaining = Math.max(0, sumTarget - sumAchieved);
      const totalPct =
        sumTarget > 0 ? Math.min(100, Math.round((sumAchieved / sumTarget) * 1000) / 10) : 0;

      if (rec.is_lpg_refill) {
        totalLpgRefillSetupTarget += sumBaseTarget;
        totalLpgRefillBacklog += sumBacklog;
        totalLpgRefillTarget += sumTarget;
        totalLpgRefillAchieved += sumAchieved;
      }
      grandManifestTarget += sumTarget;
      grandManifestAchieved += sumAchieved;

      manifestProgressList.push({
        manifest_type: rec.manifest_type,
        stream: rec.stream,
        is_lpg_refill: rec.is_lpg_refill,
        manifest_count: sumManifests,
        target: sumTarget,
        base_target: rec.is_lpg_refill ? sumBaseTarget : undefined,
        backlog: rec.is_lpg_refill ? sumBacklog : undefined,
        achieved: sumAchieved,
        remaining: totalRemaining,
        pct: totalPct,
        by_dp: byDp,
      });
    }

    manifestProgressList.sort((a, b) => {
      if (a.is_lpg_refill !== b.is_lpg_refill) return a.is_lpg_refill ? -1 : 1;
      if (a.stream !== b.stream) return a.stream === 'LPG' ? -1 : 1;
      return a.manifest_type.localeCompare(b.manifest_type);
    });

    // 3. WAREHOUSE STOCK
    const availableNfiProductIds = new Set<string>();
    let availableNfiUnits = 0;
    let availableLpgUnits = 0;
    let lowStockCount = 0;

    for (const inv of invRowsRaw || []) {
      const qty = Number(inv.quantity) || 0;
      if (qty <= 0) continue;
      if (qty < 10) lowStockCount += 1;
      const pType = productMetaById.get(String(inv.product_id))?.product_type || 'NFI';
      if (pType.includes('LPG')) {
        availableLpgUnits += qty;
      } else {
        availableNfiProductIds.add(String(inv.product_id));
        availableNfiUnits += qty;
      }
    }

    let periodStockIn = 0;
    let periodStockOut = 0;
    for (const tx of periodTxnsRaw || []) {
      const txDate = toGmt6DateKey(tx.created_at);
      if (txDate < periodStart || txDate > periodEnd) continue;
      const tType = String(tx.transaction_type || '').toUpperCase();
      const q = Math.abs(Number(tx.quantity) || 0);
      if (tType === 'IN' || tType === 'RECEIVE') periodStockIn += q;
      else if (tType === 'OUT' || tType === 'DAMAGE') periodStockOut += q;
    }

    // 4. USERS (SUPER ADMIN EXCLUDED FROM TASK DIRECTORY) & TASKS
    const { taskDirectoryUsers, allRoleNames, taskAutoRoleGroups } = dirInfo;

    const manualGroups = (taskGroupsRaw || []).map((g: any) => ({
      id: String(g.id),
      name: String(g.name || 'Group'),
      description: g.description || '',
      member_user_ids: Array.isArray(g.member_user_ids) ? g.member_user_ids.map(String) : [],
      created_by: g.created_by || '',
    }));

    const myManualGroupIds = new Set(
      manualGroups
        .filter((g) => g.member_user_ids.includes(String(auth.userId)))
        .map((g) => g.id)
    );

    const roleLow = String(auth.roleName || '').trim().toLowerCase();
    const isManagerOrAdmin =
      auth.isSuperAdmin || roleLow.includes('admin') || roleLow.includes('manager');

    const visibleTasks = (tasksRaw || []).filter((t: any) => {
      if (!isManagerOrAdmin) {
        const uIds: string[] = Array.isArray(t.assigned_to_user_ids) ? t.assigned_to_user_ids : [];
        const tRoles: string[] = Array.isArray(t.assigned_to_roles) ? t.assigned_to_roles : [];
        const gIds: string[] = Array.isArray(t.assigned_to_group_ids) ? t.assigned_to_group_ids : [];
        const permitted =
          Boolean(t.assigned_to_all) ||
          String(t.assigned_by_id || '') === String(auth.userId) ||
          uIds.includes(String(auth.userId)) ||
          tRoles.some((r) => String(r || '').trim().toLowerCase() === roleLow) ||
          gIds.some((gid) => myManualGroupIds.has(String(gid)));
        if (!permitted) return false;
      }

      const createdGmt6 = toGmt6DateKey(t.created_at);
      const dueIso = normalizeIsoDate(t.due_date);
      const inPeriod =
        (createdGmt6 >= periodStart && createdGmt6 <= periodEnd) ||
        (dueIso && dueIso >= periodStart && dueIso <= periodEnd);
      if (isCurrentMonth && (t.status === 'pending' || t.status === 'in_progress')) {
        return true;
      }
      return Boolean(inPeriod);
    });

    const isSolvedTask = (t: any) => t.status === 'completed' || t.status === 'solved';
    const isActiveTask = (t: any) => t.status === 'pending' || t.status === 'in_progress';

    const openTasksCount = visibleTasks.filter(isActiveTask).length;
    const pendingTasksCount = visibleTasks.filter((t: any) => t.status === 'pending').length;
    const inProgressTasksCount = visibleTasks.filter((t: any) => t.status === 'in_progress').length;
    const urgentTasksCount = visibleTasks.filter(
      (t: any) =>
        isActiveTask(t) &&
        (t.priority === 'urgent' ||
          t.priority === 'high' ||
          (t.due_date && t.due_date < todayGmt6))
    ).length;
    const solvedTasksCount = visibleTasks.filter(isSolvedTask).length;
    const cancelledTasksCount = visibleTasks.filter((t: any) => t.status === 'cancelled').length;

    // 5. ALERTS
    const alerts: {
      id: string;
      dp_id: string | null;
      dp_name: string | null;
      severity: 'critical' | 'warning' | 'info';
      category: 'distribution' | 'task' | 'stock';
      title: string;
      detail: string;
      pending_dates?: string[];
      action_label: string;
      action_href: string;
    }[] = [];

    for (const dpRow of dpTrackerRows) {
      if (dpRow.pending_count > 0) {
        alerts.push({
          id: `dist_pending_${dpRow.dp_id}`,
          dp_id: dpRow.dp_id,
          dp_name: dpRow.dp_name,
          severity:
            dpRow.pending_count >= 2 || dpRow.today_status === 'pending' ? 'critical' : 'warning',
          category: 'distribution',
          title: `${dpRow.pending_count} Pending Day${
            dpRow.pending_count > 1 ? 's' : ''
          } (${periodLabel})`,
          detail: dpRow.pending_days
            .slice(0, 6)
            .map((d) => d.date)
            .join(', '),
          pending_dates: dpRow.pending_days.map((d) => d.date),
          action_label: 'Submit',
          action_href: `/distribution/report?dpId=${encodeURIComponent(dpRow.dp_id)}${
            dpRow.pending_days[0] ? `&date=${encodeURIComponent(dpRow.pending_days[0].date)}` : ''
          }`,
        });
      }
    }

    for (const task of visibleTasks) {
      if (isActiveTask(task)) {
        const isOverdue = Boolean(task.due_date && task.due_date < todayGmt6);
        alerts.push({
          id: `task_${task.id}`,
          dp_id: null,
          dp_name: 'Team Tasks',
          severity:
            isOverdue || task.priority === 'urgent'
              ? 'critical'
              : task.priority === 'high'
              ? 'warning'
              : 'info',
          category: 'task',
          title: `${isOverdue ? '[Overdue] ' : ''}${task.title}`,
          detail: `By ${task.assigned_by_name || 'Admin'}${
            task.due_date ? ` • Due ${task.due_date}` : ''
          }`,
          action_label: 'Open',
          action_href: '#task-manager-section',
        });
      }
    }

    if (lowStockCount > 0) {
      alerts.push({
        id: 'stock_low_alert',
        dp_id: null,
        dp_name: 'Warehouse Stock',
        severity: 'warning',
        category: 'stock',
        title: `${lowStockCount} Stock Item${lowStockCount > 1 ? 's' : ''} Below 10 Units`,
        detail: 'Open Current Stock Overview to review low-stock balances.',
        action_label: 'Stock',
        action_href: '/warehouse/stock',
      });
    }

    // 6. METRICS & 24 POWER BI VISUALS
    const metricsDict: Record<string, number> = {
      running_lpg_manifests: runningLpgManifestCount,
      running_nfi_manifests: runningNfiManifestCount,
      total_active_manifests: activeManifests.length,
      available_nfi_items_count: availableNfiProductIds.size,
      available_nfi_units: availableNfiUnits,
      available_lpg_units: availableLpgUnits,
      total_available_units: availableNfiUnits + availableLpgUnits,
      low_stock_count: lowStockCount,
      today_stock_in: periodStockIn,
      today_stock_out: periodStockOut,
      period_stock_in: periodStockIn,
      period_stock_out: periodStockOut,
      pending_report_days_total: totalPendingReportDays,
      submitted_today_dp_count: submittedTodayDpCount,
      total_accessible_dps: scopedDps.length,
      today_distributed_qty: todayDistributedQty,
      today_distributed_hh: todayDistributedHh,
      month_distributed_qty: periodDistributedQty,
      month_distributed_hh: periodDistributedHh,
      open_tasks_count: openTasksCount,
      pending_tasks_count: pendingTasksCount,
      in_progress_tasks_count: inProgressTasksCount,
      urgent_tasks_count: urgentTasksCount,
      completed_tasks_count: solvedTasksCount,
      solved_tasks_count: solvedTasksCount,
      cancelled_tasks_count: cancelledTasksCount,
      total_alerts_count: alerts.length,
      lpg_refill_setup_target: totalLpgRefillSetupTarget,
      lpg_refill_backlog: totalLpgRefillBacklog,
      lpg_refill_target: totalLpgRefillTarget,
      lpg_refill_achieved: totalLpgRefillAchieved,
      lpg_refill_remaining: Math.max(0, totalLpgRefillTarget - totalLpgRefillAchieved),
      lpg_refill_pct:
        totalLpgRefillTarget > 0
          ? Math.round((totalLpgRefillAchieved / totalLpgRefillTarget) * 1000) / 10
          : 0,
      total_manifest_target: grandManifestTarget,
      total_manifest_achieved: grandManifestAchieved,
      total_manifest_remaining: Math.max(0, grandManifestTarget - grandManifestAchieved),
      total_manifest_pct:
        grandManifestTarget > 0
          ? Math.round((grandManifestAchieved / grandManifestTarget) * 1000) / 10
          : 0,
    };

    const lpgRefillProgressRow = manifestProgressList.find((m) => m.is_lpg_refill) || null;

    const evaluatedCustomCards = await Promise.all(
      (config.customCards || [])
        .filter(
          (c) => c.enabled && isRoleAllowed(c.visibleToRoles, auth.roleName, auth.isSuperAdmin)
        )
        .sort((a, b) => (a.sortOrder || 99) - (b.sortOrder || 99))
        .map(async (card) => {
          let computedValue: number | string = card.manualValue || 0;
          let targetValue = Number(card.targetManualValue) || 0;
          let computedFunnel: { label: string; value: number; pct: number; color?: string }[] = [];
          let computedBars: { label: string; value: number; pct: number; color?: string }[] = [];
          let computedMultiKpis: { label: string; value: number; unit?: string }[] = [];
          let computedWaterfall: {
            label: string;
            value: number;
            type: 'start' | 'plus' | 'minus' | 'total';
          }[] = [];
          let computedTable: { headers: string[]; rows: string[][] } | null = null;

          const isSingleMetricKind = [
            'kpi_card',
            'kpi_cube',
            'formula_kpi',
            'db_query_kpi',
            'comparison_card',
            'progress_bar',
            'progress_cube',
            'bullet_chart',
            'gauge_ring',
            'semi_gauge',
          ].includes(card.kind);

          if (isSingleMetricKind) {
            if (card.kind === 'formula_kpi' && card.formulaExpression) {
              computedValue = evaluateSafeFormula(card.formulaExpression, metricsDict);
            } else if (card.kind === 'db_query_kpi') {
              computedValue = await computeTableMetric(supabase, card);
            } else if (card.sourceType === 'builtin_metric' && card.metricKey) {
              computedValue = metricsDict[card.metricKey] ?? 0;
            } else if (card.sourceType === 'formula' && card.formulaExpression) {
              computedValue = evaluateSafeFormula(card.formulaExpression, metricsDict);
            } else if (card.sourceType === 'table_metric') {
              computedValue = await computeTableMetric(supabase, card);
            } else if (card.sourceType === 'manual') {
              computedValue = card.manualValue || '0';
            }

            if (
              [
                'progress_bar',
                'progress_cube',
                'bullet_chart',
                'gauge_ring',
                'semi_gauge',
                'comparison_card',
              ].includes(card.kind)
            ) {
              if (card.targetSourceType === 'builtin_metric' && card.targetMetricKey) {
                targetValue = metricsDict[card.targetMetricKey] ?? 0;
              }
            }
          }

          if (card.kind === 'multi_kpi_strip') {
            const series =
              Array.isArray(card.barSeries) && card.barSeries.length > 0
                ? card.barSeries
                : [
                    { label: 'LPG Active', metricKey: 'running_lpg_manifests' },
                    { label: 'NFI Active', metricKey: 'running_nfi_manifests' },
                    { label: 'Period HH', metricKey: 'month_distributed_hh' },
                    { label: 'Pending Days', metricKey: 'pending_report_days_total' },
                  ];
            computedMultiKpis = series.map((s) => ({
              label: s.label,
              value: metricsDict[s.metricKey] ?? 0,
            }));
          }

          if (card.kind === 'funnel_chart') {
            const stages =
              Array.isArray(card.funnelStages) && card.funnelStages.length > 0
                ? card.funnelStages
                : [
                    {
                      label: 'Total Target',
                      sourceType: 'builtin_metric' as const,
                      metricKey: 'total_manifest_target',
                    },
                    {
                      label: 'Achieved (Reports)',
                      sourceType: 'builtin_metric' as const,
                      metricKey: 'total_manifest_achieved',
                    },
                    {
                      label: 'Remaining',
                      sourceType: 'builtin_metric' as const,
                      metricKey: 'total_manifest_remaining',
                    },
                  ];

            const rawVals = stages.map((st) => ({
              label: st.label,
              value:
                st.sourceType === 'manual'
                  ? Number(st.manualValue) || 0
                  : metricsDict[st.metricKey || ''] ?? 0,
              color: st.color,
            }));
            const maxVal = Math.max(1, ...rawVals.map((v) => v.value));
            computedFunnel = rawVals.map((v) => ({
              ...v,
              pct: Math.round((v.value / maxVal) * 100),
            }));
          }

          if (
            [
              'bar_chart',
              'column_chart',
              'stacked_bar',
              'donut_chart',
              'pie_chart',
              'leaderboard_list',
              'heatmap_grid',
              'treemap_tiles',
            ].includes(card.kind)
          ) {
            const bMode = card.barDataMode || 'manifest_type_progress';
            let rawBars: { label: string; value: number; color?: string }[] = [];

            if (bMode === 'dp_pending_days') {
              rawBars = dpTrackerRows.slice(0, 12).map((d) => ({
                label: d.dp_name,
                value: d.pending_count,
              }));
            } else if (bMode === 'dp_lpg_progress' && lpgRefillProgressRow) {
              rawBars = (lpgRefillProgressRow.by_dp || []).slice(0, 12).map((d: any) => ({
                label: d.dp_name,
                value: d.achieved,
              }));
            } else if (bMode === 'custom_cubes' && Array.isArray(card.barSeries)) {
              rawBars = card.barSeries.map((s) => ({
                label: s.label,
                value: metricsDict[s.metricKey] ?? 0,
                color: s.color,
              }));
            } else {
              rawBars = manifestProgressList.slice(0, 10).map((m) => ({
                label: m.manifest_type,
                value: m.achieved > 0 ? m.achieved : m.target,
              }));
            }

            if (card.kind === 'leaderboard_list') {
              rawBars = [...rawBars].sort((a, b) => b.value - a.value);
            }

            const maxVal = Math.max(1, ...rawBars.map((b) => b.value));
            const totalSum = Math.max(
              1,
              rawBars.reduce((s, b) => s + Math.max(0, b.value), 0)
            );
            computedBars = rawBars.map((b) => ({
              ...b,
              pct:
                card.kind === 'donut_chart' ||
                card.kind === 'pie_chart' ||
                card.kind === 'stacked_bar'
                  ? Math.round((Math.max(0, b.value) / totalSum) * 1000) / 10
                  : Math.round((Math.max(0, b.value) / maxVal) * 100),
            }));
          }

          if (card.kind === 'waterfall_chart') {
            computedWaterfall = [
              { label: 'LPG Setup', value: totalLpgRefillSetupTarget, type: 'start' },
              { label: '+ Backlog', value: totalLpgRefillBacklog, type: 'plus' },
              { label: 'Net Target', value: totalLpgRefillTarget, type: 'total' },
              { label: '- Achieved', value: totalLpgRefillAchieved, type: 'minus' },
              {
                label: 'Remaining',
                value: Math.max(0, totalLpgRefillTarget - totalLpgRefillAchieved),
                type: 'total',
              },
            ];
          }

          if (card.kind === 'mini_table') {
            const preset = card.tablePreset || 'dp_summary';
            if (preset === 'manifest_summary') {
              computedTable = {
                headers: ['Category', 'Target', 'Achieved', 'Rate'],
                rows: manifestProgressList.slice(0, 8).map((m) => [
                  m.manifest_type,
                  m.target.toLocaleString(),
                  m.achieved.toLocaleString(),
                  `${m.pct}%`,
                ]),
              };
            } else if (preset === 'pending_summary') {
              computedTable = {
                headers: ['Distribution Point', 'Pending', 'Submitted', 'Status'],
                rows: dpTrackerRows.slice(0, 8).map((d) => [
                  d.dp_name,
                  String(d.pending_count),
                  String(d.submitted_count_in_period ?? d.last_5_submitted.length),
                  d.today_status.toUpperCase(),
                ]),
              };
            } else {
              const rowsSrc = lpgRefillProgressRow?.by_dp || [];
              computedTable = {
                headers: ['DP Name', 'Setup+Bklg', 'Achieved', 'Rate'],
                rows: rowsSrc.slice(0, 8).map((d: any) => [
                  d.dp_name,
                  d.target.toLocaleString(),
                  d.achieved.toLocaleString(),
                  `${d.pct}%`,
                ]),
              };
            }
          }

          const numericVal = Number(computedValue) || 0;
          const pct =
            targetValue > 0
              ? Math.min(100, Math.round((numericVal / targetValue) * 1000) / 10)
              : card.kind === 'gauge_ring' || card.kind === 'semi_gauge'
              ? Math.min(100, Math.max(0, numericVal))
              : 0;

          return {
            ...card,
            colSpan: Math.min(
              config.gridColumns,
              Math.max(1, Number(card.colSpan) || Number(card.width) || 1)
            ),
            computed_value: computedValue,
            computed_target: targetValue,
            computed_pct: pct,
            computed_funnel: computedFunnel,
            computed_bars: computedBars,
            computed_trend: dailyTrendSeries,
            computed_multi_kpis: computedMultiKpis,
            computed_waterfall: computedWaterfall,
            computed_table: computedTable,
          };
        })
    );

    const visibleBuiltinCards = config.cards
      .filter((c) => c.enabled && isRoleAllowed(c.visibleToRoles, auth.roleName, auth.isSuperAdmin))
      .sort((a, b) => a.sortOrder - b.sortOrder);

    return NextResponse.json(
      {
        ok: true,
        today_gmt6: todayGmt6,
        current_month: activeMonth,
        period: {
          mode: periodMode,
          month: activeMonth,
          label: periodLabel,
          start: periodStart,
          end: periodEnd,
          effective_end: effectivePendingEnd,
          is_current_month: isCurrentMonth,
        },
        today_global_holiday: todayGlobalHoliday,
        active_dp_filter: activeDpFilter,
        accessible_dps: allAccessibleDps.map((d: any) => ({
          id: String(d.id),
          name: d.name,
          code: d.code || null,
        })),
        auth_user: {
          id: auth.userId,
          name: auth.userName,
          email: auth.userEmail || '',
          role_name: auth.roleName,
          is_super_admin: auth.isSuperAdmin,
          can_manage_tasks: isManagerOrAdmin,
        },
        config,
        visible_builtin_cards: visibleBuiltinCards,
        evaluated_custom_cards: evaluatedCustomCards,
        metrics: metricsDict,
        distribution_tracker: {
          period_label: periodLabel,
          period_start: periodStart,
          period_end: effectivePendingEnd,
          total_pending_days: totalPendingReportDays,
          submitted_today_dps: submittedTodayDpCount,
          total_dps: scopedDps.length,
          holidays: periodHolidays,
          dps: dpTrackerRows,
        },
        manifest_progress: manifestProgressList,
        tasks: visibleTasks,
        task_counts: {
          all: visibleTasks.length,
          active: openTasksCount,
          urgent: urgentTasksCount,
          pending: pendingTasksCount,
          in_progress: inProgressTasksCount,
          solved: solvedTasksCount,
          cancelled: cancelledTasksCount,
        },
        task_groups: manualGroups,
        auto_role_groups: taskAutoRoleGroups,
        directory_users: taskDirectoryUsers.map((u) => ({
          id: u.id,
          name: u.name,
          email: u.email,
          role_name: u.role_name,
          designation: u.designation,
        })),
        available_roles: allRoleNames,
        alerts,
      },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to load dashboard data.' },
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

    const body = await req.json();
    const { action, payload, masterPassword } = body || {};
    const supabase = getGdtAdminSupabase();
    const operatorName = auth.userName || auth.userEmail || 'User';

    if (action === 'verify_settings_password') {
      const valid = await verifyGlobalMasterPassword(String(masterPassword || ''));
      if (!valid) {
        return NextResponse.json(
          { error: 'Incorrect Common Master Password! Access denied.' },
          { status: 403 }
        );
      }
      return NextResponse.json({ ok: true, message: 'Page Builder publish unlocked.' });
    }

    if (action === 'save_dashboard_config') {
      const roleLow = String(auth.roleName || '').trim().toLowerCase();
      if (!auth.isSuperAdmin && !roleLow.includes('admin')) {
        return NextResponse.json(
          { error: 'Only Admin / Super Admin can publish page designs.' },
          { status: 403 }
        );
      }

      const valid = await verifyGlobalMasterPassword(String(masterPassword || ''));
      if (!valid) {
        return NextResponse.json(
          { error: 'Incorrect Common Master Password! Publish blocked.' },
          { status: 403 }
        );
      }

      const pageKey = String(payload?.page_key || 'dashboard')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_-]/g, '-');
      const pageTitle = String(payload?.page_title || 'Main Dashboard').trim();
      const isTemplate = Boolean(payload?.is_template);
      const nextConfig = payload?.config || {};

      if (!pageKey) {
        return NextResponse.json({ error: 'Valid page key is required.' }, { status: 400 });
      }

      const { error } = await supabase.from('dashboard_layouts').upsert(
        {
          page_key: pageKey,
          page_title: pageTitle,
          is_template: isTemplate,
          config: nextConfig,
          updated_by: operatorName,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'page_key' }
      );

      if (error) throw error;

      return NextResponse.json({
        ok: true,
        page_key: pageKey,
        message: isTemplate
          ? `Template "${pageTitle}" saved successfully!`
          : `"${pageTitle}" published live to the app!`,
      });
    }

    if (action === 'delete_page_config') {
      const valid = await verifyGlobalMasterPassword(String(masterPassword || ''));
      if (!valid) {
        return NextResponse.json(
          { error: 'Incorrect Common Master Password! Delete blocked.' },
          { status: 403 }
        );
      }
      const pageKey = String(payload?.page_key || '').trim();
      if (!pageKey || pageKey === 'dashboard' || pageKey === 'login') {
        return NextResponse.json(
          { error: 'Core system pages cannot be deleted.' },
          { status: 400 }
        );
      }
      const { error } = await supabase
        .from('dashboard_layouts')
        .delete()
        .eq('page_key', pageKey);
      if (error) throw error;
      return NextResponse.json({ ok: true, message: 'Page / template deleted.' });
    }

    if (action === 'create_task') {
      const title = String(payload?.title || '').trim();
      const description = String(payload?.description || '').trim();
      const priority = ['low', 'medium', 'high', 'urgent'].includes(payload?.priority)
        ? payload.priority
        : 'medium';
      const dueDate = normalizeIsoDate(payload?.due_date) || null;
      const assignedToAll = Boolean(payload?.assigned_to_all);
      const assignedUserIds: string[] = Array.isArray(payload?.assigned_to_user_ids)
        ? payload.assigned_to_user_ids.map(String).filter(Boolean)
        : [];
      const assignedRoles: string[] = Array.isArray(payload?.assigned_to_roles)
        ? payload.assigned_to_roles.map(String).filter(Boolean)
        : [];
      const assignedGroupIds: string[] = Array.isArray(payload?.assigned_to_group_ids)
        ? payload.assigned_to_group_ids.map(String).filter(Boolean)
        : [];

      if (!title) {
        return NextResponse.json({ error: 'Task title is required.' }, { status: 400 });
      }
      if (
        !assignedToAll &&
        assignedUserIds.length === 0 &&
        assignedRoles.length === 0 &&
        assignedGroupIds.length === 0
      ) {
        return NextResponse.json(
          { error: 'Assign to at least one user, role group, manual group, or Select All.' },
          { status: 400 }
        );
      }

      const nowIso = new Date().toISOString();
      const initialLog = [
        {
          at: nowIso,
          by: operatorName,
          status: 'pending',
          note: description ? `Assigned: ${description}` : 'Task assigned',
        },
      ];

      const { data: created, error } = await supabase
        .from('dashboard_tasks')
        .insert({
          title,
          description: description || null,
          priority,
          status: 'pending',
          due_date: dueDate,
          assigned_to_all: assignedToAll,
          assigned_to_user_ids: assignedUserIds,
          assigned_to_roles: assignedRoles,
          assigned_to_group_ids: assignedGroupIds,
          assigned_by_id: auth.userId,
          assigned_by_name: operatorName,
          status_note: null,
          updated_by_name: operatorName,
          activity_log: initialLog,
          created_at: nowIso,
          updated_at: nowIso,
        })
        .select('*')
        .single();

      if (error) throw error;
      return NextResponse.json({ ok: true, task: created, message: 'Task assigned successfully!' });
    }

    if (action === 'update_task_status') {
      const taskId = String(payload?.task_id || '').trim();
      const rawStatus = String(payload?.status || '').trim();
      const nextStatus = rawStatus === 'solved' ? 'completed' : rawStatus;
      const note = String(payload?.note || '').trim();

      if (!taskId || !['pending', 'in_progress', 'completed', 'cancelled'].includes(nextStatus)) {
        return NextResponse.json(
          { error: 'Valid task ID and status are required.' },
          { status: 400 }
        );
      }

      const { data: existing, error: fetchErr } = await supabase
        .from('dashboard_tasks')
        .select('id, activity_log')
        .eq('id', taskId)
        .maybeSingle();

      if (fetchErr || !existing) {
        return NextResponse.json({ error: 'Task not found.' }, { status: 404 });
      }

      const nowIso = new Date().toISOString();
      const prevLog = Array.isArray(existing.activity_log) ? existing.activity_log : [];
      const displayStatus = nextStatus === 'completed' ? 'solved' : nextStatus;
      const nextLog = [
        {
          at: nowIso,
          by: operatorName,
          status: displayStatus,
          note: note || `Marked as ${displayStatus}`,
        },
        ...prevLog,
      ].slice(0, 30);

      const { error: updErr } = await supabase
        .from('dashboard_tasks')
        .update({
          status: nextStatus,
          status_note: note || null,
          updated_by_name: operatorName,
          activity_log: nextLog,
          updated_at: nowIso,
        })
        .eq('id', taskId);

      if (updErr) throw updErr;
      return NextResponse.json({ ok: true, message: `Task marked as "${displayStatus}".` });
    }

    if (action === 'delete_task') {
      const taskId = String(payload?.task_id || '').trim();
      if (!taskId) return NextResponse.json({ error: 'Task ID is required.' }, { status: 400 });
      const { error } = await supabase.from('dashboard_tasks').delete().eq('id', taskId);
      if (error) throw error;
      return NextResponse.json({ ok: true, message: 'Task deleted.' });
    }

    if (action === 'create_task_group') {
      const name = String(payload?.name || '').trim();
      const description = String(payload?.description || '').trim();
      const memberUserIds: string[] = Array.isArray(payload?.member_user_ids)
        ? payload.member_user_ids.map(String).filter(Boolean)
        : [];

      if (!name || memberUserIds.length === 0) {
        return NextResponse.json(
          { error: 'Group name and at least one member are required.' },
          { status: 400 }
        );
      }

      const { data: created, error } = await supabase
        .from('dashboard_task_groups')
        .insert({
          name,
          description: description || null,
          member_user_ids: memberUserIds,
          created_by: operatorName,
        })
        .select('*')
        .single();

      if (error) throw error;
      return NextResponse.json({ ok: true, group: created, message: `Group "${name}" created!` });
    }

    if (action === 'delete_task_group') {
      const groupId = String(payload?.group_id || '').trim();
      if (!groupId) return NextResponse.json({ error: 'Group ID is required.' }, { status: 400 });
      const { error } = await supabase.from('dashboard_task_groups').delete().eq('id', groupId);
      if (error) throw error;
      return NextResponse.json({ ok: true, message: 'Manual group removed.' });
    }

    return NextResponse.json({ error: `Unsupported action: ${action}` }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Dashboard operation failed.' },
      { status: 500 }
    );
  }
}