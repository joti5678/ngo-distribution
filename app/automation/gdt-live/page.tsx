'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import SportyDatePicker from '@/app/components/SportyDatePicker';

interface PortalItem {
  id: string;
  site_name: string;
  site_code: string;
  sort_order: number;
  last_catalog_synced_at: string | null;
  status_source_report_name?: string | null;
}

interface CampItem {
  id: string;
  camp_name: string;
  distribution_point_id: string | null;
  sort_order: number;
}

interface DpItem {
  id: string;
  name: string;
  code: string | null;
  sort_order: number;
}

interface ReportItem {
  id: string;
  site_id: string;
  report_name: string;
  report_description: string | null;
  report_type: string | null;
  date_mode: 'none' | 'single' | 'range';
  read_mode: 'html' | 'excel';
  sort_order: number;
  is_favorite: boolean;
  is_hidden: boolean;
  usage_count: number;
  last_used_at: string | null;
}

interface ManifestItem {
  id: string;
  report_id: string;
  manifest_name: string;
  camp_id: string | null;
  sort_order: number;
  is_favorite: boolean;
  usage_count: number;
  last_used_at: string | null;
  master_manifest_id: string | null;
  valid_from: string | null;
  valid_to: string | null;
  master_is_active: boolean | null;
  status_override: string | null;
  review_status: string | null;
  manifest_type: string | null;
  distribution_point_id: string | null;
  target_total: number;
  delivered_count: number;
  pending_count: number;
  litigation_count: number;
  verified_count?: number;
}

interface MasterManifestLite {
  id: string;
  title: string;
  portal_site_id: string | null;
  portal_manifest_name: string | null;
  valid_from: string | null;
  valid_to: string | null;
  is_active: boolean | null;
  status_override: string | null;
}

interface PresetItem {
  id: string;
  site_id: string;
  preset_name: string;
  items: {
    site_id?: string;
    report_id: string;
    manifest_id?: string | null;
    report_name: string;
    manifest_name: string;
    is_summary?: boolean;
  }[];
  usage_count: number;
  last_used_at: string | null;
}

interface BeneficiaryStatusMeta {
  manifest_name: string;
  begin_date: string | null;
  end_date: string | null;
  begin_date_raw?: string;
  end_date_raw?: string;
  delivered: number;
  litigation: number;
  pending_delivery: number;
  verified: number;
  total: number;
  source_report?: string;
  fetched_at?: string;
}

interface LiveResultItem {
  id: string;
  job_id: string | null;
  site_id: string | null;
  report_name: string;
  manifest_name: string;
  camp_id: string | null;
  distribution_point_id?: string | null;
  manifest_type?: string | null;
  valid_from?: string | null;
  valid_to?: string | null;
  begin_date: string;
  end_date: string | null;
  headers: string[];
  rows: string[][];
  total_rows: number;
  status_summary: Record<string, number>;
  beneficiary_status?: BeneficiaryStatusMeta | null;
  pdf_saved_path: string | null;
  excel_saved_path: string | null;
  is_saved: boolean;
  created_at: string;
  updated_at?: string | null;
}

interface WorkerPcItem {
  worker_id: string;
  worker_name: string;
  hostname: string | null;
  platform: string | null;
  status: 'online' | 'busy' | 'paused' | 'offline';
  current_job_id: string | null;
  last_heartbeat: string | null;
}

interface JobStatusItem {
  id: string;
  site_id: string;
  status: string;
  claimed_by_worker?: string | null;
  logs: { time: string; message: string }[];
  error_message: string | null;
}

interface DeleteModalState {
  title: string;
  description: string;
  confirmLabel: string;
  requireTypedDelete: boolean;
  previewLines: string[];
  action: string;
  payload: any;
}

const ALL_PORTALS = 'ALL';

function getTodayDhaka(): string {
  try {
    return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' });
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function getMonthBounds(ym: string): { start: string; end: string; label: string } {
  const parts = (ym || '').split('-');
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  if (!year || !month || month < 1 || month > 12) {
    return { start: '', end: '', label: '...' };
  }
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const mm = String(month).padStart(2, '0');
  const start = `${year}-${mm}-01`;
  const end = `${year}-${mm}-${String(lastDay).padStart(2, '0')}`;
  const label = new Date(Date.UTC(year, month - 1, 1)).toLocaleString('en-GB', {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
  return { start, end, label };
}

function formatDhakaTime(iso: string | null | undefined): string {
  if (!iso) return '-';
  try {
    return (
      new Date(iso).toLocaleString('en-GB', {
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

function computeActiveForPeriod(
  meta: {
    master_manifest_id?: string | null;
    valid_from: string | null;
    valid_to: string | null;
    status_override: string | null;
    master_is_active?: boolean | null;
    is_active?: boolean | null;
  },
  mode: 'date' | 'month',
  selectedDate: string,
  selectedMonth: string
): boolean | null {
  if (meta.master_manifest_id === null) return null;
  if (meta.status_override === 'force_active') return true;
  if (meta.status_override === 'force_inactive') return false;

  if (mode === 'month') {
    if (!selectedMonth) return Boolean(meta.master_is_active ?? meta.is_active);
    const { start, end } = getMonthBounds(selectedMonth);
    if (!start || !end) return Boolean(meta.master_is_active ?? meta.is_active);
    if (meta.valid_from && meta.valid_to) return meta.valid_from <= end && meta.valid_to >= start;
    if (meta.valid_to) return meta.valid_to >= start;
    if (meta.valid_from) return meta.valid_from <= end;
    return Boolean(meta.master_is_active ?? meta.is_active);
  }

  if (!selectedDate) return Boolean(meta.master_is_active ?? meta.is_active);
  if (meta.valid_from && meta.valid_to) {
    return selectedDate >= meta.valid_from && selectedDate <= meta.valid_to;
  }
  if (meta.valid_to) return selectedDate <= meta.valid_to;
  if (meta.valid_from) return selectedDate >= meta.valid_from;
  return Boolean(meta.master_is_active ?? meta.is_active);
}

function getValidityBadge(
  validTo: string | null,
  refDate: string
): { text: string; cls: string } | null {
  if (!validTo || !refDate) return null;
  const t1 = new Date(`${refDate}T00:00:00Z`).getTime();
  const t2 = new Date(`${validTo}T00:00:00Z`).getTime();
  const diffDays = Math.round((t2 - t1) / 86400000);
  if (diffDays < 0) {
    return {
      text: `Expired ${Math.abs(diffDays)}d ago`,
      cls: 'bg-rose-50 text-rose-700 border-rose-200',
    };
  }
  if (diffDays === 0) {
    return { text: 'Ends today', cls: 'bg-amber-100 text-amber-900 border-amber-300' };
  }
  if (diffDays <= 5) {
    return { text: `${diffDays}d left`, cls: 'bg-amber-50 text-amber-800 border-amber-200' };
  }
  return { text: `${diffDays}d left`, cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
}

function parseNumberCell(val: string | undefined | null): number | null {
  if (val === undefined || val === null) return null;
  const cleaned = String(val).replace(/,/g, '').trim();
  if (!cleaned || !/^-?\d+(\.\d+)?$/.test(cleaned)) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

function isTotalSummaryRow(row: string[]): boolean {
  if (!Array.isArray(row)) return false;
  const firstNonEmpty = row
    .slice(0, 3)
    .map((c) => String(c || '').trim().toLowerCase())
    .find((c) => c.length > 0);
  if (!firstNonEmpty) return false;
  return (
    firstNonEmpty === 'total' ||
    firstNonEmpty === 'grand total' ||
    firstNonEmpty === 'sub total' ||
    firstNonEmpty === 'subtotal' ||
    firstNonEmpty.startsWith('total ') ||
    firstNonEmpty.startsWith('total:') ||
    firstNonEmpty.startsWith('grand total')
  );
}

function extractScoreboardMetrics(headers: string[], rows: string[][]): {
  primaryScore: number | null;
  primaryLabel: string;
  metrics: { label: string; value: number; isTotal: boolean }[];
} {
  if (!Array.isArray(headers) || !Array.isArray(rows) || headers.length === 0 || rows.length === 0) {
    return { primaryScore: null, primaryLabel: 'Score', metrics: [] };
  }

  const totalRows = rows.filter(isTotalSummaryRow);
  const totalRow =
    totalRows.find((r) =>
      r.slice(0, 3).some((c) => String(c || '').trim().toLowerCase().includes('grand total'))
    ) || (totalRows.length > 0 ? totalRows[totalRows.length - 1] : undefined);
  const dataRows = rows.filter((r) => !isTotalSummaryRow(r));

  const metrics: { label: string; value: number; isTotal: boolean }[] = [];

  headers.forEach((rawHeader, idx) => {
    const label = String(rawHeader || '').trim();
    if (!label) return;
    const low = label.toLowerCase();
    if (
      low === 'date' ||
      low === 'sl' ||
      low === 'sl#' ||
      low === 's/n' ||
      low === 'camp' ||
      low === 'site'
    ) {
      return;
    }

    let val: number | null = null;
    if (totalRow) {
      val = parseNumberCell(totalRow[idx]);
    } else {
      let sum = 0;
      let foundNum = false;
      for (const r of dataRows) {
        const n = parseNumberCell(r[idx]);
        if (n !== null) {
          sum += n;
          foundNum = true;
        }
      }
      if (foundNum) val = sum;
    }

    if (val !== null) {
      const isTotal =
        low === 'total' || low === 'grand total' || low === 'total hh' || low === 'beneficiaries';
      metrics.push({ label, value: Math.round(val), isTotal });
    }
  });

  let displayMetrics = metrics;
  if (metrics.length === 2 && metrics[1].isTotal && metrics[0].value === metrics[1].value) {
    displayMetrics = [metrics[1]];
  }

  const totalMetric =
    displayMetrics.find((m) => m.isTotal) ||
    (displayMetrics.length > 0 ? displayMetrics[displayMetrics.length - 1] : null);

  return {
    primaryScore: totalMetric ? totalMetric.value : null,
    primaryLabel: totalMetric ? totalMetric.label : 'Total',
    metrics: displayMetrics,
  };
}

function getResolvedBeneficiaryStatus(resItem: LiveResultItem): BeneficiaryStatusMeta | null {
  if (resItem.beneficiary_status) {
    return resItem.beneficiary_status;
  }
  const sum = resItem.status_summary || {};
  const entries = Object.entries(sum);
  if (entries.length === 0) return null;

  let delivered = 0;
  let litigation = 0;
  let pending = 0;
  let verified = 0;
  let total = 0;

  for (const [k, v] of entries) {
    const lk = k.trim().toLowerCase();
    const num = Number(v) || 0;
    if (lk === 'delivered') delivered = num;
    else if (lk === 'litigation') litigation = num;
    else if (lk.includes('pending')) pending = num;
    else if (lk.includes('verified')) verified = num;
    else if (lk === 'total' || lk === 'grand total') total = num;
  }

  if (total === 0) total = delivered + litigation + pending + verified;
  if (total === 0 && delivered === 0 && pending === 0 && litigation === 0 && verified === 0) {
    return null;
  }

  return {
    manifest_name: resItem.manifest_name,
    begin_date: resItem.valid_from || null,
    end_date: resItem.valid_to || null,
    delivered,
    litigation,
    pending_delivery: pending,
    verified,
    total,
  };
}

export default function DpLiveDashboardPage() {
  const resultsSectionRef = useRef<HTMLDivElement | null>(null);
  const defaultWorkerInitialized = useRef(false);

  const [loading, setLoading] = useState(true);
  const [todayDhaka, setTodayDhaka] = useState<string>('');
  const [workerStatus, setWorkerStatus] = useState<'online' | 'busy' | 'offline'>('offline');
  const [onlineWorkerCount, setOnlineWorkerCount] = useState<number>(0);
  const [workers, setWorkers] = useState<WorkerPcItem[]>([]);
  const [targetWorkerId, setTargetWorkerId] = useState<string>('AUTO');

  const [sites, setSites] = useState<PortalItem[]>([]);
  const [camps, setCamps] = useState<CampItem[]>([]);
  const [dps, setDps] = useState<DpItem[]>([]);
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [manifests, setManifests] = useState<ManifestItem[]>([]);
  const [masterManifests, setMasterManifests] = useState<MasterManifestLite[]>([]);
  const [presets, setPresets] = useState<PresetItem[]>([]);
  const [results, setResults] = useState<LiveResultItem[]>([]);

  // View & Validity Period State (Default: ALL portals — LPG first, then NFI!)
  const [selectedSiteId, setSelectedSiteId] = useState<string>(ALL_PORTALS);
  const [browseLayout, setBrowseLayout] = useState<'by_report' | 'by_dp'>('by_report');
  const [selectorMode, setSelectorMode] = useState<'all' | 'favorites' | 'recent' | 'presets'>(
    'all'
  );
  const [validityMode, setValidityMode] = useState<'date' | 'month'>('date');
  const [selectedMonth, setSelectedMonth] = useState<string>('');

  // Compact Filters
  const [dpFilter, setDpFilter] = useState<string>('ALL');
  const [campFilter, setCampFilter] = useState<string>('ALL');
  const [searchText, setSearchText] = useState<string>('');
  const [showInactive, setShowInactive] = useState<boolean>(false);
  const [summaryOnlyFilter, setSummaryOnlyFilter] = useState<boolean>(false);

  // Accordion expand/collapse state
  const [expandedReports, setExpandedReports] = useState<Record<string, boolean>>({});
  const [collapsedDpGroups, setCollapsedDpGroups] = useState<Record<string, boolean>>({});

  // Multi-select fetch queues
  const [selectedManifestIds, setSelectedManifestIds] = useState<Record<string, boolean>>({});
  const [selectedSummaryReportIds, setSelectedSummaryReportIds] = useState<Record<string, boolean>>(
    {}
  );

  // Date & Execution Options
  const [beginDate, setBeginDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [includeStatusHint, setIncludeStatusHint] = useState<boolean>(true);
  const [downloadPdf, setDownloadPdf] = useState<boolean>(false);
  const [downloadExcel, setDownloadExcel] = useState<boolean>(false);
  const [showBrowser, setShowBrowser] = useState<boolean>(true);
  const [recordVideo, setRecordVideo] = useState<boolean>(false);

  // Modals: Global Report Manager & Dynamic Status Source Settings
  const [manageReportsOpen, setManageReportsOpen] = useState<boolean>(false);
  const [statusSettingsOpen, setStatusSettingsOpen] = useState<boolean>(false);
  const [statusSourceDrafts, setStatusSourceDrafts] = useState<Record<string, string>>({});
  const [savingStatusSources, setSavingStatusSources] = useState<boolean>(false);

  const [dragReportId, setDragReportId] = useState<string | null>(null);
  const [dragManifest, setDragManifest] = useState<{ reportId: string; manifestId: string } | null>(
    null
  );

  // Preset Save Modal
  const [showPresetModal, setShowPresetModal] = useState(false);
  const [presetNameInput, setPresetNameInput] = useState('');

  // Results Scoreboard Workspace
  const [resultsTab, setResultsTab] = useState<'live' | 'saved'>('live');
  const [verifiedOnlyFilter, setVerifiedOnlyFilter] = useState<boolean>(false);
  const [expandedTableById, setExpandedTableById] = useState<Record<string, boolean>>({});
  const [resultSearchById, setResultSearchById] = useState<Record<string, string>>({});
  const [refreshingCardId, setRefreshingCardId] = useState<string | null>(null);

  // Live Multi-Job Polling (Supports LPG -> NFI sequence)
  const [activeJobIds, setActiveJobIds] = useState<string[]>([]);
  const [activeJobs, setActiveJobs] = useState<JobStatusItem[]>([]);
  const [submittingJob, setSubmittingJob] = useState(false);

  // Notification banner
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Common Master Password Protected Delete Modal
  const [deletePasswordSession, setDeletePasswordSession] = useState<string>('');
  const [deleteUnlocked, setDeleteUnlocked] = useState<boolean>(false);
  const [deleteModal, setDeleteModal] = useState<DeleteModalState | null>(null);
  const [deleteModalPass, setDeleteModalPass] = useState<string>('');
  const [deleteModalError, setDeleteModalError] = useState<string>('');
  const [deleteModalStep, setDeleteModalStep] = useState<1 | 2>(1);
  const [deleteModalTyped, setDeleteModalTyped] = useState<string>('');
  const [deleteSubmitting, setDeleteSubmitting] = useState<boolean>(false);

  const showNotice = (type: 'ok' | 'err', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 5500);
  };

  const scrollToResults = () => {
    resultsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  useEffect(() => {
    const today = getTodayDhaka();
    setTodayDhaka(today);
    setBeginDate((prev) => prev || today);
    setEndDate((prev) => prev || today);
    setSelectedMonth((prev) => prev || today.slice(0, 7));
  }, []);

  const fetchDashboardData = async (jobIdsOverride?: string[]) => {
    try {
      const targetJobs = jobIdsOverride !== undefined ? jobIdsOverride : activeJobIds;
      const url =
        targetJobs.length > 0
          ? `/api/gdt/live?jobIds=${encodeURIComponent(targetJobs.join(','))}`
          : '/api/gdt/live';
      const res = await fetch(url, { cache: 'no-store' });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load dashboard');

      if (data.today_dhaka) {
        setTodayDhaka(data.today_dhaka);
        setBeginDate((prev) => prev || data.today_dhaka);
        setEndDate((prev) => prev || data.today_dhaka);
        setSelectedMonth((prev) => prev || String(data.today_dhaka).slice(0, 7));
      }
      setSites(data.sites || []);
      setCamps(data.camps || []);
      setDps(data.distribution_points || []);
      setReports(data.reports || []);
      setManifests(data.manifests || []);
      setMasterManifests(data.master_manifests || []);
      setPresets(data.presets || []);
      setResults(data.results || []);
      setWorkers(data.workers || []);

      if (data.worker?.status) setWorkerStatus(data.worker.status);
      if (typeof data.worker?.online_count === 'number') {
        setOnlineWorkerCount(data.worker.online_count);
      }

      if (!defaultWorkerInitialized.current && data.default_target_worker) {
        defaultWorkerInitialized.current = true;
        setTargetWorkerId(data.default_target_worker);
      }

      if (Array.isArray(data.jobs) && targetJobs.length > 0) {
        setActiveJobs(data.jobs);
        const allFinished =
          data.jobs.length === targetJobs.length &&
          data.jobs.every((j: JobStatusItem) => j.status === 'done' || j.status === 'error');
        if (allFinished) {
          setActiveJobIds([]);
          setRefreshingCardId(null);
          const hasErr = data.jobs.some((j: JobStatusItem) => j.status === 'error');
          if (hasErr) {
            showNotice('err', 'Live fetch finished with warnings. Check live console below.');
          } else {
            showNotice('ok', 'Live scoreboard updated! Check the refreshed scores below.');
          }
        }
      }
    } catch (err: any) {
      showNotice('err', err.message || 'Failed to load dashboard data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboardData();
  }, []);

  useEffect(() => {
    const intervalMs = activeJobIds.length > 0 ? 2500 : 12000;
    const timer = setInterval(() => {
      fetchDashboardData(activeJobIds);
    }, intervalMs);
    return () => clearInterval(timer);
  }, [activeJobIds, selectedSiteId]);

  const callLiveApi = async (action: string, payload?: any, masterPassword?: string) => {
    const res = await fetch('/api/gdt/live', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify({ action, payload, masterPassword }),
    });
    if (res.status === 401) {
      window.location.replace('/login');
      throw new Error('Session expired. Please sign in again.');
    }
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Operation failed');
    return data;
  };

  // Helpers
  const isAllPortals = selectedSiteId === ALL_PORTALS;
  const siteById = (id: string | null) => sites.find((s) => s.id === id) || null;
  const siteNameById = (id: string | null) => siteById(id)?.site_name || 'Portal';
  const isLpgSite = (id: string | null) => {
    const s = siteById(id);
    if (!s) return true;
    return `${s.site_name} ${s.site_code}`.toLowerCase().includes('lpg');
  };
  const getSitePriority = (id: string | null) => {
    const s = siteById(id);
    if (!s) return 2;
    const lbl = `${s.site_name} ${s.site_code}`.toLowerCase();
    if (lbl.includes('lpg')) return 0;
    if (lbl.includes('nfi')) return 1;
    return 2;
  };

  const campNameById = (id: string | null) =>
    id ? camps.find((c) => c.id === id)?.camp_name || 'Unmapped' : 'Unmapped';
  const dpNameById = (id: string | null | undefined) =>
    id ? dps.find((d) => d.id === id)?.name || null : null;
  const reportById = (id: string) => reports.find((r) => r.id === id);

  const dynamicManifests = manifests.map((m) => ({
    ...m,
    effective_active: computeActiveForPeriod(m, validityMode, beginDate, selectedMonth),
  }));

  const periodLabel =
    validityMode === 'month'
      ? `Month: ${selectedMonth ? getMonthBounds(selectedMonth).label : '...'}`
      : `Date: ${beginDate || '...'}`;

  const allScopedReports = reports
    .filter((r) => isAllPortals || r.site_id === selectedSiteId)
    .sort((a, b) => {
      const pDiff = getSitePriority(a.site_id) - getSitePriority(b.site_id);
      if (pDiff !== 0) return pDiff;
      return (a.sort_order || 9999) - (b.sort_order || 9999);
    });

  const visiblePortalReports = allScopedReports.filter((r) => !r.is_hidden);
  const hiddenReportsCount = allScopedReports.length - visiblePortalReports.length;

  const scopedReportIds = new Set(allScopedReports.map((r) => r.id));
  const portalManifests = dynamicManifests.filter((m) => scopedReportIds.has(m.report_id));
  const portalPresets = presets.filter((p) => isAllPortals || p.site_id === selectedSiteId);

  const manifestCountByReportId = new Map<string, number>();
  for (const m of portalManifests) {
    manifestCountByReportId.set(m.report_id, (manifestCountByReportId.get(m.report_id) || 0) + 1);
  }
  const isDirectSummaryReport = (rep: ReportItem): boolean =>
    (manifestCountByReportId.get(rep.id) || 0) === 0;

  const visibleSummaryReportsCount = visiblePortalReports.filter(isDirectSummaryReport).length;

  const portalMasterCounts = (() => {
    const portalMasters = masterManifests.filter(
      (mm) => isAllPortals || mm.portal_site_id === selectedSiteId
    );
    let active = 0;
    let inactive = 0;
    for (const mm of portalMasters) {
      const act = computeActiveForPeriod(mm, validityMode, beginDate, selectedMonth);
      if (act === true) active++;
      else inactive++;
    }
    const unscannedNames = new Set<string>();
    for (const m of portalManifests) {
      if (m.effective_active === null) {
        unscannedNames.add(m.manifest_name.trim().toLowerCase());
      }
    }
    return { active, inactive, unscanned: unscannedNames.size, total: portalMasters.length };
  })();

  const { regularReportEntries, summaryReportEntries } = (() => {
    const q = searchText.trim().toLowerCase();
    const regular: {
      report: ReportItem;
      manifests: (typeof dynamicManifests)[number][];
      activeCount: number;
      inactiveHiddenCount: number;
    }[] = [];
    const summary: { report: ReportItem }[] = [];

    for (const rep of visiblePortalReports) {
      const allRepMans = portalManifests.filter((m) => m.report_id === rep.id);
      const isSummary = allRepMans.length === 0;

      if (isSummary) {
        if (selectorMode === 'favorites' && !rep.is_favorite) continue;
        if (selectorMode === 'recent' && (rep.usage_count || 0) === 0) continue;
        if (q && !rep.report_name.toLowerCase().includes(q)) continue;
        summary.push({ report: rep });
        continue;
      }

      if (summaryOnlyFilter) continue;

      const totalInactiveInRep = allRepMans.filter((m) => m.effective_active === false).length;
      const totalActiveInRep = allRepMans.filter((m) => m.effective_active === true).length;

      let repMans = allRepMans;

      if (!showInactive) {
        repMans = repMans.filter((m) => m.effective_active !== false);
      }

      if (dpFilter === 'UNASSIGNED') {
        repMans = repMans.filter((m) => !m.distribution_point_id);
      } else if (dpFilter !== 'ALL') {
        repMans = repMans.filter((m) => m.distribution_point_id === dpFilter);
      }

      if (campFilter === 'UNMAPPED') {
        repMans = repMans.filter((m) => !m.camp_id);
      } else if (campFilter !== 'ALL') {
        repMans = repMans.filter((m) => m.camp_id === campFilter);
      }

      if (selectorMode === 'favorites') {
        const favMans = repMans.filter((m) => m.is_favorite);
        if (!rep.is_favorite && favMans.length === 0) continue;
        if (!rep.is_favorite) repMans = favMans;
      }

      if (selectorMode === 'recent') {
        const usedMans = repMans.filter((m) => (m.usage_count || 0) > 0 || m.last_used_at);
        if ((rep.usage_count || 0) === 0 && usedMans.length === 0) continue;
        if (usedMans.length > 0) repMans = usedMans;
      }

      if (q) {
        const repMatch = rep.report_name.toLowerCase().includes(q);
        const matchingMans = repMans.filter(
          (m) =>
            m.manifest_name.toLowerCase().includes(q) ||
            (m.manifest_type || '').toLowerCase().includes(q) ||
            (dpNameById(m.distribution_point_id) || '').toLowerCase().includes(q)
        );
        if (!repMatch && matchingMans.length === 0) continue;
        if (!repMatch) repMans = matchingMans;
      }

      if (
        (campFilter !== 'ALL' || dpFilter !== 'ALL' || (!showInactive && allRepMans.length > 0)) &&
        repMans.length === 0
      ) {
        continue;
      }

      const tierRank = (val: boolean | null) => (val === true ? 0 : val === null ? 1 : 2);
      repMans = [...repMans].sort((a, b) => {
        const rankDiff = tierRank(a.effective_active) - tierRank(b.effective_active);
        if (rankDiff !== 0) return rankDiff;
        return (a.sort_order || 9999) - (b.sort_order || 9999);
      });

      regular.push({
        report: rep,
        manifests: repMans,
        activeCount: totalActiveInRep,
        inactiveHiddenCount: showInactive ? 0 : totalInactiveInRep,
      });
    }

    if (selectorMode === 'recent') {
      regular.sort((a, b) => (b.report.usage_count || 0) - (a.report.usage_count || 0));
      summary.sort((a, b) => (b.report.usage_count || 0) - (a.report.usage_count || 0));
    }

    return { regularReportEntries: regular, summaryReportEntries: summary };
  })();

  const dpGroupedSections = (() => {
    const byDp = new Map<
      string,
      { report: ReportItem; manifest: (typeof dynamicManifests)[number] }[]
    >();

    for (const entry of regularReportEntries) {
      for (const m of entry.manifests) {
        const key = m.distribution_point_id || 'UNASSIGNED';
        const list = byDp.get(key) || [];
        list.push({ report: entry.report, manifest: m });
        byDp.set(key, list);
      }
    }

    const sections: {
      dpKey: string;
      dpName: string;
      isUnassigned: boolean;
      entries: { report: ReportItem; manifest: (typeof dynamicManifests)[number] }[];
    }[] = [];

    for (const dp of dps) {
      const entries = byDp.get(dp.id);
      if (entries && entries.length > 0) {
        sections.push({ dpKey: dp.id, dpName: dp.name, isUnassigned: false, entries });
      }
    }

    const unassigned = byDp.get('UNASSIGNED');
    if (unassigned && unassigned.length > 0) {
      sections.push({
        dpKey: 'UNASSIGNED',
        dpName: 'Unassigned DP / Needs Routing',
        isUnassigned: true,
        entries: unassigned,
      });
    }

    return sections;
  })();

  const visibleActiveManifestList = regularReportEntries.flatMap((e) =>
    e.manifests.filter((m) => m.effective_active === true)
  );
  const allVisibleActiveSelected =
    visibleActiveManifestList.length > 0 &&
    visibleActiveManifestList.every((m) => selectedManifestIds[m.id]);

  const handleToggleSelectAllActive = () => {
    if (visibleActiveManifestList.length === 0) return;
    setSelectedManifestIds((prev) => {
      const next = { ...prev };
      for (const m of visibleActiveManifestList) {
        next[m.id] = !allVisibleActiveSelected;
      }
      return next;
    });
    if (!allVisibleActiveSelected) {
      setExpandedReports((prev) => {
        const next = { ...prev };
        for (const m of visibleActiveManifestList) {
          next[m.report_id] = true;
        }
        return next;
      });
    }
  };

  const selectedManifestQueue = dynamicManifests
    .filter((m) => selectedManifestIds[m.id])
    .map((m) => {
      const rep = reportById(m.report_id);
      return rep && (isAllPortals || rep.site_id === selectedSiteId)
        ? { report: rep, manifest: m }
        : null;
    })
    .filter(
      (x): x is { report: ReportItem; manifest: (typeof dynamicManifests)[number] } => x !== null
    );

  const selectedSummaryQueue = allScopedReports.filter((r) => selectedSummaryReportIds[r.id]);
  const totalSelectedCount = selectedManifestQueue.length + selectedSummaryQueue.length;

  const needsDateRange =
    selectedManifestQueue.some((q) => q.report.date_mode === 'range') ||
    selectedSummaryQueue.some((r) => r.date_mode === 'range');
  const needsAnyDate =
    selectedManifestQueue.some((q) => q.report.date_mode !== 'none') ||
    selectedSummaryQueue.some((r) => r.date_mode !== 'none');

  const toggleManifestSelection = (manifestId: string) => {
    setSelectedManifestIds((prev) => ({ ...prev, [manifestId]: !prev[manifestId] }));
  };

  const toggleSummaryReportSelection = (reportId: string) => {
    setSelectedSummaryReportIds((prev) => ({ ...prev, [reportId]: !prev[reportId] }));
  };

  const selectAllInReport = (visibleMans: (typeof dynamicManifests)[number][]) => {
    const allSelected =
      visibleMans.length > 0 && visibleMans.every((m) => selectedManifestIds[m.id]);
    setSelectedManifestIds((prev) => {
      const next = { ...prev };
      for (const m of visibleMans) {
        next[m.id] = !allSelected;
      }
      return next;
    });
  };

  const clearSelection = () => {
    setSelectedManifestIds({});
    setSelectedSummaryReportIds({});
  };

  const ensureWorkerReady = (): boolean => {
    if (workerStatus === 'offline') {
      showNotice(
        'err',
        'No online Daily Helper worker PC detected. Make sure Daily Helper is running on an office PC.'
      );
      return false;
    }
    if (targetWorkerId !== 'AUTO') {
      const targetPc = workers.find((w) => w.worker_id === targetWorkerId);
      if (targetPc && (targetPc.status === 'offline' || targetPc.status === 'paused')) {
        showNotice(
          'err',
          `Selected PC "${targetPc.worker_name}" is currently ${targetPc.status.toUpperCase()}. Switch Target PC to Auto or resume it.`
        );
        return false;
      }
    }
    return true;
  };

  const handleFetchSelected = async () => {
    if (!ensureWorkerReady()) return;
    if (totalSelectedCount === 0) {
      showNotice('err', 'Select at least one manifest or summary report first.');
      return;
    }

    setSubmittingJob(true);
    try {
      setActiveJobs([]);

      const bySite = new Map<string, any[]>();
      for (const { report, manifest } of selectedManifestQueue) {
        const list = bySite.get(report.site_id) || [];
        list.push({
          report_id: report.id,
          manifest_id: manifest.id,
          report_name: report.report_name,
          manifest_name: manifest.manifest_name,
          camp_id: manifest.camp_id,
          date_mode: report.date_mode,
          read_mode: report.read_mode,
          is_summary: false,
        });
        bySite.set(report.site_id, list);
      }

      for (const report of selectedSummaryQueue) {
        const list = bySite.get(report.site_id) || [];
        list.push({
          report_id: report.id,
          manifest_id: null,
          report_name: report.report_name,
          manifest_name: 'Summary Report (Direct)',
          camp_id: null,
          date_mode: report.date_mode,
          read_mode: report.read_mode,
          is_summary: true,
        });
        bySite.set(report.site_id, list);
      }

      const site_batches = Array.from(bySite.entries())
        .sort(([a], [b]) => getSitePriority(a) - getSitePriority(b))
        .map(([site_id, items]) => ({ site_id, items }));

      const effectiveBegin = beginDate || todayDhaka || getTodayDhaka();
      const effectiveEnd = needsDateRange ? endDate || effectiveBegin : effectiveBegin;

      const res = await callLiveApi('fetch_reports', {
        site_batches,
        begin_date: effectiveBegin,
        end_date: effectiveEnd,
        download_pdf: downloadPdf,
        download_excel: downloadExcel,
        include_status_hint: includeStatusHint,
        show_browser: showBrowser,
        record_video: recordVideo,
        target_worker_id: targetWorkerId,
      });

      const jobIds: string[] = res.job_ids || (res.job?.id ? [res.job.id] : []);
      setActiveJobIds(jobIds);
      setResultsTab('live');
      showNotice(
        'ok',
        `Live fetch started for ${totalSelectedCount} item(s) across ${site_batches.length} server(s) (LPG → NFI).`
      );
      setTimeout(() => scrollToResults(), 250);
    } catch (err: any) {
      showNotice('err', err.message);
    } finally {
      setSubmittingJob(false);
    }
  };

  const handleRefreshSingleCard = async (resItem: LiveResultItem) => {
    if (!ensureWorkerReady()) return;
    if (!resItem.site_id) {
      showNotice('err', 'Portal site ID missing on this result.');
      return;
    }

    setRefreshingCardId(resItem.id);
    try {
      setActiveJobs([]);
      const isSummary = resItem.manifest_name === 'Summary Report (Direct)';
      const matchedRep = reports.find(
        (r) => r.site_id === resItem.site_id && r.report_name === resItem.report_name
      );

      const res = await callLiveApi('fetch_reports', {
        site_batches: [
          {
            site_id: resItem.site_id,
            items: [
              {
                report_id: matchedRep?.id,
                report_name: resItem.report_name,
                manifest_name: resItem.manifest_name,
                camp_id: resItem.camp_id,
                date_mode: matchedRep?.date_mode || (resItem.end_date ? 'range' : 'single'),
                read_mode: matchedRep?.read_mode || 'html',
                is_summary: isSummary,
              },
            ],
          },
        ],
        begin_date: resItem.begin_date,
        end_date: resItem.end_date || resItem.begin_date,
        download_pdf: downloadPdf,
        download_excel: downloadExcel,
        include_status_hint: includeStatusHint,
        show_browser: showBrowser,
        record_video: false,
        target_worker_id: targetWorkerId,
      });

      const jobIds: string[] = res.job_ids || (res.job?.id ? [res.job.id] : []);
      setActiveJobIds(jobIds);
      showNotice('ok', `Refreshing "${resItem.manifest_name}" (${resItem.begin_date})...`);
    } catch (err: any) {
      setRefreshingCardId(null);
      showNotice('err', err.message);
    }
  };

  const openStatusSettingsModal = () => {
    const draft: Record<string, string> = {};
    for (const s of sites) {
      draft[s.id] = s.status_source_report_name || '';
    }
    setStatusSourceDrafts(draft);
    setStatusSettingsOpen(true);
  };

  const handleSaveStatusSources = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingStatusSources(true);
    try {
      const updates = sites.map((s) => ({
        site_id: s.id,
        status_source_report_name: statusSourceDrafts[s.id] || null,
      }));
      const res = await callLiveApi('save_status_source_settings', { updates });
      setStatusSettingsOpen(false);
      await fetchDashboardData();
      showNotice('ok', res.message || 'Status source reports saved.');
    } catch (err: any) {
      showNotice('err', err.message);
    } finally {
      setSavingStatusSources(false);
    }
  };

  const handleToggleHideReport = async (rep: ReportItem) => {
    const nextHidden = !rep.is_hidden;
    setReports((prev) => prev.map((r) => (r.id === rep.id ? { ...r, is_hidden: nextHidden } : r)));
    try {
      const res = await callLiveApi('toggle_hide_report', {
        report_id: rep.id,
        is_hidden: nextHidden,
      });
      showNotice('ok', res.message);
    } catch (err: any) {
      showNotice('err', err.message);
      fetchDashboardData();
    }
  };

  const handleUnhideAllReports = async () => {
    setReports((prev) =>
      prev.map((r) =>
        isAllPortals || r.site_id === selectedSiteId ? { ...r, is_hidden: false } : r
      )
    );
    try {
      const res = await callLiveApi('unhide_all_reports', { site_id: selectedSiteId });
      showNotice('ok', res.message);
    } catch (err: any) {
      showNotice('err', err.message);
      fetchDashboardData();
    }
  };

  const persistReportOrder = async (reorderedScopedReports: ReportItem[]) => {
    const orderedIds = reorderedScopedReports.map((r) => r.id);
    const idOrder = new Map<string, number>();
    orderedIds.forEach((id, idx) => idOrder.set(id, idx + 1));

    setReports((prev) =>
      prev.map((r) => (idOrder.has(r.id) ? { ...r, sort_order: idOrder.get(r.id)! } : r))
    );
    try {
      await callLiveApi('reorder_reports', { orderedIds });
      showNotice('ok', 'Report sequence saved globally.');
    } catch (err: any) {
      showNotice('err', err.message);
    }
  };

  const handleReportDrop = async (targetReportId: string) => {
    if (!dragReportId || dragReportId === targetReportId) return;
    const currentList = [...allScopedReports];
    const fromIdx = currentList.findIndex((r) => r.id === dragReportId);
    const toIdx = currentList.findIndex((r) => r.id === targetReportId);
    if (fromIdx < 0 || toIdx < 0) return;

    const [moved] = currentList.splice(fromIdx, 1);
    currentList.splice(toIdx, 0, moved);
    setDragReportId(null);
    await persistReportOrder(currentList);
  };

  const handleMoveReportStep = async (reportId: string, dir: -1 | 1) => {
    const currentList = [...allScopedReports];
    const idx = currentList.findIndex((r) => r.id === reportId);
    const targetIdx = idx + dir;
    if (idx < 0 || targetIdx < 0 || targetIdx >= currentList.length) return;
    const [moved] = currentList.splice(idx, 1);
    currentList.splice(targetIdx, 0, moved);
    await persistReportOrder(currentList);
  };

  const handleManifestDrop = async (reportId: string, targetManifestId: string) => {
    if (
      !dragManifest ||
      dragManifest.reportId !== reportId ||
      dragManifest.manifestId === targetManifestId
    ) {
      return;
    }
    const list = manifests.filter((m) => m.report_id === reportId);
    const fromIdx = list.findIndex((m) => m.id === dragManifest.manifestId);
    const toIdx = list.findIndex((m) => m.id === targetManifestId);
    if (fromIdx < 0 || toIdx < 0) return;

    const [moved] = list.splice(fromIdx, 1);
    list.splice(toIdx, 0, moved);
    const orderedIds = list.map((m) => m.id);

    setManifests((prev) => {
      const others = prev.filter((m) => m.report_id !== reportId);
      const reordered = list.map((m, idx) => ({ ...m, sort_order: idx + 1 }));
      return [...others, ...reordered];
    });
    setDragManifest(null);

    try {
      await callLiveApi('reorder_manifests', { orderedIds });
      showNotice('ok', 'Manifest sequence saved globally.');
    } catch (err: any) {
      showNotice('err', err.message);
    }
  };

  const handleToggleFavoriteReport = async (rep: ReportItem) => {
    const nextVal = !rep.is_favorite;
    setReports((prev) => prev.map((r) => (r.id === rep.id ? { ...r, is_favorite: nextVal } : r)));
    try {
      await callLiveApi('toggle_favorite_report', { report_id: rep.id, is_favorite: nextVal });
    } catch (err: any) {
      showNotice('err', err.message);
    }
  };

  const handleToggleFavoriteManifest = async (man: ManifestItem) => {
    const nextVal = !man.is_favorite;
    setManifests((prev) =>
      prev.map((m) => (m.id === man.id ? { ...m, is_favorite: nextVal } : m))
    );
    try {
      await callLiveApi('toggle_favorite_manifest', { manifest_id: man.id, is_favorite: nextVal });
    } catch (err: any) {
      showNotice('err', err.message);
    }
  };

  const handleSavePreset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!presetNameInput.trim() || totalSelectedCount === 0) return;
    try {
      const items = [
        ...selectedManifestQueue.map(({ report, manifest }) => ({
          site_id: report.site_id,
          report_id: report.id,
          manifest_id: manifest.id,
          report_name: report.report_name,
          manifest_name: manifest.manifest_name,
          is_summary: false,
        })),
        ...selectedSummaryQueue.map((r) => ({
          site_id: r.site_id,
          report_id: r.id,
          manifest_id: null,
          report_name: r.report_name,
          manifest_name: 'Summary Report (Direct)',
          is_summary: true,
        })),
      ];
      const presetSiteId = !isAllPortals
        ? selectedSiteId
        : items[0]?.site_id || sites[0]?.id || '';

      await callLiveApi('save_preset', {
        site_id: presetSiteId,
        preset_name: presetNameInput.trim(),
        items,
      });
      setPresetNameInput('');
      setShowPresetModal(false);
      await fetchDashboardData();
      showNotice('ok', 'Query preset saved.');
    } catch (err: any) {
      showNotice('err', err.message);
    }
  };

  const handleApplyPreset = async (preset: PresetItem) => {
    const nextManSel: Record<string, boolean> = {};
    const nextSumSel: Record<string, boolean> = {};
    const nextExp: Record<string, boolean> = { ...expandedReports };

    for (const item of preset.items || []) {
      if (item.is_summary || !item.manifest_id) {
        const rep =
          reports.find((r) => r.id === item.report_id) ||
          reports.find((r) => r.report_name === item.report_name);
        if (rep && isDirectSummaryReport(rep)) {
          nextSumSel[rep.id] = true;
          continue;
        }
      }
      const foundManifest =
        manifests.find((m) => item.manifest_id && m.id === item.manifest_id) ||
        manifests.find(
          (m) =>
            m.manifest_name === item.manifest_name &&
            reportById(m.report_id)?.report_name === item.report_name
        );
      if (foundManifest) {
        nextManSel[foundManifest.id] = true;
        nextExp[foundManifest.report_id] = true;
      }
    }

    setSelectedManifestIds(nextManSel);
    setSelectedSummaryReportIds(nextSumSel);
    setExpandedReports(nextExp);
    setSelectorMode('all');
    const loadedCount = Object.keys(nextManSel).length + Object.keys(nextSumSel).length;
    showNotice('ok', `Preset "${preset.preset_name}" loaded (${loadedCount} item(s)).`);
    callLiveApi('bump_preset_usage', { preset_id: preset.id }).catch(() => {});
  };

  const handleToggleSaveResult = async (resItem: LiveResultItem) => {
    const nextSaved = !resItem.is_saved;
    setResults((prev) =>
      prev.map((r) => (r.id === resItem.id ? { ...r, is_saved: nextSaved } : r))
    );
    try {
      const resp = await callLiveApi('toggle_save_result', {
        result_id: resItem.id,
        is_saved: nextSaved,
      });
      showNotice('ok', resp.message);
    } catch (err: any) {
      showNotice('err', err.message);
    }
  };

  // Common Master Password Protected Delete Modal
  const openProtectedDelete = (config: DeleteModalState) => {
    setDeleteModal(config);
    setDeleteModalError('');
    setDeleteModalTyped('');
    setDeleteModalPass(deleteUnlocked ? deletePasswordSession : '');
    setDeleteModalStep(deleteUnlocked ? 2 : 1);
    setDeleteSubmitting(false);
  };

  const closeDeleteModal = () => {
    if (deleteSubmitting) return;
    setDeleteModal(null);
    setDeleteModalError('');
    setDeleteModalTyped('');
  };

  const handleVerifyDeletePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setDeleteModalError('');
    setDeleteSubmitting(true);
    try {
      await callLiveApi('verify_master_password', {}, deleteModalPass);
      setDeletePasswordSession(deleteModalPass);
      setDeleteUnlocked(true);
      setDeleteModalStep(2);
    } catch (err: any) {
      setDeleteModalError(err.message || 'Invalid Common Master Password.');
    } finally {
      setDeleteSubmitting(false);
    }
  };

  const handleExecuteDelete = async () => {
    if (!deleteModal) return;
    setDeleteModalError('');
    setDeleteSubmitting(true);
    try {
      const passToUse = deletePasswordSession || deleteModalPass;
      const resp = await callLiveApi(deleteModal.action, deleteModal.payload, passToUse);
      await fetchDashboardData();
      showNotice('ok', resp.message || 'Deleted successfully.');
      setDeleteModal(null);
    } catch (err: any) {
      setDeleteModalError(err.message || 'Delete failed.');
    } finally {
      setDeleteSubmitting(false);
    }
  };

  const scopedResultsBase = results.filter((r) => {
    const matchesTab = resultsTab === 'saved' ? r.is_saved : !r.is_saved;
    const matchesSite = isAllPortals || !r.site_id || r.site_id === selectedSiteId;
    return matchesTab && matchesSite;
  });

  const verifiedWarningCardsCount = scopedResultsBase.filter((r) => {
    const bs = getResolvedBeneficiaryStatus(r);
    return bs && bs.verified > 0;
  }).length;

  const visibleResults = verifiedOnlyFilter
    ? scopedResultsBase.filter((r) => {
        const bs = getResolvedBeneficiaryStatus(r);
        return bs && bs.verified > 0;
      })
    : scopedResultsBase;

  const unsavedCount = results.filter(
    (r) => !r.is_saved && (isAllPortals || !r.site_id || r.site_id === selectedSiteId)
  ).length;
  const savedCount = results.filter(
    (r) => r.is_saved && (isAllPortals || !r.site_id || r.site_id === selectedSiteId)
  ).length;

  const allConsoleLogs = activeJobs.flatMap((j) =>
    (j.logs || []).map((l) => ({
      time: l.time,
      message: l.message,
      siteName: siteNameById(j.site_id),
    }))
  );
  const claimedWorkerNames = Array.from(
    new Set(activeJobs.map((j) => j.claimed_by_worker).filter(Boolean))
  ).join(', ');

  const refDateForRemaining = validityMode === 'date' ? beginDate : todayDhaka;

  const workerBadgeColor =
    workerStatus === 'online'
      ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40'
      : workerStatus === 'busy'
      ? 'bg-amber-500/20 text-amber-200 border-amber-400/40'
      : 'bg-rose-500/20 text-rose-200 border-rose-400/40';

  return (
    <div className="min-h-screen bg-slate-100/80 text-slate-800 pb-10">
      {/* SPORTY DARK TOP HEADER BAR */}
      <header className="bg-gradient-to-r from-slate-950 via-indigo-950 to-slate-900 text-white border-b border-indigo-900/50 px-4 md:px-6 py-3.5 sticky top-0 z-30 shadow-md">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-base md:text-xl font-black tracking-tight truncate">
              DP Live Scoreboard &amp; Distribution Status
            </h1>
            <p className="text-[11px] font-semibold text-indigo-200/85 truncate">
              Interactive live scoring • Auto LPG → NFI sequence • Replace-on-refresh • Verified
              beneficiary warnings
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`text-xs font-extrabold px-3 py-1.5 rounded-full border ${workerBadgeColor}`}
            >
              {onlineWorkerCount > 0
                ? `Workers: ${onlineWorkerCount} Online${
                    workerStatus === 'busy' ? ' (Running)' : ''
                  }`
                : workerStatus === 'online'
                ? 'Worker: Online'
                : workerStatus === 'busy'
                ? 'Worker: Running...'
                : 'Workers: Offline'}
            </span>
            {(unsavedCount > 0 || savedCount > 0 || allConsoleLogs.length > 0) && (
              <button
                type="button"
                onClick={scrollToResults}
                className="text-xs font-bold px-3 py-1.5 rounded-xl bg-white/15 text-cyan-200 border border-white/20 hover:bg-white/25 cursor-pointer"
              >
                ↓ Live Scoreboard ({unsavedCount})
              </button>
            )}
            <button
              type="button"
              onClick={openStatusSettingsModal}
              className="text-xs font-bold px-3 py-1.5 rounded-xl bg-amber-400 text-slate-950 hover:bg-amber-300 cursor-pointer"
            >
              ⚙ Status Source
            </button>
            {deleteUnlocked && (
              <button
                type="button"
                onClick={() => {
                  setDeleteUnlocked(false);
                  setDeletePasswordSession('');
                  showNotice('ok', 'Delete controls locked.');
                }}
                className="text-xs font-semibold px-3 py-1.5 rounded-xl bg-white/10 text-white border border-white/20 hover:bg-white/20 cursor-pointer"
              >
                Lock Delete
              </button>
            )}
            <Link
              href="/automation/dp-manifests"
              className="text-xs font-bold px-3 py-1.5 rounded-xl bg-emerald-600 text-white hover:bg-emerald-500"
            >
              Master Manifests
            </Link>
            <Link
              href="/automation/dp-daily-report"
              className="text-xs font-bold px-3 py-1.5 rounded-xl bg-sky-600 text-white hover:bg-sky-500"
            >
              Daily Report
            </Link>
            <Link
              href="/automation/gdt-setup"
              className="text-xs font-bold px-3 py-1.5 rounded-xl bg-white/15 border border-white/20 text-white hover:bg-white/25"
            >
              DP Setup
            </Link>
          </div>
        </div>
      </header>

      <div className="w-full max-w-7xl mx-auto p-3 sm:p-4 md:p-6 space-y-4">
        {notice && (
          <div
            className={`px-4 py-3 rounded-2xl text-sm font-bold border flex items-center justify-between gap-2 shadow-sm ${
              notice.type === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            <span>{notice.text}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="text-xs font-black opacity-70 hover:opacity-100 cursor-pointer"
            >
              ✕
            </button>
          </div>
        )}

        {/* SECTION 1: PORTAL SWITCHER + SPACIOUS SPORTY DATE PICKER EXECUTION BAR */}
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-sm space-y-4">
          {/* Row 1: Server Switcher + Counts */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-extrabold text-slate-400 uppercase mr-1">Server:</span>
              <button
                type="button"
                onClick={() => setSelectedSiteId(ALL_PORTALS)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                  isAllPortals
                    ? 'bg-slate-900 text-white shadow-sm'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                ★ All Portals (LPG → NFI)
              </button>
              {sites.map((site) => {
                const lpg = isLpgSite(site.id);
                const active = selectedSiteId === site.id;
                return (
                  <button
                    key={site.id}
                    type="button"
                    onClick={() => setSelectedSiteId(site.id)}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                      active
                        ? lpg
                          ? 'bg-indigo-600 text-white shadow-sm'
                          : 'bg-emerald-600 text-white shadow-sm'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {site.site_name}
                  </button>
                );
              })}

              <div className="flex flex-wrap items-center gap-1.5 ml-1 text-[11px]">
                <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 font-bold">
                  Active ({periodLabel}): {portalMasterCounts.active}
                </span>
                <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 font-semibold border border-slate-200">
                  Inactive: {portalMasterCounts.inactive}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setManageReportsOpen(true)}
              className="text-xs font-bold px-3 py-1.5 rounded-xl bg-slate-100 text-slate-800 border border-slate-300 hover:bg-slate-200 cursor-pointer"
            >
              ⚙ Manage Reports ({hiddenReportsCount} Hidden)
            </button>
          </div>

          {/* Row 2: Active Status Mode + Target PC */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="text-[11px] font-black text-emerald-800 uppercase">
                Active Status Mode:
              </span>
              <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200 text-xs">
                <button
                  type="button"
                  onClick={() => setValidityMode('date')}
                  className={`px-3 py-1.5 rounded-lg font-extrabold cursor-pointer ${
                    validityMode === 'date'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-slate-700 hover:bg-white'
                  }`}
                >
                  By Date
                </button>
                <button
                  type="button"
                  onClick={() => setValidityMode('month')}
                  className={`px-3 py-1.5 rounded-lg font-extrabold cursor-pointer ${
                    validityMode === 'month'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-slate-700 hover:bg-white'
                  }`}
                >
                  Whole Month
                </button>
              </div>
              {validityMode === 'month' && (
                <input
                  type="month"
                  value={selectedMonth}
                  onChange={(e) => {
                    const ym = e.target.value;
                    setSelectedMonth(ym);
                    const { start, end } = getMonthBounds(ym);
                    if (start) setBeginDate(start);
                    if (end) setEndDate(end);
                  }}
                  className="text-xs font-bold px-3 py-2 rounded-xl border-2 border-emerald-300 bg-emerald-50/40"
                />
              )}
            </div>

            <div className="flex items-center gap-2 text-xs">
              <span className="font-bold text-slate-600">Target PC:</span>
              <select
                value={targetWorkerId}
                onChange={(e) => setTargetWorkerId(e.target.value)}
                className="text-xs font-bold px-3 py-2 rounded-xl border border-indigo-300 bg-indigo-50/40 text-slate-900 cursor-pointer"
              >
                <option value="AUTO">Auto (Any Free PC)</option>
                {workers.map((w) => (
                  <option key={w.worker_id} value={w.worker_id}>
                    {w.worker_name} ({w.status.toUpperCase()})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Row 3: Dedicated Spacious Row for SportyDatePicker(s) + Fetch Actions */}
          {needsDateRange ? (
            <div className="space-y-3 pt-1">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <SportyDatePicker
                  label="Begin Date (GMT+6)"
                  value={beginDate}
                  onChange={(d) => setBeginDate(d)}
                  required
                />
                <SportyDatePicker
                  label="End Date (Range • GMT+6)"
                  value={endDate}
                  onChange={(d) => setEndDate(d)}
                  align="right"
                  required
                />
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={handleFetchSelected}
                  disabled={submittingJob || activeJobIds.length > 0 || totalSelectedCount === 0}
                  className="flex-1 sm:flex-none min-w-[230px] py-2.5 px-5 rounded-xl bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-700 hover:to-blue-700 text-white text-xs sm:text-sm font-black disabled:opacity-45 shadow-md cursor-pointer"
                >
                  {activeJobIds.length > 0
                    ? 'Fetching Live Scores...'
                    : `⚡ Fetch / Update Live Score (${totalSelectedCount})`}
                </button>
                {totalSelectedCount > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={() => setShowPresetModal(true)}
                      className="py-2.5 px-3.5 rounded-xl bg-amber-50 text-amber-800 border border-amber-200 text-xs font-bold hover:bg-amber-100 cursor-pointer"
                    >
                      ★ Save Preset
                    </button>
                    <button
                      type="button"
                      onClick={clearSelection}
                      className="py-2.5 px-3.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold hover:bg-slate-100 cursor-pointer"
                    >
                      Clear ({totalSelectedCount})
                    </button>
                  </>
                )}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end pt-1">
              <div className="lg:col-span-5">
                <SportyDatePicker
                  label="Report Date (GMT+6)"
                  value={beginDate}
                  onChange={(d) => {
                    setBeginDate(d);
                    setEndDate(d);
                  }}
                  required
                />
              </div>

              <div className="lg:col-span-7 flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={handleFetchSelected}
                  disabled={submittingJob || activeJobIds.length > 0 || totalSelectedCount === 0}
                  className="flex-1 sm:flex-none min-w-[230px] py-3 px-5 rounded-2xl bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-700 hover:to-blue-700 text-white text-xs sm:text-sm font-black disabled:opacity-45 shadow-md cursor-pointer"
                >
                  {activeJobIds.length > 0
                    ? 'Fetching Live Scores...'
                    : `⚡ Fetch / Update Live Score (${totalSelectedCount})`}
                </button>
                {totalSelectedCount > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={() => setShowPresetModal(true)}
                      className="py-3 px-3.5 rounded-2xl bg-amber-50 text-amber-800 border border-amber-200 text-xs font-bold hover:bg-amber-100 cursor-pointer"
                    >
                      ★ Save Preset
                    </button>
                    <button
                      type="button"
                      onClick={clearSelection}
                      className="py-3 px-3.5 rounded-2xl border border-slate-300 bg-white text-xs font-semibold hover:bg-slate-100 cursor-pointer"
                    >
                      Clear ({totalSelectedCount})
                    </button>
                  </>
                )}
              </div>
            </div>
          )}

          {/* Row 4: Execution Toggles */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 text-xs">
            <div className="flex flex-wrap items-center gap-4">
              <label
                className="flex items-center gap-1.5 cursor-pointer font-bold text-indigo-800"
                title="Automatically pulls Delivered/Pending/Litigation/Verified summary from each server's configured Details Beneficiary Report"
              >
                <input
                  type="checkbox"
                  checked={includeStatusHint}
                  onChange={(e) => setIncludeStatusHint(e.target.checked)}
                />
                Include Status Hints &amp; Verified Alert
              </label>

              <label className="flex items-center gap-1.5 cursor-pointer text-slate-700">
                <input
                  type="checkbox"
                  checked={downloadPdf}
                  onChange={(e) => setDownloadPdf(e.target.checked)}
                />
                Save PDF to PC
              </label>

              <label className="flex items-center gap-1.5 cursor-pointer text-slate-700">
                <input
                  type="checkbox"
                  checked={downloadExcel}
                  onChange={(e) => setDownloadExcel(e.target.checked)}
                />
                Save Full Excel to PC
              </label>

              <label className="flex items-center gap-1.5 cursor-pointer text-slate-600">
                <input
                  type="checkbox"
                  checked={showBrowser}
                  onChange={(e) => setShowBrowser(e.target.checked)}
                />
                Show Browser
              </label>

              <label className="flex items-center gap-1.5 cursor-pointer text-slate-600">
                <input
                  type="checkbox"
                  checked={recordVideo}
                  onChange={(e) => setRecordVideo(e.target.checked)}
                />
                Record Video
              </label>
            </div>
            {totalSelectedCount > 0 && !needsAnyDate && (
              <span className="text-[11px] text-slate-400">
                Selected report(s) do not require a date filter.
              </span>
            )}
          </div>
        </div>

        {/* ================================================================= */}
        {/* SECTION 2: LIVE SPORTS SCOREBOARD OUTPUT                          */}
        {/* ================================================================= */}
        <div ref={resultsSectionRef} className="space-y-4">
          {allConsoleLogs.length > 0 && (
            <div className="bg-slate-900 text-slate-100 rounded-2xl p-4 text-xs font-mono shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <span className="font-bold text-emerald-400">
                  Live Worker Console ({activeJobIds.length > 0 ? 'Running LPG → NFI' : 'Completed'}
                  {claimedWorkerNames ? ` • PC: ${claimedWorkerNames}` : ''})
                </span>
                {activeJobIds.length === 0 && (
                  <button
                    type="button"
                    onClick={() => setActiveJobs([])}
                    className="text-slate-400 hover:text-white cursor-pointer"
                  >
                    Clear Log
                  </button>
                )}
              </div>
              <div className="max-h-44 overflow-y-auto space-y-1">
                {allConsoleLogs.map((l, i) => (
                  <div key={i} className="[overflow-wrap:anywhere]">
                    <span className="text-slate-400">[{l.time}]</span>{' '}
                    <span className="text-indigo-300">[{l.siteName}]</span> {l.message}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Scoreboard Control Strip */}
          <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-indigo-950 text-white rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 shadow-md">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-emerald-400 mr-1">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                Live Scoreboard
              </span>
              <button
                type="button"
                onClick={() => setResultsTab('live')}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                  resultsTab === 'live'
                    ? 'bg-white text-slate-900'
                    : 'bg-white/10 text-slate-200 hover:bg-white/20'
                }`}
              >
                Today&apos;s Live Board ({unsavedCount})
              </button>
              <button
                type="button"
                onClick={() => setResultsTab('saved')}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                  resultsTab === 'saved'
                    ? 'bg-emerald-500 text-white'
                    : 'bg-white/10 text-slate-200 hover:bg-white/20'
                }`}
              >
                ★ Saved Archives ({savedCount})
              </button>

              {verifiedWarningCardsCount > 0 && (
                <button
                  type="button"
                  onClick={() => setVerifiedOnlyFilter((v) => !v)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-extrabold border transition cursor-pointer ${
                    verifiedOnlyFilter
                      ? 'bg-amber-400 text-slate-950 border-amber-300'
                      : 'bg-amber-500/20 text-amber-200 border-amber-400/50 hover:bg-amber-500/30'
                  }`}
                >
                  ⚠ {verifiedWarningCardsCount} Verified Alert
                  {verifiedWarningCardsCount > 1 ? 's' : ''}
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => fetchDashboardData()}
                className="text-xs px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-semibold border border-white/15 cursor-pointer"
              >
                ↻ Sync View
              </button>
              {resultsTab === 'live' && unsavedCount > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    openProtectedDelete({
                      title: `Clear All Unsaved Live Scores (${
                        isAllPortals ? 'All Portals' : siteNameById(selectedSiteId)
                      })`,
                      description:
                        'All unsaved live scorecards will be removed. Saved Archives remain safe.',
                      confirmLabel: 'Clear All Unsaved',
                      requireTypedDelete: true,
                      previewLines: visibleResults.map(
                        (r) => `${r.report_name} -> ${r.manifest_name} (${r.begin_date})`
                      ),
                      action: 'clear_unsaved_results',
                      payload: { site_id: selectedSiteId },
                    })
                  }
                  className="text-xs px-3 py-1.5 rounded-xl bg-rose-600 text-white hover:bg-rose-700 font-semibold cursor-pointer"
                >
                  Clear All Unsaved
                </button>
              )}
            </div>
          </div>

          {/* SPORTS SCOREBOARD CARDS */}
          {visibleResults.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-1.5 shadow-sm">
              <p className="text-sm font-bold text-slate-700">
                {resultsTab === 'live'
                  ? 'No live scorecards fetched yet'
                  : 'No permanently saved reports yet'}
              </p>
              <p className="text-xs text-slate-500">
                Select active manifests below and click &ldquo;Fetch / Update Live Score&rdquo; —
                live scoreboards and Verified status hints will appear right here.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {visibleResults.map((resItem) => {
                const isLpg = isLpgSite(resItem.site_id);
                const dpLabel =
                  dpNameById(resItem.distribution_point_id) ||
                  (resItem.camp_id ? campNameById(resItem.camp_id) : 'Portal Summary');
                const isBeneficiaryOnly = resItem.report_name.toLowerCase().includes('beneficiary');
                const benStatus = getResolvedBeneficiaryStatus(resItem);
                const hasVerifiedWarning = Boolean(benStatus && benStatus.verified > 0);
                const scoreboard = extractScoreboardMetrics(
                  resItem.headers || [],
                  resItem.rows || []
                );
                const hasTableRows =
                  !isBeneficiaryOnly &&
                  Array.isArray(resItem.headers) &&
                  resItem.headers.length > 0 &&
                  Array.isArray(resItem.rows) &&
                  resItem.rows.length > 0;
                const isWideCard =
                  scoreboard.metrics.length > 3 || Boolean(expandedTableById[resItem.id]);
                const isTableOpen = Boolean(expandedTableById[resItem.id]);
                const rowSearch = (resultSearchById[resItem.id] || '').trim().toLowerCase();
                const filteredRows = rowSearch
                  ? (resItem.rows || []).filter((row) =>
                      row.some((cell) => String(cell).toLowerCase().includes(rowSearch))
                    )
                  : resItem.rows || [];

                const deliveredPct =
                  benStatus && benStatus.total > 0
                    ? Math.min(100, Math.round((benStatus.delivered / benStatus.total) * 100))
                    : 0;

                const validFromText =
                  benStatus?.begin_date_raw || benStatus?.begin_date || resItem.valid_from || '';
                const validToText =
                  benStatus?.end_date_raw || benStatus?.end_date || resItem.valid_to || '';

                return (
                  <div
                    key={resItem.id}
                    className={`${
                      isWideCard ? 'lg:col-span-2' : ''
                    } bg-white rounded-2xl overflow-hidden shadow-md border-2 transition ${
                      hasVerifiedWarning
                        ? 'border-amber-400 ring-2 ring-amber-200/70'
                        : isLpg
                        ? 'border-indigo-200'
                        : 'border-emerald-200'
                    }`}
                  >
                    <div
                      className={`px-4 py-2.5 text-white flex flex-wrap items-center justify-between gap-2 ${
                        isLpg
                          ? 'bg-gradient-to-r from-slate-900 via-indigo-950 to-indigo-800'
                          : 'bg-gradient-to-r from-slate-900 via-emerald-950 to-emerald-800'
                      }`}
                    >
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <span
                          className={`text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full tracking-wider ${
                            isLpg ? 'bg-indigo-500 text-white' : 'bg-emerald-500 text-white'
                          }`}
                        >
                          {siteNameById(resItem.site_id)}
                        </span>
                        <span className="text-sm font-black tracking-tight text-white truncate">
                          {dpLabel}
                        </span>
                        {resItem.camp_id && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-white/15 text-slate-100">
                            {campNameById(resItem.camp_id)}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded bg-black/30 text-emerald-300">
                          {resItem.begin_date}
                          {resItem.end_date && resItem.end_date !== resItem.begin_date
                            ? ` → ${resItem.end_date}`
                            : ''}
                        </span>
                        <button
                          type="button"
                          disabled={activeJobIds.length > 0}
                          onClick={() => handleRefreshSingleCard(resItem)}
                          title="Re-fetch and replace this scorecard with latest portal data"
                          className="text-[11px] font-extrabold px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-white border border-white/20 disabled:opacity-40 cursor-pointer"
                        >
                          {refreshingCardId === resItem.id ? 'Updating...' : '↻ Refresh'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleSaveResult(resItem)}
                          className={`text-[11px] font-bold px-2.5 py-1 rounded-lg border cursor-pointer ${
                            resItem.is_saved
                              ? 'bg-emerald-400 text-slate-950 border-emerald-300'
                              : 'bg-white/10 text-white border-white/20 hover:bg-white/20'
                          }`}
                        >
                          {resItem.is_saved ? '★ Saved' : 'Save'}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            openProtectedDelete({
                              title: 'Delete Fetched Scorecard',
                              description: `Permanently delete "${resItem.manifest_name}" (${resItem.begin_date}).`,
                              confirmLabel: 'Delete',
                              requireTypedDelete: false,
                              previewLines: [
                                `${resItem.report_name} -> ${resItem.manifest_name} (${resItem.begin_date})`,
                              ],
                              action: 'delete_single_result',
                              payload: { result_id: resItem.id },
                            })
                          }
                          className="text-[11px] font-bold px-2 py-1 rounded-lg bg-rose-500/80 hover:bg-rose-600 text-white cursor-pointer"
                        >
                          ✕
                        </button>
                      </div>
                    </div>

                    <div className="p-4 space-y-3.5">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                              {resItem.report_name}
                            </span>
                            {resItem.manifest_type && (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-sky-50 text-sky-800 border border-sky-200">
                                {resItem.manifest_type}
                              </span>
                            )}
                            {(validFromText || validToText) && (
                              <span className="text-[10px] font-semibold text-slate-500">
                                Validity: <strong>{validFromText || '?'}</strong> →{' '}
                                <strong>{validToText || '?'}</strong>
                              </span>
                            )}
                          </div>
                          <h3 className="text-base font-extrabold text-slate-900 leading-snug [overflow-wrap:anywhere]">
                            {resItem.manifest_name}
                          </h3>
                          <p className="text-[10px] text-slate-400">
                            Updated: {formatDhakaTime(resItem.updated_at || resItem.created_at)}
                          </p>
                        </div>

                        {!isBeneficiaryOnly && scoreboard.primaryScore !== null && (
                          <div className="shrink-0 bg-slate-900 text-white rounded-xl px-4 py-2 text-right shadow-sm border border-slate-700">
                            <span className="block text-[9px] font-extrabold uppercase tracking-wider text-emerald-400">
                              {resItem.begin_date} • {scoreboard.primaryLabel}
                            </span>
                            <span className="text-3xl font-black tabular-nums leading-none">
                              {scoreboard.primaryScore.toLocaleString()}
                            </span>
                          </div>
                        )}
                      </div>

                      {!isBeneficiaryOnly && scoreboard.metrics.length > 1 && (
                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2">
                          {scoreboard.metrics.map((metric, mi) => (
                            <div
                              key={mi}
                              className={`p-2.5 rounded-xl border text-center ${
                                metric.isTotal
                                  ? 'bg-slate-900 text-white border-slate-800'
                                  : 'bg-slate-50 text-slate-900 border-slate-200'
                              }`}
                            >
                              <span
                                className={`block text-[10px] font-bold uppercase truncate ${
                                  metric.isTotal ? 'text-emerald-300' : 'text-slate-500'
                                }`}
                                title={metric.label}
                              >
                                {metric.label}
                              </span>
                              <span className="text-xl font-black tabular-nums block mt-0.5">
                                {metric.value.toLocaleString()}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}

                      {hasVerifiedWarning && benStatus && (
                        <div className="p-3 rounded-xl bg-amber-50 border-2 border-amber-400 text-amber-950 flex flex-wrap items-center justify-between gap-2 animate-pulse">
                          <div className="flex items-center gap-2 text-xs">
                            <span className="text-lg leading-none">⚠️</span>
                            <div>
                              <p className="font-extrabold text-amber-950">
                                ACTION REQUIRED: {benStatus.verified.toLocaleString()} Verified
                                Beneficiar{benStatus.verified > 1 ? 'ies' : 'y'} Remaining!
                              </p>
                              <p className="text-[11px] text-amber-900">
                                Verified beneficiaries are not yet delivered. Deliver them before
                                finalizing today&apos;s report.
                              </p>
                            </div>
                          </div>
                          <span className="text-xs font-black px-3 py-1 rounded-full bg-amber-500 text-white">
                            VERIFIED: {benStatus.verified}
                          </span>
                        </div>
                      )}

                      {benStatus && (
                        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                            <span className="font-extrabold uppercase tracking-wide text-slate-700">
                              Manifest Progress Scoreboard ({deliveredPct}%)
                            </span>
                            {benStatus.source_report && (
                              <span className="text-[10px] text-slate-400">
                                Source: {benStatus.source_report}
                              </span>
                            )}
                          </div>

                          <div className="w-full h-2.5 rounded-full bg-slate-200 overflow-hidden flex">
                            <div
                              className="bg-emerald-500 h-full transition-all"
                              style={{ width: `${deliveredPct}%` }}
                              title={`Delivered: ${benStatus.delivered}`}
                            />
                            {benStatus.verified > 0 && benStatus.total > 0 && (
                              <div
                                className="bg-amber-400 h-full"
                                style={{
                                  width: `${Math.max(
                                    2,
                                    Math.round((benStatus.verified / benStatus.total) * 100)
                                  )}%`,
                                }}
                                title={`Verified (Not Delivered): ${benStatus.verified}`}
                              />
                            )}
                            {benStatus.litigation > 0 && benStatus.total > 0 && (
                              <div
                                className="bg-rose-500 h-full"
                                style={{
                                  width: `${Math.max(
                                    1,
                                    Math.round((benStatus.litigation / benStatus.total) * 100)
                                  )}%`,
                                }}
                                title={`Litigation: ${benStatus.litigation}`}
                              />
                            )}
                          </div>

                          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center">
                            <div className="p-2 rounded-lg bg-emerald-50 border border-emerald-200">
                              <span className="block text-[9px] font-extrabold uppercase text-emerald-700">
                                Delivered
                              </span>
                              <span className="text-base font-black text-emerald-950 tabular-nums">
                                {benStatus.delivered.toLocaleString()}
                              </span>
                            </div>
                            <div className="p-2 rounded-lg bg-indigo-50 border border-indigo-200">
                              <span className="block text-[9px] font-extrabold uppercase text-indigo-700">
                                Pending Delivery
                              </span>
                              <span className="text-base font-black text-indigo-950 tabular-nums">
                                {benStatus.pending_delivery.toLocaleString()}
                              </span>
                            </div>
                            <div className="p-2 rounded-lg bg-rose-50 border border-rose-200">
                              <span className="block text-[9px] font-extrabold uppercase text-rose-700">
                                Litigation
                              </span>
                              <span className="text-base font-black text-rose-950 tabular-nums">
                                {benStatus.litigation.toLocaleString()}
                              </span>
                            </div>
                            <div
                              className={`p-2 rounded-lg border ${
                                benStatus.verified > 0
                                  ? 'bg-amber-100 border-amber-400 ring-1 ring-amber-400'
                                  : 'bg-white border-slate-200'
                              }`}
                            >
                              <span
                                className={`block text-[9px] font-extrabold uppercase ${
                                  benStatus.verified > 0 ? 'text-amber-900' : 'text-slate-500'
                                }`}
                              >
                                {benStatus.verified > 0 ? '⚠ Verified' : 'Verified'}
                              </span>
                              <span
                                className={`text-base font-black tabular-nums ${
                                  benStatus.verified > 0 ? 'text-amber-950' : 'text-slate-400'
                                }`}
                              >
                                {benStatus.verified.toLocaleString()}
                              </span>
                            </div>
                            <div className="p-2 rounded-lg bg-slate-900 text-white border border-slate-800">
                              <span className="block text-[9px] font-extrabold uppercase text-slate-300">
                                Total
                              </span>
                              <span className="text-base font-black tabular-nums">
                                {benStatus.total.toLocaleString()}
                              </span>
                            </div>
                          </div>
                        </div>
                      )}

                      {(resItem.pdf_saved_path || resItem.excel_saved_path) && (
                        <div className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-[10px] font-mono text-slate-600 space-y-0.5">
                          {resItem.pdf_saved_path && (
                            <div className="[overflow-wrap:anywhere]">
                              PDF Saved: {resItem.pdf_saved_path}
                            </div>
                          )}
                          {resItem.excel_saved_path && (
                            <div className="[overflow-wrap:anywhere]">
                              Full Excel Saved: {resItem.excel_saved_path}
                            </div>
                          )}
                        </div>
                      )}

                      {hasTableRows && (
                        <div className="pt-1">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedTableById((prev) => ({
                                ...prev,
                                [resItem.id]: !prev[resItem.id],
                              }))
                            }
                            className="text-[11px] font-bold text-indigo-700 hover:underline flex items-center gap-1 cursor-pointer"
                          >
                            {isTableOpen
                              ? '▲ Hide Detailed Report Table'
                              : `▼ View Detailed Report Table (${resItem.rows.length} rows, ${resItem.headers.length} cols)`}
                          </button>

                          {isTableOpen && (
                            <div className="mt-2.5 border border-slate-200 rounded-xl overflow-hidden">
                              {resItem.rows.length > 6 && (
                                <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
                                  <span className="text-[11px] text-slate-500">
                                    Showing {Math.min(filteredRows.length, 200)} of{' '}
                                    {filteredRows.length} rows
                                  </span>
                                  <input
                                    type="text"
                                    value={resultSearchById[resItem.id] || ''}
                                    onChange={(e) =>
                                      setResultSearchById((prev) => ({
                                        ...prev,
                                        [resItem.id]: e.target.value,
                                      }))
                                    }
                                    placeholder="Filter rows..."
                                    className="text-xs px-2.5 py-1 border border-slate-300 rounded-lg w-48 bg-white"
                                  />
                                </div>
                              )}
                              <div className="overflow-x-auto max-h-80 overflow-y-auto">
                                <table className="w-full text-xs text-left border-collapse">
                                  <thead className="bg-slate-100 text-slate-700 sticky top-0">
                                    <tr>
                                      {resItem.headers.map((h, hi) => (
                                        <th
                                          key={hi}
                                          className="px-3 py-2 border-b border-slate-200 font-bold whitespace-nowrap"
                                        >
                                          {h}
                                        </th>
                                      ))}
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-100">
                                    {filteredRows.slice(0, 200).map((row, ri) => (
                                      <tr
                                        key={ri}
                                        className={
                                          isTotalSummaryRow(row)
                                            ? 'bg-indigo-50/80 font-extrabold text-slate-900'
                                            : 'hover:bg-slate-50'
                                        }
                                      >
                                        {row.map((cell, ci) => (
                                          <td
                                            key={ci}
                                            className="px-3 py-1.5 whitespace-nowrap text-slate-800"
                                          >
                                            {cell}
                                          </td>
                                        ))}
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* ================================================================= */}
        {/* SECTION 3: REPORT & MANIFEST SELECTOR (ALL PORTALS LPG -> NFI)    */}
        {/* ================================================================= */}
        {loading ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
            Loading DP Live Catalog...
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
            <div className="px-4 py-3 bg-slate-100/90 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <button
                  type="button"
                  onClick={() => setSelectorMode('all')}
                  className={`px-3.5 py-1.5 rounded-lg font-bold cursor-pointer ${
                    selectorMode === 'all'
                      ? 'bg-slate-900 text-white'
                      : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  All Reports ({regularReportEntries.length + summaryReportEntries.length})
                </button>
                <button
                  type="button"
                  onClick={() => setSelectorMode('favorites')}
                  className={`px-3.5 py-1.5 rounded-lg font-bold cursor-pointer ${
                    selectorMode === 'favorites'
                      ? 'bg-amber-500 text-white'
                      : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  ★ Favorites
                </button>
                <button
                  type="button"
                  onClick={() => setSelectorMode('recent')}
                  className={`px-3.5 py-1.5 rounded-lg font-bold cursor-pointer ${
                    selectorMode === 'recent'
                      ? 'bg-indigo-600 text-white'
                      : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  Recent
                </button>
                <button
                  type="button"
                  onClick={() => setSelectorMode('presets')}
                  className={`px-3.5 py-1.5 rounded-lg font-bold cursor-pointer ${
                    selectorMode === 'presets'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  Presets ({portalPresets.length})
                </button>
              </div>

              {selectorMode !== 'presets' && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleToggleSelectAllActive}
                    disabled={visibleActiveManifestList.length === 0}
                    className={`text-xs font-bold px-3 py-1.5 rounded-lg border transition disabled:opacity-40 cursor-pointer ${
                      allVisibleActiveSelected
                        ? 'bg-emerald-700 text-white border-emerald-700'
                        : 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100'
                    }`}
                  >
                    {allVisibleActiveSelected
                      ? `✓ Unselect All Active (${visibleActiveManifestList.length})`
                      : `Select All Active (${visibleActiveManifestList.length})`}
                  </button>

                  <div className="inline-flex rounded-lg bg-white p-0.5 border border-slate-300 text-xs">
                    <button
                      type="button"
                      onClick={() => setBrowseLayout('by_report')}
                      className={`px-3 py-1 rounded-md font-bold cursor-pointer ${
                        browseLayout === 'by_report'
                          ? 'bg-slate-900 text-white'
                          : 'text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      By Report
                    </button>
                    <button
                      type="button"
                      onClick={() => setBrowseLayout('by_dp')}
                      className={`px-3 py-1 rounded-md font-bold cursor-pointer ${
                        browseLayout === 'by_dp'
                          ? 'bg-indigo-600 text-white'
                          : 'text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      By DP / Camp
                    </button>
                  </div>
                </div>
              )}
            </div>

            {selectorMode === 'presets' ? (
              <div className="divide-y divide-slate-100">
                {portalPresets.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-500">
                    No saved presets yet. Select reports or manifests and click &ldquo;★ Save
                    Preset&rdquo;.
                  </div>
                ) : (
                  portalPresets.map((preset) => (
                    <div
                      key={preset.id}
                      className="p-4 flex flex-wrap items-start justify-between gap-3 hover:bg-slate-50"
                    >
                      <div className="space-y-1.5 min-w-0 flex-1">
                        <h4 className="text-sm font-bold text-slate-900">{preset.preset_name}</h4>
                        <p className="text-[11px] text-slate-500">
                          {preset.items?.length || 0} items • Used {preset.usage_count || 0} times
                        </p>
                        <div className="flex flex-wrap gap-1">
                          {(preset.items || []).slice(0, 8).map((item, idx) => (
                            <span
                              key={idx}
                              className="text-[11px] px-2 py-0.5 rounded bg-slate-100 text-slate-700 [overflow-wrap:anywhere]"
                            >
                              {item.is_summary ? `[Summary] ${item.report_name}` : item.manifest_name}
                            </span>
                          ))}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleApplyPreset(preset)}
                          className="text-xs font-bold px-3 py-1.5 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 cursor-pointer"
                        >
                          Load Preset
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            openProtectedDelete({
                              title: `Delete Preset: ${preset.preset_name}`,
                              description: 'Permanently delete this saved query preset.',
                              confirmLabel: 'Delete Preset',
                              requireTypedDelete: false,
                              previewLines: (preset.items || []).map(
                                (i) => `${i.report_name} -> ${i.manifest_name}`
                              ),
                              action: 'delete_preset',
                              payload: { preset_id: preset.id },
                            })
                          }
                          className="text-xs font-semibold px-2.5 py-1.5 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-100 cursor-pointer"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            ) : (
              <>
                <div className="p-3.5 bg-slate-50/70 border-b border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 items-center text-xs">
                  <input
                    type="text"
                    value={searchText}
                    onChange={(e) => setSearchText(e.target.value)}
                    placeholder="Search report, manifest, DP, or type..."
                    className="lg:col-span-3 px-3 py-2 border border-slate-300 rounded-xl bg-white"
                  />

                  <select
                    value={dpFilter}
                    onChange={(e) => setDpFilter(e.target.value)}
                    className="lg:col-span-3 px-3 py-2 border border-indigo-300 rounded-xl bg-white font-semibold text-slate-800 cursor-pointer"
                  >
                    <option value="ALL">All Distribution Points (DP)</option>
                    {dps.map((dp) => (
                      <option key={dp.id} value={dp.id}>
                        DP: {dp.name}
                      </option>
                    ))}
                    <option value="UNASSIGNED">⚠ Unassigned DP</option>
                  </select>

                  <select
                    value={campFilter}
                    onChange={(e) => setCampFilter(e.target.value)}
                    className="lg:col-span-2 px-3 py-2 border border-slate-300 rounded-xl bg-white font-semibold text-slate-800 cursor-pointer"
                  >
                    <option value="ALL">All Camps</option>
                    {camps.map((c) => (
                      <option key={c.id} value={c.id}>
                        Camp: {c.camp_name}
                      </option>
                    ))}
                    <option value="UNMAPPED">⚠ Unmapped Camp</option>
                  </select>

                  <div className="lg:col-span-4 flex flex-wrap items-center justify-end gap-2">
                    <label
                      className={`flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-xl border cursor-pointer select-none ${
                        showInactive
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={showInactive}
                        onChange={(e) => setShowInactive(e.target.checked)}
                      />
                      Show Inactive ({portalMasterCounts.inactive})
                    </label>

                    {visibleSummaryReportsCount > 0 && (
                      <button
                        type="button"
                        onClick={() => setSummaryOnlyFilter((p) => !p)}
                        className={`text-xs font-bold px-3 py-2 rounded-xl border transition cursor-pointer ${
                          summaryOnlyFilter
                            ? 'bg-purple-600 text-white border-purple-600'
                            : 'bg-purple-50 text-purple-800 border-purple-200 hover:bg-purple-100'
                        }`}
                      >
                        Summary Only ({visibleSummaryReportsCount})
                      </button>
                    )}

                    {(dpFilter !== 'ALL' ||
                      campFilter !== 'ALL' ||
                      searchText.trim() ||
                      summaryOnlyFilter) && (
                      <button
                        type="button"
                        onClick={() => {
                          setDpFilter('ALL');
                          setCampFilter('ALL');
                          setSearchText('');
                          setSummaryOnlyFilter(false);
                        }}
                        className="text-xs font-semibold px-2.5 py-2 rounded-xl text-slate-600 hover:text-slate-900 hover:bg-slate-200 cursor-pointer"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                </div>

                {browseLayout === 'by_report' ? (
                  <div className="divide-y divide-slate-100">
                    {regularReportEntries.length === 0 && summaryReportEntries.length === 0 ? (
                      <div className="p-10 text-center text-xs text-slate-500">
                        No active reports match {periodLabel} and your current filters.
                      </div>
                    ) : (
                      <>
                        {regularReportEntries.map(
                          ({ report, manifests: repMans, activeCount, inactiveHiddenCount }) => {
                            const isOpen = Boolean(expandedReports[report.id]);
                            const selectedCountInRep = repMans.filter(
                              (m) => selectedManifestIds[m.id]
                            ).length;
                            const lpg = isLpgSite(report.site_id);

                            return (
                              <div
                                key={report.id}
                                draggable={selectorMode === 'all'}
                                onDragStart={() => setDragReportId(report.id)}
                                onDragOver={(e) => e.preventDefault()}
                                onDrop={() => handleReportDrop(report.id)}
                                className="p-3.5 hover:bg-slate-50/60 transition"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex items-start gap-2 min-w-0 flex-1">
                                    <span
                                      className="text-xs text-slate-300 hover:text-slate-600 cursor-move select-none mt-0.5"
                                      title="Drag to reorder report globally"
                                    >
                                      ☰
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => handleToggleFavoriteReport(report)}
                                      className={`text-sm leading-none mt-0.5 shrink-0 cursor-pointer ${
                                        report.is_favorite
                                          ? 'text-amber-500'
                                          : 'text-slate-300 hover:text-amber-400'
                                      }`}
                                    >
                                      ★
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setExpandedReports((prev) => ({
                                          ...prev,
                                          [report.id]: !prev[report.id],
                                        }))
                                      }
                                      className="text-left min-w-0 flex-1 flex flex-wrap items-center gap-x-2 gap-y-1 cursor-pointer"
                                    >
                                      <span className="text-[11px] text-slate-400 shrink-0">
                                        {isOpen ? '▼' : '▶'}
                                      </span>
                                      <span
                                        className={`text-[9px] font-extrabold uppercase px-2 py-0.5 rounded text-white ${
                                          lpg ? 'bg-indigo-600' : 'bg-emerald-600'
                                        }`}
                                      >
                                        {siteNameById(report.site_id)}
                                      </span>
                                      <span className="text-sm font-bold text-slate-900">
                                        {report.report_name}
                                      </span>
                                      <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                                        {activeCount > 0 && (
                                          <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold">
                                            {activeCount} Active
                                          </span>
                                        )}
                                        <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-semibold">
                                          {repMans.length} shown
                                        </span>
                                        {inactiveHiddenCount > 0 && (
                                          <span className="text-slate-400">
                                            +{inactiveHiddenCount} inactive hidden
                                          </span>
                                        )}
                                        {selectedCountInRep > 0 && (
                                          <span className="px-2 py-0.5 rounded-full bg-indigo-600 text-white font-bold">
                                            {selectedCountInRep} checked
                                          </span>
                                        )}
                                      </div>
                                    </button>
                                  </div>

                                  <div className="flex items-center gap-1.5 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => handleToggleHideReport(report)}
                                      className="text-[10px] font-semibold px-2 py-1 rounded bg-slate-100 text-slate-600 hover:bg-slate-200 cursor-pointer"
                                    >
                                      Hide
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        openProtectedDelete({
                                          title: `Delete Report: ${report.report_name}`,
                                          description:
                                            'Deletes this report and its linked manifests from catalog.',
                                          confirmLabel: 'Delete Report',
                                          requireTypedDelete: false,
                                          previewLines: repMans.map(
                                            (m) => `${m.manifest_name} [${campNameById(m.camp_id)}]`
                                          ),
                                          action: 'delete_single_report',
                                          payload: { report_id: report.id },
                                        })
                                      }
                                      className="text-[10px] px-2 py-1 rounded bg-rose-50 text-rose-700 hover:bg-rose-100 font-semibold cursor-pointer"
                                    >
                                      Del
                                    </button>
                                  </div>
                                </div>

                                {isOpen && (
                                  <div className="mt-3 ml-5 pl-3 border-l-2 border-indigo-100 space-y-2">
                                    {repMans.length > 1 && (
                                      <div className="flex items-center gap-3 text-[11px]">
                                        <button
                                          type="button"
                                          onClick={() => selectAllInReport(repMans)}
                                          className="font-bold text-indigo-600 hover:underline cursor-pointer"
                                        >
                                          {repMans.every((m) => selectedManifestIds[m.id])
                                            ? 'Unselect all shown manifests'
                                            : `Select all shown (${repMans.length})`}
                                        </button>
                                      </div>
                                    )}

                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                      {repMans.map((m) => {
                                        const isActive = m.effective_active === true;
                                        const isInactive = m.effective_active === false;
                                        const isChecked = Boolean(selectedManifestIds[m.id]);
                                        const validityBadge = getValidityBadge(
                                          m.valid_to,
                                          refDateForRemaining
                                        );
                                        const dpLabel = dpNameById(m.distribution_point_id);

                                        return (
                                          <div
                                            key={m.id}
                                            draggable={selectorMode === 'all'}
                                            onDragStart={(e) => {
                                              e.stopPropagation();
                                              setDragManifest({
                                                reportId: report.id,
                                                manifestId: m.id,
                                              });
                                            }}
                                            onDragOver={(e) => e.preventDefault()}
                                            onDrop={(e) => {
                                              e.stopPropagation();
                                              handleManifestDrop(report.id, m.id);
                                            }}
                                            className={`flex items-start justify-between gap-2 px-3 py-2.5 rounded-xl border text-xs transition ${
                                              isChecked
                                                ? 'bg-indigo-50/90 border-indigo-400 ring-1 ring-indigo-300'
                                                : isActive
                                                ? 'bg-emerald-50/35 border-emerald-300 border-l-4 border-l-emerald-500 hover:bg-emerald-50/65'
                                                : isInactive
                                                ? 'bg-slate-50 border-slate-200 opacity-70 hover:opacity-95'
                                                : 'bg-white border-slate-200 hover:border-slate-300'
                                            }`}
                                          >
                                            <label className="flex items-start gap-2 cursor-pointer min-w-0 flex-1">
                                              <input
                                                type="checkbox"
                                                checked={isChecked}
                                                onChange={() => toggleManifestSelection(m.id)}
                                                className="mt-0.5 shrink-0 w-4 h-4"
                                              />
                                              <div className="min-w-0 flex-1 space-y-1">
                                                {dpLabel && (
                                                  <div className="text-[11px] font-extrabold text-indigo-800">
                                                    {dpLabel}
                                                  </div>
                                                )}
                                                <div className="flex flex-wrap items-center gap-1.5">
                                                  {isActive && (
                                                    <span className="text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-emerald-600 text-white">
                                                      ACTIVE
                                                    </span>
                                                  )}
                                                  {isInactive && (
                                                    <span className="text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-slate-400 text-white">
                                                      INACTIVE
                                                    </span>
                                                  )}
                                                  {(m.verified_count || 0) > 0 && (
                                                    <span className="text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-amber-500 text-white">
                                                      ⚠ {m.verified_count} Verified
                                                    </span>
                                                  )}
                                                  <span
                                                    className={`font-semibold whitespace-normal [overflow-wrap:anywhere] leading-snug ${
                                                      isInactive
                                                        ? 'text-slate-500'
                                                        : 'text-slate-900'
                                                    }`}
                                                  >
                                                    {m.manifest_name}
                                                  </span>
                                                </div>

                                                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[10px] text-slate-500">
                                                  <span className="px-1.5 py-0.2 rounded bg-slate-100 text-slate-700 font-semibold">
                                                    {campNameById(m.camp_id)}
                                                  </span>
                                                  {(m.valid_from || m.valid_to) && (
                                                    <span>
                                                      {m.valid_from || '?'} → {m.valid_to || '?'}
                                                    </span>
                                                  )}
                                                  {validityBadge && (
                                                    <span
                                                      className={`px-1.5 rounded border font-semibold ${validityBadge.cls}`}
                                                    >
                                                      {validityBadge.text}
                                                    </span>
                                                  )}
                                                  {m.target_total > 0 && (
                                                    <span className="text-emerald-800 font-semibold">
                                                      {m.delivered_count}/{m.target_total} del
                                                    </span>
                                                  )}
                                                </div>
                                              </div>
                                            </label>

                                            <div className="flex items-center gap-1 shrink-0">
                                              <button
                                                type="button"
                                                onClick={() => handleToggleFavoriteManifest(m)}
                                                className={`text-sm leading-none px-0.5 cursor-pointer ${
                                                  m.is_favorite
                                                    ? 'text-amber-500'
                                                    : 'text-slate-300 hover:text-amber-400'
                                                }`}
                                              >
                                                ★
                                              </button>
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  openProtectedDelete({
                                                    title: 'Delete Single Manifest',
                                                    description: `Remove "${m.manifest_name}" from "${report.report_name}".`,
                                                    confirmLabel: 'Delete Manifest',
                                                    requireTypedDelete: false,
                                                    previewLines: [
                                                      `${report.report_name} -> ${m.manifest_name}`,
                                                    ],
                                                    action: 'delete_single_manifest',
                                                    payload: { manifest_id: m.id },
                                                  })
                                                }
                                                className="text-[10px] px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 hover:bg-rose-100 font-semibold cursor-pointer"
                                              >
                                                ✕
                                              </button>
                                            </div>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  </div>
                                )}
                              </div>
                            );
                          }
                        )}

                        {summaryReportEntries.length > 0 && (
                          <div className="bg-purple-50/35 p-4 space-y-2.5 border-t-2 border-purple-200">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded bg-purple-600 text-white">
                                Direct Summary Reports ({summaryReportEntries.length})
                              </span>
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                              {summaryReportEntries.map(({ report }) => {
                                const isSummaryChecked = Boolean(
                                  selectedSummaryReportIds[report.id]
                                );
                                const lpg = isLpgSite(report.site_id);
                                return (
                                  <div
                                    key={report.id}
                                    className={`p-3 rounded-xl border transition flex items-start justify-between gap-2 ${
                                      isSummaryChecked
                                        ? 'bg-purple-100/80 border-purple-500 ring-1 ring-purple-300'
                                        : 'bg-white border-purple-200 hover:border-purple-300'
                                    }`}
                                  >
                                    <label className="flex items-start gap-2 cursor-pointer min-w-0 flex-1">
                                      <input
                                        type="checkbox"
                                        checked={isSummaryChecked}
                                        onChange={() => toggleSummaryReportSelection(report.id)}
                                        className="mt-0.5 shrink-0 w-4 h-4 accent-purple-600"
                                      />
                                      <div className="min-w-0 flex-1">
                                        <span
                                          className={`inline-block text-[9px] font-extrabold uppercase px-1.5 py-0.2 rounded text-white mr-1.5 ${
                                            lpg ? 'bg-indigo-600' : 'bg-emerald-600'
                                          }`}
                                        >
                                          {siteNameById(report.site_id)}
                                        </span>
                                        <span className="text-xs font-bold text-slate-900 break-words">
                                          {report.report_name}
                                        </span>
                                      </div>
                                    </label>
                                    <button
                                      type="button"
                                      onClick={() => handleToggleFavoriteReport(report)}
                                      className={`text-sm leading-none cursor-pointer ${
                                        report.is_favorite
                                          ? 'text-amber-500'
                                          : 'text-slate-300 hover:text-amber-400'
                                      }`}
                                    >
                                      ★
                                    </button>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200">
                    {dpGroupedSections.length === 0 ? (
                      <div className="p-10 text-center text-xs text-slate-500">
                        No DP manifests match {periodLabel} and your current filters.
                      </div>
                    ) : (
                      dpGroupedSections.map((sec) => {
                        const isCollapsed = Boolean(collapsedDpGroups[sec.dpKey]);
                        const activeInSec = sec.entries.filter(
                          (e) => e.manifest.effective_active === true
                        ).length;

                        return (
                          <div key={sec.dpKey}>
                            <button
                              type="button"
                              onClick={() =>
                                setCollapsedDpGroups((prev) => ({
                                  ...prev,
                                  [sec.dpKey]: !prev[sec.dpKey],
                                }))
                              }
                              className={`w-full px-4 py-3 flex items-center justify-between gap-2 text-left cursor-pointer ${
                                sec.isUnassigned
                                  ? 'bg-rose-50 text-rose-900'
                                  : 'bg-slate-900 text-white hover:bg-slate-800'
                              }`}
                            >
                              <div className="flex items-center gap-2">
                                <span className="text-[11px] font-bold opacity-70">
                                  {isCollapsed ? '▶' : '▼'}
                                </span>
                                <span className="text-sm font-extrabold">{sec.dpName}</span>
                              </div>
                              <div className="flex items-center gap-1.5 text-[11px]">
                                <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 font-bold">
                                  {activeInSec} Active
                                </span>
                                <span className="px-2.5 py-0.5 rounded-full bg-white/15 text-slate-100 font-semibold">
                                  {sec.entries.length} Total
                                </span>
                              </div>
                            </button>

                            {!isCollapsed && (
                              <div className="p-3 grid grid-cols-1 md:grid-cols-2 gap-2 bg-white">
                                {sec.entries.map(({ report, manifest: m }) => {
                                  const isActive = m.effective_active === true;
                                  const isChecked = Boolean(selectedManifestIds[m.id]);
                                  const lpg = isLpgSite(report.site_id);

                                  return (
                                    <label
                                      key={m.id}
                                      className={`flex items-start justify-between gap-2 px-3 py-2.5 rounded-xl border text-xs cursor-pointer transition ${
                                        isChecked
                                          ? 'bg-indigo-50/90 border-indigo-400 ring-1 ring-indigo-300'
                                          : isActive
                                          ? 'bg-emerald-50/35 border-emerald-200 border-l-4 border-l-emerald-500 hover:bg-emerald-50/60'
                                          : 'bg-slate-50 border-slate-200 opacity-75'
                                      }`}
                                    >
                                      <div className="flex items-start gap-2 min-w-0 flex-1">
                                        <input
                                          type="checkbox"
                                          checked={isChecked}
                                          onChange={() => toggleManifestSelection(m.id)}
                                          className="mt-0.5 shrink-0 w-4 h-4"
                                        />
                                        <div className="min-w-0 flex-1 space-y-0.5">
                                          <div className="flex flex-wrap items-center gap-1.5">
                                            <span
                                              className={`text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded text-white ${
                                                lpg ? 'bg-indigo-600' : 'bg-emerald-600'
                                              }`}
                                            >
                                              {siteNameById(report.site_id)}
                                            </span>
                                            {isActive && (
                                              <span className="text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-emerald-600 text-white">
                                                ACTIVE
                                              </span>
                                            )}
                                            <span className="font-bold text-slate-900 [overflow-wrap:anywhere]">
                                              {m.manifest_name}
                                            </span>
                                          </div>
                                          <div className="text-[10px] text-slate-500 flex flex-wrap gap-x-2.5">
                                            <span className="text-indigo-700 font-semibold">
                                              Report: {report.report_name}
                                            </span>
                                            {(m.valid_from || m.valid_to) && (
                                              <span>
                                                {m.valid_from || '?'} → {m.valid_to || '?'}
                                              </span>
                                            )}
                                          </div>
                                        </div>
                                      </div>
                                      <span className="text-[10px] px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 font-semibold shrink-0">
                                        {campNameById(m.camp_id)}
                                      </span>
                                    </label>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {/* DYNAMIC STATUS SOURCE SETTINGS MODAL */}
      {statusSettingsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
          onClick={() => !savingStatusSources && setStatusSettingsOpen(false)}
        >
          <div
            className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold">Dynamic Beneficiary Status Source Settings</h3>
                <p className="text-xs text-slate-300 mt-0.5">
                  Choose which Details Beneficiary Report provides the short status summary
                  (Delivered, Pending, Litigation, Verified) on each portal server.
                </p>
              </div>
              <button
                type="button"
                disabled={savingStatusSources}
                onClick={() => setStatusSettingsOpen(false)}
                className="text-slate-300 hover:text-white font-bold px-2 py-1 cursor-pointer"
              >
                ✕
              </button>
            </div>
            <form onSubmit={handleSaveStatusSources} className="p-5 space-y-4 text-xs">
              {sites.map((site) => {
                const siteReports = reports.filter((r) => r.site_id === site.id);
                return (
                  <div
                    key={site.id}
                    className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5"
                  >
                    <label className="block font-extrabold text-slate-900">
                      {site.site_name} Server — Status Source Report
                    </label>
                    <select
                      value={statusSourceDrafts[site.id] || ''}
                      onChange={(e) =>
                        setStatusSourceDrafts((prev) => ({
                          ...prev,
                          [site.id]: e.target.value,
                        }))
                      }
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-semibold cursor-pointer"
                    >
                      <option value="">
                        Auto-Detect (Recommended: Details Beneficiary Report 2025 / Details
                        Beneficiary Reports)
                      </option>
                      {siteReports.map((rep) => (
                        <option key={rep.id} value={rep.report_name}>
                          {rep.report_name}
                        </option>
                      ))}
                    </select>
                  </div>
                );
              })}

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={savingStatusSources}
                  onClick={() => setStatusSettingsOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingStatusSources}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold disabled:opacity-50 cursor-pointer"
                >
                  {savingStatusSources ? 'Saving...' : 'Save Status Sources'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* GLOBAL REPORT MANAGER MODAL */}
      {manageReportsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
          onClick={() => setManageReportsOpen(false)}
        >
          <div
            className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[88vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold">
                  Manage Report List —{' '}
                  {isAllPortals ? 'All Portals' : siteNameById(selectedSiteId)}
                </h3>
                <p className="text-xs text-slate-300 mt-0.5">
                  Hide unused reports or move rows up &amp; down globally.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setManageReportsOpen(false)}
                className="text-slate-300 hover:text-white font-bold px-2 py-1 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="px-5 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs">
              <span className="text-slate-600">
                Total: <strong>{allScopedReports.length}</strong> • Visible:{' '}
                <strong className="text-emerald-700">{visiblePortalReports.length}</strong> •
                Hidden: <strong className="text-amber-700">{hiddenReportsCount}</strong>
              </span>
              {hiddenReportsCount > 0 && (
                <button
                  type="button"
                  onClick={handleUnhideAllReports}
                  className="text-xs font-bold text-indigo-600 hover:underline cursor-pointer"
                >
                  Restore All Hidden Reports
                </button>
              )}
            </div>

            <div className="overflow-y-auto divide-y divide-slate-100 flex-1">
              {allScopedReports.map((rep, idx) => (
                <div
                  key={rep.id}
                  draggable
                  onDragStart={() => setDragReportId(rep.id)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => handleReportDrop(rep.id)}
                  className={`px-5 py-3 flex items-center justify-between gap-3 text-xs cursor-move ${
                    rep.is_hidden ? 'bg-slate-50 opacity-65' : 'bg-white hover:bg-slate-50/70'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <span className="text-slate-400 font-bold select-none">☰ #{idx + 1}</span>
                    <div className="min-w-0 flex-1">
                      <span
                        className={`font-bold ${
                          rep.is_hidden ? 'line-through text-slate-500' : 'text-slate-900'
                        }`}
                      >
                        [{siteNameById(rep.site_id)}] {rep.report_name}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleMoveReportStep(rep.id, -1)}
                      disabled={idx === 0}
                      className="px-2 py-1 rounded border border-slate-300 bg-white disabled:opacity-30 font-bold cursor-pointer"
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMoveReportStep(rep.id, 1)}
                      disabled={idx === allScopedReports.length - 1}
                      className="px-2 py-1 rounded border border-slate-300 bg-white disabled:opacity-30 font-bold cursor-pointer"
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleHideReport(rep)}
                      className={`px-3 py-1 rounded-lg font-bold border cursor-pointer ${
                        rep.is_hidden
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                          : 'bg-slate-100 text-slate-700 border-slate-300'
                      }`}
                    >
                      {rep.is_hidden ? 'Show' : 'Hide'}
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => setManageReportsOpen(false)}
                className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SAVE PRESET MODAL */}
      {showPresetModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
          onClick={() => setShowPresetModal(false)}
        >
          <div
            className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Save Query Preset</h3>
              <button
                type="button"
                onClick={() => setShowPresetModal(false)}
                className="text-slate-500 hover:text-slate-900 text-sm font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>
            <form onSubmit={handleSavePreset} className="p-5 space-y-4">
              <p className="text-xs text-slate-500">
                Save your currently selected <strong>{totalSelectedCount}</strong> item(s) for
                1-click loading later.
              </p>
              <input
                type="text"
                value={presetNameInput}
                onChange={(e) => setPresetNameInput(e.target.value)}
                placeholder="e.g., Daily All Camps LPG & NFI"
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm"
                required
                autoFocus
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowPresetModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 cursor-pointer"
                >
                  Save Preset
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* COMMON MASTER PASSWORD PROTECTED DELETE MODAL */}
      {deleteModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
          onClick={closeDeleteModal}
        >
          <div
            className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-lg max-h-[85vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-rose-50 border-b border-rose-100 flex items-start justify-between gap-3">
              <div>
                <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-rose-600 text-white">
                  {deleteModalStep === 1
                    ? 'Step 1: Common Master Password Required'
                    : 'Step 2: Final Confirmation'}
                </span>
                <h3 className="text-base font-bold text-rose-950 mt-1">{deleteModal.title}</h3>
                <p className="text-xs text-rose-800 mt-0.5">{deleteModal.description}</p>
              </div>
              <button
                type="button"
                onClick={closeDeleteModal}
                disabled={deleteSubmitting}
                className="text-rose-700 font-bold text-sm px-2 py-1 cursor-pointer"
              >
                ✕
              </button>
            </div>

            {deleteModalStep === 1 ? (
              <form onSubmit={handleVerifyDeletePassword} className="p-5 space-y-4">
                <input
                  type="password"
                  value={deleteModalPass}
                  onChange={(e) => setDeleteModalPass(e.target.value)}
                  placeholder="Enter Common Master Password..."
                  autoFocus
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
                />
                {deleteModalError && (
                  <p className="text-xs text-rose-600 font-semibold">{deleteModalError}</p>
                )}
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={closeDeleteModal}
                    className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={deleteSubmitting}
                    className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                  >
                    {deleteSubmitting ? 'Verifying...' : 'Verify & Continue ->'}
                  </button>
                </div>
              </form>
            ) : (
              <>
                <div className="p-5 overflow-y-auto space-y-3 flex-1">
                  {deleteModal.previewLines.length > 0 && (
                    <div className="border border-slate-200 rounded-xl bg-slate-50 max-h-48 overflow-y-auto divide-y divide-slate-100">
                      {deleteModal.previewLines.map((line, i) => (
                        <div
                          key={i}
                          className="px-3 py-1.5 text-xs text-slate-700 [overflow-wrap:anywhere]"
                        >
                          {line}
                        </div>
                      ))}
                    </div>
                  )}

                  {deleteModal.requireTypedDelete && (
                    <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 space-y-2">
                      <label className="block text-xs font-semibold text-rose-900">
                        Type <code className="px-1.5 py-0.5 rounded bg-white">DELETE</code> below:
                      </label>
                      <input
                        type="text"
                        value={deleteModalTyped}
                        onChange={(e) => setDeleteModalTyped(e.target.value)}
                        placeholder="Type DELETE..."
                        autoFocus
                        className="w-full px-3 py-1.5 text-sm border border-rose-300 rounded-xl bg-white"
                      />
                    </div>
                  )}

                  {deleteModalError && (
                    <p className="text-xs text-rose-600 font-semibold">{deleteModalError}</p>
                  )}
                </div>

                <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={closeDeleteModal}
                    disabled={deleteSubmitting}
                    className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleExecuteDelete}
                    disabled={
                      deleteSubmitting ||
                      (deleteModal.requireTypedDelete &&
                        deleteModalTyped.trim().toUpperCase() !== 'DELETE')
                    }
                    className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 disabled:opacity-40 cursor-pointer"
                  >
                    {deleteSubmitting ? 'Deleting...' : deleteModal.confirmLabel}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}