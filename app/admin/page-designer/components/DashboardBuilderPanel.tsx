'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowRight,
  BarChart2,
  BarChart3,
  Calculator,
  Calendar,
  CheckCircle2,
  Clock,
  Columns,
  Copy,
  Database,
  Edit3,
  ExternalLink,
  Eye,
  Filter,
  Gauge,
  Grid,
  GripVertical,
  KeyRound,
  Layers,
  LayoutGrid,
  LineChart,
  Loader2,
  MapPin,
  Minus,
  Monitor,
  Palette,
  Percent,
  PieChart,
  Plus,
  RotateCcw,
  Save,
  Search,
  Settings,
  Shield,
  Sliders,
  Smartphone,
  Sparkles,
  Table,
  Target,
  Trash2,
  TrendingUp,
  Trophy,
  User,
  Wand2,
  X,
  XCircle,
  Zap,
} from 'lucide-react';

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

export type InfoFieldKey =
  | 'clock'
  | 'date'
  | 'user_name'
  | 'user_role'
  | 'assigned_dps'
  | 'holiday_status';

export interface BuiltinModuleSettings {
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

export interface CustomDashboardCard {
  id: string;
  kind: CustomVisualKind;
  title: string;
  subtitle: string;
  badgeText?: string;
  visibleToRoles: string[];
  enabled: boolean;
  sortOrder: number;
  width: '1' | '2' | '3';
  colSpan?: number;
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
  infoFields?: InfoFieldKey[];
  tablePreset?: 'dp_summary' | 'manifest_summary' | 'pending_summary';
}

export interface DashboardConfig {
  heroTitle: string;
  heroSubtitle: string;
  heroGradient: string;
  gridColumns?: number;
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

export interface SavedDynamicPageRecord {
  id?: string;
  page_key: string;
  page_title: string;
  is_template: boolean;
  config: DashboardConfig;
  updated_by?: string | null;
  updated_at?: string | null;
}

interface DashboardBuilderPanelProps {
  pageKey: string;
  pageTitle: string;
  isTemplate: boolean;
  initialConfig: DashboardConfig;
  defaultConfig: DashboardConfig;
  availableRoles: string[];
  allowedTables: string[];
  templates: SavedDynamicPageRecord[];
  onRefreshPages: (selectKeyAfter?: string) => Promise<void>;
  onNotify: (type: 'ok' | 'err', text: string) => void;
}

type VisualCategory = 'all' | 'kpi' | 'gauge' | 'chart' | 'table' | 'context';

interface PowerBiVisualDef {
  kind: CustomVisualKind;
  category: Exclude<VisualCategory, 'all'>;
  title: string;
  desc: string;
  grad: string;
  icon: any;
  defaultWidth: '1' | '2' | '3';
}

const POWER_BI_VISUALS: PowerBiVisualDef[] = [
  {
    kind: 'kpi_card',
    category: 'kpi',
    title: 'KPI Metric Card',
    desc: 'Single large live operational KPI tile',
    grad: 'from-indigo-600 to-cyan-500',
    icon: Activity,
    defaultWidth: '1',
  },
  {
    kind: 'formula_kpi',
    category: 'kpi',
    title: 'ƒx Formula KPI',
    desc: 'Calculate custom formulas across cubes',
    grad: 'from-violet-600 to-indigo-600',
    icon: Calculator,
    defaultWidth: '1',
  },
  {
    kind: 'db_query_kpi',
    category: 'kpi',
    title: 'Live DB Table KPI',
    desc: 'Direct SQL Count or Sum from any table',
    grad: 'from-sky-700 to-blue-700',
    icon: Database,
    defaultWidth: '1',
  },
  {
    kind: 'multi_kpi_strip',
    category: 'kpi',
    title: 'Multi-KPI 4-Box Strip',
    desc: '4 live KPI cubes side-by-side in one banner',
    grad: 'from-slate-900 via-indigo-950 to-slate-800',
    icon: Columns,
    defaultWidth: '3',
  },
  {
    kind: 'comparison_card',
    category: 'kpi',
    title: 'Actual vs Target Delta',
    desc: 'Side-by-side Actual, Target & % Rate',
    grad: 'from-emerald-600 to-teal-500',
    icon: Percent,
    defaultWidth: '1',
  },
  {
    kind: 'gauge_ring',
    category: 'gauge',
    title: 'Radial Gauge Ring',
    desc: 'Circular SVG achievement progress ring',
    grad: 'from-emerald-600 to-cyan-500',
    icon: Gauge,
    defaultWidth: '1',
  },
  {
    kind: 'semi_gauge',
    category: 'gauge',
    title: 'Speedometer Arc',
    desc: 'Semi-circle Power BI performance gauge',
    grad: 'from-orange-600 to-rose-500',
    icon: Target,
    defaultWidth: '1',
  },
  {
    kind: 'progress_bar',
    category: 'gauge',
    title: 'Progress Bar Cube',
    desc: 'Sporty goal bar with numerator & target',
    grad: 'from-amber-600 to-orange-500',
    icon: TrendingUp,
    defaultWidth: '2',
  },
  {
    kind: 'bullet_chart',
    category: 'gauge',
    title: 'Power BI Bullet Chart',
    desc: 'Layered threshold bands + target marker',
    grad: 'from-indigo-700 to-violet-700',
    icon: Sliders,
    defaultWidth: '2',
  },
  {
    kind: 'funnel_chart',
    category: 'chart',
    title: 'Funnel Conversion Chart',
    desc: 'Multi-stage Target → Achieved → Remaining',
    grad: 'from-violet-600 to-purple-600',
    icon: Filter,
    defaultWidth: '2',
  },
  {
    kind: 'bar_chart',
    category: 'chart',
    title: 'Horizontal Bar Graph',
    desc: 'Compare DPs, manifests, or custom cubes',
    grad: 'from-slate-900 to-indigo-900',
    icon: BarChart3,
    defaultWidth: '2',
  },
  {
    kind: 'column_chart',
    category: 'chart',
    title: 'Vertical Column Chart',
    desc: 'Tall vertical bars across DPs or categories',
    grad: 'from-blue-700 to-cyan-600',
    icon: BarChart2,
    defaultWidth: '2',
  },
  {
    kind: 'stacked_bar',
    category: 'chart',
    title: '100% Stacked Bar',
    desc: 'Proportional share breakdown across items',
    grad: 'from-slate-900 to-slate-800',
    icon: Layers,
    defaultWidth: '2',
  },
  {
    kind: 'donut_chart',
    category: 'chart',
    title: 'Interactive Donut Chart',
    desc: 'Color-coded ring chart with center total',
    grad: 'from-indigo-700 to-slate-900',
    icon: PieChart,
    defaultWidth: '2',
  },
  {
    kind: 'pie_chart',
    category: 'chart',
    title: 'Share Pie Chart',
    desc: 'Classic pie distribution with % legend',
    grad: 'from-fuchsia-700 to-indigo-800',
    icon: PieChart,
    defaultWidth: '2',
  },
  {
    kind: 'area_sparkline',
    category: 'chart',
    title: 'Daily Area Sparkline',
    desc: 'Filled SVG area curve of daily HH trend',
    grad: 'from-teal-600 to-emerald-600',
    icon: LineChart,
    defaultWidth: '2',
  },
  {
    kind: 'line_trend',
    category: 'chart',
    title: 'Daily Line Trend',
    desc: 'Clean daily submission velocity polyline',
    grad: 'from-sky-600 to-indigo-600',
    icon: TrendingUp,
    defaultWidth: '2',
  },
  {
    kind: 'waterfall_chart',
    category: 'chart',
    title: 'LPG Waterfall Bridge',
    desc: 'Setup → +Backlog → Net → -Achieved → Rem',
    grad: 'from-slate-900 via-emerald-950 to-slate-900',
    icon: BarChart3,
    defaultWidth: '2',
  },
  {
    kind: 'leaderboard_list',
    category: 'table',
    title: 'Top Performers Rank',
    desc: 'Gold/Silver/Bronze ranked DP leaderboard',
    grad: 'from-amber-600 via-orange-600 to-rose-600',
    icon: Trophy,
    defaultWidth: '1',
  },
  {
    kind: 'heatmap_grid',
    category: 'table',
    title: 'Intensity Heatmap Grid',
    desc: 'Color-shaded intensity tiles per DP/Type',
    grad: 'from-rose-700 to-indigo-900',
    icon: Grid,
    defaultWidth: '2',
  },
  {
    kind: 'treemap_tiles',
    category: 'table',
    title: 'Treemap Ratio Tiles',
    desc: 'Weighted proportional mosaic data blocks',
    grad: 'from-indigo-800 to-cyan-700',
    icon: LayoutGrid,
    defaultWidth: '2',
  },
  {
    kind: 'mini_table',
    category: 'table',
    title: 'Summary Matrix Table',
    desc: 'Compact live DP / Manifest / Pending table',
    grad: 'from-slate-900 via-indigo-950 to-slate-900',
    icon: Table,
    defaultWidth: '2',
  },
  {
    kind: 'info_badge',
    category: 'context',
    title: 'Live Clock / User / DP',
    desc: 'GMT+6 Clock, Date, Name, Role & Assigned DPs',
    grad: 'from-sky-700 to-indigo-800',
    icon: Clock,
    defaultWidth: '2',
  },
  {
    kind: 'poster_banner',
    category: 'context',
    title: 'Flashing Poster Banner',
    desc: 'Gradient announcement card with CTA link',
    grad: 'from-rose-600 to-orange-500',
    icon: Sparkles,
    defaultWidth: '3',
  },
];

interface MetricCubeDef {
  key: string;
  label: string;
  category: 'distribution' | 'stock' | 'tasks';
  sample: number;
  unit?: string;
  defaultGradient: string;
}

const METRIC_CUBES_CATALOG: MetricCubeDef[] = [
  {
    key: 'lpg_refill_target',
    label: 'LPG Refill Target (Setup + Backlog)',
    category: 'distribution',
    sample: 69605,
    unit: 'HH',
    defaultGradient: 'from-orange-600 via-amber-500 to-rose-500',
  },
  {
    key: 'lpg_refill_setup_target',
    label: 'LPG Refill Setup Target Only',
    category: 'distribution',
    sample: 66961,
    unit: 'HH',
    defaultGradient: 'from-amber-600 via-orange-500 to-rose-500',
  },
  {
    key: 'lpg_refill_backlog',
    label: 'LPG Monthly Backlog',
    category: 'distribution',
    sample: 2644,
    unit: 'HH',
    defaultGradient: 'from-rose-600 via-red-600 to-orange-500',
  },
  {
    key: 'lpg_refill_achieved',
    label: 'LPG Refill Achieved (Reports)',
    category: 'distribution',
    sample: 41820,
    unit: 'HH',
    defaultGradient: 'from-emerald-600 via-teal-500 to-cyan-500',
  },
  {
    key: 'lpg_refill_remaining',
    label: 'LPG Refill Remaining',
    category: 'distribution',
    sample: 27785,
    unit: 'HH',
    defaultGradient: 'from-violet-600 via-purple-600 to-indigo-600',
  },
  {
    key: 'lpg_refill_pct',
    label: 'LPG Refill Achievement %',
    category: 'distribution',
    sample: 60.1,
    unit: '%',
    defaultGradient: 'from-indigo-600 via-blue-600 to-cyan-500',
  },
  {
    key: 'running_lpg_manifests',
    label: 'Running LPG Manifests',
    category: 'distribution',
    sample: 14,
    defaultGradient: 'from-orange-600 via-amber-500 to-rose-500',
  },
  {
    key: 'running_nfi_manifests',
    label: 'Running NFI Manifests',
    category: 'distribution',
    sample: 28,
    defaultGradient: 'from-emerald-600 via-teal-500 to-cyan-500',
  },
  {
    key: 'total_active_manifests',
    label: 'Total Active Manifests',
    category: 'distribution',
    sample: 42,
    defaultGradient: 'from-slate-900 via-indigo-950 to-slate-800',
  },
  {
    key: 'pending_report_days_total',
    label: 'Pending Report Days (Period)',
    category: 'distribution',
    sample: 4,
    unit: 'Days',
    defaultGradient: 'from-rose-600 via-red-600 to-orange-500',
  },
  {
    key: 'submitted_today_dp_count',
    label: 'DPs Submitted Today',
    category: 'distribution',
    sample: 9,
    unit: 'DPs',
    defaultGradient: 'from-emerald-600 via-teal-500 to-cyan-500',
  },
  {
    key: 'total_accessible_dps',
    label: 'Assigned Distribution Points',
    category: 'distribution',
    sample: 11,
    unit: 'DPs',
    defaultGradient: 'from-sky-700 via-blue-700 to-indigo-800',
  },
  {
    key: 'today_distributed_qty',
    label: 'Today Distributed Quantity',
    category: 'distribution',
    sample: 1450,
    unit: 'Units',
    defaultGradient: 'from-indigo-600 via-blue-600 to-cyan-500',
  },
  {
    key: 'today_distributed_hh',
    label: 'Today Distributed HH',
    category: 'distribution',
    sample: 860,
    unit: 'HH',
    defaultGradient: 'from-emerald-600 via-teal-500 to-cyan-500',
  },
  {
    key: 'month_distributed_qty',
    label: 'Period Distributed Quantity',
    category: 'distribution',
    sample: 38240,
    unit: 'Units',
    defaultGradient: 'from-indigo-600 via-blue-600 to-cyan-500',
  },
  {
    key: 'month_distributed_hh',
    label: 'Period Distributed HH',
    category: 'distribution',
    sample: 24510,
    unit: 'HH',
    defaultGradient: 'from-violet-600 via-purple-600 to-indigo-600',
  },
  {
    key: 'total_manifest_target',
    label: 'All Active Manifests Target',
    category: 'distribution',
    sample: 108000,
    unit: 'HH',
    defaultGradient: 'from-slate-900 via-indigo-950 to-slate-800',
  },
  {
    key: 'total_manifest_achieved',
    label: 'All Manifests Achieved (Reports)',
    category: 'distribution',
    sample: 52100,
    unit: 'HH',
    defaultGradient: 'from-emerald-600 via-teal-500 to-cyan-500',
  },
  {
    key: 'total_manifest_remaining',
    label: 'All Manifests Remaining',
    category: 'distribution',
    sample: 55900,
    unit: 'HH',
    defaultGradient: 'from-amber-600 via-orange-500 to-rose-500',
  },
  {
    key: 'total_manifest_pct',
    label: 'Overall Manifest Achievement %',
    category: 'distribution',
    sample: 48.2,
    unit: '%',
    defaultGradient: 'from-indigo-600 via-blue-600 to-cyan-500',
  },
  {
    key: 'available_nfi_items_count',
    label: 'Available NFI Items (Unique)',
    category: 'stock',
    sample: 36,
    unit: 'Items',
    defaultGradient: 'from-indigo-600 via-blue-600 to-cyan-500',
  },
  {
    key: 'available_nfi_units',
    label: 'Available NFI Stock Units',
    category: 'stock',
    sample: 48250,
    unit: 'Units',
    defaultGradient: 'from-emerald-600 via-teal-500 to-cyan-500',
  },
  {
    key: 'available_lpg_units',
    label: 'Available LPG Stock Units',
    category: 'stock',
    sample: 12400,
    unit: 'Units',
    defaultGradient: 'from-orange-600 via-amber-500 to-rose-500',
  },
  {
    key: 'total_available_units',
    label: 'Total Warehouse Stock Units',
    category: 'stock',
    sample: 60650,
    unit: 'Units',
    defaultGradient: 'from-sky-700 via-blue-700 to-indigo-800',
  },
  {
    key: 'low_stock_count',
    label: 'Low Stock Items (<10)',
    category: 'stock',
    sample: 3,
    unit: 'Items',
    defaultGradient: 'from-rose-600 via-red-600 to-orange-500',
  },
  {
    key: 'period_stock_in',
    label: 'Period Stock Received (IN)',
    category: 'stock',
    sample: 1200,
    unit: 'Units',
    defaultGradient: 'from-emerald-600 via-teal-500 to-cyan-500',
  },
  {
    key: 'period_stock_out',
    label: 'Period Stock Issued (OUT)',
    category: 'stock',
    sample: 980,
    unit: 'Units',
    defaultGradient: 'from-amber-600 via-orange-500 to-rose-500',
  },
  {
    key: 'open_tasks_count',
    label: 'Assigned Active Tasks',
    category: 'tasks',
    sample: 7,
    defaultGradient: 'from-violet-600 via-purple-600 to-indigo-600',
  },
  {
    key: 'urgent_tasks_count',
    label: 'Urgent / Overdue Tasks',
    category: 'tasks',
    sample: 2,
    defaultGradient: 'from-rose-600 via-red-600 to-orange-500',
  },
  {
    key: 'solved_tasks_count',
    label: 'Solved Tasks',
    category: 'tasks',
    sample: 24,
    defaultGradient: 'from-emerald-600 via-teal-500 to-cyan-500',
  },
  {
    key: 'total_alerts_count',
    label: 'Total Live Alerts',
    category: 'tasks',
    sample: 5,
    defaultGradient: 'from-rose-600 via-red-600 to-orange-500',
  },
];

const INFO_FIELD_OPTIONS: { key: InfoFieldKey; label: string; icon: any }[] = [
  { key: 'clock', label: 'Live Time (GMT+6)', icon: Clock },
  { key: 'date', label: 'Current Date', icon: Calendar },
  { key: 'user_name', label: 'User Name', icon: User },
  { key: 'user_role', label: 'User Role', icon: Shield },
  { key: 'assigned_dps', label: 'Assigned DPs', icon: MapPin },
  { key: 'holiday_status', label: 'Holiday / Workday Status', icon: Sparkles },
];

const HERO_GRADIENTS: { name: string; value: string }[] = [
  { name: 'Cyber Indigo', value: 'from-slate-950 via-indigo-950 to-slate-900' },
  { name: 'Emerald Ops', value: 'from-slate-950 via-emerald-950 to-teal-950' },
  { name: 'Sunset Sport', value: 'from-slate-950 via-rose-950 to-orange-950' },
  { name: 'Royal Violet', value: 'from-slate-950 via-violet-950 to-indigo-950' },
  { name: 'Ocean Deep', value: 'from-slate-950 via-sky-950 to-cyan-950' },
];

const CARD_GRADIENTS: { name: string; value: string }[] = [
  { name: 'Indigo → Cyan', value: 'from-indigo-600 via-blue-600 to-cyan-500' },
  { name: 'Emerald → Teal', value: 'from-emerald-600 via-teal-500 to-cyan-500' },
  { name: 'Sunset Flame', value: 'from-rose-600 via-red-600 to-orange-500' },
  { name: 'Amber Gold', value: 'from-amber-600 via-orange-500 to-rose-500' },
  { name: 'Electric Violet', value: 'from-violet-600 via-purple-600 to-indigo-600' },
  { name: 'Obsidian Carbon', value: 'from-slate-900 via-indigo-950 to-slate-800' },
  { name: 'Fuchsia Neon', value: 'from-fuchsia-600 via-pink-600 to-rose-500' },
  { name: 'Deep Ocean', value: 'from-sky-700 via-blue-700 to-indigo-800' },
];

const WEEKDAYS = [
  { idx: 0, short: 'Sun' },
  { idx: 1, short: 'Mon' },
  { idx: 2, short: 'Tue' },
  { idx: 3, short: 'Wed' },
  { idx: 4, short: 'Thu' },
  { idx: 5, short: 'Fri' },
  { idx: 6, short: 'Sat' },
];

function getCanvasGridClass(cols: number, isMobile: boolean): string {
  if (isMobile) return 'grid-cols-1';
  if (cols === 2) return 'grid-cols-2';
  if (cols === 4) return 'grid-cols-4';
  if (cols === 6) return 'grid-cols-6';
  return 'grid-cols-3';
}

function getCanvasSpanClass(span: number, gridCols: number, isMobile: boolean): string {
  if (isMobile) return 'col-span-1';
  const clamped = Math.min(gridCols, Math.max(1, span));
  if (clamped >= gridCols) return 'col-span-full';
  if (clamped === 1) return 'col-span-1';
  if (clamped === 2) return 'col-span-2';
  if (clamped === 3) return 'col-span-3';
  if (clamped === 4) return 'col-span-4';
  if (clamped === 5) return 'col-span-5';
  return 'col-span-full';
}

function isRoleMatched(allowedRoles: string[], previewRole: string): boolean {
  if (previewRole === 'ALL_PREVIEW') return true;
  if (!Array.isArray(allowedRoles) || allowedRoles.length === 0) return true;
  const low = previewRole.trim().toLowerCase();
  return allowedRoles.some((r) => {
    const c = String(r || '').trim().toLowerCase();
    return c === 'all' || c === low;
  });
}

type UnifiedCanvasItem =
  | {
      uid: string;
      itemType: 'builtin';
      sortOrder: number;
      builtin: DashboardConfig['cards'][number];
    }
  | {
      uid: string;
      itemType: 'custom';
      sortOrder: number;
      custom: CustomDashboardCard;
    };

export default function DashboardBuilderPanel({
  pageKey,
  pageTitle,
  isTemplate,
  initialConfig,
  defaultConfig,
  availableRoles,
  allowedTables,
  templates,
  onRefreshPages,
  onNotify,
}: DashboardBuilderPanelProps) {
  const [config, setConfig] = useState<DashboardConfig>(() => ({
    ...initialConfig,
    gridColumns: [2, 3, 4, 6].includes(Number(initialConfig.gridColumns))
      ? Number(initialConfig.gridColumns)
      : 3,
  }));
  const [editableTitle, setEditableTitle] = useState<string>(pageTitle);

  const [bankTab, setBankTab] = useState<
    'visuals' | 'cubes' | 'modules' | 'hero_rules' | 'templates'
  >('visuals');
  const [visualSearch, setVisualSearch] = useState<string>('');
  const [visualCatFilter, setVisualCatFilter] = useState<VisualCategory>('all');
  const [cubeSearch, setCubeSearch] = useState<string>('');
  const [cubeCatFilter, setCubeCatFilter] = useState<'all' | 'distribution' | 'stock' | 'tasks'>(
    'all'
  );

  const [viewportMode, setViewportMode] = useState<'desktop' | 'mobile'>('desktop');
  const [previewRole, setPreviewRole] = useState<string>('ALL_PREVIEW');
  const [draggedUid, setDraggedUid] = useState<string | null>(null);

  const [cardDraft, setCardDraft] = useState<CustomDashboardCard | null>(null);
  const [editingExistingCard, setEditingExistingCard] = useState<boolean>(false);
  const [editingBuiltinId, setEditingBuiltinId] = useState<BuiltinCardId | null>(null);

  const [masterPwdSession, setMasterPwdSession] = useState<string>('');
  const [actionModal, setActionModal] = useState<{
    mode: 'publish' | 'save_template' | 'delete_page';
  } | null>(null);
  const [pwdInput, setPwdInput] = useState<string>('');
  const [templateTitleInput, setTemplateTitleInput] = useState<string>('');
  const [modalError, setModalError] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  useEffect(() => {
    setConfig({
      ...initialConfig,
      gridColumns: [2, 3, 4, 6].includes(Number(initialConfig.gridColumns))
        ? Number(initialConfig.gridColumns)
        : 3,
    });
    setEditableTitle(pageTitle);
  }, [pageKey, pageTitle, initialConfig]);

  const gridCols = [2, 3, 4, 6].includes(Number(config.gridColumns))
    ? Number(config.gridColumns)
    : 3;

  const sampleMetricMap = useMemo(() => {
    const map: Record<string, number> = {};
    for (const m of METRIC_CUBES_CATALOG) map[m.key] = m.sample;
    return map;
  }, []);

  const unifiedItems = useMemo<UnifiedCanvasItem[]>(() => {
    const list: UnifiedCanvasItem[] = [
      ...(config.cards || []).map((b) => ({
        uid: `builtin::${b.id}`,
        itemType: 'builtin' as const,
        sortOrder: Number(b.sortOrder) || 10,
        builtin: b,
      })),
      ...(config.customCards || []).map((c) => ({
        uid: `custom::${c.id}`,
        itemType: 'custom' as const,
        sortOrder: Number(c.sortOrder) || 10,
        custom: c,
      })),
    ];
    return list.sort((a, b) => a.sortOrder - b.sortOrder);
  }, [config.cards, config.customCards]);

  const visibleCanvasItems = useMemo(() => {
    return unifiedItems.filter((item) => {
      if (item.itemType === 'builtin') {
        return item.builtin.enabled && isRoleMatched(item.builtin.visibleToRoles, previewRole);
      }
      return item.custom.enabled && isRoleMatched(item.custom.visibleToRoles, previewRole);
    });
  }, [unifiedItems, previewRole]);

  const applyUnifiedOrder = (reordered: UnifiedCanvasItem[]) => {
    const builtinOrder = new Map<string, number>();
    const customOrder = new Map<string, number>();
    reordered.forEach((item, idx) => {
      const orderVal = idx + 1;
      if (item.itemType === 'builtin') builtinOrder.set(item.builtin.id, orderVal);
      else customOrder.set(item.custom.id, orderVal);
    });

    setConfig((prev) => ({
      ...prev,
      cards: prev.cards
        .map((c) => ({ ...c, sortOrder: builtinOrder.get(c.id) ?? c.sortOrder }))
        .sort((a, b) => a.sortOrder - b.sortOrder),
      customCards: (prev.customCards || [])
        .map((c) => ({ ...c, sortOrder: customOrder.get(c.id) ?? c.sortOrder }))
        .sort((a, b) => a.sortOrder - b.sortOrder),
    }));
  };

  const moveUnifiedItem = (uid: string, dir: -1 | 1) => {
    const list = [...unifiedItems];
    const idx = list.findIndex((i) => i.uid === uid);
    const target = idx + dir;
    if (idx < 0 || target < 0 || target >= list.length) return;
    const [moved] = list.splice(idx, 1);
    list.splice(target, 0, moved);
    applyUnifiedOrder(list);
  };

  const handleCanvasDrop = (targetUid: string) => {
    if (!draggedUid || draggedUid === targetUid) return;
    const list = [...unifiedItems];
    const fromIdx = list.findIndex((i) => i.uid === draggedUid);
    const toIdx = list.findIndex((i) => i.uid === targetUid);
    if (fromIdx < 0 || toIdx < 0) return;
    const [moved] = list.splice(fromIdx, 1);
    list.splice(toIdx, 0, moved);
    setDraggedUid(null);
    applyUnifiedOrder(list);
  };

  const nextSortOrder = () => {
    const maxOrder = unifiedItems.reduce((mx, i) => Math.max(mx, i.sortOrder), 0);
    return maxOrder + 1;
  };

  // =========================================================================
  // PAGE GRID COLUMNS & CARD COLUMN SPAN / ROW HEIGHT / ROW DIVIDER CONTROLS
  // =========================================================================
  const handleChangeGridColumns = (nextCols: number) => {
    const prevCols = gridCols;
    setConfig((prev) => ({
      ...prev,
      gridColumns: nextCols,
      cards: (prev.cards || []).map((c) => {
        const curSpan = Number(c.colSpan) || prevCols;
        const nextSpan = curSpan >= prevCols ? nextCols : Math.min(nextCols, Math.max(1, curSpan));
        return { ...c, colSpan: nextSpan };
      }),
      customCards: (prev.customCards || []).map((c) => {
        if (c.kind === 'row_divider') return { ...c, colSpan: nextCols };
        const curSpan = Number(c.colSpan) || Number(c.width) || 1;
        const nextSpan = curSpan >= prevCols ? nextCols : Math.min(nextCols, Math.max(1, curSpan));
        return {
          ...c,
          colSpan: nextSpan,
          width: String(Math.min(3, nextSpan)) as '1' | '2' | '3',
        };
      }),
    }));
  };

  const adjustBuiltinColSpan = (id: BuiltinCardId, delta: -1 | 1) => {
    setConfig((prev) => ({
      ...prev,
      cards: prev.cards.map((c) => {
        if (c.id !== id) return c;
        const cur = Number(c.colSpan) || gridCols;
        const next = Math.min(gridCols, Math.max(1, cur + delta));
        return { ...c, colSpan: next };
      }),
    }));
  };

  const adjustCustomColSpan = (cardId: string, delta: -1 | 1) => {
    setConfig((prev) => ({
      ...prev,
      customCards: (prev.customCards || []).map((c) => {
        if (c.id !== cardId) return c;
        const cur = Number(c.colSpan) || Number(c.width) || 1;
        const next = Math.min(gridCols, Math.max(1, cur + delta));
        return {
          ...c,
          colSpan: next,
          width: String(Math.min(3, next)) as '1' | '2' | '3',
        };
      }),
    }));
  };

  const cycleCustomRowHeight = (cardId: string) => {
    setConfig((prev) => ({
      ...prev,
      customCards: (prev.customCards || []).map((c) => {
        if (c.id !== cardId) return c;
        const nextH: 'compact' | 'normal' | 'tall' =
          c.rowHeight === 'compact' ? 'normal' : c.rowHeight === 'tall' ? 'compact' : 'tall';
        return { ...c, rowHeight: nextH };
      }),
    }));
  };

  const addRowDividerToCanvas = () => {
    const newRow: CustomDashboardCard = {
      id: `row_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      kind: 'row_divider',
      title: 'New Section Row',
      subtitle: '',
      visibleToRoles: ['ALL'],
      enabled: true,
      sortOrder: nextSortOrder(),
      width: '3',
      colSpan: gridCols,
      rowHeight: 'compact',
      gradientPreset: 'from-slate-900 to-indigo-950',
      borderEffect: 'none',
    };
    setConfig((prev) => ({
      ...prev,
      customCards: [...(prev.customCards || []), newRow],
    }));
    onNotify('ok', 'Added new Row / Section break! Drag it anywhere on the canvas.');
  };

  const updateRowDividerTitle = (cardId: string, title: string) => {
    setConfig((prev) => ({
      ...prev,
      customCards: (prev.customCards || []).map((c) =>
        c.id === cardId ? { ...c, title } : c
      ),
    }));
  };

  // =========================================================================
  // 24 POWER BI VISUALS FACTORY
  // =========================================================================
  const buildPresetVisualCard = (kind: CustomVisualKind): CustomDashboardCard => {
    const meta = POWER_BI_VISUALS.find((v) => v.kind === kind);
    const defaultSpan = Math.min(gridCols, Number(meta?.defaultWidth) || 1);
    return {
      id: `card_${kind}_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      kind,
      title: meta?.title || 'Live Power BI Card',
      subtitle: meta?.desc || 'Live operational visual',
      badgeText: (meta?.category || 'POWER BI').toUpperCase(),
      visibleToRoles: ['ALL'],
      enabled: true,
      sortOrder: nextSortOrder(),
      width: meta?.defaultWidth || '1',
      colSpan: defaultSpan,
      rowHeight: 'normal',
      gradientPreset: meta?.grad || 'from-indigo-600 via-blue-600 to-cyan-500',
      borderEffect: kind === 'poster_banner' ? 'flash' : 'none',
      sourceType:
        kind === 'formula_kpi'
          ? 'formula'
          : kind === 'db_query_kpi'
          ? 'table_metric'
          : 'builtin_metric',
      metricKey: 'lpg_refill_achieved',
      formulaExpression: '([lpg_refill_achieved] / [lpg_refill_target]) * 100',
      unitSuffix: kind === 'formula_kpi' ? '%' : 'HH',
      targetSourceType: 'builtin_metric',
      targetMetricKey: 'lpg_refill_target',
      targetManualValue: 1000,
      tableName: 'distributions',
      tableAgg: 'count',
      tableColumn: 'quantity',
      barDataMode:
        kind === 'leaderboard_list' || kind === 'bar_chart' || kind === 'column_chart'
          ? 'dp_lpg_progress'
          : 'manifest_type_progress',
      barSeries: [
        { label: 'LPG Active', metricKey: 'running_lpg_manifests' },
        { label: 'NFI Active', metricKey: 'running_nfi_manifests' },
        { label: 'Period HH', metricKey: 'month_distributed_hh' },
        { label: 'Pending Days', metricKey: 'pending_report_days_total' },
      ],
      funnelStages: [
        { label: 'Total Target', sourceType: 'builtin_metric', metricKey: 'total_manifest_target' },
        {
          label: 'Achieved (Reports)',
          sourceType: 'builtin_metric',
          metricKey: 'total_manifest_achieved',
        },
        {
          label: 'Remaining Balance',
          sourceType: 'builtin_metric',
          metricKey: 'total_manifest_remaining',
        },
      ],
      infoFields: ['clock', 'date', 'user_name', 'user_role', 'assigned_dps', 'holiday_status'],
      tablePreset: 'dp_summary',
      ctaLabel: kind === 'poster_banner' ? 'Open Distribution Report' : '',
      ctaHref: kind === 'poster_banner' ? '/distribution/report' : '',
    };
  };

  const quickAddVisualToCanvas = (kind: CustomVisualKind, openModalImmediately = false) => {
    const newCard = buildPresetVisualCard(kind);
    if (openModalImmediately) {
      setEditingExistingCard(false);
      setCardDraft(newCard);
      return;
    }
    setConfig((prev) => ({
      ...prev,
      customCards: [...(prev.customCards || []), newCard],
    }));
    onNotify('ok', `Added "${newCard.title}" to canvas! Use −/+ to resize columns.`);
  };

  const quickAddMetricCubeToCanvas = (cube: MetricCubeDef) => {
    const newCard: CustomDashboardCard = {
      id: `cube_${cube.key}_${Date.now()}`,
      kind: cube.unit === '%' ? 'gauge_ring' : 'kpi_card',
      title: cube.label,
      subtitle: `Live ${cube.category} cube`,
      badgeText: cube.category.toUpperCase(),
      visibleToRoles: ['ALL'],
      enabled: true,
      sortOrder: nextSortOrder(),
      width: '1',
      colSpan: 1,
      rowHeight: 'normal',
      gradientPreset: cube.defaultGradient,
      borderEffect: 'none',
      sourceType: 'builtin_metric',
      metricKey: cube.key,
      unitSuffix: cube.unit || '',
    };
    setConfig((prev) => ({
      ...prev,
      customCards: [...(prev.customCards || []), newCard],
    }));
    onNotify('ok', `Added cube "${cube.label}" to canvas!`);
  };

  const quickAddIdentityCubeToCanvas = (field: InfoFieldKey, label: string) => {
    const newCard: CustomDashboardCard = {
      id: `info_${field}_${Date.now()}`,
      kind: 'info_badge',
      title: label,
      subtitle: 'Live user & system context',
      badgeText: 'CONTEXT CUBE',
      visibleToRoles: ['ALL'],
      enabled: true,
      sortOrder: nextSortOrder(),
      width: '1',
      colSpan: 1,
      rowHeight: 'compact',
      gradientPreset: 'from-slate-900 via-indigo-950 to-slate-800',
      borderEffect: 'glow',
      infoFields: [field],
    };
    setConfig((prev) => ({
      ...prev,
      customCards: [...(prev.customCards || []), newCard],
    }));
    onNotify('ok', `Added "${label}" cube to canvas!`);
  };

  const duplicateCustomCard = (card: CustomDashboardCard) => {
    const copy: CustomDashboardCard = {
      ...card,
      id: `card_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      title: `${card.title} (Copy)`,
      sortOrder: nextSortOrder(),
    };
    setConfig((prev) => ({
      ...prev,
      customCards: [...(prev.customCards || []), copy],
    }));
  };

  const deleteCustomCard = (cardId: string) => {
    setConfig((prev) => ({
      ...prev,
      customCards: (prev.customCards || []).filter((c) => c.id !== cardId),
    }));
  };

  const handleSaveCardDraft = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cardDraft || !cardDraft.title.trim()) return;
    const normalized: CustomDashboardCard = {
      ...cardDraft,
      colSpan: Math.min(gridCols, Math.max(1, Number(cardDraft.colSpan) || Number(cardDraft.width) || 1)),
    };
    setConfig((prev) => {
      const list = [...(prev.customCards || [])];
      if (editingExistingCard) {
        const idx = list.findIndex((c) => c.id === normalized.id);
        if (idx >= 0) list[idx] = normalized;
        else list.push(normalized);
      } else {
        list.push(normalized);
      }
      return { ...prev, customCards: list };
    });
    setCardDraft(null);
    onNotify('ok', 'Visual card updated on canvas! Click "Publish Live" to apply.');
  };

  // =========================================================================
  // BUILT-IN CORE MODULE SETTINGS HELPERS
  // =========================================================================
  const toggleBuiltinEnabled = (id: BuiltinCardId) => {
    setConfig((prev) => ({
      ...prev,
      cards: prev.cards.map((c) => (c.id === id ? { ...c, enabled: !c.enabled } : c)),
    }));
  };

  const updateBuiltinTitle = (id: BuiltinCardId, title: string) => {
    setConfig((prev) => ({
      ...prev,
      cards: prev.cards.map((c) => (c.id === id ? { ...c, title } : c)),
    }));
  };

  const patchBuiltinSettings = (id: BuiltinCardId, patch: Partial<BuiltinModuleSettings>) => {
    setConfig((prev) => ({
      ...prev,
      cards: prev.cards.map((c) =>
        c.id === id ? { ...c, settings: { ...(c.settings || {}), ...patch } } : c
      ),
    }));
  };

  const toggleBuiltinRole = (id: BuiltinCardId, role: string) => {
    setConfig((prev) => ({
      ...prev,
      cards: prev.cards.map((c) => {
        if (c.id !== id) return c;
        if (role === 'ALL') return { ...c, visibleToRoles: ['ALL'] };
        const withoutAll = (c.visibleToRoles || []).filter((r) => r !== 'ALL');
        const exists = withoutAll.includes(role);
        const next = exists ? withoutAll.filter((r) => r !== role) : [...withoutAll, role];
        return { ...c, visibleToRoles: next.length === 0 ? ['ALL'] : next };
      }),
    }));
  };

  const toggleDraftRole = (role: string) => {
    if (!cardDraft) return;
    if (role === 'ALL') {
      setCardDraft({ ...cardDraft, visibleToRoles: ['ALL'] });
      return;
    }
    const withoutAll = (cardDraft.visibleToRoles || []).filter((r) => r !== 'ALL');
    const exists = withoutAll.includes(role);
    const next = exists ? withoutAll.filter((r) => r !== role) : [...withoutAll, role];
    setCardDraft({ ...cardDraft, visibleToRoles: next.length === 0 ? ['ALL'] : next });
  };

  // =========================================================================
  // PROTECTED PUBLISH / SAVE TEMPLATE / DELETE PAGE
  // =========================================================================
  const openProtectedAction = (mode: 'publish' | 'save_template' | 'delete_page') => {
    setModalError('');
    setPwdInput(masterPwdSession);
    if (mode === 'save_template') {
      setTemplateTitleInput(`${editableTitle || 'Dashboard'} Template`);
    }
    setActionModal({ mode });
  };

  const handleConfirmProtectedAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actionModal || !pwdInput.trim()) {
      setModalError('Common Master Password is required.');
      return;
    }

    setIsSubmitting(true);
    setModalError('');

    try {
      let actionName = 'save_dashboard_config';
      let bodyPayload: any = {};
      let nextSelectedKey: string | undefined = pageKey;

      if (actionModal.mode === 'publish') {
        bodyPayload = {
          page_key: pageKey,
          page_title: editableTitle.trim() || 'Main Dashboard',
          is_template: isTemplate,
          config: { ...config, gridColumns: gridCols },
        };
      } else if (actionModal.mode === 'save_template') {
        const cleanName = templateTitleInput.trim();
        if (!cleanName) {
          setModalError('Template name is required.');
          setIsSubmitting(false);
          return;
        }
        const tplSlug = `tpl_${cleanName
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '_')
          .replace(/^_|_$/g, '')
          .slice(0, 36)}_${Date.now().toString().slice(-4)}`;
        bodyPayload = {
          page_key: tplSlug,
          page_title: cleanName,
          is_template: true,
          config: { ...config, gridColumns: gridCols },
        };
      } else if (actionModal.mode === 'delete_page') {
        actionName = 'delete_page_config';
        bodyPayload = { page_key: pageKey };
        nextSelectedKey = 'dashboard';
      }

      const res = await fetch('/api/dashboard', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({
          action: actionName,
          masterPassword: pwdInput,
          payload: bodyPayload,
        }),
      });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Operation failed.');

      setMasterPwdSession(pwdInput);
      setActionModal(null);
      await onRefreshPages(nextSelectedKey);
      onNotify('ok', json.message || 'Saved successfully!');
    } catch (err: any) {
      setModalError(err?.message || 'Verification or save failed.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const filteredVisuals = useMemo(() => {
    const q = visualSearch.trim().toLowerCase();
    return POWER_BI_VISUALS.filter((v) => {
      if (visualCatFilter !== 'all' && v.category !== visualCatFilter) return false;
      if (q && !v.title.toLowerCase().includes(q) && !v.desc.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [visualSearch, visualCatFilter]);

  const filteredMetricCubes = useMemo(() => {
    const q = cubeSearch.trim().toLowerCase();
    return METRIC_CUBES_CATALOG.filter((c) => {
      if (cubeCatFilter !== 'all' && c.category !== cubeCatFilter) return false;
      if (q && !c.label.toLowerCase().includes(q) && !c.key.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [cubeSearch, cubeCatFilter]);

  const liveRouteUrl = pageKey === 'dashboard' ? '/dashboard' : `/dashboard?page=${pageKey}`;
  const editingBuiltinObj = editingBuiltinId
    ? config.cards.find((c) => c.id === editingBuiltinId) || null
    : null;

  const needsSingleMetricEditor = Boolean(
    cardDraft &&
      [
        'kpi_card',
        'kpi_cube',
        'formula_kpi',
        'db_query_kpi',
        'comparison_card',
        'gauge_ring',
        'semi_gauge',
        'progress_bar',
        'progress_cube',
        'bullet_chart',
      ].includes(cardDraft.kind)
  );

  const needsTargetEditor = Boolean(
    cardDraft &&
      [
        'comparison_card',
        'gauge_ring',
        'semi_gauge',
        'progress_bar',
        'progress_cube',
        'bullet_chart',
      ].includes(cardDraft.kind)
  );

  const needsDatasetChartEditor = Boolean(
    cardDraft &&
      [
        'bar_chart',
        'column_chart',
        'stacked_bar',
        'donut_chart',
        'pie_chart',
        'leaderboard_list',
        'heatmap_grid',
        'treemap_tiles',
      ].includes(cardDraft.kind)
  );

  return (
    <div className="space-y-4">
      <style
        dangerouslySetInnerHTML={{
          __html: `
            @keyframes studioBorderFlash {
              0%, 100% { box-shadow: 0 0 0 2px rgba(251, 191, 36, 0.95), 0 0 18px rgba(251, 191, 36, 0.4); }
              50% { box-shadow: 0 0 0 3px rgba(56, 189, 248, 0.95), 0 0 24px rgba(56, 189, 248, 0.5); }
            }
            .studio-border-flash {
              animation: studioBorderFlash 2s ease-in-out infinite;
            }
          `,
        }}
      />

      {/* TOP STUDIO TOOLBAR */}
      <div className="bg-white rounded-2xl border border-slate-200 p-3 shadow-sm flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span
            className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider ${
              isTemplate
                ? 'bg-purple-100 text-purple-900 border border-purple-200'
                : pageKey === 'dashboard'
                ? 'bg-emerald-100 text-emerald-900 border border-emerald-200'
                : 'bg-indigo-100 text-indigo-900 border border-indigo-200'
            }`}
          >
            {isTemplate ? 'Template' : pageKey === 'dashboard' ? 'Main Dashboard' : 'Dynamic Page'}
          </span>

          <input
            type="text"
            value={editableTitle}
            onChange={(e) => setEditableTitle(e.target.value)}
            placeholder="Editable Page Name"
            className="px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-300 font-black text-sm text-slate-900 outline-none focus:border-indigo-500 min-w-[200px]"
          />

          {!isTemplate && (
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-slate-100 border border-slate-200 text-[11px] font-mono font-bold text-slate-700">
              <span>{liveRouteUrl}</span>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(liveRouteUrl).catch(() => {});
                  onNotify('ok', `Copied URL: ${liveRouteUrl}`);
                }}
                className="text-slate-500 hover:text-indigo-700 cursor-pointer"
                title="Copy link"
              >
                <Copy size={12} />
              </button>
              <a
                href={liveRouteUrl}
                target="_blank"
                rel="noreferrer"
                className="text-indigo-600 hover:text-indigo-800"
                title="Open live page"
              >
                <ExternalLink size={12} />
              </a>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setConfig({ ...defaultConfig, gridColumns: 3 })}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-extrabold cursor-pointer"
          >
            <RotateCcw size={13} />
            <span>Reset</span>
          </button>

          <button
            type="button"
            onClick={() => openProtectedAction('save_template')}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-violet-50 hover:bg-violet-100 text-violet-900 border border-violet-200 text-xs font-black cursor-pointer"
          >
            <Layers size={13} />
            <span>Save Template</span>
          </button>

          {pageKey !== 'dashboard' && (
            <button
              type="button"
              onClick={() => openProtectedAction('delete_page')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-black cursor-pointer"
            >
              <Trash2 size={13} />
              <span>Delete</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => openProtectedAction('publish')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-500 hover:brightness-110 text-white text-xs font-black shadow-md transition active:scale-95 cursor-pointer"
          >
            <Save size={14} />
            <span>{isTemplate ? 'Save Template' : 'Publish Live'}</span>
          </button>
        </div>
      </div>

      {/* STUDIO SPLIT WORKSPACE */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* LEFT (5 cols): 24 POWER BI VISUALS, CUBE BANK, CORE MODULES */}
        <div className="xl:col-span-5 bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden flex flex-col xl:sticky xl:top-[76px] xl:max-h-[calc(100vh-96px)]">
          <div className="flex border-b border-slate-200 bg-slate-50 overflow-x-auto shrink-0">
            {[
              { id: 'visuals', label: `Power BI (${POWER_BI_VISUALS.length})`, icon: BarChart3 },
              { id: 'cubes', label: 'Cube Bank', icon: Sparkles },
              { id: 'modules', label: 'Core Modules', icon: LayoutGrid },
              { id: 'hero_rules', label: 'Hero & Grid', icon: Sliders },
              { id: 'templates', label: `Templates (${templates.length})`, icon: Wand2 },
            ].map((tab) => {
              const IconComp = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setBankTab(tab.id as any)}
                  className={`shrink-0 flex items-center gap-1.5 px-3 py-3 text-[10.5px] font-black uppercase tracking-wider border-b-2 transition cursor-pointer ${
                    bankTab === tab.id
                      ? 'border-indigo-600 text-indigo-700 bg-white'
                      : 'border-transparent text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <IconComp size={13} />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="p-4 overflow-y-auto flex-1 space-y-3.5 text-xs">
            {/* TAB 1: 24 POWER BI INTERACTIVE VISUAL TEMPLATES */}
            {bankTab === 'visuals' && (
              <div className="space-y-3">
                <div className="space-y-2">
                  <div className="relative">
                    <Search
                      size={12}
                      className="text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                    />
                    <input
                      type="text"
                      value={visualSearch}
                      onChange={(e) => setVisualSearch(e.target.value)}
                      placeholder="Search 24 Power BI visuals (donut, funnel, bullet, table...)..."
                      className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-slate-50 border border-slate-300 text-xs font-bold outline-none focus:border-indigo-500 focus:bg-white"
                    />
                  </div>

                  <div className="flex flex-wrap gap-1 text-[10px]">
                    {(
                      [
                        { id: 'all', label: `All (${POWER_BI_VISUALS.length})` },
                        { id: 'kpi', label: 'KPIs (5)' },
                        { id: 'gauge', label: 'Gauges (4)' },
                        { id: 'chart', label: 'Charts (9)' },
                        { id: 'table', label: 'Tables & Ranks (4)' },
                        { id: 'context', label: 'Clock & Posters (2)' },
                      ] as const
                    ).map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setVisualCatFilter(cat.id)}
                        className={`px-2 py-1 rounded-lg font-black border cursor-pointer transition ${
                          visualCatFilter === cat.id
                            ? 'bg-indigo-600 text-white border-indigo-600'
                            : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-indigo-50'
                        }`}
                      >
                        {cat.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {filteredVisuals.map((v) => {
                    const IconComp = v.icon;
                    return (
                      <div
                        key={v.kind}
                        className="rounded-2xl border border-slate-200 bg-slate-50/70 hover:bg-white hover:border-indigo-300 p-2.5 flex flex-col justify-between gap-2 transition"
                      >
                        <div className="flex items-start gap-2">
                          <div
                            className={`w-8 h-8 rounded-xl bg-gradient-to-br ${v.grad} text-white flex items-center justify-center shrink-0 shadow-2xs`}
                          >
                            <IconComp size={15} />
                          </div>
                          <div className="min-w-0">
                            <p className="font-black text-slate-900 text-[11.5px] leading-tight">
                              {v.title}
                            </p>
                            <p className="text-[10px] text-slate-500 leading-snug mt-0.5">
                              {v.desc}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => quickAddVisualToCanvas(v.kind, false)}
                            className="flex-1 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[10.5px] font-black cursor-pointer"
                          >
                            + Add
                          </button>
                          <button
                            type="button"
                            onClick={() => quickAddVisualToCanvas(v.kind, true)}
                            className="px-2 py-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-[10.5px] font-extrabold cursor-pointer"
                          >
                            Setup
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* TAB 2: LIVE CUBE BANK */}
            {bankTab === 'cubes' && (
              <div className="space-y-4">
                <div className="p-3 rounded-2xl bg-sky-50/70 border border-sky-200 space-y-2">
                  <span className="block text-[10px] font-black uppercase text-sky-900">
                    Identity, Live Time &amp; User Context Cubes (Click to Add)
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {INFO_FIELD_OPTIONS.map((opt) => {
                      const IconComp = opt.icon;
                      return (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() => quickAddIdentityCubeToCanvas(opt.key, opt.label)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white hover:bg-sky-600 hover:text-white border border-sky-200 text-sky-950 text-[11px] font-extrabold transition cursor-pointer shadow-2xs"
                        >
                          <IconComp size={12} />
                          <span>+ {opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <div className="relative flex-1 min-w-[160px]">
                      <Search
                        size={12}
                        className="text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2"
                      />
                      <input
                        type="text"
                        value={cubeSearch}
                        onChange={(e) => setCubeSearch(e.target.value)}
                        placeholder="Search live metric cubes..."
                        className="w-full pl-7 pr-2.5 py-1.5 rounded-xl bg-slate-50 border border-slate-300 text-xs font-bold outline-none focus:border-indigo-500 focus:bg-white"
                      />
                    </div>

                    <div className="inline-flex rounded-xl bg-slate-100 p-0.5 border border-slate-200 text-[10.5px]">
                      {(
                        [
                          { id: 'all', label: 'All' },
                          { id: 'distribution', label: 'Dist' },
                          { id: 'stock', label: 'Stock' },
                          { id: 'tasks', label: 'Tasks' },
                        ] as const
                      ).map((cat) => (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => setCubeCatFilter(cat.id)}
                          className={`px-2 py-1 rounded-lg font-extrabold cursor-pointer ${
                            cubeCatFilter === cat.id
                              ? 'bg-indigo-600 text-white'
                              : 'text-slate-600 hover:bg-white'
                          }`}
                        >
                          {cat.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-1.5 max-h-[380px] overflow-y-auto pr-1">
                    {filteredMetricCubes.map((cube) => (
                      <button
                        key={cube.key}
                        type="button"
                        onClick={() => quickAddMetricCubeToCanvas(cube)}
                        className="px-3 py-2 rounded-xl border border-slate-200 bg-white hover:border-indigo-400 hover:bg-indigo-50/40 flex items-center justify-between gap-2 text-left transition cursor-pointer group"
                      >
                        <div className="min-w-0 flex items-center gap-2">
                          <span
                            className={`w-2.5 h-2.5 rounded-full bg-gradient-to-br ${cube.defaultGradient} shrink-0`}
                          />
                          <div className="min-w-0">
                            <p className="font-extrabold text-slate-900 text-xs truncate">
                              {cube.label}
                            </p>
                            <p className="text-[10px] font-mono text-slate-400 truncate">
                              [{cube.key}] • Sample: {cube.sample.toLocaleString()} {cube.unit || ''}
                            </p>
                          </div>
                        </div>
                        <span className="px-2 py-1 rounded-lg bg-indigo-50 text-indigo-700 group-hover:bg-indigo-600 group-hover:text-white text-[10px] font-black shrink-0 transition">
                          + Add
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: CORE MODULES WITH FULL FUNCTIONAL SETTINGS */}
            {bankTab === 'modules' && (
              <div className="space-y-2.5">
                <p className="text-[11px] font-bold text-slate-500">
                  Toggle core modules, adjust column span on the canvas, or click{' '}
                  <strong>Edit Functions</strong> to control layout density, row padding, product
                  columns, pagination &amp; roles.
                </p>

                {config.cards.map((card) => (
                  <div
                    key={card.id}
                    className={`p-3 rounded-2xl border-2 space-y-2.5 transition ${
                      card.enabled
                        ? 'bg-white border-indigo-200'
                        : 'bg-slate-50 border-slate-200 opacity-65'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <label className="flex items-center gap-2 cursor-pointer flex-1 min-w-0">
                        <input
                          type="checkbox"
                          checked={card.enabled}
                          onChange={() => toggleBuiltinEnabled(card.id)}
                          className="w-4 h-4 accent-indigo-600 rounded"
                        />
                        <input
                          type="text"
                          value={card.title}
                          onChange={(e) => updateBuiltinTitle(card.id, e.target.value)}
                          className="w-full px-2 py-1 rounded-lg bg-slate-50 border border-slate-200 font-black text-slate-900 text-xs outline-none focus:border-indigo-500 focus:bg-white"
                        />
                      </label>

                      <button
                        type="button"
                        onClick={() => setEditingBuiltinId(card.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-[10.5px] font-black shrink-0 cursor-pointer shadow-2xs"
                      >
                        <Settings size={11} />
                        <span>Edit Functions</span>
                      </button>
                    </div>

                    <div className="flex flex-wrap gap-1">
                      {['ALL', ...availableRoles].map((role) => {
                        const isSelected = (card.visibleToRoles || ['ALL']).includes(role);
                        return (
                          <button
                            key={role}
                            type="button"
                            onClick={() => toggleBuiltinRole(card.id, role)}
                            className={`px-2 py-0.5 rounded-lg text-[10px] font-extrabold border transition cursor-pointer ${
                              isSelected
                                ? role === 'ALL'
                                  ? 'bg-emerald-600 text-white border-emerald-600'
                                  : 'bg-indigo-600 text-white border-indigo-600'
                                : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-indigo-50'
                            }`}
                          >
                            {role === 'ALL' ? 'All Roles' : role}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* TAB 4: HERO BANNER, PAGE GRID COLUMNS & RULES */}
            {bankTab === 'hero_rules' && (
              <div className="space-y-4">
                <div className="p-3.5 rounded-2xl bg-indigo-50/70 border border-indigo-200 space-y-2">
                  <label className="block text-[10.5px] font-black uppercase text-indigo-950">
                    Page Desktop Grid Columns
                  </label>
                  <div className="grid grid-cols-4 gap-1.5">
                    {[2, 3, 4, 6].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => handleChangeGridColumns(n)}
                        className={`py-2 rounded-xl font-black text-xs border-2 cursor-pointer transition ${
                          gridCols === n
                            ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                            : 'bg-white text-slate-700 border-slate-200 hover:border-indigo-300'
                        }`}
                      >
                        {n} Cols
                      </button>
                    ))}
                  </div>
                  <p className="text-[10px] font-semibold text-indigo-800/80">
                    Use − / + on any card in the right canvas to expand or shrink its column span
                    from 1 up to {gridCols}.
                  </p>
                </div>

                <div>
                  <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                    Page Hero Heading
                  </label>
                  <input
                    type="text"
                    value={config.heroTitle}
                    onChange={(e) => setConfig((p) => ({ ...p, heroTitle: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-300 font-black text-sm outline-none focus:border-indigo-500 focus:bg-white"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                    Page Hero Subtitle
                  </label>
                  <textarea
                    rows={2}
                    value={config.heroSubtitle}
                    onChange={(e) => setConfig((p) => ({ ...p, heroSubtitle: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-300 font-semibold outline-none focus:border-indigo-500 focus:bg-white"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-black uppercase text-slate-500 mb-1.5">
                    Hero Gradient Theme
                  </label>
                  <div className="grid grid-cols-1 gap-1.5">
                    {HERO_GRADIENTS.map((hg) => (
                      <button
                        key={hg.name}
                        type="button"
                        onClick={() => setConfig((p) => ({ ...p, heroGradient: hg.value }))}
                        className={`p-2 rounded-xl border-2 flex items-center justify-between gap-2 cursor-pointer ${
                          config.heroGradient === hg.value
                            ? 'border-indigo-600 bg-indigo-50/50'
                            : 'border-slate-200 bg-white'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <div className={`w-10 h-5 rounded bg-gradient-to-r ${hg.value}`} />
                          <span className="font-extrabold text-slate-800">{hg.name}</span>
                        </div>
                        {config.heroGradient === hg.value && (
                          <CheckCircle2 size={14} className="text-indigo-600" />
                        )}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                  <label className="block text-[10px] font-black uppercase text-slate-600">
                    Optional Extra Weekly Off Days (Holiday Calendar is always applied)
                  </label>
                  <div className="flex flex-wrap gap-1">
                    {WEEKDAYS.map((day) => {
                      const active = (config.weeklyOffDays || []).includes(day.idx);
                      return (
                        <button
                          key={day.idx}
                          type="button"
                          onClick={() =>
                            setConfig((p) => {
                              const cur = p.weeklyOffDays || [];
                              const next = cur.includes(day.idx)
                                ? cur.filter((x) => x !== day.idx)
                                : [...cur, day.idx];
                              return { ...p, weeklyOffDays: next };
                            })
                          }
                          className={`px-2.5 py-1 rounded-lg font-black border cursor-pointer ${
                            active
                              ? 'bg-violet-600 text-white border-violet-600'
                              : 'bg-white text-slate-600 border-slate-300'
                          }`}
                        >
                          {day.short}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 5: REUSABLE TEMPLATES */}
            {bankTab === 'templates' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] font-bold text-slate-500">
                    Apply any saved template or save your current Power BI layout.
                  </p>
                  <button
                    type="button"
                    onClick={() => openProtectedAction('save_template')}
                    className="shrink-0 px-3 py-1.5 rounded-xl bg-violet-600 text-white font-black text-[11px] hover:bg-violet-700 cursor-pointer"
                  >
                    + Save Current
                  </button>
                </div>

                {templates.length === 0 ? (
                  <div className="p-8 text-center rounded-2xl border-2 border-dashed border-slate-200 text-slate-400 font-bold">
                    No templates saved yet.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {templates.map((tpl) => (
                      <div
                        key={tpl.page_key}
                        className="p-3 rounded-2xl border border-violet-200 bg-violet-50/40 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="font-black text-slate-900 truncate">{tpl.page_title}</p>
                          <p className="text-[10.5px] text-slate-500">
                            {(tpl.config?.cards || []).filter((c) => c.enabled).length} modules •{' '}
                            {(tpl.config?.customCards || []).length} visual cards
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setConfig({
                              ...defaultConfig,
                              ...tpl.config,
                              gridColumns: tpl.config.gridColumns || 3,
                              cards: tpl.config.cards || defaultConfig.cards,
                              customCards: tpl.config.customCards || [],
                            });
                            onNotify('ok', `Template "${tpl.page_title}" loaded into canvas!`);
                          }}
                          className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-black text-[11px] shrink-0 cursor-pointer"
                        >
                          Apply
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* ================================================================= */}
        {/* RIGHT (7 cols): INTERACTIVE GRID / COLUMN / ROW DRAG-DROP CANVAS  */}
        {/* ================================================================= */}
        <div className="xl:col-span-7 bg-slate-900 rounded-3xl border border-slate-800 shadow-xl overflow-hidden flex flex-col">
          {/* Canvas Toolbar: Page Columns + Add Row + Role Preview + Device */}
          <div className="px-4 py-3 bg-slate-950 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-white">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1 bg-slate-800 border border-slate-700 rounded-lg p-0.5 text-[10.5px]">
                <span className="px-1.5 text-slate-400 font-black uppercase">Grid:</span>
                {[2, 3, 4, 6].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => handleChangeGridColumns(n)}
                    className={`px-2 py-0.5 rounded font-black cursor-pointer transition ${
                      gridCols === n
                        ? 'bg-cyan-500 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                    title={`Set page grid to ${n} columns`}
                  >
                    {n}C
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={addRowDividerToCanvas}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/35 text-emerald-200 border border-emerald-400/35 text-[10.5px] font-black cursor-pointer"
                title="Insert a new Row / Section Header Divider"
              >
                <Plus size={12} />
                <span>Add Row Break</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1.5 bg-slate-800 border border-slate-700 rounded-lg px-2 py-1">
                <Eye size={12} className="text-cyan-300" />
                <select
                  value={previewRole}
                  onChange={(e) => setPreviewRole(e.target.value)}
                  className="bg-transparent text-[11px] font-extrabold text-white outline-none cursor-pointer"
                >
                  <option value="ALL_PREVIEW" className="text-slate-900">
                    Role: All
                  </option>
                  {availableRoles.map((r) => (
                    <option key={r} value={r} className="text-slate-900">
                      Role: {r}
                    </option>
                  ))}
                </select>
              </div>

              <div className="inline-flex rounded-lg bg-slate-800 p-0.5 border border-slate-700">
                <button
                  type="button"
                  onClick={() => setViewportMode('desktop')}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10.5px] font-extrabold cursor-pointer ${
                    viewportMode === 'desktop'
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Monitor size={12} />
                </button>
                <button
                  type="button"
                  onClick={() => setViewportMode('mobile')}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10.5px] font-extrabold cursor-pointer ${
                    viewportMode === 'mobile'
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Smartphone size={12} />
                </button>
              </div>
            </div>
          </div>

          <div className="p-4 sm:p-5 bg-slate-900 flex justify-center min-h-[620px]">
            <div
              className={`bg-slate-100 overflow-y-auto transition-all duration-300 shadow-2xl ${
                viewportMode === 'mobile'
                  ? 'w-[375px] max-w-full max-h-[720px] rounded-[34px] border-8 border-slate-800'
                  : 'w-full max-h-[760px] rounded-2xl border border-slate-700'
              }`}
            >
              {/* Hero Preview */}
              <div className={`bg-gradient-to-r ${config.heroGradient} text-white px-4 py-3`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-8 h-8 rounded-xl bg-white/15 flex items-center justify-center text-cyan-300 shrink-0">
                      <Zap size={15} />
                    </span>
                    <div className="min-w-0">
                      <p className="font-black text-sm truncate">{config.heroTitle}</p>
                      <p className="text-[10px] text-indigo-200 truncate">{config.heroSubtitle}</p>
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded-lg bg-white/10 border border-indigo-400/40 text-cyan-200 text-[9.5px] font-black shrink-0">
                    {gridCols}-Col Grid
                  </span>
                </div>
              </div>

              <div className="p-3.5">
                {visibleCanvasItems.length === 0 ? (
                  <div className="p-10 text-center rounded-2xl border-2 border-dashed border-slate-300 text-slate-400 text-xs font-bold">
                    Canvas is empty for this role. Add visuals from the left Power BI palette!
                  </div>
                ) : (
                  <div
                    className={`grid gap-2.5 ${getCanvasGridClass(
                      gridCols,
                      viewportMode === 'mobile'
                    )}`}
                  >
                    {visibleCanvasItems.map((item) => {
                      const isDragging = draggedUid === item.uid;
                      const isMob = viewportMode === 'mobile';

                      // 1. BUILT-IN CORE MODULE ON CANVAS (WITH −/+ COLUMN SPAN & SETTINGS)
                      if (item.itemType === 'builtin') {
                        const b = item.builtin;
                        const bSpan = Math.min(gridCols, Math.max(1, Number(b.colSpan) || gridCols));
                        const spanCls = getCanvasSpanClass(bSpan, gridCols, isMob);

                        return (
                          <div
                            key={item.uid}
                            draggable
                            onDragStart={() => setDraggedUid(item.uid)}
                            onDragOver={(e) => e.preventDefault()}
                            onDrop={() => handleCanvasDrop(item.uid)}
                            onDragEnd={() => setDraggedUid(null)}
                            className={`${spanCls} bg-white rounded-2xl border-2 p-3 shadow-2xs space-y-2 transition cursor-grab active:cursor-grabbing ${
                              isDragging
                                ? 'opacity-50 border-indigo-500'
                                : 'border-slate-200 hover:border-indigo-400'
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-1.5">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <GripVertical size={14} className="text-slate-400 shrink-0" />
                                <span className="px-1.5 py-0.5 rounded bg-slate-900 text-white text-[9px] font-black uppercase">
                                  Module
                                </span>
                                <span className="font-black text-xs text-slate-900 truncate">
                                  {b.title}
                                </span>
                              </div>

                              <div className="flex flex-wrap items-center gap-1 shrink-0">
                                {/* Direct Column Span − / + Control */}
                                <div className="inline-flex items-center rounded-lg bg-slate-100 border border-slate-200 text-[10px] font-black">
                                  <button
                                    type="button"
                                    disabled={bSpan <= 1}
                                    onClick={() => adjustBuiltinColSpan(b.id, -1)}
                                    className="px-1.5 py-0.5 hover:bg-indigo-100 text-slate-700 disabled:opacity-30 cursor-pointer"
                                    title="Decrease column width"
                                  >
                                    <Minus size={10} />
                                  </button>
                                  <span className="px-1 font-mono text-indigo-700">
                                    {bSpan}/{gridCols}
                                  </span>
                                  <button
                                    type="button"
                                    disabled={bSpan >= gridCols}
                                    onClick={() => adjustBuiltinColSpan(b.id, 1)}
                                    className="px-1.5 py-0.5 hover:bg-indigo-100 text-slate-700 disabled:opacity-30 cursor-pointer"
                                    title="Increase column width"
                                  >
                                    <Plus size={10} />
                                  </button>
                                </div>

                                <button
                                  type="button"
                                  onClick={() => moveUnifiedItem(item.uid, -1)}
                                  className="px-1.5 py-0.5 rounded bg-slate-100 hover:bg-indigo-100 text-[10px] font-black cursor-pointer"
                                >
                                  ▲
                                </button>
                                <button
                                  type="button"
                                  onClick={() => moveUnifiedItem(item.uid, 1)}
                                  className="px-1.5 py-0.5 rounded bg-slate-100 hover:bg-indigo-100 text-[10px] font-black cursor-pointer"
                                >
                                  ▼
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingBuiltinId(b.id)}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-[10px] font-black cursor-pointer"
                                >
                                  <Settings size={10} />
                                  <span>Settings</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => toggleBuiltinEnabled(b.id)}
                                  className="px-2 py-0.5 rounded bg-rose-50 hover:bg-rose-100 text-rose-700 text-[10px] font-black cursor-pointer"
                                >
                                  Hide
                                </button>
                              </div>
                            </div>

                            {b.id === 'alert_center' && (
                              <div className="px-2.5 py-1.5 rounded-lg bg-slate-900 text-white text-[10px] font-bold flex justify-between">
                                <span>
                                  🔔 DP-Wise Foldable Alerts (
                                  {b.settings?.defaultExpanded ? 'Expanded' : 'Collapsed'})
                                </span>
                                <span className="text-rose-300">Expand ▼</span>
                              </div>
                            )}
                            {b.id === 'distribution_tracker' && (
                              <div className="px-2.5 py-1.5 rounded-lg bg-gradient-to-r from-rose-50 to-orange-50 border border-rose-200 text-[10px] flex flex-wrap items-center justify-between gap-1.5">
                                <span className="font-black text-slate-900">
                                  Full DP Name • {b.settings?.layoutDensity || 'compact_2line'} •{' '}
                                  {b.settings?.rowPadding || 'tight'}
                                </span>
                                <span className="px-2 py-0.2 rounded-full bg-violet-100 text-violet-900 font-bold">
                                  🗓️ 2 Holidays
                                </span>
                              </div>
                            )}
                            {b.id === 'manifest_progress' && (
                              <div className="flex items-center gap-2 text-[10px]">
                                <span className="font-black text-slate-800 shrink-0">
                                  Target vs HH • Items ({b.settings?.productGridCols || 4} cols)
                                </span>
                                <div className="flex-1 h-2 rounded-full bg-slate-200 overflow-hidden">
                                  <div className="h-full w-[68%] bg-gradient-to-r from-orange-500 to-indigo-600" />
                                </div>
                              </div>
                            )}
                            {b.id === 'quick_counters' && (
                              <div className="grid grid-cols-5 gap-1 text-[9px] font-black text-white text-center">
                                <div className="py-1 rounded bg-orange-600">LPG</div>
                                <div className="py-1 rounded bg-emerald-600">NFI</div>
                                <div className="py-1 rounded bg-indigo-600">Items</div>
                                <div className="py-1 rounded bg-rose-600">Pending</div>
                                <div className="py-1 rounded bg-violet-600">Tasks</div>
                              </div>
                            )}
                            {b.id === 'task_manager' && (
                              <div className="px-2.5 py-1.5 rounded-lg bg-violet-50 border border-violet-200 text-[10px] font-bold text-violet-900 flex justify-between">
                                <span>
                                  Team Tasks • {b.settings?.defaultPageSize || 5}/page
                                </span>
                                <span>Assigned / Urgent / Solved</span>
                              </div>
                            )}
                          </div>
                        );
                      }

                      // 2. ROW DIVIDER / SECTION BREAK ON CANVAS
                      const card = item.custom;
                      if (card.kind === 'row_divider') {
                        return (
                          <div
                            key={item.uid}
                            draggable
                            onDragStart={() => setDraggedUid(item.uid)}
                            onDragOver={(e) => e.preventDefault()}
                            onDrop={() => handleCanvasDrop(item.uid)}
                            onDragEnd={() => setDraggedUid(null)}
                            className="col-span-full rounded-xl bg-slate-800 text-white px-3 py-2 flex flex-wrap items-center justify-between gap-2 border border-indigo-400/50 cursor-grab active:cursor-grabbing"
                          >
                            <div className="flex items-center gap-2 flex-1 min-w-0">
                              <GripVertical size={13} className="text-cyan-300 shrink-0" />
                              <span className="text-[9.5px] font-black uppercase px-1.5 py-0.5 rounded bg-cyan-500 text-slate-950 shrink-0">
                                Row Break
                              </span>
                              <input
                                type="text"
                                value={card.title}
                                onChange={(e) => updateRowDividerTitle(card.id, e.target.value)}
                                className="flex-1 bg-white/10 border border-white/20 rounded-lg px-2 py-0.5 text-xs font-black text-white outline-none focus:border-cyan-400 min-w-[120px]"
                              />
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => moveUnifiedItem(item.uid, -1)}
                                className="px-1.5 py-0.5 rounded bg-white/15 hover:bg-white/25 text-[10px] font-black cursor-pointer"
                              >
                                ▲
                              </button>
                              <button
                                type="button"
                                onClick={() => moveUnifiedItem(item.uid, 1)}
                                className="px-1.5 py-0.5 rounded bg-white/15 hover:bg-white/25 text-[10px] font-black cursor-pointer"
                              >
                                ▼
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteCustomCard(card.id)}
                                className="p-1 rounded bg-rose-500/80 hover:bg-rose-600 cursor-pointer"
                                title="Delete row break"
                              >
                                <Trash2 size={11} />
                              </button>
                            </div>
                          </div>
                        );
                      }

                      // 3. CUSTOM POWER BI VISUAL CARD ON CANVAS (WITH −/+ COL SPAN & S/M/L HEIGHT)
                      const cSpan = Math.min(
                        gridCols,
                        Math.max(1, Number(card.colSpan) || Number(card.width) || 1)
                      );
                      const spanCls = getCanvasSpanClass(cSpan, gridCols, isMob);
                      const heightLabel =
                        card.rowHeight === 'compact' ? 'S' : card.rowHeight === 'tall' ? 'L' : 'M';

                      const sampleVal =
                        card.sourceType === 'builtin_metric' && card.metricKey
                          ? (sampleMetricMap[card.metricKey] ?? 120).toLocaleString()
                          : card.sourceType === 'manual'
                          ? card.manualValue || '0'
                          : card.sourceType === 'formula'
                          ? '68.4'
                          : '142';

                      const borderCls =
                        card.borderEffect === 'flash'
                          ? 'studio-border-flash'
                          : card.borderEffect === 'glow'
                          ? 'ring-2 ring-cyan-400/80'
                          : card.borderEffect === 'pulse'
                          ? 'ring-2 ring-white/60'
                          : '';

                      return (
                        <div
                          key={item.uid}
                          draggable
                          onDragStart={() => setDraggedUid(item.uid)}
                          onDragOver={(e) => e.preventDefault()}
                          onDrop={() => handleCanvasDrop(item.uid)}
                          onDragEnd={() => setDraggedUid(null)}
                          className={`${spanCls} rounded-2xl p-3 text-white bg-gradient-to-br ${card.gradientPreset} shadow-md space-y-2 relative transition cursor-grab active:cursor-grabbing ${borderCls} ${
                            isDragging ? 'opacity-50 scale-95' : ''
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-1 bg-black/25 rounded-xl px-2 py-1 text-[10px]">
                            <div className="flex items-center gap-1 min-w-0">
                              <GripVertical size={12} className="text-white/75 shrink-0" />
                              <span className="font-black uppercase text-white/90 truncate">
                                {card.kind.replace(/_/g, ' ')}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-1 shrink-0">
                              {/* Column Span − / + */}
                              <div className="inline-flex items-center rounded bg-white/15">
                                <button
                                  type="button"
                                  disabled={cSpan <= 1}
                                  onClick={() => adjustCustomColSpan(card.id, -1)}
                                  className="px-1 py-0.5 hover:bg-white/25 disabled:opacity-30 cursor-pointer"
                                  title="Decrease column span"
                                >
                                  <Minus size={9} />
                                </button>
                                <span className="px-1 font-mono font-black">
                                  {cSpan}/{gridCols}
                                </span>
                                <button
                                  type="button"
                                  disabled={cSpan >= gridCols}
                                  onClick={() => adjustCustomColSpan(card.id, 1)}
                                  className="px-1 py-0.5 hover:bg-white/25 disabled:opacity-30 cursor-pointer"
                                  title="Increase column span"
                                >
                                  <Plus size={9} />
                                </button>
                              </div>

                              {/* Row Height S / M / L */}
                              <button
                                type="button"
                                onClick={() => cycleCustomRowHeight(card.id)}
                                className="px-1.5 py-0.5 rounded bg-white/20 hover:bg-white/35 font-mono font-black cursor-pointer"
                                title="Cycle card row height (Small / Medium / Tall)"
                              >
                                H:{heightLabel}
                              </button>

                              <button
                                type="button"
                                onClick={() => moveUnifiedItem(item.uid, -1)}
                                className="px-1 py-0.5 rounded bg-white/15 hover:bg-white/30 font-black cursor-pointer"
                              >
                                ▲
                              </button>
                              <button
                                type="button"
                                onClick={() => moveUnifiedItem(item.uid, 1)}
                                className="px-1 py-0.5 rounded bg-white/15 hover:bg-white/30 font-black cursor-pointer"
                              >
                                ▼
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingExistingCard(true);
                                  setCardDraft({ ...card, colSpan: cSpan });
                                }}
                                className="p-1 rounded bg-white/20 hover:bg-amber-400 hover:text-slate-950 cursor-pointer"
                                title="Edit card"
                              >
                                <Edit3 size={10} />
                              </button>
                              <button
                                type="button"
                                onClick={() => duplicateCustomCard(card)}
                                className="p-1 rounded bg-white/20 hover:bg-white/35 cursor-pointer"
                                title="Duplicate"
                              >
                                <Copy size={10} />
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteCustomCard(card.id)}
                                className="p-1 rounded bg-rose-500/70 hover:bg-rose-600 cursor-pointer"
                                title="Remove"
                              >
                                <Trash2 size={10} />
                              </button>
                            </div>
                          </div>

                          <div>
                            <p className="font-black text-xs leading-snug">{card.title}</p>
                            {card.subtitle && (
                              <p className="text-[10px] text-white/80 leading-snug">
                                {card.subtitle}
                              </p>
                            )}
                          </div>

                          {['kpi_card', 'kpi_cube', 'formula_kpi', 'db_query_kpi'].includes(
                            card.kind
                          ) && (
                            <p className="text-2xl font-black tabular-nums">
                              {sampleVal}{' '}
                              <span className="text-[10px] opacity-85">{card.unitSuffix || ''}</span>
                            </p>
                          )}

                          {card.kind === 'multi_kpi_strip' && (
                            <div className="grid grid-cols-4 gap-1 text-center text-[9.5px] font-black">
                              {['14', '28', '24.5k', '4'].map((v, i) => (
                                <div key={i} className="py-1.5 rounded-lg bg-black/25">
                                  {v}
                                </div>
                              ))}
                            </div>
                          )}

                          {(card.kind === 'gauge_ring' || card.kind === 'semi_gauge') && (
                            <div className="flex items-center gap-2.5">
                              <div className="w-11 h-11 rounded-full border-4 border-white/85 flex items-center justify-center text-[11px] font-black">
                                68%
                              </div>
                              <div className="text-[10px] font-bold">
                                <p className="text-sm font-black">{sampleVal}</p>
                                <p className="opacity-80">{card.kind.replace('_', ' ')}</p>
                              </div>
                            </div>
                          )}

                          {(card.kind === 'progress_bar' ||
                            card.kind === 'progress_cube' ||
                            card.kind === 'bullet_chart' ||
                            card.kind === 'comparison_card') && (
                            <div className="space-y-1">
                              <div className="flex justify-between text-[10px] font-black">
                                <span>{sampleVal}</span>
                                <span>72%</span>
                              </div>
                              <div className="w-full h-2 rounded-full bg-black/25 overflow-hidden">
                                <div className="h-full w-[72%] bg-white rounded-full" />
                              </div>
                            </div>
                          )}

                          {(card.kind === 'donut_chart' || card.kind === 'pie_chart') && (
                            <div className="flex items-center gap-3">
                              <div
                                className="w-11 h-11 rounded-full shrink-0"
                                style={{
                                  background:
                                    'conic-gradient(#38bdf8 0% 45%, #34d399 45% 75%, #fbbf24 75% 100%)',
                                }}
                              />
                              <span className="text-[10px] font-bold opacity-90">
                                Live Share Breakdown
                              </span>
                            </div>
                          )}

                          {card.kind === 'funnel_chart' && (
                            <div className="space-y-1">
                              {[100, 68, 32].map((pct, i) => (
                                <div key={i} className="w-full flex justify-center">
                                  <div
                                    className="h-3 rounded bg-white/25 text-[8px] font-black flex items-center justify-center"
                                    style={{ width: `${pct}%` }}
                                  >
                                    {pct}%
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}

                          {[
                            'bar_chart',
                            'column_chart',
                            'stacked_bar',
                            'area_sparkline',
                            'line_trend',
                            'waterfall_chart',
                            'leaderboard_list',
                            'heatmap_grid',
                            'treemap_tiles',
                            'mini_table',
                          ].includes(card.kind) && (
                            <div className="flex items-end gap-1 h-8 pt-1">
                              {[45, 78, 60, 92, 55, 70].map((h, i) => (
                                <div
                                  key={i}
                                  className="flex-1 rounded-t bg-white/75"
                                  style={{ height: `${h}%` }}
                                />
                              ))}
                            </div>
                          )}

                          {card.kind === 'info_badge' && (
                            <div className="flex flex-wrap gap-1 text-[9px] font-black">
                              {(card.infoFields || ['clock', 'user_name', 'user_role']).map((f) => (
                                <span
                                  key={f}
                                  className="px-1.5 py-0.5 rounded bg-black/25 uppercase"
                                >
                                  {f.replace('_', ' ')}
                                </span>
                              ))}
                            </div>
                          )}

                          {card.ctaLabel && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white/20 text-[9.5px] font-black">
                              {card.ctaLabel} <ArrowRight size={9} />
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* =================================================================== */}
      {/* MODAL A: FULL CORE MODULE FUNCTIONAL & LAYOUT EDITOR                */}
      {/* =================================================================== */}
      {editingBuiltinObj && (
        <div
          className="fixed inset-0 z-[115] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-3 sm:p-4"
          onClick={() => setEditingBuiltinId(null)}
        >
          <div
            className="bg-white w-full max-w-xl rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-gradient-to-r from-slate-950 via-indigo-950 to-slate-900 text-white flex items-center justify-between">
              <div>
                <p className="text-[10px] font-black uppercase tracking-widest text-cyan-300">
                  Core Module Layout &amp; Functionality Editor
                </p>
                <h3 className="text-base font-black">{editingBuiltinObj.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingBuiltinId(null)}
                className="p-1.5 rounded-xl bg-white/15 hover:bg-white/25 cursor-pointer"
              >
                <X size={15} />
              </button>
            </div>

            <div className="p-5 overflow-y-auto flex-1 space-y-4 text-xs">
              <div className="grid grid-cols-1 gap-3">
                <div>
                  <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                    Module Title
                  </label>
                  <input
                    type="text"
                    value={editingBuiltinObj.title}
                    onChange={(e) => updateBuiltinTitle(editingBuiltinObj.id, e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                    Custom Subtitle (Optional)
                  </label>
                  <input
                    type="text"
                    value={editingBuiltinObj.settings?.subtitle || ''}
                    onChange={(e) =>
                      patchBuiltinSettings(editingBuiltinObj.id, { subtitle: e.target.value })
                    }
                    placeholder="Leave blank for default dynamic subtitle"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 font-semibold"
                  />
                </div>

                {editingBuiltinObj.id !== 'quick_counters' && (
                  <div>
                    <label className="block text-[10px] font-black uppercase text-slate-500 mb-1.5">
                      Header Gradient Style
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                      {HERO_GRADIENTS.map((hg) => (
                        <button
                          key={hg.name}
                          type="button"
                          onClick={() =>
                            patchBuiltinSettings(editingBuiltinObj.id, { headerGradient: hg.value })
                          }
                          className={`p-1.5 rounded-xl border-2 text-left cursor-pointer ${
                            editingBuiltinObj.settings?.headerGradient === hg.value
                              ? 'border-indigo-600 bg-indigo-50'
                              : 'border-slate-200 bg-white'
                          }`}
                        >
                          <div className={`h-4 rounded bg-gradient-to-r ${hg.value} mb-1`} />
                          <span className="text-[10px] font-extrabold text-slate-700">
                            {hg.name}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="p-3.5 rounded-2xl bg-indigo-50/60 border border-indigo-200 space-y-3">
                <p className="text-[10.5px] font-black uppercase text-indigo-950">
                  Interactive Behavior &amp; Layout Controls
                </p>

                {editingBuiltinObj.id === 'alert_center' && (
                  <div className="space-y-2">
                    <label className="flex items-center justify-between gap-2 cursor-pointer">
                      <span className="font-bold text-slate-800">
                        Open Expanded by Default (OFF = Minimal Collapsed Bar)
                      </span>
                      <input
                        type="checkbox"
                        checked={Boolean(editingBuiltinObj.settings?.defaultExpanded)}
                        onChange={(e) =>
                          patchBuiltinSettings('alert_center', {
                            defaultExpanded: e.target.checked,
                          })
                        }
                        className="w-4 h-4 accent-indigo-600"
                      />
                    </label>
                    <label className="flex items-center justify-between gap-2 cursor-pointer">
                      <span className="font-bold text-slate-800">
                        Show Pending Distribution Report Alerts
                      </span>
                      <input
                        type="checkbox"
                        checked={editingBuiltinObj.settings?.showReportAlerts !== false}
                        onChange={(e) =>
                          patchBuiltinSettings('alert_center', {
                            showReportAlerts: e.target.checked,
                          })
                        }
                        className="w-4 h-4 accent-indigo-600"
                      />
                    </label>
                    <label className="flex items-center justify-between gap-2 cursor-pointer">
                      <span className="font-bold text-slate-800">Show Team Task Alerts</span>
                      <input
                        type="checkbox"
                        checked={editingBuiltinObj.settings?.showTaskAlerts !== false}
                        onChange={(e) =>
                          patchBuiltinSettings('alert_center', {
                            showTaskAlerts: e.target.checked,
                          })
                        }
                        className="w-4 h-4 accent-indigo-600"
                      />
                    </label>
                    <label className="flex items-center justify-between gap-2 cursor-pointer">
                      <span className="font-bold text-slate-800">Show Low Stock Alerts</span>
                      <input
                        type="checkbox"
                        checked={editingBuiltinObj.settings?.showStockAlerts !== false}
                        onChange={(e) =>
                          patchBuiltinSettings('alert_center', {
                            showStockAlerts: e.target.checked,
                          })
                        }
                        className="w-4 h-4 accent-indigo-600"
                      />
                    </label>
                  </div>
                )}

                {editingBuiltinObj.id === 'quick_counters' && (
                  <div className="space-y-2.5">
                    <div>
                      <label className="block text-[10px] font-black uppercase text-slate-600 mb-1">
                        Counter Grid Columns (Desktop)
                      </label>
                      <div className="grid grid-cols-4 gap-1.5">
                        {[2, 3, 4, 5].map((n) => (
                          <button
                            key={n}
                            type="button"
                            onClick={() =>
                              patchBuiltinSettings('quick_counters', { counterCols: n })
                            }
                            className={`py-1.5 rounded-xl font-black border cursor-pointer ${
                              (editingBuiltinObj.settings?.counterCols || 5) === n
                                ? 'bg-indigo-600 text-white border-indigo-600'
                                : 'bg-white text-slate-700 border-indigo-200'
                            }`}
                          >
                            {n} Cols
                          </button>
                        ))}
                      </div>
                    </div>
                    {(
                      [
                        { k: 'showLpgCounter', label: 'Running LPG Manifests Tile' },
                        { k: 'showNfiCounter', label: 'Running NFI Manifests Tile' },
                        { k: 'showStockCounter', label: 'Available NFI Items Tile' },
                        { k: 'showPendingCounter', label: 'Pending Report Days Tile' },
                        { k: 'showTaskCounter', label: 'Open Team Tasks Tile' },
                      ] as const
                    ).map((item) => (
                      <label
                        key={item.k}
                        className="flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <span className="font-bold text-slate-800">{item.label}</span>
                        <input
                          type="checkbox"
                          checked={(editingBuiltinObj.settings as any)?.[item.k] !== false}
                          onChange={(e) =>
                            patchBuiltinSettings('quick_counters', { [item.k]: e.target.checked })
                          }
                          className="w-4 h-4 accent-indigo-600"
                        />
                      </label>
                    ))}
                  </div>
                )}

                {editingBuiltinObj.id === 'distribution_tracker' && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[10px] font-black uppercase text-slate-600 mb-1">
                          Row Layout Style
                        </label>
                        <select
                          value={editingBuiltinObj.settings?.layoutDensity || 'compact_2line'}
                          onChange={(e) =>
                            patchBuiltinSettings('distribution_tracker', {
                              layoutDensity: e.target.value as any,
                            })
                          }
                          className="w-full px-2.5 py-2 rounded-xl bg-white border border-indigo-200 font-bold"
                        >
                          <option value="compact_2line">Compact 2-Line (Full DP Name)</option>
                          <option value="split_boxes">Split Pending / Last 5 Boxes</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] font-black uppercase text-slate-600 mb-1">
                          Row Height / Padding
                        </label>
                        <select
                          value={editingBuiltinObj.settings?.rowPadding || 'tight'}
                          onChange={(e) =>
                            patchBuiltinSettings('distribution_tracker', {
                              rowPadding: e.target.value as any,
                            })
                          }
                          className="w-full px-2.5 py-2 rounded-xl bg-white border border-indigo-200 font-bold"
                        >
                          <option value="tight">Tight (At-a-Glance)</option>
                          <option value="normal">Normal</option>
                          <option value="relaxed">Relaxed</option>
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[10px] font-black uppercase text-slate-600 mb-1">
                          Row Visual Theme
                        </label>
                        <select
                          value={editingBuiltinObj.settings?.rowTheme || 'vibrant'}
                          onChange={(e) =>
                            patchBuiltinSettings('distribution_tracker', {
                              rowTheme: e.target.value as any,
                            })
                          }
                          className="w-full px-2.5 py-2 rounded-xl bg-white border border-indigo-200 font-bold"
                        >
                          <option value="vibrant">Vibrant Sporty Gradients</option>
                          <option value="striped">Alternating Indigo Stripes</option>
                          <option value="minimal">Clean White Cards</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] font-black uppercase text-slate-600 mb-1">
                          Default Filter Tab
                        </label>
                        <select
                          value={editingBuiltinObj.settings?.defaultTrackerFilter || 'all'}
                          onChange={(e) =>
                            patchBuiltinSettings('distribution_tracker', {
                              defaultTrackerFilter: e.target.value as any,
                            })
                          }
                          className="w-full px-2.5 py-2 rounded-xl bg-white border border-indigo-200 font-bold"
                        >
                          <option value="all">All DPs</option>
                          <option value="pending">Pending Only</option>
                          <option value="submitted">Done Only</option>
                        </select>
                      </div>
                    </div>

                    <label className="flex items-center justify-between gap-2 cursor-pointer">
                      <span className="font-bold text-slate-800">Show Last 5 Submitted List</span>
                      <input
                        type="checkbox"
                        checked={editingBuiltinObj.settings?.showLast5 !== false}
                        onChange={(e) =>
                          patchBuiltinSettings('distribution_tracker', {
                            showLast5: e.target.checked,
                          })
                        }
                        className="w-4 h-4 accent-indigo-600"
                      />
                    </label>
                    <label className="flex items-center justify-between gap-2 cursor-pointer">
                      <span className="font-bold text-slate-800">Show Holidays Pill Badge</span>
                      <input
                        type="checkbox"
                        checked={editingBuiltinObj.settings?.showHolidaysBadge !== false}
                        onChange={(e) =>
                          patchBuiltinSettings('distribution_tracker', {
                            showHolidaysBadge: e.target.checked,
                          })
                        }
                        className="w-4 h-4 accent-indigo-600"
                      />
                    </label>
                  </div>
                )}

                {editingBuiltinObj.id === 'manifest_progress' && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[10px] font-black uppercase text-slate-600 mb-1">
                          Default Stream Tab
                        </label>
                        <select
                          value={editingBuiltinObj.settings?.defaultStreamFilter || 'ALL'}
                          onChange={(e) =>
                            patchBuiltinSettings('manifest_progress', {
                              defaultStreamFilter: e.target.value as any,
                            })
                          }
                          className="w-full px-2.5 py-2 rounded-xl bg-white border border-indigo-200 font-bold"
                        >
                          <option value="ALL">All (LPG + NFI)</option>
                          <option value="LPG">LPG Only</option>
                          <option value="NFI">NFI Only</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] font-black uppercase text-slate-600 mb-1">
                          Distributed Product Columns
                        </label>
                        <select
                          value={editingBuiltinObj.settings?.productGridCols || 4}
                          onChange={(e) =>
                            patchBuiltinSettings('manifest_progress', {
                              productGridCols: Number(e.target.value) || 4,
                            })
                          }
                          className="w-full px-2.5 py-2 rounded-xl bg-white border border-indigo-200 font-bold"
                        >
                          <option value={2}>2 Columns</option>
                          <option value={3}>3 Columns</option>
                          <option value={4}>4 Columns (Default)</option>
                          <option value={5}>5 Columns</option>
                          <option value={6}>6 Columns (Ultra Dense)</option>
                        </select>
                      </div>
                    </div>
                    <label className="flex items-center justify-between gap-2 cursor-pointer">
                      <span className="font-bold text-slate-800">
                        Enable Manifest &amp; Distributed Items Drilldown
                      </span>
                      <input
                        type="checkbox"
                        checked={editingBuiltinObj.settings?.enableProductDrilldown !== false}
                        onChange={(e) =>
                          patchBuiltinSettings('manifest_progress', {
                            enableProductDrilldown: e.target.checked,
                          })
                        }
                        className="w-4 h-4 accent-indigo-600"
                      />
                    </label>
                    <label className="flex items-center justify-between gap-2 cursor-pointer">
                      <span className="font-bold text-slate-800">
                        Auto-Expand DP Breakdown on Load
                      </span>
                      <input
                        type="checkbox"
                        checked={Boolean(editingBuiltinObj.settings?.autoExpandDp)}
                        onChange={(e) =>
                          patchBuiltinSettings('manifest_progress', {
                            autoExpandDp: e.target.checked,
                          })
                        }
                        className="w-4 h-4 accent-indigo-600"
                      />
                    </label>
                  </div>
                )}

                {editingBuiltinObj.id === 'task_manager' && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[10px] font-black uppercase text-slate-600 mb-1">
                          Default Tasks Per Page
                        </label>
                        <select
                          value={editingBuiltinObj.settings?.defaultPageSize || 5}
                          onChange={(e) =>
                            patchBuiltinSettings('task_manager', {
                              defaultPageSize: Number(e.target.value) || 5,
                            })
                          }
                          className="w-full px-2.5 py-2 rounded-xl bg-white border border-indigo-200 font-bold"
                        >
                          <option value={5}>5 Tasks / Page</option>
                          <option value={10}>10 Tasks / Page</option>
                          <option value={20}>20 Tasks / Page</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] font-black uppercase text-slate-600 mb-1">
                          Default Status Tab
                        </label>
                        <select
                          value={editingBuiltinObj.settings?.defaultTaskFilter || 'active'}
                          onChange={(e) =>
                            patchBuiltinSettings('task_manager', {
                              defaultTaskFilter: e.target.value as any,
                            })
                          }
                          className="w-full px-2.5 py-2 rounded-xl bg-white border border-indigo-200 font-bold"
                        >
                          <option value="active">Assigned (Active)</option>
                          <option value="urgent">Urgent Only</option>
                          <option value="pending">Pending Only</option>
                          <option value="in_progress">In Progress</option>
                          <option value="solved">Solved</option>
                          <option value="all">All Tasks</option>
                        </select>
                      </div>
                    </div>
                    <label className="flex items-center justify-between gap-2 cursor-pointer">
                      <span className="font-bold text-slate-800">
                        Allow All Users to Assign Tasks (OFF = Admin/Manager only)
                      </span>
                      <input
                        type="checkbox"
                        checked={editingBuiltinObj.settings?.allowAllUsersCreateTask !== false}
                        onChange={(e) =>
                          patchBuiltinSettings('task_manager', {
                            allowAllUsersCreateTask: e.target.checked,
                          })
                        }
                        className="w-4 h-4 accent-indigo-600"
                      />
                    </label>
                    <label className="flex items-center justify-between gap-2 cursor-pointer">
                      <span className="font-bold text-slate-800">
                        Show Manual Groups Manager Button
                      </span>
                      <input
                        type="checkbox"
                        checked={editingBuiltinObj.settings?.showManualGroups !== false}
                        onChange={(e) =>
                          patchBuiltinSettings('task_manager', {
                            showManualGroups: e.target.checked,
                          })
                        }
                        className="w-4 h-4 accent-indigo-600"
                      />
                    </label>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-[10px] font-black uppercase text-slate-500 mb-1.5">
                  Visible To Roles
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {['ALL', ...availableRoles].map((role) => {
                    const active = (editingBuiltinObj.visibleToRoles || ['ALL']).includes(role);
                    return (
                      <button
                        key={role}
                        type="button"
                        onClick={() => toggleBuiltinRole(editingBuiltinObj.id, role)}
                        className={`px-2.5 py-1 rounded-xl font-extrabold border cursor-pointer ${
                          active
                            ? 'bg-indigo-600 text-white border-indigo-600'
                            : 'bg-slate-50 text-slate-700 border-slate-300'
                        }`}
                      >
                        {role === 'ALL' ? 'All Roles' : role}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditingBuiltinId(null)}
                  className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-indigo-600 text-white font-black cursor-pointer"
                >
                  Save Module Changes
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL B: POWER BI VISUAL CARD CONFIGURATOR                          */}
      {/* =================================================================== */}
      {cardDraft && (
        <div
          className="fixed inset-0 z-[115] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-3 sm:p-4"
          onClick={() => setCardDraft(null)}
        >
          <div
            className="bg-white w-full max-w-2xl rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 bg-gradient-to-r from-slate-950 via-indigo-950 to-violet-950 text-white flex items-center justify-between">
              <div>
                <h3 className="text-sm sm:text-base font-black">
                  {editingExistingCard ? 'Edit Power BI Visual Card' : 'Configure New Visual Card'}
                </h3>
                <p className="text-[11px] text-indigo-200">
                  Choose from 24 Power BI visuals, set column span &amp; row height, and bind live
                  cubes
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCardDraft(null)}
                className="p-1.5 rounded-xl bg-white/15 hover:bg-white/25 cursor-pointer"
              >
                <X size={15} />
              </button>
            </div>

            <form
              onSubmit={handleSaveCardDraft}
              className="p-5 overflow-y-auto flex-1 space-y-4 text-xs"
            >
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-1">
                  <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                    Visual Type (24)
                  </label>
                  <select
                    value={cardDraft.kind}
                    onChange={(e) =>
                      setCardDraft({ ...cardDraft, kind: e.target.value as CustomVisualKind })
                    }
                    className="w-full px-2.5 py-2 rounded-xl border-2 border-slate-300 bg-white font-extrabold cursor-pointer"
                  >
                    {POWER_BI_VISUALS.map((v) => (
                      <option key={v.kind} value={v.kind}>
                        {v.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                    Column Span (1–{gridCols})
                  </label>
                  <select
                    value={Number(cardDraft.colSpan) || Number(cardDraft.width) || 1}
                    onChange={(e) => {
                      const val = Number(e.target.value) || 1;
                      setCardDraft({
                        ...cardDraft,
                        colSpan: val,
                        width: String(Math.min(3, val)) as '1' | '2' | '3',
                      });
                    }}
                    className="w-full px-2.5 py-2 rounded-xl border-2 border-slate-300 bg-white font-extrabold cursor-pointer"
                  >
                    {Array.from({ length: gridCols }, (_, i) => i + 1).map((n) => (
                      <option key={n} value={n}>
                        {n} / {gridCols} {n === gridCols ? '(Full Row)' : n === 1 ? '(Compact)' : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                    Card Row Height
                  </label>
                  <select
                    value={cardDraft.rowHeight || 'normal'}
                    onChange={(e) =>
                      setCardDraft({ ...cardDraft, rowHeight: e.target.value as any })
                    }
                    className="w-full px-2.5 py-2 rounded-xl border-2 border-slate-300 bg-white font-extrabold cursor-pointer"
                  >
                    <option value="compact">Compact (S)</option>
                    <option value="normal">Standard (M)</option>
                    <option value="tall">Tall Showcase (L)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-8">
                  <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                    Title *
                  </label>
                  <input
                    type="text"
                    required
                    value={cardDraft.title}
                    onChange={(e) => setCardDraft({ ...cardDraft, title: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 font-bold"
                  />
                </div>
                <div className="sm:col-span-4">
                  <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                    Badge
                  </label>
                  <input
                    type="text"
                    value={cardDraft.badgeText || ''}
                    onChange={(e) => setCardDraft({ ...cardDraft, badgeText: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 font-bold uppercase"
                  />
                </div>
                <div className="sm:col-span-12">
                  <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                    Subtitle / Description
                  </label>
                  <input
                    type="text"
                    value={cardDraft.subtitle}
                    onChange={(e) => setCardDraft({ ...cardDraft, subtitle: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 font-semibold"
                  />
                </div>
              </div>

              {needsSingleMetricEditor && (
                <div className="p-3.5 rounded-2xl bg-indigo-50/60 border border-indigo-200 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[10px] font-black uppercase text-indigo-900 mb-1">
                        Value Data Source
                      </label>
                      <select
                        value={cardDraft.sourceType || 'builtin_metric'}
                        onChange={(e) =>
                          setCardDraft({ ...cardDraft, sourceType: e.target.value as any })
                        }
                        className="w-full px-3 py-2 rounded-xl bg-white border border-indigo-300 font-extrabold cursor-pointer"
                      >
                        <option value="builtin_metric">Live Operational Cube</option>
                        <option value="formula">ƒx Custom Formula Calculation</option>
                        <option value="table_metric">Direct DB Table (Count / Sum)</option>
                        <option value="manual">Manual Static Value</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-black uppercase text-indigo-900 mb-1">
                        Unit Suffix
                      </label>
                      <input
                        type="text"
                        value={cardDraft.unitSuffix || ''}
                        onChange={(e) =>
                          setCardDraft({ ...cardDraft, unitSuffix: e.target.value })
                        }
                        placeholder="e.g. HH, %, Units"
                        className="w-full px-3 py-2 rounded-xl bg-white border border-indigo-200 font-bold"
                      />
                    </div>
                  </div>

                  {cardDraft.sourceType === 'builtin_metric' && (
                    <select
                      value={cardDraft.metricKey || 'lpg_refill_achieved'}
                      onChange={(e) => setCardDraft({ ...cardDraft, metricKey: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl bg-white border border-indigo-300 font-bold cursor-pointer"
                    >
                      {METRIC_CUBES_CATALOG.map((m) => (
                        <option key={m.key} value={m.key}>
                          {m.label} [{m.key}]
                        </option>
                      ))}
                    </select>
                  )}

                  {cardDraft.sourceType === 'formula' && (
                    <div className="space-y-2">
                      <input
                        type="text"
                        value={cardDraft.formulaExpression || ''}
                        onChange={(e) =>
                          setCardDraft({ ...cardDraft, formulaExpression: e.target.value })
                        }
                        placeholder="e.g. ([lpg_refill_achieved] / [lpg_refill_target]) * 100"
                        className="w-full px-3 py-2 rounded-xl bg-white border border-indigo-300 font-mono font-bold"
                      />
                      <div className="flex flex-wrap gap-1 max-h-24 overflow-y-auto">
                        {METRIC_CUBES_CATALOG.map((m) => (
                          <button
                            key={m.key}
                            type="button"
                            onClick={() =>
                              setCardDraft({
                                ...cardDraft,
                                formulaExpression: `${cardDraft.formulaExpression || ''}[${m.key}]`,
                              })
                            }
                            className="px-2 py-0.5 rounded bg-white border border-indigo-200 text-[10px] font-mono font-bold text-indigo-800 hover:bg-indigo-600 hover:text-white cursor-pointer"
                          >
                            + [{m.key}]
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {cardDraft.sourceType === 'table_metric' && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <select
                        value={cardDraft.tableName || 'distributions'}
                        onChange={(e) => setCardDraft({ ...cardDraft, tableName: e.target.value })}
                        className="px-2.5 py-2 rounded-xl bg-white border border-indigo-300 font-bold"
                      >
                        {allowedTables.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                      <select
                        value={cardDraft.tableAgg || 'count'}
                        onChange={(e) =>
                          setCardDraft({ ...cardDraft, tableAgg: e.target.value as any })
                        }
                        className="px-2.5 py-2 rounded-xl bg-white border border-indigo-300 font-bold"
                      >
                        <option value="count">COUNT Rows</option>
                        <option value="sum">SUM Column</option>
                      </select>
                      <input
                        type="text"
                        value={cardDraft.tableColumn || ''}
                        onChange={(e) =>
                          setCardDraft({ ...cardDraft, tableColumn: e.target.value })
                        }
                        placeholder="Sum col (e.g. quantity)"
                        className="px-2.5 py-2 rounded-xl bg-white border border-indigo-200 font-mono"
                      />
                      <input
                        type="text"
                        value={cardDraft.filterColumn || ''}
                        onChange={(e) =>
                          setCardDraft({ ...cardDraft, filterColumn: e.target.value })
                        }
                        placeholder="Filter col (optional)"
                        className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 font-mono"
                      />
                      <select
                        value={cardDraft.filterOp || 'eq'}
                        onChange={(e) =>
                          setCardDraft({ ...cardDraft, filterOp: e.target.value as any })
                        }
                        className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 font-bold"
                      >
                        <option value="eq">Equals (=)</option>
                        <option value="contains">Contains</option>
                        <option value="gt">Greater (&gt;)</option>
                      </select>
                      <input
                        type="text"
                        value={cardDraft.filterValue || ''}
                        onChange={(e) =>
                          setCardDraft({ ...cardDraft, filterValue: e.target.value })
                        }
                        placeholder="Filter value"
                        className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-300"
                      />
                    </div>
                  )}

                  {cardDraft.sourceType === 'manual' && (
                    <input
                      type="text"
                      value={cardDraft.manualValue || ''}
                      onChange={(e) => setCardDraft({ ...cardDraft, manualValue: e.target.value })}
                      placeholder="Static display value"
                      className="w-full px-3 py-2 rounded-xl bg-white border border-indigo-300 font-black"
                    />
                  )}

                  {needsTargetEditor && (
                    <div className="pt-2 border-t border-indigo-200 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <select
                        value={cardDraft.targetSourceType || 'builtin_metric'}
                        onChange={(e) =>
                          setCardDraft({
                            ...cardDraft,
                            targetSourceType: e.target.value as any,
                          })
                        }
                        className="px-3 py-2 rounded-xl bg-white border border-emerald-300 font-bold"
                      >
                        <option value="builtin_metric">Target: Live Cube Metric</option>
                        <option value="manual">Target: Manual Number</option>
                      </select>
                      {cardDraft.targetSourceType === 'manual' ? (
                        <input
                          type="number"
                          min={1}
                          value={cardDraft.targetManualValue || 100}
                          onChange={(e) =>
                            setCardDraft({
                              ...cardDraft,
                              targetManualValue: Number(e.target.value) || 100,
                            })
                          }
                          className="px-3 py-2 rounded-xl bg-white border border-emerald-300 font-black"
                        />
                      ) : (
                        <select
                          value={cardDraft.targetMetricKey || 'lpg_refill_target'}
                          onChange={(e) =>
                            setCardDraft({ ...cardDraft, targetMetricKey: e.target.value })
                          }
                          className="px-3 py-2 rounded-xl bg-white border border-emerald-300 font-bold"
                        >
                          {METRIC_CUBES_CATALOG.map((m) => (
                            <option key={m.key} value={m.key}>
                              Target: {m.label}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  )}
                </div>
              )}

              {cardDraft.kind === 'multi_kpi_strip' && (
                <div className="p-3.5 rounded-2xl bg-indigo-50/70 border border-indigo-200 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-black uppercase text-indigo-900">
                      Strip Metrics (Up to 4 Cubes)
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setCardDraft({
                          ...cardDraft,
                          barSeries: [
                            ...(cardDraft.barSeries || []),
                            { label: 'New Metric', metricKey: 'running_lpg_manifests' },
                          ],
                        })
                      }
                      className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[10px] font-black cursor-pointer"
                    >
                      + Add Metric
                    </button>
                  </div>
                  {(cardDraft.barSeries || []).map((bs, idx) => (
                    <div key={idx} className="grid grid-cols-12 gap-1.5 items-center">
                      <input
                        type="text"
                        value={bs.label}
                        onChange={(e) => {
                          const next = [...(cardDraft.barSeries || [])];
                          next[idx] = { ...next[idx], label: e.target.value };
                          setCardDraft({ ...cardDraft, barSeries: next });
                        }}
                        className="col-span-5 px-2.5 py-1.5 rounded-lg bg-white border border-indigo-200 font-bold"
                      />
                      <select
                        value={bs.metricKey}
                        onChange={(e) => {
                          const next = [...(cardDraft.barSeries || [])];
                          next[idx] = { ...next[idx], metricKey: e.target.value };
                          setCardDraft({ ...cardDraft, barSeries: next });
                        }}
                        className="col-span-6 px-2.5 py-1.5 rounded-lg bg-white border border-indigo-200 font-bold"
                      >
                        {METRIC_CUBES_CATALOG.map((m) => (
                          <option key={m.key} value={m.key}>
                            {m.label}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() =>
                          setCardDraft({
                            ...cardDraft,
                            barSeries: (cardDraft.barSeries || []).filter((_, i) => i !== idx),
                          })
                        }
                        className="col-span-1 py-1.5 rounded-lg bg-rose-100 text-rose-700 font-black cursor-pointer"
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {cardDraft.kind === 'funnel_chart' && (
                <div className="p-3.5 rounded-2xl bg-violet-50/70 border border-violet-200 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-black uppercase text-violet-900">
                      Funnel Stages
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setCardDraft({
                          ...cardDraft,
                          funnelStages: [
                            ...(cardDraft.funnelStages || []),
                            {
                              label: 'New Stage',
                              sourceType: 'builtin_metric',
                              metricKey: 'lpg_refill_achieved',
                            },
                          ],
                        })
                      }
                      className="px-2.5 py-1 rounded-lg bg-violet-600 text-white text-[10px] font-black cursor-pointer"
                    >
                      + Add Stage
                    </button>
                  </div>
                  {(cardDraft.funnelStages || []).map((st, idx) => (
                    <div key={idx} className="grid grid-cols-12 gap-1.5 items-center">
                      <input
                        type="text"
                        value={st.label}
                        onChange={(e) => {
                          const next = [...(cardDraft.funnelStages || [])];
                          next[idx] = { ...next[idx], label: e.target.value };
                          setCardDraft({ ...cardDraft, funnelStages: next });
                        }}
                        className="col-span-5 px-2.5 py-1.5 rounded-lg bg-white border border-violet-200 font-bold"
                      />
                      <select
                        value={st.metricKey || 'total_manifest_target'}
                        onChange={(e) => {
                          const next = [...(cardDraft.funnelStages || [])];
                          next[idx] = {
                            ...next[idx],
                            sourceType: 'builtin_metric',
                            metricKey: e.target.value,
                          };
                          setCardDraft({ ...cardDraft, funnelStages: next });
                        }}
                        className="col-span-6 px-2.5 py-1.5 rounded-lg bg-white border border-violet-200 font-bold"
                      >
                        {METRIC_CUBES_CATALOG.map((m) => (
                          <option key={m.key} value={m.key}>
                            {m.label}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() =>
                          setCardDraft({
                            ...cardDraft,
                            funnelStages: (cardDraft.funnelStages || []).filter((_, i) => i !== idx),
                          })
                        }
                        className="col-span-1 py-1.5 rounded-lg bg-rose-100 text-rose-700 font-black cursor-pointer"
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {needsDatasetChartEditor && (
                <div className="p-3.5 rounded-2xl bg-indigo-50/70 border border-indigo-200 space-y-2.5">
                  <label className="block text-[10px] font-black uppercase text-indigo-900">
                    Chart / Grid Dataset Source
                  </label>
                  <select
                    value={cardDraft.barDataMode || 'dp_lpg_progress'}
                    onChange={(e) =>
                      setCardDraft({ ...cardDraft, barDataMode: e.target.value as any })
                    }
                    className="w-full px-3 py-2 rounded-xl bg-white border border-indigo-300 font-extrabold cursor-pointer"
                  >
                    <option value="dp_lpg_progress">DP-Wise LPG Refill Achievement</option>
                    <option value="manifest_type_progress">Manifest Category Achievement</option>
                    <option value="dp_pending_days">DP-Wise Pending Report Days</option>
                    <option value="custom_cubes">Custom Selected Cubes</option>
                  </select>

                  {cardDraft.barDataMode === 'custom_cubes' && (
                    <div className="space-y-2 pt-1">
                      <button
                        type="button"
                        onClick={() =>
                          setCardDraft({
                            ...cardDraft,
                            barSeries: [
                              ...(cardDraft.barSeries || []),
                              { label: 'New Item', metricKey: 'running_lpg_manifests' },
                            ],
                          })
                        }
                        className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[10px] font-black cursor-pointer"
                      >
                        + Add Data Slice
                      </button>
                      {(cardDraft.barSeries || []).map((bs, idx) => (
                        <div key={idx} className="grid grid-cols-12 gap-1.5 items-center">
                          <input
                            type="text"
                            value={bs.label}
                            onChange={(e) => {
                              const next = [...(cardDraft.barSeries || [])];
                              next[idx] = { ...next[idx], label: e.target.value };
                              setCardDraft({ ...cardDraft, barSeries: next });
                            }}
                            className="col-span-5 px-2.5 py-1.5 rounded-lg bg-white border border-indigo-200 font-bold"
                          />
                          <select
                            value={bs.metricKey}
                            onChange={(e) => {
                              const next = [...(cardDraft.barSeries || [])];
                              next[idx] = { ...next[idx], metricKey: e.target.value };
                              setCardDraft({ ...cardDraft, barSeries: next });
                            }}
                            className="col-span-6 px-2.5 py-1.5 rounded-lg bg-white border border-indigo-200 font-bold"
                          >
                            {METRIC_CUBES_CATALOG.map((m) => (
                              <option key={m.key} value={m.key}>
                                {m.label}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() =>
                              setCardDraft({
                                ...cardDraft,
                                barSeries: (cardDraft.barSeries || []).filter((_, i) => i !== idx),
                              })
                            }
                            className="col-span-1 py-1.5 rounded-lg bg-rose-100 text-rose-700 font-black cursor-pointer"
                          >
                            ✕
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {cardDraft.kind === 'mini_table' && (
                <div className="p-3.5 rounded-2xl bg-indigo-50/70 border border-indigo-200 space-y-2">
                  <label className="block text-[10px] font-black uppercase text-indigo-900">
                    Summary Matrix Table Preset
                  </label>
                  <select
                    value={cardDraft.tablePreset || 'dp_summary'}
                    onChange={(e) =>
                      setCardDraft({ ...cardDraft, tablePreset: e.target.value as any })
                    }
                    className="w-full px-3 py-2 rounded-xl bg-white border border-indigo-300 font-extrabold cursor-pointer"
                  >
                    <option value="dp_summary">DP LPG Refill (Setup+Backlog vs Achieved)</option>
                    <option value="manifest_summary">Manifest Categories Summary</option>
                    <option value="pending_summary">DP Pending vs Submitted Status</option>
                  </select>
                </div>
              )}

              {cardDraft.kind === 'info_badge' && (
                <div className="p-3.5 rounded-2xl bg-sky-50/70 border border-sky-200 space-y-2">
                  <span className="block text-[10px] font-black uppercase text-sky-900">
                    Choose Context Cubes Inside This Tile
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {INFO_FIELD_OPTIONS.map((opt) => {
                      const active = (cardDraft.infoFields || []).includes(opt.key);
                      return (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() => {
                            const cur = cardDraft.infoFields || [];
                            const next = active
                              ? cur.filter((k) => k !== opt.key)
                              : [...cur, opt.key];
                            setCardDraft({ ...cardDraft, infoFields: next });
                          }}
                          className={`px-2.5 py-1.5 rounded-xl font-extrabold border cursor-pointer ${
                            active
                              ? 'bg-sky-600 text-white border-sky-600'
                              : 'bg-white text-slate-700 border-sky-200'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="space-y-3 p-3.5 rounded-2xl bg-slate-50 border border-slate-200">
                <div>
                  <label className="block text-[10px] font-black uppercase text-slate-600 mb-1.5 flex items-center gap-1">
                    <Palette size={12} /> Gradient Palette
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                    {CARD_GRADIENTS.map((cg) => (
                      <button
                        key={cg.name}
                        type="button"
                        onClick={() => setCardDraft({ ...cardDraft, gradientPreset: cg.value })}
                        className={`p-1.5 rounded-xl border-2 text-left cursor-pointer ${
                          cardDraft.gradientPreset === cg.value
                            ? 'border-indigo-600 bg-white'
                            : 'border-slate-200 bg-white/70'
                        }`}
                      >
                        <div className={`h-4 rounded bg-gradient-to-r ${cg.value} mb-1`} />
                        <span className="text-[9.5px] font-extrabold text-slate-700 block truncate">
                          {cg.name}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[10px] font-black uppercase text-slate-600 mb-1">
                      Border Effect
                    </label>
                    <select
                      value={cardDraft.borderEffect}
                      onChange={(e) =>
                        setCardDraft({ ...cardDraft, borderEffect: e.target.value as any })
                      }
                      className="w-full px-2.5 py-2 rounded-xl bg-white border border-slate-300 font-bold"
                    >
                      <option value="none">Clean</option>
                      <option value="glow">Cyber Glow</option>
                      <option value="flash">⚡ Flashing Border</option>
                      <option value="pulse">Accent Ring</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-black uppercase text-slate-600 mb-1">
                      Action Button Label
                    </label>
                    <input
                      type="text"
                      value={cardDraft.ctaLabel || ''}
                      onChange={(e) => setCardDraft({ ...cardDraft, ctaLabel: e.target.value })}
                      placeholder="Optional"
                      className="w-full px-2.5 py-2 rounded-xl bg-white border border-slate-300 font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-black uppercase text-slate-600 mb-1">
                      Action URL
                    </label>
                    <input
                      type="text"
                      value={cardDraft.ctaHref || ''}
                      onChange={(e) => setCardDraft({ ...cardDraft, ctaHref: e.target.value })}
                      placeholder="/warehouse/stock"
                      className="w-full px-2.5 py-2 rounded-xl bg-white border border-slate-300 font-mono"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <span className="block text-[10px] font-black uppercase text-slate-600">
                    Visible To Roles:
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {['ALL', ...availableRoles].map((role) => {
                      const active = (cardDraft.visibleToRoles || ['ALL']).includes(role);
                      return (
                        <button
                          key={role}
                          type="button"
                          onClick={() => toggleDraftRole(role)}
                          className={`px-2.5 py-1 rounded-lg text-[10px] font-extrabold border cursor-pointer ${
                            active
                              ? 'bg-indigo-600 text-white border-indigo-600'
                              : 'bg-white text-slate-600 border-slate-300'
                          }`}
                        >
                          {role === 'ALL' ? 'All Roles' : role}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setCardDraft(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 bg-white font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-black shadow-md cursor-pointer"
                >
                  <Plus size={14} />
                  <span>{editingExistingCard ? 'Update Card' : 'Add to Canvas'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL C: COMMON MASTER PASSWORD PUBLISH / TEMPLATE / DELETE         */}
      {/* =================================================================== */}
      {actionModal && (
        <div
          className="fixed inset-0 z-[125] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4"
          onClick={() => !isSubmitting && setActionModal(null)}
        >
          <div
            className="bg-white w-full max-w-md rounded-3xl shadow-2xl border border-slate-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className={`px-5 py-4 text-white flex items-center justify-between ${
                actionModal.mode === 'delete_page'
                  ? 'bg-gradient-to-r from-rose-700 to-red-700'
                  : 'bg-gradient-to-r from-slate-950 via-indigo-950 to-emerald-950'
              }`}
            >
              <div>
                <p className="text-[10px] font-black uppercase tracking-widest opacity-80">
                  Common Master Password Required
                </p>
                <h3 className="text-base font-black mt-0.5">
                  {actionModal.mode === 'publish'
                    ? `Publish "${editableTitle}"`
                    : actionModal.mode === 'save_template'
                    ? 'Save Reusable Page Template'
                    : `Delete "${editableTitle}"`}
                </h3>
              </div>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => setActionModal(null)}
                className="p-1.5 rounded-xl bg-white/15 hover:bg-white/25 cursor-pointer"
              >
                <X size={15} />
              </button>
            </div>

            <form onSubmit={handleConfirmProtectedAction} className="p-5 space-y-4 text-xs">
              {actionModal.mode === 'save_template' && (
                <div>
                  <label className="block text-[10.5px] font-black uppercase text-slate-600 mb-1">
                    Template Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={templateTitleInput}
                    onChange={(e) => setTemplateTitleInput(e.target.value)}
                    placeholder="e.g. Executive Power BI Ops Template"
                    className="w-full px-3.5 py-2.5 rounded-xl border-2 border-slate-300 focus:border-violet-500 font-bold text-sm outline-none"
                  />
                </div>
              )}

              {modalError && (
                <div className="p-3 rounded-xl bg-rose-100 border border-rose-300 text-rose-900 font-bold flex items-center gap-2">
                  <XCircle size={15} className="shrink-0" />
                  <span>{modalError}</span>
                </div>
              )}

              <div>
                <label className="flex items-center gap-1.5 text-[10.5px] font-black uppercase text-slate-600 mb-1">
                  <KeyRound size={12} /> Common Master Password *
                </label>
                <input
                  type="password"
                  required
                  autoFocus
                  value={pwdInput}
                  onChange={(e) => {
                    setPwdInput(e.target.value);
                    setModalError('');
                  }}
                  placeholder="Enter Common Master Password..."
                  className="w-full px-3.5 py-2.5 rounded-xl border-2 border-slate-300 focus:border-indigo-500 font-black text-sm outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => setActionModal(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 bg-white font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || !pwdInput.trim()}
                  className={`inline-flex items-center gap-1.5 px-5 py-2 rounded-xl text-white font-black shadow-md disabled:opacity-45 cursor-pointer ${
                    actionModal.mode === 'delete_page'
                      ? 'bg-rose-600 hover:bg-rose-700'
                      : 'bg-emerald-600 hover:bg-emerald-700'
                  }`}
                >
                  {isSubmitting && <Loader2 size={14} className="animate-spin" />}
                  <span>
                    {isSubmitting
                      ? 'Processing...'
                      : actionModal.mode === 'publish'
                      ? 'Verify & Publish Live'
                      : actionModal.mode === 'save_template'
                      ? 'Verify & Save Template'
                      : 'Confirm Delete'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}