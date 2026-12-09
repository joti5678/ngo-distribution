'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import SportyDatePicker from '@/app/components/SportyDatePicker';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  Box,
  Calendar,
  CalendarCheck2,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ClipboardList,
  Clock,
  Flame,
  FolderPlus,
  Layers,
  ListTodo,
  Loader2,
  MapPin,
  MessageSquare,
  Package,
  Plus,
  RefreshCw,
  Search,
  Send,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  TrendingUp,
  User,
  Users,
  X,
  XCircle,
  Zap,
} from 'lucide-react';

type BuiltinCardId =
  | 'alert_center'
  | 'quick_counters'
  | 'distribution_tracker'
  | 'manifest_progress'
  | 'task_manager';

interface BuiltinModuleSettings {
  headerGradient?: string;
  subtitle?: string;
  defaultExpanded?: boolean;
  showReportAlerts?: boolean;
  showTaskAlerts?: boolean;
  showStockAlerts?: boolean;
  counterCols?: number;
  showLpgCounter?: boolean;
  showNfiCounter?: boolean;
  showStockCounter?: boolean;
  showPendingCounter?: boolean;
  showTaskCounter?: boolean;
  defaultTrackerFilter?: 'all' | 'pending' | 'submitted';
  layoutDensity?: 'compact_2line' | 'ultra_1line' | 'split_boxes';
  rowPadding?: 'tight' | 'normal' | 'relaxed';
  showLast5?: boolean;
  showHolidaysBadge?: boolean;
  rowTheme?: 'vibrant' | 'striped' | 'minimal';
  defaultStreamFilter?: 'ALL' | 'LPG' | 'NFI';
  enableProductDrilldown?: boolean;
  productGridCols?: number;
  autoExpandDp?: boolean;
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

interface BuiltinCardMeta {
  id: BuiltinCardId;
  title: string;
  enabled: boolean;
  visibleToRoles: string[];
  sortOrder: number;
  width?: '1' | '2' | '3';
  colSpan?: number;
  rowHeight?: 'compact' | 'normal' | 'tall';
  settings?: BuiltinModuleSettings;
}

interface EvaluatedCustomCard {
  id: string;
  kind:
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
    | 'kpi_cube'
    | 'progress_cube'
    | 'poster_cube';
  title: string;
  subtitle: string;
  badgeText?: string;
  sortOrder: number;
  width: '1' | '2' | '3';
  colSpan?: number;
  rowHeight?: 'compact' | 'normal' | 'tall';
  gradientPreset: string;
  borderEffect: 'none' | 'glow' | 'flash' | 'pulse';
  ctaLabel?: string;
  ctaHref?: string;
  unitSuffix?: string;
  infoFields?: ('clock' | 'date' | 'user_name' | 'user_role' | 'assigned_dps' | 'holiday_status')[];
  computed_value: number | string;
  computed_target: number;
  computed_pct: number;
  computed_funnel?: { label: string; value: number; pct: number; color?: string }[];
  computed_bars?: { label: string; value: number; pct: number; color?: string }[];
  computed_trend?: { date: string; qty: number; hh: number }[];
  computed_multi_kpis?: { label: string; value: number; unit?: string }[];
  computed_waterfall?: {
    label: string;
    value: number;
    type: 'start' | 'plus' | 'minus' | 'total';
  }[];
  computed_table?: { headers: string[]; rows: string[][] } | null;
}

interface DpTrackerRow {
  dp_id: string;
  dp_name: string;
  dp_code: string | null;
  today_status: 'submitted' | 'holiday' | 'pending';
  today_holiday_name: string | null;
  last_5_submitted: string[];
  submitted_count_in_period?: number;
  pending_days: { date: string; is_today: boolean }[];
  pending_count: number;
  holiday_days: { date: string; name: string }[];
  latest_submitted_date: string | null;
}

interface ManifestProductItemRow {
  product_id: string;
  product_name: string;
  unit_type: string | null;
  distributed_qty: number;
}

interface ManifestDetailRow {
  id: string;
  title: string;
  valid_from: string | null;
  valid_to: string | null;
  target: number;
  achieved: number;
  pending: number;
  remaining: number;
  pct: number;
  items: ManifestProductItemRow[];
}

interface DpProgressRow {
  dp_id: string;
  dp_name: string;
  dp_code: string | null;
  manifest_count: number;
  target: number;
  base_target?: number;
  backlog?: number;
  achieved: number;
  remaining: number;
  pct: number;
  manifests?: ManifestDetailRow[];
}

interface ManifestTypeProgress {
  manifest_type: string;
  stream: 'LPG' | 'NFI';
  is_lpg_refill: boolean;
  manifest_count: number;
  target: number;
  base_target?: number;
  backlog?: number;
  achieved: number;
  remaining: number;
  pct: number;
  by_dp: DpProgressRow[];
}

interface TaskActivityEntry {
  at: string;
  by: string;
  status: string;
  note: string;
}

interface TaskItem {
  id: string;
  title: string;
  description: string | null;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  status: 'pending' | 'in_progress' | 'completed' | 'cancelled';
  due_date: string | null;
  assigned_to_all: boolean;
  assigned_to_user_ids: string[];
  assigned_to_roles: string[];
  assigned_to_group_ids: string[];
  assigned_by_id: string | null;
  assigned_by_name: string | null;
  status_note: string | null;
  updated_by_name: string | null;
  activity_log: TaskActivityEntry[];
  created_at: string;
  updated_at: string;
}

interface TaskGroupItem {
  id: string;
  name: string;
  description: string;
  member_user_ids: string[];
  created_by: string;
}

interface DirectoryUser {
  id: string;
  name: string;
  email: string;
  role_name: string;
  designation?: string;
}

interface AlertItem {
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
}

interface PeriodMeta {
  mode: 'month' | 'range';
  month: string;
  label: string;
  start: string;
  end: string;
  effective_end: string;
  is_current_month: boolean;
}

interface DashboardPayload {
  today_gmt6: string;
  current_month: string;
  period: PeriodMeta;
  today_global_holiday: string | null;
  active_dp_filter: string;
  accessible_dps: { id: string; name: string; code: string | null }[];
  auth_user: {
    id: string;
    name: string;
    email: string;
    role_name: string;
    is_super_admin: boolean;
    can_manage_tasks: boolean;
  };
  config: {
    heroTitle: string;
    heroSubtitle: string;
    heroGradient: string;
    gridColumns?: number;
    trackerLookbackDays: number;
  };
  visible_builtin_cards: BuiltinCardMeta[];
  evaluated_custom_cards: EvaluatedCustomCard[];
  metrics: Record<string, number>;
  distribution_tracker: {
    period_label: string;
    period_start: string;
    period_end: string;
    total_pending_days: number;
    submitted_today_dps: number;
    total_dps: number;
    holidays: { date: string; name: string }[];
    dps: DpTrackerRow[];
  };
  manifest_progress: ManifestTypeProgress[];
  tasks: TaskItem[];
  task_counts?: {
    all: number;
    active: number;
    urgent: number;
    pending: number;
    in_progress: number;
    solved: number;
    cancelled: number;
  };
  task_groups: TaskGroupItem[];
  auto_role_groups: { role_name: string; member_count: number }[];
  directory_users: DirectoryUser[];
  alerts: AlertItem[];
}

const MONTHS_SHORT = [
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
const MONTHS_FULL = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const CHART_SLICE_COLORS = [
  '#38bdf8',
  '#34d399',
  '#fbbf24',
  '#fb7185',
  '#a78bfa',
  '#f97316',
  '#2dd4bf',
  '#60a5fa',
];

function getTodayGmt6Client(): string {
  try {
    return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' });
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function getMonthBoundsClient(ym: string): { start: string; end: string } {
  const [y, m] = (ym || '').split('-').map(Number);
  if (!y || !m) return { start: '', end: '' };
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const mm = String(m).padStart(2, '0');
  return { start: `${y}-${mm}-01`, end: `${y}-${mm}-${String(lastDay).padStart(2, '0')}` };
}

function shiftMonthYm(ym: string, delta: number): string {
  const [y, m] = (ym || '').split('-').map(Number);
  if (!y || !m) return ym;
  const dt = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
}

function formatShortDate(iso?: string | null): string {
  if (!iso) return '-';
  const clean = String(iso).split('T')[0];
  const [y, m, d] = clean.split('-').map(Number);
  if (!y || !m || !d) return clean;
  return `${String(d).padStart(2, '0')} ${MONTHS_SHORT[m - 1] || ''}`;
}

function formatFullPrettyDate(iso?: string | null): string {
  if (!iso) return '';
  const clean = String(iso).split('T')[0];
  const [y, m, d] = clean.split('-').map(Number);
  if (!y || !m || !d) return clean;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (isNaN(dt.getTime())) return clean;
  return `${WEEKDAYS_SHORT[dt.getUTCDay()]}, ${String(d).padStart(2, '0')} ${
    MONTHS_SHORT[m - 1] || ''
  } ${y}`;
}

function formatGmt6Time(iso?: string | null): string {
  if (!iso) return '-';
  const dt = new Date(iso);
  if (isNaN(dt.getTime())) return String(iso);
  return dt.toLocaleString('en-GB', {
    timeZone: 'Asia/Dhaka',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

function getLiveGmt6ClockString(): string {
  return new Date().toLocaleTimeString('en-US', {
    timeZone: 'Asia/Dhaka',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });
}

function getBorderEffectClass(effect: EvaluatedCustomCard['borderEffect']): string {
  if (effect === 'flash') return 'dash-border-flash';
  if (effect === 'glow') return 'ring-2 ring-cyan-400/80 shadow-xl shadow-indigo-500/20';
  if (effect === 'pulse') return 'ring-2 ring-white/60 shadow-lg';
  return '';
}

function getPriorityStyle(p: TaskItem['priority']): string {
  if (p === 'urgent') return 'bg-rose-600 text-white';
  if (p === 'high') return 'bg-amber-500 text-slate-950';
  if (p === 'medium') return 'bg-indigo-100 text-indigo-800 border border-indigo-200';
  return 'bg-slate-100 text-slate-600 border border-slate-200';
}

function getTaskStatusBadge(s: TaskItem['status']): { label: string; cls: string } {
  if (s === 'completed') {
    return { label: 'Solved', cls: 'bg-emerald-100 text-emerald-800 border-emerald-300' };
  }
  if (s === 'in_progress') {
    return { label: 'In Progress', cls: 'bg-sky-100 text-sky-900 border-sky-300' };
  }
  if (s === 'cancelled') {
    return { label: 'Cancelled', cls: 'bg-slate-200 text-slate-600 border-slate-300 line-through' };
  }
  return { label: 'Pending', cls: 'bg-amber-100 text-amber-900 border-amber-300' };
}

function getInitials(name: string): string {
  const parts = String(name || 'U')
    .trim()
    .split(/\s+/);
  return ((parts[0]?.[0] || '') + (parts[1]?.[0] || '')).toUpperCase() || 'U';
}

function isHiddenAdminBadge(roleLabel?: string | null): boolean {
  const low = String(roleLabel || '')
    .trim()
    .toLowerCase();
  if (!low) return true;
  return low === 'admin' || low === 'super admin' || low === 'superadmin' || low.includes('admin');
}

// Explicit Tailwind JIT-safe Grid Classes for Dynamic Page Columns & Card Spans
function getDesktopGridClass(cols: number): string {
  if (cols === 2) return 'lg:grid-cols-2';
  if (cols === 4) return 'lg:grid-cols-4';
  if (cols === 6) return 'lg:grid-cols-6';
  return 'lg:grid-cols-3';
}

function getDesktopSpanClass(span: number, gridCols: number): string {
  const clamped = Math.min(gridCols, Math.max(1, span));
  if (clamped >= gridCols) return 'lg:col-span-full';
  if (clamped === 1) return 'lg:col-span-1';
  if (clamped === 2) return 'lg:col-span-2';
  if (clamped === 3) return 'lg:col-span-3';
  if (clamped === 4) return 'lg:col-span-4';
  if (clamped === 5) return 'lg:col-span-5';
  return 'lg:col-span-full';
}

function getProductGridColsClass(cols?: number): string {
  if (cols === 2) return 'sm:grid-cols-2';
  if (cols === 3) return 'sm:grid-cols-2 lg:grid-cols-3';
  if (cols === 5) return 'sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-5';
  if (cols === 6) return 'sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-6';
  return 'sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4';
}

function getCounterGridColsClass(cols?: number): string {
  if (cols === 2) return 'grid-cols-1 sm:grid-cols-2';
  if (cols === 3) return 'grid-cols-2 lg:grid-cols-3';
  if (cols === 4) return 'grid-cols-2 lg:grid-cols-4';
  return 'grid-cols-2 md:grid-cols-3 xl:grid-cols-5';
}

// =========================================================================
// SPORTY MONTH PICKER (PRERENDER-SAFE — NO new Date() DURING RENDER)
// =========================================================================
function SportyMonthPicker({
  value,
  currentMonthYm,
  isRangeActive,
  onChange,
}: {
  value: string;
  currentMonthYm: string;
  isRangeActive: boolean;
  onChange: (ym: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [viewYear, setViewYear] = useState<number>(() => {
    const y = Number((value || currentMonthYm).split('-')[0]);
    return y || 2026;
  });
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const y = Number((value || currentMonthYm).split('-')[0]);
    if (y) setViewYear(y);
  }, [value, currentMonthYm]);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [open]);

  const effectiveYm = value || currentMonthYm;
  const [selY, selM] = effectiveYm.split('-').map(Number);
  const displayLabel =
    selY && selM ? `${MONTHS_FULL[selM - 1] || ''} ${selY}` : 'Select Month';

  const statusTag = !effectiveYm
    ? { text: 'MONTH', cls: 'bg-slate-200 text-slate-700' }
    : isRangeActive
    ? { text: 'RANGE', cls: 'bg-violet-600 text-white' }
    : effectiveYm === currentMonthYm
    ? { text: 'THIS MONTH', cls: 'bg-emerald-600 text-white' }
    : effectiveYm < currentMonthYm
    ? { text: 'PAST', cls: 'bg-amber-500 text-slate-950' }
    : { text: 'UPCOMING', cls: 'bg-sky-600 text-white' };

  return (
    <div ref={containerRef} className="relative inline-flex items-center gap-1.5">
      <button
        type="button"
        disabled={!effectiveYm}
        onClick={() => effectiveYm && onChange(shiftMonthYm(effectiveYm, -1))}
        title="Previous Month"
        className="w-9 h-10 rounded-xl bg-white border-2 border-slate-200 hover:border-indigo-400 hover:bg-indigo-50 text-slate-700 flex items-center justify-center transition cursor-pointer disabled:opacity-40 shrink-0 shadow-2xs"
      >
        <ChevronLeft size={16} />
      </button>

      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={`h-10 min-w-[235px] sm:min-w-[260px] px-3 rounded-xl border-2 bg-white flex items-center justify-between gap-2.5 transition shadow-2xs cursor-pointer ${
          open
            ? 'border-indigo-500 ring-2 ring-indigo-200'
            : effectiveYm && effectiveYm === currentMonthYm && !isRangeActive
            ? 'border-amber-400 hover:border-amber-500'
            : 'border-indigo-300 hover:border-indigo-500'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-6 h-6 rounded-lg bg-gradient-to-br from-amber-500 to-orange-500 text-white flex items-center justify-center shrink-0 shadow-2xs">
            <Calendar size={13} />
          </span>
          <span className="text-xs sm:text-sm font-black text-slate-900 truncate">
            {displayLabel}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <span
            className={`text-[9.5px] font-black uppercase px-2 py-0.5 rounded-full tracking-wider ${statusTag.cls}`}
          >
            {statusTag.text}
          </span>
          <ChevronDown
            size={14}
            className={`text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`}
          />
        </div>
      </button>

      <button
        type="button"
        disabled={!effectiveYm}
        onClick={() => effectiveYm && onChange(shiftMonthYm(effectiveYm, 1))}
        title="Next Month"
        className="w-9 h-10 rounded-xl bg-white border-2 border-slate-200 hover:border-indigo-400 hover:bg-indigo-50 text-slate-700 flex items-center justify-center transition cursor-pointer disabled:opacity-40 shrink-0 shadow-2xs"
      >
        <ChevronRight size={16} />
      </button>

      {open && (
        <div className="absolute left-0 top-12 z-50 w-[300px] sm:w-[320px] bg-white rounded-2xl border-2 border-indigo-200 shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
          <div className="px-4 py-3 bg-gradient-to-r from-slate-950 via-indigo-950 to-slate-900 text-white flex items-center justify-between">
            <button
              type="button"
              onClick={() => setViewYear((y) => y - 1)}
              className="w-7 h-7 rounded-lg bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
            >
              <ChevronLeft size={15} />
            </button>
            <span className="text-sm font-black tracking-wide">{viewYear}</span>
            <button
              type="button"
              onClick={() => setViewYear((y) => y + 1)}
              className="w-7 h-7 rounded-lg bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
            >
              <ChevronRight size={15} />
            </button>
          </div>

          <div className="p-3 grid grid-cols-3 gap-2">
            {MONTHS_SHORT.map((mLabel, idx) => {
              const ym = `${viewYear}-${String(idx + 1).padStart(2, '0')}`;
              const isSelected = !isRangeActive && ym === effectiveYm;
              const isNow = Boolean(currentMonthYm && ym === currentMonthYm);
              return (
                <button
                  key={ym}
                  type="button"
                  onClick={() => {
                    onChange(ym);
                    setOpen(false);
                  }}
                  className={`py-2.5 px-2 rounded-xl text-xs font-black transition relative cursor-pointer border ${
                    isSelected
                      ? 'bg-gradient-to-r from-indigo-600 to-cyan-500 text-white border-indigo-600 shadow-md'
                      : isNow
                      ? 'bg-emerald-50 text-emerald-900 border-emerald-300 hover:bg-emerald-100'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-indigo-50 hover:border-indigo-300'
                  }`}
                >
                  <span>{mLabel}</span>
                  {isNow && !isSelected && (
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 absolute top-1.5 right-1.5" />
                  )}
                </button>
              );
            })}
          </div>

          <div className="px-3 py-2.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2 text-[11px]">
            <button
              type="button"
              onClick={() => {
                const targetYm = currentMonthYm || getTodayGmt6Client().slice(0, 7);
                onChange(targetYm);
                setOpen(false);
              }}
              className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-black cursor-pointer"
            >
              Jump to Current Month
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="px-2.5 py-1 rounded-lg text-slate-500 hover:text-slate-900 font-bold cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function OperationalDashboardPage() {
  const [clientToday, setClientToday] = useState<string>('');

  const [pageKey, setPageKey] = useState<string>('dashboard');
  const [selectedDpId, setSelectedDpId] = useState<string>('ALL');
  const [liveClock, setLiveClock] = useState<string>('');

  // Period State: Default = Current Month, Collapsible Custom Date Range
  const [periodMode, setPeriodMode] = useState<'month' | 'range'>('month');
  const [selectedMonth, setSelectedMonth] = useState<string>('');
  const [rangePanelOpen, setRangePanelOpen] = useState<boolean>(false);
  const [rangeFromDraft, setRangeFromDraft] = useState<string>('');
  const [rangeToDraft, setRangeToDraft] = useState<string>('');
  const [appliedFromDate, setAppliedFromDate] = useState<string>('');
  const [appliedToDate, setAppliedToDate] = useState<string>('');

  const [data, setData] = useState<DashboardPayload | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const moduleDefaultsAppliedRef = useRef<boolean>(false);

  // Alert Center State
  const [alertsPanelOpen, setAlertsPanelOpen] = useState<boolean>(false);
  const [alertCategoryFilter, setAlertCategoryFilter] = useState<
    'all' | 'distribution' | 'task' | 'stock'
  >('all');
  const [expandedAlertGroups, setExpandedAlertGroups] = useState<Record<string, boolean>>({});

  // Distribution Tracker State
  const [trackerFilter, setTrackerFilter] = useState<'all' | 'pending' | 'submitted'>('all');
  const [trackerSearch, setTrackerSearch] = useState<string>('');
  const [expandedHolidaysByDp, setExpandedHolidaysByDp] = useState<Record<string, boolean>>({});

  // Manifest Progress + DP + Individual Manifest & Product Drilldown State
  const [expandedManifestTypes, setExpandedManifestTypes] = useState<Record<string, boolean>>({});
  const [expandedDpManifests, setExpandedDpManifests] = useState<Record<string, boolean>>({});
  const [progressStreamFilter, setProgressStreamFilter] = useState<'ALL' | 'LPG' | 'NFI'>('ALL');

  // Task Manager + Pagination State
  const [taskStatusFilter, setTaskStatusFilter] = useState<
    'all' | 'active' | 'urgent' | 'pending' | 'in_progress' | 'solved' | 'cancelled'
  >('active');
  const [taskSearch, setTaskSearch] = useState<string>('');
  const [taskPage, setTaskPage] = useState<number>(1);
  const [taskPageSize, setTaskPageSize] = useState<number>(5);
  const [expandedTaskLogs, setExpandedTaskLogs] = useState<Record<string, boolean>>({});

  // Create Task Modal + Autocomplete
  const [taskModalOpen, setTaskModalOpen] = useState<boolean>(false);
  const [taskTitle, setTaskTitle] = useState<string>('');
  const [taskDesc, setTaskDesc] = useState<string>('');
  const [taskPriority, setTaskPriority] = useState<'low' | 'medium' | 'high' | 'urgent'>('medium');
  const [taskDueDate, setTaskDueDate] = useState<string>('');
  const [assignAllUsers, setAssignAllUsers] = useState<boolean>(false);
  const [assignRoles, setAssignRoles] = useState<string[]>([]);
  const [assignGroupIds, setAssignGroupIds] = useState<string[]>([]);
  const [assignUserIds, setAssignUserIds] = useState<string[]>([]);
  const [userPickerSearch, setUserPickerSearch] = useState<string>('');
  const [userSuggestOpen, setUserSuggestOpen] = useState<boolean>(false);
  const [submittingTask, setSubmittingTask] = useState<boolean>(false);

  // Manual Group Modal
  const [groupModalOpen, setGroupModalOpen] = useState<boolean>(false);
  const [groupName, setGroupName] = useState<string>('');
  const [groupDesc, setGroupDesc] = useState<string>('');
  const [groupMemberIds, setGroupMemberIds] = useState<string[]>([]);
  const [groupUserSearch, setGroupUserSearch] = useState<string>('');
  const [savingGroup, setSavingGroup] = useState<boolean>(false);

  // Task Status Update Modal
  const [statusModalTask, setStatusModalTask] = useState<TaskItem | null>(null);
  const [nextTaskStatus, setNextTaskStatus] = useState<TaskItem['status']>('completed');
  const [statusNote, setStatusNote] = useState<string>('');
  const [updatingTaskStatus, setUpdatingTaskStatus] = useState<boolean>(false);

  const showNotice = useCallback((type: 'ok' | 'err', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 5000);
  }, []);

  useEffect(() => {
    setLiveClock(getLiveGmt6ClockString());
    const t = setInterval(() => setLiveClock(getLiveGmt6ClockString()), 1000);
    return () => clearInterval(t);
  }, []);

  const fetchDashboard = useCallback(
    async (opts?: {
      key?: string;
      dpId?: string;
      pMode?: 'month' | 'range';
      month?: string;
      fromDate?: string;
      toDate?: string;
      silent?: boolean;
    }) => {
      const key = opts?.key ?? pageKey ?? 'dashboard';
      const dpParam = opts?.dpId ?? selectedDpId ?? 'ALL';
      const pMode = opts?.pMode ?? periodMode;
      const mo = opts?.month ?? selectedMonth;
      const fDate = opts?.fromDate ?? appliedFromDate;
      const tDate = opts?.toDate ?? appliedToDate;
      const silent = Boolean(opts?.silent);

      if (silent) setIsRefreshing(true);
      else setIsLoading(true);
      setErrorMsg('');

      try {
        const params = new URLSearchParams();
        params.set('pageKey', key);
        params.set('dpId', dpParam);
        params.set('periodMode', pMode);
        if (mo) params.set('month', mo);
        if (pMode === 'range' && fDate && tDate) {
          params.set('fromDate', fDate);
          params.set('toDate', tDate);
        }

        const res = await fetch(`/api/dashboard?${params.toString()}`, { cache: 'no-store' });
        if (res.status === 401) {
          window.location.replace('/login');
          return;
        }
        const json: DashboardPayload = await res.json();
        if (!res.ok) throw new Error((json as any).error || 'Failed to load dashboard.');
        setData(json);
        if (json.active_dp_filter) setSelectedDpId(json.active_dp_filter);

        if (!moduleDefaultsAppliedRef.current && Array.isArray(json.visible_builtin_cards)) {
          moduleDefaultsAppliedRef.current = true;
          for (const card of json.visible_builtin_cards) {
            const st = card.settings || {};
            if (card.id === 'alert_center' && st.defaultExpanded !== undefined) {
              setAlertsPanelOpen(Boolean(st.defaultExpanded));
            }
            if (card.id === 'distribution_tracker' && st.defaultTrackerFilter) {
              setTrackerFilter(st.defaultTrackerFilter);
            }
            if (card.id === 'manifest_progress') {
              if (st.defaultStreamFilter) setProgressStreamFilter(st.defaultStreamFilter);
              if (st.autoExpandDp && Array.isArray(json.manifest_progress)) {
                const expMap: Record<string, boolean> = {};
                json.manifest_progress.forEach((mp) => {
                  expMap[mp.manifest_type] = true;
                });
                setExpandedManifestTypes(expMap);
              }
            }
            if (card.id === 'task_manager') {
              if (st.defaultTaskFilter) setTaskStatusFilter(st.defaultTaskFilter);
              if (st.defaultPageSize && st.defaultPageSize > 0) setTaskPageSize(st.defaultPageSize);
            }
          }
        }
      } catch (err: any) {
        setErrorMsg(err?.message || 'Unable to load dashboard.');
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [pageKey, selectedDpId, periodMode, selectedMonth, appliedFromDate, appliedToDate]
  );

  useEffect(() => {
    const today = getTodayGmt6Client();
    const curMonth = today.slice(0, 7);
    const bounds = getMonthBoundsClient(curMonth);

    setClientToday(today);
    setSelectedMonth(curMonth);
    setRangeFromDraft(bounds.start);
    setRangeToDraft(today);
    setAppliedFromDate(bounds.start);
    setAppliedToDate(today);

    let initialKey = 'dashboard';
    let initialDp = 'ALL';
    try {
      const sp = new URLSearchParams(window.location.search);
      const qKey = (sp.get('page') || sp.get('pageKey') || '').trim();
      const qDp = (sp.get('dpId') || '').trim();
      if (qKey) initialKey = qKey;
      if (qDp) initialDp = qDp;
    } catch {
      // ignore
    }
    setPageKey(initialKey);
    setSelectedDpId(initialDp);
    fetchDashboard({
      key: initialKey,
      dpId: initialDp,
      pMode: 'month',
      month: curMonth,
      fromDate: bounds.start,
      toDate: today,
      silent: false,
    });
  }, []);

  useEffect(() => {
    setTaskPage(1);
  }, [taskStatusFilter, taskSearch, taskPageSize]);

  const handleDpSwitch = (nextDp: string) => {
    setSelectedDpId(nextDp);
    fetchDashboard({ dpId: nextDp, silent: true });
  };

  const handleMonthSwitch = (nextYm: string) => {
    const todayRef = clientToday || getTodayGmt6Client();
    setSelectedMonth(nextYm);
    setPeriodMode('month');
    const bounds = getMonthBoundsClient(nextYm);
    if (bounds.start) setRangeFromDraft(bounds.start);
    if (bounds.end) setRangeToDraft(bounds.end > todayRef ? todayRef : bounds.end);
    fetchDashboard({ pMode: 'month', month: nextYm, silent: true });
  };

  const handleApplyDateRange = (e: React.FormEvent) => {
    e.preventDefault();
    if (!rangeFromDraft || !rangeToDraft) {
      showNotice('err', 'Please select both From Date and To Date.');
      return;
    }
    const f = rangeFromDraft <= rangeToDraft ? rangeFromDraft : rangeToDraft;
    const t = rangeFromDraft <= rangeToDraft ? rangeToDraft : rangeFromDraft;
    setAppliedFromDate(f);
    setAppliedToDate(t);
    setPeriodMode('range');
    fetchDashboard({ pMode: 'range', fromDate: f, toDate: t, silent: true });
  };

  const handleResetToCurrentMonth = () => {
    const curYm = (data?.today_gmt6 || clientToday || getTodayGmt6Client()).slice(0, 7);
    setRangePanelOpen(false);
    handleMonthSwitch(curYm);
  };

  const callDashboardApi = async (action: string, payload?: any) => {
    const res = await fetch('/api/dashboard', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify({ action, payload }),
    });
    if (res.status === 401) {
      window.location.replace('/login');
      throw new Error('Session expired.');
    }
    const json = await res.json();
    if (!res.ok) throw new Error(json.error || 'Action failed.');
    return json;
  };

  // =========================================================================
  // TASK & GROUP HANDLERS
  // =========================================================================
  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim()) return;
    setSubmittingTask(true);
    try {
      const res = await callDashboardApi('create_task', {
        title: taskTitle.trim(),
        description: taskDesc.trim(),
        priority: taskPriority,
        due_date: taskDueDate || null,
        assigned_to_all: assignAllUsers,
        assigned_to_roles: assignAllUsers ? [] : assignRoles,
        assigned_to_group_ids: assignAllUsers ? [] : assignGroupIds,
        assigned_to_user_ids: assignAllUsers ? [] : assignUserIds,
      });
      setTaskModalOpen(false);
      setTaskTitle('');
      setTaskDesc('');
      setTaskPriority('medium');
      setTaskDueDate('');
      setAssignAllUsers(false);
      setAssignRoles([]);
      setAssignGroupIds([]);
      setAssignUserIds([]);
      setUserPickerSearch('');
      setUserSuggestOpen(false);
      await fetchDashboard({ silent: true });
      showNotice('ok', res.message || 'Task assigned!');
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to assign task.');
    } finally {
      setSubmittingTask(false);
    }
  };

  const openTaskStatusModal = (task: TaskItem, presetStatus: TaskItem['status']) => {
    setStatusModalTask(task);
    setNextTaskStatus(presetStatus);
    setStatusNote(task.status_note || '');
  };

  const handleConfirmTaskStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!statusModalTask) return;
    setUpdatingTaskStatus(true);
    try {
      const res = await callDashboardApi('update_task_status', {
        task_id: statusModalTask.id,
        status: nextTaskStatus,
        note: statusNote.trim(),
      });
      setStatusModalTask(null);
      setStatusNote('');
      await fetchDashboard({ silent: true });
      showNotice('ok', res.message || 'Task status updated!');
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to update task.');
    } finally {
      setUpdatingTaskStatus(false);
    }
  };

  const handleDeleteTask = async (task: TaskItem) => {
    if (!window.confirm(`Delete task "${task.title}"?`)) return;
    try {
      await callDashboardApi('delete_task', { task_id: task.id });
      await fetchDashboard({ silent: true });
      showNotice('ok', 'Task removed.');
    } catch (err: any) {
      showNotice('err', err?.message || 'Delete failed.');
    }
  };

  const handleCreateManualGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!groupName.trim() || groupMemberIds.length === 0) return;
    setSavingGroup(true);
    try {
      const res = await callDashboardApi('create_task_group', {
        name: groupName.trim(),
        description: groupDesc.trim(),
        member_user_ids: groupMemberIds,
      });
      setGroupModalOpen(false);
      setGroupName('');
      setGroupDesc('');
      setGroupMemberIds([]);
      await fetchDashboard({ silent: true });
      showNotice('ok', res.message || 'Manual group created!');
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to create group.');
    } finally {
      setSavingGroup(false);
    }
  };

  const handleDeleteManualGroup = async (group: TaskGroupItem) => {
    if (!window.confirm(`Delete manual group "${group.name}"?`)) return;
    try {
      await callDashboardApi('delete_task_group', { group_id: group.id });
      setAssignGroupIds((prev) => prev.filter((id) => id !== group.id));
      await fetchDashboard({ silent: true });
      showNotice('ok', 'Manual group deleted.');
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to delete group.');
    }
  };

  // =========================================================================
  // DERIVED & FILTERED DATA
  // =========================================================================
  const userById = useMemo(() => {
    const map = new Map<string, DirectoryUser>();
    for (const u of data?.directory_users || []) map.set(u.id, u);
    return map;
  }, [data?.directory_users]);

  const groupNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const g of data?.task_groups || []) map.set(g.id, g.name);
    return map;
  }, [data?.task_groups]);

  const filteredTrackerDps = useMemo(() => {
    const dps = data?.distribution_tracker?.dps || [];
    const q = trackerSearch.trim().toLowerCase();
    return dps.filter((row) => {
      if (trackerFilter === 'pending' && row.pending_count === 0) return false;
      if (trackerFilter === 'submitted' && row.today_status !== 'submitted') return false;
      if (q) {
        const hit =
          row.dp_name.toLowerCase().includes(q) ||
          (row.dp_code || '').toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [data?.distribution_tracker?.dps, trackerFilter, trackerSearch]);

  const filteredManifestProgress = useMemo(() => {
    const list = data?.manifest_progress || [];
    if (progressStreamFilter === 'ALL') return list;
    return list.filter((m) => m.stream === progressStreamFilter);
  }, [data?.manifest_progress, progressStreamFilter]);

  const filteredTasks = useMemo(() => {
    const list = data?.tasks || [];
    const todayIso = data?.today_gmt6 || clientToday;
    const q = taskSearch.trim().toLowerCase();
    return list.filter((t) => {
      const isActive = t.status === 'pending' || t.status === 'in_progress';
      const isUrgent =
        isActive &&
        (t.priority === 'urgent' ||
          t.priority === 'high' ||
          Boolean(todayIso && t.due_date && t.due_date < todayIso));

      if (taskStatusFilter === 'active' && !isActive) return false;
      if (taskStatusFilter === 'urgent' && !isUrgent) return false;
      if (taskStatusFilter === 'pending' && t.status !== 'pending') return false;
      if (taskStatusFilter === 'in_progress' && t.status !== 'in_progress') return false;
      if (taskStatusFilter === 'solved' && t.status !== 'completed') return false;
      if (taskStatusFilter === 'cancelled' && t.status !== 'cancelled') return false;

      if (q) {
        const hit =
          t.title.toLowerCase().includes(q) ||
          (t.description || '').toLowerCase().includes(q) ||
          (t.assigned_by_name || '').toLowerCase().includes(q) ||
          (t.status_note || '').toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [data?.tasks, data?.today_gmt6, clientToday, taskStatusFilter, taskSearch]);

  const totalTaskPages = Math.max(1, Math.ceil(filteredTasks.length / taskPageSize));
  const safeTaskPage = Math.min(taskPage, totalTaskPages);
  const paginatedTasks = useMemo(() => {
    const startIdx = (safeTaskPage - 1) * taskPageSize;
    return filteredTasks.slice(startIdx, startIdx + taskPageSize);
  }, [filteredTasks, safeTaskPage, taskPageSize]);

  const autocompleteUserSuggestions = useMemo(() => {
    const list = data?.directory_users || [];
    const q = userPickerSearch.trim().toLowerCase();
    const unselected = list.filter((u) => !assignUserIds.includes(u.id));
    if (!q) return unselected.slice(0, 12);
    return unselected
      .filter(
        (u) =>
          u.name.toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q) ||
          (u.designation || '').toLowerCase().includes(q) ||
          u.role_name.toLowerCase().includes(q)
      )
      .slice(0, 15);
  }, [data?.directory_users, userPickerSearch, assignUserIds]);

  const filteredGroupUsers = useMemo(() => {
    const list = data?.directory_users || [];
    const q = groupUserSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (u) =>
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.designation || '').toLowerCase().includes(q) ||
        u.role_name.toLowerCase().includes(q)
    );
  }, [data?.directory_users, groupUserSearch]);

  const activePeriodLabel = data?.period?.label || selectedMonth;
  const currentSystemMonthYm = (data?.today_gmt6 || clientToday).slice(0, 7);
  const gridCols = data?.config?.gridColumns || 3;

  // =========================================================================
  // 1. LIVE ALERTS — COLLAPSED BY DEFAULT + DP-WISE FOLDABLE
  // =========================================================================
  const renderAlertCenterCard = (cardMeta: BuiltinCardMeta, wrapperCls: string) => {
    if (!data) return null;
    const st = cardMeta.settings || {};
    const scopedAlerts = data.alerts.filter((a) => {
      if (a.category === 'distribution' && st.showReportAlerts === false) return false;
      if (a.category === 'task' && st.showTaskAlerts === false) return false;
      if (a.category === 'stock' && st.showStockAlerts === false) return false;
      return true;
    });

    const filtered =
      alertCategoryFilter === 'all'
        ? scopedAlerts
        : scopedAlerts.filter((a) => a.category === alertCategoryFilter);

    const groupMap = new Map<
      string,
      { key: string; groupName: string; hasCritical: boolean; items: AlertItem[] }
    >();
    for (const a of filtered) {
      const key = a.dp_id || `cat_${a.category}`;
      const groupName =
        a.dp_name || (a.category === 'task' ? 'Team Tasks' : 'Warehouse Stock Alerts');
      let grp = groupMap.get(key);
      if (!grp) {
        grp = { key, groupName, hasCritical: false, items: [] };
        groupMap.set(key, grp);
      }
      if (a.severity === 'critical') grp.hasCritical = true;
      grp.items.push(a);
    }
    const groupedAlerts = Array.from(groupMap.values());

    const totalAlerts = scopedAlerts.length;
    const reportAlerts = scopedAlerts.filter((a) => a.category === 'distribution').length;
    const taskAlerts = scopedAlerts.filter((a) => a.category === 'task').length;
    const stockAlerts = scopedAlerts.filter((a) => a.category === 'stock').length;
    const headerGrad =
      st.headerGradient ||
      (totalAlerts > 0
        ? 'from-slate-950 via-rose-950 to-slate-900'
        : 'from-emerald-950 via-teal-950 to-slate-900');

    return (
      <section
        key={cardMeta.id}
        id="alert-center-section"
        className={`${wrapperCls} bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden`}
      >
        <div
          onClick={() => setAlertsPanelOpen((v) => !v)}
          className={`px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 cursor-pointer transition select-none bg-gradient-to-r ${headerGrad} text-white`}
        >
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <span
              className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                totalAlerts > 0
                  ? 'bg-rose-500/25 border border-rose-400/40 text-rose-300'
                  : 'bg-emerald-500/25 border border-emerald-400/40 text-emerald-300'
              }`}
            >
              <Bell size={14} />
            </span>
            <span className="text-xs sm:text-sm font-black tracking-tight">{cardMeta.title}</span>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white/10 text-slate-200 border border-white/15">
              {activePeriodLabel}
            </span>
            <span
              className={`px-2 py-0.5 rounded-full text-[10.5px] font-black ${
                totalAlerts > 0 ? 'bg-rose-600 text-white' : 'bg-emerald-500 text-slate-950'
              }`}
            >
              {totalAlerts === 0 ? 'All Clear' : `${totalAlerts} Active`}
            </span>

            {totalAlerts > 0 && (
              <div className="hidden sm:flex items-center gap-1.5 text-[10.5px] font-bold">
                {reportAlerts > 0 && (
                  <span className="px-2 py-0.5 rounded-md bg-rose-500/20 text-rose-200 border border-rose-400/30">
                    Reports: {reportAlerts}
                  </span>
                )}
                {taskAlerts > 0 && (
                  <span className="px-2 py-0.5 rounded-md bg-amber-500/20 text-amber-200 border border-amber-400/30">
                    Tasks: {taskAlerts}
                  </span>
                )}
                {stockAlerts > 0 && (
                  <span className="px-2 py-0.5 rounded-md bg-cyan-500/20 text-cyan-200 border border-cyan-400/30">
                    Stock: {stockAlerts}
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5 text-[11px] font-extrabold text-slate-200">
            <span>{alertsPanelOpen ? 'Collapse' : 'Expand Alerts'}</span>
            {alertsPanelOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </div>
        </div>

        {alertsPanelOpen && (
          <div className="p-3 sm:p-4 bg-slate-50/70 space-y-2.5 animate-in fade-in duration-150">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex rounded-xl bg-white p-0.5 border border-slate-200 text-[11px]">
                {(
                  [
                    { id: 'all', label: `All (${totalAlerts})` },
                    { id: 'distribution', label: `Reports (${reportAlerts})` },
                    { id: 'task', label: `Tasks (${taskAlerts})` },
                    { id: 'stock', label: `Stock (${stockAlerts})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setAlertCategoryFilter(tab.id)}
                    className={`px-2.5 py-1 rounded-lg font-extrabold transition cursor-pointer ${
                      alertCategoryFilter === tab.id
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {groupedAlerts.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const anyClosed = groupedAlerts.some((g) => !expandedAlertGroups[g.key]);
                    const next: Record<string, boolean> = {};
                    for (const g of groupedAlerts) next[g.key] = anyClosed;
                    setExpandedAlertGroups(next);
                  }}
                  className="text-[11px] font-extrabold text-indigo-700 hover:underline cursor-pointer"
                >
                  {groupedAlerts.some((g) => !expandedAlertGroups[g.key])
                    ? 'Expand All Groups'
                    : 'Collapse All Groups'}
                </button>
              )}
            </div>

            {groupedAlerts.length === 0 ? (
              <div className="py-4 px-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold text-center">
                ✓ No active alerts in {activePeriodLabel}.
              </div>
            ) : (
              <div className="divide-y divide-slate-200 bg-white rounded-xl border border-slate-200 overflow-hidden">
                {groupedAlerts.map((grp) => {
                  const isOpen = Boolean(expandedAlertGroups[grp.key]);
                  const firstAction = grp.items[0];
                  return (
                    <div key={grp.key}>
                      <div className="px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 hover:bg-slate-50 transition">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedAlertGroups((prev) => ({
                              ...prev,
                              [grp.key]: !prev[grp.key],
                            }))
                          }
                          className="flex items-center gap-2 text-left flex-1 min-w-0 cursor-pointer"
                        >
                          <span className="text-slate-400 shrink-0">
                            {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                          </span>
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${
                              grp.hasCritical ? 'bg-rose-600' : 'bg-amber-500'
                            }`}
                          />
                          <span className="font-black text-xs text-slate-900">{grp.groupName}</span>
                          <span className="text-[10px] font-extrabold px-2 py-0.2 rounded-full bg-rose-50 text-rose-700 border border-rose-200 shrink-0">
                            {grp.items.length === 1
                              ? grp.items[0].title
                              : `${grp.items.length} alerts`}
                          </span>
                        </button>

                        {firstAction &&
                          (firstAction.action_href.startsWith('#') ? (
                            <a
                              href={firstAction.action_href}
                              className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-indigo-700 text-white text-[10.5px] font-black shrink-0"
                            >
                              {firstAction.action_label} →
                            </a>
                          ) : (
                            <Link
                              href={firstAction.action_href}
                              className="px-2.5 py-1 rounded-lg bg-gradient-to-r from-rose-600 to-orange-500 hover:brightness-110 text-white text-[10.5px] font-black shrink-0"
                            >
                              {firstAction.action_label} →
                            </Link>
                          ))}
                      </div>

                      {isOpen && (
                        <div className="px-4 py-2.5 bg-slate-50/80 border-t border-slate-100 space-y-2">
                          {grp.items.map((item) => (
                            <div
                              key={item.id}
                              className="flex flex-wrap items-center justify-between gap-2 text-xs"
                            >
                              <div className="min-w-0 flex-1 space-y-1">
                                <p className="font-bold text-slate-800">{item.title}</p>
                                {item.pending_dates && item.pending_dates.length > 0 ? (
                                  <div className="flex flex-wrap gap-1">
                                    {item.pending_dates.map((dt) => (
                                      <Link
                                        key={dt}
                                        href={`/distribution/report?dpId=${encodeURIComponent(
                                          item.dp_id || ''
                                        )}&date=${encodeURIComponent(dt)}`}
                                        className="px-2 py-0.5 rounded-full bg-gradient-to-r from-rose-600 to-orange-500 text-white text-[10px] font-black hover:scale-105 transition-transform"
                                      >
                                        {formatShortDate(dt)}
                                      </Link>
                                    ))}
                                  </div>
                                ) : (
                                  <p className="text-[11px] text-slate-500">{item.detail}</p>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>
    );
  };

  // =========================================================================
  // 2. QUICK OPERATIONAL COUNTERS (DYNAMIC COLUMNS)
  // =========================================================================
  const renderQuickCountersCard = (cardMeta: BuiltinCardMeta, wrapperCls: string) => {
    if (!data) return null;
    const m = data.metrics;
    const st = cardMeta.settings || {};

    const cards = [
      {
        enabled: st.showLpgCounter !== false,
        label: 'Running LPG Manifests',
        value: (m.running_lpg_manifests || 0).toLocaleString(),
        sub: `Period: ${activePeriodLabel}`,
        gradient: 'from-orange-600 via-amber-500 to-rose-500',
        icon: Flame,
        href: '/distribution/manifests',
      },
      {
        enabled: st.showNfiCounter !== false,
        label: 'Running NFI Manifests',
        value: (m.running_nfi_manifests || 0).toLocaleString(),
        sub: `Total Active: ${(m.total_active_manifests || 0).toLocaleString()}`,
        gradient: 'from-emerald-600 via-teal-500 to-cyan-500',
        icon: ClipboardList,
        href: '/distribution/manifests',
      },
      {
        enabled: st.showStockCounter !== false,
        label: 'Available NFI Items',
        value: (m.available_nfi_items_count || 0).toLocaleString(),
        sub: `${(m.available_nfi_units || 0).toLocaleString()} Units in WH`,
        gradient: 'from-indigo-600 via-blue-600 to-cyan-600',
        icon: Package,
        href: '/warehouse/stock',
      },
      {
        enabled: st.showPendingCounter !== false,
        label: 'Pending Report Days',
        value: (m.pending_report_days_total || 0).toLocaleString(),
        sub: `${activePeriodLabel} • ${m.total_accessible_dps || 0} DP`,
        gradient:
          (m.pending_report_days_total || 0) > 0
            ? 'from-rose-600 via-red-600 to-orange-500'
            : 'from-emerald-600 to-teal-600',
        icon: AlertTriangle,
        href: '/distribution/report',
      },
      {
        enabled: st.showTaskCounter !== false,
        label: 'Open Team Tasks',
        value: (m.open_tasks_count || 0).toLocaleString(),
        sub: `${m.urgent_tasks_count || 0} Urgent • ${m.solved_tasks_count || 0} Solved`,
        gradient: 'from-violet-600 via-purple-600 to-indigo-600',
        icon: ListTodo,
        href: '#task-manager-section',
      },
    ].filter((c) => c.enabled);

    if (cards.length === 0) return null;

    return (
      <section
        key={cardMeta.id}
        className={`${wrapperCls} grid ${getCounterGridColsClass(st.counterCols)} gap-3`}
      >
        {cards.map((c) => {
          const IconComp = c.icon;
          const inner = (
            <div
              className={`h-full rounded-2xl px-4 py-3 text-white bg-gradient-to-br ${c.gradient} shadow-sm hover:shadow-lg hover:-translate-y-0.5 transition-all relative overflow-hidden`}
            >
              <div className="absolute -right-3 -bottom-3 opacity-15 pointer-events-none">
                <IconComp size={56} />
              </div>
              <div className="relative z-10 flex items-center justify-between gap-2">
                <span className="text-[10px] font-black uppercase tracking-wider text-white/90 truncate">
                  {c.label}
                </span>
                <IconComp size={14} className="opacity-85 shrink-0" />
              </div>
              <div className="relative z-10 flex items-baseline justify-between gap-2 mt-1.5">
                <span className="text-2xl sm:text-3xl font-black tabular-nums leading-none">
                  {c.value}
                </span>
                <span className="text-[10.5px] font-bold text-white/90 truncate">{c.sub}</span>
              </div>
            </div>
          );

          return c.href.startsWith('#') ? (
            <a key={c.label} href={c.href} className="block">
              {inner}
            </a>
          ) : (
            <Link key={c.label} href={c.href} className="block">
              {inner}
            </Link>
          );
        })}
      </section>
    );
  };

  // =========================================================================
  // 3. DISTRIBUTION REPORT TRACKER — FULL DP NAME + ULTRA-COMPACT 2-LINE ROWS
  // =========================================================================
  const renderDistributionTrackerCard = (cardMeta: BuiltinCardMeta, wrapperCls: string) => {
    if (!data) return null;
    const tracker = data.distribution_tracker;
    const st = cardMeta.settings || {};
    const headerGrad = st.headerGradient || 'from-slate-950 via-indigo-950 to-blue-950';
    const rowTheme = st.rowTheme || 'vibrant';
    const density = st.layoutDensity || 'compact_2line';
    const rowPadCls =
      st.rowPadding === 'relaxed'
        ? 'px-4 py-3.5'
        : st.rowPadding === 'normal'
        ? 'px-3.5 py-2.5'
        : 'px-3 py-2';

    const vibrantRowTints = [
      'from-white via-rose-50/45 to-orange-50/35 border-rose-200/90 hover:border-rose-400',
      'from-white via-amber-50/45 to-rose-50/30 border-amber-200/90 hover:border-amber-400',
      'from-white via-indigo-50/45 to-sky-50/35 border-indigo-200/90 hover:border-indigo-400',
      'from-white via-fuchsia-50/35 to-rose-50/35 border-pink-200/90 hover:border-pink-400',
    ];

    return (
      <section
        key={cardMeta.id}
        className={`${wrapperCls} bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden`}
      >
        <div
          className={`px-4 py-2.5 bg-gradient-to-r ${headerGrad} text-white flex flex-wrap items-center justify-between gap-2.5`}
        >
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-xl bg-white/15 border border-white/20 text-cyan-300 flex items-center justify-center shrink-0">
              <CalendarCheck2 size={16} />
            </span>
            <div>
              <h2 className="text-sm font-black tracking-tight flex flex-wrap items-center gap-2">
                <span>{cardMeta.title}</span>
                <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-cyan-400/20 text-cyan-200 border border-cyan-400/35">
                  {tracker.period_label}
                </span>
              </h2>
              <p className="text-[10.5px] text-indigo-200/85 font-semibold">
                {st.subtitle ||
                  `Checked window: ${formatShortDate(tracker.period_start)} → ${formatShortDate(
                    tracker.period_end
                  )} • Holidays automatically excluded`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {tracker.total_pending_days > 0 ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-gradient-to-r from-rose-600 to-orange-500 text-white text-[11px] font-black shadow-xs">
                <AlertTriangle size={12} />
                <span>{tracker.total_pending_days} Pending Days</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500 text-slate-950 text-[11px] font-black">
                <CheckCircle2 size={12} />
                <span>All Up to Date</span>
              </span>
            )}

            <Link
              href="/distribution/report"
              className="inline-flex items-center gap-1 px-3 py-1 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black transition shadow-xs"
            >
              <span>Submit Report</span>
              <ArrowRight size={12} />
            </Link>
          </div>
        </div>

        {/* Filter & Holidays Strip */}
        <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            {tracker.dps.length > 1 && (
              <>
                <div className="relative w-48">
                  <Search
                    size={12}
                    className="text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  />
                  <input
                    type="text"
                    value={trackerSearch}
                    onChange={(e) => setTrackerSearch(e.target.value)}
                    placeholder="Search DP name or code..."
                    className="w-full pl-7 pr-2.5 py-1 rounded-lg bg-white border border-slate-300 text-[11px] font-bold outline-none focus:border-indigo-500"
                  />
                </div>
                <div className="inline-flex rounded-lg bg-white p-0.5 border border-slate-200 text-[10.5px]">
                  {(
                    [
                      { id: 'all', label: `All (${tracker.dps.length})` },
                      {
                        id: 'pending',
                        label: `Pending (${tracker.dps.filter((d) => d.pending_count > 0).length})`,
                      },
                      { id: 'submitted', label: `Done (${tracker.submitted_today_dps})` },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setTrackerFilter(opt.id)}
                      className={`px-2 py-0.5 rounded-md font-extrabold cursor-pointer ${
                        trackerFilter === opt.id
                          ? opt.id === 'pending'
                            ? 'bg-rose-600 text-white'
                            : 'bg-slate-900 text-white'
                          : 'text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>

          {tracker.holidays.length > 0 && (
            <div className="flex flex-wrap items-center gap-1 text-[10px]">
              <span className="font-black text-violet-800 uppercase">🗓️ Period Holidays:</span>
              {tracker.holidays.slice(0, 5).map((h) => (
                <span
                  key={`${h.date}_${h.name}`}
                  className="px-2 py-0.5 rounded-full bg-violet-100 text-violet-900 border border-violet-200 font-bold"
                >
                  {formatShortDate(h.date)} • {h.name}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Compact Full-Name DP Rows (2 Lines Max — Zero Truncation!) */}
        <div className="p-2.5 sm:p-3 bg-slate-100/75 space-y-2">
          {filteredTrackerDps.length === 0 ? (
            <div className="p-6 text-center text-xs font-bold text-slate-500 bg-white rounded-xl border border-slate-200">
              No Distribution Points match this filter.
            </div>
          ) : (
            filteredTrackerDps.map((dp, idx) => {
              const showHol = Boolean(expandedHolidaysByDp[dp.dp_id]);
              const hasPending = dp.pending_count > 0;
              const holidayCount = dp.holiday_days.length;
              const holidayLabel = `${holidayCount} ${holidayCount === 1 ? 'Holiday' : 'Holidays'}`;

              const rowSurface =
                rowTheme === 'minimal'
                  ? 'bg-white border-slate-200 hover:border-indigo-300'
                  : rowTheme === 'striped'
                  ? idx % 2 === 0
                    ? 'bg-white border-slate-200 hover:border-indigo-300'
                    : 'bg-indigo-50/45 border-indigo-200/70 hover:border-indigo-400'
                  : !hasPending
                  ? 'bg-gradient-to-r from-emerald-50/75 via-teal-50/35 to-white border-emerald-200 hover:border-emerald-400'
                  : `bg-gradient-to-r ${vibrantRowTints[idx % vibrantRowTints.length]}`;

              const leftBarCls = !hasPending
                ? 'border-l-emerald-500'
                : dp.today_status === 'holiday'
                ? 'border-l-violet-500'
                : 'border-l-rose-600';

              return (
                <div
                  key={dp.dp_id}
                  className={`rounded-xl border border-l-4 ${leftBarCls} ${rowSurface} ${rowPadCls} shadow-2xs hover:shadow-sm transition-all space-y-1.5`}
                >
                  {density === 'split_boxes' ? (
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                          <span
                            className={`px-2 py-0.5 rounded-lg text-white text-[10px] font-black shrink-0 ${
                              !hasPending
                                ? 'bg-gradient-to-r from-emerald-600 to-teal-600'
                                : 'bg-gradient-to-r from-rose-600 to-orange-500'
                            }`}
                          >
                            {dp.dp_code || `#${idx + 1}`}
                          </span>
                          <span className="font-black text-slate-900 text-xs sm:text-sm">
                            {dp.dp_name}
                          </span>
                          {st.showHolidaysBadge !== false && holidayCount > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedHolidaysByDp((prev) => ({
                                  ...prev,
                                  [dp.dp_id]: !prev[dp.dp_id],
                                }))
                              }
                              className="inline-flex items-center gap-0.5 text-[10px] font-black px-2 py-0.5 rounded-full bg-violet-100 hover:bg-violet-200 text-violet-900 border border-violet-300 cursor-pointer"
                            >
                              🗓️ {holidayLabel}
                              {showHol ? <ChevronUp size={10} /> : <ChevronDown size={10} />}
                            </button>
                          )}
                        </div>
                        <Link
                          href={`/distribution/report?dpId=${encodeURIComponent(dp.dp_id)}${
                            dp.pending_days[0]
                              ? `&date=${encodeURIComponent(dp.pending_days[0].date)}`
                              : ''
                          }`}
                          className={`inline-flex items-center gap-1 px-3 py-1 rounded-lg text-[11px] font-black shadow-2xs ${
                            hasPending
                              ? 'bg-gradient-to-r from-rose-600 to-orange-500 text-white'
                              : 'bg-emerald-600 text-white'
                          }`}
                        >
                          <span>{hasPending ? 'Submit Now' : 'View / Add'}</span>
                          <ArrowRight size={11} />
                        </Link>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-12 gap-2">
                        <div className="md:col-span-7 px-2.5 py-1.5 rounded-lg bg-white/85 border border-slate-200/80 flex flex-wrap items-center gap-1">
                          <span className="text-[9.5px] font-black uppercase text-rose-700 mr-1">
                            Pending ({dp.pending_count}):
                          </span>
                          {dp.pending_days.length === 0 ? (
                            <span className="text-[10.5px] font-black text-emerald-700">
                              ✓ None
                            </span>
                          ) : (
                            dp.pending_days.map((pd) => (
                              <Link
                                key={pd.date}
                                href={`/distribution/report?dpId=${encodeURIComponent(
                                  dp.dp_id
                                )}&date=${encodeURIComponent(pd.date)}`}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-gradient-to-r from-rose-600 via-red-600 to-orange-500 text-white text-[10px] font-black hover:brightness-110"
                              >
                                <span>{formatShortDate(pd.date)}</span>
                                {pd.is_today && (
                                  <span className="text-[8px] bg-black/25 px-1 rounded-full">
                                    TODAY
                                  </span>
                                )}
                              </Link>
                            ))
                          )}
                        </div>
                        {st.showLast5 !== false && (
                          <div className="md:col-span-5 px-2.5 py-1.5 rounded-lg bg-white/85 border border-slate-200/80 flex flex-wrap items-center gap-1">
                            <span className="text-[9.5px] font-black uppercase text-emerald-800 mr-1">
                              Last 5 ({dp.submitted_count_in_period ?? dp.last_5_submitted.length}):
                            </span>
                            {dp.last_5_submitted.length === 0 ? (
                              <span className="text-[10px] font-bold text-slate-400">None</span>
                            ) : (
                              dp.last_5_submitted.map((dt, sIdx) => (
                                <span
                                  key={dt}
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${
                                    sIdx === 0
                                      ? 'bg-emerald-600 text-white border-emerald-600'
                                      : 'bg-emerald-50 text-emerald-900 border-emerald-200'
                                  }`}
                                >
                                  {formatShortDate(dt)}
                                </span>
                              ))
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    <>
                      {/* LINE 1: Full DP Name (NEVER Truncated!) + Status + Holidays + Submit Button */}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                          <span
                            className={`px-2 py-0.5 rounded-lg text-white text-[10px] font-black shrink-0 shadow-2xs ${
                              !hasPending
                                ? 'bg-gradient-to-r from-emerald-600 to-teal-600'
                                : 'bg-gradient-to-r from-rose-600 to-orange-500'
                            }`}
                          >
                            {dp.dp_code || `#${idx + 1}`}
                          </span>
                          <h3 className="font-black text-slate-900 text-xs sm:text-[13.5px] leading-snug">
                            {dp.dp_name}
                          </h3>
                          {dp.today_status === 'submitted' && (
                            <span className="text-[9.5px] font-black px-2 py-0.2 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                              ✓ Up to Date
                            </span>
                          )}
                          {dp.today_status === 'holiday' && (
                            <span className="text-[9.5px] font-black px-2 py-0.2 rounded-full bg-violet-100 text-violet-900 border border-violet-200">
                              🗓️ {dp.today_holiday_name || 'Holiday'}
                            </span>
                          )}
                          {dp.today_status === 'pending' && (
                            <span className="text-[9.5px] font-black px-2 py-0.2 rounded-full bg-rose-100 text-rose-800 border border-rose-200">
                              ● {dp.pending_count} Pending
                            </span>
                          )}
                          {st.showHolidaysBadge !== false && holidayCount > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedHolidaysByDp((prev) => ({
                                  ...prev,
                                  [dp.dp_id]: !prev[dp.dp_id],
                                }))
                              }
                              className="inline-flex items-center gap-0.5 text-[9.5px] font-black px-2 py-0.2 rounded-full bg-violet-100 hover:bg-violet-200 text-violet-900 border border-violet-300 cursor-pointer transition"
                            >
                              <span>🗓️ {holidayLabel}</span>
                              {showHol ? <ChevronUp size={10} /> : <ChevronDown size={10} />}
                            </button>
                          )}
                        </div>

                        <Link
                          href={`/distribution/report?dpId=${encodeURIComponent(dp.dp_id)}${
                            dp.pending_days[0]
                              ? `&date=${encodeURIComponent(dp.pending_days[0].date)}`
                              : ''
                          }`}
                          className={`inline-flex items-center gap-1 px-3 py-1 rounded-lg text-[11px] font-black shadow-xs transition active:scale-95 shrink-0 ${
                            hasPending
                              ? 'bg-gradient-to-r from-rose-600 via-red-600 to-orange-500 hover:brightness-110 text-white'
                              : 'bg-gradient-to-r from-emerald-600 to-teal-600 hover:brightness-110 text-white'
                          }`}
                        >
                          <span>{hasPending ? 'Submit Now' : 'View / Add'}</span>
                          <ArrowRight size={11} />
                        </Link>
                      </div>

                      {/* LINE 2: Inline Pending Working Days + Last 5 Submitted */}
                      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 pt-1 border-t border-slate-200/60 text-[10.5px]">
                        <div className="flex flex-wrap items-center gap-1">
                          <span className="text-[9.5px] font-black uppercase text-rose-700 mr-0.5">
                            Pending ({dp.pending_count}):
                          </span>
                          {dp.pending_days.length === 0 ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-black text-[10px]">
                              <CheckCircle2 size={10} /> All Submitted
                            </span>
                          ) : (
                            dp.pending_days.map((pd) => (
                              <Link
                                key={pd.date}
                                href={`/distribution/report?dpId=${encodeURIComponent(
                                  dp.dp_id
                                )}&date=${encodeURIComponent(pd.date)}`}
                                title={`Submit report for ${dp.dp_name} on ${pd.date}`}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-gradient-to-r from-rose-600 via-red-600 to-orange-500 text-white text-[10px] font-black shadow-2xs hover:brightness-110 hover:-translate-y-0.5 transition-all"
                              >
                                <span>{formatShortDate(pd.date)}</span>
                                {pd.is_today && (
                                  <span className="text-[8px] bg-black/25 px-1 rounded-full">
                                    TODAY
                                  </span>
                                )}
                              </Link>
                            ))
                          )}
                        </div>

                        {st.showLast5 !== false && (
                          <div className="flex flex-wrap items-center gap-1">
                            <span className="text-[9.5px] font-black uppercase text-emerald-800 mr-0.5">
                              Last 5 ({dp.submitted_count_in_period ?? dp.last_5_submitted.length}):
                            </span>
                            {dp.last_5_submitted.length === 0 ? (
                              <span className="text-[10px] font-bold text-slate-400 italic">
                                None
                              </span>
                            ) : (
                              dp.last_5_submitted.map((dt, sIdx) => (
                                <span
                                  key={dt}
                                  className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${
                                    sIdx === 0
                                      ? 'bg-emerald-600 text-white border-emerald-600'
                                      : 'bg-emerald-50 text-emerald-900 border-emerald-200'
                                  }`}
                                >
                                  <CheckCircle2 size={9} />
                                  <span>{formatShortDate(dt)}</span>
                                </span>
                              ))
                            )}
                          </div>
                        )}
                      </div>
                    </>
                  )}

                  {showHol && dp.holiday_days.length > 0 && (
                    <div className="pt-1.5 border-t border-violet-200/70 flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] font-black uppercase text-violet-900">
                        Excluded Holidays ({holidayCount}):
                      </span>
                      {dp.holiday_days.map((hd) => (
                        <span
                          key={hd.date}
                          className="px-2 py-0.5 rounded-full bg-violet-100 text-violet-900 border border-violet-200 text-[10px] font-bold"
                        >
                          🗓️ {formatShortDate(hd.date)} — {hd.name}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </section>
    );
  };

  // =========================================================================
  // 4. MANIFEST PROGRESS (MANIFEST TARGET vs HH ACHIEVEMENT + DISTRIBUTED-ONLY ITEMS)
  // =========================================================================
  const renderManifestProgressCard = (cardMeta: BuiltinCardMeta, wrapperCls: string) => {
    if (!data) return null;
    const st = cardMeta.settings || {};
    const headerGrad = st.headerGradient || 'from-slate-950 via-emerald-950 to-teal-950';
    const allowDrilldown = st.enableProductDrilldown !== false;
    const prodGridCls = getProductGridColsClass(st.productGridCols);

    return (
      <section
        key={cardMeta.id}
        className={`${wrapperCls} bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden`}
      >
        <div
          className={`px-4 py-2.5 bg-gradient-to-r ${headerGrad} text-white flex flex-wrap items-center justify-between gap-2`}
        >
          <div className="flex items-center gap-2">
            <TrendingUp size={17} className="text-emerald-300 shrink-0" />
            <div>
              <h2 className="text-sm font-black tracking-tight flex flex-wrap items-center gap-2">
                <span>{cardMeta.title}</span>
                <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-white/15 text-emerald-200">
                  {activePeriodLabel}
                </span>
              </h2>
              <p className="text-[10.5px] text-emerald-200/80 font-semibold">
                {st.subtitle ||
                  'Manifest Target vs Distributed HH • Expand DP to view Manifests & Distributed Product Items'}
              </p>
            </div>
          </div>

          <div className="inline-flex rounded-xl bg-white/10 p-0.5 border border-white/15 text-[11px]">
            {(['ALL', 'LPG', 'NFI'] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setProgressStreamFilter(s)}
                className={`px-2.5 py-1 rounded-lg font-extrabold cursor-pointer ${
                  progressStreamFilter === s
                    ? 'bg-emerald-500 text-slate-950'
                    : 'text-emerald-100 hover:bg-white/15'
                }`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        <div className="divide-y divide-slate-100">
          {filteredManifestProgress.length === 0 ? (
            <div className="p-6 text-center text-xs font-bold text-slate-500">
              No active manifest progress records found for {activePeriodLabel}.
            </div>
          ) : (
            filteredManifestProgress.map((item) => {
              const isExpanded = Boolean(expandedManifestTypes[item.manifest_type]);
              const isLpg = item.stream === 'LPG';

              return (
                <div key={item.manifest_type} className="bg-white">
                  <div className="px-3.5 py-2.5 flex flex-col lg:flex-row lg:items-center gap-2.5 hover:bg-slate-50/80 transition">
                    <div className="flex items-center gap-2 lg:w-[270px] shrink-0 min-w-0">
                      <span
                        className={`text-[9px] font-black uppercase px-1.5 py-0.5 rounded text-white shrink-0 ${
                          isLpg ? 'bg-orange-600' : 'bg-emerald-600'
                        }`}
                      >
                        {item.stream}
                      </span>
                      <span className="font-black text-slate-900 text-xs sm:text-[13px] truncate">
                        {item.manifest_type}
                      </span>
                      {item.is_lpg_refill && (item.backlog || 0) > 0 && (
                        <span
                          className="text-[9.5px] font-black px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-200 shrink-0"
                          title={`Setup Target: ${(item.base_target || 0).toLocaleString()} + Backlog: ${(item.backlog || 0).toLocaleString()}`}
                        >
                          +{(item.backlog || 0).toLocaleString()} Backlog
                        </span>
                      )}
                    </div>

                    <div className="flex-1 flex items-center gap-2.5 min-w-0">
                      <div className="flex-1 h-2.5 rounded-full bg-slate-200 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${
                            item.pct >= 100
                              ? 'bg-emerald-500'
                              : isLpg
                              ? 'bg-gradient-to-r from-orange-500 via-amber-500 to-indigo-600'
                              : 'bg-gradient-to-r from-indigo-600 to-emerald-500'
                          }`}
                          style={{ width: `${Math.min(100, item.pct)}%` }}
                        />
                      </div>
                      <span className="text-xs font-black text-slate-900 tabular-nums w-12 text-right shrink-0">
                        {item.pct}%
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between lg:justify-end gap-2 text-[11px] tabular-nums shrink-0">
                      <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200 font-black">
                        {item.achieved.toLocaleString()}
                        <span className="text-slate-400 font-bold">
                          {' '}
                          / {item.target.toLocaleString()} HH
                        </span>
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-900 border border-amber-200 font-bold">
                        Pending: {item.remaining.toLocaleString()}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedManifestTypes((prev) => ({
                            ...prev,
                            [item.manifest_type]: !prev[item.manifest_type],
                          }))
                        }
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10.5px] font-black border transition cursor-pointer ${
                          isExpanded
                            ? 'bg-indigo-600 text-white border-indigo-600'
                            : 'bg-indigo-50 text-indigo-800 border-indigo-200 hover:bg-indigo-100'
                        }`}
                      >
                        <span>DPs ({item.by_dp.length})</span>
                        {isExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                      </button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="bg-indigo-50/35 border-t border-indigo-100 px-3.5 py-2 space-y-1.5">
                      {item.by_dp.map((dp) => {
                        const dpDrillKey = `${item.manifest_type}__${dp.dp_id}`;
                        const isDpManifestOpen = Boolean(expandedDpManifests[dpDrillKey]);
                        const dpManifests = dp.manifests || [];
                        const totalProductsCount = dpManifests.reduce(
                          (s, mf) => s + (mf.items?.length || 0),
                          0
                        );

                        return (
                          <div
                            key={dp.dp_id}
                            className="rounded-xl bg-white border border-indigo-100/90 overflow-hidden shadow-2xs"
                          >
                            <div className="px-3 py-2 flex flex-col md:flex-row md:items-center gap-2 text-[11px]">
                              <div className="md:w-[260px] shrink-0 font-extrabold text-slate-900 flex items-center gap-1.5">
                                <MapPin size={12} className="text-indigo-500 shrink-0" />
                                <span>{dp.dp_name}</span>
                              </div>

                              <div className="flex-1 flex items-center gap-2 min-w-0">
                                <div className="flex-1 h-2 rounded-full bg-slate-200 overflow-hidden">
                                  <div
                                    className={`h-full rounded-full ${
                                      dp.pct >= 100
                                        ? 'bg-emerald-500'
                                        : isLpg
                                        ? 'bg-orange-500'
                                        : 'bg-indigo-600'
                                    }`}
                                    style={{ width: `${Math.min(100, dp.pct)}%` }}
                                  />
                                </div>
                                <span className="font-black text-indigo-800 tabular-nums w-11 text-right shrink-0">
                                  {dp.pct}%
                                </span>
                              </div>

                              <div className="flex flex-wrap items-center gap-1.5 tabular-nums shrink-0 text-[10.5px]">
                                <span className="font-bold text-slate-700">
                                  Ach:{' '}
                                  <strong className="text-emerald-700">
                                    {dp.achieved.toLocaleString()}
                                  </strong>{' '}
                                  / <strong>{dp.target.toLocaleString()} HH</strong>
                                </span>
                                {item.is_lpg_refill && (
                                  <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-amber-50 border border-amber-200 text-amber-900">
                                    Setup {(dp.base_target || 0).toLocaleString()} + Bklg{' '}
                                    {(dp.backlog || 0).toLocaleString()}
                                  </span>
                                )}
                                <span className="font-bold text-amber-800">
                                  Pending: {dp.remaining.toLocaleString()}
                                </span>

                                {allowDrilldown && dpManifests.length > 0 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedDpManifests((prev) => ({
                                        ...prev,
                                        [dpDrillKey]: !prev[dpDrillKey],
                                      }))
                                    }
                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-black border transition cursor-pointer ${
                                      isDpManifestOpen
                                        ? 'bg-slate-900 text-white border-slate-900'
                                        : 'bg-cyan-50 text-cyan-900 border-cyan-200 hover:bg-cyan-100'
                                    }`}
                                  >
                                    <Box size={10} />
                                    <span>
                                      Manifests ({dpManifests.length})
                                      {totalProductsCount > 0 ? ` • ${totalProductsCount} Items` : ''}
                                    </span>
                                    {isDpManifestOpen ? (
                                      <ChevronUp size={11} />
                                    ) : (
                                      <ChevronDown size={11} />
                                    )}
                                  </button>
                                )}
                              </div>
                            </div>

                            {allowDrilldown && isDpManifestOpen && dpManifests.length > 0 && (
                              <div className="px-3.5 py-2.5 bg-slate-50 border-t border-slate-200/80 space-y-2">
                                {dpManifests.map((mf) => {
                                  const pendingVal = mf.pending ?? mf.remaining ?? 0;
                                  return (
                                    <div
                                      key={mf.id}
                                      className="rounded-xl bg-white border border-slate-200 p-2.5 space-y-2"
                                    >
                                      <div className="space-y-1.5">
                                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                                          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                                            <span className="px-1.5 py-0.2 rounded bg-indigo-100 text-indigo-900 font-black text-[9.5px] uppercase">
                                              Manifest
                                            </span>
                                            <span className="font-black text-slate-900 break-words">
                                              {mf.title}
                                            </span>
                                            {(mf.valid_from || mf.valid_to) && (
                                              <span className="text-[10px] font-semibold text-slate-400">
                                                ({formatShortDate(mf.valid_from)} →{' '}
                                                {formatShortDate(mf.valid_to)})
                                              </span>
                                            )}
                                          </div>

                                          <div className="flex flex-wrap items-center gap-1.5 tabular-nums shrink-0 text-[10.5px]">
                                            <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-800 border border-slate-200 font-bold">
                                              Target: <strong>{mf.target.toLocaleString()} HH</strong>
                                            </span>
                                            <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200 font-black">
                                              Distributed HH: {mf.achieved.toLocaleString()}
                                            </span>
                                            <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-900 border border-amber-200 font-bold">
                                              Pending: {pendingVal.toLocaleString()}
                                            </span>
                                            <span className="px-2 py-0.5 rounded-md bg-indigo-600 text-white font-black">
                                              {mf.pct}%
                                            </span>
                                          </div>
                                        </div>

                                        <div className="w-full h-1.5 rounded-full bg-slate-200 overflow-hidden">
                                          <div
                                            className={`h-full rounded-full ${
                                              mf.pct >= 100
                                                ? 'bg-emerald-500'
                                                : 'bg-gradient-to-r from-indigo-600 to-cyan-500'
                                            }`}
                                            style={{ width: `${Math.min(100, mf.pct)}%` }}
                                          />
                                        </div>
                                      </div>

                                      {mf.items && mf.items.length > 0 ? (
                                        <div className="pt-1.5 border-t border-slate-100 space-y-1">
                                          <span className="block text-[9.5px] font-black uppercase tracking-wider text-slate-400">
                                            Distributed Items ({mf.items.length})
                                          </span>
                                          <div className={`grid grid-cols-1 ${prodGridCls} gap-1.5`}>
                                            {mf.items.map((prod) => (
                                              <div
                                                key={prod.product_id}
                                                className="px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200/90 flex items-center justify-between gap-2 text-[10.5px]"
                                              >
                                                <span className="font-extrabold text-slate-800 flex items-center gap-1.5 min-w-0">
                                                  <Package
                                                    size={11}
                                                    className="text-emerald-600 shrink-0"
                                                  />
                                                  <span className="truncate">
                                                    {prod.product_name}
                                                  </span>
                                                </span>
                                                <span className="px-2 py-0.5 rounded-md bg-emerald-100/80 text-emerald-900 font-black tabular-nums shrink-0 text-[10px]">
                                                  {prod.distributed_qty.toLocaleString()}
                                                  {prod.unit_type ? ` ${prod.unit_type}` : ''}
                                                </span>
                                              </div>
                                            ))}
                                          </div>
                                        </div>
                                      ) : (
                                        <p className="text-[10px] text-slate-400 italic">
                                          No individual product items recorded under this manifest.
                                        </p>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </section>
    );
  };

  // =========================================================================
  // 5. INTERACTIVE TASK MANAGEMENT (NO SUPER ADMIN, NO ADMIN ROLE BADGE, PAGINATED)
  // =========================================================================
  const renderTaskManagerCard = (cardMeta: BuiltinCardMeta, wrapperCls: string) => {
    if (!data) return null;
    const st = cardMeta.settings || {};
    const headerGrad = st.headerGradient || 'from-slate-950 via-violet-950 to-indigo-950';
    const counts = data.task_counts || {
      all: data.tasks.length,
      active: data.metrics.open_tasks_count || 0,
      urgent: data.metrics.urgent_tasks_count || 0,
      pending: data.metrics.pending_tasks_count || 0,
      in_progress: data.metrics.in_progress_tasks_count || 0,
      solved: data.metrics.solved_tasks_count || 0,
      cancelled: data.metrics.cancelled_tasks_count || 0,
    };

    const canCreateTask =
      st.allowAllUsersCreateTask !== false || data.auth_user.can_manage_tasks;

    return (
      <section
        key={cardMeta.id}
        id="task-manager-section"
        className={`${wrapperCls} bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden`}
      >
        <div
          className={`px-4 py-3 bg-gradient-to-r ${headerGrad} text-white flex flex-wrap items-center justify-between gap-2`}
        >
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-xl bg-white/15 border border-white/20 text-violet-200 flex items-center justify-center shrink-0">
              <ListTodo size={17} />
            </span>
            <div>
              <h2 className="text-sm sm:text-base font-black tracking-tight">{cardMeta.title}</h2>
              <p className="text-[10.5px] text-violet-200/85 font-semibold">
                {st.subtitle ||
                  `Live Team Directory (${data.directory_users.length} Users) • Interactive Statuses & Pagination`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {st.showManualGroups !== false && (
              <button
                type="button"
                onClick={() => {
                  setGroupName('');
                  setGroupDesc('');
                  setGroupMemberIds([]);
                  setGroupUserSearch('');
                  setGroupModalOpen(true);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white border border-white/20 text-[11px] font-extrabold cursor-pointer"
              >
                <FolderPlus size={13} />
                <span>Manual Groups ({data.task_groups.length})</span>
              </button>
            )}
            {canCreateTask && (
              <button
                type="button"
                onClick={() => {
                  setTaskDueDate(data.today_gmt6);
                  setUserPickerSearch('');
                  setUserSuggestOpen(false);
                  setTaskModalOpen(true);
                }}
                className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black cursor-pointer shadow-sm"
              >
                <Plus size={13} />
                <span>Assign Task</span>
              </button>
            )}
          </div>
        </div>

        {/* Interactive Status Filter Pills + Search */}
        <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1 text-[11px]">
            {(
              [
                {
                  id: 'active',
                  label: `Assigned (${counts.active})`,
                  activeCls: 'bg-indigo-600 text-white',
                },
                {
                  id: 'urgent',
                  label: `Urgent (${counts.urgent})`,
                  activeCls: 'bg-rose-600 text-white',
                },
                {
                  id: 'pending',
                  label: `Pending (${counts.pending})`,
                  activeCls: 'bg-amber-500 text-slate-950',
                },
                {
                  id: 'in_progress',
                  label: `In Progress (${counts.in_progress})`,
                  activeCls: 'bg-sky-600 text-white',
                },
                {
                  id: 'solved',
                  label: `Solved (${counts.solved})`,
                  activeCls: 'bg-emerald-600 text-white',
                },
                {
                  id: 'cancelled',
                  label: `Cancelled (${counts.cancelled})`,
                  activeCls: 'bg-slate-700 text-white',
                },
                {
                  id: 'all',
                  label: `All (${counts.all})`,
                  activeCls: 'bg-slate-900 text-white',
                },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setTaskStatusFilter(tab.id)}
                className={`px-2.5 py-1 rounded-xl font-black border transition cursor-pointer ${
                  taskStatusFilter === tab.id
                    ? `${tab.activeCls} border-transparent shadow-2xs`
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <div className="relative w-52">
              <Search
                size={12}
                className="text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
              />
              <input
                type="text"
                value={taskSearch}
                onChange={(e) => setTaskSearch(e.target.value)}
                placeholder="Search tasks or notes..."
                className="w-full pl-7 pr-2.5 py-1.5 rounded-xl bg-white border border-slate-300 text-[11px] font-bold outline-none focus:border-violet-500"
              />
            </div>

            <select
              value={taskPageSize}
              onChange={(e) => setTaskPageSize(Number(e.target.value) || 5)}
              title="Tasks per page"
              className="px-2 py-1.5 rounded-xl bg-white border border-slate-300 text-[11px] font-black text-slate-700 cursor-pointer"
            >
              <option value={5}>5 / page</option>
              <option value={10}>10 / page</option>
              <option value={20}>20 / page</option>
            </select>
          </div>
        </div>

        {/* Paginated Task Rows */}
        <div className="divide-y divide-slate-100">
          {paginatedTasks.length === 0 ? (
            <div className="p-7 text-center text-xs font-bold text-slate-500">
              No tasks found under &ldquo;{taskStatusFilter}&rdquo; for {activePeriodLabel}.
            </div>
          ) : (
            paginatedTasks.map((task) => {
              const isOverdue = Boolean(
                task.due_date &&
                  task.due_date < data.today_gmt6 &&
                  (task.status === 'pending' || task.status === 'in_progress')
              );
              const showLog = Boolean(expandedTaskLogs[task.id]);
              const badge = getTaskStatusBadge(task.status);

              return (
                <div
                  key={task.id}
                  className={`px-4 py-3 space-y-1.5 transition border-l-4 ${
                    isOverdue
                      ? 'bg-rose-50/40 border-l-rose-600'
                      : task.status === 'completed'
                      ? 'bg-emerald-50/25 border-l-emerald-500'
                      : task.status === 'in_progress'
                      ? 'bg-sky-50/25 border-l-sky-500'
                      : 'bg-white border-l-violet-500 hover:bg-slate-50/80'
                  }`}
                >
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-full ${getPriorityStyle(
                            task.priority
                          )}`}
                        >
                          {task.priority}
                        </span>
                        <span
                          className={`text-[9.5px] font-black uppercase px-2 py-0.5 rounded-full border ${badge.cls}`}
                        >
                          {badge.label}
                        </span>
                        <span className="font-black text-slate-900 text-xs sm:text-sm">
                          {task.title}
                        </span>
                        {task.due_date && (
                          <span
                            className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full border ${
                              isOverdue
                                ? 'bg-rose-600 text-white border-rose-600'
                                : 'bg-slate-100 text-slate-700 border-slate-200'
                            }`}
                          >
                            📅 {formatShortDate(task.due_date)}
                            {isOverdue ? ' Overdue' : ''}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] text-slate-600">
                        {task.description && (
                          <span className="font-medium text-slate-600 mr-1">
                            {task.description} •
                          </span>
                        )}
                        <span className="text-slate-400">
                          By{' '}
                          <strong className="text-slate-700">
                            {task.assigned_by_name || 'Coordinator'}
                          </strong>{' '}
                          →
                        </span>
                        {task.assigned_to_all && (
                          <span className="px-1.5 py-0.2 rounded bg-violet-100 text-violet-900 font-black">
                            All Users
                          </span>
                        )}
                        {(task.assigned_to_roles || []).map((r) => (
                          <span
                            key={r}
                            className="px-1.5 py-0.2 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 font-bold"
                          >
                            Group: {r}
                          </span>
                        ))}
                        {(task.assigned_to_group_ids || []).map((gid) => (
                          <span
                            key={gid}
                            className="px-1.5 py-0.2 rounded bg-cyan-50 text-cyan-900 border border-cyan-200 font-bold"
                          >
                            Group: {groupNameById.get(gid) || 'Group'}
                          </span>
                        ))}
                        {(task.assigned_to_user_ids || []).map((uid) => (
                          <span
                            key={uid}
                            className="px-1.5 py-0.2 rounded bg-slate-100 text-slate-700 border border-slate-200 font-bold"
                          >
                            👤 {userById.get(uid)?.name || 'User'}
                          </span>
                        ))}
                      </div>

                      {task.status_note && (
                        <p className="text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1 inline-flex items-center gap-1.5">
                          <MessageSquare size={11} className="text-amber-600 shrink-0" />
                          <span>
                            <strong>{task.updated_by_name || 'User'}:</strong> {task.status_note}
                          </span>
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openTaskStatusModal(task, 'completed')}
                        className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10.5px] font-black cursor-pointer"
                      >
                        ✓ Solved
                      </button>
                      <button
                        type="button"
                        onClick={() => openTaskStatusModal(task, 'in_progress')}
                        className="px-2 py-1 rounded-lg bg-sky-100 hover:bg-sky-200 text-sky-900 text-[10.5px] font-extrabold cursor-pointer"
                      >
                        In Progress
                      </button>
                      <button
                        type="button"
                        onClick={() => openTaskStatusModal(task, 'pending')}
                        className="px-2 py-1 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-900 text-[10.5px] font-extrabold cursor-pointer"
                      >
                        Pending
                      </button>
                      <button
                        type="button"
                        onClick={() => openTaskStatusModal(task, 'cancelled')}
                        className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10.5px] font-extrabold cursor-pointer"
                      >
                        Cancel
                      </button>
                      {Array.isArray(task.activity_log) && task.activity_log.length > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedTaskLogs((prev) => ({ ...prev, [task.id]: !prev[task.id] }))
                          }
                          className="px-2 py-1 rounded-lg bg-violet-50 text-violet-800 text-[10.5px] font-extrabold cursor-pointer"
                        >
                          Log ({task.activity_log.length})
                        </button>
                      )}
                      {(data.auth_user.can_manage_tasks ||
                        task.assigned_by_id === data.auth_user.id) && (
                        <button
                          type="button"
                          onClick={() => handleDeleteTask(task)}
                          className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-600 text-rose-600 hover:text-white cursor-pointer"
                          title="Delete task"
                        >
                          <Trash2 size={12} />
                        </button>
                      )}
                    </div>
                  </div>

                  {showLog && Array.isArray(task.activity_log) && task.activity_log.length > 0 && (
                    <div className="pt-1.5 border-t border-slate-100 space-y-1 text-[10.5px]">
                      {task.activity_log.map((entry, idx) => (
                        <div
                          key={idx}
                          className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1 rounded-lg bg-slate-50"
                        >
                          <span>
                            <strong className="text-slate-900">{entry.by}</strong> →{' '}
                            <span className="font-mono font-bold text-indigo-700 uppercase">
                              {entry.status}
                            </span>
                            {entry.note ? `: ${entry.note}` : ''}
                          </span>
                          <span className="text-[9.5px] text-slate-400">
                            {formatGmt6Time(entry.at)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Interactive Pagination Footer */}
        {filteredTasks.length > 0 && (
          <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-slate-500 font-bold">
              Showing{' '}
              <strong className="text-slate-900">
                {(safeTaskPage - 1) * taskPageSize + 1}–
                {Math.min(safeTaskPage * taskPageSize, filteredTasks.length)}
              </strong>{' '}
              of <strong className="text-slate-900">{filteredTasks.length}</strong> task(s)
            </span>

            {totalTaskPages > 1 && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={safeTaskPage <= 1}
                  onClick={() => setTaskPage((p) => Math.max(1, p - 1))}
                  className="px-2.5 py-1 rounded-lg bg-white border border-slate-300 font-bold text-slate-700 hover:bg-indigo-50 disabled:opacity-40 cursor-pointer"
                >
                  ← Prev
                </button>
                {Array.from({ length: totalTaskPages }, (_, i) => i + 1)
                  .slice(Math.max(0, safeTaskPage - 3), Math.min(totalTaskPages, safeTaskPage + 2))
                  .map((pNum) => (
                    <button
                      key={pNum}
                      type="button"
                      onClick={() => setTaskPage(pNum)}
                      className={`w-7 h-7 rounded-lg font-black text-xs transition cursor-pointer ${
                        pNum === safeTaskPage
                          ? 'bg-violet-600 text-white shadow-xs'
                          : 'bg-white border border-slate-300 text-slate-700 hover:bg-violet-50'
                      }`}
                    >
                      {pNum}
                    </button>
                  ))}
                <button
                  type="button"
                  disabled={safeTaskPage >= totalTaskPages}
                  onClick={() => setTaskPage((p) => Math.min(totalTaskPages, p + 1))}
                  className="px-2.5 py-1 rounded-lg bg-white border border-slate-300 font-bold text-slate-700 hover:bg-indigo-50 disabled:opacity-40 cursor-pointer"
                >
                  Next →
                </button>
              </div>
            )}
          </div>
        )}
      </section>
    );
  };

  // =========================================================================
  // 6. ALL 24 POWER BI VISUALS + ROW DIVIDER RENDERER
  // =========================================================================
  const renderSingleCustomCard = (card: EvaluatedCustomCard, spanCls: string) => {
    if (card.kind === 'row_divider') {
      return (
        <div
          key={card.id}
          className="lg:col-span-full flex items-center gap-3 pt-2 pb-0.5 select-none"
        >
          <div className="h-0.5 flex-1 rounded-full bg-gradient-to-r from-transparent via-indigo-300 to-indigo-400" />
          <div className="px-3.5 py-1 rounded-full bg-slate-900 text-white text-[11px] font-black uppercase tracking-wider shadow-xs flex items-center gap-1.5">
            <Sparkles size={11} className="text-cyan-300" />
            <span>{card.title || 'New Section'}</span>
          </div>
          <div className="h-0.5 flex-1 rounded-full bg-gradient-to-l from-transparent via-indigo-300 to-indigo-400" />
        </div>
      );
    }

    const effectClass = getBorderEffectClass(card.borderEffect);
    const grad = card.gradientPreset || 'from-indigo-600 via-blue-600 to-cyan-500';
    const heightCls =
      card.rowHeight === 'compact'
        ? 'p-3.5 min-h-[115px]'
        : card.rowHeight === 'tall'
        ? 'p-5 sm:p-6 min-h-[260px]'
        : 'p-4 sm:p-5';

    const formattedVal =
      typeof card.computed_value === 'number'
        ? card.computed_value.toLocaleString()
        : String(card.computed_value ?? '0');

    const k = card.kind;
    const isKpi = k === 'kpi_card' || k === 'kpi_cube' || k === 'formula_kpi' || k === 'db_query_kpi';
    const isProgress = k === 'progress_bar' || k === 'progress_cube';

    const radius = 38;
    const circumference = 2 * Math.PI * radius;
    const clampedPct = Math.min(100, Math.max(0, card.computed_pct || 0));
    const strokeOffset = circumference - (clampedPct / 100) * circumference;

    const semiCirc = Math.PI * 44;
    const semiOffset = semiCirc - (clampedPct / 100) * semiCirc;

    return (
      <div
        key={card.id}
        className={`${spanCls} ${heightCls} rounded-2xl text-white bg-gradient-to-br ${grad} shadow-md relative overflow-hidden flex flex-col justify-between gap-3 ${effectClass}`}
      >
        <div className="space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {card.badgeText && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/20 border border-white/25 text-[9.5px] font-black uppercase tracking-wider">
                <Sparkles size={10} />
                <span>{card.badgeText}</span>
              </span>
            )}
            <span className="text-[9px] font-black uppercase tracking-wider text-white/75">
              {k.replace(/_/g, ' ')}
            </span>
          </div>

          <h3 className="text-sm sm:text-base font-black tracking-tight leading-snug">
            {card.title}
          </h3>
          {card.subtitle && (
            <p className="text-[11px] font-semibold text-white/85 leading-snug">{card.subtitle}</p>
          )}
        </div>

        {isKpi && (
          <div className="flex items-baseline gap-2 pt-1">
            <span className="text-3xl sm:text-4xl font-black tabular-nums leading-none">
              {formattedVal}
            </span>
            {card.unitSuffix && (
              <span className="text-xs font-black uppercase text-white/85">{card.unitSuffix}</span>
            )}
          </div>
        )}

        {k === 'multi_kpi_strip' && card.computed_multi_kpis && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
            {card.computed_multi_kpis.map((mk, idx) => (
              <div
                key={idx}
                className="p-2.5 rounded-xl bg-black/20 border border-white/15 text-center"
              >
                <span className="block text-[9.5px] font-extrabold uppercase text-white/75 truncate">
                  {mk.label}
                </span>
                <span className="text-xl font-black tabular-nums block mt-0.5">
                  {mk.value.toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        )}

        {k === 'comparison_card' && (
          <div className="grid grid-cols-3 gap-2 pt-1 text-center tabular-nums">
            <div className="p-2 rounded-xl bg-black/20 border border-white/15">
              <span className="block text-[9px] uppercase text-white/75 font-bold">Actual</span>
              <span className="text-lg font-black">{formattedVal}</span>
            </div>
            <div className="p-2 rounded-xl bg-black/20 border border-white/15">
              <span className="block text-[9px] uppercase text-white/75 font-bold">Target</span>
              <span className="text-lg font-black">
                {(card.computed_target || 0).toLocaleString()}
              </span>
            </div>
            <div className="p-2 rounded-xl bg-white/20 border border-white/30">
              <span className="block text-[9px] uppercase text-white/90 font-bold">Rate</span>
              <span className="text-lg font-black">{clampedPct}%</span>
            </div>
          </div>
        )}

        {k === 'gauge_ring' && (
          <div className="flex items-center gap-4 pt-1">
            <div className="relative w-24 h-24 shrink-0">
              <svg className="w-24 h-24 -rotate-90" viewBox="0 0 96 96">
                <circle
                  cx="48"
                  cy="48"
                  r={radius}
                  stroke="rgba(255,255,255,0.2)"
                  strokeWidth="9"
                  fill="none"
                />
                <circle
                  cx="48"
                  cy="48"
                  r={radius}
                  stroke="#ffffff"
                  strokeWidth="9"
                  strokeLinecap="round"
                  fill="none"
                  strokeDasharray={circumference}
                  strokeDashoffset={strokeOffset}
                  className="transition-all duration-700"
                />
              </svg>
              <div className="absolute inset-0 flex items-center justify-center">
                <span className="text-lg font-black tabular-nums">{clampedPct}%</span>
              </div>
            </div>
            <div className="space-y-1 text-xs tabular-nums">
              <p className="font-black text-xl leading-none">
                {formattedVal} {card.unitSuffix || ''}
              </p>
              {card.computed_target > 0 && (
                <p className="text-white/80 font-bold">
                  Target: {card.computed_target.toLocaleString()} {card.unitSuffix || ''}
                </p>
              )}
            </div>
          </div>
        )}

        {k === 'semi_gauge' && (
          <div className="flex flex-col items-center pt-1">
            <div className="relative w-36 h-20">
              <svg viewBox="0 0 110 62" className="w-full h-full overflow-visible">
                <path
                  d="M 11 54 A 44 44 0 0 1 99 54"
                  fill="none"
                  stroke="rgba(255,255,255,0.22)"
                  strokeWidth="10"
                  strokeLinecap="round"
                />
                <path
                  d="M 11 54 A 44 44 0 0 1 99 54"
                  fill="none"
                  stroke="#ffffff"
                  strokeWidth="10"
                  strokeLinecap="round"
                  strokeDasharray={semiCirc}
                  strokeDashoffset={semiOffset}
                  className="transition-all duration-700"
                />
              </svg>
              <div className="absolute inset-x-0 bottom-0 text-center">
                <span className="text-2xl font-black tabular-nums">{clampedPct}%</span>
              </div>
            </div>
            <p className="text-[11px] font-bold text-white/85 mt-1 tabular-nums">
              {formattedVal} / {(card.computed_target || 0).toLocaleString()} {card.unitSuffix || ''}
            </p>
          </div>
        )}

        {isProgress && (
          <div className="space-y-1.5 pt-1">
            <div className="flex items-baseline justify-between gap-2 tabular-nums">
              <span className="text-xl sm:text-2xl font-black">
                {formattedVal}{' '}
                <span className="text-xs font-bold text-white/80">
                  / {(card.computed_target || 0).toLocaleString()} {card.unitSuffix || ''}
                </span>
              </span>
              <span className="px-2 py-0.5 rounded-full bg-black/25 text-xs font-black">
                {clampedPct}%
              </span>
            </div>
            <div className="w-full h-2.5 rounded-full bg-black/25 overflow-hidden">
              <div
                className="h-full rounded-full bg-white transition-all duration-700"
                style={{ width: `${clampedPct}%` }}
              />
            </div>
          </div>
        )}

        {k === 'bullet_chart' && (
          <div className="space-y-2 pt-1">
            <div className="flex justify-between text-xs font-black tabular-nums">
              <span>Actual: {formattedVal}</span>
              <span>Target: {(card.computed_target || 0).toLocaleString()}</span>
            </div>
            <div className="relative w-full h-5 rounded-lg bg-black/25 overflow-hidden flex items-center">
              <div className="absolute inset-y-0 left-0 w-[60%] bg-white/10" />
              <div className="absolute inset-y-0 left-0 w-[85%] bg-white/10" />
              <div
                className="h-2.5 rounded-r-full bg-white relative z-10 transition-all duration-700"
                style={{ width: `${clampedPct}%` }}
              />
              <div className="absolute inset-y-0 w-1 bg-amber-300 z-20" style={{ left: '92%' }} />
            </div>
            <div className="text-right text-[10.5px] font-black text-white/90">
              {clampedPct}% of Target
            </div>
          </div>
        )}

        {k === 'funnel_chart' && card.computed_funnel && card.computed_funnel.length > 0 && (
          <div className="space-y-1.5 pt-1">
            {card.computed_funnel.map((st, idx) => (
              <div key={idx} className="space-y-0.5">
                <div className="flex justify-between text-[10.5px] font-extrabold text-white/90">
                  <span className="truncate">{st.label}</span>
                  <span className="tabular-nums">
                    {st.value.toLocaleString()} ({st.pct}%)
                  </span>
                </div>
                <div className="w-full flex justify-center">
                  <div
                    className="h-5 rounded-lg bg-white/25 border border-white/30 flex items-center justify-center text-[10px] font-black"
                    style={{ width: `${Math.max(24, st.pct)}%` }}
                  >
                    {st.pct}%
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {k === 'bar_chart' && card.computed_bars && card.computed_bars.length > 0 && (
          <div className="space-y-1.5 pt-1">
            {card.computed_bars.map((b, idx) => (
              <div key={idx} className="space-y-0.5">
                <div className="flex justify-between gap-2 text-[10.5px] font-bold">
                  <span className="truncate text-white/95">{b.label}</span>
                  <span className="font-black tabular-nums shrink-0">
                    {b.value.toLocaleString()}
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-black/25 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-white/90"
                    style={{ width: `${Math.max(4, b.pct)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}

        {k === 'column_chart' && card.computed_bars && card.computed_bars.length > 0 && (
          <div className="pt-2 flex items-end justify-between gap-1.5 h-32">
            {card.computed_bars.slice(0, 8).map((b, idx) => (
              <div
                key={idx}
                className="flex-1 flex flex-col items-center gap-1 h-full justify-end min-w-0"
              >
                <span className="text-[9px] font-black tabular-nums">
                  {b.value >= 1000 ? `${(b.value / 1000).toFixed(1)}k` : b.value}
                </span>
                <div className="w-full bg-black/20 rounded-t-lg flex items-end h-20 overflow-hidden">
                  <div
                    className="w-full rounded-t-lg bg-white/90 transition-all duration-500"
                    style={{ height: `${Math.max(8, b.pct)}%` }}
                  />
                </div>
                <span className="text-[8.5px] font-bold text-white/85 truncate w-full text-center">
                  {b.label}
                </span>
              </div>
            ))}
          </div>
        )}

        {k === 'stacked_bar' && card.computed_bars && card.computed_bars.length > 0 && (
          <div className="space-y-2.5 pt-1">
            <div className="w-full h-5 rounded-full overflow-hidden flex bg-black/25">
              {card.computed_bars.slice(0, 6).map((b, idx) => (
                <div
                  key={idx}
                  style={{
                    width: `${Math.max(3, b.pct)}%`,
                    backgroundColor: CHART_SLICE_COLORS[idx % CHART_SLICE_COLORS.length],
                  }}
                  title={`${b.label}: ${b.value.toLocaleString()} (${b.pct}%)`}
                />
              ))}
            </div>
            <div className="flex flex-wrap gap-2 text-[10px]">
              {card.computed_bars.slice(0, 6).map((b, idx) => (
                <span key={idx} className="inline-flex items-center gap-1 font-bold">
                  <span
                    className="w-2.5 h-2.5 rounded-sm shrink-0"
                    style={{
                      backgroundColor: CHART_SLICE_COLORS[idx % CHART_SLICE_COLORS.length],
                    }}
                  />
                  <span className="truncate max-w-[110px]">{b.label}</span>
                  <span className="opacity-80">({b.pct}%)</span>
                </span>
              ))}
            </div>
          </div>
        )}

        {(k === 'donut_chart' || k === 'pie_chart') &&
          card.computed_bars &&
          card.computed_bars.length > 0 &&
          (() => {
            const slices = card.computed_bars.slice(0, 6);
            const total = Math.max(
              1,
              slices.reduce((s, b) => s + Math.max(0, b.value), 0)
            );
            let accPct = 0;
            const gradientStops = slices
              .map((s, i) => {
                const start = accPct;
                const share = (Math.max(0, s.value) / total) * 100;
                accPct += share;
                const col = CHART_SLICE_COLORS[i % CHART_SLICE_COLORS.length];
                return `${col} ${start}% ${accPct}%`;
              })
              .join(', ');

            return (
              <div className="flex items-center gap-4 pt-1">
                <div
                  className="w-24 h-24 rounded-full shrink-0 relative shadow-inner flex items-center justify-center"
                  style={{ background: `conic-gradient(${gradientStops})` }}
                >
                  {k === 'donut_chart' && (
                    <div className="w-14 h-14 rounded-full bg-slate-900/85 flex flex-col items-center justify-center text-center">
                      <span className="text-[9px] text-white/70 font-bold uppercase">Total</span>
                      <span className="text-xs font-black tabular-nums">
                        {total >= 1000 ? `${(total / 1000).toFixed(1)}k` : total}
                      </span>
                    </div>
                  )}
                </div>
                <div className="flex-1 min-w-0 space-y-1 text-[10.5px]">
                  {slices.map((s, idx) => (
                    <div key={idx} className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-sm shrink-0"
                          style={{
                            backgroundColor: CHART_SLICE_COLORS[idx % CHART_SLICE_COLORS.length],
                          }}
                        />
                        <span className="truncate font-bold">{s.label}</span>
                      </span>
                      <span className="font-black tabular-nums shrink-0">{s.pct}%</span>
                    </div>
                  ))}
                </div>
              </div>
            );
          })()}

        {(k === 'area_sparkline' || k === 'line_trend') &&
          (() => {
            const pts =
              card.computed_trend && card.computed_trend.length > 0
                ? card.computed_trend
                : [
                    { date: 'Day 1', qty: 0, hh: 0 },
                    { date: 'Day 2', qty: 0, hh: 0 },
                  ];
            const vals = pts.map((p) => p.hh || p.qty);
            const maxV = Math.max(1, ...vals);
            const w = 240;
            const h = 76;
            const coords = vals.map((v, i) => {
              const x = vals.length === 1 ? w / 2 : (i / (vals.length - 1)) * (w - 16) + 8;
              const y = h - 10 - (v / maxV) * (h - 22);
              return { x, y, v, date: pts[i].date };
            });
            const polyPoints = coords.map((c) => `${c.x},${c.y}`).join(' ');
            const areaPoints = `8,${h - 6} ${polyPoints} ${coords[coords.length - 1].x},${h - 6}`;
            const sumTotal = vals.reduce((s, v) => s + v, 0);

            return (
              <div className="space-y-1.5 pt-1">
                <div className="flex items-baseline justify-between text-xs">
                  <span className="text-xl font-black tabular-nums">
                    {sumTotal.toLocaleString()} HH
                  </span>
                  <span className="text-[10px] font-bold text-white/80">
                    {pts.length} active day(s)
                  </span>
                </div>
                <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-20 overflow-visible">
                  {k === 'area_sparkline' && (
                    <polygon points={areaPoints} fill="rgba(255,255,255,0.22)" />
                  )}
                  <polyline
                    fill="none"
                    stroke="#ffffff"
                    strokeWidth="2.5"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    points={polyPoints}
                  />
                  {coords.map((c, idx) => (
                    <circle key={idx} cx={c.x} cy={c.y} r="3" fill="#ffffff">
                      <title>{`${c.date}: ${c.v.toLocaleString()}`}</title>
                    </circle>
                  ))}
                </svg>
              </div>
            );
          })()}

        {k === 'waterfall_chart' && card.computed_waterfall && (
          <div className="grid grid-cols-5 gap-1.5 pt-2 items-end h-28 text-center">
            {(() => {
              const maxW = Math.max(1, ...card.computed_waterfall.map((w) => w.value));
              return card.computed_waterfall.map((wf, idx) => {
                const hPct = Math.max(12, Math.round((wf.value / maxW) * 100));
                const barBg =
                  wf.type === 'minus'
                    ? 'bg-emerald-300'
                    : wf.type === 'plus'
                    ? 'bg-amber-300'
                    : 'bg-white/90';
                return (
                  <div key={idx} className="flex flex-col items-center gap-1 h-full justify-end">
                    <span className="text-[9px] font-black tabular-nums">
                      {wf.value >= 1000 ? `${(wf.value / 1000).toFixed(1)}k` : wf.value}
                    </span>
                    <div className="w-full h-16 bg-black/20 rounded-t-md flex items-end overflow-hidden">
                      <div className={`w-full rounded-t-md ${barBg}`} style={{ height: `${hPct}%` }} />
                    </div>
                    <span className="text-[8.5px] font-bold text-white/85 truncate w-full">
                      {wf.label}
                    </span>
                  </div>
                );
              });
            })()}
          </div>
        )}

        {k === 'leaderboard_list' && card.computed_bars && (
          <div className="space-y-1.5 pt-1">
            {card.computed_bars.slice(0, 6).map((b, idx) => (
              <div
                key={idx}
                className="px-2.5 py-1.5 rounded-xl bg-black/20 border border-white/15 flex items-center justify-between gap-2 text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-black shrink-0 ${
                      idx === 0
                        ? 'bg-amber-400 text-slate-950'
                        : idx === 1
                        ? 'bg-slate-200 text-slate-900'
                        : idx === 2
                        ? 'bg-orange-400 text-slate-950'
                        : 'bg-white/20 text-white'
                    }`}
                  >
                    {idx + 1}
                  </span>
                  <span className="font-extrabold truncate">{b.label}</span>
                </div>
                <span className="font-black tabular-nums shrink-0">{b.value.toLocaleString()}</span>
              </div>
            ))}
          </div>
        )}

        {k === 'heatmap_grid' && card.computed_bars && (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 pt-1">
            {card.computed_bars.slice(0, 9).map((b, idx) => {
              const alpha = 0.16 + (Math.max(5, b.pct) / 100) * 0.45;
              return (
                <div
                  key={idx}
                  className="p-2 rounded-xl border border-white/20 text-center"
                  style={{ backgroundColor: `rgba(255,255,255,${alpha.toFixed(2)})` }}
                >
                  <span className="block text-[9.5px] font-extrabold truncate">{b.label}</span>
                  <span className="text-sm font-black tabular-nums">
                    {b.value.toLocaleString()}
                  </span>
                </div>
              );
            })}
          </div>
        )}

        {k === 'treemap_tiles' && card.computed_bars && (
          <div className="grid grid-cols-6 gap-1.5 pt-1">
            {card.computed_bars.slice(0, 6).map((b, idx) => (
              <div
                key={idx}
                className={`${
                  idx === 0 ? 'col-span-4' : idx === 1 ? 'col-span-2' : 'col-span-3'
                } p-2.5 rounded-xl bg-black/25 border border-white/20 flex flex-col justify-between`}
              >
                <span className="text-[10px] font-bold text-white/85 truncate">{b.label}</span>
                <span className="text-base font-black tabular-nums mt-1">
                  {b.value.toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        )}

        {k === 'mini_table' && card.computed_table && (
          <div className="overflow-x-auto rounded-xl bg-black/20 border border-white/15 mt-1">
            <table className="w-full text-[10.5px] text-left border-collapse">
              <thead className="bg-black/25 text-white/80 uppercase text-[9.5px]">
                <tr>
                  {card.computed_table.headers.map((h, i) => (
                    <th key={i} className="px-2.5 py-1.5 font-black whitespace-nowrap">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {card.computed_table.rows.map((row, ri) => (
                  <tr key={ri} className="hover:bg-white/10">
                    {row.map((cell, ci) => (
                      <td
                        key={ci}
                        className={`px-2.5 py-1.5 whitespace-nowrap ${
                          ci === 0 ? 'font-extrabold' : 'font-mono font-bold'
                        }`}
                      >
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {k === 'info_badge' && data && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-xs">
            {(card.infoFields || ['clock', 'date', 'user_name', 'user_role', 'assigned_dps']).map(
              (field) => {
                if (field === 'clock') {
                  return (
                    <div
                      key={field}
                      className="px-3 py-2 rounded-xl bg-black/20 border border-white/15 flex items-center gap-2"
                    >
                      <Clock size={14} className="text-cyan-200 shrink-0" />
                      <div>
                        <span className="block text-[9px] font-black uppercase text-white/70">
                          Live Time (GMT+6)
                        </span>
                        <span className="font-mono font-black text-sm">{liveClock || '...'}</span>
                      </div>
                    </div>
                  );
                }
                if (field === 'date') {
                  return (
                    <div
                      key={field}
                      className="px-3 py-2 rounded-xl bg-black/20 border border-white/15 flex items-center gap-2"
                    >
                      <Calendar size={14} className="text-amber-200 shrink-0" />
                      <div>
                        <span className="block text-[9px] font-black uppercase text-white/70">
                          Date (GMT+6)
                        </span>
                        <span className="font-black text-xs">
                          {formatFullPrettyDate(data.today_gmt6)}
                        </span>
                      </div>
                    </div>
                  );
                }
                if (field === 'user_name') {
                  return (
                    <div
                      key={field}
                      className="px-3 py-2 rounded-xl bg-black/20 border border-white/15 flex items-center gap-2"
                    >
                      <User size={14} className="text-emerald-200 shrink-0" />
                      <div className="min-w-0">
                        <span className="block text-[9px] font-black uppercase text-white/70">
                          User Name
                        </span>
                        <span className="font-black text-xs truncate block">
                          {data.auth_user.name}
                        </span>
                      </div>
                    </div>
                  );
                }
                if (field === 'user_role') {
                  return (
                    <div
                      key={field}
                      className="px-3 py-2 rounded-xl bg-black/20 border border-white/15 flex items-center gap-2"
                    >
                      <Shield size={14} className="text-violet-200 shrink-0" />
                      <div>
                        <span className="block text-[9px] font-black uppercase text-white/70">
                          User Role
                        </span>
                        <span className="font-black text-xs uppercase">
                          {data.auth_user.role_name}
                        </span>
                      </div>
                    </div>
                  );
                }
                if (field === 'assigned_dps') {
                  return (
                    <div
                      key={field}
                      className="sm:col-span-2 px-3 py-2 rounded-xl bg-black/20 border border-white/15 flex items-center gap-2"
                    >
                      <MapPin size={14} className="text-cyan-200 shrink-0" />
                      <div className="min-w-0">
                        <span className="block text-[9px] font-black uppercase text-white/70">
                          Assigned Distribution Points ({data.accessible_dps.length})
                        </span>
                        <span className="font-bold text-[11px] truncate block">
                          {data.accessible_dps.map((d) => d.name).join(', ') || 'None'}
                        </span>
                      </div>
                    </div>
                  );
                }
                if (field === 'holiday_status') {
                  return (
                    <div
                      key={field}
                      className="sm:col-span-2 px-3 py-2 rounded-xl bg-black/20 border border-white/15 text-xs font-extrabold"
                    >
                      {data.today_global_holiday
                        ? `🗓️ Today is a Holiday: ${data.today_global_holiday}`
                        : '✅ Working Day (Distribution Report Required)'}
                    </div>
                  );
                }
                return null;
              }
            )}
          </div>
        )}

        {card.ctaLabel && card.ctaHref && (
          <div className="pt-1">
            <Link
              href={card.ctaHref}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/20 hover:bg-white/30 border border-white/30 text-white text-xs font-black transition"
            >
              <span>{card.ctaLabel}</span>
              <ArrowRight size={12} />
            </Link>
          </div>
        )}
      </div>
    );
  };

  // =========================================================================
  // UNIFIED DYNAMIC COLUMN GRID (RESPECTS PAGE GRID COLUMNS & CARD COL SPANS)
  // =========================================================================
  const renderUnifiedOrderedBlocks = () => {
    if (!data) return null;

    type RenderItem =
      | { kind: 'builtin'; sortOrder: number; meta: BuiltinCardMeta }
      | { kind: 'custom'; sortOrder: number; card: EvaluatedCustomCard };

    const merged: RenderItem[] = [
      ...data.visible_builtin_cards.map((meta) => ({
        kind: 'builtin' as const,
        sortOrder: Number(meta.sortOrder) || 50,
        meta,
      })),
      ...data.evaluated_custom_cards.map((card) => ({
        kind: 'custom' as const,
        sortOrder: Number(card.sortOrder) || 50,
        card,
      })),
    ].sort((a, b) => a.sortOrder - b.sortOrder);

    if (merged.length === 0) {
      return (
        <div className="bg-white rounded-3xl border-2 border-dashed border-slate-300 p-14 text-center space-y-2">
          <Layers size={34} className="text-slate-400 mx-auto" />
          <h2 className="text-base font-black text-slate-800">
            No Dashboard Cards Configured for Your Role
          </h2>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Publish cards for your role from the Page Builder.
          </p>
        </div>
      );
    }

    return (
      <div className={`grid grid-cols-1 ${getDesktopGridClass(gridCols)} gap-4 items-start`}>
        {merged.map((item) => {
          if (item.kind === 'custom') {
            const spanNum = Number(item.card.colSpan) || Number(item.card.width) || 1;
            const spanCls = getDesktopSpanClass(spanNum, gridCols);
            return renderSingleCustomCard(item.card, spanCls);
          }
          const m = item.meta;
          const spanNum = Number(m.colSpan) || gridCols;
          const wrapperCls = getDesktopSpanClass(spanNum, gridCols);
          if (m.id === 'alert_center') return renderAlertCenterCard(m, wrapperCls);
          if (m.id === 'quick_counters') return renderQuickCountersCard(m, wrapperCls);
          if (m.id === 'distribution_tracker') return renderDistributionTrackerCard(m, wrapperCls);
          if (m.id === 'manifest_progress') return renderManifestProgressCard(m, wrapperCls);
          if (m.id === 'task_manager') return renderTaskManagerCard(m, wrapperCls);
          return null;
        })}
      </div>
    );
  };

  const heroGradient =
    data?.config?.heroGradient || 'from-slate-950 via-indigo-950 to-slate-900';

  return (
    <div className="min-h-screen bg-slate-100/85 text-slate-800 pb-14">
      <style
        dangerouslySetInnerHTML={{
          __html: `
            @keyframes dashBorderGlowShift {
              0%, 100% { box-shadow: 0 0 0 2px rgba(251, 191, 36, 0.95), 0 0 18px rgba(251, 191, 36, 0.4); }
              50% { box-shadow: 0 0 0 3px rgba(56, 189, 248, 0.95), 0 0 24px rgba(56, 189, 248, 0.5); }
            }
            .dash-border-flash {
              animation: dashBorderGlowShift 2s ease-in-out infinite;
            }
          `,
        }}
      />

      {notice && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-[120] w-[92%] max-w-md animate-in slide-in-from-top-2">
          <div
            className={`px-4 py-3 rounded-2xl shadow-2xl border border-white/20 text-white text-xs sm:text-sm font-extrabold flex items-center justify-between gap-2 ${
              notice.type === 'err'
                ? 'bg-gradient-to-r from-rose-600 via-red-600 to-orange-500'
                : 'bg-gradient-to-r from-emerald-600 via-teal-500 to-cyan-500'
            }`}
          >
            <div className="flex items-center gap-2">
              {notice.type === 'err' ? <XCircle size={17} /> : <CheckCircle2 size={17} />}
              <span>{notice.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="font-black text-white/80 hover:text-white cursor-pointer"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* Slim Sporty Sticky Header */}
      <header
        className={`bg-gradient-to-r ${heroGradient} text-white border-b border-white/10 px-4 md:px-6 py-3 sticky top-0 z-30 shadow-lg`}
      >
        <div className="max-w-[1640px] mx-auto flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center text-cyan-300 shrink-0">
              <Zap size={18} />
            </div>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-black tracking-tight truncate">
                {data?.config?.heroTitle || 'Operations Command Dashboard'}
              </h1>
              <p className="text-[10.5px] font-semibold text-indigo-200/80 hidden sm:block truncate">
                {data?.config?.heroSubtitle ||
                  'Monthly DP submission tracking, holiday-aware alerts, manifest & product progress'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {data?.today_gmt6 && (
              <span className="hidden md:inline-flex items-center gap-1.5 text-[11px] font-extrabold px-2.5 py-1.5 rounded-xl bg-amber-400/20 text-amber-200 border border-amber-400/40">
                <Calendar size={12} />
                <span>{formatFullPrettyDate(data.today_gmt6)}</span>
                {liveClock && <span className="font-mono text-white/90">• {liveClock}</span>}
              </span>
            )}

            {data?.auth_user && (
              <span className="hidden lg:inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1.5 rounded-xl bg-white/10 text-indigo-100 border border-white/15">
                <span>👤 {data.auth_user.name}</span>
                {!isHiddenAdminBadge(data.auth_user.role_name) && (
                  <span className="px-1.5 py-0.2 rounded bg-white/15 text-[9.5px] font-black uppercase">
                    {data.auth_user.role_name}
                  </span>
                )}
              </span>
            )}

            <button
              type="button"
              onClick={() => fetchDashboard({ silent: true })}
              disabled={isLoading || isRefreshing}
              className="inline-flex items-center gap-1.5 text-xs font-extrabold px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/15 transition active:scale-95 disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw size={13} className={isRefreshing ? 'animate-spin' : ''} />
              <span>{isRefreshing ? 'Syncing...' : 'Refresh'}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-[1640px] mx-auto p-3 sm:p-4 md:p-5 space-y-4">
        {/* TOP SPORTY MONTH PICKER + COLLAPSIBLE DATE RANGE + GLOBAL DP BAR */}
        <div className="bg-white rounded-2xl border border-slate-200 p-3 sm:p-3.5 shadow-sm space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <SportyMonthPicker
                value={selectedMonth}
                currentMonthYm={currentSystemMonthYm}
                isRangeActive={periodMode === 'range'}
                onChange={handleMonthSwitch}
              />

              <button
                type="button"
                onClick={() => setRangePanelOpen((v) => !v)}
                className={`h-10 inline-flex items-center gap-1.5 px-3.5 rounded-xl border-2 text-xs font-black transition cursor-pointer ${
                  periodMode === 'range'
                    ? 'bg-violet-600 text-white border-violet-600 shadow-xs'
                    : rangePanelOpen
                    ? 'bg-indigo-50 text-indigo-900 border-indigo-400'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-indigo-50 hover:border-indigo-300'
                }`}
              >
                <SlidersHorizontal size={13} />
                <span>
                  {periodMode === 'range'
                    ? `Range: ${formatShortDate(appliedFromDate)} → ${formatShortDate(
                        appliedToDate
                      )}`
                    : 'Date Range'}
                </span>
                {rangePanelOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
              </button>

              {(periodMode === 'range' ||
                (currentSystemMonthYm && selectedMonth && selectedMonth !== currentSystemMonthYm)) && (
                <button
                  type="button"
                  onClick={handleResetToCurrentMonth}
                  className="h-10 px-3 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-black cursor-pointer"
                >
                  ↺ Current Month
                </button>
              )}
            </div>

            {data && data.accessible_dps.length > 0 && (
              <div className="flex items-center gap-2">
                <span className="text-[10.5px] font-black uppercase text-slate-400 hidden sm:inline">
                  Scope:
                </span>
                <div className="h-10 flex items-center gap-1.5 bg-indigo-50/70 border-2 border-indigo-200 hover:border-indigo-400 rounded-xl px-3">
                  <MapPin size={14} className="text-indigo-600 shrink-0" />
                  <select
                    value={selectedDpId}
                    onChange={(e) => handleDpSwitch(e.target.value)}
                    className="bg-transparent text-slate-900 text-xs font-black outline-none cursor-pointer max-w-[240px]"
                  >
                    {data.accessible_dps.length > 1 && (
                      <option value="ALL">
                        All Assigned DPs ({data.accessible_dps.length})
                      </option>
                    )}
                    {data.accessible_dps.map((dp) => (
                      <option key={dp.id} value={dp.id}>
                        {dp.name} {dp.code ? `(${dp.code})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}
          </div>

          {rangePanelOpen && (
            <form
              onSubmit={handleApplyDateRange}
              className="pt-3 border-t border-slate-200 grid grid-cols-1 md:grid-cols-12 gap-3 items-end animate-in fade-in duration-150"
            >
              <div className="md:col-span-4">
                <SportyDatePicker
                  label="From Date (GMT+6)"
                  value={rangeFromDraft}
                  onChange={setRangeFromDraft}
                  compact
                  required
                />
              </div>
              <div className="md:col-span-4">
                <SportyDatePicker
                  label="To Date (GMT+6)"
                  value={rangeToDraft}
                  onChange={setRangeToDraft}
                  compact
                  required
                />
              </div>
              <div className="md:col-span-4 flex flex-wrap items-center justify-end gap-2">
                <button
                  type="submit"
                  disabled={isRefreshing}
                  className="h-[42px] px-4 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:brightness-110 text-white text-xs font-black shadow-sm cursor-pointer disabled:opacity-50"
                >
                  Apply Date Range
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRangePanelOpen(false);
                    if (periodMode === 'range' && selectedMonth) handleMonthSwitch(selectedMonth);
                  }}
                  className="h-[42px] px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  Use Monthly
                </button>
              </div>
            </form>
          )}
        </div>

        {errorMsg && (
          <div className="px-4 py-3 rounded-2xl bg-rose-50 border border-rose-300 text-rose-900 text-xs sm:text-sm font-bold flex items-center justify-between gap-2">
            <span>⚠️ {errorMsg}</span>
            <button
              type="button"
              onClick={() => fetchDashboard({ silent: false })}
              className="px-3 py-1 rounded-lg bg-rose-600 text-white text-xs font-black cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {isLoading || !data ? (
          <div className="bg-white rounded-3xl border border-slate-200 p-16 text-center space-y-3 shadow-sm">
            <Loader2 size={30} className="animate-spin text-indigo-600 mx-auto" />
            <p className="text-xs font-black uppercase tracking-wider text-slate-500">
              Loading monthly dashboard summary...
            </p>
          </div>
        ) : (
          renderUnifiedOrderedBlocks()
        )}
      </main>

      {/* =================================================================== */}
      {/* MODAL 1: ASSIGN NEW TASK (NO SUPER ADMIN + NO ADMIN BADGE + NO AUTOFILL) */}
      {/* =================================================================== */}
      {taskModalOpen && data && (
        <div
          className="fixed inset-0 z-[115] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-3 sm:p-4"
          onClick={() => !submittingTask && setTaskModalOpen(false)}
        >
          <div
            className="bg-white w-full max-w-2xl rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-gradient-to-r from-slate-950 via-violet-950 to-indigo-950 text-white flex items-center justify-between">
              <div>
                <h3 className="text-base font-black">Assign New Task</h3>
                <p className="text-[11px] text-violet-200">
                  Team directory ({data.directory_users.length} members) • Type name or keyword for
                  instant suggestions
                </p>
              </div>
              <button
                type="button"
                disabled={submittingTask}
                onClick={() => setTaskModalOpen(false)}
                className="p-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <form
              onSubmit={handleCreateTask}
              autoComplete="off"
              className="p-5 overflow-y-auto flex-1 space-y-4 text-xs"
            >
              <div>
                <label className="block text-[10.5px] font-black uppercase text-slate-600 mb-1">
                  Task Title *
                </label>
                <input
                  type="text"
                  required
                  value={taskTitle}
                  onChange={(e) => setTaskTitle(e.target.value)}
                  placeholder="e.g. Submit Camp 04Ext LPG report before 4 PM"
                  className="w-full px-3.5 py-2.5 rounded-xl border-2 border-slate-300 focus:border-violet-500 text-sm font-bold outline-none"
                />
              </div>

              <div>
                <label className="block text-[10.5px] font-black uppercase text-slate-600 mb-1">
                  Description / Instructions
                </label>
                <textarea
                  rows={2}
                  value={taskDesc}
                  onChange={(e) => setTaskDesc(e.target.value)}
                  placeholder="Optional details or checklist..."
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 focus:border-violet-500 font-semibold outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-end">
                <div>
                  <label className="block text-[10.5px] font-black uppercase text-slate-600 mb-1">
                    Priority
                  </label>
                  <select
                    value={taskPriority}
                    onChange={(e) => setTaskPriority(e.target.value as any)}
                    className="w-full px-3 py-2.5 rounded-xl border-2 border-slate-300 bg-white font-extrabold outline-none focus:border-violet-500 cursor-pointer"
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="urgent">Urgent 🔥</option>
                  </select>
                </div>

                <div>
                  <SportyDatePicker
                    label="Due Date (Optional • GMT+6)"
                    value={taskDueDate}
                    onChange={setTaskDueDate}
                    allowClear
                    compact
                  />
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[10.5px] font-black uppercase text-slate-700 flex items-center gap-1.5">
                    <Users size={13} className="text-violet-600" /> Assign Recipients *
                  </span>

                  <label className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-violet-100 text-violet-950 border border-violet-300 font-black cursor-pointer">
                    <input
                      type="checkbox"
                      checked={assignAllUsers}
                      onChange={(e) => setAssignAllUsers(e.target.checked)}
                      className="accent-violet-600"
                    />
                    <span>Select All Users ({data.directory_users.length})</span>
                  </label>
                </div>

                {!assignAllUsers && (
                  <>
                    {data.auto_role_groups.length > 0 && (
                      <div className="space-y-1.5">
                        <span className="block text-[10px] font-black uppercase text-indigo-700">
                          Auto Role Groups
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {data.auto_role_groups.map((rg) => {
                            const active = assignRoles.includes(rg.role_name);
                            return (
                              <button
                                key={rg.role_name}
                                type="button"
                                onClick={() =>
                                  setAssignRoles((prev) =>
                                    prev.includes(rg.role_name)
                                      ? prev.filter((r) => r !== rg.role_name)
                                      : [...prev, rg.role_name]
                                  )
                                }
                                className={`px-2.5 py-1 rounded-xl font-extrabold border transition cursor-pointer ${
                                  active
                                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                                    : 'bg-white text-slate-700 border-slate-300 hover:bg-indigo-50'
                                }`}
                              >
                                {rg.role_name} ({rg.member_count})
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {data.task_groups.length > 0 && (
                      <div className="space-y-1.5">
                        <span className="block text-[10px] font-black uppercase text-cyan-800">
                          Manual Custom Groups
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {data.task_groups.map((grp) => {
                            const active = assignGroupIds.includes(grp.id);
                            return (
                              <button
                                key={grp.id}
                                type="button"
                                onClick={() =>
                                  setAssignGroupIds((prev) =>
                                    prev.includes(grp.id)
                                      ? prev.filter((id) => id !== grp.id)
                                      : [...prev, grp.id]
                                  )
                                }
                                className={`px-2.5 py-1 rounded-xl font-extrabold border transition cursor-pointer ${
                                  active
                                    ? 'bg-cyan-600 text-white border-cyan-600'
                                    : 'bg-white text-slate-700 border-slate-300 hover:bg-cyan-50'
                                }`}
                              >
                                {grp.name} ({grp.member_user_ids.length})
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-black uppercase text-slate-600">
                          Individual Users ({assignUserIds.length} selected)
                        </span>
                        <div className="flex items-center gap-2 text-[10.5px]">
                          <button
                            type="button"
                            onClick={() =>
                              setAssignUserIds(data.directory_users.map((u) => u.id))
                            }
                            className="font-extrabold text-indigo-700 hover:underline cursor-pointer"
                          >
                            Select All ({data.directory_users.length})
                          </button>
                          {assignUserIds.length > 0 && (
                            <button
                              type="button"
                              onClick={() => setAssignUserIds([])}
                              className="font-extrabold text-rose-600 hover:underline cursor-pointer"
                            >
                              Clear
                            </button>
                          )}
                        </div>
                      </div>

                      {assignUserIds.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {assignUserIds.map((uid) => {
                            const u = userById.get(uid);
                            if (!u) return null;
                            return (
                              <span
                                key={uid}
                                className="inline-flex items-center gap-1.5 pl-2 pr-1.5 py-1 rounded-full bg-violet-100 text-violet-950 border border-violet-300 text-[11px] font-extrabold"
                              >
                                <span className="w-4 h-4 rounded-full bg-violet-600 text-white text-[9px] flex items-center justify-center font-black">
                                  {getInitials(u.name)}
                                </span>
                                <span>{u.name}</span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setAssignUserIds((prev) => prev.filter((id) => id !== uid))
                                  }
                                  className="w-4 h-4 rounded-full hover:bg-violet-200 flex items-center justify-center cursor-pointer"
                                >
                                  <X size={10} />
                                </button>
                              </span>
                            );
                          })}
                        </div>
                      )}

                      <div className="relative">
                        <Search
                          size={13}
                          className="text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                        />
                        <input
                          type="search"
                          name="task_member_lookup_nofill"
                          autoComplete="new-password"
                          autoCorrect="off"
                          spellCheck={false}
                          data-lpignore="true"
                          value={userPickerSearch}
                          onFocus={() => setUserSuggestOpen(true)}
                          onChange={(e) => {
                            setUserPickerSearch(e.target.value);
                            setUserSuggestOpen(true);
                          }}
                          placeholder="Search member by name or account..."
                          className="w-full pl-8 pr-8 py-2 rounded-xl bg-white border-2 border-slate-300 focus:border-violet-500 text-xs font-bold outline-none"
                        />
                        {userPickerSearch && (
                          <button
                            type="button"
                            onClick={() => setUserPickerSearch('')}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                          >
                            <X size={13} />
                          </button>
                        )}

                        {userSuggestOpen && (
                          <div className="mt-1.5 max-h-44 overflow-y-auto bg-white border-2 border-violet-200 rounded-xl shadow-lg divide-y divide-slate-100">
                            {autocompleteUserSuggestions.length === 0 ? (
                              <div className="px-3 py-3 text-center text-[11px] font-bold text-slate-400">
                                {data.directory_users.length === 0
                                  ? 'No assignable user accounts found.'
                                  : 'No matching unselected users found.'}
                              </div>
                            ) : (
                              autocompleteUserSuggestions.map((u) => {
                                const rightLabel =
                                  u.designation ||
                                  (!isHiddenAdminBadge(u.role_name) ? u.role_name : '');
                                return (
                                  <button
                                    key={u.id}
                                    type="button"
                                    onClick={() => {
                                      setAssignUserIds((prev) =>
                                        prev.includes(u.id) ? prev : [...prev, u.id]
                                      );
                                      setUserPickerSearch('');
                                    }}
                                    className="w-full px-3 py-2 flex items-center justify-between gap-2 hover:bg-violet-50 text-left transition cursor-pointer"
                                  >
                                    <div className="flex items-center gap-2 min-w-0">
                                      <span className="w-6 h-6 rounded-full bg-gradient-to-br from-violet-600 to-indigo-600 text-white text-[10px] font-black flex items-center justify-center shrink-0">
                                        {getInitials(u.name)}
                                      </span>
                                      <div className="min-w-0">
                                        <p className="font-extrabold text-slate-900 text-xs truncate">
                                          {u.name}
                                        </p>
                                        {u.email && (
                                          <p className="text-[10px] text-slate-500 truncate">
                                            {u.email}
                                          </p>
                                        )}
                                      </div>
                                    </div>
                                    {rightLabel && (
                                      <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200 shrink-0">
                                        {rightLabel}
                                      </span>
                                    )}
                                  </button>
                                );
                              })
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={submittingTask}
                  onClick={() => setTaskModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 bg-white font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingTask}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:brightness-110 text-white font-black shadow-md disabled:opacity-45 cursor-pointer"
                >
                  {submittingTask ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <Send size={14} />
                  )}
                  <span>{submittingTask ? 'Assigning...' : 'Assign Task'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL 2: MANUAL USER GROUPS MANAGER                                 */}
      {/* =================================================================== */}
      {groupModalOpen && data && (
        <div
          className="fixed inset-0 z-[115] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-3 sm:p-4"
          onClick={() => !savingGroup && setGroupModalOpen(false)}
        >
          <div
            className="bg-white w-full max-w-xl rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-gradient-to-r from-slate-950 via-cyan-950 to-indigo-950 text-white flex items-center justify-between">
              <div>
                <h3 className="text-base font-black">Manual Task Groups</h3>
                <p className="text-[11px] text-cyan-200">
                  Create custom user groups for quick team task assignment
                </p>
              </div>
              <button
                type="button"
                disabled={savingGroup}
                onClick={() => setGroupModalOpen(false)}
                className="p-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-5 overflow-y-auto flex-1 space-y-4 text-xs">
              {data.task_groups.length > 0 && (
                <div className="space-y-2">
                  <span className="block text-[10.5px] font-black uppercase text-slate-500">
                    Saved Manual Groups ({data.task_groups.length})
                  </span>
                  <div className="space-y-1.5">
                    {data.task_groups.map((g) => (
                      <div
                        key={g.id}
                        className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2"
                      >
                        <div>
                          <p className="font-black text-slate-900">{g.name}</p>
                          <p className="text-[11px] text-slate-500">
                            {g.member_user_ids.length} member(s)
                            {g.description ? ` • ${g.description}` : ''}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteManualGroup(g)}
                          className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 font-bold cursor-pointer"
                        >
                          Delete
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <form
                onSubmit={handleCreateManualGroup}
                autoComplete="off"
                className="p-4 rounded-2xl bg-cyan-50/60 border border-cyan-200 space-y-3"
              >
                <p className="font-black text-cyan-950 text-sm">+ Create New Manual Group</p>

                <input
                  type="text"
                  required
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  placeholder="Group Name * (e.g. Camp 04 Field Team)"
                  className="w-full px-3 py-2 rounded-xl bg-white border border-cyan-300 font-bold outline-none focus:border-cyan-600"
                />

                <input
                  type="text"
                  value={groupDesc}
                  onChange={(e) => setGroupDesc(e.target.value)}
                  placeholder="Short description (optional)"
                  className="w-full px-3 py-2 rounded-xl bg-white border border-cyan-200 font-semibold outline-none focus:border-cyan-600"
                />

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-black uppercase text-cyan-900">
                      Select Members ({groupMemberIds.length}) *
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setGroupMemberIds(
                          groupMemberIds.length === data.directory_users.length
                            ? []
                            : data.directory_users.map((u) => u.id)
                        )
                      }
                      className="text-[10.5px] font-extrabold text-cyan-800 hover:underline cursor-pointer"
                    >
                      {groupMemberIds.length === data.directory_users.length
                        ? 'Unselect All'
                        : 'Select All'}
                    </button>
                  </div>

                  <input
                    type="search"
                    name="group_member_lookup_nofill"
                    autoComplete="new-password"
                    value={groupUserSearch}
                    onChange={(e) => setGroupUserSearch(e.target.value)}
                    placeholder="Search members..."
                    className="w-full px-3 py-1.5 rounded-xl bg-white border border-cyan-200 outline-none"
                  />

                  <div className="max-h-40 overflow-y-auto bg-white border border-cyan-200 rounded-xl divide-y divide-slate-100">
                    {filteredGroupUsers.map((u) => {
                      const rightLabel =
                        u.designation ||
                        (!isHiddenAdminBadge(u.role_name) ? u.role_name : '');
                      return (
                        <label
                          key={u.id}
                          className="px-3 py-2 flex items-center justify-between gap-2 hover:bg-cyan-50/50 cursor-pointer"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <input
                              type="checkbox"
                              checked={groupMemberIds.includes(u.id)}
                              onChange={() =>
                                setGroupMemberIds((prev) =>
                                  prev.includes(u.id)
                                    ? prev.filter((id) => id !== u.id)
                                    : [...prev, u.id]
                                )
                              }
                              className="accent-cyan-600"
                            />
                            <div className="min-w-0">
                              <span className="font-bold text-slate-900 truncate block">
                                {u.name}
                              </span>
                              {u.email && (
                                <span className="text-[10px] text-slate-400 truncate block">
                                  {u.email}
                                </span>
                              )}
                            </div>
                          </div>
                          {rightLabel && (
                            <span className="text-[10px] font-bold text-slate-500 shrink-0">
                              {rightLabel}
                            </span>
                          )}
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setGroupModalOpen(false)}
                    className="px-4 py-2 rounded-xl bg-white border border-slate-300 font-bold cursor-pointer"
                  >
                    Close
                  </button>
                  <button
                    type="submit"
                    disabled={savingGroup || !groupName.trim() || groupMemberIds.length === 0}
                    className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-700 text-white font-black disabled:opacity-45 cursor-pointer"
                  >
                    {savingGroup ? 'Saving...' : 'Save Group'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL 3: UPDATE TASK STATUS WITH NOTE                               */}
      {/* =================================================================== */}
      {statusModalTask && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4"
          onClick={() => !updatingTaskStatus && setStatusModalTask(null)}
        >
          <div
            className="bg-white w-full max-w-md rounded-3xl shadow-2xl border border-slate-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between">
              <div>
                <h3 className="text-sm font-black">Update Task Status</h3>
                <p className="text-[11px] text-slate-300 truncate max-w-[300px]">
                  {statusModalTask.title}
                </p>
              </div>
              <button
                type="button"
                disabled={updatingTaskStatus}
                onClick={() => setStatusModalTask(null)}
                className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 cursor-pointer"
              >
                <X size={15} />
              </button>
            </div>

            <form onSubmit={handleConfirmTaskStatus} className="p-5 space-y-4 text-xs">
              <div>
                <label className="block text-[10.5px] font-black uppercase text-slate-600 mb-1.5">
                  Select Status
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: 'completed', label: '✓ Solved / Completed' },
                      { id: 'in_progress', label: '⚡ In Progress' },
                      { id: 'pending', label: '⏳ Pending' },
                      { id: 'cancelled', label: '✕ Cancelled' },
                    ] as const
                  ).map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setNextTaskStatus(st.id)}
                      className={`py-2 px-3 rounded-xl font-black border-2 transition cursor-pointer ${
                        nextTaskStatus === st.id
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-[10.5px] font-black uppercase text-slate-600 mb-1">
                  Note / Remark (Optional)
                </label>
                <textarea
                  rows={3}
                  value={statusNote}
                  onChange={(e) => setStatusNote(e.target.value)}
                  placeholder="Write an update note..."
                  className="w-full px-3 py-2 rounded-xl border-2 border-slate-300 focus:border-indigo-500 font-semibold outline-none"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  disabled={updatingTaskStatus}
                  onClick={() => setStatusModalTask(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 bg-white font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={updatingTaskStatus}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black disabled:opacity-45 cursor-pointer"
                >
                  {updatingTaskStatus ? 'Updating...' : 'Save Status & Note'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}