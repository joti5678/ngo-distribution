'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import SportyDatePicker from '@/app/components/SportyDatePicker';
import {
  Bookmark,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Eye,
  FileSpreadsheet,
  FileText,
  Layers,
  Loader2,
  Pin,
  Play,
  RefreshCw,
  Settings,
  Square,
  Star,
  Trash2,
  X,
  Zap,
} from 'lucide-react';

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
  word_saved_path?: string | null;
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
  const selectorSectionRef = useRef<HTMLDivElement | null>(null);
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

  // View & Validity Period State (Default: ALL portals — LPG first, then NFI)
  const [selectedSiteId, setSelectedSiteId] = useState<string>(ALL_PORTALS);
  const [browseLayout, setBrowseLayout] = useState<'by_report' | 'by_dp'>('by_report');
  const [selectorMode, setSelectorMode] = useState<'all' | 'favorites' | 'saved' | 'recent'>('all');
  const [selectorCollapsed, setSelectorCollapsed] = useState<boolean>(false);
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

  // Date & Execution Options (Show Browser UNCHECKED by default; Save PDF / Save Word / Save Excel)
  const [beginDate, setBeginDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [includeStatusHint, setIncludeStatusHint] = useState<boolean>(true);
  const [downloadPdf, setDownloadPdf] = useState<boolean>(false);
  const [downloadWord, setDownloadWord] = useState<boolean>(false);
  const [downloadExcel, setDownloadExcel] = useState<boolean>(false);
  const [showBrowser, setShowBrowser] = useState<boolean>(false);
  const [recordVideo, setRecordVideo] = useState<boolean>(false);

  // Quick View Temporary Modal States
  const [quickViewOpen, setQuickViewOpen] = useState<boolean>(false);
  const [quickViewJobIds, setQuickViewJobIds] = useState<string[]>([]);
  const [quickViewResults, setQuickViewResults] = useState<LiveResultItem[]>([]);
  const [pinnedQuickIds, setPinnedQuickIds] = useState<string[]>([]);
  const [closingQuickView, setClosingQuickView] = useState<boolean>(false);

  // Modals: Global Report Manager & Dynamic Status Source Settings
  const [manageReportsOpen, setManageReportsOpen] = useState<boolean>(false);
  const [statusSettingsOpen, setStatusSettingsOpen] = useState<boolean>(false);
  const [statusSourceDrafts, setStatusSourceDrafts] = useState<Record<string, string>>({});
  const [savingStatusSources, setSavingStatusSources] = useState<boolean>(false);

  const [dragReportId, setDragReportId] = useState<string | null>(null);
  const [dragManifest, setDragManifest] = useState<{ reportId: string; manifestId: string } | null>(
    null
  );

  // Saved Group Modal (beside Favorites -> Saved)
  const [showPresetModal, setShowPresetModal] = useState(false);
  const [presetNameInput, setPresetNameInput] = useState('');
  const [savingPreset, setSavingPreset] = useState(false);

  // Results Scoreboard Workspace
  const [resultsTab, setResultsTab] = useState<'live' | 'saved'>('live');
  const [verifiedOnlyFilter, setVerifiedOnlyFilter] = useState<boolean>(false);
  const [expandedTableById, setExpandedTableById] = useState<Record<string, boolean>>({});
  const [resultSearchById, setResultSearchById] = useState<Record<string, string>>({});
  const [refreshingCardId, setRefreshingCardId] = useState<string | null>(null);
  const [syncingAllCards, setSyncingAllCards] = useState<boolean>(false);

  // Live Multi-Job Polling (Supports LPG -> NFI sequence)
  const [activeJobIds, setActiveJobIds] = useState<string[]>([]);
  const [activeJobs, setActiveJobs] = useState<JobStatusItem[]>([]);
  const [submittingJobMode, setSubmittingJobMode] = useState<'live' | 'quick_view' | null>(null);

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

  const scrollToSelector = () => {
    setSelectorCollapsed(false);
    setTimeout(() => {
      selectorSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  useEffect(() => {
    const today = getTodayDhaka();
    setTodayDhaka(today);
    setBeginDate((prev) => prev || today);
    setEndDate((prev) => prev || today);
    setSelectedMonth((prev) => prev || today.slice(0, 7));
  }, []);

  const fetchDashboardData = async (
    jobIdsOverride?: string[],
    quickJobIdsOverride?: string[]
  ) => {
    try {
      const targetJobs = jobIdsOverride !== undefined ? jobIdsOverride : activeJobIds;
      const targetQuickJobs =
        quickJobIdsOverride !== undefined ? quickJobIdsOverride : quickViewJobIds;

      const params = new URLSearchParams();
      if (targetJobs.length > 0) params.set('jobIds', targetJobs.join(','));
      if (targetQuickJobs.length > 0) params.set('quickJobIds', targetQuickJobs.join(','));
      const qs = params.toString();
      const url = qs ? `/api/gdt/live?${qs}` : '/api/gdt/live';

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

      if (targetQuickJobs.length > 0) {
        setQuickViewResults(data.quick_view_results || []);
      }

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
          setSyncingAllCards(false);
          const hasErr = data.jobs.some((j: JobStatusItem) => j.status === 'error');
          if (hasErr) {
            showNotice('err', 'Fetch finished with warnings. Check live worker log.');
          } else {
            showNotice(
              'ok',
              targetQuickJobs.length > 0
                ? 'Quick View ready! Pin any card to Live Board or close to keep board clean.'
                : 'Live Scoreboard updated with fresh values!'
            );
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
      fetchDashboardData(activeJobIds, quickViewJobIds);
    }, intervalMs);
    return () => clearInterval(timer);
  }, [activeJobIds, quickViewJobIds, selectedSiteId]);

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
    return { active, inactive, total: portalMasters.length };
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
    if (visibleMans.length === 0) return;
    const allSelected = visibleMans.every((m) => selectedManifestIds[m.id]);
    setSelectedManifestIds((prev) => {
      const next = { ...prev };
      for (const m of visibleMans) {
        next[m.id] = !allSelected;
      }
      return next;
    });
  };

  const selectAllInDpGroup = (
    entries: { report: ReportItem; manifest: (typeof dynamicManifests)[number] }[]
  ) => {
    if (entries.length === 0) return;
    const allSelected = entries.every((e) => selectedManifestIds[e.manifest.id]);
    setSelectedManifestIds((prev) => {
      const next = { ...prev };
      for (const e of entries) {
        next[e.manifest.id] = !allSelected;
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

  // Core batch dispatcher (used by Fetch to Live Board, Quick View, and 1-Click Run Saved Group)
  const executeBatchesFetch = async (
    site_batches: { site_id: string; items: any[]; begin_date?: string; end_date?: string }[],
    mode: 'live' | 'quick_view',
    itemCount: number,
    dateRangeRequired: boolean
  ) => {
    if (!ensureWorkerReady()) return;
    if (site_batches.length === 0 || itemCount === 0) {
      showNotice('err', 'Select at least one manifest or summary report first.');
      return;
    }

    setSubmittingJobMode(mode);
    try {
      setActiveJobs([]);

      const effectiveBegin = beginDate || todayDhaka || getTodayDhaka();
      const effectiveEnd = dateRangeRequired ? endDate || effectiveBegin : effectiveBegin;

      const res = await callLiveApi('fetch_reports', {
        site_batches,
        begin_date: effectiveBegin,
        end_date: effectiveEnd,
        download_pdf: downloadPdf,
        download_word: downloadWord,
        download_excel: downloadExcel,
        include_status_hint: includeStatusHint,
        quick_view: mode === 'quick_view',
        show_browser: showBrowser,
        record_video: recordVideo,
        target_worker_id: targetWorkerId,
      });

      const jobIds: string[] = res.job_ids || (res.job?.id ? [res.job.id] : []);
      setActiveJobIds(jobIds);

      if (mode === 'quick_view') {
        setQuickViewJobIds(jobIds);
        setQuickViewResults([]);
        setPinnedQuickIds([]);
        setQuickViewOpen(true);
        showNotice(
          'ok',
          `Quick View started for ${itemCount} item(s) — results will display in Quick View without cluttering Live Board.`
        );
      } else {
        setResultsTab('live');
        showNotice(
          'ok',
          `Live Board fetch started for ${itemCount} item(s) across ${site_batches.length} server(s) (LPG → NFI).`
        );
        setTimeout(() => scrollToResults(), 250);
      }
    } catch (err: any) {
      showNotice('err', err.message);
    } finally {
      setSubmittingJobMode(null);
    }
  };

  const handleFetchSelected = async (mode: 'live' | 'quick_view') => {
    if (totalSelectedCount === 0) {
      showNotice('err', 'Select at least one manifest or summary report first.');
      return;
    }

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

    await executeBatchesFetch(site_batches, mode, totalSelectedCount, needsDateRange);
  };

  // Single Card Refresh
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
            begin_date: resItem.begin_date,
            end_date: resItem.end_date || resItem.begin_date,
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
        download_word: downloadWord,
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

  // Quick View Close & Clean Temporary Unpinned Results
  const handleCloseQuickView = async (discardTemporary: boolean) => {
    if (discardTemporary && quickViewJobIds.length > 0) {
      const unpinnedTempIds = quickViewResults
        .filter((r) => !r.is_saved && !pinnedQuickIds.includes(r.id))
        .map((r) => r.id);

      if (unpinnedTempIds.length > 0) {
        setClosingQuickView(true);
        try {
          await callLiveApi('dismiss_quick_view_results', { result_ids: unpinnedTempIds });
        } catch (err: any) {
          showNotice('err', err.message || 'Could not clear temporary Quick View items.');
        } finally {
          setClosingQuickView(false);
        }
      }
    }

    setQuickViewOpen(false);
    setQuickViewJobIds([]);
    setQuickViewResults([]);
    setPinnedQuickIds([]);
    await fetchDashboardData(activeJobIds, []);
  };

  const handlePinQuickResultToBoard = (resItem: LiveResultItem) => {
    setPinnedQuickIds((prev) => (prev.includes(resItem.id) ? prev : [...prev, resItem.id]));
    showNotice('ok', `"${resItem.manifest_name}" pinned to Today's Live Board!`);
  };

  // Status Source Settings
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

  // Saved Group (Save / Select / Direct Run)
  const handleSavePreset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!presetNameInput.trim() || totalSelectedCount === 0) return;
    setSavingPreset(true);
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
      setSelectorMode('saved');
      showNotice('ok', 'Saved group created! Use the Saved tab anytime for 1-click selection or run.');
    } catch (err: any) {
      showNotice('err', err.message);
    } finally {
      setSavingPreset(false);
    }
  };

  const resolvePresetItems = (preset: PresetItem) => {
    const nextManSel: Record<string, boolean> = {};
    const nextSumSel: Record<string, boolean> = {};
    const bySite = new Map<string, any[]>();
    let anyRange = false;
    let count = 0;

    for (const item of preset.items || []) {
      if (item.is_summary || !item.manifest_id) {
        const rep =
          reports.find((r) => r.id === item.report_id) ||
          reports.find((r) => r.report_name === item.report_name);
        if (rep && isDirectSummaryReport(rep)) {
          nextSumSel[rep.id] = true;
          if (rep.date_mode === 'range') anyRange = true;
          const list = bySite.get(rep.site_id) || [];
          list.push({
            report_id: rep.id,
            manifest_id: null,
            report_name: rep.report_name,
            manifest_name: 'Summary Report (Direct)',
            camp_id: null,
            date_mode: rep.date_mode,
            read_mode: rep.read_mode,
            is_summary: true,
          });
          bySite.set(rep.site_id, list);
          count++;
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
        const rep = reportById(foundManifest.report_id);
        if (rep) {
          nextManSel[foundManifest.id] = true;
          if (rep.date_mode === 'range') anyRange = true;
          const list = bySite.get(rep.site_id) || [];
          list.push({
            report_id: rep.id,
            manifest_id: foundManifest.id,
            report_name: rep.report_name,
            manifest_name: foundManifest.manifest_name,
            camp_id: foundManifest.camp_id,
            date_mode: rep.date_mode,
            read_mode: rep.read_mode,
            is_summary: false,
          });
          bySite.set(rep.site_id, list);
          count++;
        }
      }
    }

    const site_batches = Array.from(bySite.entries())
      .sort(([a], [b]) => getSitePriority(a) - getSitePriority(b))
      .map(([site_id, items]) => ({ site_id, items }));

    return { nextManSel, nextSumSel, site_batches, count, anyRange };
  };

  const handleApplyPreset = (preset: PresetItem) => {
    const { nextManSel, nextSumSel, count } = resolvePresetItems(preset);
    setSelectedManifestIds(nextManSel);
    setSelectedSummaryReportIds(nextSumSel);
    showNotice(
      'ok',
      `Selected "${preset.preset_name}" (${count} item(s)) — click Quick View or Live Board above to run.`
    );
    callLiveApi('bump_preset_usage', { preset_id: preset.id }).catch(() => {});
  };

  const handleRunPresetDirectly = async (preset: PresetItem, mode: 'live' | 'quick_view') => {
    const { nextManSel, nextSumSel, site_batches, count, anyRange } = resolvePresetItems(preset);
    if (count === 0) {
      showNotice('err', `No active matching manifests found inside "${preset.preset_name}".`);
      return;
    }
    setSelectedManifestIds(nextManSel);
    setSelectedSummaryReportIds(nextSumSel);
    callLiveApi('bump_preset_usage', { preset_id: preset.id }).catch(() => {});
    await executeBatchesFetch(site_batches, mode, count, anyRange);
  };

  const handleToggleSaveResult = async (resItem: LiveResultItem) => {
    const nextSaved = !resItem.is_saved;
    setResults((prev) =>
      prev.map((r) => (r.id === resItem.id ? { ...r, is_saved: nextSaved } : r))
    );
    setQuickViewResults((prev) =>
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

  // Filter out unpinned temporary Quick View cards from Today's Live Board while Quick View is open
  const activeQuickJobSet = new Set(quickViewJobIds);
  const pinnedQuickSet = new Set(pinnedQuickIds);

  const liveBoardEligibleResults = results.filter((r) => {
    if (
      quickViewOpen &&
      !r.is_saved &&
      r.job_id &&
      activeQuickJobSet.has(r.job_id) &&
      !pinnedQuickSet.has(r.id)
    ) {
      return false;
    }
    return true;
  });

  const scopedResultsBase = liveBoardEligibleResults.filter((r) => {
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

  const unsavedCount = liveBoardEligibleResults.filter(
    (r) => !r.is_saved && (isAllPortals || !r.site_id || r.site_id === selectedSiteId)
  ).length;
  const savedCount = liveBoardEligibleResults.filter(
    (r) => r.is_saved && (isAllPortals || !r.site_id || r.site_id === selectedSiteId)
  ).length;

  // Sync View = Re-trigger ALL loaded reports on the current Live Scoreboard to fetch fresh values!
  const handleSyncAllLoadedCards = async () => {
    if (!ensureWorkerReady()) return;
    const targets = visibleResults.filter((r) => Boolean(r.site_id));
    if (targets.length === 0) {
      await fetchDashboardData();
      showNotice('ok', 'No loaded cards to re-trigger — dashboard view refreshed.');
      return;
    }

    setSyncingAllCards(true);
    try {
      setActiveJobs([]);

      const batchMap = new Map<
        string,
        { site_id: string; begin_date: string; end_date: string; items: any[] }
      >();

      for (const card of targets) {
        const sId = card.site_id!;
        const bDate = card.begin_date || beginDate || todayDhaka || getTodayDhaka();
        const eDate = card.end_date || bDate;
        const batchKey = `${sId}__${bDate}__${eDate}`;
        const isSummary = card.manifest_name === 'Summary Report (Direct)';
        const matchedRep = reports.find(
          (r) => r.site_id === sId && r.report_name === card.report_name
        );

        let batch = batchMap.get(batchKey);
        if (!batch) {
          batch = { site_id: sId, begin_date: bDate, end_date: eDate, items: [] };
          batchMap.set(batchKey, batch);
        }

        const dup = batch.items.some(
          (i) => i.report_name === card.report_name && i.manifest_name === card.manifest_name
        );
        if (!dup) {
          batch.items.push({
            report_id: matchedRep?.id,
            report_name: card.report_name,
            manifest_name: card.manifest_name,
            camp_id: card.camp_id,
            date_mode: matchedRep?.date_mode || (card.end_date ? 'range' : 'single'),
            read_mode: matchedRep?.read_mode || 'html',
            is_summary: isSummary,
          });
        }
      }

      const site_batches = Array.from(batchMap.values()).sort(
        (a, b) => getSitePriority(a.site_id) - getSitePriority(b.site_id)
      );

      const res = await callLiveApi('fetch_reports', {
        site_batches,
        begin_date: beginDate || todayDhaka || getTodayDhaka(),
        end_date: endDate || beginDate || todayDhaka || getTodayDhaka(),
        download_pdf: downloadPdf,
        download_word: downloadWord,
        download_excel: downloadExcel,
        include_status_hint: includeStatusHint,
        show_browser: showBrowser,
        record_video: false,
        target_worker_id: targetWorkerId,
      });

      const jobIds: string[] = res.job_ids || (res.job?.id ? [res.job.id] : []);
      setActiveJobIds(jobIds);
      showNotice(
        'ok',
        `Sync View triggered! Re-fetching all ${targets.length} loaded report(s) for fresh live values...`
      );
    } catch (err: any) {
      setSyncingAllCards(false);
      showNotice('err', err.message || 'Failed to sync loaded reports.');
    }
  };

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
  const isQuickViewRunning = quickViewJobIds.some((id) => activeJobIds.includes(id));

  const workerBadgeColor =
    workerStatus === 'online'
      ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40'
      : workerStatus === 'busy'
      ? 'bg-amber-500/20 text-amber-200 border-amber-400/40'
      : 'bg-rose-500/20 text-rose-200 border-rose-400/40';

  // =========================================================================
  // REUSABLE 1-COLUMN COMPACT HORIZONTAL SCOREBOARD CARD RENDERER
  // =========================================================================
  const renderScoreboardCard = (resItem: LiveResultItem, isInsideQuickView = false) => {
    const isLpg = isLpgSite(resItem.site_id);
    const dpLabel =
      dpNameById(resItem.distribution_point_id) ||
      (resItem.camp_id ? campNameById(resItem.camp_id) : 'Portal Summary');
    const isBeneficiaryOnly = resItem.report_name.toLowerCase().includes('beneficiary');
    const benStatus = getResolvedBeneficiaryStatus(resItem);
    const hasVerifiedWarning = Boolean(benStatus && benStatus.verified > 0);
    const scoreboard = extractScoreboardMetrics(resItem.headers || [], resItem.rows || []);
    const hasTableRows =
      !isBeneficiaryOnly &&
      Array.isArray(resItem.headers) &&
      resItem.headers.length > 0 &&
      Array.isArray(resItem.rows) &&
      resItem.rows.length > 0;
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
    const isPinned = pinnedQuickIds.includes(resItem.id);

    return (
      <div
        key={resItem.id}
        className={`bg-white rounded-2xl overflow-hidden shadow-sm hover:shadow-md border-2 transition ${
          hasVerifiedWarning
            ? 'border-amber-400 ring-2 ring-amber-200/70'
            : isLpg
            ? 'border-indigo-200/90'
            : 'border-emerald-200/90'
        }`}
      >
        {/* Slim Sporty Header Strip */}
        <div
          className={`px-3.5 py-2 text-white flex flex-wrap items-center justify-between gap-2 ${
            isLpg
              ? 'bg-gradient-to-r from-slate-900 via-indigo-950 to-indigo-800'
              : 'bg-gradient-to-r from-slate-900 via-emerald-950 to-emerald-800'
          }`}
        >
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span
              className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full tracking-wider ${
                isLpg ? 'bg-indigo-500 text-white' : 'bg-emerald-500 text-white'
              }`}
            >
              {siteNameById(resItem.site_id)}
            </span>
            <span className="text-xs sm:text-sm font-black tracking-tight text-white truncate">
              {dpLabel}
            </span>
            {resItem.camp_id && (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-white/15 text-slate-100">
                {campNameById(resItem.camp_id)}
              </span>
            )}
            <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded bg-white/10 text-cyan-200 border border-white/15">
              {resItem.report_name}
            </span>
            {resItem.manifest_type && (
              <span className="hidden sm:inline-block text-[10px] font-bold px-2 py-0.5 rounded bg-sky-500/25 text-sky-100">
                {resItem.manifest_type}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded bg-black/30 text-emerald-300">
              {resItem.begin_date}
              {resItem.end_date && resItem.end_date !== resItem.begin_date
                ? ` → ${resItem.end_date}`
                : ''}
            </span>

            {isInsideQuickView && (
              <button
                type="button"
                onClick={() => handlePinQuickResultToBoard(resItem)}
                disabled={isPinned}
                className={`inline-flex items-center gap-1 text-[11px] font-extrabold px-2.5 py-1 rounded-lg border transition cursor-pointer ${
                  isPinned
                    ? 'bg-cyan-400 text-slate-950 border-cyan-300'
                    : 'bg-white/15 hover:bg-white/25 text-cyan-200 border-cyan-400/40'
                }`}
              >
                <Pin size={11} />
                <span>{isPinned ? 'Pinned' : 'Pin to Board'}</span>
              </button>
            )}

            <button
              type="button"
              disabled={activeJobIds.length > 0}
              onClick={() => handleRefreshSingleCard(resItem)}
              title="Re-fetch and replace this scorecard with latest portal data"
              className="inline-flex items-center gap-1 text-[11px] font-extrabold px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-white border border-white/20 disabled:opacity-40 cursor-pointer"
            >
              <RefreshCw size={11} className={refreshingCardId === resItem.id ? 'animate-spin' : ''} />
              <span>{refreshingCardId === resItem.id ? 'Updating...' : 'Refresh'}</span>
            </button>

            <button
              type="button"
              onClick={() => handleToggleSaveResult(resItem)}
              className={`inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-lg border cursor-pointer ${
                resItem.is_saved
                  ? 'bg-emerald-400 text-slate-950 border-emerald-300'
                  : 'bg-white/10 text-white border-white/20 hover:bg-white/20'
              }`}
            >
              <Star size={11} className={resItem.is_saved ? 'fill-slate-950' : ''} />
              <span>{resItem.is_saved ? 'Saved' : 'Archive'}</span>
            </button>

            {!isInsideQuickView && (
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
                title="Delete card"
              >
                ✕
              </button>
            )}
          </div>
        </div>

        {/* Compact Horizontal Body (1 Column Full Width on Desktop, Responsive on Mobile) */}
        <div className="p-3.5 space-y-2.5">
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
            {/* Left Info Zone */}
            <div className="min-w-0 flex-1 space-y-1">
              <h3 className="text-sm sm:text-base font-black text-slate-900 leading-snug [overflow-wrap:anywhere]">
                {resItem.manifest_name}
              </h3>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
                {(validFromText || validToText) && (
                  <span>
                    Validity: <strong className="text-slate-700">{validFromText || '?'}</strong> →{' '}
                    <strong className="text-slate-700">{validToText || '?'}</strong>
                  </span>
                )}
                <span>Updated: {formatDhakaTime(resItem.updated_at || resItem.created_at)}</span>
                {benStatus?.source_report && (
                  <span className="text-[10px] text-slate-400">
                    Source: {benStatus.source_report}
                  </span>
                )}
              </div>

              {/* Multi-Metric Mini Pills (if report has multiple numeric columns) */}
              {!isBeneficiaryOnly && scoreboard.metrics.length > 1 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  {scoreboard.metrics.map((metric, mi) => (
                    <span
                      key={mi}
                      className={`inline-flex items-baseline gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] tabular-nums ${
                        metric.isTotal
                          ? 'bg-slate-900 text-white border-slate-800 font-black'
                          : 'bg-slate-50 text-slate-800 border-slate-200 font-bold'
                      }`}
                    >
                      <span
                        className={`text-[9.5px] uppercase ${
                          metric.isTotal ? 'text-emerald-300' : 'text-slate-500'
                        }`}
                      >
                        {metric.label}:
                      </span>
                      <span className="text-sm font-black">{metric.value.toLocaleString()}</span>
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Right Score & Compact Status Matrix Zone */}
            <div className="flex flex-col md:flex-row items-stretch md:items-center gap-2.5 shrink-0">
              {!isBeneficiaryOnly && scoreboard.primaryScore !== null && (
                <div className="bg-gradient-to-br from-slate-900 to-indigo-950 text-white rounded-xl px-4 py-2 text-right shadow-xs border border-slate-700 flex md:flex-col items-center md:items-end justify-between gap-2 min-w-[130px]">
                  <span className="text-[9.5px] font-extrabold uppercase tracking-wider text-emerald-400">
                    {scoreboard.primaryLabel}
                  </span>
                  <span className="text-2xl sm:text-3xl font-black tabular-nums leading-none">
                    {scoreboard.primaryScore.toLocaleString()}
                  </span>
                </div>
              )}

              {benStatus && (
                <div className="p-2 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 min-w-0 md:min-w-[430px]">
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-black text-slate-700 whitespace-nowrap">
                      Progress {deliveredPct}%
                    </span>
                    <div className="flex-1 h-2 rounded-full bg-slate-200 overflow-hidden flex">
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
                          title={`Verified: ${benStatus.verified}`}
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
                  </div>

                  <div className="grid grid-cols-5 gap-1.5 text-center tabular-nums">
                    <div className="px-1.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200">
                      <span className="block text-[8.5px] font-extrabold uppercase text-emerald-700 truncate">
                        Delivered
                      </span>
                      <span className="text-xs sm:text-sm font-black text-emerald-950">
                        {benStatus.delivered.toLocaleString()}
                      </span>
                    </div>
                    <div className="px-1.5 py-1 rounded-lg bg-indigo-50 border border-indigo-200">
                      <span className="block text-[8.5px] font-extrabold uppercase text-indigo-700 truncate">
                        Pending
                      </span>
                      <span className="text-xs sm:text-sm font-black text-indigo-950">
                        {benStatus.pending_delivery.toLocaleString()}
                      </span>
                    </div>
                    <div className="px-1.5 py-1 rounded-lg bg-rose-50 border border-rose-200">
                      <span className="block text-[8.5px] font-extrabold uppercase text-rose-700 truncate">
                        Litig.
                      </span>
                      <span className="text-xs sm:text-sm font-black text-rose-950">
                        {benStatus.litigation.toLocaleString()}
                      </span>
                    </div>
                    <div
                      className={`px-1.5 py-1 rounded-lg border ${
                        benStatus.verified > 0
                          ? 'bg-amber-100 border-amber-400 ring-1 ring-amber-400'
                          : 'bg-white border-slate-200'
                      }`}
                    >
                      <span
                        className={`block text-[8.5px] font-extrabold uppercase truncate ${
                          benStatus.verified > 0 ? 'text-amber-900' : 'text-slate-500'
                        }`}
                      >
                        {benStatus.verified > 0 ? '⚠ Verif.' : 'Verified'}
                      </span>
                      <span
                        className={`text-xs sm:text-sm font-black ${
                          benStatus.verified > 0 ? 'text-amber-950' : 'text-slate-400'
                        }`}
                      >
                        {benStatus.verified.toLocaleString()}
                      </span>
                    </div>
                    <div className="px-1.5 py-1 rounded-lg bg-slate-900 text-white border border-slate-800">
                      <span className="block text-[8.5px] font-extrabold uppercase text-slate-300 truncate">
                        Total
                      </span>
                      <span className="text-xs sm:text-sm font-black">
                        {benStatus.total.toLocaleString()}
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Verified Alert Strip (Compact) */}
          {hasVerifiedWarning && benStatus && (
            <div className="px-3 py-2 rounded-xl bg-amber-50 border border-amber-400 text-amber-950 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <span>⚠️</span>
                <span className="font-extrabold">
                  ACTION REQUIRED: {benStatus.verified.toLocaleString()} Verified Beneficiar
                  {benStatus.verified > 1 ? 'ies' : 'y'} Remaining (not yet delivered).
                </span>
              </div>
              <span className="text-[10px] font-black px-2.5 py-0.5 rounded-full bg-amber-500 text-white">
                VERIFIED: {benStatus.verified}
              </span>
            </div>
          )}

          {/* Compact Footer Strip: Saved File Paths + Detailed Table Toggle */}
          {(resItem.pdf_saved_path ||
            resItem.word_saved_path ||
            resItem.excel_saved_path ||
            hasTableRows) && (
            <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px]">
              {hasTableRows ? (
                <button
                  type="button"
                  onClick={() =>
                    setExpandedTableById((prev) => ({
                      ...prev,
                      [resItem.id]: !prev[resItem.id],
                    }))
                  }
                  className="inline-flex items-center gap-1 font-extrabold text-indigo-700 hover:text-indigo-900 cursor-pointer"
                >
                  {isTableOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                  <span>
                    {isTableOpen
                      ? 'Hide Detailed Report Table'
                      : `View Detailed Report Table (${resItem.rows.length} rows, ${resItem.headers.length} cols)`}
                  </span>
                </button>
              ) : (
                <span />
              )}

              {(resItem.pdf_saved_path || resItem.word_saved_path || resItem.excel_saved_path) && (
                <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono text-slate-500">
                  {resItem.pdf_saved_path && (
                    <span
                      className="px-2 py-0.5 rounded bg-rose-50 text-rose-800 border border-rose-200 max-w-[260px] truncate"
                      title={resItem.pdf_saved_path}
                    >
                      PDF: {resItem.pdf_saved_path.split('\\').pop()}
                    </span>
                  )}
                  {resItem.word_saved_path && (
                    <span
                      className="px-2 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200 max-w-[260px] truncate"
                      title={resItem.word_saved_path}
                    >
                      Word: {resItem.word_saved_path.split('\\').pop()}
                    </span>
                  )}
                  {resItem.excel_saved_path && (
                    <span
                      className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 max-w-[260px] truncate"
                      title={resItem.excel_saved_path}
                    >
                      Excel: {resItem.excel_saved_path.split('\\').pop()}
                    </span>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Collapsible Detailed Report Table */}
          {hasTableRows && isTableOpen && (
            <div className="mt-2 border border-slate-200 rounded-xl overflow-hidden">
              {resItem.rows.length > 6 && (
                <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-500">
                    Showing {Math.min(filteredRows.length, 200)} of {filteredRows.length} rows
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
                          <td key={ci} className="px-3 py-1.5 whitespace-nowrap text-slate-800">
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
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-slate-100/85 text-slate-800 pb-12">
      {/* SPORTY DARK TOP HEADER BAR */}
      <header className="bg-gradient-to-r from-slate-950 via-indigo-950 to-slate-900 text-white border-b border-indigo-900/50 px-4 md:px-6 py-3 sticky top-0 z-30 shadow-md">
        <div className="max-w-[1620px] mx-auto flex flex-wrap items-center justify-between gap-2.5">
          <div className="min-w-0 flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-indigo-500 to-cyan-500 flex items-center justify-center shadow-sm shrink-0">
              <Zap size={17} className="text-white" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base md:text-lg font-black tracking-tight truncate">
                DP Live Scoreboard &amp; Distribution Status
              </h1>
              <p className="text-[11px] font-semibold text-indigo-200/85 hidden sm:block truncate">
                Quick View or Live Board • Auto LPG → NFI sequence • Verified beneficiary alerts
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <span
              className={`text-[11px] font-extrabold px-2.5 py-1.5 rounded-full border ${workerBadgeColor}`}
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
            <button
              type="button"
              onClick={scrollToSelector}
              className="text-xs font-bold px-2.5 py-1.5 rounded-xl bg-white/10 text-indigo-100 border border-white/15 hover:bg-white/20 cursor-pointer"
            >
              ↑ Selector ({totalSelectedCount})
            </button>
            <button
              type="button"
              onClick={scrollToResults}
              className="text-xs font-bold px-2.5 py-1.5 rounded-xl bg-white/15 text-cyan-200 border border-white/20 hover:bg-white/25 cursor-pointer"
            >
              ↓ Live Board ({unsavedCount})
            </button>
            <button
              type="button"
              onClick={openStatusSettingsModal}
              className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1.5 rounded-xl bg-amber-400 text-slate-950 hover:bg-amber-300 cursor-pointer"
            >
              <Settings size={13} />
              <span>Status Source</span>
            </button>
            <Link
              href="/automation/dp-manifests"
              className="text-xs font-bold px-2.5 py-1.5 rounded-xl bg-emerald-600 text-white hover:bg-emerald-500"
            >
              Manifests
            </Link>
            <Link
              href="/automation/dp-daily-report"
              className="text-xs font-bold px-2.5 py-1.5 rounded-xl bg-sky-600 text-white hover:bg-sky-500"
            >
              Daily Report
            </Link>
            <Link
              href="/automation/gdt-setup"
              className="text-xs font-bold px-2.5 py-1.5 rounded-xl bg-white/15 border border-white/20 text-white hover:bg-white/25"
            >
              DP Setup
            </Link>
          </div>
        </div>
      </header>

      <div className="w-full max-w-[1620px] mx-auto p-3 sm:p-4 md:p-5 space-y-4">
        {notice && (
          <div
            className={`px-4 py-2.5 rounded-2xl text-xs sm:text-sm font-bold border flex items-center justify-between gap-2 shadow-sm ${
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

        {/* ================================================================= */}
        {/* SECTION 1: COMPACT, IDENTIFIABLE TOP EXECUTION CONTROL BAR        */}
        {/* ================================================================= */}
        <div className="bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-4 shadow-sm space-y-3">
          {/* Top Row: Server Switcher + Status Mode + Target PC + Manage Reports */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 pb-2.5 border-b border-slate-100">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-black text-slate-400 uppercase mr-0.5">
                Server:
              </span>
              <button
                type="button"
                onClick={() => setSelectedSiteId(ALL_PORTALS)}
                className={`px-3 py-1.5 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                  isAllPortals
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                ★ All (LPG → NFI)
              </button>
              {sites.map((site) => {
                const lpg = isLpgSite(site.id);
                const active = selectedSiteId === site.id;
                return (
                  <button
                    key={site.id}
                    type="button"
                    onClick={() => setSelectedSiteId(site.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                      active
                        ? lpg
                          ? 'bg-indigo-600 text-white shadow-xs'
                          : 'bg-emerald-600 text-white shadow-xs'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {site.site_name}
                  </button>
                );
              })}

              <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-extrabold ml-1">
                Active: {portalMasterCounts.active}
              </span>
              <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 text-[11px] font-bold border border-slate-200">
                Inactive: {portalMasterCounts.inactive}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <div className="inline-flex rounded-xl bg-slate-100 p-0.5 border border-slate-200">
                <button
                  type="button"
                  onClick={() => setValidityMode('date')}
                  className={`px-2.5 py-1 rounded-lg font-extrabold cursor-pointer ${
                    validityMode === 'date'
                      ? 'bg-emerald-600 text-white shadow-2xs'
                      : 'text-slate-700 hover:bg-white'
                  }`}
                >
                  By Date
                </button>
                <button
                  type="button"
                  onClick={() => setValidityMode('month')}
                  className={`px-2.5 py-1 rounded-lg font-extrabold cursor-pointer ${
                    validityMode === 'month'
                      ? 'bg-emerald-600 text-white shadow-2xs'
                      : 'text-slate-700 hover:bg-white'
                  }`}
                >
                  Month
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
                  className="text-xs font-bold px-2.5 py-1.5 rounded-xl border border-emerald-300 bg-emerald-50/40"
                />
              )}

              <select
                value={targetWorkerId}
                onChange={(e) => setTargetWorkerId(e.target.value)}
                title="Target Worker PC"
                className="text-xs font-bold px-2.5 py-1.5 rounded-xl border border-indigo-200 bg-indigo-50/50 text-slate-900 cursor-pointer"
              >
                <option value="AUTO">PC: Auto (Free)</option>
                {workers.map((w) => (
                  <option key={w.worker_id} value={w.worker_id}>
                    PC: {w.worker_name} ({w.status.toUpperCase()})
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => setManageReportsOpen(true)}
                className="text-xs font-bold px-2.5 py-1.5 rounded-xl bg-slate-100 text-slate-800 border border-slate-300 hover:bg-slate-200 cursor-pointer"
              >
                ⚙ Manage ({hiddenReportsCount})
              </button>
            </div>
          </div>

          {/* Middle Row: Spacious Date Picker(s) + Dual Mode Run Buttons (Quick View vs Live Board) */}
          <div
            className={`grid grid-cols-1 gap-3 items-end ${
              needsDateRange
                ? 'xl:grid-cols-[minmax(260px,1fr)_minmax(260px,1fr)_auto]'
                : 'lg:grid-cols-[minmax(280px,360px)_1fr]'
            }`}
          >
            {needsDateRange ? (
              <>
                <div className="min-w-0">
                  <SportyDatePicker
                    label="Begin Date (GMT+6)"
                    value={beginDate}
                    onChange={(d) => setBeginDate(d)}
                    compact
                    required
                  />
                </div>
                <div className="min-w-0">
                  <SportyDatePicker
                    label="End Date (Range • GMT+6)"
                    value={endDate}
                    onChange={(d) => setEndDate(d)}
                    compact
                    align="right"
                    required
                  />
                </div>
              </>
            ) : (
              <div className="min-w-0">
                <SportyDatePicker
                  label="Report Date (GMT+6)"
                  value={beginDate}
                  onChange={(d) => {
                    setBeginDate(d);
                    setEndDate(d);
                  }}
                  compact
                  required
                />
              </div>
            )}

            {/* Action Buttons: Quick View + Live Board + Save Group + Clear */}
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => handleFetchSelected('quick_view')}
                disabled={
                  submittingJobMode !== null || activeJobIds.length > 0 || totalSelectedCount === 0
                }
                title="View fetched report(s) in a clean popup without cluttering Live Board"
                className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl bg-gradient-to-r from-cyan-600 to-sky-600 hover:brightness-110 text-white text-xs sm:text-sm font-black disabled:opacity-45 shadow-sm transition active:scale-95 cursor-pointer h-[44px]"
              >
                {submittingJobMode === 'quick_view' ? (
                  <Loader2 size={15} className="animate-spin" />
                ) : (
                  <Eye size={15} />
                )}
                <span>Quick View ({totalSelectedCount})</span>
              </button>

              <button
                type="button"
                onClick={() => handleFetchSelected('live')}
                disabled={
                  submittingJobMode !== null || activeJobIds.length > 0 || totalSelectedCount === 0
                }
                title="Fetch and store scorecards on Today's Live Board"
                className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 py-2.5 px-5 rounded-xl bg-gradient-to-r from-indigo-600 via-blue-600 to-violet-600 hover:brightness-110 text-white text-xs sm:text-sm font-black disabled:opacity-45 shadow-md transition active:scale-95 cursor-pointer h-[44px]"
              >
                {submittingJobMode === 'live' || activeJobIds.length > 0 ? (
                  <Loader2 size={15} className="animate-spin" />
                ) : (
                  <Zap size={15} />
                )}
                <span>
                  {activeJobIds.length > 0 && !quickViewOpen
                    ? 'Fetching...'
                    : `Live Board (${totalSelectedCount})`}
                </span>
              </button>

              {totalSelectedCount > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => setShowPresetModal(true)}
                    className="inline-flex items-center gap-1.5 py-2.5 px-3.5 rounded-xl bg-amber-50 text-amber-900 border border-amber-300 text-xs font-extrabold hover:bg-amber-100 transition cursor-pointer h-[44px]"
                    title="Save these selected manifests under a name in the Saved tab"
                  >
                    <Bookmark size={14} />
                    <span>Save Group</span>
                  </button>
                  <button
                    type="button"
                    onClick={clearSelection}
                    className="py-2.5 px-3 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-600 hover:bg-slate-100 cursor-pointer h-[44px]"
                  >
                    Clear
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Bottom Row: Clean Toggles (NO "to PC" text, Added Save Word, Show Browser OFF by default) */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2.5 border-t border-slate-100 text-xs">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
              <label
                className="inline-flex items-center gap-1.5 cursor-pointer font-bold text-indigo-800"
                title="Automatically pulls Delivered/Pending/Litigation/Verified summary from each server's configured Details Beneficiary Report"
              >
                <input
                  type="checkbox"
                  checked={includeStatusHint}
                  onChange={(e) => setIncludeStatusHint(e.target.checked)}
                  className="accent-indigo-600"
                />
                <span>Status Hints &amp; Verified Alert</span>
              </label>

              <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold text-rose-800">
                <input
                  type="checkbox"
                  checked={downloadPdf}
                  onChange={(e) => setDownloadPdf(e.target.checked)}
                  className="accent-rose-600"
                />
                <FileText size={13} />
                <span>Save PDF</span>
              </label>

              <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold text-blue-800">
                <input
                  type="checkbox"
                  checked={downloadWord}
                  onChange={(e) => setDownloadWord(e.target.checked)}
                  className="accent-blue-600"
                />
                <FileText size={13} />
                <span>Save Word</span>
              </label>

              <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold text-emerald-800">
                <input
                  type="checkbox"
                  checked={downloadExcel}
                  onChange={(e) => setDownloadExcel(e.target.checked)}
                  className="accent-emerald-600"
                />
                <FileSpreadsheet size={13} />
                <span>Save Excel</span>
              </label>

              <span className="hidden sm:inline text-slate-300">|</span>

              <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-600">
                <input
                  type="checkbox"
                  checked={showBrowser}
                  onChange={(e) => setShowBrowser(e.target.checked)}
                  className="accent-slate-700"
                />
                <span>Show Browser</span>
              </label>

              <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-600">
                <input
                  type="checkbox"
                  checked={recordVideo}
                  onChange={(e) => setRecordVideo(e.target.checked)}
                  className="accent-slate-700"
                />
                <span>Record Video</span>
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
        {/* SECTION 2 (MOVED TO TOP): REPORT & MANIFEST SELECTOR              */}
        {/* ================================================================= */}
        <div
          ref={selectorSectionRef}
          className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm"
        >
          {/* Selector Top Navigation Bar */}
          <div className="px-3.5 py-2.5 bg-slate-100/90 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <button
                type="button"
                onClick={() => {
                  setSelectorCollapsed(false);
                  setSelectorMode('all');
                }}
                className={`px-3 py-1.5 rounded-xl font-extrabold transition cursor-pointer ${
                  selectorMode === 'all' && !selectorCollapsed
                    ? 'bg-slate-900 text-white shadow-2xs'
                    : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                All Reports ({regularReportEntries.length + summaryReportEntries.length})
              </button>

              <button
                type="button"
                onClick={() => {
                  setSelectorCollapsed(false);
                  setSelectorMode('favorites');
                }}
                className={`px-3 py-1.5 rounded-xl font-extrabold transition cursor-pointer ${
                  selectorMode === 'favorites' && !selectorCollapsed
                    ? 'bg-amber-500 text-white shadow-2xs'
                    : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                ★ Favorites
              </button>

              {/* NEW "Saved" TAB BESIDE FAVORITES */}
              <button
                type="button"
                onClick={() => {
                  setSelectorCollapsed(false);
                  setSelectorMode('saved');
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-extrabold transition cursor-pointer ${
                  selectorMode === 'saved' && !selectorCollapsed
                    ? 'bg-emerald-600 text-white shadow-2xs'
                    : 'bg-emerald-50/70 border border-emerald-200 text-emerald-900 hover:bg-emerald-100'
                }`}
              >
                <Bookmark size={12} />
                <span>Saved ({portalPresets.length})</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setSelectorCollapsed(false);
                  setSelectorMode('recent');
                }}
                className={`px-3 py-1.5 rounded-xl font-extrabold transition cursor-pointer ${
                  selectorMode === 'recent' && !selectorCollapsed
                    ? 'bg-indigo-600 text-white shadow-2xs'
                    : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                Recent
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {selectorMode !== 'saved' && !selectorCollapsed && (
                <>
                  <button
                    type="button"
                    onClick={handleToggleSelectAllActive}
                    disabled={visibleActiveManifestList.length === 0}
                    className={`text-xs font-extrabold px-3 py-1.5 rounded-xl border transition disabled:opacity-40 cursor-pointer ${
                      allVisibleActiveSelected
                        ? 'bg-emerald-700 text-white border-emerald-700'
                        : 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100'
                    }`}
                  >
                    {allVisibleActiveSelected
                      ? `✓ Unselect All Active (${visibleActiveManifestList.length})`
                      : `Select All Active (${visibleActiveManifestList.length})`}
                  </button>

                  <div className="inline-flex rounded-xl bg-white p-0.5 border border-slate-300 text-xs">
                    <button
                      type="button"
                      onClick={() => setBrowseLayout('by_report')}
                      className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer ${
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
                      className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer ${
                        browseLayout === 'by_dp'
                          ? 'bg-indigo-600 text-white'
                          : 'text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      By DP / Camp
                    </button>
                  </div>
                </>
              )}

              <button
                type="button"
                onClick={() => setSelectorCollapsed((v) => !v)}
                className="inline-flex items-center gap-1 text-xs font-extrabold px-2.5 py-1.5 rounded-xl bg-white border border-slate-300 text-slate-700 hover:bg-slate-200 cursor-pointer"
                title={selectorCollapsed ? 'Expand report & manifest list' : 'Collapse selector to focus on Live Scoreboard'}
              >
                {selectorCollapsed ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
                <span>{selectorCollapsed ? 'Expand List' : 'Collapse'}</span>
              </button>
            </div>
          </div>

          {!selectorCollapsed && (
            <>
              {loading ? (
                <div className="p-8 text-center text-xs font-bold text-slate-500 flex items-center justify-center gap-2">
                  <Loader2 size={16} className="animate-spin text-indigo-600" />
                  <span>Loading DP Live Catalog...</span>
                </div>
              ) : selectorMode === 'saved' ? (
                /* SAVED GROUPS TAB: Quick Select OR Instant Quick View / Live Board Run */
                <div className="divide-y divide-slate-100">
                  <div className="px-4 py-2.5 bg-emerald-50/60 border-b border-emerald-200/70 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-emerald-950">
                      Save any combination of manifests under a custom name for 1-click selection or
                      instant execution.
                    </span>
                    <button
                      type="button"
                      disabled={totalSelectedCount === 0}
                      onClick={() => setShowPresetModal(true)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold disabled:opacity-40 cursor-pointer"
                    >
                      <Bookmark size={12} />
                      <span>+ Save Current Selection ({totalSelectedCount})</span>
                    </button>
                  </div>

                  {portalPresets.length === 0 ? (
                    <div className="p-8 text-center text-xs text-slate-500">
                      No saved manifest groups yet. Check manifests from &ldquo;All Reports&rdquo;
                      and click <strong>Save Group</strong>.
                    </div>
                  ) : (
                    portalPresets.map((preset) => (
                      <div
                        key={preset.id}
                        className="p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 hover:bg-slate-50/80 transition"
                      >
                        <div className="space-y-1.5 min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center gap-1 text-xs font-black text-emerald-950">
                              <Bookmark size={13} className="text-emerald-600" />
                              {preset.preset_name}
                            </span>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200">
                              {preset.items?.length || 0} item(s)
                            </span>
                            <span className="text-[10px] text-slate-400 font-semibold">
                              Used {preset.usage_count || 0}×
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-1">
                            {(preset.items || []).slice(0, 10).map((item, idx) => (
                              <span
                                key={idx}
                                className="text-[10.5px] px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200/80 [overflow-wrap:anywhere]"
                              >
                                {item.is_summary
                                  ? `[Summary] ${item.report_name}`
                                  : item.manifest_name}
                              </span>
                            ))}
                            {(preset.items?.length || 0) > 10 && (
                              <span className="text-[10px] text-slate-400 font-bold px-1.5 py-0.5">
                                +{(preset.items?.length || 0) - 10} more
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleApplyPreset(preset)}
                            className="inline-flex items-center gap-1 text-xs font-extrabold px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 cursor-pointer"
                          >
                            <CheckSquare size={12} />
                            <span>Select</span>
                          </button>

                          <button
                            type="button"
                            disabled={activeJobIds.length > 0}
                            onClick={() => handleRunPresetDirectly(preset, 'quick_view')}
                            className="inline-flex items-center gap-1 text-xs font-extrabold px-3 py-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-700 text-white disabled:opacity-45 cursor-pointer"
                          >
                            <Eye size={12} />
                            <span>Quick View</span>
                          </button>

                          <button
                            type="button"
                            disabled={activeJobIds.length > 0}
                            onClick={() => handleRunPresetDirectly(preset, 'live')}
                            className="inline-flex items-center gap-1 text-xs font-extrabold px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-45 cursor-pointer"
                          >
                            <Play size={12} />
                            <span>Run</span>
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              openProtectedDelete({
                                title: `Delete Saved Group: ${preset.preset_name}`,
                                description: 'Permanently delete this saved manifest group.',
                                confirmLabel: 'Delete Saved Group',
                                requireTypedDelete: false,
                                previewLines: (preset.items || []).map(
                                  (i) => `${i.report_name} -> ${i.manifest_name}`
                                ),
                                action: 'delete_preset',
                                payload: { preset_id: preset.id },
                              })
                            }
                            className="text-xs font-bold px-2.5 py-1.5 rounded-xl bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200 cursor-pointer"
                            title="Delete saved group"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              ) : (
                <>
                  {/* Filter Strip */}
                  <div className="p-3 bg-slate-50/70 border-b border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2 items-center text-xs">
                    <input
                      type="text"
                      value={searchText}
                      onChange={(e) => setSearchText(e.target.value)}
                      placeholder="Search report, manifest, DP, or type..."
                      className="lg:col-span-3 px-3 py-2 border border-slate-300 rounded-xl bg-white font-semibold"
                    />

                    <select
                      value={dpFilter}
                      onChange={(e) => setDpFilter(e.target.value)}
                      className="lg:col-span-3 px-3 py-2 border border-indigo-200 rounded-xl bg-white font-semibold text-slate-800 cursor-pointer"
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

                    <div className="lg:col-span-4 flex flex-wrap items-center justify-end gap-1.5">
                      <label
                        className={`flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1.5 rounded-xl border cursor-pointer select-none ${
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
                          className={`text-xs font-bold px-2.5 py-1.5 rounded-xl border transition cursor-pointer ${
                            summaryOnlyFilter
                              ? 'bg-purple-600 text-white border-purple-600'
                              : 'bg-purple-50 text-purple-800 border-purple-200 hover:bg-purple-100'
                          }`}
                        >
                          Summary ({visibleSummaryReportsCount})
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
                          className="text-xs font-bold px-2.5 py-1.5 rounded-xl text-rose-600 hover:bg-rose-50 cursor-pointer"
                        >
                          Reset
                        </button>
                      )}
                    </div>
                  </div>

                  {browseLayout === 'by_report' ? (
                    <div className="divide-y divide-slate-100">
                      {regularReportEntries.length === 0 && summaryReportEntries.length === 0 ? (
                        <div className="p-8 text-center text-xs text-slate-500">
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
                              const allInRepSelected =
                                repMans.length > 0 &&
                                repMans.every((m) => selectedManifestIds[m.id]);
                              const lpg = isLpgSite(report.site_id);

                              return (
                                <div
                                  key={report.id}
                                  draggable={selectorMode === 'all'}
                                  onDragStart={() => setDragReportId(report.id)}
                                  onDragOver={(e) => e.preventDefault()}
                                  onDrop={() => handleReportDrop(report.id)}
                                  className="px-3.5 py-2.5 hover:bg-slate-50/70 transition"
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

                                    {/* Right Actions: Select All / Unselect All + Hide + Del */}
                                    <div className="flex items-center gap-1.5 shrink-0">
                                      <button
                                        type="button"
                                        disabled={repMans.length === 0}
                                        onClick={() => selectAllInReport(repMans)}
                                        className={`inline-flex items-center gap-1 text-[10.5px] font-extrabold px-2.5 py-1 rounded-lg border transition disabled:opacity-40 cursor-pointer ${
                                          allInRepSelected
                                            ? 'bg-indigo-600 text-white border-indigo-600'
                                            : 'bg-indigo-50 text-indigo-800 border-indigo-200 hover:bg-indigo-100'
                                        }`}
                                        title="Select or Unselect all shown manifests under this report"
                                      >
                                        {allInRepSelected ? (
                                          <CheckSquare size={11} />
                                        ) : (
                                          <Square size={11} />
                                        )}
                                        <span>
                                          {allInRepSelected
                                            ? 'Unselect All'
                                            : `Select All (${repMans.length})`}
                                        </span>
                                      </button>

                                      <button
                                        type="button"
                                        onClick={() => handleToggleHideReport(report)}
                                        className="text-[10.5px] font-semibold px-2 py-1 rounded-lg bg-slate-100 text-slate-600 hover:bg-slate-200 cursor-pointer"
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
                                              (m) =>
                                                `${m.manifest_name} [${campNameById(m.camp_id)}]`
                                            ),
                                            action: 'delete_single_report',
                                            payload: { report_id: report.id },
                                          })
                                        }
                                        className="text-[10.5px] px-2 py-1 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-100 font-semibold cursor-pointer"
                                      >
                                        Del
                                      </button>
                                    </div>
                                  </div>

                                  {isOpen && (
                                    <div className="mt-2.5 ml-5 pl-3 border-l-2 border-indigo-100">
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
                                              className={`flex items-start justify-between gap-2 px-3 py-2 rounded-xl border text-xs transition ${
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
                                                  className="mt-0.5 shrink-0 w-4 h-4 accent-indigo-600"
                                                />
                                                <div className="min-w-0 flex-1 space-y-0.5">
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
                            <div className="bg-purple-50/35 p-3.5 space-y-2 border-t-2 border-purple-200">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded bg-purple-600 text-white">
                                  Direct Summary Reports ({summaryReportEntries.length})
                                </span>
                              </div>
                              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
                                {summaryReportEntries.map(({ report }) => {
                                  const isSummaryChecked = Boolean(
                                    selectedSummaryReportIds[report.id]
                                  );
                                  const lpg = isLpgSite(report.site_id);
                                  return (
                                    <div
                                      key={report.id}
                                      className={`p-2.5 rounded-xl border transition flex items-start justify-between gap-2 ${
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
                    /* BY DP / CAMP VIEW */
                    <div className="divide-y divide-slate-200">
                      {dpGroupedSections.length === 0 ? (
                        <div className="p-8 text-center text-xs text-slate-500">
                          No DP manifests match {periodLabel} and your current filters.
                        </div>
                      ) : (
                        dpGroupedSections.map((sec) => {
                          const isCollapsed = Boolean(collapsedDpGroups[sec.dpKey]);
                          const activeInSec = sec.entries.filter(
                            (e) => e.manifest.effective_active === true
                          ).length;
                          const allSecSelected =
                            sec.entries.length > 0 &&
                            sec.entries.every((e) => selectedManifestIds[e.manifest.id]);

                          return (
                            <div key={sec.dpKey}>
                              <div
                                className={`px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 ${
                                  sec.isUnassigned
                                    ? 'bg-rose-50 text-rose-900'
                                    : 'bg-slate-900 text-white'
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={() =>
                                    setCollapsedDpGroups((prev) => ({
                                      ...prev,
                                      [sec.dpKey]: !prev[sec.dpKey],
                                    }))
                                  }
                                  className="flex items-center gap-2 text-left flex-1 min-w-0 cursor-pointer"
                                >
                                  <span className="text-[11px] font-bold opacity-70">
                                    {isCollapsed ? '▶' : '▼'}
                                  </span>
                                  <span className="text-sm font-extrabold truncate">
                                    {sec.dpName}
                                  </span>
                                </button>
                                <div className="flex items-center gap-1.5 text-[11px] shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => selectAllInDpGroup(sec.entries)}
                                    className={`px-2.5 py-0.5 rounded-lg font-extrabold border cursor-pointer ${
                                      allSecSelected
                                        ? 'bg-indigo-500 text-white border-indigo-400'
                                        : 'bg-white/15 text-white border-white/25 hover:bg-white/25'
                                    }`}
                                  >
                                    {allSecSelected ? 'Unselect All' : 'Select All'}
                                  </button>
                                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 font-bold">
                                    {activeInSec} Active
                                  </span>
                                  <span className="px-2 py-0.5 rounded-full bg-white/15 text-slate-100 font-semibold">
                                    {sec.entries.length}
                                  </span>
                                </div>
                              </div>

                              {!isCollapsed && (
                                <div className="p-3 grid grid-cols-1 md:grid-cols-2 gap-2 bg-white">
                                  {sec.entries.map(({ report, manifest: m }) => {
                                    const isActive = m.effective_active === true;
                                    const isChecked = Boolean(selectedManifestIds[m.id]);
                                    const lpg = isLpgSite(report.site_id);

                                    return (
                                      <label
                                        key={m.id}
                                        className={`flex items-start justify-between gap-2 px-3 py-2 rounded-xl border text-xs cursor-pointer transition ${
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
                                            className="mt-0.5 shrink-0 w-4 h-4 accent-indigo-600"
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
            </>
          )}
        </div>

        {/* ================================================================= */}
        {/* SECTION 3: LIVE SCOREBOARD OUTPUT (1-COLUMN COMPACT HORIZONTAL)   */}
        {/* ================================================================= */}
        <div ref={resultsSectionRef} className="space-y-3.5">
          {allConsoleLogs.length > 0 && !quickViewOpen && (
            <div className="bg-slate-900 text-slate-100 rounded-2xl p-3.5 text-xs font-mono shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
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
              <div className="max-h-40 overflow-y-auto space-y-1">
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
          <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-indigo-950 text-white rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-2.5 shadow-md">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-emerald-400 mr-1">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                Live Scoreboard
              </span>
              <button
                type="button"
                onClick={() => setResultsTab('live')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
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
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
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

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={activeJobIds.length > 0 || syncingAllCards}
                onClick={handleSyncAllLoadedCards}
                title="Re-trigger all currently loaded reports in this view to fetch updated live values from the portal"
                className="inline-flex items-center gap-1.5 text-xs px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:brightness-110 text-slate-950 font-black shadow-xs disabled:opacity-45 transition active:scale-95 cursor-pointer"
              >
                <RefreshCw
                  size={13}
                  className={syncingAllCards || activeJobIds.length > 0 ? 'animate-spin' : ''}
                />
                <span>
                  {syncingAllCards
                    ? 'Re-Triggering All...'
                    : `Sync View (${visibleResults.length})`}
                </span>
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
                  className="text-xs px-3 py-1.5 rounded-xl bg-rose-600 text-white hover:bg-rose-700 font-bold cursor-pointer"
                >
                  Clear All Unsaved
                </button>
              )}
            </div>
          </div>

          {/* 1-COLUMN FULL-WIDTH COMPACT CARDS */}
          {visibleResults.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-1.5 shadow-sm">
              <p className="text-sm font-bold text-slate-700">
                {resultsTab === 'live'
                  ? 'No live scorecards on the board yet'
                  : 'No permanently saved archives yet'}
              </p>
              <p className="text-xs text-slate-500">
                Select manifests above and click <strong>Quick View</strong> (temporary view) or{' '}
                <strong>Live Board</strong> (keep on dashboard).
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3">
              {visibleResults.map((resItem) => renderScoreboardCard(resItem, false))}
            </div>
          )}
        </div>
      </div>

      {/* =================================================================== */}
      {/* QUICK VIEW POPUP MODAL (TEMPORARY VIEW — ZERO BOARD CLUTTER)        */}
      {/* =================================================================== */}
      {quickViewOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-3 sm:p-4"
          onClick={() => !isQuickViewRunning && !closingQuickView && handleCloseQuickView(true)}
        >
          <div
            className="bg-slate-100 w-full max-w-6xl max-h-[92vh] rounded-3xl shadow-2xl border border-slate-300 flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 bg-gradient-to-r from-slate-950 via-cyan-950 to-indigo-950 text-white flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-cyan-500/20 border border-cyan-400/40 text-cyan-300 flex items-center justify-center">
                  <Eye size={17} />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-black">
                    Quick View Results ({quickViewResults.length})
                  </h3>
                  <p className="text-[11px] text-cyan-200/85">
                    Temporary view — closing clears unpinned cards so your Live Board stays clean.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {quickViewResults.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setPinnedQuickIds(quickViewResults.map((r) => r.id));
                      showNotice(
                        'ok',
                        `All ${quickViewResults.length} card(s) pinned to Today's Live Board!`
                      );
                    }}
                    className="inline-flex items-center gap-1 text-xs font-extrabold px-3 py-1.5 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white cursor-pointer"
                  >
                    <Pin size={12} />
                    <span>Pin All to Board</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={closingQuickView}
                  onClick={() => handleCloseQuickView(true)}
                  className="inline-flex items-center gap-1 text-xs font-black px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white cursor-pointer"
                >
                  <X size={14} />
                  <span>{closingQuickView ? 'Clearing...' : 'Close & Clear'}</span>
                </button>
              </div>
            </div>

            <div className="p-4 overflow-y-auto flex-1 space-y-3">
              {(isQuickViewRunning || allConsoleLogs.length > 0) && (
                <div className="bg-slate-900 text-slate-100 rounded-2xl p-3.5 text-xs font-mono">
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <span className="font-bold text-cyan-300 flex items-center gap-2">
                      {isQuickViewRunning && <Loader2 size={13} className="animate-spin" />}
                      <span>
                        Quick View Worker Progress (
                        {isQuickViewRunning ? 'Fetching Live Data...' : 'Completed'}
                        {claimedWorkerNames ? ` • PC: ${claimedWorkerNames}` : ''})
                      </span>
                    </span>
                  </div>
                  <div className="max-h-32 overflow-y-auto space-y-1">
                    {allConsoleLogs.map((l, i) => (
                      <div key={i} className="[overflow-wrap:anywhere]">
                        <span className="text-slate-400">[{l.time}]</span>{' '}
                        <span className="text-cyan-300">[{l.siteName}]</span> {l.message}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {quickViewResults.length === 0 ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-2">
                  {isQuickViewRunning ? (
                    <div className="inline-flex items-center gap-2 text-cyan-700 font-extrabold text-sm">
                      <Loader2 size={20} className="animate-spin" />
                      <span>Fetching live report(s) from portal...</span>
                    </div>
                  ) : (
                    <p className="text-xs font-bold text-slate-500">
                      No results returned yet. Check worker log above.
                    </p>
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                  {quickViewResults.map((r) => renderScoreboardCard(r, true))}
                </div>
              )}
            </div>

            <div className="px-5 py-3 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0 text-xs">
              <span className="text-slate-500 font-semibold">
                Pinned to Live Board: <strong className="text-indigo-700">{pinnedQuickIds.length}</strong>{' '}
                / {quickViewResults.length}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={closingQuickView}
                  onClick={() => handleCloseQuickView(false)}
                  className="px-4 py-2 rounded-xl border border-indigo-300 bg-indigo-50 hover:bg-indigo-100 text-indigo-900 font-extrabold cursor-pointer"
                >
                  Keep All on Live Board &amp; Close
                </button>
                <button
                  type="button"
                  disabled={closingQuickView}
                  onClick={() => handleCloseQuickView(true)}
                  className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-black text-white font-black cursor-pointer"
                >
                  {closingQuickView ? 'Clearing...' : 'Close & Clear Unpinned'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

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
                  Choose which Details Beneficiary Report provides the short status summary on each
                  portal server.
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
                  Manage Report List — {isAllPortals ? 'All Portals' : siteNameById(selectedSiteId)}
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

      {/* SAVE MANIFEST GROUP MODAL (SAVED TAB) */}
      {showPresetModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
          onClick={() => !savingPreset && setShowPresetModal(false)}
        >
          <div
            className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-emerald-50 border-b border-emerald-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Bookmark size={16} className="text-emerald-700" />
                <h3 className="text-sm font-black text-emerald-950">Save Manifest Group</h3>
              </div>
              <button
                type="button"
                disabled={savingPreset}
                onClick={() => setShowPresetModal(false)}
                className="text-emerald-700 hover:text-emerald-950 text-sm font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>
            <form onSubmit={handleSavePreset} className="p-5 space-y-4">
              <p className="text-xs text-slate-600">
                Save your currently selected <strong>{totalSelectedCount}</strong> manifest /
                report item(s) under a name in the <strong>Saved</strong> tab for instant selection
                or 1-click run.
              </p>
              <input
                type="text"
                value={presetNameInput}
                onChange={(e) => setPresetNameInput(e.target.value)}
                placeholder="e.g., Camp 04Ext Daily LPG + NFI"
                className="w-full px-3.5 py-2.5 border-2 border-slate-300 focus:border-emerald-500 rounded-xl text-sm font-bold outline-none"
                required
                autoFocus
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  disabled={savingPreset}
                  onClick={() => setShowPresetModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingPreset}
                  className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-black hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                >
                  {savingPreset ? 'Saving...' : 'Save Group'}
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