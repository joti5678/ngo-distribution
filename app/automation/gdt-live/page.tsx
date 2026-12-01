'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';

interface PortalItem {
  id: string;
  site_name: string;
  site_code: string;
  sort_order: number;
  last_catalog_synced_at: string | null;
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
    report_id: string;
    manifest_id?: string | null;
    report_name: string;
    manifest_name: string;
    is_summary?: boolean;
  }[];
  usage_count: number;
  last_used_at: string | null;
}

interface LiveResultItem {
  id: string;
  job_id: string | null;
  site_id: string | null;
  report_name: string;
  manifest_name: string;
  camp_id: string | null;
  begin_date: string;
  end_date: string | null;
  headers: string[];
  rows: string[][];
  total_rows: number;
  status_summary: Record<string, number>;
  pdf_saved_path: string | null;
  excel_saved_path: string | null;
  is_saved: boolean;
  created_at: string;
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

interface JobLog {
  time: string;
  message: string;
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

function formatDhakaTime(iso: string | null): string {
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

  // View & Validity Period State
  const [selectedSiteId, setSelectedSiteId] = useState<string>('');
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
  const [downloadPdf, setDownloadPdf] = useState<boolean>(false);
  const [showBrowser, setShowBrowser] = useState<boolean>(true);
  const [recordVideo, setRecordVideo] = useState<boolean>(false);

  // Global Report Manager Modal
  const [manageReportsOpen, setManageReportsOpen] = useState<boolean>(false);
  const [dragReportId, setDragReportId] = useState<string | null>(null);
  const [dragManifest, setDragManifest] = useState<{ reportId: string; manifestId: string } | null>(
    null
  );

  // Preset Save Modal
  const [showPresetModal, setShowPresetModal] = useState(false);
  const [presetNameInput, setPresetNameInput] = useState('');

  // Results Workspace
  const [resultsTab, setResultsTab] = useState<'live' | 'saved'>('live');
  const [resultSearchById, setResultSearchById] = useState<Record<string, string>>({});

  // Live Job Polling
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [activeJobStatus, setActiveJobStatus] = useState<string>('');
  const [activeJobClaimedBy, setActiveJobClaimedBy] = useState<string | null>(null);
  const [activeJobLogs, setActiveJobLogs] = useState<JobLog[]>([]);
  const [submittingJob, setSubmittingJob] = useState(false);

  // Notification banner
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Master-Password Protected Delete Modal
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

  // Initialize Dhaka dates on client mount (Next.js 16 Cache Components safe)
  useEffect(() => {
    const today = getTodayDhaka();
    setTodayDhaka(today);
    setBeginDate((prev) => prev || today);
    setEndDate((prev) => prev || today);
    setSelectedMonth((prev) => prev || today.slice(0, 7));
  }, []);

  const fetchDashboardData = async (jobIdOverride?: string | null) => {
    try {
      const targetJobId = jobIdOverride !== undefined ? jobIdOverride : activeJobId;
      const url = targetJobId
        ? `/api/gdt/live?jobId=${encodeURIComponent(targetJobId)}`
        : '/api/gdt/live';
      const res = await fetch(url, { cache: 'no-store' });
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

      if (!selectedSiteId && data.sites && data.sites.length > 0) {
        setSelectedSiteId(data.sites[0].id);
      }

      if (data.job) {
        setActiveJobStatus(data.job.status);
        setActiveJobClaimedBy(data.job.claimed_by_worker || null);
        setActiveJobLogs(Array.isArray(data.job.logs) ? data.job.logs : []);
        if (data.job.status === 'done' || data.job.status === 'error') {
          setActiveJobId(null);
          if (data.job.status === 'done') {
            showNotice('ok', 'Live report fetch completed — scroll down to inspect results.');
          } else if (data.job.error_message) {
            showNotice('err', `Worker error: ${data.job.error_message}`);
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
    const intervalMs = activeJobId ? 2500 : 12000;
    const timer = setInterval(() => {
      fetchDashboardData(activeJobId);
    }, intervalMs);
    return () => clearInterval(timer);
  }, [activeJobId, selectedSiteId]);

  const callLiveApi = async (action: string, payload?: any, masterPassword?: string) => {
    const res = await fetch('/api/gdt/live', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify({ action, payload, masterPassword }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Operation failed');
    return data;
  };

  // Helpers
  const siteNameById = (id: string | null) =>
    sites.find((s) => s.id === id)?.site_name || 'Portal';
  const campNameById = (id: string | null) =>
    id ? camps.find((c) => c.id === id)?.camp_name || 'Unmapped' : 'Unmapped';
  const dpNameById = (id: string | null) =>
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

  const allPortalReports = reports
    .filter((r) => r.site_id === selectedSiteId)
    .sort((a, b) => (a.sort_order || 9999) - (b.sort_order || 9999));

  const visiblePortalReports = allPortalReports.filter((r) => !r.is_hidden);
  const hiddenReportsCount = allPortalReports.length - visiblePortalReports.length;

  const portalReportIds = new Set(allPortalReports.map((r) => r.id));
  const portalManifests = dynamicManifests.filter((m) => portalReportIds.has(m.report_id));
  const portalPresets = presets.filter((p) => p.site_id === selectedSiteId);

  const manifestCountByReportId = new Map<string, number>();
  for (const m of portalManifests) {
    manifestCountByReportId.set(m.report_id, (manifestCountByReportId.get(m.report_id) || 0) + 1);
  }
  const isDirectSummaryReport = (rep: ReportItem): boolean =>
    (manifestCountByReportId.get(rep.id) || 0) === 0;

  const visibleSummaryReportsCount = visiblePortalReports.filter(isDirectSummaryReport).length;

  const portalMasterCounts = (() => {
    const portalMasters = masterManifests.filter((mm) => mm.portal_site_id === selectedSiteId);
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

  // Filter & separate Regular Manifest Reports (TOP) vs Direct Summary Reports (BOTTOM)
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
      return rep && rep.site_id === selectedSiteId ? { report: rep, manifest: m } : null;
    })
    .filter(
      (x): x is { report: ReportItem; manifest: (typeof dynamicManifests)[number] } => x !== null
    );

  const selectedSummaryQueue = allPortalReports.filter((r) => selectedSummaryReportIds[r.id]);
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

  const handleFetchSelected = async () => {
    if (workerStatus === 'offline') {
      showNotice(
        'err',
        'No online Daily Helper worker PC detected. Make sure Daily Helper is running on an office PC.'
      );
      return;
    }
    if (targetWorkerId !== 'AUTO') {
      const targetPc = workers.find((w) => w.worker_id === targetWorkerId);
      if (targetPc && (targetPc.status === 'offline' || targetPc.status === 'paused')) {
        showNotice(
          'err',
          `Selected PC "${targetPc.worker_name}" is currently ${targetPc.status.toUpperCase()}. Switch Target PC to Auto or resume it.`
        );
        return;
      }
    }
    if (totalSelectedCount === 0) {
      showNotice('err', 'Select at least one manifest or summary report first.');
      return;
    }

    setSubmittingJob(true);
    try {
      setActiveJobLogs([]);
      setActiveJobStatus('pending');
      setActiveJobClaimedBy(null);

      const items = [
        ...selectedManifestQueue.map(({ report, manifest }) => ({
          report_id: report.id,
          manifest_id: manifest.id,
          report_name: report.report_name,
          manifest_name: manifest.manifest_name,
          camp_id: manifest.camp_id,
          date_mode: report.date_mode,
          read_mode: report.read_mode,
          is_summary: false,
        })),
        ...selectedSummaryQueue.map((report) => ({
          report_id: report.id,
          manifest_id: null,
          report_name: report.report_name,
          manifest_name: 'Summary Report (Direct)',
          camp_id: null,
          date_mode: report.date_mode,
          read_mode: report.read_mode,
          is_summary: true,
        })),
      ];

      const effectiveBegin = beginDate || todayDhaka || getTodayDhaka();
      const effectiveEnd = needsDateRange ? endDate || effectiveBegin : effectiveBegin;

      const res = await callLiveApi('fetch_reports', {
        site_id: selectedSiteId,
        items,
        begin_date: effectiveBegin,
        end_date: effectiveEnd,
        download_pdf: downloadPdf,
        show_browser: showBrowser,
        record_video: recordVideo,
        target_worker_id: targetWorkerId,
      });

      setActiveJobId(res.job.id);
      setResultsTab('live');
      showNotice('ok', `Live fetch started for ${items.length} item(s).`);
      setTimeout(() => scrollToResults(), 250);
    } catch (err: any) {
      showNotice('err', err.message);
    } finally {
      setSubmittingJob(false);
    }
  };

  // Global Report Hide / Show & Reorder Handlers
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
    if (!selectedSiteId) return;
    setReports((prev) =>
      prev.map((r) => (r.site_id === selectedSiteId ? { ...r, is_hidden: false } : r))
    );
    try {
      const res = await callLiveApi('unhide_all_reports', { site_id: selectedSiteId });
      showNotice('ok', res.message);
    } catch (err: any) {
      showNotice('err', err.message);
      fetchDashboardData();
    }
  };

  const persistReportOrder = async (reorderedPortalReports: ReportItem[]) => {
    const orderedIds = reorderedPortalReports.map((r) => r.id);
    setReports((prev) => {
      const others = prev.filter((r) => r.site_id !== selectedSiteId);
      const updated = reorderedPortalReports.map((r, idx) => ({ ...r, sort_order: idx + 1 }));
      return [...others, ...updated];
    });
    try {
      await callLiveApi('reorder_reports', { orderedIds });
      showNotice('ok', 'Report sequence saved globally.');
    } catch (err: any) {
      showNotice('err', err.message);
    }
  };

  const handleReportDrop = async (targetReportId: string) => {
    if (!dragReportId || dragReportId === targetReportId) return;
    const currentList = [...allPortalReports];
    const fromIdx = currentList.findIndex((r) => r.id === dragReportId);
    const toIdx = currentList.findIndex((r) => r.id === targetReportId);
    if (fromIdx < 0 || toIdx < 0) return;

    const [moved] = currentList.splice(fromIdx, 1);
    currentList.splice(toIdx, 0, moved);
    setDragReportId(null);
    await persistReportOrder(currentList);
  };

  const handleMoveReportStep = async (reportId: string, dir: -1 | 1) => {
    const currentList = [...allPortalReports];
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

  const handleToggleReadMode = async (rep: ReportItem) => {
    const nextMode: 'html' | 'excel' = rep.read_mode === 'excel' ? 'html' : 'excel';
    setReports((prev) => prev.map((r) => (r.id === rep.id ? { ...r, read_mode: nextMode } : r)));
    try {
      await callLiveApi('update_report_read_mode', { report_id: rep.id, read_mode: nextMode });
      showNotice('ok', `"${rep.report_name}" read mode changed to ${nextMode.toUpperCase()}.`);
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
          report_id: report.id,
          manifest_id: manifest.id,
          report_name: report.report_name,
          manifest_name: manifest.manifest_name,
          is_summary: false,
        })),
        ...selectedSummaryQueue.map((r) => ({
          report_id: r.id,
          manifest_id: null,
          report_name: r.report_name,
          manifest_name: 'Summary Report (Direct)',
          is_summary: true,
        })),
      ];
      await callLiveApi('save_preset', {
        site_id: selectedSiteId,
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
          reports.find((r) => r.site_id === selectedSiteId && r.report_name === item.report_name);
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

  // Master Password Protected Interactive Delete Modal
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
      setDeleteModalError(err.message || 'Invalid master password.');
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

  const visibleResults = results.filter((r) => {
    const matchesTab = resultsTab === 'saved' ? r.is_saved : !r.is_saved;
    const matchesSite = !selectedSiteId || !r.site_id || r.site_id === selectedSiteId;
    return matchesTab && matchesSite;
  });

  const unsavedCount = results.filter(
    (r) => !r.is_saved && (!selectedSiteId || !r.site_id || r.site_id === selectedSiteId)
  ).length;
  const savedCount = results.filter(
    (r) => r.is_saved && (!selectedSiteId || !r.site_id || r.site_id === selectedSiteId)
  ).length;

  const refDateForRemaining = validityMode === 'date' ? beginDate : todayDhaka;

  const workerBadgeColor =
    workerStatus === 'online'
      ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
      : workerStatus === 'busy'
      ? 'bg-amber-100 text-amber-800 border-amber-300'
      : 'bg-rose-100 text-rose-800 border-rose-300';

  return (
    <div className="min-h-screen bg-slate-50 p-3 sm:p-4 md:p-6 text-slate-800">
      <div className="w-full max-w-7xl mx-auto space-y-4">
        {/* TOP HEADER BAR */}
        <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 shadow-sm">
          <div>
            <h1 className="text-xl font-bold text-slate-900">
              DP Live Reports &amp; Distribution Status
            </h1>
            <p className="text-xs text-slate-500">
              Clean single-column workspace • Dynamic {periodLabel} active highlighting • Multi-PC worker routing
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`text-xs font-semibold px-3 py-1.5 rounded-full border ${workerBadgeColor}`}
            >
              {onlineWorkerCount > 0
                ? `Workers: ${onlineWorkerCount} Online${workerStatus === 'busy' ? ' (Running)' : ''}`
                : workerStatus === 'online'
                ? 'Worker: Online'
                : workerStatus === 'busy'
                ? 'Worker: Running...'
                : 'Workers: Offline'}
            </span>
            {(unsavedCount > 0 || savedCount > 0 || activeJobLogs.length > 0) && (
              <button
                type="button"
                onClick={scrollToResults}
                className="text-xs font-bold px-3 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100"
              >
                ↓ Live Results ({unsavedCount})
              </button>
            )}
            {deleteUnlocked && (
              <button
                type="button"
                onClick={() => {
                  setDeleteUnlocked(false);
                  setDeletePasswordSession('');
                  showNotice('ok', 'Delete controls locked.');
                }}
                className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100"
              >
                Lock Delete
              </button>
            )}
            <Link
              href="/automation/dp-manifests"
              className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700"
            >
              Master Manifests &amp; Sync
            </Link>
            <Link
              href="/automation/dp-daily-report"
              className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-sky-600 text-white hover:bg-sky-700"
            >
              Daily Report Generator
            </Link>
            <Link
              href="/automation/gdt-setup"
              className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-slate-900 text-white hover:bg-slate-800"
            >
              DP Setup &amp; Vault
            </Link>
          </div>
        </div>

        {notice && (
          <div
            className={`px-4 py-2.5 rounded-xl text-sm font-medium border flex items-center justify-between gap-2 ${
              notice.type === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            <span>{notice.text}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="text-xs font-bold opacity-70 hover:opacity-100"
            >
              ✕
            </button>
          </div>
        )}

        {/* SECTION 1: PORTAL SWITCHER + EXECUTION & DATE PARAMETERS BAR */}
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-4">
          {/* Row 1: Portal Switcher & Master Parity Counts */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-extrabold text-slate-400 uppercase mr-1">Portal:</span>
              {sites.map((site) => (
                <button
                  key={site.id}
                  type="button"
                  onClick={() => {
                    setSelectedSiteId(site.id);
                    clearSelection();
                  }}
                  className={`px-4 py-1.5 rounded-lg text-sm font-bold transition ${
                    selectedSiteId === site.id
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {site.site_name}
                </button>
              ))}

              {selectedSiteId && (
                <div className="flex flex-wrap items-center gap-1.5 ml-1 text-[11px]">
                  <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 font-bold">
                    Active ({periodLabel}): {portalMasterCounts.active}
                  </span>
                  <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 font-semibold border border-slate-200">
                    Inactive: {portalMasterCounts.inactive}
                  </span>
                  {portalMasterCounts.unscanned > 0 && (
                    <Link
                      href="/automation/dp-manifests"
                      className="px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 font-semibold hover:bg-amber-100"
                    >
                      Unscanned: {portalMasterCounts.unscanned} → Smart Sync
                    </Link>
                  )}
                </div>
              )}
            </div>

            {selectedSiteId && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-slate-400">
                  Catalog:{' '}
                  <strong className="text-slate-700">
                    {formatDhakaTime(
                      sites.find((s) => s.id === selectedSiteId)?.last_catalog_synced_at || null
                    )}
                  </strong>
                </span>
                <button
                  type="button"
                  onClick={() => setManageReportsOpen(true)}
                  className="text-xs font-bold px-3 py-1.5 rounded-lg bg-slate-100 text-slate-800 border border-slate-300 hover:bg-slate-200"
                >
                  ⚙ Manage Reports ({hiddenReportsCount} Hidden)
                </button>
              </div>
            )}
          </div>

          {/* Row 2: Active Validity Period, Dates & Fetch Action Controls */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
            {/* Active Highlight Mode */}
            <div className="lg:col-span-3 space-y-1">
              <label className="block text-[11px] font-bold text-emerald-800 uppercase">
                Active Status Mode
              </label>
              <div className="flex items-center gap-1.5">
                <div className="inline-flex rounded-lg bg-slate-100 p-0.5 border border-slate-200 text-xs">
                  <button
                    type="button"
                    onClick={() => setValidityMode('date')}
                    className={`px-2.5 py-1.5 rounded-md font-bold ${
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
                    className={`px-2.5 py-1.5 rounded-md font-bold ${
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
                    className="flex-1 min-w-[125px] text-xs font-bold px-2.5 py-1.5 rounded-lg border border-emerald-300 bg-emerald-50/40"
                  />
                )}
              </div>
            </div>

            {/* Report Date / Begin Date */}
            <div className={needsDateRange ? 'lg:col-span-2' : 'lg:col-span-3'}>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                {needsDateRange ? 'Begin Date' : 'Report Date'}
              </label>
              <input
                type="date"
                value={beginDate}
                onChange={(e) => {
                  setBeginDate(e.target.value);
                  if (!needsDateRange) setEndDate(e.target.value);
                }}
                className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-semibold"
              />
            </div>

            {/* End Date (when Date Range report selected) */}
            {needsDateRange && (
              <div className="lg:col-span-2">
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  End Date (Range)
                </label>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-semibold"
                />
              </div>
            )}

            {/* Fetch Execution Buttons */}
            <div
              className={`${
                needsDateRange ? 'lg:col-span-5' : 'lg:col-span-6'
              } flex flex-wrap items-center justify-end gap-2`}
            >
              <button
                type="button"
                onClick={handleFetchSelected}
                disabled={submittingJob || Boolean(activeJobId) || totalSelectedCount === 0}
                className="flex-1 sm:flex-none min-w-[200px] py-2 px-4 rounded-xl bg-indigo-600 text-white text-xs font-extrabold hover:bg-indigo-700 disabled:opacity-45 shadow-sm"
              >
                {activeJobId
                  ? 'Fetching in Progress...'
                  : `Fetch Live Status (${totalSelectedCount})`}
              </button>
              {totalSelectedCount > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => setShowPresetModal(true)}
                    className="py-2 px-3 rounded-xl bg-amber-50 text-amber-800 border border-amber-200 text-xs font-bold hover:bg-amber-100"
                  >
                    ★ Save Preset
                  </button>
                  <button
                    type="button"
                    onClick={clearSelection}
                    className="py-2 px-3 rounded-xl border border-slate-300 bg-white text-xs font-semibold hover:bg-slate-100"
                  >
                    Clear ({totalSelectedCount})
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Row 3: Multi-PC Target Selector + Execution Toggles */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2.5 border-t border-slate-100 text-xs">
            <div className="flex flex-wrap items-center gap-4">
              <div className="flex items-center gap-1.5">
                <span className="font-bold text-slate-600">Target PC:</span>
                <select
                  value={targetWorkerId}
                  onChange={(e) => setTargetWorkerId(e.target.value)}
                  className="text-xs font-bold px-2.5 py-1 rounded-lg border border-indigo-300 bg-indigo-50/40 text-slate-900"
                >
                  <option value="AUTO">Auto (Any Free PC)</option>
                  {workers.map((w) => (
                    <option key={w.worker_id} value={w.worker_id}>
                      {w.worker_name} ({w.status.toUpperCase()})
                    </option>
                  ))}
                </select>
              </div>

              <label className="flex items-center gap-1.5 cursor-pointer font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={downloadPdf}
                  onChange={(e) => setDownloadPdf(e.target.checked)}
                />
                Save PDF to PC (Date Folder)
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
                Selected report(s) do not require a portal date parameter.
              </span>
            )}
          </div>
        </div>

        {/* SECTION 2: FULL-WIDTH REPORT & MANIFEST SELECTOR */}
        {loading ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
            Loading DP Live Dashboard...
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
            {/* Sub-header: Tabs + Select All Active + View Mode Switcher */}
            <div className="px-4 py-3 bg-slate-100/90 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <button
                  type="button"
                  onClick={() => setSelectorMode('all')}
                  className={`px-3.5 py-1.5 rounded-lg font-bold ${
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
                  className={`px-3.5 py-1.5 rounded-lg font-bold ${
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
                  className={`px-3.5 py-1.5 rounded-lg font-bold ${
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
                  className={`px-3.5 py-1.5 rounded-lg font-bold ${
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
                    className={`text-xs font-bold px-3 py-1.5 rounded-lg border transition disabled:opacity-40 ${
                      allVisibleActiveSelected
                        ? 'bg-emerald-700 text-white border-emerald-700'
                        : 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100'
                    }`}
                  >
                    {allVisibleActiveSelected
                      ? `✓ Unselect All Active (${visibleActiveManifestList.length})`
                      : `Select All Active Manifests (${visibleActiveManifestList.length})`}
                  </button>

                  <div className="inline-flex rounded-lg bg-white p-0.5 border border-slate-300 text-xs">
                    <button
                      type="button"
                      onClick={() => setBrowseLayout('by_report')}
                      className={`px-3 py-1 rounded-md font-bold ${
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
                      className={`px-3 py-1 rounded-md font-bold ${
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

            {/* PRESETS TAB */}
            {selectorMode === 'presets' ? (
              <div className="divide-y divide-slate-100">
                {portalPresets.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-500">
                    No saved presets for this portal yet. Select reports or manifests and click &ldquo;★ Save Preset&rdquo;.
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
                          {(preset.items || []).length > 8 && (
                            <span className="text-[11px] text-slate-400">
                              +{(preset.items || []).length - 8} more
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleApplyPreset(preset)}
                          className="text-xs font-bold px-3 py-1.5 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700"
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
                          className="text-xs font-semibold px-2.5 py-1.5 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-100"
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
                {/* CLEAN SINGLE-ROW COMPACT FILTER TOOLBAR */}
                <div className="p-3.5 bg-slate-50/70 border-b border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 items-center text-xs">
                  <input
                    type="text"
                    value={searchText}
                    onChange={(e) => setSearchText(e.target.value)}
                    placeholder="Search report, manifest, DP, or type..."
                    className="lg:col-span-3 px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  />

                  <select
                    value={dpFilter}
                    onChange={(e) => setDpFilter(e.target.value)}
                    className="lg:col-span-3 px-3 py-2 border border-indigo-300 rounded-lg bg-white font-semibold text-slate-800"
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
                    className="lg:col-span-2 px-3 py-2 border border-slate-300 rounded-lg bg-white font-semibold text-slate-800"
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
                      className={`flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-lg border cursor-pointer select-none ${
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
                        className={`text-xs font-bold px-3 py-2 rounded-lg border transition ${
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
                        className="text-xs font-semibold px-2.5 py-2 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-200"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                </div>

                {/* VIEW MODE A: BY REPORT */}
                {browseLayout === 'by_report' ? (
                  <div className="divide-y divide-slate-100">
                    {regularReportEntries.length === 0 && summaryReportEntries.length === 0 ? (
                      <div className="p-10 text-center text-xs text-slate-500 space-y-1.5">
                        <p className="font-bold text-slate-700 text-sm">
                          No active reports match {periodLabel} and your current filters.
                        </p>
                        <p>
                          Switch to &ldquo;Whole Month&rdquo;, adjust Report Date, toggle &ldquo;Show Inactive&rdquo;, or check Manage Reports for hidden items.
                        </p>
                      </div>
                    ) : (
                      <>
                        {regularReportEntries.map(
                          ({ report, manifests: repMans, activeCount, inactiveHiddenCount }) => {
                            const isOpen = Boolean(expandedReports[report.id]);
                            const selectedCountInRep = repMans.filter(
                              (m) => selectedManifestIds[m.id]
                            ).length;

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
                                      title="Toggle Favorite Report"
                                      className={`text-sm leading-none mt-0.5 shrink-0 ${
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
                                      className="text-left min-w-0 flex-1 flex flex-wrap items-center gap-x-2.5 gap-y-1"
                                    >
                                      <span className="text-[11px] text-slate-400 shrink-0">
                                        {isOpen ? '▼' : '▶'}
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
                                        <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-500">
                                          Date: {report.date_mode}
                                        </span>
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
                                      onClick={() => handleToggleReadMode(report)}
                                      title="Switch between fast HTML read and Excel export read"
                                      className={`text-[10px] font-bold px-2 py-1 rounded uppercase border ${
                                        report.read_mode === 'excel'
                                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                          : 'bg-slate-50 text-slate-600 border-slate-200'
                                      }`}
                                    >
                                      {report.read_mode}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleToggleHideReport(report)}
                                      title="Hide this report globally"
                                      className="text-[10px] font-semibold px-2 py-1 rounded bg-slate-100 text-slate-600 hover:bg-slate-200"
                                    >
                                      Hide
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        openProtectedDelete({
                                          title: `Delete Report: ${report.report_name}`,
                                          description:
                                            'Deletes this report and its linked manifests from catalog. Master Password required.',
                                          confirmLabel: 'Delete Report',
                                          requireTypedDelete: false,
                                          previewLines: repMans.map(
                                            (m) => `${m.manifest_name} [${campNameById(m.camp_id)}]`
                                          ),
                                          action: 'delete_single_report',
                                          payload: { report_id: report.id },
                                        })
                                      }
                                      className="text-[10px] px-2 py-1 rounded bg-rose-50 text-rose-700 hover:bg-rose-100 font-semibold"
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
                                          className="font-bold text-indigo-600 hover:underline"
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
                                                  {m.effective_active === null && (
                                                    <span className="text-[9px] font-semibold uppercase px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 border border-slate-200">
                                                      Unscanned
                                                    </span>
                                                  )}
                                                  {m.manifest_type && (
                                                    <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-sky-50 text-sky-800 border border-sky-200">
                                                      {m.manifest_type}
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
                                                  {dpLabel && (
                                                    <span className="font-bold text-indigo-800">
                                                      {dpLabel}
                                                    </span>
                                                  )}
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
                                                className={`text-sm leading-none px-0.5 ${
                                                  m.is_favorite
                                                    ? 'text-amber-500'
                                                    : 'text-slate-300 hover:text-amber-400'
                                                }`}
                                                title="Toggle Favorite Manifest"
                                              >
                                                ★
                                              </button>
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  openProtectedDelete({
                                                    title: 'Delete Single Manifest',
                                                    description: `Remove "${m.manifest_name}" from "${report.report_name}". Master Password required.`,
                                                    confirmLabel: 'Delete Manifest',
                                                    requireTypedDelete: false,
                                                    previewLines: [
                                                      `${report.report_name} -> ${m.manifest_name} [${campNameById(m.camp_id)}]`,
                                                    ],
                                                    action: 'delete_single_manifest',
                                                    payload: { manifest_id: m.id },
                                                  })
                                                }
                                                className="text-[10px] px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 hover:bg-rose-100 font-semibold"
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

                        {/* DIRECT SUMMARY REPORTS SECTION — BOTTOM BY DEFAULT */}
                        {summaryReportEntries.length > 0 && (
                          <div className="bg-purple-50/35 p-4 space-y-2.5 border-t-2 border-purple-200">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded bg-purple-600 text-white">
                                  Direct Summary Reports ({summaryReportEntries.length})
                                </span>
                                <span className="text-xs text-purple-900 font-medium">
                                  No manifest dropdown required — check directly and fetch by date / range
                                </span>
                              </div>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                              {summaryReportEntries.map(({ report }) => {
                                const isSummaryChecked = Boolean(
                                  selectedSummaryReportIds[report.id]
                                );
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
                                        <span className="text-xs font-bold text-slate-900 break-words block">
                                          {report.report_name}
                                        </span>
                                        <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[10px]">
                                          <span className="px-1.5 py-0.5 rounded bg-purple-50 text-purple-800 border border-purple-200 font-semibold">
                                            Date: {report.date_mode}
                                          </span>
                                          <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 uppercase font-semibold">
                                            {report.read_mode}
                                          </span>
                                          {(report.usage_count || 0) > 0 && (
                                            <span className="text-slate-400">
                                              Used {report.usage_count}x
                                            </span>
                                          )}
                                        </div>
                                      </div>
                                    </label>

                                    <div className="flex items-center gap-1 shrink-0">
                                      <button
                                        type="button"
                                        onClick={() => handleToggleFavoriteReport(report)}
                                        className={`text-sm leading-none ${
                                          report.is_favorite
                                            ? 'text-amber-500'
                                            : 'text-slate-300 hover:text-amber-400'
                                        }`}
                                      >
                                        ★
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleToggleHideReport(report)}
                                        className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 hover:bg-slate-200"
                                      >
                                        Hide
                                      </button>
                                    </div>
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
                  /* VIEW MODE B: BY DISTRIBUTION POINT */
                  <div className="divide-y divide-slate-200">
                    {dpGroupedSections.length === 0 && summaryReportEntries.length === 0 ? (
                      <div className="p-10 text-center text-xs text-slate-500">
                        No DP manifests match {periodLabel} and your current filters.
                      </div>
                    ) : (
                      <>
                        {dpGroupedSections.map((sec) => {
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
                                className={`w-full px-4 py-3 flex items-center justify-between gap-2 text-left ${
                                  sec.isUnassigned
                                    ? 'bg-rose-50 text-rose-900'
                                    : 'bg-slate-100/70 text-slate-900 hover:bg-slate-100'
                                }`}
                              >
                                <div className="flex items-center gap-2">
                                  <span className="text-[11px] font-bold text-slate-500">
                                    {isCollapsed ? '▶' : '▼'}
                                  </span>
                                  <span className="text-sm font-extrabold">{sec.dpName}</span>
                                </div>
                                <div className="flex items-center gap-1.5 text-[11px]">
                                  <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold">
                                    {activeInSec} Active
                                  </span>
                                  <span className="px-2.5 py-0.5 rounded-full bg-slate-200 text-slate-700 font-semibold">
                                    {sec.entries.length} Total
                                  </span>
                                </div>
                              </button>

                              {!isCollapsed && (
                                <div className="p-3 grid grid-cols-1 md:grid-cols-2 gap-2 bg-white">
                                  {sec.entries.map(({ report, manifest: m }) => {
                                    const isActive = m.effective_active === true;
                                    const isInactive = m.effective_active === false;
                                    const isChecked = Boolean(selectedManifestIds[m.id]);

                                    return (
                                      <label
                                        key={m.id}
                                        className={`flex items-start justify-between gap-2 px-3 py-2.5 rounded-xl border text-xs cursor-pointer transition ${
                                          isChecked
                                            ? 'bg-indigo-50/90 border-indigo-400 ring-1 ring-indigo-300'
                                            : isActive
                                            ? 'bg-emerald-50/35 border-emerald-200 border-l-4 border-l-emerald-500 hover:bg-emerald-50/60'
                                            : isInactive
                                            ? 'bg-slate-50 border-slate-200 opacity-70'
                                            : 'bg-white border-slate-200 hover:bg-slate-50'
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
                        })}

                        {summaryReportEntries.length > 0 && (
                          <div className="p-4 bg-purple-50/35 space-y-2.5 border-t-2 border-purple-200">
                            <div className="flex items-center justify-between">
                              <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded bg-purple-600 text-white">
                                Direct Summary Reports ({summaryReportEntries.length})
                              </span>
                              <span className="text-[11px] text-purple-800">
                                Portal-wide / No Manifest Dropdown
                              </span>
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                              {summaryReportEntries.map(({ report }) => {
                                const isChecked = Boolean(selectedSummaryReportIds[report.id]);
                                return (
                                  <label
                                    key={report.id}
                                    className={`flex items-center justify-between gap-2 p-2.5 rounded-xl border cursor-pointer text-xs ${
                                      isChecked
                                        ? 'bg-purple-100 border-purple-400'
                                        : 'bg-white border-purple-200 hover:bg-purple-50'
                                    }`}
                                  >
                                    <div className="flex items-center gap-2 min-w-0">
                                      <input
                                        type="checkbox"
                                        checked={isChecked}
                                        onChange={() => toggleSummaryReportSelection(report.id)}
                                        className="accent-purple-600 w-4 h-4"
                                      />
                                      <span className="font-bold text-slate-900 [overflow-wrap:anywhere]">
                                        {report.report_name}
                                      </span>
                                    </div>
                                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-purple-100 text-purple-800 font-semibold shrink-0">
                                      Date: {report.date_mode}
                                    </span>
                                  </label>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* SECTION 3 (BOTTOM FULL-WIDTH): LIVE WORKER CONSOLE + EXTRACTED REPORT RESULTS */}
        <div ref={resultsSectionRef} className="space-y-4 pt-2">
          {(activeJobLogs.length > 0 || activeJobStatus) && (
            <div className="bg-slate-900 text-slate-100 rounded-2xl p-4 text-xs font-mono shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <span className="font-bold text-emerald-400">
                  Live Worker Console (Status: {activeJobStatus}
                  {activeJobClaimedBy ? ` • PC: ${activeJobClaimedBy}` : ''})
                </span>
                {!activeJobId && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveJobLogs([]);
                      setActiveJobStatus('');
                      setActiveJobClaimedBy(null);
                    }}
                    className="text-slate-400 hover:text-white"
                  >
                    Clear Log
                  </button>
                )}
              </div>
              <div className="max-h-48 overflow-y-auto space-y-1">
                {activeJobLogs.map((l, i) => (
                  <div key={i} className="[overflow-wrap:anywhere]">
                    <span className="text-slate-400">[{l.time}]</span> {l.message}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Full-Width Results Header Bar */}
          <div className="bg-white border border-slate-200 rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-2 shadow-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-extrabold uppercase text-slate-400 mr-1">
                Live Output:
              </span>
              <button
                type="button"
                onClick={() => setResultsTab('live')}
                className={`px-4 py-1.5 rounded-lg text-xs font-bold ${
                  resultsTab === 'live'
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                Live Results ({unsavedCount})
              </button>
              <button
                type="button"
                onClick={() => setResultsTab('saved')}
                className={`px-4 py-1.5 rounded-lg text-xs font-bold ${
                  resultsTab === 'saved'
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                ★ Saved Reports ({savedCount})
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => fetchDashboardData()}
                className="text-xs px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 font-semibold"
              >
                Refresh Results
              </button>
              {resultsTab === 'live' && unsavedCount > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    openProtectedDelete({
                      title: `Clear All Unsaved Live Results (${siteNameById(selectedSiteId)})`,
                      description:
                        'All unsaved temporary live results for this portal will be deleted. Saved Reports remain safe.',
                      confirmLabel: 'Clear All Unsaved',
                      requireTypedDelete: true,
                      previewLines: visibleResults.map(
                        (r) => `${r.report_name} -> ${r.manifest_name} (${r.begin_date})`
                      ),
                      action: 'clear_unsaved_results',
                      payload: { site_id: selectedSiteId },
                    })
                  }
                  className="text-xs px-3 py-1.5 rounded-lg bg-rose-600 text-white hover:bg-rose-700 font-semibold"
                >
                  Clear All Unsaved
                </button>
              )}
            </div>
          </div>

          {/* Full-Width Extracted Report Cards */}
          {visibleResults.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-2 shadow-sm">
              <p className="text-sm font-bold text-slate-700">
                {resultsTab === 'live'
                  ? 'No live results fetched yet'
                  : 'No permanently saved reports yet'}
              </p>
              <p className="text-xs text-slate-500">
                {resultsTab === 'live'
                  ? 'Select active manifests or summary reports above and click "Fetch Live Status" — results will appear here in full width.'
                  : 'Click "Save" on any live result card to keep it permanently here.'}
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {visibleResults.map((resItem) => {
                const summaryEntries = Object.entries(resItem.status_summary || {});
                const rowSearch = (resultSearchById[resItem.id] || '').trim().toLowerCase();
                const filteredRows = rowSearch
                  ? (resItem.rows || []).filter((row) =>
                      row.some((cell) => String(cell).toLowerCase().includes(rowSearch))
                    )
                  : resItem.rows || [];

                return (
                  <div
                    key={resItem.id}
                    className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm"
                  >
                    <div className="p-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-800 text-white">
                            {siteNameById(resItem.site_id)}
                          </span>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-indigo-100 text-indigo-800">
                            {resItem.camp_id ? campNameById(resItem.camp_id) : 'Summary / All'}
                          </span>
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-200 text-slate-700">
                            {resItem.begin_date}
                            {resItem.end_date && resItem.end_date !== resItem.begin_date
                              ? ` → ${resItem.end_date}`
                              : ''}
                          </span>
                          <span className="text-[11px] text-slate-400">
                            • Fetched: {formatDhakaTime(resItem.created_at)} • Rows:{' '}
                            {resItem.total_rows ?? resItem.rows?.length ?? 0}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-baseline gap-2">
                          <h3 className="text-sm font-bold text-slate-900">
                            {resItem.report_name}
                          </h3>
                          <span className="text-xs text-indigo-700 font-semibold [overflow-wrap:anywhere]">
                            — {resItem.manifest_name}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleToggleSaveResult(resItem)}
                          className={`text-xs font-semibold px-3 py-1.5 rounded-lg border ${
                            resItem.is_saved
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100'
                              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                          }`}
                        >
                          {resItem.is_saved ? '★ Saved' : 'Save'}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            openProtectedDelete({
                              title: 'Delete Fetched Result',
                              description: `Permanently delete this fetched result for "${resItem.manifest_name}". Master Password required.`,
                              confirmLabel: 'Delete Result',
                              requireTypedDelete: false,
                              previewLines: [
                                `${resItem.report_name} -> ${resItem.manifest_name} (${resItem.begin_date})`,
                              ],
                              action: 'delete_single_result',
                              payload: { result_id: resItem.id },
                            })
                          }
                          className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100"
                        >
                          Delete
                        </button>
                      </div>
                    </div>

                    {summaryEntries.length > 0 && (
                      <div className="px-4 py-2.5 bg-emerald-50/50 border-b border-emerald-100 flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-bold text-emerald-900">Status Summary:</span>
                        {summaryEntries.map(([statusKey, count]) => (
                          <span
                            key={statusKey}
                            className="px-2.5 py-0.5 rounded-full bg-white border border-emerald-200 text-emerald-900 font-semibold"
                          >
                            {statusKey}: <strong>{count}</strong>
                          </span>
                        ))}
                      </div>
                    )}

                    {(resItem.pdf_saved_path || resItem.excel_saved_path) && (
                      <div className="px-4 py-2 bg-slate-50/70 border-b border-slate-100 text-[11px] font-mono text-slate-600 flex flex-wrap gap-x-6 gap-y-1">
                        {resItem.pdf_saved_path && (
                          <div className="[overflow-wrap:anywhere]">
                            PDF Saved: {resItem.pdf_saved_path}
                          </div>
                        )}
                        {resItem.excel_saved_path && (
                          <div className="[overflow-wrap:anywhere]">
                            Excel Saved: {resItem.excel_saved_path}
                          </div>
                        )}
                      </div>
                    )}

                    {(resItem.rows || []).length > 8 && (
                      <div className="px-4 py-2 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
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
                          placeholder="Search beneficiary / ID / status..."
                          className="text-xs px-2.5 py-1 border border-slate-300 rounded-lg w-full sm:w-64"
                        />
                      </div>
                    )}

                    <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
                      {resItem.headers && resItem.headers.length > 0 ? (
                        <table className="w-full text-xs text-left border-collapse">
                          <thead className="bg-slate-100 text-slate-700 sticky top-0">
                            <tr>
                              {resItem.headers.map((h, hi) => (
                                <th
                                  key={hi}
                                  className="px-3.5 py-2 border-b border-slate-200 font-bold whitespace-nowrap"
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
                                  String(row[0] || '').toLowerCase() === 'total'
                                    ? 'bg-indigo-50/70 font-bold text-slate-900'
                                    : 'hover:bg-slate-50'
                                }
                              >
                                {row.map((cell, ci) => (
                                  <td
                                    key={ci}
                                    className="px-3.5 py-2 whitespace-nowrap text-slate-800"
                                  >
                                    {cell}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      ) : (
                        <div className="p-4 text-xs text-slate-500">
                          No summary rows were returned for this date/manifest.
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* GLOBAL REPORT VISIBILITY & SEQUENCE MANAGER MODAL */}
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
                  Manage Report List — {siteNameById(selectedSiteId)} (Global)
                </h3>
                <p className="text-xs text-slate-300 mt-0.5">
                  Hide unused reports or drag / move rows up &amp; down. Saved globally to database for all devices.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setManageReportsOpen(false)}
                className="text-slate-300 hover:text-white font-bold px-2 py-1"
              >
                ✕
              </button>
            </div>

            <div className="px-5 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs">
              <span className="text-slate-600">
                Total: <strong>{allPortalReports.length}</strong> • Visible:{' '}
                <strong className="text-emerald-700">{visiblePortalReports.length}</strong> •
                Hidden: <strong className="text-amber-700">{hiddenReportsCount}</strong>
              </span>
              {hiddenReportsCount > 0 && (
                <button
                  type="button"
                  onClick={handleUnhideAllReports}
                  className="text-xs font-bold text-indigo-600 hover:underline"
                >
                  Restore All Hidden Reports
                </button>
              )}
            </div>

            <div className="overflow-y-auto divide-y divide-slate-100 flex-1">
              {allPortalReports.map((rep, idx) => {
                const isSum = isDirectSummaryReport(rep);
                return (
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
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`font-bold ${
                              rep.is_hidden ? 'line-through text-slate-500' : 'text-slate-900'
                            }`}
                          >
                            {rep.report_name}
                          </span>
                          {isSum && (
                            <span className="text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-purple-100 text-purple-800">
                              Summary
                            </span>
                          )}
                        </div>
                        <span className="text-[10px] text-slate-400">
                          {manifestCountByReportId.get(rep.id) || 0} manifests • Date:{' '}
                          {rep.date_mode}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleMoveReportStep(rep.id, -1)}
                        disabled={idx === 0}
                        className="px-2 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-30 font-bold"
                        title="Move Up"
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMoveReportStep(rep.id, 1)}
                        disabled={idx === allPortalReports.length - 1}
                        className="px-2 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-30 font-bold"
                        title="Move Down"
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleHideReport(rep)}
                        className={`px-3 py-1 rounded-lg font-bold border ${
                          rep.is_hidden
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100'
                            : 'bg-slate-100 text-slate-700 border-slate-300 hover:bg-slate-200'
                        }`}
                      >
                        {rep.is_hidden ? 'Show' : 'Hide'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => setManageReportsOpen(false)}
                className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-bold hover:bg-slate-800"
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
                className="text-slate-500 hover:text-slate-900 text-sm font-bold"
              >
                ✕
              </button>
            </div>
            <form onSubmit={handleSavePreset} className="p-5 space-y-4">
              <p className="text-xs text-slate-500">
                Save your currently selected <strong>{totalSelectedCount}</strong> item(s) for 1-click loading later.
              </p>
              <input
                type="text"
                value={presetNameInput}
                onChange={(e) => setPresetNameInput(e.target.value)}
                placeholder="e.g., Daily All Camps LPG Summary"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                required
                autoFocus
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowPresetModal(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700"
                >
                  Save Preset
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MASTER PASSWORD PROTECTED INTERACTIVE DELETE MODAL */}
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
                    ? 'Step 1: Master Password Required'
                    : 'Step 2: Final Confirmation'}
                </span>
                <h3 className="text-base font-bold text-rose-950 mt-1">{deleteModal.title}</h3>
                <p className="text-xs text-rose-800 mt-0.5">{deleteModal.description}</p>
              </div>
              <button
                type="button"
                onClick={closeDeleteModal}
                disabled={deleteSubmitting}
                className="text-rose-700 hover:text-rose-950 font-bold text-sm px-2 py-1 rounded hover:bg-rose-100"
              >
                ✕
              </button>
            </div>

            {deleteModalStep === 1 ? (
              <form onSubmit={handleVerifyDeletePassword} className="p-5 space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Enter Master Password to Access Delete Action
                  </label>
                  <input
                    type="password"
                    value={deleteModalPass}
                    onChange={(e) => setDeleteModalPass(e.target.value)}
                    placeholder="Enter master password..."
                    autoFocus
                    required
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-500"
                  />
                </div>
                {deleteModalError && (
                  <p className="text-xs text-rose-600 font-semibold">{deleteModalError}</p>
                )}
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={closeDeleteModal}
                    className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={deleteSubmitting}
                    className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-50"
                  >
                    {deleteSubmitting ? 'Verifying...' : 'Verify & Continue ->'}
                  </button>
                </div>
              </form>
            ) : (
              <>
                <div className="p-5 overflow-y-auto space-y-3 flex-1">
                  {deleteModal.previewLines.length > 0 && (
                    <div className="space-y-1.5">
                      <span className="text-xs font-bold text-slate-700">
                        Item(s) to be deleted ({deleteModal.previewLines.length}):
                      </span>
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
                    </div>
                  )}

                  {deleteModal.requireTypedDelete && (
                    <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 space-y-2">
                      <label className="block text-xs font-semibold text-rose-900">
                        Type{' '}
                        <code className="px-1.5 py-0.5 rounded bg-white border border-rose-300">
                          DELETE
                        </code>{' '}
                        below to confirm bulk deletion:
                      </label>
                      <input
                        type="text"
                        value={deleteModalTyped}
                        onChange={(e) => setDeleteModalTyped(e.target.value)}
                        placeholder="Type DELETE..."
                        autoFocus
                        className="w-full px-3 py-1.5 text-sm border border-rose-300 rounded-lg bg-white"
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
                    className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold"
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
                    className="px-4 py-2 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 disabled:opacity-40"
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