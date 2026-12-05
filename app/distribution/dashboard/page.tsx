'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  StyledExcelColumn,
  StyledExcelSheetConfig,
  colIndexToLetter,
  exportStyledExcelWorkbook,
} from '@/lib/styledExcel';
import InteractiveDateCalendar, {
  formatShortPrettyDate,
  getOffsetDateGmt6,
  getTodayGmt6,
} from '../components/InteractiveDateCalendar';
import {
  DailyDistributionReportTab,
  DailyReportEntry,
  ManifestProductReportTab,
  buildDailyReportMatrix,
  buildManifestProductMatrices,
  formatCompactColDate,
} from './components/DailyReportMatrixTabs';

const supabaseClient = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || '',
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || ''
);

interface CountingRuleConfig {
  target_source: 'gdt_manifest' | 'lpg_monthly_db';
  carry_over_mode: 'reduce_prior' | 'monthly_reset' | 'none';
  counting_method: 'single_product' | 'anchor_product' | 'manifest_total_hh' | 'sum_all_products';
  metric: 'qty' | 'hh';
  anchor_product_id?: string | null;
  selected_product_ids?: string[];
  fallback_method?: 'max_hh' | 'first_product_qty' | 'sum_hh' | 'none';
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
  gdt_target: number;
  gdt_delivered: number;
  gdt_pending_delivery: number;
  gdt_litigation: number;
  gdt_verified: number;
  gdt_total_pending: number;
  gdt_progress_pct: number;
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
  gdt_total_pending: number;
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

function parseAssignedDpIds(rawIds: any): string[] {
  let dpIds: string[] = [];
  if (typeof rawIds === 'string') {
    try {
      const parsed = JSON.parse(rawIds);
      if (Array.isArray(parsed)) dpIds = parsed;
      else if (parsed) dpIds = [String(parsed)];
    } catch {
      dpIds = rawIds.includes(',') ? rawIds.split(',') : [rawIds];
    }
  } else if (Array.isArray(rawIds)) {
    dpIds = rawIds;
  } else if (rawIds && typeof rawIds === 'object') {
    dpIds = Object.values(rawIds);
  }
  return Array.from(new Set(dpIds.map((id) => String(id).trim()).filter(Boolean)));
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
  const gdt_total_pending = rows.reduce((s, r) => s + r.gdt_total_pending, 0);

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
    gdt_total_pending,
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

function isGeneralNfiType(typeName: string): boolean {
  const low = String(typeName || '').trim().toLowerCase();
  return low === 'general nfi' || low.includes('general nfi');
}

interface UserTwoColumnProgressProps {
  dateRangeLabel: string;
  gdtLastUpdated: string | null;
  gdtTarget: number;
  gdtDelivered: number;
  gdtTotalPending: number;
  gdtProgressPct: number;
  rangeTarget: number;
  priorReduced: number;
  distributedInRange: number;
  remainingInRange: number;
  distProgressPct: number;
  isSharedSecondary?: boolean;
}

function UserTwoColumnProgressGrid({
  dateRangeLabel,
  gdtLastUpdated,
  gdtTarget,
  gdtDelivered,
  gdtTotalPending,
  gdtProgressPct,
  rangeTarget,
  priorReduced,
  distributedInRange,
  remainingInRange,
  distProgressPct,
  isSharedSecondary = false,
}: UserTwoColumnProgressProps) {
  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-3.5">
      {/* COLUMN 1 (50%): GDT PROGRESS (No Verified Alert) */}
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

        <div className="grid grid-cols-3 gap-2.5 text-xs">
          <div className="p-2.5 rounded-xl bg-white/95 border border-sky-200/80 shadow-2xs">
            <span className="block text-[9.5px] font-extrabold uppercase text-slate-500 truncate">
              GDT Target
            </span>
            <span className="text-base sm:text-lg font-black text-slate-900 tabular-nums mt-0.5 block leading-tight">
              {gdtTarget.toLocaleString()}
            </span>
          </div>

          <div className="p-2.5 rounded-xl bg-white/95 border border-emerald-200 shadow-2xs">
            <span className="block text-[9.5px] font-extrabold uppercase text-emerald-700 truncate">
              GDT Delivered
            </span>
            <span className="text-base sm:text-lg font-black text-emerald-800 tabular-nums mt-0.5 block leading-tight">
              {gdtDelivered.toLocaleString()}
            </span>
          </div>

          <div className="p-2.5 rounded-xl bg-white/95 border border-sky-200 shadow-2xs">
            <span className="block text-[9.5px] font-extrabold uppercase text-sky-700 truncate">
              GDT Pending
            </span>
            <span className="text-base sm:text-lg font-black text-sky-950 tabular-nums mt-0.5 block leading-tight">
              {gdtTotalPending.toLocaleString()}
            </span>
          </div>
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

export default function UserDistributionDashboardPage() {
  // User Identity & Strict Assigned DP Scope
  const [authUserName, setAuthUserName] = useState<string>('User');
  const [scopeReady, setScopeReady] = useState<boolean>(false);
  const [dpScopeParam, setDpScopeParam] = useState<string>('NONE-NO-ACCESS');
  const [noDpAssigned, setNoDpAssigned] = useState<boolean>(false);

  const [todayDhaka, setTodayDhaka] = useState<string>('');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [includeInactive, setIncludeInactive] = useState<boolean>(false);

  // 4 User Tabs (Default = Tab 1: Daily Distribution Report)
  const [activeTab, setActiveTab] = useState<
    'daily_report' | 'overview' | 'drilldown' | 'manifest_products'
  >('daily_report');

  const [loading, setLoading] = useState<boolean>(true);
  const [exportingExcel, setExportingExcel] = useState<boolean>(false);
  const [errorText, setErrorText] = useState<string>('');

  // API Data
  const [effectiveTypeRules, setEffectiveTypeRules] = useState<Record<string, CountingRuleConfig>>(
    {}
  );
  const [manifests, setManifests] = useState<ManifestDashboardRow[]>([]);
  const [dailyReportEntries, setDailyReportEntries] = useState<DailyReportEntry[]>([]);
  const [dps, setDps] = useState<DpLite[]>([]);
  const [manifestTypes, setManifestTypes] = useState<ManifestTypeLite[]>([]);

  // Interactive Filters & Folding States
  const [selectedDpId, setSelectedDpId] = useState<string>('');
  const [streamFilter, setStreamFilter] = useState<'ALL' | 'LPG' | 'NFI'>('ALL');
  const [typeFilter, setTypeFilter] = useState<string>('ALL');
  const [searchText, setSearchText] = useState<string>('');
  const [expandedTypes, setExpandedTypes] = useState<Record<string, boolean>>({});
  const [collapsedDrilldownTypes, setCollapsedDrilldownTypes] = useState<Record<string, boolean>>(
    {}
  );

  // Matrix Options shared by Tab 1 & Tab 4
  const [reportMetric, setReportMetric] = useState<'qty' | 'hh'>('qty');
  const [showZeroDates, setShowZeroDates] = useState<boolean>(false);

  // Step 1: Init GMT+6 current month & resolve assigned_dp_ids
  useEffect(() => {
    const today = getTodayGmt6();
    const mBounds = getMonthBoundsGmt6(today);
    setTodayDhaka(today);
    setStartDate(mBounds.start);
    setEndDate(mBounds.end);

    const resolveUserScope = async () => {
      try {
        const {
          data: { user },
        } = await supabaseClient.auth.getUser();
        const sessionStr =
          typeof window !== 'undefined' ? localStorage.getItem('user_session') : null;
        const sessionUser = sessionStr ? JSON.parse(sessionStr) : null;

        let profile: any = null;
        if (user) {
          const { data } = await supabaseClient
            .from('profiles')
            .select('*')
            .eq('id', user.id)
            .maybeSingle();
          profile = data;
        }

        const resolvedName =
          profile?.full_name ||
          profile?.name ||
          sessionUser?.full_name ||
          sessionUser?.name ||
          user?.user_metadata?.full_name ||
          user?.user_metadata?.name ||
          (user?.email ? user.email.split('@')[0] : sessionUser?.email?.split('@')[0]) ||
          'User';
        setAuthUserName(String(resolvedName).trim());

        const roleStr = String(profile?.role || sessionUser?.role || '').toUpperCase();
        const isSuperAdmin =
          roleStr === 'SUPER ADMIN' || roleStr === 'ADMIN' || roleStr.includes('WEB ADMIN');

        if (isSuperAdmin) {
          setDpScopeParam('');
          setNoDpAssigned(false);
        } else {
          const cleanDpIds = parseAssignedDpIds(
            profile?.assigned_dp_ids ?? sessionUser?.assigned_dp_ids ?? []
          );
          if (cleanDpIds.length > 0) {
            setDpScopeParam(cleanDpIds.join(','));
            setNoDpAssigned(false);
          } else {
            setDpScopeParam('NONE-NO-ACCESS');
            setNoDpAssigned(true);
          }
        }
      } catch (err) {
        console.error('Error resolving user assigned DPs:', err);
        setDpScopeParam('NONE-NO-ACCESS');
        setNoDpAssigned(true);
      } finally {
        setScopeReady(true);
      }
    };

    resolveUserScope();
  }, []);

  const fetchDashboard = async (
    sOverride?: string,
    eOverride?: string,
    incOverride?: boolean
  ) => {
    const s = sOverride || startDate;
    const e = eOverride || endDate;
    const inc = incOverride !== undefined ? incOverride : includeInactive;
    if (!s || !e || !scopeReady) return;

    setLoading(true);
    setErrorText('');
    try {
      const params = new URLSearchParams({
        startDate: s,
        endDate: e,
        includeInactive: String(inc),
      });
      if (dpScopeParam) params.set('dpIds', dpScopeParam);

      const res = await fetch(`/api/dp/dashboard?${params.toString()}`, { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load dashboard data');

      const allowedDps: DpLite[] = data.distribution_points || [];
      if (data.today_dhaka) setTodayDhaka(data.today_dhaka);
      setEffectiveTypeRules(data.effective_type_rules || {});
      setManifests(data.manifests || []);
      setDailyReportEntries(data.daily_report_entries || []);
      setDps(allowedDps);
      setManifestTypes(data.manifest_types || []);

      setSelectedDpId((prev) => {
        if (allowedDps.length === 0) return '';
        if (allowedDps.length === 1) return allowedDps[0].id;
        if (prev === 'ALL') return 'ALL';
        if (prev && allowedDps.some((d) => d.id === prev)) return prev;
        return allowedDps[0].id;
      });
    } catch (err: any) {
      setErrorText(err?.message || 'Could not load dashboard metrics.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!scopeReady || !startDate || !endDate) return;
    fetchDashboard(startDate, endDate, includeInactive);
  }, [scopeReady, dpScopeParam, startDate, endDate, includeInactive]);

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

  // Filtered Manifests (for Tab 2 & Tab 3)
  const filteredManifests = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return manifests.filter((m) => {
      if (!includeInactive && !m.active_in_range && m.distributed_in_range <= 0) return false;
      if (selectedDpId && selectedDpId !== 'ALL' && m.dp_id !== selectedDpId) return false;
      if (streamFilter !== 'ALL' && m.stream !== streamFilter) return false;
      if (typeFilter !== 'ALL' && m.type_name !== typeFilter) return false;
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
  }, [manifests, includeInactive, selectedDpId, streamFilter, typeFilter, searchText]);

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
        return { type_name, stream_label, rows, ...stats };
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

  // Tab 1 Matrix (Product Catalog sequence)
  const dailyReportMatrix = useMemo(
    () =>
      buildDailyReportMatrix({
        entries: dailyReportEntries,
        selectedDpId,
        streamFilter,
        searchText,
        reportMetric,
        showZeroDates,
        startDate,
        endDate,
      }),
    [
      dailyReportEntries,
      selectedDpId,
      streamFilter,
      searchText,
      reportMetric,
      showZeroDates,
      startDate,
      endDate,
    ]
  );

  // Tab 4 Manifest-Wise Product Matrices (Product Catalog sequence per Manifest)
  const manifestProductGroups = useMemo(
    () =>
      buildManifestProductMatrices({
        entries: dailyReportEntries,
        manifests,
        selectedDpId,
        streamFilter,
        typeFilter,
        searchText,
        reportMetric,
        showZeroDates,
        startDate,
        endDate,
      }),
    [
      dailyReportEntries,
      manifests,
      selectedDpId,
      streamFilter,
      typeFilter,
      searchText,
      reportMetric,
      showZeroDates,
      startDate,
      endDate,
    ]
  );

  const tab2ItemCount = combinedTypeProgressList.length + generalNfiManifests.length;

  const availableTypeNames = useMemo(() => {
    const set = new Set<string>();
    manifests.forEach((m) => set.add(m.type_name));
    return Array.from(set);
  }, [manifests]);

  const selectedDpLabel =
    !selectedDpId || selectedDpId === 'ALL'
      ? `All Assigned DPs (${dps.length})`
      : dps.find((d) => d.id === selectedDpId)?.name || 'Assigned DP';

  const canExportCurrentTab =
    activeTab === 'daily_report'
      ? dailyReportMatrix.rows.length > 0
      : activeTab === 'manifest_products'
      ? manifestProductGroups.length > 0
      : filteredManifests.length > 0;

  // =========================================================================
  // STYLED EXCEL EXPORT (ALL 4 TABS — STRICTLY VISIBLE DATA IN DATE RANGE)
  // =========================================================================
  const handleExportExcel = async () => {
    if (!canExportCurrentTab) return;
    setExportingExcel(true);
    try {
      const filterSubtitle = `Date Range: ${dateRangeLabel}  |  DP: ${selectedDpLabel}  |  Stream: ${streamFilter}  |  Generated (GMT+6): ${getGmt6NowDisplay()}`;
      const sheets: StyledExcelSheetConfig[] = [];

      if (activeTab === 'daily_report') {
        const dCols: StyledExcelColumn[] = [
          { key: 'sl', header: 'SL', width: 7, align: 'center' },
          { key: 'product_name', header: 'Product Name', width: 34, align: 'left' },
          { key: 'product_code', header: 'Product Code', width: 16, align: 'center' },
          ...dailyReportMatrix.dates.map((iso) => ({
            key: `d_${iso}`,
            header: formatCompactColDate(iso),
            width: 12,
            align: 'right' as const,
            numFmt: '#,##0',
          })),
          {
            key: 'total',
            header: `Total (${reportMetric === 'hh' ? 'HH' : 'Qty'})`,
            width: 14,
            align: 'right',
            numFmt: '#,##0',
          },
          { key: 'manifests', header: 'Reference Manifest Names', width: 48, align: 'left' },
        ];

        const firstDataRow = 5;
        const firstDateLtr = colIndexToLetter(4);
        const lastDateLtr = colIndexToLetter(3 + dailyReportMatrix.dates.length);
        const totalLtr = colIndexToLetter(3 + dailyReportMatrix.dates.length + 1);

        const dRows = dailyReportMatrix.rows.map((r, idx) => {
          const rNum = firstDataRow + idx;
          const obj: Record<string, any> = {
            sl: r.sl,
            product_name: r.product_name,
            product_code: r.product_code,
          };
          for (const iso of dailyReportMatrix.dates) {
            obj[`d_${iso}`] = r.byDate[iso] || 0;
          }
          obj.total =
            dailyReportMatrix.dates.length > 0
              ? { formula: `SUM(${firstDateLtr}${rNum}:${lastDateLtr}${rNum})`, result: r.total }
              : r.total;
          obj.manifests = r.reference_manifests;
          return obj;
        });

        const lastDRow = firstDataRow + dRows.length - 1;
        const totalsRow: Record<string, any> = {
          sl: '',
          product_name: 'GRAND TOTAL',
          product_code: `${dRows.length} Product(s)`,
        };
        dailyReportMatrix.dates.forEach((iso, idx) => {
          const ltr = colIndexToLetter(4 + idx);
          totalsRow[`d_${iso}`] = { formula: `SUM(${ltr}${firstDataRow}:${ltr}${lastDRow})` };
        });
        totalsRow.total = { formula: `SUM(${totalLtr}${firstDataRow}:${totalLtr}${lastDRow})` };
        totalsRow.manifests = '';

        sheets.push({
          sheetName: 'Daily Distribution Report',
          title: `Daily Distribution Report — ${selectedDpLabel} (${dateRangeLabel})`,
          subtitle: `${filterSubtitle}  |  Metric: ${
            reportMetric === 'hh' ? 'Total HH' : 'Distributed Quantity'
          }`,
          columns: dCols,
          rows: dRows,
          totalsRow,
        });
      } else if (activeTab === 'manifest_products') {
        const unionDates = Array.from(
          new Set(manifestProductGroups.flatMap((g) => g.dates))
        ).sort((a, b) => a.localeCompare(b));

        const mpCols: StyledExcelColumn[] = [
          { key: 'manifest_title', header: 'Manifest Name', width: 34, align: 'left' },
          { key: 'dp_name', header: 'Distribution Point', width: 24, align: 'left' },
          { key: 'sl', header: 'SL', width: 6, align: 'center' },
          { key: 'product_name', header: 'Product Name', width: 30, align: 'left' },
          { key: 'product_code', header: 'Product Code', width: 14, align: 'center' },
          ...unionDates.map((iso) => ({
            key: `d_${iso}`,
            header: formatCompactColDate(iso),
            width: 11,
            align: 'right' as const,
            numFmt: '#,##0',
          })),
          {
            key: 'total',
            header: `Total (${reportMetric === 'hh' ? 'HH' : 'Qty'})`,
            width: 14,
            align: 'right',
            numFmt: '#,##0',
          },
          { key: 'achievement', header: 'Target Achievement', width: 24, align: 'center' },
        ];

        const firstDataRow = 5;
        const firstDateLtr = colIndexToLetter(6);
        const lastDateLtr = colIndexToLetter(5 + unionDates.length);
        const totalLtr = colIndexToLetter(5 + unionDates.length + 1);

        const mpRows: Record<string, any>[] = [];
        manifestProductGroups.forEach((grp) => {
          const achText = grp.is_shared_secondary
            ? `Shared • Dist: ${grp.distributed_in_range.toLocaleString()}`
            : `${grp.distributed_in_range.toLocaleString()} / ${grp.range_target.toLocaleString()} (${grp.dist_progress_pct}%)`;

          grp.rows.forEach((r) => {
            const rNum = firstDataRow + mpRows.length;
            const obj: Record<string, any> = {
              manifest_title: grp.manifest_title,
              dp_name: grp.dp_name,
              sl: r.sl,
              product_name: r.product_name,
              product_code: r.product_code,
            };
            for (const iso of unionDates) {
              obj[`d_${iso}`] = r.byDate[iso] || 0;
            }
            obj.total =
              unionDates.length > 0
                ? { formula: `SUM(${firstDateLtr}${rNum}:${lastDateLtr}${rNum})`, result: r.total }
                : r.total;
            obj.achievement = achText;
            mpRows.push(obj);
          });
        });

        const lastMpRow = firstDataRow + mpRows.length - 1;
        const totalsRow: Record<string, any> = {
          manifest_title: 'GRAND TOTAL',
          dp_name: `${manifestProductGroups.length} Manifest(s)`,
          sl: '',
          product_name: `${mpRows.length} Product Row(s)`,
          product_code: '',
        };
        unionDates.forEach((iso, idx) => {
          const ltr = colIndexToLetter(6 + idx);
          totalsRow[`d_${iso}`] = { formula: `SUM(${ltr}${firstDataRow}:${ltr}${lastMpRow})` };
        });
        totalsRow.total = { formula: `SUM(${totalLtr}${firstDataRow}:${totalLtr}${lastMpRow})` };
        totalsRow.achievement = '';

        sheets.push({
          sheetName: 'Manifest Product Report',
          title: `Manifest-Wise Product Distribution Report — ${selectedDpLabel} (${dateRangeLabel})`,
          subtitle: `${filterSubtitle}  |  Metric: ${
            reportMetric === 'hh' ? 'Total HH' : 'Distributed Quantity'
          }`,
          columns: mpCols,
          rows: mpRows,
          totalsRow,
        });
      } else if (activeTab === 'overview') {
        const cols: StyledExcelColumn[] = [
          { key: 'category', header: 'Manifest Type / Individual NFI', width: 38, align: 'left', group: 'info' },
          { key: 'scope', header: 'Scope / DP', width: 24, align: 'left', group: 'info' },
          { key: 'stream', header: 'Stream', width: 11, align: 'center', group: 'info' },
          { key: 'gdt_updated', header: 'GDT Last Updated', width: 20, align: 'center', group: 'gdt' },
          { key: 'gdt_target', header: 'GDT Target', width: 13, align: 'right', numFmt: '#,##0', group: 'gdt' },
          { key: 'gdt_delivered', header: 'GDT Delivered', width: 14, align: 'right', numFmt: '#,##0', group: 'gdt' },
          { key: 'gdt_pending', header: 'GDT Pending', width: 13, align: 'right', numFmt: '#,##0', group: 'gdt' },
          { key: 'gdt_pct', header: 'GDT Progress', width: 15, align: 'right', numFmt: '0.0%', group: 'gdt', isProgressBar: true, progressColor: 'FF2563EB' },
          { key: 'target', header: 'Target', width: 13, align: 'right', numFmt: '#,##0', group: 'dist' },
          { key: 'prior', header: 'Prior Reduced', width: 13, align: 'right', numFmt: '#,##0', group: 'dist' },
          { key: 'distribution', header: 'Distribution', width: 14, align: 'right', numFmt: '#,##0', group: 'dist' },
          { key: 'remaining', header: 'Remaining', width: 13, align: 'right', numFmt: '#,##0', group: 'dist' },
          { key: 'dist_pct', header: 'Dist. Progress', width: 15, align: 'right', numFmt: '0.0%', group: 'dist', isProgressBar: true, progressColor: 'FF059669' },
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
            gdt_pct: { formula: `IF(E${rNum}>0,F${rNum}/E${rNum},0)`, result: t.gdt_progress_pct / 100 },
            target: t.range_target,
            prior: t.prior_reduced,
            distribution: t.distributed_in_range,
            remaining: { formula: `MAX(0,I${rNum}-K${rNum})`, result: t.remaining_in_range },
            dist_pct: { formula: `IF(I${rNum}>0,MIN(1,K${rNum}/I${rNum}),0)`, result: t.dist_progress_pct / 100 },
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
            gdt_pct: { formula: `IF(E${rNum}>0,F${rNum}/E${rNum},0)`, result: m.gdt_progress_pct / 100 },
            target: m.range_target,
            prior: m.prior_reduced,
            distribution: m.distributed_in_range,
            remaining: { formula: `MAX(0,I${rNum}-K${rNum})`, result: m.remaining_in_range },
            dist_pct: { formula: `IF(I${rNum}>0,MIN(1,K${rNum}/I${rNum}),0)`, result: m.dist_progress_pct / 100 },
          });
        });

        const lastRow = firstDataRow + rows.length - 1;
        const totRow = lastRow + 1;

        sheets.push({
          sheetName: 'Type & NFI Progress',
          title: `Distribution & GDT Progress Summary (${dateRangeLabel})`,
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
            gdt_pct: { formula: `IF(E${totRow}>0,F${totRow}/E${totRow},0)` },
            target: { formula: `SUM(I${firstDataRow}:I${lastRow})` },
            prior: { formula: `SUM(J${firstDataRow}:J${lastRow})` },
            distribution: { formula: `SUM(K${firstDataRow}:K${lastRow})` },
            remaining: { formula: `MAX(0,I${totRow}-K${totRow})` },
            dist_pct: { formula: `IF(I${totRow}>0,MIN(1,K${totRow}/I${totRow}),0)` },
          },
        });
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
          { key: 'gdt_pct', header: 'GDT Progress', width: 14, align: 'right', numFmt: '0.0%', group: 'gdt', isProgressBar: true, progressColor: 'FF2563EB' },
          { key: 'target', header: 'Target', width: 12, align: 'right', numFmt: '#,##0', group: 'dist' },
          { key: 'prior', header: 'Prior Reduced', width: 12, align: 'right', numFmt: '#,##0', group: 'dist' },
          { key: 'distribution', header: 'Distribution', width: 13, align: 'right', numFmt: '#,##0', group: 'dist' },
          { key: 'remaining', header: 'Remaining', width: 12, align: 'right', numFmt: '#,##0', group: 'dist' },
          { key: 'dist_pct', header: 'Dist. Progress', width: 14, align: 'right', numFmt: '0.0%', group: 'dist', isProgressBar: true, progressColor: 'FF059669' },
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
            gdt_pct: { formula: `IF(G${rNum}>0,H${rNum}/G${rNum},0)`, result: m.gdt_progress_pct / 100 },
            target: isShared ? 'Shared' : m.range_target,
            prior: m.prior_reduced,
            distribution: m.distributed_in_range,
            remaining: isShared
              ? 'Shared'
              : { formula: `MAX(0,K${rNum}-M${rNum})`, result: m.remaining_in_range },
            dist_pct: isShared
              ? 'Shared'
              : {
                  formula: `IF(AND(ISNUMBER(K${rNum}),K${rNum}>0),MIN(1,M${rNum}/K${rNum}),0)`,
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
            gdt_pct: { formula: `IF(G${totMRow}>0,H${totMRow}/G${totMRow},0)` },
            target: { formula: `SUM(K${firstDataRow}:K${lastMRow})` },
            prior: { formula: `SUM(L${firstDataRow}:L${lastMRow})` },
            distribution: { formula: `SUM(M${firstDataRow}:M${lastMRow})` },
            remaining: { formula: `MAX(0,K${totMRow}-M${totMRow})` },
            dist_pct: { formula: `IF(K${totMRow}>0,MIN(1,M${totMRow}/K${totMRow}),0)` },
          },
        });
      }

      const tabSlug =
        activeTab === 'daily_report'
          ? 'Daily_Report'
          : activeTab === 'manifest_products'
          ? 'Manifest_Products'
          : activeTab === 'overview'
          ? 'Type_Progress'
          : 'Manifest_Scoreboard';

      await exportStyledExcelWorkbook(
        `Distribution_Dashboard_${tabSlug}_${startDate}_to_${endDate}.xlsx`,
        sheets
      );
    } catch (err: any) {
      setErrorText(err?.message || 'Excel export failed.');
    } finally {
      setExportingExcel(false);
    }
  };

  // =========================================================================
  // PDF EXPORT (ALL 4 TABS — STRICTLY VISIBLE DATA IN DATE RANGE)
  // =========================================================================
  const handleExportPDF = () => {
    if (!canExportCurrentTab) return;

    const doc = new jsPDF('landscape');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(15, 23, 42);
    doc.text(
      activeTab === 'daily_report'
        ? `Daily Distribution Report (${reportMetric === 'hh' ? 'Total HH' : 'Distributed Qty'})`
        : activeTab === 'manifest_products'
        ? `Manifest-Wise Product Distribution Report (${reportMetric === 'hh' ? 'Total HH' : 'Qty'})`
        : activeTab === 'overview'
        ? 'Distribution & GDT Progress Summary'
        : 'Manifest-Wise GDT & Distribution Scoreboard',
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

    if (activeTab === 'daily_report') {
      const headRow = [
        'SL',
        'Product Name',
        'Code',
        ...dailyReportMatrix.dates.map(formatCompactColDate),
        'Total',
        'Reference Manifests',
      ];
      const bodyRows = dailyReportMatrix.rows.map((r) => [
        r.sl,
        r.product_name,
        r.product_code,
        ...dailyReportMatrix.dates.map((iso) =>
          r.byDate[iso] ? r.byDate[iso].toLocaleString() : '-'
        ),
        r.total.toLocaleString(),
        r.reference_manifests,
      ]);
      bodyRows.push([
        '',
        'GRAND TOTAL',
        '',
        ...dailyReportMatrix.dates.map((iso) =>
          (dailyReportMatrix.colTotals[iso] || 0).toLocaleString()
        ),
        dailyReportMatrix.grandTotal.toLocaleString(),
        '',
      ]);

      autoTable(doc, {
        head: [headRow],
        body: bodyRows,
        startY: 26,
        theme: 'grid',
        styles: { fontSize: 7, cellPadding: 2, overflow: 'linebreak', textColor: [15, 23, 42] },
        headStyles: { fillColor: [4, 120, 87], textColor: [255, 255, 255], fontStyle: 'bold' },
      });
    } else if (activeTab === 'manifest_products') {
      let currentY = 27;
      manifestProductGroups.forEach((grp, gIdx) => {
        if (currentY > 170 && gIdx > 0) {
          doc.addPage();
          currentY = 16;
        }
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(10);
        doc.setTextColor(15, 23, 42);
        const achStr = grp.is_shared_secondary
          ? `Shared Target | Dist: ${grp.distributed_in_range.toLocaleString()}`
          : `Target: ${grp.range_target.toLocaleString()} | Achieved: ${grp.distributed_in_range.toLocaleString()} (${grp.dist_progress_pct}%) | Rem: ${grp.remaining_in_range.toLocaleString()}`;
        doc.text(`${gIdx + 1}. [${grp.stream}] ${grp.manifest_title} — ${grp.dp_name}`, 14, currentY);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        doc.setTextColor(71, 85, 105);
        doc.text(achStr, 14, currentY + 4.5);

        const headRow = [
          'SL',
          'Product Name',
          'Code',
          ...grp.dates.map(formatCompactColDate),
          'Total',
        ];
        const bodyRows = grp.rows.map((r) => [
          r.sl,
          r.product_name,
          r.product_code,
          ...grp.dates.map((iso) => (r.byDate[iso] ? r.byDate[iso].toLocaleString() : '-')),
          r.total.toLocaleString(),
        ]);
        bodyRows.push([
          '',
          'MANIFEST TOTAL',
          '',
          ...grp.dates.map((iso) => (grp.colTotals[iso] || 0).toLocaleString()),
          grp.grandTotal.toLocaleString(),
        ]);

        autoTable(doc, {
          head: [headRow],
          body: bodyRows,
          startY: currentY + 7,
          theme: 'grid',
          styles: { fontSize: 7, cellPadding: 2, overflow: 'linebreak', textColor: [15, 23, 42] },
          headStyles: {
            fillColor: grp.stream === 'LPG' ? [30, 58, 138] : [4, 120, 87],
            textColor: [255, 255, 255],
            fontStyle: 'bold',
          },
        });
        currentY = ((doc as any).lastAutoTable?.finalY || currentY + 30) + 10;
      });
    } else if (activeTab === 'overview') {
      const overviewRows: any[] = [
        ...combinedTypeProgressList.map((t) => [
          t.type_name,
          `${t.dp_count} DP / ${t.manifest_count} Mnf`,
          formatGdtUpdatedBadge(t.latest_gdt_synced_at),
          t.gdt_target.toLocaleString(),
          t.gdt_delivered.toLocaleString(),
          t.gdt_total_pending.toLocaleString(),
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
          m.gdt_total_pending.toLocaleString(),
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
            'GDT Pend.',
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
        styles: { fontSize: 7.5, cellPadding: 2.3, overflow: 'linebreak', textColor: [15, 23, 42] },
        headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontStyle: 'bold' },
        columnStyles: {
          0: { cellWidth: 48 },
          1: { cellWidth: 36 },
          6: { halign: 'right', fontStyle: 'bold', textColor: [30, 64, 175] },
          10: { halign: 'right', fontStyle: 'bold', textColor: [5, 150, 105] },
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
            'GDT Pend.',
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
          1: { cellWidth: 32 },
          2: { cellWidth: 50 },
          7: { halign: 'right', fontStyle: 'bold', textColor: [30, 64, 175] },
          11: { halign: 'right', fontStyle: 'bold', textColor: [5, 150, 105] },
        },
      });
    }

    const tabSlug =
      activeTab === 'daily_report'
        ? 'Daily_Report'
        : activeTab === 'manifest_products'
        ? 'Manifest_Products'
        : activeTab === 'overview'
        ? 'Type_Progress'
        : 'Manifest_Scoreboard';
    doc.save(`Distribution_Dashboard_${tabSlug}_${startDate}_to_${endDate}.pdf`);
  };

  // Shared Individual Manifest Card Renderer
  const renderManifestProgressCard = (m: ManifestDashboardRow) => {
    const isLpg = m.stream === 'LPG';
    const isSharedSecondary = m.target_source_used === 'lpg_monthly_shared_secondary';

    return (
      <div
        key={m.id}
        className={`bg-white rounded-2xl border-2 shadow-sm p-4 border-l-4 space-y-3.5 transition ${
          isLpg
            ? 'border-slate-200 border-l-indigo-600'
            : 'border-slate-200 border-l-emerald-600'
        }`}
      >
        <div className="space-y-1.5 min-w-0">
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

        <UserTwoColumnProgressGrid
          dateRangeLabel={dateRangeLabel}
          gdtLastUpdated={m.last_gdt_synced_at}
          gdtTarget={m.gdt_target}
          gdtDelivered={m.gdt_delivered}
          gdtTotalPending={m.gdt_total_pending}
          gdtProgressPct={m.gdt_progress_pct}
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
    <div className="min-h-screen bg-slate-100/80 text-slate-800">
      {/* Clean User Header */}
      <header className="bg-white border-b border-slate-200 px-4 md:px-6 pr-16 md:pr-20 py-3.5 sticky top-0 z-30 shadow-xs">
        <div className="max-w-[1680px] mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => window.history.back()}
              className="p-2 rounded-full hover:bg-slate-100 text-slate-700 transition-colors shrink-0"
              title="Go Back"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M10 19l-7-7m0 0l7-7m-7 7h18"
                />
              </svg>
            </button>
            <div className="min-w-0">
              <h1 className="text-lg md:text-xl font-black text-slate-900 leading-tight truncate">
                Distribution Progress Dashboard
              </h1>
              <p className="text-[11px] text-slate-500 font-semibold truncate">
                Daily distribution reports &amp; manifest progress for your assigned DP
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="hidden sm:inline-block text-xs font-bold px-3 py-1.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
              👤 {authUserName}
            </span>
            <button
              type="button"
              onClick={() => fetchDashboard()}
              disabled={loading}
              className="text-xs font-bold px-3 py-1.5 rounded-lg bg-slate-100 text-slate-800 border border-slate-300 hover:bg-slate-200 disabled:opacity-50"
            >
              {loading ? 'Refreshing...' : '↻ Refresh'}
            </button>
            <button
              type="button"
              onClick={handleExportExcel}
              disabled={!canExportCurrentTab || exportingExcel}
              className="text-xs font-bold px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100 disabled:opacity-40"
              title="Export styled Excel workbook for current tab & selected date range"
            >
              {exportingExcel ? 'Exporting...' : '⬇ Excel'}
            </button>
            <button
              type="button"
              onClick={handleExportPDF}
              disabled={!canExportCurrentTab}
              className="text-xs font-bold px-3 py-1.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 disabled:opacity-40"
              title="Export PDF for current tab & selected date range"
            >
              ⬇ PDF
            </button>
          </div>
        </div>
      </header>

      <div className="max-w-[1680px] mx-auto p-3 sm:p-4 md:p-6 space-y-5 pb-12">
        {errorText && (
          <div className="px-4 py-3 rounded-xl bg-rose-50 border border-rose-300 text-rose-900 text-xs sm:text-sm font-bold flex items-center justify-between gap-2">
            <span>⚠️ {errorText}</span>
            <button
              type="button"
              onClick={() => setErrorText('')}
              className="font-black text-rose-700"
            >
              ✕
            </button>
          </div>
        )}

        {!loading && noDpAssigned ? (
          <div className="bg-white border-2 border-dashed border-rose-200 rounded-2xl p-10 text-center space-y-2 shadow-sm">
            <p className="text-3xl">🔒</p>
            <h2 className="text-base font-black text-slate-900">
              No Distribution Point Assigned to Your Account
            </h2>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Please contact your administrator to assign your Distribution Point(s) to view
              dashboard progress and reports.
            </p>
          </div>
        ) : (
          <>
            {/* DATE RANGE & ASSIGNED DP FILTER BAR */}
            <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-3.5">
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 items-end">
                <div className="md:col-span-6 lg:col-span-3">
                  <InteractiveDateCalendar
                    label="From Date *"
                    value={startDate}
                    onChange={(d) => {
                      setStartDate(d);
                      if (endDate && d > endDate) setEndDate(d);
                    }}
                    highlighted={true}
                    compact={true}
                  />
                </div>

                <div className="md:col-span-6 lg:col-span-3">
                  <InteractiveDateCalendar
                    label="To Date *"
                    value={endDate}
                    onChange={(d) => {
                      setEndDate(d);
                      if (startDate && d < startDate) setStartDate(d);
                    }}
                    highlighted={true}
                    compact={true}
                  />
                </div>

                <div className="md:col-span-6 lg:col-span-3">
                  <label className="block text-[11px] font-extrabold uppercase tracking-wide text-slate-600 mb-1">
                    Assigned Distribution Point (DP)
                  </label>
                  <select
                    value={selectedDpId}
                    onChange={(e) => setSelectedDpId(e.target.value)}
                    disabled={dps.length === 0}
                    className="w-full px-3 py-2 border-2 border-indigo-200 rounded-xl bg-indigo-50/40 font-extrabold text-xs sm:text-sm text-slate-900 outline-none focus:border-indigo-600 cursor-pointer disabled:opacity-50"
                  >
                    {dps.length === 0 && <option value="">No Assigned DPs</option>}
                    {dps.length > 1 && (
                      <option value="ALL">All Assigned DPs ({dps.length})</option>
                    )}
                    {dps.map((dp) => (
                      <option key={dp.id} value={dp.id}>
                        {dp.name} {dp.code ? `(${dp.code})` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-6 lg:col-span-3">
                  <label className="block text-[11px] font-extrabold uppercase tracking-wide text-slate-600 mb-1">
                    Stream Filter
                  </label>
                  <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100 border border-slate-200">
                    {(['ALL', 'LPG', 'NFI'] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setStreamFilter(st)}
                        className={`py-1.5 rounded-lg font-extrabold text-xs transition ${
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

              <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2.5 border-t border-slate-100 text-xs">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-bold text-slate-400 uppercase mr-1">
                    Quick Range:
                  </span>
                  <button
                    type="button"
                    onClick={() => applyDatePreset('today')}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-indigo-100 text-slate-700 hover:text-indigo-900 font-bold transition"
                  >
                    Today
                  </button>
                  <button
                    type="button"
                    onClick={() => applyDatePreset('last7')}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-indigo-100 text-slate-700 hover:text-indigo-900 font-bold transition"
                  >
                    Last 7 Days
                  </button>
                  <button
                    type="button"
                    onClick={() => applyDatePreset('this_month')}
                    className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-bold transition"
                  >
                    This Month
                  </button>
                  <button
                    type="button"
                    onClick={() => applyDatePreset('last_month')}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-indigo-100 text-slate-700 hover:text-indigo-900 font-bold transition"
                  >
                    Last Month
                  </button>
                </div>

                {activeTab !== 'daily_report' && (
                  <div className="flex flex-wrap items-center gap-2.5">
                    <select
                      value={typeFilter}
                      onChange={(e) => setTypeFilter(e.target.value)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-bold text-xs text-slate-800"
                    >
                      <option value="ALL">All Manifest Types</option>
                      {availableTypeNames.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>

                    {activeTab !== 'manifest_products' && (
                      <label className="flex items-center gap-1.5 font-bold text-slate-700 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={includeInactive}
                          onChange={(e) => setIncludeInactive(e.target.checked)}
                        />
                        Include Completed / Inactive
                      </label>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* 4-TAB USER NAVIGATION */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-300 pb-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('daily_report')}
                  className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-extrabold transition ${
                    activeTab === 'daily_report'
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  1. Daily Distribution Report ({dailyReportMatrix.rows.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('overview')}
                  className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-extrabold transition ${
                    activeTab === 'overview'
                      ? 'bg-slate-900 text-white shadow-sm'
                      : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  2. Manifest Type-Wise Progress ({tab2ItemCount})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('drilldown')}
                  className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-extrabold transition ${
                    activeTab === 'drilldown'
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  3. Manifest-Wise Scoreboard ({filteredManifests.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('manifest_products')}
                  className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-extrabold transition ${
                    activeTab === 'manifest_products'
                      ? 'bg-teal-700 text-white shadow-sm'
                      : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  4. Manifest-Wise Product Report ({manifestProductGroups.length})
                </button>
              </div>

              <input
                type="text"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder={
                  activeTab === 'daily_report' || activeTab === 'manifest_products'
                    ? 'Search product, code, manifest...'
                    : 'Search manifest, DP, product...'
                }
                className="w-full sm:w-60 px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-900 outline-none focus:border-indigo-500"
              />
            </div>

            {/* TAB 1: DAILY DISTRIBUTION REPORT MATRIX */}
            {activeTab === 'daily_report' && (
              <DailyDistributionReportTab
                matrix={dailyReportMatrix}
                loading={loading}
                selectedDpLabel={selectedDpLabel}
                dateRangeLabel={dateRangeLabel}
                reportMetric={reportMetric}
                showZeroDates={showZeroDates}
                onChangeMetric={setReportMetric}
                onToggleShowZeroDates={setShowZeroDates}
              />
            )}

            {/* TAB 2: MANIFEST TYPE-WISE PROGRESS */}
            {activeTab === 'overview' && (
              <div className="space-y-5">
                {loading ? (
                  <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center text-sm font-bold text-slate-500">
                    Loading progress dashboard...
                  </div>
                ) : combinedTypeProgressList.length === 0 && generalNfiManifests.length === 0 ? (
                  <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center space-y-2">
                    <p className="text-base font-black text-slate-700">
                      No manifests found for the selected date range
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

                      return (
                        <div
                          key={typeItem.type_name}
                          className={`bg-white rounded-2xl border-2 overflow-hidden shadow-sm transition ${
                            isLpgType ? 'border-indigo-200' : 'border-emerald-200'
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
                            </div>

                            <button
                              type="button"
                              onClick={() => {
                                setTypeFilter(typeItem.type_name);
                                setCollapsedDrilldownTypes({});
                                setActiveTab('drilldown');
                              }}
                              className="text-[11px] font-bold px-3 py-1 rounded-lg bg-white border border-slate-200 text-indigo-700 hover:bg-indigo-50 transition"
                            >
                              View Manifests →
                            </button>
                          </div>

                          <div className="p-4 space-y-3.5">
                            <UserTwoColumnProgressGrid
                              dateRangeLabel={dateRangeLabel}
                              gdtLastUpdated={typeItem.latest_gdt_synced_at}
                              gdtTarget={typeItem.gdt_target}
                              gdtDelivered={typeItem.gdt_delivered}
                              gdtTotalPending={typeItem.gdt_total_pending}
                              gdtProgressPct={typeItem.gdt_progress_pct}
                              rangeTarget={typeItem.range_target}
                              priorReduced={typeItem.prior_reduced}
                              distributedInRange={typeItem.distributed_in_range}
                              remainingInRange={typeItem.remaining_in_range}
                              distProgressPct={typeItem.dist_progress_pct}
                            />

                            {typeItem.dp_breakdown.length > 1 && (
                              <>
                                <div className="pt-1 flex items-center justify-between">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedTypes((prev) => ({
                                        ...prev,
                                        [typeItem.type_name]: !prev[typeItem.type_name],
                                      }))
                                    }
                                    className="text-xs font-extrabold text-indigo-700 hover:text-indigo-900 inline-flex items-center gap-1.5"
                                  >
                                    <span>
                                      {isExpanded
                                        ? '▲ Hide DP Breakdown'
                                        : `▼ View DP-Wise Breakdown (${typeItem.dp_breakdown.length} DPs)`}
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
                                            GDT Pending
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
                                            </td>
                                            <td className="px-2.5 py-2 text-right font-semibold tabular-nums bg-sky-50/20">
                                              {dpRow.gdt_target.toLocaleString()}
                                            </td>
                                            <td className="px-2.5 py-2 text-right font-bold text-emerald-700 tabular-nums bg-sky-50/20">
                                              {dpRow.gdt_delivered.toLocaleString()}
                                            </td>
                                            <td className="px-2.5 py-2 text-right font-bold text-sky-800 tabular-nums bg-sky-50/20">
                                              {dpRow.gdt_total_pending.toLocaleString()}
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
                              </>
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
                              General NFI — Individual Manifest Progress (
                              {generalNfiManifests.length})
                            </h3>
                          </div>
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

            {/* TAB 3: MANIFEST-WISE SCOREBOARD (GROUPED BY TYPE WITH FOLDING DARK BAR) */}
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
                        className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-indigo-600 text-white"
                      >
                        Type: {typeFilter} ✕
                      </button>
                    )}
                  </div>

                  {drilldownTypeGroups.length > 0 && (
                    <button
                      type="button"
                      onClick={toggleAllDrilldownGroups}
                      className="text-xs font-extrabold px-3 py-1.5 rounded-lg bg-slate-900 text-white hover:bg-slate-800 transition-colors"
                    >
                      {allDrilldownCollapsed ? '▼ Expand All Types' : '▲ Collapse All Types'}
                    </button>
                  )}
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
                                {group.manifest_count} Manifest
                                {group.manifest_count === 1 ? '' : 's'}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              <span className="text-[11px] font-mono font-bold px-2.5 py-1 rounded-lg bg-black/35 text-sky-300 border border-white/10">
                                GDT: {group.gdt_progress_pct}%
                              </span>
                              <span className="text-[11px] font-mono font-bold px-2.5 py-1 rounded-lg bg-black/35 text-emerald-300 border border-white/10">
                                Dist: {group.dist_progress_pct}%
                              </span>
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

            {/* TAB 4: MANIFEST-WISE PRODUCT DISTRIBUTION REPORT */}
            {activeTab === 'manifest_products' && (
              <ManifestProductReportTab
                groups={manifestProductGroups}
                loading={loading}
                selectedDpLabel={selectedDpLabel}
                dateRangeLabel={dateRangeLabel}
                reportMetric={reportMetric}
                showZeroDates={showZeroDates}
                onChangeMetric={setReportMetric}
                onToggleShowZeroDates={setShowZeroDates}
              />
            )}
          </>
        )}
      </div>
    </div>
  );
}