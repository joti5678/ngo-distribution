'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import SportyDatePicker from '@/app/components/SportyDatePicker';
import AvailableDatesDropdown from './AvailableDatesDropdown';
import { suggestProductsForColumn } from '@/lib/gdtV2/engine';
import { ExtractedTableGrid } from '@/lib/gdtV2/types';
import { GdtOperationCompletePayload } from './GdtOperationCompleteModal';
import {
  AlertTriangle,
  BarChart3,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Download,
  Eye,
  FolderTree,
  Layers,
  Link2,
  List,
  Loader2,
  Pencil,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Table2,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';

interface DpLite {
  id: string;
  name: string;
  code: string | null;
}

interface ProductLite {
  id: string;
  name: string;
  code: string | null;
  unit_type: string | null;
  product_type?: string | null;
}

interface WorkerLite {
  worker_id: string;
  worker_name: string;
  status: string;
  last_heartbeat: string | null;
  current_job_id: string | null;
}

interface DailyItemLine {
  raw_column: string;
  normalized_key: string;
  product_id: string | null;
  product_name: string;
  product_code: string | null;
  qty: number;
  item_hh: number;
  routing_source:
    | 'MANIFEST_OVERRIDE'
    | 'STRATEGY_DEFAULT'
    | 'COMBINED_LINK'
    | 'DP_MANIFEST_ITEM'
    | 'UNMAPPED';
}

interface BeneficiaryStatusObj {
  total?: number;
  total_beneficiaries?: number;
  delivered?: number;
  pending_delivery?: number;
  pending?: number;
  verified?: number;
  verified_not_delivered?: number;
  pending_verification?: number;
  not_delivered?: number;
  absent?: number;
  [key: string]: any;
}

interface DailyRecordRow {
  id: string;
  record_status: 'TEST' | 'FINAL';
  source_type: 'LIVE_SCAN' | 'FILE_UPLOAD' | 'SUMMARY_SYNC';
  report_category: string;
  portal_site_id?: string | null;
  manifest_id: string | null;
  manifest_name: string;
  manifest_type?: string | null;
  manifest_product_ids?: string[];
  manifest_created_date: string | null;
  distribution_point_id: string | null;
  strategy_id: string | null;
  report_name: string;
  report_date: string;
  total_hh: number;
  total_qty: number;
  unmapped_count: number;
  total_check_status: 'matched' | 'mismatch' | 'not_checked';
  total_check_notes: string | null;
  item_lines: DailyItemLine[];
  beneficiary_status?: BeneficiaryStatusObj | null;
  raw_grid?: ExtractedTableGrid | null;
  source_file_name: string | null;
  finalized_at: string | null;
  finalized_by: string | null;
  updated_at: string;
}

interface RefreshBatchJob {
  id: string;
  site_id: string;
  site_name: string;
  report_date: string;
  record_status: 'TEST' | 'FINAL';
  item_count: number;
  status: string;
  claimed_by_worker?: string | null;
  logs: { time: string; message: string }[];
  error_message?: string | null;
}

interface DailySavedTabProps {
  todayGmt6: string;
  yesterdayGmt6: string;
  dps: DpLite[];
  products: ProductLite[];
  workers: WorkerLite[];
  onOperationComplete: (payload: GdtOperationCompletePayload) => void;
  onCountsChanged: () => Promise<void>;
}

type GroupViewMode = 'by_dp' | 'by_type' | 'flat';
type ZeroFilterMode = 'ALL' | 'NON_ZERO' | 'ZERO_ONLY';

const CATEGORY_TABS = [
  { key: 'ALL', label: 'All Types' },
  { key: 'daily_reporting', label: 'Daily Reporting' },
  { key: 'summary_reporting', label: 'Summary' },
  { key: 'details_beneficiary', label: 'Beneficiary' },
  { key: 'direct_summary', label: 'Direct Summary' },
] as const;

const RULE_BADGE_MAP: Record<
  DailyItemLine['routing_source'],
  { label: string; cls: string }
> = {
  MANIFEST_OVERRIDE: {
    label: 'Manifest Override',
    cls: 'bg-purple-50 text-purple-800 border-purple-200',
  },
  STRATEGY_DEFAULT: {
    label: 'Strategy Default',
    cls: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  COMBINED_LINK: {
    label: 'Combined Link',
    cls: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  },
  DP_MANIFEST_ITEM: {
    label: 'DP-Manifest Item',
    cls: 'bg-sky-50 text-sky-800 border-sky-200',
  },
  UNMAPPED: {
    label: 'Unmapped',
    cls: 'bg-amber-100 text-amber-950 border-amber-400',
  },
};

function buildAuthHeaders(): Record<string, string> {
  const headers: Record<string, string> = {};
  try {
    if (typeof window !== 'undefined') {
      const raw = localStorage.getItem('user_session');
      const parsed = raw ? JSON.parse(raw) : null;
      if (parsed?.id) headers['x-user-id'] = String(parsed.id);
    }
  } catch {
    // HttpOnly cookie handles auth
  }
  return headers;
}

function getMonthBounds(dateStr: string): { start: string; end: string } {
  const [y, m] = String(dateStr || '').split('-').map(Number);
  if (!y || !m) return { start: dateStr, end: dateStr };
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const mm = String(m).padStart(2, '0');
  return {
    start: `${y}-${mm}-01`,
    end: `${y}-${mm}-${String(lastDay).padStart(2, '0')}`,
  };
}

function getPrevMonthBounds(dateStr: string): { start: string; end: string } {
  const [y, m] = String(dateStr || '').split('-').map(Number);
  if (!y || !m) return { start: dateStr, end: dateStr };
  const py = m === 1 ? y - 1 : y;
  const pm = m === 1 ? 12 : m - 1;
  const lastDay = new Date(Date.UTC(py, pm, 0)).getUTCDate();
  const mm = String(pm).padStart(2, '0');
  return {
    start: `${py}-${mm}-01`,
    end: `${py}-${mm}-${String(lastDay).padStart(2, '0')}`,
  };
}

function formatDateDMY(iso?: string | null): string {
  if (!iso) return '-';
  const clean = String(iso).split('T')[0];
  const [y, m, d] = clean.split('-');
  return y && m && d ? `${d}/${m}/${y}` : clean;
}

function formatSyncedGmt6(iso?: string | null): string {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  try {
    return (
      dt.toLocaleString('en-GB', {
        timeZone: 'Asia/Dhaka',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      }) + ' (GMT+6)'
    );
  } catch {
    return iso;
  }
}

function formatRelativeAge(
  iso?: string | null,
  nowMs?: number
): { label: string; tone: 'fresh' | 'today' | 'older' } | null {
  if (!iso) return null;
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return null;
  const diffSec = Math.max(0, Math.floor(((nowMs || Date.now()) - ts) / 1000));

  if (diffSec < 60) return { label: 'Just now', tone: 'fresh' };
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return { label: `${diffMin}m ago`, tone: 'fresh' };
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return { label: `${diffHr}h ago`, tone: 'today' };
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return { label: `${diffDay}d ago`, tone: 'older' };
  const diffMo = Math.floor(diffDay / 30);
  return { label: `${diffMo}mo ago`, tone: 'older' };
}

function parseProgressSummary(bs?: BeneficiaryStatusObj | null): {
  delivered: number;
  pending: number;
  verified: number;
  total: number;
  pct: number;
  extras: { label: string; count: number }[];
} | null {
  if (!bs || typeof bs !== 'object') return null;

  const toNum = (v: any) => {
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? n : 0;
  };

  let delivered = toNum(bs.delivered ?? bs.Delivered);
  let pending = toNum(
    bs.pending_delivery ?? bs['Pending Delivery'] ?? bs.pending ?? bs.Pending
  );
  let verified = toNum(
    bs.verified ??
      bs.Verified ??
      bs.verified_not_delivered ??
      bs['Verified (Not Delivered)'] ??
      bs['Verified Not Delivered'] ??
      bs.verified_count
  );
  let explicitTotal = toNum(bs.total ?? bs.total_beneficiaries ?? bs.Total);

  const knownKeys = new Set([
    'delivered',
    'pending_delivery',
    'pending',
    'verified',
    'verified_not_delivered',
    'verified_(not_delivered)',
    'verified_count',
    'total',
    'total_beneficiaries',
    'grand_total',
    'updated_at',
    'synced_at',
    'source',
  ]);

  const extras: { label: string; count: number }[] = [];
  for (const [k, v] of Object.entries(bs)) {
    const lower = k.trim().toLowerCase().replace(/\s+/g, '_');
    if (knownKeys.has(lower)) continue;

    if (
      verified === 0 &&
      lower.startsWith('verified') &&
      !lower.includes('unverified') &&
      !lower.includes('not_verified')
    ) {
      verified = toNum(v);
      continue;
    }

    if (typeof v === 'number' && v > 0) {
      extras.push({
        label: k.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
        count: v,
      });
    }
  }

  const extraSum = extras.reduce((s, e) => s + e.count, 0);
  const computedTotal =
    explicitTotal > 0 ? explicitTotal : delivered + pending + verified + extraSum;
  if (computedTotal <= 0 && verified <= 0) return null;

  const denom = Math.max(1, computedTotal);
  const pct = Math.min(100, Math.round((delivered / denom) * 100));
  return { delivered, pending, verified, total: computedTotal, pct, extras };
}

function isZeroOrBlankRecord(rec: DailyRecordRow): boolean {
  const qty = Number(rec.total_qty) || 0;
  const hh = Number(rec.total_hh) || 0;
  if (qty > 0 || hh > 0) return false;
  const items = Array.isArray(rec.item_lines) ? rec.item_lines : [];
  return items.every((it) => (Number(it.qty) || 0) === 0 && (Number(it.item_hh) || 0) === 0);
}

function getRecordVerifiedCount(rec: DailyRecordRow): number {
  return parseProgressSummary(rec.beneficiary_status)?.verified || 0;
}

export default function DailySavedTab({
  todayGmt6,
  yesterdayGmt6,
  dps,
  products,
  workers,
  onOperationComplete,
  onCountsChanged,
}: DailySavedTabProps) {
  const [dateMode, setDateMode] = useState<'single' | 'range'>('single');
  const [fromDate, setFromDate] = useState<string>(todayGmt6);
  const [toDate, setToDate] = useState<string>(todayGmt6);
  const [allDatesActive, setAllDatesActive] = useState<boolean>(false);

  const [statusFilter, setStatusFilter] = useState<'ALL' | 'TEST' | 'FINAL'>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [dpFilter, setDpFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Smart Sub-Filters
  const [zeroFilter, setZeroFilter] = useState<ZeroFilterMode>('ALL');
  const [onlyVerifiedAlert, setOnlyVerifiedAlert] = useState<boolean>(false);

  const [groupViewMode, setGroupViewMode] = useState<GroupViewMode>('by_dp');
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [expandedAuditIds, setExpandedAuditIds] = useState<Record<string, boolean>>({});

  const [hasLoadedOnce, setHasLoadedOnce] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [records, setRecords] = useState<DailyRecordRow[]>([]);
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [isMutating, setIsMutating] = useState<boolean>(false);
  const [inlineError, setInlineError] = useState<string>('');

  // Live relative-time ticker (refreshes "5m ago" badges every 60 seconds)
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 60000);
    return () => clearInterval(id);
  }, []);

  // Live Refresh State + File Re-Download Options (Excel / PDF / Word — overwrites old PC & Cloud copy)
  const [refreshTargetWorker, setRefreshTargetWorker] = useState<string>('AUTO');
  const [refreshDownloadExcel, setRefreshDownloadExcel] = useState<boolean>(false);
  const [refreshDownloadPdf, setRefreshDownloadPdf] = useState<boolean>(false);
  const [refreshDownloadWord, setRefreshDownloadWord] = useState<boolean>(false);
  const [refreshShowBrowser, setRefreshShowBrowser] = useState<boolean>(false);

  const [refreshJobs, setRefreshJobs] = useState<RefreshBatchJob[]>([]);
  const [refreshSkippedWarnings, setRefreshSkippedWarnings] = useState<string[]>([]);
  const [isTriggeringRefresh, setIsTriggeringRefresh] = useState<boolean>(false);
  const [isIngestingRefresh, setIsIngestingRefresh] = useState<boolean>(false);
  const [refreshConfirm, setRefreshConfirm] = useState<{
    mode: 'single' | 'selected' | 'all';
    ids: string[];
    label: string;
  } | null>(null);

  const ingestedRefreshJobsRef = useRef<Set<string>>(new Set());
  const refreshBatchCompletedRef = useRef<boolean>(false);
  const refreshSummaryAccRef = useRef<{
    savedDaily: number;
    highlights: string[];
    warnings: string[];
    errors: string[];
    savedFormats: string[];
  }>({ savedDaily: 0, highlights: [], warnings: [], errors: [], savedFormats: [] });

  const [deleteConfirm, setDeleteConfirm] = useState<{
    mode: 'selected' | 'all_filtered';
    count: number;
  } | null>(null);

  // Inline 1-Click Product Re-Route Modal
  const [rerouteTarget, setRerouteTarget] = useState<{
    record: DailyRecordRow;
    item: DailyItemLine;
  } | null>(null);
  const [rerouteSearch, setRerouteSearch] = useState<string>('');
  const [rerouteProductId, setRerouteProductId] = useState<string>('');
  const [rerouteScope, setRerouteScope] = useState<'STRATEGY_DEFAULT' | 'MANIFEST_OVERRIDE'>(
    'STRATEGY_DEFAULT'
  );
  const [savingReroute, setSavingReroute] = useState<boolean>(false);

  const thisMonthBounds = useMemo(() => getMonthBounds(todayGmt6), [todayGmt6]);
  const lastMonthBounds = useMemo(() => getPrevMonthBounds(todayGmt6), [todayGmt6]);

  const dpNameById = (id: string | null) =>
    id ? dps.find((d) => d.id === id)?.name || 'Unassigned DP' : 'Unassigned DP';

  const onlineWorkers = useMemo(
    () => workers.filter((w) => w.status === 'online' || w.status === 'busy'),
    [workers]
  );

  const loadDailyRecords = async (overrides?: {
    from?: string;
    to?: string;
    status?: 'ALL' | 'TEST' | 'FINAL';
    category?: string;
    dp?: string;
    search?: string;
  }) => {
    setIsLoading(true);
    setInlineError('');
    try {
      const f = overrides?.from !== undefined ? overrides.from : fromDate;
      const t =
        overrides?.to !== undefined
          ? overrides.to
          : dateMode === 'single'
          ? f
          : toDate;
      const st = overrides?.status !== undefined ? overrides.status : statusFilter;
      const cat = overrides?.category !== undefined ? overrides.category : categoryFilter;
      const dp = overrides?.dp !== undefined ? overrides.dp : dpFilter;
      const sq = overrides?.search !== undefined ? overrides.search : searchQuery;

      const params = new URLSearchParams({
        mode: 'daily',
        status: st,
        category: cat,
        dpId: dp,
      });
      if (f) params.set('fromDate', f);
      if (t) params.set('toDate', t);
      if (sq.trim()) params.set('search', sq.trim());

      const res = await fetch(`/api/automation/gdt-v2/records?${params.toString()}`, {
        headers: buildAuthHeaders(),
        cache: 'no-store',
      });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load daily records.');

      setRecords(data.records || []);
      setSelectedIds({});
      setHasLoadedOnce(true);
      setNowMs(Date.now());
    } catch (err: any) {
      setInlineError(err?.message || 'Error loading daily records.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleQuickSingleDate = (targetDate: string) => {
    setDateMode('single');
    setFromDate(targetDate);
    setToDate(targetDate);
    setAllDatesActive(false);
    loadDailyRecords({ from: targetDate, to: targetDate });
  };

  const handleQuickRange = (start: string, end: string) => {
    setDateMode('range');
    setFromDate(start);
    setToDate(end);
    setAllDatesActive(false);
    loadDailyRecords({ from: start, to: end });
  };

  const handleLoadAllDates = () => {
    setDateMode('range');
    setFromDate('');
    setToDate('');
    setAllDatesActive(true);
    loadDailyRecords({ from: '', to: '' });
  };

  const handleToggleDateMode = () => {
    if (dateMode === 'single') {
      setDateMode('range');
      if (fromDate && !toDate) setToDate(fromDate);
    } else {
      setDateMode('single');
      const pivot = fromDate || toDate || todayGmt6;
      setFromDate(pivot);
      setToDate(pivot);
      setAllDatesActive(false);
    }
  };

  const loadedStats = useMemo(() => {
    let zeroCount = 0;
    let nonZeroCount = 0;
    let verifiedManifestCount = 0;
    let verifiedTotalHh = 0;

    for (const r of records) {
      if (isZeroOrBlankRecord(r)) zeroCount++;
      else nonZeroCount++;

      const v = getRecordVerifiedCount(r);
      if (v > 0) {
        verifiedManifestCount++;
        verifiedTotalHh += v;
      }
    }

    return { zeroCount, nonZeroCount, verifiedManifestCount, verifiedTotalHh };
  }, [records]);

  const visibleRecords = useMemo(() => {
    return records.filter((r) => {
      if (zeroFilter === 'ZERO_ONLY' && !isZeroOrBlankRecord(r)) return false;
      if (zeroFilter === 'NON_ZERO' && isZeroOrBlankRecord(r)) return false;
      if (onlyVerifiedAlert && getRecordVerifiedCount(r) <= 0) return false;
      return true;
    });
  }, [records, zeroFilter, onlyVerifiedAlert]);

  const recordGroups = useMemo(() => {
    if (groupViewMode === 'flat') return [];
    const byKey = new Map<string, { key: string; label: string; items: DailyRecordRow[] }>();

    if (groupViewMode === 'by_dp') {
      const dpOrder = new Map<string, number>();
      dps.forEach((d, idx) => dpOrder.set(d.id, idx));

      for (const r of visibleRecords) {
        const key = r.distribution_point_id || '__UNASSIGNED_DP__';
        const label = r.distribution_point_id
          ? dpNameById(r.distribution_point_id)
          : 'Unassigned DP';
        const existing = byKey.get(key) || { key, label, items: [] };
        existing.items.push(r);
        byKey.set(key, existing);
      }

      return Array.from(byKey.values()).sort((a, b) => {
        if (a.key === '__UNASSIGNED_DP__') return 1;
        if (b.key === '__UNASSIGNED_DP__') return -1;
        return (dpOrder.get(a.key) ?? 999) - (dpOrder.get(b.key) ?? 999);
      });
    }

    for (const r of visibleRecords) {
      const cleanType = (r.manifest_type || '').trim();
      const key = cleanType ? `TYPE::${cleanType.toLowerCase()}` : '__UNASSIGNED_TYPE__';
      const label = cleanType || 'Uncategorized Type';
      const existing = byKey.get(key) || { key, label, items: [] };
      existing.items.push(r);
      byKey.set(key, existing);
    }

    return Array.from(byKey.values()).sort((a, b) => {
      if (a.key === '__UNASSIGNED_TYPE__') return 1;
      if (b.key === '__UNASSIGNED_TYPE__') return -1;
      return a.label.localeCompare(b.label);
    });
  }, [visibleRecords, groupViewMode, dps]);

  const checkedIds = useMemo(
    () => visibleRecords.filter((r) => selectedIds[r.id]).map((r) => r.id),
    [visibleRecords, selectedIds]
  );

  const allChecked = visibleRecords.length > 0 && checkedIds.length === visibleRecords.length;

  const visibleZeroRecords = useMemo(
    () => visibleRecords.filter((r) => isZeroOrBlankRecord(r)),
    [visibleRecords]
  );
  const visibleNonZeroRecords = useMemo(
    () => visibleRecords.filter((r) => !isZeroOrBlankRecord(r)),
    [visibleRecords]
  );
  const visibleVerifiedRecords = useMemo(
    () => visibleRecords.filter((r) => getRecordVerifiedCount(r) > 0),
    [visibleRecords]
  );

  const allVisibleZeroSelected =
    visibleZeroRecords.length > 0 && visibleZeroRecords.every((r) => selectedIds[r.id]);
  const anyVisibleZeroSelected = visibleZeroRecords.some((r) => selectedIds[r.id]);

  const toggleSelectAll = () => {
    if (allChecked) {
      setSelectedIds({});
    } else {
      const next: Record<string, boolean> = {};
      for (const r of visibleRecords) next[r.id] = true;
      setSelectedIds(next);
    }
  };

  const handleToggleZeroSelection = () => {
    if (visibleZeroRecords.length === 0) return;
    if (anyVisibleZeroSelected) {
      setSelectedIds((prev) => {
        const next = { ...prev };
        for (const r of visibleZeroRecords) delete next[r.id];
        return next;
      });
    } else {
      const next: Record<string, boolean> = {};
      for (const r of visibleZeroRecords) next[r.id] = true;
      setSelectedIds(next);
    }
  };

  const handleSelectNonZeroOnly = () => {
    if (visibleNonZeroRecords.length === 0) return;
    const next: Record<string, boolean> = {};
    for (const r of visibleNonZeroRecords) next[r.id] = true;
    setSelectedIds(next);
  };

  const handleSelectVerifiedAlerts = () => {
    const targets = records.filter((r) => getRecordVerifiedCount(r) > 0);
    if (targets.length === 0) return;
    const next: Record<string, boolean> = {};
    for (const r of targets) next[r.id] = true;
    setSelectedIds(next);
  };

  const toggleGroupCheckboxes = (items: DailyRecordRow[]) => {
    const allInGroup = items.length > 0 && items.every((r) => selectedIds[r.id]);
    setSelectedIds((prev) => {
      const next = { ...prev };
      for (const r of items) {
        if (allInGroup) delete next[r.id];
        else next[r.id] = true;
      }
      return next;
    });
  };

  const allGroupsCollapsed =
    recordGroups.length > 0 && recordGroups.every((g) => Boolean(collapsedGroups[g.key]));

  const handleToggleCollapseAll = () => {
    if (allGroupsCollapsed) {
      setCollapsedGroups({});
    } else {
      const next: Record<string, boolean> = {};
      for (const g of recordGroups) next[g.key] = true;
      setCollapsedGroups(next);
    }
  };

  const openInlineRerouteModal = (rec: DailyRecordRow, it: DailyItemLine) => {
    setRerouteTarget({ record: rec, item: it });
    setRerouteSearch('');
    setRerouteProductId(it.product_id || '');
    setRerouteScope(
      rec.manifest_id && it.routing_source === 'MANIFEST_OVERRIDE'
        ? 'MANIFEST_OVERRIDE'
        : 'STRATEGY_DEFAULT'
    );
  };

  const hasRunningRefreshJobs = refreshJobs.some(
    (j) => j.status !== 'done' && j.status !== 'error'
  );

  useEffect(() => {
    if (refreshJobs.length === 0 || refreshBatchCompletedRef.current) return;

    const timer = setInterval(async () => {
      try {
        const idsStr = refreshJobs.map((j) => j.id).join(',');
        const res = await fetch(
          `/api/automation/gdt-v2/live-extract?jobIds=${encodeURIComponent(idsStr)}`,
          {
            headers: buildAuthHeaders(),
            cache: 'no-store',
          }
        );
        if (!res.ok) return;
        const data = await res.json();
        const remoteJobs: any[] = Array.isArray(data.jobs) ? data.jobs : [];
        if (remoteJobs.length === 0) return;

        const remoteMap = new Map<string, any>();
        for (const rj of remoteJobs) remoteMap.set(rj.id, rj);

        const mergedJobs = refreshJobs.map((local) => {
          const rj = remoteMap.get(local.id);
          if (!rj) return local;
          return {
            ...local,
            status: rj.status,
            claimed_by_worker: rj.claimed_by_worker || local.claimed_by_worker,
            logs: Array.isArray(rj.logs) ? rj.logs : local.logs,
            error_message: rj.error_message || null,
          };
        });

        setRefreshJobs(mergedJobs);

        for (const job of mergedJobs) {
          if (job.status === 'done' && !ingestedRefreshJobsRef.current.has(job.id)) {
            ingestedRefreshJobsRef.current.add(job.id);
            setIsIngestingRefresh(true);
            try {
              const ingRes = await fetch('/api/automation/gdt-v2/live-extract', {
                method: 'POST',
                headers: { ...buildAuthHeaders(), 'Content-Type': 'application/json' },
                cache: 'no-store',
                body: JSON.stringify({
                  action: 'ingest_job',
                  payload: {
                    job_id: job.id,
                    record_status: job.record_status,
                    forced_scope: 'DAILY',
                  },
                }),
              });
              const ingData = await ingRes.json();
              if (!ingRes.ok) {
                refreshSummaryAccRef.current.errors.push(
                  `${job.site_name} (${job.report_date}): ${ingData.error || 'Ingest failed'}`
                );
              } else {
                refreshSummaryAccRef.current.savedDaily += Number(ingData.saved_daily_count || 0);
                if (Array.isArray(ingData.highlights)) {
                  refreshSummaryAccRef.current.highlights.push(...ingData.highlights);
                }
                if (Array.isArray(ingData.warnings)) {
                  refreshSummaryAccRef.current.warnings.push(...ingData.warnings);
                }
              }
            } catch (e: any) {
              refreshSummaryAccRef.current.errors.push(
                `${job.site_name}: ${e?.message || 'Ingest error'}`
              );
            } finally {
              setIsIngestingRefresh(false);
            }
          } else if (job.status === 'error' && !ingestedRefreshJobsRef.current.has(job.id)) {
            ingestedRefreshJobsRef.current.add(job.id);
            refreshSummaryAccRef.current.errors.push(
              `${job.site_name} (${job.report_date}): ${job.error_message || 'Worker failed'}`
            );
          }
        }

        const allFinished = mergedJobs.every((j) => j.status === 'done' || j.status === 'error');
        if (allFinished && !refreshBatchCompletedRef.current) {
          refreshBatchCompletedRef.current = true;
          await Promise.all([loadDailyRecords(), onCountsChanged()]);

          const acc = refreshSummaryAccRef.current;
          const allWarnings = [...refreshSkippedWarnings, ...acc.warnings, ...acc.errors];
          const workerNames = Array.from(
            new Set(mergedJobs.map((j) => j.claimed_by_worker).filter(Boolean))
          ).join(', ');
          const fmtNote =
            acc.savedFormats.length > 0
              ? ` Re-downloaded & replaced ${acc.savedFormats.join(', ')} files on PC & Cloud.`
              : '';

          onOperationComplete({
            status:
              acc.savedDaily === 0 && acc.errors.length > 0
                ? 'error'
                : allWarnings.length > 0
                ? 'warning'
                : 'success',
            title: 'Daily Store Live Refresh Completed!',
            subtitle: `Re-scanned GDT portals across ${mergedJobs.length} job batch(es) and refreshed saved Daily Store records.${fmtNote}`,
            workerOrSource: workerNames ? `PC: ${workerNames}` : 'Daily Store Live Refresh',
            stats: [
              { label: 'Batches', value: mergedJobs.length, tone: 'slate' },
              { label: 'Updated', value: acc.savedDaily, tone: 'emerald' },
              {
                label: 'Warnings',
                value: allWarnings.length,
                tone: allWarnings.length > 0 ? 'amber' : 'cyan',
              },
            ],
            highlights: acc.highlights,
            warnings: allWarnings,
          });
        }
      } catch {
        // retry on next tick
      }
    }, 2500);

    return () => clearInterval(timer);
  }, [refreshJobs, refreshSkippedWarnings, onCountsChanged, onOperationComplete]);

  const handleConfirmLiveRefresh = async () => {
    if (!refreshConfirm || refreshConfirm.ids.length === 0) return;
    if (onlineWorkers.length === 0) {
      setInlineError(
        'No Online Daily Helper worker PC detected. Start Daily Helper on an office PC first.'
      );
      setRefreshConfirm(null);
      return;
    }

    setIsTriggeringRefresh(true);
    setInlineError('');
    try {
      const res = await fetch('/api/automation/gdt-v2/live-extract', {
        method: 'POST',
        headers: { ...buildAuthHeaders(), 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({
          action: 'refresh_daily_records',
          payload: {
            daily_ids: refreshConfirm.ids,
            target_worker_id: refreshTargetWorker,
            download_excel: refreshDownloadExcel,
            download_pdf: refreshDownloadPdf,
            download_word: refreshDownloadWord,
            include_status_hint: true,
            show_browser: refreshShowBrowser,
          },
        }),
      });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not queue live refresh.');

      const chosenFormats: string[] = [];
      if (refreshDownloadExcel) chosenFormats.push('Excel');
      if (refreshDownloadPdf) chosenFormats.push('PDF');
      if (refreshDownloadWord) chosenFormats.push('Word');

      ingestedRefreshJobsRef.current = new Set();
      refreshBatchCompletedRef.current = false;
      refreshSummaryAccRef.current = {
        savedDaily: 0,
        highlights: [],
        warnings: [],
        errors: [],
        savedFormats: chosenFormats,
      };
      setRefreshSkippedWarnings(Array.isArray(data.skipped_warnings) ? data.skipped_warnings : []);
      setRefreshJobs(Array.isArray(data.jobs) ? data.jobs : []);
      setRefreshConfirm(null);
    } catch (err: any) {
      setInlineError(err?.message || 'Refresh trigger failed.');
      setRefreshConfirm(null);
    } finally {
      setIsTriggeringRefresh(false);
    }
  };

  const handleMarkSelectedFinal = async () => {
    if (checkedIds.length === 0) return;
    setIsMutating(true);
    try {
      const res = await fetch('/api/automation/gdt-v2/records', {
        method: 'POST',
        headers: { ...buildAuthHeaders(), 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({
          action: 'mark_final',
          payload: { store: 'daily', ids: checkedIds },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to finalize records.');

      await Promise.all([loadDailyRecords(), onCountsChanged()]);
      onOperationComplete({
        status: 'success',
        title: 'Daily Records Marked as FINAL!',
        subtitle: data.message || `${checkedIds.length} record(s) locked as FINAL.`,
        workerOrSource: 'Daily Saved Store',
        stats: [
          { label: 'Finalized', value: data.updated_count || checkedIds.length, tone: 'emerald' },
        ],
      });
    } catch (err: any) {
      setInlineError(err?.message || 'Could not finalize selected records.');
    } finally {
      setIsMutating(false);
    }
  };

  const handleExecuteDelete = async () => {
    if (!deleteConfirm) return;
    setIsMutating(true);
    try {
      const isAll = deleteConfirm.mode === 'all_filtered';
      const hasClientSubFilter = zeroFilter !== 'ALL' || onlyVerifiedAlert;
      const effectiveTo = dateMode === 'single' ? fromDate : toDate;

      const useExactIds = !isAll || hasClientSubFilter;
      const targetIds = !isAll ? checkedIds : visibleRecords.map((r) => r.id);

      const res = await fetch('/api/automation/gdt-v2/records', {
        method: 'POST',
        headers: { ...buildAuthHeaders(), 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({
          action: useExactIds ? 'delete_selected' : 'delete_all_filtered',
          payload: useExactIds
            ? {
                store: 'daily',
                ids: targetIds,
              }
            : {
                store: 'daily',
                confirmed: true,
                fromDate,
                toDate: effectiveTo,
                status: statusFilter,
                category: categoryFilter,
                dpId: dpFilter,
              },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Delete failed.');

      setDeleteConfirm(null);
      await Promise.all([loadDailyRecords(), onCountsChanged()]);
      onOperationComplete({
        status: 'success',
        title: 'Daily Records Moved to Archive!',
        subtitle: data.message || 'Selected records were safely moved to Deleted Archive.',
        workerOrSource: 'Daily Saved Store',
        stats: [{ label: 'Archived', value: data.deleted_count || 0, tone: 'rose' }],
      });
    } catch (err: any) {
      setInlineError(err?.message || 'Delete failed.');
      setDeleteConfirm(null);
    } finally {
      setIsMutating(false);
    }
  };

  const handleSaveInlineReroute = async () => {
    if (!rerouteTarget || !rerouteProductId) return;
    setSavingReroute(true);
    try {
      const res = await fetch('/api/automation/gdt-v2/records', {
        method: 'POST',
        headers: { ...buildAuthHeaders(), 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({
          action: 'reroute_daily_item',
          payload: {
            daily_id: rerouteTarget.record.id,
            raw_column: rerouteTarget.item.raw_column,
            product_id: rerouteProductId,
            route_scope: rerouteScope,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Re-route failed.');

      setRerouteTarget(null);
      await loadDailyRecords();
      onOperationComplete({
        status: 'success',
        title: 'Product Connected!',
        subtitle: data.message || 'Product mapping saved and applied.',
        workerOrSource: 'Inline Product Re-Router',
      });
    } catch (err: any) {
      setInlineError(err?.message || 'Could not re-route item.');
    } finally {
      setSavingReroute(false);
    }
  };

  const inlineSuggestions = useMemo(() => {
    if (!rerouteTarget) return [];
    return suggestProductsForColumn({
      rawColumnHeader: rerouteTarget.item.raw_column,
      products,
      priorityProductIds: rerouteTarget.record.manifest_product_ids || [],
      limit: 6,
    });
  }, [rerouteTarget, products]);

  const inlinePrioritySet = useMemo(
    () => new Set(rerouteTarget?.record.manifest_product_ids || []),
    [rerouteTarget]
  );

  const filteredProductsForReroute = useMemo(() => {
    const q = rerouteSearch.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) => p.name.toLowerCase().includes(q) || String(p.code || '').toLowerCase().includes(q)
    );
  }, [products, rerouteSearch]);

  const inlineManifestProducts = useMemo(
    () => filteredProductsForReroute.filter((p) => inlinePrioritySet.has(p.id)),
    [filteredProductsForReroute, inlinePrioritySet]
  );

  const inlineOtherProducts = useMemo(
    () => filteredProductsForReroute.filter((p) => !inlinePrioritySet.has(p.id)),
    [filteredProductsForReroute, inlinePrioritySet]
  );

  const totalUnitsInView = visibleRecords.reduce((s, r) => s + (Number(r.total_qty) || 0), 0);
  const totalHhInView = visibleRecords.reduce((s, r) => s + (Number(r.total_hh) || 0), 0);

  const selectedDownloadFormatsLabel = useMemo(() => {
    const arr: string[] = [];
    if (refreshDownloadExcel) arr.push('Excel');
    if (refreshDownloadPdf) arr.push('PDF');
    if (refreshDownloadWord) arr.push('Word');
    return arr;
  }, [refreshDownloadExcel, refreshDownloadPdf, refreshDownloadWord]);

  const renderRecordCard = (rec: DailyRecordRow) => {
    const isChecked = Boolean(selectedIds[rec.id]);
    const isFinal = rec.record_status === 'FINAL';
    const isAuditOpen = Boolean(expandedAuditIds[rec.id]);
    const rawGrid = rec.raw_grid && Array.isArray(rec.raw_grid.headers) ? rec.raw_grid : null;
    const progress = parseProgressSummary(rec.beneficiary_status);
    const verifiedCount = progress?.verified || 0;
    const isZero = isZeroOrBlankRecord(rec);
    const items = Array.isArray(rec.item_lines) ? rec.item_lines : [];
    const mappedItems = items.filter((it) => it.routing_source !== 'UNMAPPED');
    const unmappedItems = items.filter((it) => it.routing_source === 'UNMAPPED');
    const syncedLabel = formatSyncedGmt6(rec.updated_at);
    const syncedAge = formatRelativeAge(rec.updated_at, nowMs);

    return (
      <div
        key={rec.id}
        className={`transition ${
          verifiedCount > 0 ? 'border-l-4 border-l-amber-500' : ''
        } ${
          isChecked
            ? 'bg-indigo-50/45'
            : verifiedCount > 0
            ? 'bg-amber-50/25 hover:bg-amber-50/45'
            : isZero
            ? 'bg-slate-50/60 hover:bg-slate-100/60'
            : 'bg-white hover:bg-slate-50/60'
        }`}
      >
        <div className="p-3.5 sm:p-4">
          <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
            <div className="flex items-start gap-2.5 sm:gap-3 min-w-0 flex-1">
              <input
                type="checkbox"
                checked={isChecked}
                onChange={() => setSelectedIds((prev) => ({ ...prev, [rec.id]: !prev[rec.id] }))}
                className="mt-1 w-4 h-4 accent-indigo-600 cursor-pointer shrink-0"
              />

              <div className="space-y-2 min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`text-[10px] font-black px-2 py-0.5 rounded-full uppercase ${
                      isFinal ? 'bg-emerald-600 text-white' : 'bg-amber-400 text-slate-950'
                    }`}
                  >
                    {rec.record_status}
                  </span>
                  <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-slate-900 text-cyan-300">
                    {formatDateDMY(rec.report_date)}
                  </span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 break-words">
                    {dpNameById(rec.distribution_point_id)}
                  </span>
                  {rec.manifest_type && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-sky-50 text-sky-900 border border-sky-200 break-words">
                      {rec.manifest_type}
                    </span>
                  )}
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                    {rec.source_type}
                  </span>
                  {isZero && (
                    <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 border border-slate-300">
                      0 / Blank
                    </span>
                  )}
                  {verifiedCount > 0 && (
                    <span
                      title={`${verifiedCount} HH verified on GDT but NOT marked Delivered yet`}
                      className="inline-flex items-center gap-1 text-[10px] font-black px-2.5 py-0.5 rounded-full bg-amber-500 text-slate-950 border border-amber-600 shadow-2xs"
                    >
                      <ShieldAlert size={11} className="shrink-0" />
                      <span>Verified Alert: {verifiedCount.toLocaleString()} Not Delivered</span>
                    </span>
                  )}
                  {rec.total_check_status === 'matched' && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-black px-2 py-0.5 rounded-full bg-teal-50 text-teal-800 border border-teal-200">
                      <CheckCircle2 size={10} /> Total Verified
                    </span>
                  )}
                  {rec.total_check_status === 'mismatch' && (
                    <span
                      className="inline-flex items-center gap-1 text-[10px] font-black px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 border border-rose-300"
                      title={rec.total_check_notes || ''}
                    >
                      <AlertTriangle size={10} /> Mismatch
                    </span>
                  )}
                  {unmappedItems.length > 0 && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-100 text-amber-950 border border-amber-400">
                      <AlertTriangle size={10} /> {unmappedItems.length} Unmapped
                    </span>
                  )}
                </div>

                <div>
                  <h4 className="text-xs sm:text-sm font-black text-slate-900 leading-snug break-words [overflow-wrap:anywhere]">
                    {rec.manifest_name}
                  </h4>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-500 font-semibold">
                    <span className="break-words [overflow-wrap:anywhere]">
                      {rec.report_name}
                      {rec.manifest_created_date
                        ? ` • Manifest Date: ${rec.manifest_created_date}`
                        : ''}
                      {rec.source_file_name ? ` • File: ${rec.source_file_name}` : ''}
                      {rawGrid ? ` • Raw Rows: ${rawGrid.dataRows?.length || 0}` : ''}
                    </span>

                    {syncedLabel && (
                      <span className="inline-flex flex-wrap items-center gap-1.5 text-[10.5px] text-slate-600">
                        <span className="hidden sm:inline text-slate-300">•</span>
                        <span className="inline-flex items-center gap-1 font-bold text-slate-700">
                          <Clock size={11} className="text-cyan-600 shrink-0" />
                          <span>Synced: {syncedLabel}</span>
                        </span>
                        {syncedAge && (
                          <span
                            className={`text-[9.5px] font-black px-1.5 py-0.5 rounded-full border ${
                              syncedAge.tone === 'fresh'
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                : syncedAge.tone === 'today'
                                ? 'bg-sky-50 text-sky-800 border-sky-200'
                                : 'bg-slate-100 text-slate-600 border-slate-200'
                            }`}
                          >
                            {syncedAge.label}
                          </span>
                        )}
                      </span>
                    )}
                  </div>
                </div>

                {items.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {mappedItems.map((it, idx) => (
                      <span
                        key={`m-${idx}`}
                        title={`From GDT "${it.raw_column}" via ${
                          RULE_BADGE_MAP[it.routing_source]?.label || it.routing_source
                        }`}
                        className="inline-flex flex-wrap items-center gap-1.5 px-2.5 py-1 rounded-xl border border-emerald-200 bg-emerald-50/75 text-emerald-950 text-[11px] font-bold break-words"
                      >
                        <CheckCircle2 size={11} className="text-emerald-600 shrink-0" />
                        <span className="break-words">{it.product_name}</span>
                        <span className="px-1.5 py-0.2 rounded bg-slate-900 text-white font-mono text-[10px]">
                          {it.qty.toLocaleString()}
                        </span>
                        <span className="text-[10px] text-violet-700 font-extrabold">
                          ({it.item_hh} HH)
                        </span>
                      </span>
                    ))}

                    {unmappedItems.map((it, idx) => (
                      <button
                        key={`u-${idx}`}
                        type="button"
                        onClick={() => openInlineRerouteModal(rec, it)}
                        title="Unmapped GDT column — click once to connect to a Warehouse Product"
                        className="inline-flex flex-wrap items-center gap-1.5 px-2.5 py-1 rounded-xl border-2 border-amber-400 bg-amber-50 hover:bg-amber-100 text-amber-950 text-[11px] font-extrabold transition cursor-pointer text-left"
                      >
                        <Link2 size={11} className="text-amber-700 shrink-0" />
                        <span className="font-mono text-[10px] break-all">{it.raw_column}</span>
                        <span>→ Connect</span>
                        <span className="px-1.5 py-0.2 rounded bg-amber-800 text-white font-mono text-[10px]">
                          {it.qty.toLocaleString()}
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                {progress && (
                  <div
                    className={`mt-1.5 p-2.5 rounded-xl border space-y-1.5 max-w-2xl ${
                      verifiedCount > 0
                        ? 'bg-amber-50/80 border-amber-300'
                        : 'bg-slate-50 border-slate-200/90'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5 text-[10.5px] font-bold">
                      <span className="inline-flex items-center gap-1 text-slate-700 uppercase font-black">
                        <BarChart3 size={12} className="text-indigo-600 shrink-0" />
                        <span>Progress</span>
                      </span>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="text-emerald-700">
                          Del: <strong>{progress.delivered.toLocaleString()}</strong>
                        </span>
                        <span className="text-amber-700">
                          Pend: <strong>{progress.pending.toLocaleString()}</strong>
                        </span>
                        {verifiedCount > 0 && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-500 text-amber-950 font-black">
                            <AlertTriangle size={11} className="text-amber-700 shrink-0" />
                            <span>Verified (Not Delivered): {verifiedCount.toLocaleString()}</span>
                          </span>
                        )}
                        {progress.extras.map((ex, i) => (
                          <span key={i} className="text-slate-600">
                            {ex.label}: <strong>{ex.count.toLocaleString()}</strong>
                          </span>
                        ))}
                        <span className="px-1.5 py-0.5 rounded bg-slate-900 text-white font-mono text-[10px]">
                          {progress.pct}% / {progress.total.toLocaleString()}
                        </span>
                      </div>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-200 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 transition-all"
                        style={{ width: `${progress.pct}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full lg:w-auto shrink-0">
              <div className="px-3 py-2 rounded-2xl bg-violet-950 text-white text-center sm:min-w-[78px] shadow-xs">
                <span className="block text-[9px] font-black uppercase text-violet-300">
                  Total HH
                </span>
                <span className="text-base sm:text-lg font-black tabular-nums">
                  {Number(rec.total_hh || 0).toLocaleString()}
                </span>
              </div>

              <div className="px-3 py-2 rounded-2xl bg-slate-950 text-white text-center sm:min-w-[88px] shadow-xs">
                <span className="block text-[9px] font-black uppercase text-emerald-300">
                  Total Units
                </span>
                <span className="text-base sm:text-lg font-black tabular-nums text-emerald-300">
                  {Number(rec.total_qty || 0).toLocaleString()}
                </span>
              </div>

              <button
                type="button"
                onClick={() =>
                  setExpandedAuditIds((prev) => ({ ...prev, [rec.id]: !prev[rec.id] }))
                }
                className={`inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl border text-[11px] font-black transition cursor-pointer ${
                  isAuditOpen
                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                    : 'bg-indigo-50 hover:bg-indigo-100 text-indigo-900 border-indigo-200'
                }`}
                title="Inspect full extracted GDT Raw Table side-by-side with Final Mapped Audit"
              >
                <Eye size={12} className="shrink-0" />
                <span>{isAuditOpen ? 'Hide Audit' : 'Raw & Audit'}</span>
              </button>

              <button
                type="button"
                disabled={hasRunningRefreshJobs || isIngestingRefresh || isTriggeringRefresh}
                onClick={() =>
                  setRefreshConfirm({
                    mode: 'single',
                    ids: [rec.id],
                    label: `${rec.manifest_name} (${formatDateDMY(rec.report_date)})`,
                  })
                }
                title="Re-scan this manifest from GDT portal (and optionally re-download Excel/PDF/Word)"
                className="inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-xl bg-cyan-50 hover:bg-cyan-100 text-cyan-900 border border-cyan-300 text-[11px] font-black disabled:opacity-40 cursor-pointer"
              >
                <RefreshCw size={12} className="shrink-0" />
                <span>Refresh</span>
              </button>
            </div>
          </div>
        </div>

        {isAuditOpen && (
          <div className="px-3 sm:px-4 pb-3.5 sm:pb-4 pt-3 bg-slate-100/80 border-t border-slate-200 space-y-3">
            <div
              className={`px-3 py-2 rounded-xl border text-[11px] font-bold flex flex-wrap items-center justify-between gap-2 ${
                rec.total_check_status === 'matched'
                  ? 'bg-teal-50 border-teal-200 text-teal-900'
                  : rec.total_check_status === 'mismatch'
                  ? 'bg-rose-50 border-rose-300 text-rose-900'
                  : 'bg-white border-slate-200 text-slate-700'
              }`}
            >
              <span className="break-words [overflow-wrap:anywhere]">
                {rec.total_check_status === 'matched'
                  ? '✓ Cross-Check Passed: '
                  : rec.total_check_status === 'mismatch'
                  ? '⚠ Cross-Check Alert: '
                  : 'ℹ Audit Note: '}
                {rec.total_check_notes || 'No GDT Total row available for cross-check.'}
              </span>
              <span className="text-[10px] font-mono text-slate-500">
                ID: {rec.id.slice(0, 8)} • {syncedLabel || rec.updated_at}
              </span>
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 items-start">
              <div className="xl:col-span-6 min-w-0 bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs">
                <div className="px-3 sm:px-3.5 py-2 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-1.5 text-[11px] font-black">
                  <span className="inline-flex items-center gap-1.5">
                    <Table2 size={13} className="text-cyan-300 shrink-0" />
                    <span>Original GDT Report (Raw Table)</span>
                  </span>
                  {rawGrid && (
                    <span className="text-[10px] font-mono text-slate-300">
                      {rawGrid.headers.length} Cols × {rawGrid.dataRows?.length || 0} Row(s)
                    </span>
                  )}
                </div>

                {!rawGrid || rawGrid.headers.length === 0 ? (
                  <div className="p-5 text-center text-xs text-slate-500 font-semibold">
                    No raw table grid stored for this record (e.g. Summary-Synced or
                    Beneficiary-only record).
                  </div>
                ) : (
                  <div className="overflow-x-auto max-h-72 overflow-y-auto custom-scrollbar">
                    <table className="w-full text-left border-collapse text-[11px]">
                      <thead className="bg-slate-100 border-b border-slate-200 sticky top-0 z-10">
                        <tr>
                          {rawGrid.headers.map((h, i) => (
                            <th
                              key={i}
                              className="py-2 px-2.5 font-black text-slate-700 whitespace-nowrap border-r border-slate-200/70 last:border-r-0"
                            >
                              {h || `Col ${i + 1}`}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {(rawGrid.dataRows || []).map((row, rIdx) => (
                          <tr key={rIdx} className="hover:bg-slate-50">
                            {rawGrid.headers.map((_h, cIdx) => (
                              <td
                                key={cIdx}
                                className="py-1.5 px-2.5 text-slate-800 font-medium whitespace-nowrap border-r border-slate-100 last:border-r-0"
                              >
                                {row[cIdx] || ''}
                              </td>
                            ))}
                          </tr>
                        ))}
                        {rawGrid.totalRow && rawGrid.totalRow.length > 0 && (
                          <tr className="bg-amber-50/90 border-t-2 border-amber-300 font-black text-slate-950">
                            {rawGrid.headers.map((_h, cIdx) => (
                              <td
                                key={cIdx}
                                className="py-2 px-2.5 whitespace-nowrap border-r border-amber-200/70 last:border-r-0"
                              >
                                {rawGrid.totalRow?.[cIdx] || ''}
                              </td>
                            ))}
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className="xl:col-span-6 min-w-0 bg-white rounded-xl border border-emerald-200 overflow-hidden shadow-2xs">
                <div className="px-3 sm:px-3.5 py-2 bg-emerald-950 text-white flex flex-wrap items-center justify-between gap-1.5 text-[11px] font-black">
                  <span className="inline-flex items-center gap-1.5">
                    <CheckCircle2 size={13} className="text-emerald-300 shrink-0" />
                    <span>Final Mapped Audit ({items.length})</span>
                  </span>
                  <span className="text-[10px] font-mono text-emerald-200">
                    HH: {rec.total_hh} • Qty: {rec.total_qty.toLocaleString()}
                  </span>
                </div>

                {items.length === 0 ? (
                  <div className="p-5 text-center text-xs text-slate-500 font-semibold">
                    No distributed product rows extracted for this date.
                  </div>
                ) : (
                  <>
                    <div className="md:hidden p-2.5 space-y-2 max-h-72 overflow-y-auto custom-scrollbar">
                      {items.map((it, idx) => {
                        const ruleMeta = RULE_BADGE_MAP[it.routing_source] || {
                          label: it.routing_source,
                          cls: 'bg-slate-100 text-slate-700 border-slate-200',
                        };
                        const isUnmapped = it.routing_source === 'UNMAPPED';

                        return (
                          <div
                            key={idx}
                            className={`p-2.5 rounded-xl border space-y-1.5 text-[11px] ${
                              isUnmapped
                                ? 'bg-amber-50/70 border-amber-300'
                                : 'bg-slate-50/70 border-slate-200'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0 flex-1">
                                <span className="text-[10px] font-mono font-bold text-slate-500 block break-words">
                                  Col: {it.raw_column}
                                </span>
                                <span className="font-black text-slate-900 break-words leading-snug block">
                                  {isUnmapped ? (
                                    <span className="text-amber-800 italic">Not Connected</span>
                                  ) : (
                                    <>
                                      {it.product_name}
                                      {it.product_code ? ` [${it.product_code}]` : ''}
                                    </>
                                  )}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => openInlineRerouteModal(rec, it)}
                                className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-600 hover:text-indigo-700 cursor-pointer shrink-0"
                                title="Edit product connection"
                              >
                                <Pencil size={12} />
                              </button>
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1 border-t border-slate-200/70">
                              <span
                                className={`text-[9.5px] font-black px-2 py-0.5 rounded-full border ${ruleMeta.cls}`}
                              >
                                {ruleMeta.label}
                              </span>
                              <span className="font-mono font-black text-emerald-700">
                                {it.qty.toLocaleString()} qty •{' '}
                                <span className="text-violet-800">{it.item_hh} HH</span>
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <div className="hidden md:block overflow-x-auto max-h-72 overflow-y-auto custom-scrollbar">
                      <table className="w-full text-left border-collapse text-[11px]">
                        <thead className="bg-emerald-50/90 border-b border-emerald-200 sticky top-0 z-10 text-[10px] font-black uppercase text-emerald-900">
                          <tr>
                            <th className="py-2 px-2.5">GDT Column</th>
                            <th className="py-2 px-2.5">Mapped WH Product</th>
                            <th className="py-2 px-2.5 text-right">Qty</th>
                            <th className="py-2 px-2.5 text-right">Item HH</th>
                            <th className="py-2 px-2.5">Rule Used</th>
                            <th className="py-2 px-2 text-center w-12">Edit</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {items.map((it, idx) => {
                            const ruleMeta = RULE_BADGE_MAP[it.routing_source] || {
                              label: it.routing_source,
                              cls: 'bg-slate-100 text-slate-700 border-slate-200',
                            };
                            const isUnmapped = it.routing_source === 'UNMAPPED';

                            return (
                              <tr
                                key={idx}
                                className={isUnmapped ? 'bg-amber-50/70' : 'hover:bg-slate-50'}
                              >
                                <td className="py-2 px-2.5 font-mono font-bold text-slate-700">
                                  {it.raw_column}
                                </td>
                                <td className="py-2 px-2.5 font-extrabold text-slate-900 break-words">
                                  {isUnmapped ? (
                                    <span className="text-amber-800 italic">Not Connected</span>
                                  ) : (
                                    <>
                                      {it.product_name}
                                      {it.product_code ? (
                                        <span className="ml-1 text-[10px] font-mono text-slate-500">
                                          [{it.product_code}]
                                        </span>
                                      ) : null}
                                    </>
                                  )}
                                </td>
                                <td className="py-2 px-2.5 text-right font-mono font-black text-emerald-700">
                                  {it.qty.toLocaleString()}
                                </td>
                                <td className="py-2 px-2.5 text-right font-mono font-bold text-violet-800">
                                  {it.item_hh}
                                </td>
                                <td className="py-2 px-2.5">
                                  <span
                                    className={`inline-block text-[9.5px] font-black px-2 py-0.5 rounded-full border whitespace-nowrap ${ruleMeta.cls}`}
                                  >
                                    {ruleMeta.label}
                                  </span>
                                </td>
                                <td className="py-2 px-2 text-center">
                                  <button
                                    type="button"
                                    onClick={() => openInlineRerouteModal(rec, it)}
                                    title="Override or change mapped Warehouse Product"
                                    className="p-1 rounded-lg text-slate-500 hover:text-indigo-700 hover:bg-indigo-50 cursor-pointer"
                                  >
                                    <Pencil size={12} />
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  };

  const allRefreshLogs = refreshJobs.flatMap((j) =>
    (j.logs || []).map((l) => ({
      time: l.time,
      message: `[${j.site_name} ${j.report_date}] ${l.message}`,
    }))
  );

  const isTodayActive =
    !allDatesActive && dateMode === 'single' && fromDate === todayGmt6;
  const isYesterdayActive =
    !allDatesActive && dateMode === 'single' && fromDate === yesterdayGmt6;
  const isThisMonthActive =
    !allDatesActive &&
    dateMode === 'range' &&
    fromDate === thisMonthBounds.start &&
    toDate === todayGmt6;
  const isLastMonthActive =
    !allDatesActive &&
    dateMode === 'range' &&
    fromDate === lastMonthBounds.start &&
    toDate === lastMonthBounds.end;

  return (
    <div className="space-y-3.5 sm:space-y-4 min-w-0 max-w-full">
      {/* Filter & Lazy-Load Control Bar */}
      <div className="relative z-20 bg-white rounded-2xl border border-slate-200 p-3 sm:p-4 shadow-sm space-y-3">
        {/* Unified 5 Quick Presets + Switch Date Range + Category Pills */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => handleQuickSingleDate(todayGmt6)}
              className={`px-2.5 sm:px-3 py-1.5 rounded-xl text-[11px] sm:text-xs font-extrabold border transition cursor-pointer ${
                isTodayActive
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
              }`}
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => handleQuickSingleDate(yesterdayGmt6)}
              className={`px-2.5 sm:px-3 py-1.5 rounded-xl text-[11px] sm:text-xs font-extrabold border transition cursor-pointer ${
                isYesterdayActive
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-indigo-50 text-indigo-800 border-indigo-200 hover:bg-indigo-100'
              }`}
            >
              Yesterday
            </button>
            <button
              type="button"
              onClick={() => handleQuickRange(thisMonthBounds.start, todayGmt6)}
              className={`px-2.5 sm:px-3 py-1.5 rounded-xl text-[11px] sm:text-xs font-extrabold border transition cursor-pointer ${
                isThisMonthActive
                  ? 'bg-cyan-700 text-white border-cyan-700'
                  : 'bg-cyan-50 text-cyan-900 border-cyan-200 hover:bg-cyan-100'
              }`}
            >
              This Month
            </button>
            <button
              type="button"
              onClick={() => handleQuickRange(lastMonthBounds.start, lastMonthBounds.end)}
              className={`px-2.5 sm:px-3 py-1.5 rounded-xl text-[11px] sm:text-xs font-extrabold border transition cursor-pointer ${
                isLastMonthActive
                  ? 'bg-violet-700 text-white border-violet-700'
                  : 'bg-violet-50 text-violet-900 border-violet-200 hover:bg-violet-100'
              }`}
            >
              Last Month
            </button>

            <AvailableDatesDropdown
              store="daily"
              isActive={allDatesActive}
              onSelectSingleDate={handleQuickSingleDate}
              onSelectDateRange={handleQuickRange}
              onSelectAllTime={handleLoadAllDates}
            />

            <button
              type="button"
              onClick={handleToggleDateMode}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] sm:text-xs font-extrabold border transition cursor-pointer ${
                dateMode === 'range'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              <Calendar size={12} className="shrink-0" />
              <span>{dateMode === 'single' ? 'Date Range' : 'Single Day'}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1">
            {CATEGORY_TABS.map((cat) => (
              <button
                key={cat.key}
                type="button"
                onClick={() => {
                  setCategoryFilter(cat.key);
                  if (hasLoadedOnce) loadDailyRecords({ category: cat.key });
                }}
                className={`px-2.5 py-1 rounded-lg text-[10.5px] sm:text-[11px] font-bold border transition cursor-pointer ${
                  categoryFilter === cat.key
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>
        </div>

        {/* Row 1: Single Day (Default) OR Date Range + Load Data Button */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 sm:gap-3 items-end">
          <div className={`${dateMode === 'range' ? 'md:col-span-4' : 'md:col-span-8'} min-w-0`}>
            <SportyDatePicker
              label={dateMode === 'range' ? 'From Date (GMT+6)' : 'Report Date (GMT+6)'}
              value={fromDate}
              onChange={(d) => {
                setFromDate(d);
                setAllDatesActive(false);
                if (dateMode === 'single') {
                  setToDate(d);
                } else if (toDate && d && d > toDate) {
                  setToDate(d);
                }
              }}
              allowClear={dateMode === 'range'}
            />
          </div>

          {dateMode === 'range' && (
            <div className="md:col-span-4 min-w-0">
              <SportyDatePicker
                label="To Date (GMT+6)"
                value={toDate}
                onChange={(d) => {
                  setToDate(d);
                  setAllDatesActive(false);
                  if (fromDate && d && d < fromDate) setFromDate(d);
                }}
                allowClear
                align="right"
              />
            </div>
          )}

          <div className="md:col-span-4 min-w-0">
            <button
              type="button"
              onClick={() => loadDailyRecords()}
              disabled={isLoading}
              className="w-full py-2.5 px-4 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white font-black text-xs shadow-sm flex items-center justify-center gap-1.5 h-[44px] sm:h-[46px] disabled:opacity-50 cursor-pointer"
            >
              {isLoading ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
              <span>{hasLoadedOnce ? 'Reload Data' : 'Load Data'}</span>
            </button>
          </div>
        </div>

        {/* Row 2: Status + DP + Target PC + Search */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 items-end">
          <div className="lg:col-span-3 min-w-0">
            <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
              Status
            </label>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'TEST' | 'FINAL')}
              className="w-full min-w-0 max-w-full px-3 py-2.5 rounded-2xl border-2 border-slate-200 bg-white text-xs font-bold cursor-pointer"
            >
              <option value="ALL">All (TEST + FINAL)</option>
              <option value="TEST">TEST (Draft) Only</option>
              <option value="FINAL">FINAL Only</option>
            </select>
          </div>
          <div className="lg:col-span-3 min-w-0">
            <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
              Distribution Point
            </label>
            <select
              value={dpFilter}
              onChange={(e) => setDpFilter(e.target.value)}
              className="w-full min-w-0 max-w-full px-3 py-2.5 rounded-2xl border-2 border-slate-200 bg-white text-xs font-bold cursor-pointer"
            >
              <option value="ALL">All DPs</option>
              {dps.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
          <div className="lg:col-span-3 min-w-0">
            <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
              Refresh Worker PC ({onlineWorkers.length} Online)
            </label>
            <select
              value={refreshTargetWorker}
              onChange={(e) => setRefreshTargetWorker(e.target.value)}
              className="w-full min-w-0 max-w-full px-3 py-2.5 rounded-2xl border-2 border-cyan-200 bg-cyan-50/30 text-xs font-bold cursor-pointer"
            >
              <option value="AUTO">Auto (Any Free PC)</option>
              {workers.map((w) => (
                <option key={w.worker_id} value={w.worker_id}>
                  {w.worker_name} ({String(w.status || 'offline').toUpperCase()})
                </option>
              ))}
            </select>
          </div>
          <div className="lg:col-span-3 min-w-0">
            <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
              Search
            </label>
            <div className="relative w-full min-w-0">
              <Search
                size={13}
                className="text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') loadDailyRecords();
                }}
                placeholder="Manifest, type, file..."
                className="w-full min-w-0 pl-8 pr-2.5 py-2.5 rounded-2xl border-2 border-slate-200 bg-white text-xs font-bold outline-none focus:border-emerald-500"
              />
            </div>
          </div>
        </div>

        {/* Row 3: Refresh File Export Options (Save Excel / Save PDF / Save Word — overwrites old PC & Cloud copy) */}
        <div className="pt-2.5 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1.5 text-[11px] font-black text-slate-600">
            <Download size={13} className="text-cyan-600 shrink-0" />
            <span>On Refresh, Also Re-Download &amp; Replace File:</span>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] sm:text-xs font-bold text-slate-700">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={refreshDownloadExcel}
                onChange={(e) => setRefreshDownloadExcel(e.target.checked)}
                className="accent-emerald-600"
              />
              <span>Save Excel</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={refreshDownloadPdf}
                onChange={(e) => setRefreshDownloadPdf(e.target.checked)}
                className="accent-rose-600"
              />
              <span>Save PDF</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={refreshDownloadWord}
                onChange={(e) => setRefreshDownloadWord(e.target.checked)}
                className="accent-sky-600"
              />
              <span>Save Word</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={refreshShowBrowser}
                onChange={(e) => setRefreshShowBrowser(e.target.checked)}
                className="accent-slate-900"
              />
              <span>Show Browser</span>
            </label>
          </div>
        </div>
      </div>

      {inlineError && (
        <div className="px-3.5 py-3 rounded-xl bg-rose-50 border border-rose-300 text-rose-900 text-xs font-bold flex items-start justify-between gap-2">
          <span className="break-words [overflow-wrap:anywhere]">⚠️ {inlineError}</span>
          <button
            type="button"
            onClick={() => setInlineError('')}
            className="font-black cursor-pointer shrink-0"
          >
            ✕
          </button>
        </div>
      )}

      {/* TOP VERIFIED ALERT SUMMARY BANNER */}
      {hasLoadedOnce && loadedStats.verifiedManifestCount > 0 && (
        <div className="px-3.5 sm:px-4 py-3 rounded-2xl bg-gradient-to-r from-amber-50 via-orange-50 to-amber-50 border-2 border-amber-400 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
          <div className="flex items-start sm:items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center shrink-0">
              <ShieldAlert size={17} />
            </span>
            <div className="min-w-0">
              <p className="font-black text-amber-950 leading-snug">
                Verified Alert: {loadedStats.verifiedTotalHh.toLocaleString()} HH Verified (Not
                Delivered) across {loadedStats.verifiedManifestCount} manifest(s)!
              </p>
              <p className="text-[11px] font-semibold text-amber-800 leading-snug">
                These beneficiaries were verified on GDT but not yet marked Delivered — filter or
                select them to follow up or refresh.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setOnlyVerifiedAlert((v) => !v)}
              className={`px-3 py-1.5 rounded-xl font-black text-[11px] border transition cursor-pointer ${
                onlyVerifiedAlert
                  ? 'bg-amber-600 text-white border-amber-600'
                  : 'bg-white text-amber-950 border-amber-400 hover:bg-amber-100'
              }`}
            >
              {onlyVerifiedAlert
                ? '✓ Showing Verified Only'
                : `Filter Verified (${loadedStats.verifiedManifestCount})`}
            </button>
            <button
              type="button"
              onClick={handleSelectVerifiedAlerts}
              className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-amber-300 font-black text-[11px] cursor-pointer"
            >
              Select Verified ({loadedStats.verifiedManifestCount})
            </button>
          </div>
        </div>
      )}

      {/* LIVE REFRESH WORKER CONSOLE */}
      {refreshJobs.length > 0 && (
        <div className="bg-slate-950 text-slate-100 rounded-2xl border border-cyan-800/70 p-3.5 sm:p-4 shadow-lg space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2 font-mono font-bold">
              <Terminal size={15} className="text-cyan-400 shrink-0" />
              <span className="text-cyan-300">
                Live Refresh Console ({refreshJobs.length} Batch Job(s))
              </span>
              {(hasRunningRefreshJobs || isIngestingRefresh) && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 text-[10px]">
                  <Loader2 size={11} className="animate-spin" />
                  <span>{isIngestingRefresh ? 'Updating...' : 'Scanning GDT...'}</span>
                </span>
              )}
              {!hasRunningRefreshJobs && !isIngestingRefresh && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px]">
                  <CheckCircle2 size={11} /> Completed
                </span>
              )}
            </div>

            {!hasRunningRefreshJobs && !isIngestingRefresh && (
              <button
                type="button"
                onClick={() => setRefreshJobs([])}
                className="text-xs text-slate-400 hover:text-white font-bold cursor-pointer"
              >
                Clear Console
              </button>
            )}
          </div>

          <div className="max-h-44 overflow-y-auto space-y-1 font-mono text-[11px] sm:text-[11.5px] text-slate-200 custom-scrollbar">
            {allRefreshLogs.map((l, idx) => (
              <div key={idx} className="[overflow-wrap:anywhere]">
                <span className="text-slate-500">[{l.time}]</span> {l.message}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Lazy State Before First Click */}
      {!hasLoadedOnce ? (
        <div className="bg-white rounded-2xl border-2 border-dashed border-slate-300 p-6 sm:p-10 text-center space-y-3 shadow-sm">
          <p className="text-3xl">⚡</p>
          <h3 className="text-sm font-black text-slate-900">
            Lightweight Lazy Mode — Pick a Date or Open &ldquo;All Dates ▾&rdquo;
          </h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
            Select a single date (or switch to Date Range) and press <strong>Load Data</strong>,
            or click <strong>All Dates ▾</strong> above to browse saved days grouped by Month-Year.
          </p>
          <div className="flex flex-col sm:flex-row flex-wrap justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => handleQuickSingleDate(todayGmt6)}
              className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black shadow-sm cursor-pointer"
            >
              Load Today&apos;s Daily Data
            </button>
            <button
              type="button"
              onClick={handleLoadAllDates}
              className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black shadow-sm cursor-pointer"
            >
              Load All Saved Dates
            </button>
          </div>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden min-w-0">
          {/* Bulk Action Bar */}
          <div className="p-3 sm:px-4 sm:py-3 bg-slate-900 text-white flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-2 font-black cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={allChecked}
                  onChange={toggleSelectAll}
                  className="w-4 h-4 accent-emerald-400 cursor-pointer shrink-0"
                />
                <span>
                  Select All ({visibleRecords.length}
                  {visibleRecords.length !== records.length ? ` / ${records.length}` : ''})
                </span>
              </label>

              <span className="px-2 py-0.5 rounded-full bg-violet-500/25 text-violet-200 border border-violet-400/40 font-bold text-[10.5px]">
                HH: {totalHhInView.toLocaleString()}
              </span>
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-200 border border-emerald-400/40 font-bold text-[10.5px]">
                Qty: {totalUnitsInView.toLocaleString()}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1.5 w-full lg:w-auto">
              <button
                type="button"
                disabled={
                  checkedIds.length === 0 ||
                  hasRunningRefreshJobs ||
                  isIngestingRefresh ||
                  isTriggeringRefresh
                }
                onClick={() =>
                  setRefreshConfirm({
                    mode: 'selected',
                    ids: checkedIds,
                    label: `${checkedIds.length} selected daily record(s)`,
                  })
                }
                className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-black text-[11px] disabled:opacity-40 cursor-pointer"
              >
                <RefreshCw size={12} className="shrink-0" />
                <span>Refresh ({checkedIds.length})</span>
              </button>

              <button
                type="button"
                disabled={
                  visibleRecords.length === 0 ||
                  hasRunningRefreshJobs ||
                  isIngestingRefresh ||
                  isTriggeringRefresh
                }
                onClick={() =>
                  setRefreshConfirm({
                    mode: 'all',
                    ids: visibleRecords.map((r) => r.id),
                    label: `ALL ${visibleRecords.length} visible daily record(s)`,
                  })
                }
                className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-black text-[11px] disabled:opacity-40 cursor-pointer"
              >
                <RefreshCw size={12} className="shrink-0" />
                <span>Refresh All ({visibleRecords.length})</span>
              </button>

              <button
                type="button"
                disabled={checkedIds.length === 0 || isMutating}
                onClick={handleMarkSelectedFinal}
                className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-[11px] disabled:opacity-40 cursor-pointer"
              >
                <ShieldCheck size={12} className="shrink-0" />
                <span>Final ({checkedIds.length})</span>
              </button>

              <button
                type="button"
                disabled={checkedIds.length === 0 || isMutating}
                onClick={() => setDeleteConfirm({ mode: 'selected', count: checkedIds.length })}
                className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-black text-[11px] disabled:opacity-40 cursor-pointer"
              >
                <Trash2 size={12} className="shrink-0" />
                <span>Delete ({checkedIds.length})</span>
              </button>

              <button
                type="button"
                disabled={visibleRecords.length === 0 || isMutating}
                onClick={() =>
                  setDeleteConfirm({ mode: 'all_filtered', count: visibleRecords.length })
                }
                className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-950 hover:bg-rose-900 border border-rose-500/60 text-rose-200 font-black text-[11px] disabled:opacity-40 cursor-pointer"
              >
                <Trash2 size={12} className="shrink-0" />
                <span>Delete All Filtered ({visibleRecords.length})</span>
              </button>
            </div>
          </div>

          {/* SMART DATA FILTER (0/Blank & Verified Alert) + 1-CLICK QUICK SELECT BAR */}
          {records.length > 0 && (
            <div className="p-3 sm:px-4 bg-slate-50 border-b border-slate-200 space-y-2.5 text-xs">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2 pb-2 border-b border-slate-200/80">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] font-black uppercase text-slate-500 mr-0.5">
                    Filter:
                  </span>
                  <button
                    type="button"
                    onClick={() => setZeroFilter('ALL')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold border transition cursor-pointer ${
                      zeroFilter === 'ALL'
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    All ({records.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setZeroFilter('NON_ZERO')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold border transition cursor-pointer ${
                      zeroFilter === 'NON_ZERO'
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-emerald-50 text-emerald-900 border-emerald-200 hover:bg-emerald-100'
                    }`}
                  >
                    With Data ({loadedStats.nonZeroCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => setZeroFilter('ZERO_ONLY')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold border transition cursor-pointer ${
                      zeroFilter === 'ZERO_ONLY'
                        ? 'bg-rose-600 text-white border-rose-600'
                        : 'bg-slate-100 text-slate-800 border-slate-300 hover:bg-rose-50 hover:text-rose-800'
                    }`}
                  >
                    0 / Blank Only ({loadedStats.zeroCount})
                  </button>

                  <label
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-extrabold border transition cursor-pointer select-none ${
                      onlyVerifiedAlert
                        ? 'bg-amber-500 text-slate-950 border-amber-600 shadow-2xs'
                        : loadedStats.verifiedManifestCount > 0
                        ? 'bg-amber-50 text-amber-950 border-amber-400 hover:bg-amber-100'
                        : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={onlyVerifiedAlert}
                      onChange={(e) => setOnlyVerifiedAlert(e.target.checked)}
                      className="accent-amber-700 shrink-0"
                    />
                    <ShieldAlert size={12} className="shrink-0" />
                    <span>Verified Alert ({loadedStats.verifiedManifestCount})</span>
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] font-black uppercase text-slate-500 mr-0.5">
                    Quick Select:
                  </span>
                  <button
                    type="button"
                    disabled={visibleZeroRecords.length === 0}
                    onClick={handleToggleZeroSelection}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold border transition disabled:opacity-40 cursor-pointer ${
                      anyVisibleZeroSelected
                        ? 'bg-rose-100 text-rose-900 border-rose-300 hover:bg-rose-200'
                        : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-100'
                    }`}
                    title="Select all 0/blank items to delete them, or unselect 0/blank items before refreshing"
                  >
                    {allVisibleZeroSelected || anyVisibleZeroSelected
                      ? `Unselect 0/Blank (${visibleZeroRecords.length})`
                      : `Select 0/Blank (${visibleZeroRecords.length})`}
                  </button>

                  <button
                    type="button"
                    disabled={visibleNonZeroRecords.length === 0}
                    onClick={handleSelectNonZeroOnly}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-extrabold border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 transition disabled:opacity-40 cursor-pointer"
                    title="Select only manifests with Qty/HH > 0 (omits all 0/blank records)"
                  >
                    Select Non-Zero ({visibleNonZeroRecords.length})
                  </button>

                  {visibleVerifiedRecords.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const next: Record<string, boolean> = {};
                        for (const r of visibleVerifiedRecords) next[r.id] = true;
                        setSelectedIds(next);
                      }}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-extrabold border border-amber-400 bg-amber-100 hover:bg-amber-200 text-amber-950 transition cursor-pointer"
                    >
                      Select Verified ({visibleVerifiedRecords.length})
                    </button>
                  )}
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="grid grid-cols-3 sm:inline-flex w-full sm:w-auto rounded-xl bg-white p-1 border border-slate-200 shadow-2xs gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setGroupViewMode('by_dp');
                      setCollapsedGroups({});
                    }}
                    className={`inline-flex items-center justify-center gap-1 px-2 sm:px-3 py-1.5 rounded-lg font-extrabold text-[11px] transition cursor-pointer ${
                      groupViewMode === 'by_dp'
                        ? 'bg-indigo-600 text-white'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <FolderTree size={12} className="shrink-0" />
                    <span>
                      By DP<span className="hidden md:inline"> (Collapsible)</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setGroupViewMode('by_type');
                      setCollapsedGroups({});
                    }}
                    className={`inline-flex items-center justify-center gap-1 px-2 sm:px-3 py-1.5 rounded-lg font-extrabold text-[11px] transition cursor-pointer ${
                      groupViewMode === 'by_type'
                        ? 'bg-emerald-600 text-white'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <Layers size={12} className="shrink-0" />
                    <span>
                      By Type<span className="hidden md:inline"> (Collapsible)</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setGroupViewMode('flat')}
                    className={`inline-flex items-center justify-center gap-1 px-2 sm:px-3 py-1.5 rounded-lg font-extrabold text-[11px] transition cursor-pointer ${
                      groupViewMode === 'flat'
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <List size={12} className="shrink-0" />
                    <span>
                      Flat<span className="hidden sm:inline"> List</span>
                    </span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={() => {
                      const anyOpen = visibleRecords.some((r) => expandedAuditIds[r.id]);
                      if (anyOpen) {
                        setExpandedAuditIds({});
                      } else {
                        const next: Record<string, boolean> = {};
                        for (const r of visibleRecords) next[r.id] = true;
                        setExpandedAuditIds(next);
                      }
                    }}
                    className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1 px-2.5 sm:px-3 py-1.5 rounded-lg bg-white border border-indigo-200 font-bold text-[11px] text-indigo-800 hover:bg-indigo-50 cursor-pointer"
                  >
                    <Eye size={12} className="shrink-0" />
                    <span>
                      {visibleRecords.some((r) => expandedAuditIds[r.id])
                        ? 'Hide Audits'
                        : 'Expand All Audits'}
                    </span>
                  </button>

                  {groupViewMode !== 'flat' && recordGroups.length > 0 && (
                    <button
                      type="button"
                      onClick={handleToggleCollapseAll}
                      className="flex-1 sm:flex-initial px-2.5 sm:px-3 py-1.5 rounded-lg bg-white border border-slate-300 font-bold text-[11px] text-slate-700 hover:bg-slate-100 cursor-pointer text-center"
                    >
                      {allGroupsCollapsed ? 'Expand Groups' : 'Collapse Groups'}
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {isLoading ? (
            <div className="p-10 sm:p-12 text-center text-slate-500 flex flex-col items-center gap-2">
              <Loader2 size={24} className="animate-spin text-emerald-600" />
              <span className="text-xs font-bold">Loading Daily Saved Store...</span>
            </div>
          ) : visibleRecords.length === 0 ? (
            <div className="p-8 sm:p-10 text-center text-xs font-bold text-slate-500 space-y-2">
              <p>
                {records.length > 0
                  ? 'No records match your current 0/Blank or Verified Alert filter.'
                  : 'No saved daily records found matching your current date/filter. Click All Dates ▾ above to jump to any date with saved entries.'}
              </p>
              {records.length > 0 && (zeroFilter !== 'ALL' || onlyVerifiedAlert) && (
                <button
                  type="button"
                  onClick={() => {
                    setZeroFilter('ALL');
                    setOnlyVerifiedAlert(false);
                  }}
                  className="px-3.5 py-1.5 rounded-xl bg-slate-900 text-white font-black cursor-pointer"
                >
                  Reset Sub-Filters (Show All {records.length})
                </button>
              )}
            </div>
          ) : groupViewMode === 'flat' ? (
            <div className="divide-y divide-slate-200">
              {visibleRecords.map(renderRecordCard)}
            </div>
          ) : (
            <div className="p-2.5 sm:p-3.5 space-y-2.5 sm:space-y-3 bg-slate-50/50">
              {recordGroups.map((grp) => {
                const isCollapsed = Boolean(collapsedGroups[grp.key]);
                const checkedInGrp = grp.items.filter((r) => selectedIds[r.id]).length;
                const allInGrpChecked =
                  grp.items.length > 0 && checkedInGrp === grp.items.length;
                const grpUnits = grp.items.reduce((s, r) => s + (Number(r.total_qty) || 0), 0);
                const grpVerified = grp.items.reduce(
                  (s, r) => s + getRecordVerifiedCount(r),
                  0
                );

                return (
                  <div
                    key={grp.key}
                    className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-xs"
                  >
                    <div className="px-3 sm:px-4 py-2.5 bg-slate-100/90 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() =>
                          setCollapsedGroups((prev) => ({ ...prev, [grp.key]: !prev[grp.key] }))
                        }
                        className="flex items-start sm:items-center gap-1.5 font-black text-slate-900 text-left flex-1 min-w-0 cursor-pointer"
                      >
                        {isCollapsed ? (
                          <ChevronRight
                            size={15}
                            className="text-slate-500 shrink-0 mt-0.5 sm:mt-0"
                          />
                        ) : (
                          <ChevronDown
                            size={15}
                            className="text-indigo-600 shrink-0 mt-0.5 sm:mt-0"
                          />
                        )}
                        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                          <span className="break-words [overflow-wrap:anywhere] leading-snug">
                            {grp.label}
                          </span>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white border border-slate-300 text-slate-700 shrink-0">
                            {grp.items.length}
                          </span>
                          <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 shrink-0">
                            {grpUnits.toLocaleString()} qty
                          </span>
                          {grpVerified > 0 && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-500 text-slate-950 shrink-0">
                              <ShieldAlert size={10} /> {grpVerified} Verified
                            </span>
                          )}
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => toggleGroupCheckboxes(grp.items)}
                        className="px-2.5 py-1 rounded-lg bg-white border border-slate-300 text-[10.5px] sm:text-[11px] font-extrabold text-slate-700 hover:bg-indigo-50 cursor-pointer shrink-0"
                      >
                        {allInGrpChecked ? 'Uncheck' : `Check (${grp.items.length})`}
                      </button>
                    </div>

                    {!isCollapsed && (
                      <div className="divide-y divide-slate-200">
                        {grp.items.map(renderRecordCard)}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* LIVE REFRESH CONFIRMATION POPUP (INCLUDES SAVE EXCEL / PDF / WORD OPTIONS) */}
      {refreshConfirm && (
        <div
          className="fixed inset-0 z-[130] flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-3 sm:p-4"
          onClick={() => !isTriggeringRefresh && setRefreshConfirm(null)}
        >
          <div
            className="bg-white w-full max-w-md rounded-2xl shadow-2xl border border-cyan-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 sm:px-5 py-3.5 sm:py-4 bg-gradient-to-r from-slate-950 via-cyan-950 to-indigo-950 text-white flex items-center justify-between">
              <span className="font-black text-sm inline-flex items-center gap-1.5">
                <RefreshCw size={15} className="text-cyan-300 shrink-0" />
                Confirm Live GDT Refresh
              </span>
              <button
                type="button"
                disabled={isTriggeringRefresh}
                onClick={() => setRefreshConfirm(null)}
                className="p-1 rounded-lg bg-white/15 hover:bg-white/25 cursor-pointer"
              >
                <X size={15} />
              </button>
            </div>
            <div className="p-4 sm:p-5 space-y-3 text-xs text-slate-700">
              <p className="leading-relaxed break-words">
                Re-scan <strong>{refreshConfirm.label}</strong> directly from GDT portal using your
                online worker PC and re-apply all latest Visual Cube &amp; Combined Strategy rules?
              </p>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <span className="block text-[10px] font-black uppercase text-slate-600">
                  Re-Download &amp; Overwrite Report Files (PC + Cloud):
                </span>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 font-bold text-slate-800">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={refreshDownloadExcel}
                      onChange={(e) => setRefreshDownloadExcel(e.target.checked)}
                      className="accent-emerald-600"
                    />
                    <span>Save Excel</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={refreshDownloadPdf}
                      onChange={(e) => setRefreshDownloadPdf(e.target.checked)}
                      className="accent-rose-600"
                    />
                    <span>Save PDF</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={refreshDownloadWord}
                      onChange={(e) => setRefreshDownloadWord(e.target.checked)}
                      className="accent-sky-600"
                    />
                    <span>Save Word</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={refreshShowBrowser}
                      onChange={(e) => setRefreshShowBrowser(e.target.checked)}
                      className="accent-slate-900"
                    />
                    <span>Show Browser</span>
                  </label>
                </div>
                {selectedDownloadFormatsLabel.length > 0 && (
                  <p className="text-[10.5px] font-semibold text-emerald-800">
                    ✓ Will re-download <strong>{selectedDownloadFormatsLabel.join(', ')}</strong>{' '}
                    and replace existing file(s) in the date folder.
                  </p>
                )}
              </div>

              <p className="p-3 rounded-xl bg-cyan-50 border border-cyan-200 text-cyan-950 font-semibold">
                Each refreshed record keeps its current status (TEST stays TEST, FINAL stays FINAL)
                and alerts you with a summary popup once complete.
              </p>
              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={isTriggeringRefresh}
                  onClick={() => setRefreshConfirm(null)}
                  className="w-full sm:w-auto px-4 py-2 rounded-xl border border-slate-300 bg-white font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isTriggeringRefresh}
                  onClick={handleConfirmLiveRefresh}
                  className="w-full sm:w-auto px-5 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-700 text-white font-black inline-flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
                >
                  {isTriggeringRefresh && <Loader2 size={14} className="animate-spin" />}
                  <span>{isTriggeringRefresh ? 'Queuing...' : 'Start Live Refresh'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* INLINE PRODUCT RE-ROUTE MODAL */}
      {rerouteTarget && (
        <div
          className="fixed inset-0 z-[130] flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-3 sm:p-4"
          onClick={() => !savingReroute && setRerouteTarget(null)}
        >
          <div
            className="bg-white w-full max-w-lg rounded-2xl shadow-2xl border border-indigo-200 overflow-hidden flex flex-col max-h-[90vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 sm:px-5 py-3.5 sm:py-4 bg-slate-900 text-white flex items-center justify-between gap-2 shrink-0">
              <div className="min-w-0">
                <p className="text-[10px] font-black uppercase text-cyan-300">
                  Quick Product Connection
                </p>
                <h4 className="text-sm font-black mt-0.5 break-words [overflow-wrap:anywhere]">
                  &ldquo;{rerouteTarget.item.raw_column}&rdquo; → Warehouse Product
                </h4>
              </div>
              <button
                type="button"
                disabled={savingReroute}
                onClick={() => setRerouteTarget(null)}
                className="p-1 rounded-lg bg-white/15 hover:bg-white/25 cursor-pointer shrink-0"
              >
                <X size={15} />
              </button>
            </div>

            <div className="p-4 sm:p-5 space-y-3.5 text-xs overflow-y-auto custom-scrollbar">
              {inlineSuggestions.length > 0 && (
                <div className="p-3 rounded-xl bg-gradient-to-br from-emerald-50/80 to-indigo-50/70 border border-emerald-200 space-y-2">
                  <div className="flex items-center gap-1.5 text-[10.5px] font-black uppercase text-emerald-900">
                    <Sparkles size={13} className="text-amber-500 shrink-0" />
                    <span>Smart Suggested Products (Click to Select)</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {inlineSuggestions.map((sugg) => {
                      const picked = rerouteProductId === sugg.product.id;
                      return (
                        <button
                          key={sugg.product.id}
                          type="button"
                          onClick={() => setRerouteProductId(sugg.product.id)}
                          className={`px-2.5 py-1.5 rounded-xl border text-left transition cursor-pointer inline-flex flex-wrap items-center gap-1.5 ${
                            picked
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-white text-slate-800 border-emerald-300 hover:bg-emerald-50'
                          }`}
                        >
                          <span className="font-extrabold text-[11px] break-words">
                            {sugg.product.name}
                            {sugg.product.code ? ` [${sugg.product.code}]` : ''}
                          </span>
                          <span
                            className={`text-[9px] font-black px-1.5 py-0.5 rounded-full uppercase ${
                              picked
                                ? 'bg-white/20 text-white'
                                : 'bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            {sugg.reason}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <input
                  type="text"
                  value={rerouteSearch}
                  onChange={(e) => setRerouteSearch(e.target.value)}
                  placeholder="Search product by name or code..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 font-bold"
                />
                <select
                  value={rerouteProductId}
                  onChange={(e) => setRerouteProductId(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border-2 border-indigo-300 bg-white font-bold cursor-pointer"
                >
                  <option value="">-- Select Warehouse Product --</option>
                  {inlineManifestProducts.length > 0 && (
                    <optgroup label="★ Attached to This DP-Manifest">
                      {inlineManifestProducts.map((p) => (
                        <option key={p.id} value={p.id}>
                          ★ {p.name} {p.code ? `[${p.code}]` : ''}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  <optgroup label="All Warehouse Products">
                    {inlineOtherProducts.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} {p.code ? `[${p.code}]` : ''}
                      </option>
                    ))}
                  </optgroup>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="flex items-center gap-2 p-2.5 rounded-xl border border-slate-200 cursor-pointer hover:bg-slate-50 font-bold">
                  <input
                    type="radio"
                    name="inlineRerouteScope"
                    checked={rerouteScope === 'STRATEGY_DEFAULT'}
                    onChange={() => setRerouteScope('STRATEGY_DEFAULT')}
                    className="accent-emerald-600 shrink-0"
                  />
                  <span>Save as Strategy Default (All matching manifests)</span>
                </label>
                <label
                  className={`flex items-center gap-2 p-2.5 rounded-xl border border-slate-200 font-bold ${
                    rerouteTarget.record.manifest_id
                      ? 'cursor-pointer hover:bg-slate-50'
                      : 'opacity-50 cursor-not-allowed'
                  }`}
                >
                  <input
                    type="radio"
                    name="inlineRerouteScope"
                    disabled={!rerouteTarget.record.manifest_id}
                    checked={rerouteScope === 'MANIFEST_OVERRIDE'}
                    onChange={() => setRerouteScope('MANIFEST_OVERRIDE')}
                    className="accent-purple-600 shrink-0"
                  />
                  <span>Only Current Manifest Override</span>
                </label>
              </div>
            </div>

            <div className="px-4 sm:px-5 py-3 bg-slate-50 border-t border-slate-200 flex flex-col-reverse sm:flex-row sm:justify-end gap-2 shrink-0">
              <button
                type="button"
                disabled={savingReroute}
                onClick={() => setRerouteTarget(null)}
                className="w-full sm:w-auto px-4 py-2 rounded-xl border border-slate-300 bg-white font-bold text-xs cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingReroute || !rerouteProductId}
                onClick={handleSaveInlineReroute}
                className="w-full sm:w-auto px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs disabled:opacity-45 cursor-pointer"
              >
                {savingReroute ? 'Saving...' : 'Save Connection'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* EXPLICIT DELETE CONFIRMATION MODAL */}
      {deleteConfirm && (
        <div
          className="fixed inset-0 z-[130] flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-3 sm:p-4"
          onClick={() => !isMutating && setDeleteConfirm(null)}
        >
          <div
            className="bg-white w-full max-w-sm rounded-2xl shadow-2xl border border-rose-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 sm:px-5 py-3.5 sm:py-4 bg-rose-50 border-b border-rose-200 flex items-center justify-between">
              <span className="font-black text-rose-900 text-sm inline-flex items-center gap-1.5">
                <AlertTriangle size={16} className="shrink-0" />
                Confirm Delete
              </span>
              <button
                type="button"
                disabled={isMutating}
                onClick={() => setDeleteConfirm(null)}
                className="text-rose-700 font-bold cursor-pointer"
              >
                <X size={15} />
              </button>
            </div>
            <div className="p-4 sm:p-5 space-y-4 text-xs text-slate-700">
              <p className="leading-relaxed">
                {deleteConfirm.mode === 'all_filtered' ? (
                  <>
                    Move <strong>ALL {deleteConfirm.count}</strong> currently visible Daily Store
                    record(s) to Deleted Archive?
                  </>
                ) : (
                  <>
                    Move <strong>{deleteConfirm.count}</strong> selected Daily Store record(s) to
                    Deleted Archive?
                  </>
                )}
              </p>
              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
                <button
                  type="button"
                  disabled={isMutating}
                  onClick={() => setDeleteConfirm(null)}
                  className="w-full sm:w-auto px-4 py-2 rounded-xl border border-slate-300 bg-white font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isMutating}
                  onClick={handleExecuteDelete}
                  className="w-full sm:w-auto px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-black disabled:opacity-50 cursor-pointer"
                >
                  {isMutating ? 'Deleting...' : 'Yes, Move to Archive'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}