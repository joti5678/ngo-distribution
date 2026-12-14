'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  StyledExcelColumn,
  StyledExcelSheetConfig,
  exportStyledExcelWorkbook,
} from '@/lib/styledExcel';
import SportyDatePicker from '@/app/components/SportyDatePicker';
import DashboardSettingsTab, {
  CountingRuleConfig,
  DashboardSettingsData,
} from './components/DashboardSettingsTab';
import {
  ArrowLeft,
  BarChart3,
  FileSpreadsheet,
  FileText,
  RefreshCw,
} from 'lucide-react';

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

function getTodayGmt6(): string {
  const shifted = new Date(Date.now() + 6 * 60 * 60 * 1000);
  return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(
    2,
    '0'
  )}-${String(shifted.getUTCDate()).padStart(2, '0')}`;
}

function getOffsetDateGmt6(offsetDays: number): string {
  const shifted = new Date(Date.now() + 6 * 60 * 60 * 1000 + offsetDays * 86400000);
  return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(
    2,
    '0'
  )}-${String(shifted.getUTCDate()).padStart(2, '0')}`;
}

function formatShortPrettyDate(iso?: string | null): string {
  if (!iso) return '?';
  const clean = String(iso).split('T')[0].trim();
  const [y, m, d] = clean.split('-').map(Number);
  if (!y || !m || !d) return clean;
  return `${String(d).padStart(2, '0')} ${MONTHS_SHORT[m - 1] || ''} ${y}`;
}

interface DpLite {
  id: string;
  name: string;
  code: string | null;
  sort_order?: number;
}

interface ManifestTypeLite {
  id: string;
  name: string;
  sort_order?: number;
}

interface ProductLite {
  id: string;
  name: string;
  code: string | null;
  unit_type: string | null;
  product_type: string | null;
}

interface ManifestDashboardRow {
  id: string;
  title: string;
  manifest_code: string | null;
  dp_id: string;
  dp_name: string;
  dp_code: string | null;
  stream: 'LPG' | 'NFI';
  type_name: string;
  valid_from: string | null;
  valid_to: string | null;
  active_in_range: boolean;
  portal_linked: boolean;
  mapped_products: { product_id: string; name: string; unit_type: string }[];
  rule: CountingRuleConfig;
  has_manifest_override: boolean;
  target_source_used:
    | 'gdt_manifest'
    | 'lpg_monthly_db'
    | 'lpg_monthly_shared_secondary'
    | 'gdt_fallback';
  dp_shared_lpg_info: {
    monthly_target: number;
    combined_distributed: number;
    combined_remaining: number;
    manifest_count: number;
  } | null;
  gdt_target: number;
  gdt_delivered: number;
  gdt_pending_delivery: number;
  gdt_litigation: number;
  gdt_verified: number;
  gdt_total_pending: number;
  gdt_progress_pct: number;
  verified_alert: boolean;
  last_gdt_synced_at: string | null;
  base_target: number;
  prior_reduced: number;
  range_target: number;
  distributed_in_range: number;
  remaining_in_range: number;
  dist_progress_pct: number;
}

interface SummaryBucket {
  gdt_target: number;
  gdt_delivered: number;
  gdt_pending_delivery: number;
  gdt_litigation: number;
  gdt_verified: number;
  gdt_total_pending: number;
  verified_alert_manifests: number;
  latest_gdt_synced_at: string | null;
  range_target: number;
  prior_reduced: number;
  distributed_in_range: number;
  remaining_in_range: number;
  gdt_progress_pct: number;
  dist_progress_pct: number;
  manifest_count: number;
  dp_count: number;
}

function getMonthBoundsGmt6(dateStr: string): { start: string; end: string } {
  const [y, m] = String(dateStr || '').split('-').map(Number);
  if (!y || !m) return { start: dateStr, end: dateStr };
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const mm = String(m).padStart(2, '0');
  return {
    start: `${y}-${mm}-01`,
    end: `${y}-${mm}-${String(lastDay).padStart(2, '0')}`,
  };
}

function getPrevMonthBoundsGmt6(todayStr: string): { start: string; end: string } {
  const [y, m] = String(todayStr || '').split('-').map(Number);
  if (!y || !m) return { start: todayStr, end: todayStr };
  const prevY = m === 1 ? y - 1 : y;
  const prevM = m === 1 ? 12 : m - 1;
  const lastDay = new Date(Date.UTC(prevY, prevM, 0)).getUTCDate();
  const mm = String(prevM).padStart(2, '0');
  return {
    start: `${prevY}-${mm}-01`,
    end: `${prevY}-${mm}-${String(lastDay).padStart(2, '0')}`,
  };
}

function getGmt6NowDisplay(): string {
  const nowGmt6 = new Date(Date.now() + 6 * 60 * 60 * 1000);
  const yyyy = nowGmt6.getUTCFullYear();
  const mm = String(nowGmt6.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(nowGmt6.getUTCDate()).padStart(2, '0');
  const hh24 = nowGmt6.getUTCHours();
  const min = String(nowGmt6.getUTCMinutes()).padStart(2, '0');
  const ampm = hh24 >= 12 ? 'PM' : 'AM';
  const hh12 = String(hh24 % 12 || 12).padStart(2, '0');
  return `${dd}/${mm}/${yyyy}, ${hh12}:${min} ${ampm}`;
}

function formatGdtUpdatedBadge(iso?: string | null): string {
  if (!iso) return 'Not synced';
  try {
    const dt = new Date(iso);
    if (isNaN(dt.getTime())) return String(iso);
    return dt.toLocaleString('en-GB', {
      timeZone: 'Asia/Dhaka',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
  } catch {
    return String(iso);
  }
}

function formatRangeBadgeText(startDate: string, endDate: string): string {
  if (!startDate && !endDate) return '';
  if (!endDate || startDate === endDate) return formatShortPrettyDate(startDate);
  return `${formatShortPrettyDate(startDate)} – ${formatShortPrettyDate(endDate)}`;
}

function computeBucket(rows: ManifestDashboardRow[]): SummaryBucket {
  const gdt_target = rows.reduce((s, r) => s + r.gdt_target, 0);
  const gdt_delivered = rows.reduce((s, r) => s + r.gdt_delivered, 0);
  const gdt_pending_delivery = rows.reduce((s, r) => s + r.gdt_pending_delivery, 0);
  const gdt_litigation = rows.reduce((s, r) => s + r.gdt_litigation, 0);
  const gdt_verified = rows.reduce((s, r) => s + r.gdt_verified, 0);
  const gdt_total_pending = gdt_pending_delivery + gdt_litigation + gdt_verified;
  const verified_alert_manifests = rows.filter((r) => r.verified_alert).length;

  let latestIso: string | null = null;
  let latestMs = 0;
  for (const r of rows) {
    if (!r.last_gdt_synced_at) continue;
    const ms = new Date(r.last_gdt_synced_at).getTime();
    if (!isNaN(ms) && ms > latestMs) {
      latestMs = ms;
      latestIso = r.last_gdt_synced_at;
    }
  }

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
    latest_gdt_synced_at: latestIso,
    range_target,
    prior_reduced,
    distributed_in_range,
    remaining_in_range,
    gdt_progress_pct,
    dist_progress_pct,
    manifest_count: rows.length,
    dp_count: new Set(rows.map((r) => r.dp_id).filter((id) => id !== 'UNASSIGNED')).size,
  };
}

function getRuleShortLabel(rule: CountingRuleConfig): string {
  const metricLbl = rule.metric === 'qty' ? 'Qty' : 'HH';
  if (rule.counting_method === 'manifest_total_hh') return 'Manifest Total HH';
  if (rule.counting_method === 'anchor_product') return `Anchor Product (${metricLbl})`;
  if (rule.counting_method === 'sum_all_products') return `Sum Products (${metricLbl})`;
  return `Single Product (${metricLbl})`;
}

function isGeneralNfiType(typeName: string): boolean {
  const low = String(typeName || '').trim().toLowerCase();
  return low === 'general nfi' || low.includes('general nfi');
}

interface TwoColumnProgressProps {
  dateRangeLabel: string;
  gdtLastUpdated: string | null;
  gdtTarget: number;
  gdtDelivered: number;
  gdtPendingDelivery: number;
  gdtLitigation: number;
  gdtVerified: number;
  gdtTotalPending: number;
  gdtProgressPct: number;
  hasVerifiedAlert: boolean;
  verifiedAlertCount?: number;
  rangeTarget: number;
  priorReduced: number;
  distributedInRange: number;
  remainingInRange: number;
  distProgressPct: number;
  isSharedSecondary?: boolean;
  onVerifiedAlertClick?: () => void;
}

function TwoColumnProgressGrid({
  dateRangeLabel,
  gdtLastUpdated,
  gdtTarget,
  gdtDelivered,
  gdtPendingDelivery,
  gdtLitigation,
  gdtVerified,
  gdtTotalPending,
  gdtProgressPct,
  hasVerifiedAlert,
  verifiedAlertCount,
  rangeTarget,
  priorReduced,
  distributedInRange,
  remainingInRange,
  distProgressPct,
  isSharedSecondary = false,
  onVerifiedAlertClick,
}: TwoColumnProgressProps) {
  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-3.5">
      {/* COLUMN 1 (50%): GDT PROGRESS */}
      <div className="rounded-2xl bg-gradient-to-br from-sky-50 via-blue-50/75 to-indigo-50/80 border-2 border-sky-200/90 hover:border-sky-400/90 hover:shadow-sm transition-all p-3.5 space-y-3 flex flex-col justify-between">
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <span className="w-2.5 h-2.5 rounded-full bg-indigo-600 ring-4 ring-sky-200 shrink-0" />
              <span className="text-[11px] font-black uppercase tracking-wider text-indigo-950">
                GDT Progress
              </span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white/85 text-indigo-800 border border-sky-200 truncate">
                🕒 {formatGdtUpdatedBadge(gdtLastUpdated)}
              </span>
            </div>
            <span className="text-sm sm:text-base font-black text-indigo-800 tabular-nums shrink-0">
              {gdtProgressPct}%
            </span>
          </div>

          <div className="w-full h-2.5 rounded-full bg-white/90 border border-sky-200 overflow-hidden shadow-2xs">
            <div
              className="h-full rounded-full bg-gradient-to-r from-sky-500 via-blue-600 to-indigo-600 transition-all duration-500"
              style={{ width: `${gdtProgressPct}%` }}
            />
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
          <div className="p-2.5 rounded-xl bg-white/95 border border-sky-200/80 shadow-2xs">
            <span className="block text-[9px] font-extrabold uppercase text-slate-500 truncate">
              GDT Target
            </span>
            <span className="text-base font-black text-slate-900 tabular-nums mt-0.5 block">
              {gdtTarget.toLocaleString()}
            </span>
          </div>

          <div className="p-2.5 rounded-xl bg-white/95 border border-emerald-200 shadow-2xs">
            <span className="block text-[9px] font-extrabold uppercase text-emerald-700 truncate">
              GDT Delivered
            </span>
            <span className="text-base font-black text-emerald-800 tabular-nums mt-0.5 block">
              {gdtDelivered.toLocaleString()}
            </span>
          </div>

          <div className="p-2.5 rounded-xl bg-white/95 border border-sky-200 shadow-2xs">
            <span className="block text-[9px] font-extrabold uppercase text-sky-700 truncate">
              GDT Pending
            </span>
            <span className="text-base font-black text-sky-950 tabular-nums block leading-tight mt-0.5">
              {gdtTotalPending.toLocaleString()}
            </span>
            <span className="text-[8.5px] font-bold text-slate-500 leading-tight block mt-0.5">
              P:{gdtPendingDelivery} | L:{gdtLitigation} | V:{gdtVerified}
            </span>
          </div>

          <button
            type="button"
            disabled={!hasVerifiedAlert || !onVerifiedAlertClick}
            onClick={onVerifiedAlertClick}
            className={`p-2.5 rounded-xl border text-left shadow-2xs transition ${
              hasVerifiedAlert
                ? 'bg-gradient-to-br from-amber-100 to-rose-100 border-amber-400 ring-1 ring-amber-300 hover:brightness-95 cursor-pointer'
                : 'bg-white/95 border-slate-200 cursor-default'
            }`}
          >
            <div className="flex items-center justify-between gap-1">
              <span
                className={`text-[9px] font-extrabold uppercase truncate ${
                  hasVerifiedAlert ? 'text-amber-950' : 'text-slate-500'
                }`}
              >
                Verified Alert
              </span>
              {hasVerifiedAlert && (
                <span className="relative flex h-2 w-2 shrink-0">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-500 opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-rose-600" />
                </span>
              )}
            </div>
            <span
              className={`text-base font-black tabular-nums block leading-tight mt-0.5 ${
                hasVerifiedAlert ? 'text-rose-800' : 'text-emerald-600'
              }`}
            >
              {hasVerifiedAlert ? `⚠ ${gdtVerified.toLocaleString()}` : '0 ✓'}
            </span>
            {hasVerifiedAlert &&
              typeof verifiedAlertCount === 'number' &&
              verifiedAlertCount > 0 && (
                <span className="text-[8.5px] font-bold text-amber-900 block mt-0.5">
                  {verifiedAlertCount} manifest{verifiedAlertCount > 1 ? 's' : ''}
                </span>
              )}
          </button>
        </div>
      </div>

      {/* COLUMN 2 (50%): DISTRIBUTION PROGRESS */}
      <div className="rounded-2xl bg-gradient-to-br from-emerald-50 via-teal-50/80 to-cyan-50/70 border-2 border-emerald-200/90 hover:border-emerald-400/90 hover:shadow-sm transition-all p-3.5 space-y-3 flex flex-col justify-between">
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-600 ring-4 ring-emerald-200 shrink-0" />
              <span className="text-[11px] font-black uppercase tracking-wider text-emerald-950">
                Distribution Progress
              </span>
              {dateRangeLabel && (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white/85 text-emerald-900 border border-emerald-200 truncate">
                  📅 {dateRangeLabel}
                </span>
              )}
            </div>
            <span className="text-sm sm:text-base font-black text-emerald-800 tabular-nums shrink-0">
              {isSharedSecondary ? 'Shared' : `${distProgressPct}%`}
            </span>
          </div>

          <div className="w-full h-2.5 rounded-full bg-white/90 border border-emerald-200 overflow-hidden shadow-2xs">
            <div
              className="h-full rounded-full bg-gradient-to-r from-emerald-500 via-teal-500 to-cyan-500 transition-all duration-500"
              style={{ width: `${isSharedSecondary ? 0 : distProgressPct}%` }}
            />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2.5 text-xs">
          <div className="p-2.5 rounded-xl bg-white/95 border border-indigo-200 shadow-2xs">
            <span className="block text-[9.5px] font-extrabold uppercase text-indigo-700 leading-tight">
              Target
            </span>
            <span className="text-base sm:text-lg font-black text-indigo-950 tabular-nums block leading-tight mt-0.5">
              {isSharedSecondary ? 'Shared' : rangeTarget.toLocaleString()}
            </span>
            {priorReduced > 0 && !isSharedSecondary && (
              <span className="text-[9px] font-bold text-indigo-600 block mt-0.5">
                -{priorReduced.toLocaleString()} prior
              </span>
            )}
          </div>

          <div className="p-2.5 rounded-xl bg-white/95 border border-emerald-300 shadow-2xs">
            <span className="block text-[9.5px] font-extrabold uppercase text-emerald-700 leading-tight">
              Distribution
            </span>
            <span className="text-base sm:text-lg font-black text-emerald-900 tabular-nums block leading-tight mt-0.5">
              {distributedInRange.toLocaleString()}
            </span>
          </div>

          <div className="p-2.5 rounded-xl bg-white/95 border border-violet-200 shadow-2xs">
            <span className="block text-[9.5px] font-extrabold uppercase text-violet-700 leading-tight">
              Remaining
            </span>
            <span className="text-base sm:text-lg font-black text-violet-900 tabular-nums block leading-tight mt-0.5">
              {isSharedSecondary ? 'Shared' : remainingInRange.toLocaleString()}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function DpInteractiveDashboardPage() {
  const [authUserName, setAuthUserName] = useState<string>('Admin');
  const [todayDhaka, setTodayDhaka] = useState<string>('');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [includeInactive, setIncludeInactive] = useState<boolean>(false);

  const [activeTab, setActiveTab] = useState<'overview' | 'drilldown' | 'settings'>('overview');
  const [loading, setLoading] = useState<boolean>(true);
  const [exportingExcel, setExportingExcel] = useState<boolean>(false);
  const [errorText, setErrorText] = useState<string>('');

  const [settings, setSettings] = useState<DashboardSettingsData>({
    verified_alert_threshold: 1,
    type_rules: {},
    manifest_overrides: {},
  });
  const [effectiveTypeRules, setEffectiveTypeRules] = useState<Record<string, CountingRuleConfig>>(
    {}
  );
  const [manifests, setManifests] = useState<ManifestDashboardRow[]>([]);
  const [dps, setDps] = useState<DpLite[]>([]);
  const [manifestTypes, setManifestTypes] = useState<ManifestTypeLite[]>([]);
  const [products, setProducts] = useState<ProductLite[]>([]);

  // Interactive View Filters & Folding States
  const [selectedDpId, setSelectedDpId] = useState<string>('ALL');
  const [streamFilter, setStreamFilter] = useState<'ALL' | 'LPG' | 'NFI'>('ALL');
  const [typeFilter, setTypeFilter] = useState<string>('ALL');
  const [verifiedOnly, setVerifiedOnly] = useState<boolean>(false);
  const [searchText, setSearchText] = useState<string>('');
  const [expandedTypes, setExpandedTypes] = useState<Record<string, boolean>>({});
  const [collapsedDrilldownTypes, setCollapsedDrilldownTypes] = useState<Record<string, boolean>>(
    {}
  );

  useEffect(() => {
    const today = getTodayGmt6();
    const mBounds = getMonthBoundsGmt6(today);
    setTodayDhaka(today);
    setStartDate(mBounds.start);
    setEndDate(mBounds.end);

    const loadUser = async () => {
      try {
        const res = await fetch('/api/auth/me', { cache: 'no-store' });
        if (res.status === 401) {
          window.location.replace('/login');
          return;
        }
        const data = await res.json();
        if (res.ok && data?.name) {
          setAuthUserName(String(data.name).trim() || 'Admin');
          return;
        }
      } catch {
        // fallback to localStorage
      }
      try {
        const sessionStr =
          typeof window !== 'undefined' ? localStorage.getItem('user_session') : null;
        const sessionUser = sessionStr ? JSON.parse(sessionStr) : null;
        const resolved =
          sessionUser?.full_name ||
          sessionUser?.name ||
          (sessionUser?.email ? sessionUser.email.split('@')[0] : 'Admin');
        setAuthUserName(String(resolved).trim() || 'Admin');
      } catch {
        // default stays Admin
      }
    };
    loadUser();
  }, []);

  const fetchDashboard = async (
    sOverride?: string,
    eOverride?: string,
    incOverride?: boolean
  ) => {
    const s = sOverride || startDate;
    const e = eOverride || endDate;
    const inc = incOverride !== undefined ? incOverride : includeInactive;
    if (!s || !e) return;

    setLoading(true);
    setErrorText('');
    try {
      const params = new URLSearchParams({
        startDate: s,
        endDate: e,
        includeInactive: String(inc),
      });
      const res = await fetch(`/api/dp/dashboard?${params.toString()}`, { cache: 'no-store' });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load dashboard data');

      if (data.auth_user?.name) {
        setAuthUserName(String(data.auth_user.name).trim() || 'Admin');
      }
      if (data.today_dhaka) setTodayDhaka(data.today_dhaka);
      setSettings(
        data.settings || {
          verified_alert_threshold: 1,
          type_rules: {},
          manifest_overrides: {},
        }
      );
      setEffectiveTypeRules(data.effective_type_rules || {});
      setManifests(data.manifests || []);
      setDps(data.distribution_points || []);
      setManifestTypes(data.manifest_types || []);
      setProducts(data.products || []);
    } catch (err: any) {
      setErrorText(err?.message || 'Could not load dashboard metrics.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!startDate || !endDate) return;
    fetchDashboard(startDate, endDate, includeInactive);
  }, [startDate, endDate, includeInactive]);

  const applyDatePreset = (preset: 'today' | 'last7' | 'this_month' | 'last_month') => {
    const t = todayDhaka || getTodayGmt6();
    if (preset === 'today') {
      setStartDate(t);
      setEndDate(t);
    } else if (preset === 'last7') {
      setStartDate(getOffsetDateGmt6(-6));
      setEndDate(t);
    } else if (preset === 'this_month') {
      const b = getMonthBoundsGmt6(t);
      setStartDate(b.start);
      setEndDate(b.end);
    } else if (preset === 'last_month') {
      const b = getPrevMonthBoundsGmt6(t);
      setStartDate(b.start);
      setEndDate(b.end);
    }
  };

  const dateRangeLabel = useMemo(
    () => formatRangeBadgeText(startDate, endDate),
    [startDate, endDate]
  );

  const filteredManifests = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return manifests.filter((m) => {
      if (!includeInactive && !m.active_in_range && m.distributed_in_range <= 0) return false;
      if (selectedDpId !== 'ALL' && m.dp_id !== selectedDpId) return false;
      if (streamFilter !== 'ALL' && m.stream !== streamFilter) return false;
      if (typeFilter !== 'ALL' && m.type_name !== typeFilter) return false;
      if (verifiedOnly && !m.verified_alert) return false;
      if (q) {
        const hit =
          m.title.toLowerCase().includes(q) ||
          m.dp_name.toLowerCase().includes(q) ||
          m.type_name.toLowerCase().includes(q) ||
          (m.manifest_code || '').toLowerCase().includes(q) ||
          m.mapped_products.some((p) => p.name.toLowerCase().includes(q));
        if (!hit) return false;
      }
      return true;
    });
  }, [manifests, includeInactive, selectedDpId, streamFilter, typeFilter, verifiedOnly, searchText]);

  const totalVerifiedAlertManifests = useMemo(
    () => filteredManifests.filter((m) => m.verified_alert).length,
    [filteredManifests]
  );

  const generalNfiManifests = useMemo(
    () => filteredManifests.filter((m) => isGeneralNfiType(m.type_name)),
    [filteredManifests]
  );

  const combinedTypeProgressList = useMemo(() => {
    const byTypeMap = new Map<string, ManifestDashboardRow[]>();
    for (const m of filteredManifests) {
      if (isGeneralNfiType(m.type_name)) continue;
      const list = byTypeMap.get(m.type_name) || [];
      list.push(m);
      byTypeMap.set(m.type_name, list);
    }
    const orderLookup = new Map<string, number>();
    manifestTypes.forEach((mt, idx) => orderLookup.set(mt.name, idx));

    return Array.from(byTypeMap.entries())
      .sort(([a], [b]) => (orderLookup.get(a) ?? 999) - (orderLookup.get(b) ?? 999))
      .map(([type_name, rows]) => {
        const dpSubMap = new Map<string, ManifestDashboardRow[]>();
        for (const r of rows) {
          const list = dpSubMap.get(r.dp_id) || [];
          list.push(r);
          dpSubMap.set(r.dp_id, list);
        }
        const dpOrder = new Map<string, number>();
        dps.forEach((d, idx) => dpOrder.set(d.id, idx));

        const dp_breakdown = Array.from(dpSubMap.entries())
          .sort(([a], [b]) => (dpOrder.get(a) ?? 999) - (dpOrder.get(b) ?? 999))
          .map(([dp_id, dpRows]) => ({
            dp_id,
            dp_name: dpRows[0]?.dp_name || 'Unknown DP',
            dp_code: dpRows[0]?.dp_code || null,
            ...computeBucket(dpRows),
          }));

        const streams = Array.from(new Set(rows.map((r) => r.stream)));
        return {
          type_name,
          stream_label: streams.length === 2 ? 'LPG & NFI' : streams[0] || 'NFI',
          rule: effectiveTypeRules[type_name] || rows[0]?.rule,
          ...computeBucket(rows),
          dp_breakdown,
        };
      });
  }, [filteredManifests, manifestTypes, dps, effectiveTypeRules]);

  const drilldownTypeGroups = useMemo(() => {
    const byTypeMap = new Map<string, ManifestDashboardRow[]>();
    for (const m of filteredManifests) {
      const list = byTypeMap.get(m.type_name) || [];
      list.push(m);
      byTypeMap.set(m.type_name, list);
    }
    const orderLookup = new Map<string, number>();
    manifestTypes.forEach((mt, idx) => orderLookup.set(mt.name, idx));

    return Array.from(byTypeMap.entries())
      .sort(([a], [b]) => (orderLookup.get(a) ?? 999) - (orderLookup.get(b) ?? 999))
      .map(([type_name, rows]) => {
        const streams = Array.from(new Set(rows.map((r) => r.stream)));
        const stream_label = streams.length === 2 ? 'LPG & NFI' : streams[0] || 'NFI';
        const stats = computeBucket(rows);
        return {
          type_name,
          stream_label,
          rows,
          ...stats,
        };
      });
  }, [filteredManifests, manifestTypes]);

  const allDrilldownCollapsed =
    drilldownTypeGroups.length > 0 &&
    drilldownTypeGroups.every((g) => Boolean(collapsedDrilldownTypes[g.type_name]));

  const toggleAllDrilldownGroups = () => {
    if (allDrilldownCollapsed) {
      setCollapsedDrilldownTypes({});
    } else {
      const next: Record<string, boolean> = {};
      drilldownTypeGroups.forEach((g) => {
        next[g.type_name] = true;
      });
      setCollapsedDrilldownTypes(next);
    }
  };

  const tab1ItemCount = combinedTypeProgressList.length + generalNfiManifests.length;

  const availableTypeNames = useMemo(() => {
    const set = new Set<string>();
    manifests.forEach((m) => set.add(m.type_name));
    return Array.from(set);
  }, [manifests]);

  const selectedDpLabel =
    selectedDpId === 'ALL'
      ? 'All DPs Combined'
      : dps.find((d) => d.id === selectedDpId)?.name || 'Selected DP';

  // Styled Excel Export
  const handleExportExcel = async () => {
    if (filteredManifests.length === 0) return;
    setExportingExcel(true);
    try {
      const filterSubtitle = `Date Range: ${dateRangeLabel}  |  DP: ${selectedDpLabel}  |  Stream: ${streamFilter}  |  Type: ${typeFilter}  |  Generated (GMT+6): ${getGmt6NowDisplay()}`;
      const sheets: StyledExcelSheetConfig[] = [];

      if (activeTab === 'overview') {
        const cols: StyledExcelColumn[] = [
          {
            key: 'category',
            header: 'Manifest Type / Individual NFI',
            width: 38,
            align: 'left',
            group: 'info',
          },
          { key: 'scope', header: 'Scope / DP', width: 24, align: 'left', group: 'info' },
          { key: 'stream', header: 'Stream', width: 11, align: 'center', group: 'info' },
          { key: 'gdt_updated', header: 'GDT Last Updated', width: 20, align: 'center', group: 'gdt' },
          { key: 'gdt_target', header: 'GDT Target', width: 13, align: 'right', numFmt: '#,##0', group: 'gdt' },
          { key: 'gdt_delivered', header: 'GDT Delivered', width: 14, align: 'right', numFmt: '#,##0', group: 'gdt' },
          { key: 'gdt_pending', header: 'GDT Pending', width: 13, align: 'right', numFmt: '#,##0', group: 'gdt' },
          { key: 'gdt_breakdown', header: 'Pending (P / L / V)', width: 18, align: 'center', group: 'gdt' },
          {
            key: 'verified',
            header: 'Verified Alert',
            width: 13,
            align: 'right',
            numFmt: '#,##0',
            group: 'gdt',
            isAlertCol: true,
          },
          {
            key: 'gdt_pct',
            header: 'GDT Progress',
            width: 15,
            align: 'right',
            numFmt: '0.0%',
            group: 'gdt',
            isProgressBar: true,
            progressColor: 'FF2563EB',
          },
          { key: 'target', header: 'Target', width: 13, align: 'right', numFmt: '#,##0', group: 'dist' },
          { key: 'prior', header: 'Prior Reduced', width: 13, align: 'right', numFmt: '#,##0', group: 'dist' },
          { key: 'distribution', header: 'Distribution', width: 14, align: 'right', numFmt: '#,##0', group: 'dist' },
          { key: 'remaining', header: 'Remaining', width: 13, align: 'right', numFmt: '#,##0', group: 'dist' },
          {
            key: 'dist_pct',
            header: 'Dist. Progress',
            width: 15,
            align: 'right',
            numFmt: '0.0%',
            group: 'dist',
            isProgressBar: true,
            progressColor: 'FF059669',
          },
        ];

        const firstDataRow = 6;
        const rows: Record<string, any>[] = [];

        combinedTypeProgressList.forEach((t) => {
          const rNum = firstDataRow + rows.length;
          rows.push({
            category: t.type_name,
            scope: `${t.dp_count} DP(s) • ${t.manifest_count} Manifest(s)`,
            stream: t.stream_label,
            gdt_updated: formatGdtUpdatedBadge(t.latest_gdt_synced_at),
            gdt_target: t.gdt_target,
            gdt_delivered: t.gdt_delivered,
            gdt_pending: t.gdt_total_pending,
            gdt_breakdown: `P:${t.gdt_pending_delivery} | L:${t.gdt_litigation} | V:${t.gdt_verified}`,
            verified: t.gdt_verified,
            gdt_pct: { formula: `IF(E${rNum}>0,F${rNum}/E${rNum},0)`, result: t.gdt_progress_pct / 100 },
            target: t.range_target,
            prior: t.prior_reduced,
            distribution: t.distributed_in_range,
            remaining: { formula: `MAX(0,K${rNum}-M${rNum})`, result: t.remaining_in_range },
            dist_pct: {
              formula: `IF(K${rNum}>0,MIN(1,M${rNum}/K${rNum}),0)`,
              result: t.dist_progress_pct / 100,
            },
          });
        });

        generalNfiManifests.forEach((m) => {
          const rNum = firstDataRow + rows.length;
          rows.push({
            category: m.title,
            scope: `${m.dp_name} (General NFI)`,
            stream: m.stream,
            gdt_updated: formatGdtUpdatedBadge(m.last_gdt_synced_at),
            gdt_target: m.gdt_target,
            gdt_delivered: m.gdt_delivered,
            gdt_pending: m.gdt_total_pending,
            gdt_breakdown: `P:${m.gdt_pending_delivery} | L:${m.gdt_litigation} | V:${m.gdt_verified}`,
            verified: m.gdt_verified,
            gdt_pct: { formula: `IF(E${rNum}>0,F${rNum}/E${rNum},0)`, result: m.gdt_progress_pct / 100 },
            target: m.range_target,
            prior: m.prior_reduced,
            distribution: m.distributed_in_range,
            remaining: { formula: `MAX(0,K${rNum}-M${rNum})`, result: m.remaining_in_range },
            dist_pct: {
              formula: `IF(K${rNum}>0,MIN(1,M${rNum}/K${rNum}),0)`,
              result: m.dist_progress_pct / 100,
            },
          });
        });

        const lastRow = firstDataRow + rows.length - 1;
        const totRow = lastRow + 1;

        sheets.push({
          sheetName: 'Type & NFI Progress',
          title: `DP Distribution & GDT Progress Summary (${dateRangeLabel})`,
          subtitle: filterSubtitle,
          gdtGroupTitle: 'GDT PROGRESS',
          distGroupTitle: `DISTRIBUTION PROGRESS (${dateRangeLabel})`,
          columns: cols,
          rows,
          totalsRow: {
            category: 'GRAND TOTAL',
            scope: `${rows.length} Item(s)`,
            stream: '',
            gdt_updated: '',
            gdt_target: { formula: `SUM(E${firstDataRow}:E${lastRow})` },
            gdt_delivered: { formula: `SUM(F${firstDataRow}:F${lastRow})` },
            gdt_pending: { formula: `SUM(G${firstDataRow}:G${lastRow})` },
            gdt_breakdown: '',
            verified: { formula: `SUM(I${firstDataRow}:I${lastRow})` },
            gdt_pct: { formula: `IF(E${totRow}>0,F${totRow}/E${totRow},0)` },
            target: { formula: `SUM(K${firstDataRow}:K${lastRow})` },
            prior: { formula: `SUM(L${firstDataRow}:L${lastRow})` },
            distribution: { formula: `SUM(M${firstDataRow}:M${lastRow})` },
            remaining: { formula: `MAX(0,K${totRow}-M${totRow})` },
            dist_pct: { formula: `IF(K${totRow}>0,MIN(1,M${totRow}/K${totRow}),0)` },
          },
        });

        if (combinedTypeProgressList.length > 0) {
          const dpCols: StyledExcelColumn[] = [
            { key: 'type_name', header: 'Manifest Type', width: 22, align: 'left', group: 'info' },
            { key: 'dp_name', header: 'Distribution Point', width: 28, align: 'left', group: 'info' },
            { key: 'gdt_updated', header: 'GDT Last Updated', width: 20, align: 'center', group: 'gdt' },
            { key: 'gdt_target', header: 'GDT Target', width: 13, align: 'right', numFmt: '#,##0', group: 'gdt' },
            { key: 'gdt_delivered', header: 'GDT Delivered', width: 14, align: 'right', numFmt: '#,##0', group: 'gdt' },
            { key: 'gdt_pending', header: 'GDT Pending', width: 13, align: 'right', numFmt: '#,##0', group: 'gdt' },
            {
              key: 'verified',
              header: 'Verified Alert',
              width: 13,
              align: 'right',
              numFmt: '#,##0',
              group: 'gdt',
              isAlertCol: true,
            },
            {
              key: 'gdt_pct',
              header: 'GDT Progress',
              width: 15,
              align: 'right',
              numFmt: '0.0%',
              group: 'gdt',
              isProgressBar: true,
              progressColor: 'FF2563EB',
            },
            { key: 'target', header: 'Target', width: 13, align: 'right', numFmt: '#,##0', group: 'dist' },
            { key: 'distribution', header: 'Distribution', width: 14, align: 'right', numFmt: '#,##0', group: 'dist' },
            { key: 'remaining', header: 'Remaining', width: 13, align: 'right', numFmt: '#,##0', group: 'dist' },
            {
              key: 'dist_pct',
              header: 'Dist. Progress',
              width: 15,
              align: 'right',
              numFmt: '0.0%',
              group: 'dist',
              isProgressBar: true,
              progressColor: 'FF059669',
            },
          ];

          const dpRows: Record<string, any>[] = [];
          combinedTypeProgressList.forEach((t) => {
            t.dp_breakdown.forEach((dp) => {
              const rNum = firstDataRow + dpRows.length;
              dpRows.push({
                type_name: t.type_name,
                dp_name: dp.dp_name,
                gdt_updated: formatGdtUpdatedBadge(dp.latest_gdt_synced_at),
                gdt_target: dp.gdt_target,
                gdt_delivered: dp.gdt_delivered,
                gdt_pending: dp.gdt_total_pending,
                verified: dp.gdt_verified,
                gdt_pct: { formula: `IF(D${rNum}>0,E${rNum}/D${rNum},0)`, result: dp.gdt_progress_pct / 100 },
                target: dp.range_target,
                distribution: dp.distributed_in_range,
                remaining: { formula: `MAX(0,I${rNum}-J${rNum})`, result: dp.remaining_in_range },
                dist_pct: {
                  formula: `IF(I${rNum}>0,MIN(1,J${rNum}/I${rNum}),0)`,
                  result: dp.dist_progress_pct / 100,
                },
              });
            });
          });

          const lastDpRow = firstDataRow + dpRows.length - 1;
          const totDpRow = lastDpRow + 1;

          sheets.push({
            sheetName: 'DP Breakdown',
            title: `DP-Wise Progress Breakdown (${dateRangeLabel})`,
            subtitle: filterSubtitle,
            gdtGroupTitle: 'GDT PROGRESS',
            distGroupTitle: `DISTRIBUTION PROGRESS (${dateRangeLabel})`,
            columns: dpCols,
            rows: dpRows,
            totalsRow: {
              type_name: 'TOTAL',
              dp_name: `${dpRows.length} Row(s)`,
              gdt_updated: '',
              gdt_target: { formula: `SUM(D${firstDataRow}:D${lastDpRow})` },
              gdt_delivered: { formula: `SUM(E${firstDataRow}:E${lastDpRow})` },
              gdt_pending: { formula: `SUM(F${firstDataRow}:F${lastDpRow})` },
              verified: { formula: `SUM(G${firstDataRow}:G${lastDpRow})` },
              gdt_pct: { formula: `IF(D${totDpRow}>0,E${totDpRow}/D${totDpRow},0)` },
              target: { formula: `SUM(I${firstDataRow}:I${lastDpRow})` },
              distribution: { formula: `SUM(J${firstDataRow}:J${lastDpRow})` },
              remaining: { formula: `MAX(0,I${totDpRow}-J${totDpRow})` },
              dist_pct: { formula: `IF(I${totDpRow}>0,MIN(1,J${totDpRow}/I${totDpRow}),0)` },
            },
          });
        }
      } else {
        const mCols: StyledExcelColumn[] = [
          { key: 'type_name', header: 'Manifest Type', width: 20, align: 'left', group: 'info' },
          { key: 'dp_name', header: 'Distribution Point', width: 26, align: 'left', group: 'info' },
          { key: 'stream', header: 'Stream', width: 9, align: 'center', group: 'info' },
          { key: 'title', header: 'Manifest Title', width: 38, align: 'left', group: 'info' },
          { key: 'validity', header: 'Validity', width: 22, align: 'center', group: 'info' },
          { key: 'gdt_updated', header: 'GDT Last Updated', width: 20, align: 'center', group: 'gdt' },
          { key: 'gdt_target', header: 'GDT Target', width: 12, align: 'right', numFmt: '#,##0', group: 'gdt' },
          { key: 'gdt_delivered', header: 'GDT Delivered', width: 13, align: 'right', numFmt: '#,##0', group: 'gdt' },
          { key: 'gdt_pending', header: 'GDT Pending', width: 12, align: 'right', numFmt: '#,##0', group: 'gdt' },
          { key: 'gdt_breakdown', header: 'P / L / V', width: 16, align: 'center', group: 'gdt' },
          {
            key: 'verified',
            header: 'Verified Alert',
            width: 13,
            align: 'right',
            numFmt: '#,##0',
            group: 'gdt',
            isAlertCol: true,
          },
          {
            key: 'gdt_pct',
            header: 'GDT Progress',
            width: 14,
            align: 'right',
            numFmt: '0.0%',
            group: 'gdt',
            isProgressBar: true,
            progressColor: 'FF2563EB',
          },
          { key: 'target', header: 'Target', width: 12, align: 'right', numFmt: '#,##0', group: 'dist' },
          { key: 'prior', header: 'Prior Reduced', width: 12, align: 'right', numFmt: '#,##0', group: 'dist' },
          { key: 'distribution', header: 'Distribution', width: 13, align: 'right', numFmt: '#,##0', group: 'dist' },
          { key: 'remaining', header: 'Remaining', width: 12, align: 'right', numFmt: '#,##0', group: 'dist' },
          {
            key: 'dist_pct',
            header: 'Dist. Progress',
            width: 14,
            align: 'right',
            numFmt: '0.0%',
            group: 'dist',
            isProgressBar: true,
            progressColor: 'FF059669',
          },
        ];

        const firstDataRow = 6;
        const orderedManifests = drilldownTypeGroups.flatMap((g) => g.rows);
        const mRows = orderedManifests.map((m, idx) => {
          const rNum = firstDataRow + idx;
          const isShared = m.target_source_used === 'lpg_monthly_shared_secondary';
          return {
            type_name: m.type_name,
            dp_name: m.dp_name,
            stream: m.stream,
            title: m.title,
            validity: `${formatShortPrettyDate(m.valid_from)} → ${formatShortPrettyDate(m.valid_to)}`,
            gdt_updated: formatGdtUpdatedBadge(m.last_gdt_synced_at),
            gdt_target: m.gdt_target,
            gdt_delivered: m.gdt_delivered,
            gdt_pending: m.gdt_total_pending,
            gdt_breakdown: `P:${m.gdt_pending_delivery} | L:${m.gdt_litigation} | V:${m.gdt_verified}`,
            verified: m.gdt_verified,
            gdt_pct: { formula: `IF(G${rNum}>0,H${rNum}/G${rNum},0)`, result: m.gdt_progress_pct / 100 },
            target: isShared ? 'Shared' : m.range_target,
            prior: m.prior_reduced,
            distribution: m.distributed_in_range,
            remaining: isShared
              ? 'Shared'
              : { formula: `MAX(0,M${rNum}-O${rNum})`, result: m.remaining_in_range },
            dist_pct: isShared
              ? 'Shared'
              : {
                  formula: `IF(AND(ISNUMBER(M${rNum}),M${rNum}>0),MIN(1,O${rNum}/M${rNum}),0)`,
                  result: m.dist_progress_pct / 100,
                },
          };
        });

        const lastMRow = firstDataRow + mRows.length - 1;
        const totMRow = lastMRow + 1;

        sheets.push({
          sheetName: 'Manifest Scoreboard',
          title: `Manifest-Wise GDT & Distribution Scoreboard (${dateRangeLabel})`,
          subtitle: filterSubtitle,
          gdtGroupTitle: 'GDT PROGRESS',
          distGroupTitle: `DISTRIBUTION PROGRESS (${dateRangeLabel})`,
          columns: mCols,
          rows: mRows,
          totalsRow: {
            type_name: 'GRAND TOTAL',
            dp_name: `${mRows.length} Manifest(s)`,
            stream: '',
            title: '',
            validity: '',
            gdt_updated: '',
            gdt_target: { formula: `SUM(G${firstDataRow}:G${lastMRow})` },
            gdt_delivered: { formula: `SUM(H${firstDataRow}:H${lastMRow})` },
            gdt_pending: { formula: `SUM(I${firstDataRow}:I${lastMRow})` },
            gdt_breakdown: '',
            verified: { formula: `SUM(K${firstDataRow}:K${lastMRow})` },
            gdt_pct: { formula: `IF(G${totMRow}>0,H${totMRow}/G${totMRow},0)` },
            target: { formula: `SUM(M${firstDataRow}:M${lastMRow})` },
            prior: { formula: `SUM(N${firstDataRow}:N${lastMRow})` },
            distribution: { formula: `SUM(O${firstDataRow}:O${lastMRow})` },
            remaining: { formula: `MAX(0,M${totMRow}-O${totMRow})` },
            dist_pct: { formula: `IF(M${totMRow}>0,MIN(1,O${totMRow}/M${totMRow}),0)` },
          },
        });
      }

      const tabSlug = activeTab === 'overview' ? 'Summary' : 'Manifests';
      await exportStyledExcelWorkbook(
        `DP_Dashboard_${tabSlug}_${startDate}_to_${endDate}.xlsx`,
        sheets
      );
    } catch (err: any) {
      setErrorText(err?.message || 'Excel export failed.');
    } finally {
      setExportingExcel(false);
    }
  };

  // PDF Export
  const handleExportPDF = () => {
    if (filteredManifests.length === 0) return;

    const doc = new jsPDF('landscape');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(15, 23, 42);
    doc.text(
      activeTab === 'overview'
        ? 'DP Distribution & GDT Progress Summary'
        : 'DP Manifest-Wise GDT & Distribution Scoreboard',
      14,
      15
    );

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Date Range: ${dateRangeLabel} | DP: ${selectedDpLabel} | Stream: ${streamFilter} | Generated (GMT+6): ${getGmt6NowDisplay()}`,
      14,
      21
    );

    if (activeTab === 'overview') {
      const overviewRows: any[] = [
        ...combinedTypeProgressList.map((t) => [
          t.type_name,
          `${t.dp_count} DP / ${t.manifest_count} Mnf`,
          formatGdtUpdatedBadge(t.latest_gdt_synced_at),
          t.gdt_target.toLocaleString(),
          t.gdt_delivered.toLocaleString(),
          `${t.gdt_total_pending.toLocaleString()} (${t.gdt_pending_delivery}/${t.gdt_litigation}/${t.gdt_verified})`,
          t.gdt_verified,
          `${t.gdt_progress_pct}%`,
          t.range_target.toLocaleString(),
          t.distributed_in_range.toLocaleString(),
          t.remaining_in_range.toLocaleString(),
          `${t.dist_progress_pct}%`,
        ]),
        ...generalNfiManifests.map((m) => [
          m.title,
          `${m.dp_name} (Gen. NFI)`,
          formatGdtUpdatedBadge(m.last_gdt_synced_at),
          m.gdt_target.toLocaleString(),
          m.gdt_delivered.toLocaleString(),
          `${m.gdt_total_pending.toLocaleString()} (${m.gdt_pending_delivery}/${m.gdt_litigation}/${m.gdt_verified})`,
          m.gdt_verified,
          `${m.gdt_progress_pct}%`,
          m.range_target.toLocaleString(),
          m.distributed_in_range.toLocaleString(),
          m.remaining_in_range.toLocaleString(),
          `${m.dist_progress_pct}%`,
        ]),
      ];

      autoTable(doc, {
        head: [
          [
            'Manifest Type / NFI',
            'Scope / DP',
            'GDT Updated',
            'GDT Target',
            'GDT Deliv.',
            'GDT Pend (P/L/V)',
            'Ver.',
            'GDT %',
            'Target',
            'Distribution',
            'Remaining',
            'Dist %',
          ],
        ],
        body: overviewRows,
        startY: 26,
        theme: 'grid',
        styles: {
          fontSize: 7.5,
          cellPadding: 2.2,
          overflow: 'linebreak',
          textColor: [15, 23, 42],
        },
        headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontStyle: 'bold' },
        columnStyles: {
          0: { cellWidth: 46 },
          1: { cellWidth: 34 },
          7: { halign: 'right', fontStyle: 'bold', textColor: [30, 64, 175] },
          11: { halign: 'right', fontStyle: 'bold', textColor: [5, 150, 105] },
        },
      });
    } else {
      const orderedManifests = drilldownTypeGroups.flatMap((g) => g.rows);
      autoTable(doc, {
        head: [
          [
            'Type',
            'DP',
            'Manifest',
            'GDT Updated',
            'GDT Target',
            'GDT Deliv.',
            'GDT Pend',
            'Ver.',
            'GDT %',
            'Target',
            'Distribution',
            'Remaining',
            'Dist %',
          ],
        ],
        body: orderedManifests.map((m) => {
          const isShared = m.target_source_used === 'lpg_monthly_shared_secondary';
          return [
            m.type_name,
            m.dp_name,
            m.title,
            formatGdtUpdatedBadge(m.last_gdt_synced_at),
            m.gdt_target.toLocaleString(),
            m.gdt_delivered.toLocaleString(),
            m.gdt_total_pending.toLocaleString(),
            m.gdt_verified,
            `${m.gdt_progress_pct}%`,
            isShared ? 'Shared' : m.range_target.toLocaleString(),
            m.distributed_in_range.toLocaleString(),
            isShared ? 'Shared' : m.remaining_in_range.toLocaleString(),
            isShared ? 'Shared' : `${m.dist_progress_pct}%`,
          ];
        }),
        startY: 26,
        theme: 'grid',
        styles: { fontSize: 7, cellPadding: 2, overflow: 'linebreak', textColor: [30, 41, 59] },
        headStyles: { fillColor: [30, 58, 138], textColor: [255, 255, 255], fontStyle: 'bold' },
        columnStyles: {
          0: { cellWidth: 26 },
          1: { cellWidth: 30 },
          2: { cellWidth: 48 },
          8: { halign: 'right', fontStyle: 'bold', textColor: [30, 64, 175] },
          12: { halign: 'right', fontStyle: 'bold', textColor: [5, 150, 105] },
        },
      });
    }

    const tabSlug = activeTab === 'overview' ? 'Summary' : 'Manifests';
    doc.save(`DP_Dashboard_${tabSlug}_${startDate}_to_${endDate}.pdf`);
  };

  const renderManifestProgressCard = (m: ManifestDashboardRow) => {
    const isLpg = m.stream === 'LPG';
    const isSharedSecondary = m.target_source_used === 'lpg_monthly_shared_secondary';

    return (
      <div
        key={m.id}
        className={`bg-white rounded-2xl border-2 shadow-sm p-4 border-l-4 space-y-3.5 transition ${
          m.verified_alert
            ? 'border-amber-300 border-l-amber-500 ring-1 ring-amber-200'
            : isLpg
            ? 'border-slate-200 border-l-indigo-600'
            : 'border-slate-200 border-l-emerald-600'
        }`}
      >
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-2">
          <div className="space-y-1.5 min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
              <span
                className={`font-black px-2 py-0.5 rounded text-white ${
                  isLpg ? 'bg-indigo-600' : 'bg-emerald-600'
                }`}
              >
                {m.stream}
              </span>
              <span className="font-bold px-2 py-0.5 rounded bg-sky-50 text-sky-900 border border-sky-200">
                {m.type_name}
              </span>
              <span className="font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-800 border border-slate-200">
                📍 {m.dp_name}
              </span>
              <span className="font-semibold px-2 py-0.5 rounded bg-slate-50 text-slate-600 border border-slate-200">
                📅 {formatShortPrettyDate(m.valid_from)} → {formatShortPrettyDate(m.valid_to)}
              </span>
              <span className="font-bold px-2 py-0.5 rounded bg-purple-50 text-purple-800 border border-purple-200">
                {getRuleShortLabel(m.rule)}
                {m.has_manifest_override ? ' (Override)' : ''}
              </span>
              {m.target_source_used === 'lpg_monthly_db' && (
                <span className="font-extrabold px-2 py-0.5 rounded bg-indigo-100 text-indigo-900 border border-indigo-200">
                  ⛽ Monthly LPG DB Target
                </span>
              )}
              {isSharedSecondary && (
                <span className="font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200">
                  Shared in DP LPG Target
                </span>
              )}
            </div>

            <h3 className="text-sm sm:text-base font-black text-slate-900 [overflow-wrap:anywhere]">
              {m.title}
            </h3>

            {m.mapped_products.length > 0 && (
              <div className="flex flex-wrap items-center gap-1 pt-0.5">
                {m.mapped_products.map((prod) => (
                  <span
                    key={prod.product_id}
                    className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-slate-50 text-slate-700 border border-slate-200"
                  >
                    {prod.name}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>

        <TwoColumnProgressGrid
          dateRangeLabel={dateRangeLabel}
          gdtLastUpdated={m.last_gdt_synced_at}
          gdtTarget={m.gdt_target}
          gdtDelivered={m.gdt_delivered}
          gdtPendingDelivery={m.gdt_pending_delivery}
          gdtLitigation={m.gdt_litigation}
          gdtVerified={m.gdt_verified}
          gdtTotalPending={m.gdt_total_pending}
          gdtProgressPct={m.gdt_progress_pct}
          hasVerifiedAlert={m.verified_alert}
          rangeTarget={m.range_target}
          priorReduced={m.prior_reduced}
          distributedInRange={m.distributed_in_range}
          remainingInRange={m.remaining_in_range}
          distProgressPct={m.dist_progress_pct}
          isSharedSecondary={isSharedSecondary}
        />
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-slate-100/80 text-slate-800 pb-12">
      {/* Sporty Dark Gradient Header */}
      <header className="bg-gradient-to-r from-slate-950 via-indigo-950 to-emerald-950 text-white border-b border-indigo-900/50 px-4 md:px-6 py-3.5 sticky top-0 z-30 shadow-md">
        <div className="max-w-[1680px] mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => window.history.back()}
              className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition shrink-0 cursor-pointer"
              title="Go Back"
            >
              <ArrowLeft size={18} />
            </button>
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-500 to-emerald-500 text-white flex items-center justify-center shadow-sm shrink-0">
              <BarChart3 size={20} />
            </div>
            <div className="min-w-0">
              <h1 className="text-base md:text-xl font-black leading-tight truncate">
                DP Progress Dashboard (GDT &amp; Distribution)
              </h1>
              <p className="text-[11px] text-indigo-200/85 font-semibold truncate">
                50/50 Side-by-side GDT Live Status &amp; Date-Range Distribution Progress
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => fetchDashboard()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/15 disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
              <span>{loading ? 'Refreshing...' : 'Refresh'}</span>
            </button>
            <button
              type="button"
              onClick={handleExportExcel}
              disabled={filteredManifests.length === 0 || exportingExcel || activeTab === 'settings'}
              className="inline-flex items-center gap-1.5 text-xs font-black px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-40 cursor-pointer"
            >
              <FileSpreadsheet size={13} />
              <span>{exportingExcel ? 'Exporting...' : 'Excel'}</span>
            </button>
            <button
              type="button"
              onClick={handleExportPDF}
              disabled={filteredManifests.length === 0 || activeTab === 'settings'}
              className="inline-flex items-center gap-1.5 text-xs font-black px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white disabled:opacity-40 cursor-pointer"
            >
              <FileText size={13} />
              <span>PDF</span>
            </button>
            <Link
              href="/automation/dp-manifests"
              className="text-xs font-bold px-3 py-1.5 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-100 hover:bg-emerald-500/30"
            >
              Master Manifests
            </Link>
            <Link
              href="/automation/dp-daily-report"
              className="text-xs font-bold px-3 py-1.5 rounded-xl bg-sky-500/20 border border-sky-400/40 text-sky-100 hover:bg-sky-500/30"
            >
              Daily Report
            </Link>
            <Link
              href="/automation/gdt-v2"
              className="text-xs font-bold px-3 py-1.5 rounded-xl bg-cyan-500/25 border border-cyan-400/40 text-cyan-100 hover:bg-cyan-500/35"
            >
              GDT V2 Store
            </Link>
            <Link
              href="/automation/gdt-live"
              className="text-xs font-bold px-3 py-1.5 rounded-xl bg-indigo-500/25 border border-indigo-400/40 text-indigo-100 hover:bg-indigo-500/35"
            >
              Live Fetch
            </Link>
          </div>
        </div>
      </header>

      <div className="max-w-[1680px] mx-auto p-3 sm:p-4 md:p-6 space-y-5">
        {errorText && (
          <div className="px-4 py-3 rounded-2xl bg-rose-50 border border-rose-300 text-rose-900 text-xs sm:text-sm font-bold flex items-center justify-between gap-2">
            <span>⚠️ {errorText}</span>
            <button
              type="button"
              onClick={() => setErrorText('')}
              className="font-black text-rose-700 cursor-pointer"
            >
              ✕
            </button>
          </div>
        )}

        {/* SPACIOUS 3-ROW FILTER BAR (Dedicated 50/50 Wide Row for SportyDatePicker) */}
        <div className="relative z-20 bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-sm space-y-4">
          {/* Row 1: Dedicated Spacious 50/50 Row for From Date & To Date */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <SportyDatePicker
              label="From Date (GMT+6)"
              value={startDate}
              onChange={(d) => {
                setStartDate(d);
                if (endDate && d > endDate) setEndDate(d);
              }}
              required
            />
            <SportyDatePicker
              label="To Date (GMT+6)"
              value={endDate}
              onChange={(d) => {
                setEndDate(d);
                if (startDate && d < startDate) setStartDate(d);
              }}
              align="right"
              required
            />
          </div>

          {/* Row 2: Distribution Point + Stream Filter */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
            <div className="md:col-span-7">
              <label className="block text-[10.5px] font-black uppercase tracking-wider text-slate-600 mb-1.5">
                Distribution Point (DP)
              </label>
              <select
                value={selectedDpId}
                onChange={(e) => setSelectedDpId(e.target.value)}
                className="w-full px-3.5 py-2.5 border-2 border-indigo-200 rounded-2xl bg-indigo-50/40 font-black text-xs sm:text-sm text-slate-900 outline-none focus:border-indigo-600 cursor-pointer"
              >
                <option value="ALL">All DPs Combined ({dps.length})</option>
                {dps.map((dp) => (
                  <option key={dp.id} value={dp.id}>
                    {dp.name} {dp.code ? `(${dp.code})` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-5">
              <label className="block text-[10.5px] font-black uppercase tracking-wider text-slate-600 mb-1.5">
                Stream Filter
              </label>
              <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-slate-100 border border-slate-200">
                {(['ALL', 'LPG', 'NFI'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStreamFilter(st)}
                    className={`py-2 rounded-xl font-black text-xs transition cursor-pointer ${
                      streamFilter === st
                        ? st === 'LPG'
                          ? 'bg-indigo-600 text-white shadow-xs'
                          : st === 'NFI'
                          ? 'bg-emerald-600 text-white shadow-xs'
                          : 'bg-slate-900 text-white shadow-xs'
                        : 'text-slate-700 hover:bg-white'
                    }`}
                  >
                    {st === 'ALL' ? 'All' : st}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Row 3: Quick Range + Type Filter + Completed Toggle + LPG Target Setup */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-3 border-t border-slate-100 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-black text-slate-400 uppercase mr-1">
                Quick Range:
              </span>
              <button
                type="button"
                onClick={() => applyDatePreset('today')}
                className="px-2.5 py-1 rounded-xl bg-slate-100 hover:bg-indigo-100 text-slate-700 hover:text-indigo-900 font-bold transition cursor-pointer"
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => applyDatePreset('last7')}
                className="px-2.5 py-1 rounded-xl bg-slate-100 hover:bg-indigo-100 text-slate-700 hover:text-indigo-900 font-bold transition cursor-pointer"
              >
                Last 7 Days
              </button>
              <button
                type="button"
                onClick={() => applyDatePreset('this_month')}
                className="px-2.5 py-1 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-bold transition cursor-pointer"
              >
                This Month
              </button>
              <button
                type="button"
                onClick={() => applyDatePreset('last_month')}
                className="px-2.5 py-1 rounded-xl bg-slate-100 hover:bg-indigo-100 text-slate-700 hover:text-indigo-900 font-bold transition cursor-pointer"
              >
                Last Month
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                className="px-2.5 py-1.5 rounded-xl border border-slate-300 bg-white font-bold text-xs text-slate-800 cursor-pointer"
              >
                <option value="ALL">All Manifest Types</option>
                {availableTypeNames.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>

              <label className="flex items-center gap-1.5 font-bold text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={includeInactive}
                  onChange={(e) => setIncludeInactive(e.target.checked)}
                />
                Include Completed / Inactive
              </label>

              <Link
                href="/distribution/lpg-target-setup"
                className="text-[11px] font-bold px-2.5 py-1.5 rounded-xl bg-amber-50 text-amber-900 border border-amber-200 hover:bg-amber-100"
              >
                ⛽ LPG Monthly Target Setup
              </Link>
            </div>
          </div>
        </div>

        {/* 3-TAB WORKSPACE NAVIGATION */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-300 pb-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('overview')}
              className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-extrabold transition cursor-pointer ${
                activeTab === 'overview'
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
            >
              1. Manifest Type-Wise Progress ({tab1ItemCount})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('drilldown')}
              className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-extrabold transition cursor-pointer ${
                activeTab === 'drilldown'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
            >
              2. Manifest-Wise Scoreboard ({filteredManifests.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-extrabold transition cursor-pointer ${
                activeTab === 'settings'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
            >
              3. Global Dashboard Settings
            </button>

            {(totalVerifiedAlertManifests > 0 || verifiedOnly) && activeTab !== 'settings' && (
              <button
                type="button"
                onClick={() => setVerifiedOnly((v) => !v)}
                className={`px-3 py-2 rounded-xl text-xs font-black border transition cursor-pointer ${
                  verifiedOnly
                    ? 'bg-amber-500 text-white border-amber-600 shadow-sm'
                    : 'bg-amber-50 text-amber-900 border-amber-300 hover:bg-amber-100'
                }`}
              >
                ⚠ Verified Alerts ({totalVerifiedAlertManifests})
              </button>
            )}
          </div>

          {activeTab !== 'settings' && (
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Search manifest, DP, product..."
              className="w-full sm:w-64 px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-900 outline-none focus:border-indigo-500"
            />
          )}
        </div>

        {/* TAB 1: MANIFEST TYPE-WISE COMBINED + SEPARATE GENERAL NFI CARDS */}
        {activeTab === 'overview' && (
          <div className="space-y-5">
            {loading ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center text-sm font-bold text-slate-500">
                Calculating live GDT &amp; distribution progress...
              </div>
            ) : combinedTypeProgressList.length === 0 && generalNfiManifests.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center space-y-2">
                <p className="text-base font-black text-slate-700">
                  No manifests found for the selected date range and filters
                </p>
                <p className="text-xs text-slate-500">
                  Adjust the From/To dates or enable &ldquo;Include Completed / Inactive&rdquo;
                  above.
                </p>
              </div>
            ) : (
              <>
                {combinedTypeProgressList.map((typeItem) => {
                  const isExpanded = Boolean(expandedTypes[typeItem.type_name]);
                  const isLpgType = typeItem.stream_label === 'LPG';
                  const hasVerAlert = typeItem.verified_alert_manifests > 0;

                  return (
                    <div
                      key={typeItem.type_name}
                      className={`bg-white rounded-2xl border-2 overflow-hidden shadow-sm transition ${
                        hasVerAlert
                          ? 'border-amber-300'
                          : isLpgType
                          ? 'border-indigo-200'
                          : 'border-emerald-200'
                      }`}
                    >
                      <div
                        className={`px-4 sm:px-5 py-3.5 border-b flex flex-wrap items-center justify-between gap-2.5 ${
                          isLpgType
                            ? 'bg-gradient-to-r from-indigo-50 via-white to-sky-50 border-indigo-100'
                            : 'bg-gradient-to-r from-emerald-50 via-white to-teal-50 border-emerald-100'
                        }`}
                      >
                        <div className="flex flex-wrap items-center gap-2 min-w-0">
                          <span
                            className={`text-[10px] font-black px-2.5 py-0.5 rounded-full text-white uppercase ${
                              isLpgType
                                ? 'bg-indigo-600'
                                : typeItem.stream_label === 'LPG & NFI'
                                ? 'bg-gradient-to-r from-indigo-600 to-emerald-600'
                                : 'bg-emerald-600'
                            }`}
                          >
                            {typeItem.stream_label}
                          </span>
                          <h3 className="text-base sm:text-lg font-black text-slate-900">
                            {typeItem.type_name}
                          </h3>
                          <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-white border border-slate-200 text-slate-700">
                            {typeItem.dp_count} DP{typeItem.dp_count === 1 ? '' : 's'} •{' '}
                            {typeItem.manifest_count} Manifest
                            {typeItem.manifest_count === 1 ? '' : 's'}
                          </span>
                          {typeItem.rule && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 border border-slate-200">
                              {typeItem.rule.target_source === 'lpg_monthly_db'
                                ? '⛽ Monthly Donor Target'
                                : '📋 GDT Target'}{' '}
                              • {getRuleShortLabel(typeItem.rule)}
                            </span>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            setTypeFilter(typeItem.type_name);
                            setCollapsedDrilldownTypes({});
                            setActiveTab('drilldown');
                          }}
                          className="text-[11px] font-bold px-3 py-1 rounded-lg bg-white border border-slate-200 text-indigo-700 hover:bg-indigo-50 transition cursor-pointer"
                        >
                          View Manifests →
                        </button>
                      </div>

                      <div className="p-4 space-y-3.5">
                        <TwoColumnProgressGrid
                          dateRangeLabel={dateRangeLabel}
                          gdtLastUpdated={typeItem.latest_gdt_synced_at}
                          gdtTarget={typeItem.gdt_target}
                          gdtDelivered={typeItem.gdt_delivered}
                          gdtPendingDelivery={typeItem.gdt_pending_delivery}
                          gdtLitigation={typeItem.gdt_litigation}
                          gdtVerified={typeItem.gdt_verified}
                          gdtTotalPending={typeItem.gdt_total_pending}
                          gdtProgressPct={typeItem.gdt_progress_pct}
                          hasVerifiedAlert={hasVerAlert}
                          verifiedAlertCount={typeItem.verified_alert_manifests}
                          rangeTarget={typeItem.range_target}
                          priorReduced={typeItem.prior_reduced}
                          distributedInRange={typeItem.distributed_in_range}
                          remainingInRange={typeItem.remaining_in_range}
                          distProgressPct={typeItem.dist_progress_pct}
                          onVerifiedAlertClick={() => {
                            setTypeFilter(typeItem.type_name);
                            setVerifiedOnly(true);
                            setCollapsedDrilldownTypes({});
                            setActiveTab('drilldown');
                          }}
                        />

                        <div className="pt-1 flex items-center justify-between">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedTypes((prev) => ({
                                ...prev,
                                [typeItem.type_name]: !prev[typeItem.type_name],
                              }))
                            }
                            className="text-xs font-extrabold text-indigo-700 hover:text-indigo-900 inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <span>
                              {isExpanded
                                ? '▲ Hide DP Breakdown'
                                : `▼ View DP-Wise Breakdown (${typeItem.dp_breakdown.length} DP${
                                    typeItem.dp_breakdown.length === 1 ? '' : 's'
                                  })`}
                            </span>
                          </button>
                        </div>

                        {isExpanded && (
                          <div className="border border-slate-200 rounded-xl overflow-x-auto bg-slate-50/40">
                            <table className="w-full text-xs text-left border-collapse">
                              <thead className="bg-slate-100 text-[10px] font-black text-slate-600 uppercase border-b border-slate-200">
                                <tr>
                                  <th className="px-3 py-2">Distribution Point</th>
                                  <th className="px-2.5 py-2 text-right bg-sky-50/70">
                                    GDT Target
                                  </th>
                                  <th className="px-2.5 py-2 text-right bg-sky-50/70">
                                    GDT Deliv.
                                  </th>
                                  <th className="px-2.5 py-2 text-right bg-sky-50/70">
                                    GDT Pending (P/L/V)
                                  </th>
                                  <th className="px-2.5 py-2 text-right bg-emerald-50/70">
                                    Target
                                  </th>
                                  <th className="px-2.5 py-2 text-right bg-emerald-50/70">
                                    Distribution
                                  </th>
                                  <th className="px-2.5 py-2 text-right bg-emerald-50/70">
                                    Remaining
                                  </th>
                                  <th className="px-3 py-2 text-right w-32 bg-emerald-50/70">
                                    Progress
                                  </th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-200/70 bg-white">
                                {typeItem.dp_breakdown.map((dpRow) => (
                                  <tr key={dpRow.dp_id} className="hover:bg-slate-50">
                                    <td className="px-3 py-2 font-bold text-slate-900">
                                      {dpRow.dp_name}
                                      {dpRow.gdt_verified > 0 && (
                                        <span className="ml-1.5 text-[9px] font-black px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300">
                                          ⚠ {dpRow.gdt_verified} Ver
                                        </span>
                                      )}
                                    </td>
                                    <td className="px-2.5 py-2 text-right font-semibold tabular-nums bg-sky-50/20">
                                      {dpRow.gdt_target.toLocaleString()}
                                    </td>
                                    <td className="px-2.5 py-2 text-right font-bold text-emerald-700 tabular-nums bg-sky-50/20">
                                      {dpRow.gdt_delivered.toLocaleString()}
                                    </td>
                                    <td className="px-2.5 py-2 text-right tabular-nums bg-sky-50/20">
                                      <span className="font-bold text-sky-800 block leading-tight">
                                        {dpRow.gdt_total_pending.toLocaleString()}
                                      </span>
                                      <span className="text-[9px] text-slate-500">
                                        {dpRow.gdt_pending_delivery}/{dpRow.gdt_litigation}/
                                        {dpRow.gdt_verified}
                                      </span>
                                    </td>
                                    <td className="px-2.5 py-2 text-right font-bold text-indigo-800 tabular-nums bg-emerald-50/20">
                                      {dpRow.range_target.toLocaleString()}
                                    </td>
                                    <td className="px-2.5 py-2 text-right font-black text-emerald-800 tabular-nums bg-emerald-50/20">
                                      {dpRow.distributed_in_range.toLocaleString()}
                                    </td>
                                    <td className="px-2.5 py-2 text-right font-bold text-violet-800 tabular-nums bg-emerald-50/20">
                                      {dpRow.remaining_in_range.toLocaleString()}
                                    </td>
                                    <td className="px-3 py-2 text-right bg-emerald-50/20">
                                      <div className="flex items-center justify-end gap-2">
                                        <div className="w-16 h-2 rounded-full bg-slate-200 overflow-hidden">
                                          <div
                                            className="h-full bg-emerald-500"
                                            style={{ width: `${dpRow.dist_progress_pct}%` }}
                                          />
                                        </div>
                                        <span className="font-black text-slate-900 tabular-nums w-10 text-right">
                                          {dpRow.dist_progress_pct}%
                                        </span>
                                      </div>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}

                {generalNfiManifests.length > 0 && (
                  <div className="space-y-3 pt-2">
                    <div className="bg-gradient-to-r from-emerald-700 via-teal-700 to-emerald-800 text-white px-4 py-3 rounded-2xl flex flex-wrap items-center justify-between gap-2 shadow-sm">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full bg-white text-emerald-900">
                          General NFI
                        </span>
                        <h3 className="text-sm sm:text-base font-black tracking-wide">
                          General NFI — Individual Manifest Progress ({generalNfiManifests.length})
                        </h3>
                      </div>
                      <span className="text-[11px] font-semibold text-emerald-100">
                        Displayed separately per manifest for distinct NFI items &amp; targets
                      </span>
                    </div>

                    <div className="space-y-3.5">
                      {generalNfiManifests.map((m) => renderManifestProgressCard(m))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* TAB 2: MANIFEST-WISE SCOREBOARD (GROUPED BY TYPE WITH DARK BAR) */}
        {activeTab === 'drilldown' && (
          <div className="space-y-4">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm px-4 py-3.5 flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-black uppercase tracking-wide text-slate-900">
                  Manifest-Wise Scoreboard ({filteredManifests.length})
                </h2>
                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
                  {drilldownTypeGroups.length} Manifest Type
                  {drilldownTypeGroups.length === 1 ? '' : 's'}
                </span>
                {typeFilter !== 'ALL' && (
                  <button
                    type="button"
                    onClick={() => setTypeFilter('ALL')}
                    className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-indigo-600 text-white cursor-pointer"
                  >
                    Type: {typeFilter} ✕
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-1.5 text-xs font-bold text-amber-900 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={verifiedOnly}
                    onChange={(e) => setVerifiedOnly(e.target.checked)}
                  />
                  Show Verified Alerts Only ({totalVerifiedAlertManifests})
                </label>

                {drilldownTypeGroups.length > 0 && (
                  <button
                    type="button"
                    onClick={toggleAllDrilldownGroups}
                    className="text-xs font-extrabold px-3 py-1.5 rounded-lg bg-slate-900 text-white hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    {allDrilldownCollapsed ? '▼ Expand All Types' : '▲ Collapse All Types'}
                  </button>
                )}
              </div>
            </div>

            {loading ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-xs font-bold text-slate-500">
                Loading manifest scoreboard...
              </div>
            ) : drilldownTypeGroups.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm font-bold text-slate-500">
                No manifests match the current filters.
              </div>
            ) : (
              <div className="space-y-4">
                {drilldownTypeGroups.map((group) => {
                  const isCollapsed = Boolean(collapsedDrilldownTypes[group.type_name]);
                  const isLpgGroup = group.stream_label === 'LPG';
                  const isNfiGroup = group.stream_label === 'NFI';

                  return (
                    <div
                      key={group.type_name}
                      className="rounded-2xl overflow-hidden shadow-md border border-slate-200 bg-white"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setCollapsedDrilldownTypes((prev) => ({
                            ...prev,
                            [group.type_name]: !prev[group.type_name],
                          }))
                        }
                        className={`w-full px-4 sm:px-5 py-3.5 text-white flex flex-wrap items-center justify-between gap-3 text-left transition cursor-pointer ${
                          isLpgGroup
                            ? 'bg-gradient-to-r from-slate-950 via-indigo-950 to-indigo-800 hover:brightness-110'
                            : isNfiGroup
                            ? 'bg-gradient-to-r from-slate-950 via-emerald-950 to-teal-800 hover:brightness-110'
                            : 'bg-gradient-to-r from-slate-950 via-slate-900 to-indigo-900 hover:brightness-110'
                        }`}
                      >
                        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                          <span
                            className={`text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full tracking-wider shrink-0 ${
                              isLpgGroup
                                ? 'bg-indigo-500 text-white'
                                : isNfiGroup
                                ? 'bg-emerald-500 text-white'
                                : 'bg-gradient-to-r from-indigo-500 to-emerald-500 text-white'
                            }`}
                          >
                            {group.stream_label}
                          </span>
                          <span className="text-sm sm:text-base font-black tracking-tight text-white truncate">
                            {group.type_name}
                          </span>
                          <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-md bg-white/15 text-slate-100 border border-white/15">
                            {group.manifest_count} Manifest{group.manifest_count === 1 ? '' : 's'}
                          </span>
                          <span className="hidden sm:inline-block text-[11px] font-semibold px-2 py-0.5 rounded-md bg-white/10 text-slate-200">
                            {group.dp_count} DP{group.dp_count === 1 ? '' : 's'}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <span className="text-[11px] font-mono font-bold px-2.5 py-1 rounded-lg bg-black/35 text-sky-300 border border-white/10">
                            GDT: {group.gdt_progress_pct}%
                          </span>
                          <span className="text-[11px] font-mono font-bold px-2.5 py-1 rounded-lg bg-black/35 text-emerald-300 border border-white/10">
                            Dist: {group.dist_progress_pct}%
                          </span>
                          {group.verified_alert_manifests > 0 && (
                            <span className="text-[11px] font-black px-2.5 py-1 rounded-lg bg-amber-400 text-slate-950">
                              ⚠ {group.gdt_verified} Ver
                            </span>
                          )}
                          <span className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1 rounded-lg bg-white/15 border border-white/20 text-white">
                            <span>{isCollapsed ? 'Expand' : 'Fold'}</span>
                            <svg
                              className={`w-3.5 h-3.5 transition-transform duration-200 ${
                                isCollapsed ? '' : 'rotate-180'
                              }`}
                              fill="none"
                              stroke="currentColor"
                              viewBox="0 0 24 24"
                            >
                              <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth={2.5}
                                d="M19 9l-7 7-7-7"
                              />
                            </svg>
                          </span>
                        </div>
                      </button>

                      {!isCollapsed && (
                        <div className="p-3 sm:p-4 space-y-3.5 bg-slate-50/70">
                          {group.rows.map((m) => renderManifestProgressCard(m))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: GLOBAL DASHBOARD SETTINGS */}
        {activeTab === 'settings' && (
          <DashboardSettingsTab
            settings={settings}
            effectiveTypeRules={effectiveTypeRules}
            manifestTypes={manifestTypes}
            products={products}
            manifests={manifests}
            currentUserName={authUserName}
            onSaved={async () => {
              await fetchDashboard();
            }}
          />
        )}
      </div>
    </div>
  );
}