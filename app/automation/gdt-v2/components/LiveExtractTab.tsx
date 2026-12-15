'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import SportyDatePicker from '@/app/components/SportyDatePicker';
import { GdtOperationCompletePayload } from './GdtOperationCompleteModal';
import {
  AlertTriangle,
  Calendar,
  ChevronDown,
  ChevronRight,
  FolderTree,
  Layers,
  List,
  Loader2,
  Play,
  RefreshCw,
  Search,
  ShieldCheck,
  Terminal,
  X,
} from 'lucide-react';

interface SiteLite {
  id: string;
  site_name: string;
  site_code: string;
  last_catalog_synced_at: string | null;
}

interface DpLite {
  id: string;
  name: string;
  code: string | null;
}

interface WorkerLite {
  worker_id: string;
  worker_name: string;
  status: string;
  last_heartbeat: string | null;
  current_job_id: string | null;
}

interface CatalogReportItem {
  id: string;
  site_id: string;
  report_name: string;
  date_mode: 'none' | 'single' | 'range' | string;
  read_mode: 'html' | 'excel' | string;
  report_type?: string | null;
}

interface MasterManifestItem {
  id: string;
  title: string;
  portal_site_id: string | null;
  portal_manifest_name: string | null;
  camp_id: string | null;
  distribution_point_id: string | null;
  manifest_type: string | null;
  is_active: boolean;
  status?: string | null;
  status_override?: 'auto' | 'force_active' | 'force_inactive' | null;
  valid_from: string | null;
  valid_to: string | null;
  source_daily_report_name: string | null;
  sort_order?: number;
}

interface JobLogLine {
  time: string;
  message: string;
}

interface ActiveJobItem {
  id: string;
  siteId: string;
  siteName: string;
  itemCount: number;
  status: string;
  claimedByWorker: string | null;
  logs: JobLogLine[];
  errorMessage: string | null;
}

interface ActiveRunState {
  recordStatus: 'TEST' | 'FINAL';
  forcedScope: 'AUTO' | 'DAILY' | 'SUMMARY';
  jobs: ActiveJobItem[];
}

interface LiveExtractTabProps {
  todayGmt6: string;
  yesterdayGmt6: string;
  sites: SiteLite[];
  dps: DpLite[];
  workers: WorkerLite[];
  onOperationComplete: (payload: GdtOperationCompletePayload) => void;
  onCountsChanged: () => Promise<void>;
  onNavigateTab: (tab: 'daily' | 'summary') => void;
}

type CategoryKey =
  | 'daily_reporting'
  | 'summary_reporting'
  | 'details_beneficiary'
  | 'direct_summary';

type GroupViewMode = 'by_dp' | 'by_type' | 'flat';
type StatusViewMode = 'active_only' | 'all' | 'inactive_only';

const CATEGORY_CARDS: {
  key: CategoryKey;
  label: string;
  hint: string;
  activeCls: string;
}[] = [
  {
    key: 'daily_reporting',
    label: 'Daily Reporting',
    hint: 'Daily item distribution manifests',
    activeCls: 'bg-emerald-600 text-white border-emerald-600 shadow-xs',
  },
  {
    key: 'summary_reporting',
    label: 'Summary Reporting',
    hint: 'Monthly / date-range manifests',
    activeCls: 'bg-indigo-600 text-white border-indigo-600 shadow-xs',
  },
  {
    key: 'details_beneficiary',
    label: 'Details Beneficiary',
    hint: 'Delivered / Pending / Verified progress',
    activeCls: 'bg-violet-600 text-white border-violet-600 shadow-xs',
  },
  {
    key: 'direct_summary',
    label: 'Direct Summary',
    hint: 'Reports without manifest dropdown',
    activeCls: 'bg-amber-600 text-white border-amber-600 shadow-xs',
  },
];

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

function classifyReportCategory(rep: CatalogReportItem): CategoryKey {
  const name = String(rep.report_name || '').toLowerCase();
  if (name.includes('beneficiary')) return 'details_beneficiary';
  if (name.includes('monthly') || (rep.date_mode === 'range' && !name.includes('daily'))) {
    return 'summary_reporting';
  }
  if (name.includes('summary') && !name.includes('daily')) {
    return 'direct_summary';
  }
  return 'daily_reporting';
}

function isManifestActiveForSelection(
  m: MasterManifestItem,
  dateMode: 'single' | 'range',
  beginDate: string,
  endDate: string
): boolean {
  if (m.status_override === 'force_active') return true;
  if (m.status_override === 'force_inactive') return false;
  const st = String(m.status || '').trim().toLowerCase();
  if (st === 'hold') return false;

  const vf = m.valid_from ? String(m.valid_from).split('T')[0] : null;
  const vt = m.valid_to ? String(m.valid_to).split('T')[0] : null;
  if (!vf && !vt) return Boolean(m.is_active);

  const rawStart = (beginDate || '').split('T')[0];
  const rawEnd = dateMode === 'range' ? (endDate || beginDate || '').split('T')[0] : rawStart;
  if (!rawStart) return Boolean(m.is_active);

  const rangeStart = rawStart <= rawEnd ? rawStart : rawEnd;
  const rangeEnd = rawStart <= rawEnd ? rawEnd : rawStart;

  if (vf && vt) return vf <= rangeEnd && vt >= rangeStart;
  if (vt) return vt >= rangeStart;
  if (vf) return vf <= rangeEnd;
  return Boolean(m.is_active);
}

export default function LiveExtractTab({
  todayGmt6,
  yesterdayGmt6,
  sites,
  dps,
  workers,
  onOperationComplete,
  onCountsChanged,
  onNavigateTab,
}: LiveExtractTabProps) {
  const [selectedSiteId, setSelectedSiteId] = useState<string>('ALL');
  const [portalPillFilter, setPortalPillFilter] = useState<string>('ALL');
  const [activeCategory, setActiveCategory] = useState<CategoryKey>('daily_reporting');
  const [dateMode, setDateMode] = useState<'single' | 'range'>('single');
  const [beginDate, setBeginDate] = useState<string>(todayGmt6);
  const [endDate, setEndDate] = useState<string>(todayGmt6);

  const [targetWorkerId, setTargetWorkerId] = useState<string>('AUTO');
  const [showBrowser, setShowBrowser] = useState<boolean>(false);
  const [downloadExcel, setDownloadExcel] = useState<boolean>(false);
  const [downloadPdf, setDownloadPdf] = useState<boolean>(false);
  const [downloadWord, setDownloadWord] = useState<boolean>(false);
  const [includeStatusHint, setIncludeStatusHint] = useState<boolean>(true);

  // Lazy-loaded Portal Catalog
  const [catalogLoadedScope, setCatalogLoadedScope] = useState<string>('');
  const [loadingCatalog, setLoadingCatalog] = useState<boolean>(false);
  const [reports, setReports] = useState<CatalogReportItem[]>([]);
  const [manifests, setManifests] = useState<MasterManifestItem[]>([]);

  // Per-Portal Fallback Report Templates
  const [fallbackReportBySite, setFallbackReportBySite] = useState<Record<string, string>>({});

  // Selection, Filters & Collapsible Group View
  const [dpFilter, setDpFilter] = useState<string>('ALL');
  const [typeFilter, setTypeFilter] = useState<string>('ALL');
  const [statusViewFilter, setStatusViewFilter] = useState<StatusViewMode>('active_only');
  const [searchManifest, setSearchManifest] = useState<string>('');
  const [groupViewMode, setGroupViewMode] = useState<GroupViewMode>('by_dp');
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [selectedManifestIds, setSelectedManifestIds] = useState<Record<string, boolean>>({});
  const [selectedDirectReportKeys, setSelectedDirectReportKeys] = useState<Record<string, boolean>>(
    {}
  );

  // Execution & Multi-Portal Sequential Console State
  const [isTriggering, setIsTriggering] = useState<boolean>(false);
  const [isIngesting, setIsIngesting] = useState<boolean>(false);
  const [activeRun, setActiveRun] = useState<ActiveRunState | null>(null);
  const [inlineError, setInlineError] = useState<string>('');
  const [confirmExtractMode, setConfirmExtractMode] = useState<'TEST' | 'FINAL' | null>(null);

  const ingestedJobIdsRef = useRef<Set<string>>(new Set());
  const runSummaryAccRef = useRef<{
    rawReports: number;
    savedDaily: number;
    savedSummary: number;
    highlights: string[];
    warnings: string[];
    errors: string[];
    workers: Set<string>;
    sites: Set<string>;
  }>({
    rawReports: 0,
    savedDaily: 0,
    savedSummary: 0,
    highlights: [],
    warnings: [],
    errors: [],
    workers: new Set(),
    sites: new Set(),
  });
  const finalizedRunKeyRef = useRef<string>('');

  const thisMonthBounds = useMemo(() => getMonthBounds(todayGmt6), [todayGmt6]);
  const lastMonthBounds = useMemo(() => getPrevMonthBounds(todayGmt6), [todayGmt6]);

  const siteById = (id: string | null) => sites.find((s) => s.id === id) || null;
  const siteNameById = (id: string | null) => siteById(id)?.site_name || 'Portal';
  const dpNameById = (id: string | null) =>
    id ? dps.find((d) => d.id === id)?.name || 'Unassigned DP' : 'Unassigned DP';

  const onlineWorkers = useMemo(
    () => workers.filter((w) => w.status === 'online' || w.status === 'busy'),
    [workers]
  );

  const autoSelectFallbackReports = (
    loadedReports: CatalogReportItem[],
    cat: CategoryKey
  ): Record<string, string> => {
    const next: Record<string, string> = {};
    const bySite = new Map<string, CatalogReportItem[]>();
    for (const r of loadedReports) {
      const list = bySite.get(r.site_id) || [];
      list.push(r);
      bySite.set(r.site_id, list);
    }
    for (const [sid, list] of bySite.entries()) {
      const match = list.find((r) => classifyReportCategory(r) === cat) || list[0];
      if (match) next[sid] = match.report_name;
    }
    return next;
  };

  const loadPortalCatalog = async (siteScopeToLoad?: string) => {
    const scope = siteScopeToLoad || selectedSiteId || 'ALL';
    setLoadingCatalog(true);
    setInlineError('');
    try {
      const res = await fetch(
        `/api/automation/gdt-v2/records?mode=live_catalog&siteId=${encodeURIComponent(scope)}`,
        {
          headers: buildAuthHeaders(),
          cache: 'no-store',
        }
      );
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load portal catalog.');

      const loadedReports: CatalogReportItem[] = data.reports || [];
      const loadedManifests: MasterManifestItem[] = data.manifests || [];
      setReports(loadedReports);
      setManifests(loadedManifests);
      setCatalogLoadedScope(scope);
      setPortalPillFilter('ALL');
      setSelectedManifestIds({});
      setSelectedDirectReportKeys({});
      setCollapsedGroups({});
      setFallbackReportBySite(autoSelectFallbackReports(loadedReports, activeCategory));
    } catch (err: any) {
      setInlineError(err?.message || 'Could not load portal catalog.');
    } finally {
      setLoadingCatalog(false);
    }
  };

  const handleSwitchCategory = (cat: CategoryKey) => {
    setActiveCategory(cat);
    if (cat === 'summary_reporting' || cat === 'direct_summary') {
      setDateMode('range');
    } else {
      setDateMode('single');
    }
    if (reports.length > 0) {
      setFallbackReportBySite(autoSelectFallbackReports(reports, cat));
    }
  };

  const enrichedManifests = useMemo(
    () =>
      manifests.map((m) => ({
        ...m,
        activeForDate: isManifestActiveForSelection(m, dateMode, beginDate, endDate),
      })),
    [manifests, dateMode, beginDate, endDate]
  );

  const portalActiveSummary = useMemo(() => {
    const visibleSites =
      selectedSiteId === 'ALL' ? sites : sites.filter((s) => s.id === selectedSiteId);
    return visibleSites.map((s) => {
      const allForSite = enrichedManifests.filter((m) => m.portal_site_id === s.id);
      const actForSite = allForSite.filter((m) => m.activeForDate).length;
      return {
        id: s.id,
        name: s.site_name,
        active: actForSite,
        inactive: allForSite.length - actForSite,
        total: allForSite.length,
      };
    });
  }, [enrichedManifests, sites, selectedSiteId]);

  const statusCountsInPortalScope = useMemo(() => {
    const scoped = enrichedManifests.filter(
      (m) => portalPillFilter === 'ALL' || m.portal_site_id === portalPillFilter
    );
    const active = scoped.filter((m) => m.activeForDate).length;
    return { active, inactive: scoped.length - active, total: scoped.length };
  }, [enrichedManifests, portalPillFilter]);

  const loadedSiteIds = useMemo(() => {
    if (selectedSiteId !== 'ALL') return [selectedSiteId];
    return sites.map((s) => s.id);
  }, [selectedSiteId, sites]);

  const categoryReportsBySite = (siteId: string) => {
    const siteReps = reports.filter((r) => r.site_id === siteId);
    const exact = siteReps.filter((r) => classifyReportCategory(r) === activeCategory);
    return exact.length > 0 ? exact : siteReps;
  };

  const availableManifestTypes = useMemo(() => {
    const set = new Set<string>();
    for (const m of enrichedManifests) {
      const t = (m.manifest_type || '').trim();
      if (t) set.add(t);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [enrichedManifests]);

  const filteredManifests = useMemo(() => {
    const q = searchManifest.trim().toLowerCase();
    return enrichedManifests.filter((m) => {
      if (statusViewFilter === 'active_only' && !m.activeForDate) return false;
      if (statusViewFilter === 'inactive_only' && m.activeForDate) return false;
      if (portalPillFilter !== 'ALL' && m.portal_site_id !== portalPillFilter) return false;
      if (dpFilter === 'UNASSIGNED' && m.distribution_point_id) return false;
      if (dpFilter !== 'ALL' && dpFilter !== 'UNASSIGNED' && m.distribution_point_id !== dpFilter) {
        return false;
      }
      if (typeFilter === 'UNASSIGNED' && (m.manifest_type || '').trim()) return false;
      if (
        typeFilter !== 'ALL' &&
        typeFilter !== 'UNASSIGNED' &&
        (m.manifest_type || '').trim().toLowerCase() !== typeFilter.toLowerCase()
      ) {
        return false;
      }
      if (!q) return true;
      return (
        (m.title || '').toLowerCase().includes(q) ||
        (m.portal_manifest_name || '').toLowerCase().includes(q) ||
        (m.manifest_type || '').toLowerCase().includes(q) ||
        siteNameById(m.portal_site_id).toLowerCase().includes(q) ||
        dpNameById(m.distribution_point_id).toLowerCase().includes(q)
      );
    });
  }, [
    enrichedManifests,
    statusViewFilter,
    portalPillFilter,
    dpFilter,
    typeFilter,
    searchManifest,
    dps,
    sites,
  ]);

  const manifestGroups = useMemo(() => {
    if (groupViewMode === 'flat') return [];
    const byKey = new Map<
      string,
      { key: string; label: string; items: (typeof enrichedManifests)[number][] }
    >();

    if (groupViewMode === 'by_dp') {
      const dpOrder = new Map<string, number>();
      dps.forEach((d, idx) => dpOrder.set(d.id, idx));

      for (const m of filteredManifests) {
        const key = m.distribution_point_id || '__UNASSIGNED_DP__';
        const label = m.distribution_point_id ? dpNameById(m.distribution_point_id) : 'Unassigned DP';
        const existing = byKey.get(key) || { key, label, items: [] };
        existing.items.push(m);
        byKey.set(key, existing);
      }

      return Array.from(byKey.values()).sort((a, b) => {
        if (a.key === '__UNASSIGNED_DP__') return 1;
        if (b.key === '__UNASSIGNED_DP__') return -1;
        return (dpOrder.get(a.key) ?? 999) - (dpOrder.get(b.key) ?? 999);
      });
    }

    for (const m of filteredManifests) {
      const cleanType = (m.manifest_type || '').trim();
      const key = cleanType ? `TYPE::${cleanType.toLowerCase()}` : '__UNASSIGNED_TYPE__';
      const label = cleanType || 'Uncategorized Type';
      const existing = byKey.get(key) || { key, label, items: [] };
      existing.items.push(m);
      byKey.set(key, existing);
    }

    return Array.from(byKey.values()).sort((a, b) => {
      if (a.key === '__UNASSIGNED_TYPE__') return 1;
      if (b.key === '__UNASSIGNED_TYPE__') return -1;
      return a.label.localeCompare(b.label);
    });
  }, [filteredManifests, groupViewMode, dps]);

  const visibleSelectedManifests = useMemo(
    () => filteredManifests.filter((m) => selectedManifestIds[m.id]),
    [filteredManifests, selectedManifestIds]
  );

  const selectedDirectReportsList = useMemo(
    () => reports.filter((r) => selectedDirectReportKeys[`${r.site_id}::${r.report_name}`]),
    [reports, selectedDirectReportKeys]
  );

  const plannedSiteBatches = useMemo(() => {
    const bySite = new Map<string, any[]>();

    if (activeCategory === 'direct_summary') {
      for (const rep of selectedDirectReportsList) {
        const list = bySite.get(rep.site_id) || [];
        list.push({
          report_id: rep.id,
          report_name: rep.report_name,
          manifest_name: 'Summary Report (Direct)',
          date_mode: rep.date_mode || (dateMode === 'range' ? 'range' : 'single'),
          read_mode: rep.read_mode || 'html',
          is_summary: true,
        });
        bySite.set(rep.site_id, list);
      }
    } else {
      for (const m of visibleSelectedManifests) {
        const sid = m.portal_site_id || (selectedSiteId !== 'ALL' ? selectedSiteId : '');
        if (!sid) continue;
        const repName =
          activeCategory === 'daily_reporting' && m.source_daily_report_name
            ? m.source_daily_report_name
            : fallbackReportBySite[sid] || '';
        if (!repName) continue;
        const repObj = reports.find((r) => r.site_id === sid && r.report_name === repName);
        const list = bySite.get(sid) || [];
        list.push({
          report_id: repObj?.id,
          report_name: repName,
          manifest_name: (m.portal_manifest_name || m.title).trim(),
          camp_id: m.camp_id || null,
          date_mode: repObj?.date_mode || (dateMode === 'range' ? 'range' : 'single'),
          read_mode: repObj?.read_mode || 'html',
          is_summary: false,
        });
        bySite.set(sid, list);
      }
    }

    const siteOrder = new Map<string, number>();
    sites.forEach((s, idx) => siteOrder.set(s.id, idx));

    return Array.from(bySite.entries())
      .sort(([a], [b]) => (siteOrder.get(a) ?? 999) - (siteOrder.get(b) ?? 999))
      .map(([site_id, items]) => ({
        site_id,
        site_name: siteNameById(site_id),
        items,
      }));
  }, [
    activeCategory,
    selectedDirectReportsList,
    visibleSelectedManifests,
    selectedSiteId,
    fallbackReportBySite,
    reports,
    dateMode,
    sites,
  ]);

  const queuedItemsCount = plannedSiteBatches.reduce((sum, b) => sum + b.items.length, 0);

  const allVisibleManifestsChecked =
    filteredManifests.length > 0 && filteredManifests.every((m) => selectedManifestIds[m.id]);

  const toggleAllVisibleManifests = () => {
    if (allVisibleManifestsChecked) {
      const next = { ...selectedManifestIds };
      for (const m of filteredManifests) delete next[m.id];
      setSelectedManifestIds(next);
    } else {
      const next = { ...selectedManifestIds };
      for (const m of filteredManifests) next[m.id] = true;
      setSelectedManifestIds(next);
    }
  };

  const toggleGroupCheckboxes = (items: (typeof enrichedManifests)[number][]) => {
    const allInGroup = items.length > 0 && items.every((m) => selectedManifestIds[m.id]);
    setSelectedManifestIds((prev) => {
      const next = { ...prev };
      for (const m of items) {
        if (allInGroup) delete next[m.id];
        else next[m.id] = true;
      }
      return next;
    });
  };

  const allGroupsCollapsed =
    manifestGroups.length > 0 && manifestGroups.every((g) => Boolean(collapsedGroups[g.key]));

  const handleToggleCollapseAll = () => {
    if (allGroupsCollapsed) {
      setCollapsedGroups({});
    } else {
      const next: Record<string, boolean> = {};
      for (const g of manifestGroups) next[g.key] = true;
      setCollapsedGroups(next);
    }
  };

  // Multi-Portal Sequential Job Poller + Auto-Ingest + Final Summary Popup
  useEffect(() => {
    if (!activeRun || activeRun.jobs.length === 0) return;

    const allTerminal = activeRun.jobs.every((j) => j.status === 'done' || j.status === 'error');
    if (allTerminal) return;

    const jobIdsStr = activeRun.jobs.map((j) => j.id).join(',');

    const timer = setInterval(async () => {
      try {
        const res = await fetch(
          `/api/automation/gdt-v2/live-extract?jobIds=${encodeURIComponent(jobIdsStr)}`,
          {
            headers: buildAuthHeaders(),
            cache: 'no-store',
          }
        );
        if (!res.ok) return;
        const data = await res.json();
        const serverJobs: any[] = Array.isArray(data.jobs) ? data.jobs : [];
        if (serverJobs.length === 0) return;

        const serverById = new Map<string, any>();
        for (const sj of serverJobs) serverById.set(String(sj.id), sj);

        const nextJobs: ActiveJobItem[] = activeRun.jobs.map((j) => {
          const sj = serverById.get(j.id);
          if (!sj) return j;
          return {
            ...j,
            status: sj.status || j.status,
            claimedByWorker: sj.claimed_by_worker || j.claimedByWorker,
            logs: Array.isArray(sj.logs) ? sj.logs : j.logs,
            errorMessage: sj.error_message || null,
          };
        });

        setActiveRun((prev) => (prev ? { ...prev, jobs: nextJobs } : prev));

        for (const job of nextJobs) {
          if (job.status === 'done' && !ingestedJobIdsRef.current.has(job.id)) {
            ingestedJobIdsRef.current.add(job.id);
            setIsIngesting(true);
            try {
              const ingRes = await fetch('/api/automation/gdt-v2/live-extract', {
                method: 'POST',
                headers: { ...buildAuthHeaders(), 'Content-Type': 'application/json' },
                cache: 'no-store',
                body: JSON.stringify({
                  action: 'ingest_job',
                  payload: {
                    job_id: job.id,
                    record_status: activeRun.recordStatus,
                    forced_scope: activeRun.forcedScope,
                  },
                }),
              });
              const ingData = await ingRes.json();
              if (!ingRes.ok) {
                throw new Error(ingData.error || `Ingestion failed for ${job.siteName}.`);
              }

              const acc = runSummaryAccRef.current;
              acc.rawReports += Number(ingData.raw_results_count || 0);
              acc.savedDaily += Number(ingData.saved_daily_count || 0);
              acc.savedSummary += Number(ingData.saved_summary_count || 0);
              if (job.claimedByWorker) acc.workers.add(job.claimedByWorker);
              acc.sites.add(job.siteName);
              if (Array.isArray(ingData.highlights)) acc.highlights.push(...ingData.highlights);
              if (Array.isArray(ingData.warnings)) acc.warnings.push(...ingData.warnings);
            } catch (ingErr: any) {
              runSummaryAccRef.current.errors.push(
                `${job.siteName}: ${ingErr?.message || 'Parsing failed'}`
              );
            } finally {
              setIsIngesting(false);
            }
          } else if (job.status === 'error' && !ingestedJobIdsRef.current.has(job.id)) {
            ingestedJobIdsRef.current.add(job.id);
            runSummaryAccRef.current.errors.push(
              `${job.siteName}: ${job.errorMessage || 'Worker extraction error'}`
            );
          }
        }

        const nowAllDone = nextJobs.every((j) => j.status === 'done' || j.status === 'error');
        if (nowAllDone && finalizedRunKeyRef.current !== jobIdsStr) {
          finalizedRunKeyRef.current = jobIdsStr;
          await onCountsChanged();

          const acc = runSummaryAccRef.current;
          const allFailed = nextJobs.every((j) => j.status === 'error');
          const siteChain = nextJobs.map((j) => j.siteName).join(' → ');
          const workerLabel =
            acc.workers.size > 0
              ? `PC: ${Array.from(acc.workers).join(', ')} • ${siteChain}`
              : siteChain;

          onOperationComplete({
            status: allFailed
              ? 'error'
              : acc.errors.length > 0 || acc.warnings.length > 0
              ? 'warning'
              : 'success',
            title: allFailed
              ? `Live Extraction Failed (${siteChain})`
              : `Live Extraction Completed (${activeRun.recordStatus})!`,
            subtitle: allFailed
              ? acc.errors.join(' | ')
              : `Worker finished ${siteChain} and routed results through your Visual Cube strategies.`,
            workerOrSource: workerLabel,
            stats: [
              { label: 'Raw Reports', value: acc.rawReports, tone: 'slate' },
              { label: 'Daily Saved', value: acc.savedDaily, tone: 'emerald' },
              { label: 'Summary Saved', value: acc.savedSummary, tone: 'indigo' },
              {
                label: 'Warnings/Errs',
                value: acc.warnings.length + acc.errors.length,
                tone: acc.warnings.length + acc.errors.length > 0 ? 'amber' : 'cyan',
              },
            ],
            highlights: acc.highlights,
            warnings: [...acc.errors, ...acc.warnings],
            primaryActionLabel:
              acc.savedSummary > 0 && acc.savedDaily === 0
                ? 'View Summary Saved Store'
                : 'View Daily Saved Store',
            onPrimaryAction: () =>
              onNavigateTab(acc.savedSummary > 0 && acc.savedDaily === 0 ? 'summary' : 'daily'),
          });
        }
      } catch {
        // retry on next tick
      }
    }, 2500);

    return () => clearInterval(timer);
  }, [activeRun, onCountsChanged, onOperationComplete, onNavigateTab]);

  const handleConfirmStartExtract = async () => {
    if (!confirmExtractMode) return;
    const modeStatus = confirmExtractMode;

    if (onlineWorkers.length === 0) {
      setInlineError(
        'No Online Daily Helper worker PC detected. Start Daily Helper on an office PC or use Bulk File Uploader.'
      );
      setConfirmExtractMode(null);
      return;
    }

    if (plannedSiteBatches.length === 0 || queuedItemsCount === 0) {
      setInlineError(
        'Select at least one manifest/report (and ensure a Fallback Report Template is selected).'
      );
      setConfirmExtractMode(null);
      return;
    }

    setIsTriggering(true);
    setInlineError('');
    try {
      const forcedScope: 'AUTO' | 'DAILY' | 'SUMMARY' =
        activeCategory === 'summary_reporting' || activeCategory === 'direct_summary'
          ? 'SUMMARY'
          : 'DAILY';

      const res = await fetch('/api/automation/gdt-v2/live-extract', {
        method: 'POST',
        headers: { ...buildAuthHeaders(), 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({
          action: 'trigger_extract',
          payload: {
            site_batches: plannedSiteBatches.map((b) => ({
              site_id: b.site_id,
              items: b.items,
            })),
            begin_date: beginDate || todayGmt6,
            end_date: dateMode === 'range' ? endDate || beginDate : null,
            target_worker_id: targetWorkerId,
            record_status: modeStatus,
            download_pdf: downloadPdf,
            download_word: downloadWord,
            download_excel: downloadExcel,
            include_status_hint: includeStatusHint,
            show_browser: showBrowser,
          },
        }),
      });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to start extraction job.');

      const createdJobs: any[] = Array.isArray(data.jobs)
        ? data.jobs
        : data.job
        ? [data.job]
        : [];

      runSummaryAccRef.current = {
        rawReports: 0,
        savedDaily: 0,
        savedSummary: 0,
        highlights: [],
        warnings: [],
        errors: [],
        workers: new Set(),
        sites: new Set(),
      };
      finalizedRunKeyRef.current = '';

      setConfirmExtractMode(null);
      setActiveRun({
        recordStatus: modeStatus,
        forcedScope,
        jobs: createdJobs.map((j: any) => ({
          id: j.id,
          siteId: j.site_id,
          siteName: j.site_name || siteNameById(j.site_id),
          itemCount: Number(j.item_count) || 0,
          status: j.status || 'pending',
          claimedByWorker: null,
          logs: Array.isArray(j.logs) ? j.logs : [],
          errorMessage: null,
        })),
      });
    } catch (err: any) {
      setInlineError(err?.message || 'Could not queue extraction.');
      setConfirmExtractMode(null);
    } finally {
      setIsTriggering(false);
    }
  };

  // Full-Text Responsive Manifest Row (Zero Truncation on Mobile & Desktop)
  const renderManifestRow = (m: (typeof enrichedManifests)[number]) => {
    const checked = Boolean(selectedManifestIds[m.id]);
    const sid = m.portal_site_id || '';
    const siteLabel = siteNameById(sid);
    const isLpg = siteLabel.toLowerCase().includes('lpg');
    const effReport =
      activeCategory === 'daily_reporting' && m.source_daily_report_name
        ? m.source_daily_report_name
        : (sid ? fallbackReportBySite[sid] : '') || '(Select fallback report above)';

    return (
      <label
        key={m.id}
        className={`px-3 sm:px-4 py-3 flex items-start gap-2.5 text-xs cursor-pointer transition ${
          checked
            ? 'bg-emerald-50/75'
            : !m.activeForDate
            ? 'bg-slate-50/70 hover:bg-slate-100/70 opacity-85'
            : 'hover:bg-slate-50'
        }`}
      >
        <input
          type="checkbox"
          checked={checked}
          onChange={() =>
            setSelectedManifestIds((prev) => ({
              ...prev,
              [m.id]: !prev[m.id],
            }))
          }
          className="w-4 h-4 mt-0.5 accent-emerald-600 shrink-0"
        />

        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`text-[9.5px] font-black px-1.5 py-0.5 rounded uppercase text-white shrink-0 ${
                isLpg ? 'bg-indigo-600' : 'bg-emerald-600'
              }`}
            >
              {siteLabel}
            </span>
            <span
              className={`text-[9.5px] font-black px-2 py-0.5 rounded-full uppercase shrink-0 ${
                m.activeForDate ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'
              }`}
            >
              {m.activeForDate ? 'Active' : 'Inactive'}
            </span>
            {m.manifest_type ? (
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-50 text-sky-800 border border-sky-200 font-bold break-words">
                {m.manifest_type}
              </span>
            ) : (
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 font-bold">
                No Type
              </span>
            )}
          </div>

          <div className="text-xs sm:text-[13px] font-black text-slate-900 leading-snug break-words [overflow-wrap:anywhere]">
            {m.portal_manifest_name || m.title}
          </div>

          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[10.5px] text-slate-600">
            <span className="font-bold text-indigo-700 break-words">
              {dpNameById(m.distribution_point_id)}
            </span>
            {(m.valid_from || m.valid_to) && (
              <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                📅 {m.valid_from || '?'} → {m.valid_to || '?'}
              </span>
            )}
            <span className="text-slate-500 break-words [overflow-wrap:anywhere]">
              • Report: <strong className="text-slate-700">{effReport}</strong>
            </span>
          </div>
        </div>
      </label>
    );
  };

  const isJobRunning =
    Boolean(activeRun) &&
    activeRun!.jobs.some((j) => j.status !== 'done' && j.status !== 'error');

  const combinedLogs = useMemo(() => {
    if (!activeRun) return [];
    return activeRun.jobs.flatMap((j) =>
      j.logs.map((l) => ({
        time: l.time,
        siteName: j.siteName,
        message: l.message,
      }))
    );
  }, [activeRun]);

  const periodBadgeText =
    dateMode === 'range' && endDate && endDate !== beginDate
      ? `${beginDate} → ${endDate}`
      : beginDate || todayGmt6;

  const isLoadedCurrentScope = catalogLoadedScope === selectedSiteId;
  const isThisMonthSelected =
    dateMode === 'range' && beginDate === thisMonthBounds.start && endDate === todayGmt6;
  const isLastMonthSelected =
    dateMode === 'range' &&
    beginDate === lastMonthBounds.start &&
    endDate === lastMonthBounds.end;

  return (
    <div className="space-y-3.5 sm:space-y-4 min-w-0 max-w-full">
      {/* 1. SETUP CARD */}
      <div className="relative z-20 bg-white rounded-2xl border border-slate-200 p-3 sm:p-5 shadow-sm space-y-3.5 sm:space-y-4">
        {/* Category Selector Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
          {CATEGORY_CARDS.map((cat) => {
            const active = activeCategory === cat.key;
            return (
              <button
                key={cat.key}
                type="button"
                onClick={() => handleSwitchCategory(cat.key)}
                className={`p-2.5 sm:p-3 rounded-xl border-2 text-left transition cursor-pointer min-w-0 ${
                  active
                    ? cat.activeCls
                    : 'bg-slate-50/70 border-slate-200 text-slate-800 hover:bg-white hover:border-slate-300'
                }`}
              >
                <div className="text-[11px] sm:text-xs font-black leading-snug break-words">
                  {cat.label}
                </div>
                <div
                  className={`text-[10px] sm:text-[10.5px] mt-0.5 leading-snug break-words ${
                    active ? 'text-white/85' : 'text-slate-500'
                  }`}
                >
                  {cat.hint}
                </div>
              </button>
            );
          })}
        </div>

        {/* Row 1: Balanced 50/50 Portal Scope & Target Worker PC */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 sm:gap-3 items-end pt-2 border-t border-slate-100">
          <div className="md:col-span-6 min-w-0">
            <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
              GDT Portal Scope *
            </label>
            <select
              value={selectedSiteId}
              onChange={(e) => {
                const nextScope = e.target.value;
                setSelectedSiteId(nextScope);
                setCatalogLoadedScope('');
                setPortalPillFilter('ALL');
                setReports([]);
                setManifests([]);
                setSelectedManifestIds({});
                setSelectedDirectReportKeys({});
              }}
              className="w-full min-w-0 max-w-full px-3 py-2.5 rounded-2xl border-2 border-indigo-300 bg-indigo-50/30 font-black text-xs text-slate-900 cursor-pointer h-[44px] sm:h-[46px]"
            >
              <option value="ALL">
                ⚡ All Portals Combined ({sites.map((s) => s.site_name).join(' + ') || 'LPG + NFI'})
              </option>
              {sites.map((s) => (
                <option key={s.id} value={s.id}>
                  Only {s.site_name} ({s.site_code})
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-6 min-w-0">
            <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
              Target Worker PC ({onlineWorkers.length} Online)
            </label>
            <select
              value={targetWorkerId}
              onChange={(e) => setTargetWorkerId(e.target.value)}
              className="w-full min-w-0 max-w-full px-3 py-2.5 rounded-2xl border-2 border-slate-200 bg-white font-bold text-xs text-slate-900 cursor-pointer h-[44px] sm:h-[46px]"
            >
              <option value="AUTO">Auto (Any Free Online PC)</option>
              {workers.map((w) => (
                <option key={w.worker_id} value={w.worker_id}>
                  {w.worker_name} ({String(w.status || 'offline').toUpperCase()})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Row 2: Quick Date Presets + Date/Range Picker + Load Data */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[10px] font-black uppercase text-slate-500 tracking-wider">
              {dateMode === 'range'
                ? 'Select Date Range (Shows All Active Manifests Within Range)'
                : 'Select Report Date (Shows Active Manifests For This Date)'}
            </span>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setDateMode('single');
                  setBeginDate(todayGmt6);
                  setEndDate(todayGmt6);
                }}
                className={`px-2.5 py-1 rounded-lg border font-extrabold text-[11px] transition cursor-pointer ${
                  dateMode === 'single' && beginDate === todayGmt6
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                }`}
              >
                Today
              </button>

              <button
                type="button"
                onClick={() => {
                  setDateMode('single');
                  setBeginDate(yesterdayGmt6);
                  setEndDate(yesterdayGmt6);
                }}
                className={`px-2.5 py-1 rounded-lg border font-extrabold text-[11px] transition cursor-pointer ${
                  dateMode === 'single' && beginDate === yesterdayGmt6
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-indigo-50 text-indigo-800 border-indigo-200 hover:bg-indigo-100'
                }`}
              >
                Yesterday
              </button>

              <button
                type="button"
                onClick={() => {
                  setDateMode('range');
                  setBeginDate(thisMonthBounds.start);
                  setEndDate(todayGmt6);
                }}
                className={`px-2.5 py-1 rounded-lg border font-extrabold text-[11px] transition cursor-pointer ${
                  isThisMonthSelected
                    ? 'bg-cyan-700 text-white border-cyan-700'
                    : 'bg-cyan-50 text-cyan-900 border-cyan-200 hover:bg-cyan-100'
                }`}
              >
                This Month
              </button>

              <button
                type="button"
                onClick={() => {
                  setDateMode('range');
                  setBeginDate(lastMonthBounds.start);
                  setEndDate(lastMonthBounds.end);
                }}
                className={`px-2.5 py-1 rounded-lg border font-extrabold text-[11px] transition cursor-pointer ${
                  isLastMonthSelected
                    ? 'bg-violet-700 text-white border-violet-700'
                    : 'bg-violet-50 text-violet-900 border-violet-200 hover:bg-violet-100'
                }`}
              >
                Last Month
              </button>

              <button
                type="button"
                onClick={() => setDateMode((m) => (m === 'single' ? 'range' : 'single'))}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border font-extrabold text-[11px] transition cursor-pointer ${
                  dateMode === 'range'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
                }`}
              >
                <Calendar size={11} className="shrink-0" />
                <span>{dateMode === 'single' ? 'Switch to Date Range' : 'Switch to Single Day'}</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 sm:gap-3 items-end">
            <div className={`${dateMode === 'range' ? 'md:col-span-4' : 'md:col-span-8'} min-w-0`}>
              <SportyDatePicker
                label={dateMode === 'range' ? 'Begin Date (GMT+6)' : 'Report Date (GMT+6)'}
                value={beginDate}
                onChange={(d) => {
                  setBeginDate(d);
                  if (dateMode === 'single' || (endDate && d > endDate)) setEndDate(d);
                }}
              />
            </div>

            {dateMode === 'range' && (
              <div className="md:col-span-4 min-w-0">
                <SportyDatePicker
                  label="End Date (GMT+6)"
                  value={endDate}
                  onChange={(d) => {
                    setEndDate(d);
                    if (beginDate && d < beginDate) setBeginDate(d);
                  }}
                  align="right"
                />
              </div>
            )}

            <div className="md:col-span-4 min-w-0">
              <button
                type="button"
                onClick={() => loadPortalCatalog()}
                disabled={loadingCatalog}
                className="w-full py-2.5 px-4 rounded-2xl bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 hover:brightness-115 text-white font-black text-xs shadow-sm flex items-center justify-center gap-2 h-[44px] sm:h-[46px] disabled:opacity-45 cursor-pointer"
              >
                {loadingCatalog ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <RefreshCw size={14} />
                )}
                <span>{isLoadedCurrentScope ? 'Reload Data' : 'Load Data'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Options Row + Per-Portal Active Count Pills */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 pt-2 border-t border-slate-100 text-xs">
          {isLoadedCurrentScope && portalActiveSummary.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10.5px] font-bold text-slate-500">
                Active ({periodBadgeText}):
              </span>
              {selectedSiteId === 'ALL' && portalActiveSummary.length > 1 && (
                <button
                  type="button"
                  onClick={() => setPortalPillFilter('ALL')}
                  className={`px-2 py-1 rounded-full text-[10.5px] font-extrabold border transition cursor-pointer ${
                    portalPillFilter === 'ALL'
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  All ({portalActiveSummary.reduce((s, p) => s + p.active, 0)})
                </button>
              )}
              {portalActiveSummary.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() =>
                    selectedSiteId === 'ALL'
                      ? setPortalPillFilter(portalPillFilter === p.id ? 'ALL' : p.id)
                      : undefined
                  }
                  className={`px-2 py-1 rounded-full text-[10.5px] font-extrabold border transition ${
                    selectedSiteId === 'ALL' ? 'cursor-pointer' : 'cursor-default'
                  } ${
                    portalPillFilter === p.id
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-indigo-50/70 text-indigo-900 border-indigo-200 hover:bg-indigo-100'
                  }`}
                >
                  {p.name}: {p.active} Act / {p.inactive} Inact
                </button>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2 text-[11px] sm:text-xs font-bold text-slate-600 lg:ml-auto">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={includeStatusHint}
                onChange={(e) => setIncludeStatusHint(e.target.checked)}
                className="accent-indigo-600"
              />
              <span>Distribution Progress</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={downloadExcel}
                onChange={(e) => setDownloadExcel(e.target.checked)}
                className="accent-emerald-600"
              />
              <span>Save Excel</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={downloadPdf}
                onChange={(e) => setDownloadPdf(e.target.checked)}
                className="accent-rose-600"
              />
              <span>Save PDF</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={downloadWord}
                onChange={(e) => setDownloadWord(e.target.checked)}
                className="accent-sky-600"
              />
              <span>Save Word</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={showBrowser}
                onChange={(e) => setShowBrowser(e.target.checked)}
                className="accent-slate-900"
              />
              <span>Show Browser</span>
            </label>
          </div>
        </div>
      </div>

      {inlineError && (
        <div className="px-3.5 py-3 rounded-xl bg-rose-50 border border-rose-300 text-rose-900 text-xs font-bold flex items-start justify-between gap-2">
          <span className="break-words">⚠️ {inlineError}</span>
          <button
            type="button"
            onClick={() => setInlineError('')}
            className="font-black cursor-pointer shrink-0"
          >
            ✕
          </button>
        </div>
      )}

      {/* 2. MULTI-PORTAL SEQUENTIAL LIVE WORKER CONSOLE */}
      {activeRun && (
        <div className="bg-slate-950 text-slate-100 rounded-2xl border border-slate-800 p-3.5 sm:p-4 shadow-lg space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-1.5 font-mono font-bold">
              <Terminal size={15} className="text-emerald-400 shrink-0" />
              <span className="text-cyan-300">
                Sequential Console ({activeRun.recordStatus})
              </span>
              {activeRun.jobs.map((j, idx) => (
                <span
                  key={j.id}
                  className={`px-2 py-0.5 rounded-full text-[10px] font-black border ${
                    j.status === 'done'
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40'
                      : j.status === 'error'
                      ? 'bg-rose-500/20 text-rose-300 border-rose-400/40'
                      : j.status === 'running'
                      ? 'bg-amber-500/20 text-amber-300 border-amber-400/40'
                      : 'bg-slate-800 text-slate-300 border-slate-700'
                  }`}
                >
                  {idx + 1}. {j.siteName}: {j.status.toUpperCase()}
                </span>
              ))}
              {(isJobRunning || isIngesting) && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 text-[10px]">
                  <Loader2 size={11} className="animate-spin" />
                  <span>{isIngesting ? 'Parsing & Saving...' : 'Running...'}</span>
                </span>
              )}
            </div>

            {!isJobRunning && !isIngesting && (
              <button
                type="button"
                onClick={() => setActiveRun(null)}
                className="text-xs text-slate-400 hover:text-white font-bold cursor-pointer"
              >
                Clear Console
              </button>
            )}
          </div>

          <div className="max-h-56 overflow-y-auto space-y-1 font-mono text-[11px] sm:text-[11.5px] text-slate-200 custom-scrollbar">
            {combinedLogs.map((l, idx) => (
              <div key={idx} className="[overflow-wrap:anywhere]">
                <span className="text-slate-500">[{l.time}]</span>{' '}
                <span className="text-indigo-300">[{l.siteName}]</span> {l.message}
              </div>
            ))}
            {activeRun.jobs
              .filter((j) => j.errorMessage)
              .map((j) => (
                <div
                  key={`err-${j.id}`}
                  className="text-rose-400 font-bold [overflow-wrap:anywhere]"
                >
                  ERROR ({j.siteName}): {j.errorMessage}
                </div>
              ))}
          </div>
        </div>
      )}

      {/* 3. MANIFEST / REPORT QUEUE PICKER (SINGLE PAGE SCROLL — NO INNER DOUBLE SCROLL) */}
      {!isLoadedCurrentScope ? (
        <div className="bg-white rounded-2xl border-2 border-dashed border-slate-300 p-6 sm:p-10 text-center space-y-3 shadow-sm">
          <p className="text-3xl">🚀</p>
          <h3 className="text-sm font-black text-slate-900">
            Choose Your Date / Range Above &amp; Press &ldquo;Load Data&rdquo;
          </h3>
          <p className="text-xs text-slate-500 max-w-xl mx-auto leading-relaxed">
            {selectedSiteId === 'ALL'
              ? 'Combined mode shows LPG and NFI manifests active for your chosen date/range on the same page, and automatically visits LPG server first then NFI server in one run!'
              : `Separate portal mode loads only ${siteNameById(selectedSiteId)} manifests active for your chosen date/range.`}
          </p>
          <button
            type="button"
            disabled={loadingCatalog}
            onClick={() => loadPortalCatalog()}
            className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black shadow-sm disabled:opacity-45 cursor-pointer"
          >
            {loadingCatalog
              ? 'Loading Data...'
              : selectedSiteId === 'ALL'
              ? `Load Data (LPG + NFI • ${periodBadgeText})`
              : `Load Data (${siteNameById(selectedSiteId)} • ${periodBadgeText})`}
          </button>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden min-w-0">
          {/* Action Header */}
          <div className="p-3 sm:p-4 bg-slate-900 text-white flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
            <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2 text-xs min-w-0">
              <span className="font-black uppercase tracking-wider text-cyan-300 break-words">
                Queued: {queuedItemsCount} Item(s)
                {plannedSiteBatches.length > 1
                  ? ` (${plannedSiteBatches.map((b) => `${b.site_name}:${b.items.length}`).join(' → ')})`
                  : ''}
              </span>

              {activeCategory !== 'direct_summary' && (
                <div className="flex flex-col sm:flex-row sm:flex-wrap gap-1.5 w-full sm:w-auto min-w-0">
                  {loadedSiteIds.map((sid) => {
                    const siteReps = categoryReportsBySite(sid);
                    if (siteReps.length === 0) return null;
                    return (
                      <div key={sid} className="flex items-center gap-1.5 min-w-0 w-full sm:w-auto">
                        {loadedSiteIds.length > 1 && (
                          <span className="text-[10px] font-black uppercase text-slate-300 shrink-0">
                            {siteNameById(sid)}:
                          </span>
                        )}
                        <select
                          value={fallbackReportBySite[sid] || ''}
                          onChange={(e) =>
                            setFallbackReportBySite((prev) => ({
                              ...prev,
                              [sid]: e.target.value,
                            }))
                          }
                          className="w-full sm:w-auto sm:max-w-[230px] min-w-0 px-2.5 py-1.5 rounded-lg bg-white text-slate-900 text-xs font-bold cursor-pointer"
                          title={`Fallback GDT Report Template for ${siteNameById(sid)}`}
                        >
                          <option value="">-- {siteNameById(sid)} Fallback Template --</option>
                          {siteReps.map((r) => (
                            <option key={r.id} value={r.report_name}>
                              {r.report_name}
                            </option>
                          ))}
                        </select>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full lg:w-auto shrink-0">
              <button
                type="button"
                disabled={queuedItemsCount === 0 || isTriggering || isJobRunning || isIngesting}
                onClick={() => setConfirmExtractMode('TEST')}
                className="inline-flex items-center justify-center gap-1 px-2.5 sm:px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-[11px] sm:text-xs font-black shadow-sm disabled:opacity-40 cursor-pointer"
              >
                <Play size={13} className="shrink-0" />
                <span>TEST ({queuedItemsCount})</span>
              </button>
              <button
                type="button"
                disabled={queuedItemsCount === 0 || isTriggering || isJobRunning || isIngesting}
                onClick={() => setConfirmExtractMode('FINAL')}
                className="inline-flex items-center justify-center gap-1 px-2.5 sm:px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-[11px] sm:text-xs font-black shadow-sm disabled:opacity-40 cursor-pointer"
              >
                <ShieldCheck size={14} className="shrink-0" />
                <span>FINAL ({queuedItemsCount})</span>
              </button>
            </div>
          </div>

          {activeCategory === 'direct_summary' ? (
            <div className="p-3 sm:p-4 space-y-2.5">
              <p className="text-xs font-bold text-slate-500">
                Select one or more Direct Summary Reports across loaded portals (no manifest
                dropdown required):
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {reports
                  .filter((r) => portalPillFilter === 'ALL' || r.site_id === portalPillFilter)
                  .map((rep) => {
                    const key = `${rep.site_id}::${rep.report_name}`;
                    const checked = Boolean(selectedDirectReportKeys[key]);
                    return (
                      <label
                        key={rep.id}
                        className={`p-3 rounded-xl border-2 flex items-start gap-2.5 text-xs font-bold cursor-pointer transition ${
                          checked
                            ? 'bg-amber-50 border-amber-500 text-slate-900'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setSelectedDirectReportKeys((prev) => ({
                              ...prev,
                              [key]: !prev[key],
                            }))
                          }
                          className="w-4 h-4 mt-0.5 accent-amber-600 shrink-0"
                        />
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[9.5px] font-black uppercase px-1.5 py-0.5 rounded bg-slate-800 text-white shrink-0">
                              {siteNameById(rep.site_id)}
                            </span>
                            <span className="break-words [overflow-wrap:anywhere] leading-snug">
                              {rep.report_name}
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-400 uppercase">
                            Date Mode: {rep.date_mode}
                          </div>
                        </div>
                      </label>
                    );
                  })}
              </div>
            </div>
          ) : (
            <>
              {/* Grouping Bar + Filters (Includes Optional Inactive List Selector) */}
              <div className="p-3 bg-slate-50 border-b border-slate-200 space-y-2.5 text-xs">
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
                    {groupViewMode !== 'flat' && manifestGroups.length > 0 && (
                      <button
                        type="button"
                        onClick={handleToggleCollapseAll}
                        className="flex-1 sm:flex-initial px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 font-bold text-[11px] text-slate-700 hover:bg-slate-100 cursor-pointer text-center"
                      >
                        {allGroupsCollapsed ? 'Expand All' : 'Collapse All'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={toggleAllVisibleManifests}
                      className="flex-1 sm:flex-initial px-3 py-1.5 rounded-lg bg-white border border-slate-300 font-bold text-[11px] text-slate-800 hover:bg-indigo-50 cursor-pointer text-center"
                    >
                      {allVisibleManifestsChecked
                        ? `Unselect Visible (${filteredManifests.length})`
                        : `Select Visible (${filteredManifests.length})`}
                    </button>
                  </div>
                </div>

                {/* Responsive Filter Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2 items-center">
                  <select
                    value={dpFilter}
                    onChange={(e) => setDpFilter(e.target.value)}
                    className="lg:col-span-3 w-full min-w-0 max-w-full px-2.5 py-2 rounded-xl border border-slate-300 bg-white font-bold cursor-pointer"
                  >
                    <option value="ALL">All DPs</option>
                    {dps.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                    <option value="UNASSIGNED">Unassigned DP</option>
                  </select>

                  <select
                    value={typeFilter}
                    onChange={(e) => setTypeFilter(e.target.value)}
                    className="lg:col-span-3 w-full min-w-0 max-w-full px-2.5 py-2 rounded-xl border border-slate-300 bg-white font-bold cursor-pointer"
                  >
                    <option value="ALL">All Manifest Types</option>
                    {availableManifestTypes.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                    <option value="UNASSIGNED">Uncategorized Only</option>
                  </select>

                  {/* Optional Status Selector: Active Only (default) | All (+Inactive) | Inactive List Only */}
                  <select
                    value={statusViewFilter}
                    onChange={(e) => setStatusViewFilter(e.target.value as StatusViewMode)}
                    className={`lg:col-span-3 w-full min-w-0 max-w-full px-2.5 py-2 rounded-xl border font-bold cursor-pointer ${
                      statusViewFilter === 'active_only'
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                        : statusViewFilter === 'inactive_only'
                        ? 'border-amber-300 bg-amber-50 text-amber-950'
                        : 'border-indigo-300 bg-indigo-50 text-indigo-900'
                    }`}
                    title={`Filter manifests by validity status on ${periodBadgeText}`}
                  >
                    <option value="active_only">
                      ✓ Active Only ({statusCountsInPortalScope.active})
                    </option>
                    <option value="all">
                      Show All: Active + Inactive ({statusCountsInPortalScope.total})
                    </option>
                    <option value="inactive_only">
                      Inactive List Only ({statusCountsInPortalScope.inactive})
                    </option>
                  </select>

                  <div className="lg:col-span-3 relative w-full min-w-0">
                    <Search
                      size={13}
                      className="text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    />
                    <input
                      type="text"
                      value={searchManifest}
                      onChange={(e) => setSearchManifest(e.target.value)}
                      placeholder="Search manifest, camp, type..."
                      className="w-full min-w-0 pl-8 pr-3 py-2 rounded-xl border border-slate-300 bg-white font-bold outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>
              </div>

              {filteredManifests.length === 0 ? (
                <div className="p-8 sm:p-10 text-center text-xs font-bold text-slate-500 leading-relaxed space-y-2">
                  <p>
                    {statusViewFilter === 'inactive_only'
                      ? `No inactive manifests found for ${periodBadgeText}.`
                      : `No active manifests found on ${periodBadgeText} for the selected filter.`}
                  </p>
                  {statusViewFilter === 'active_only' && statusCountsInPortalScope.inactive > 0 && (
                    <button
                      type="button"
                      onClick={() => setStatusViewFilter('all')}
                      className="px-3.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 font-extrabold cursor-pointer"
                    >
                      Show Inactive List ({statusCountsInPortalScope.inactive})
                    </button>
                  )}
                </div>
              ) : groupViewMode === 'flat' ? (
                <div className="divide-y divide-slate-200">
                  {filteredManifests.map(renderManifestRow)}
                </div>
              ) : (
                <div className="p-2.5 sm:p-3 space-y-2.5 bg-slate-50/40">
                  {manifestGroups.map((grp) => {
                    const isCollapsed = Boolean(collapsedGroups[grp.key]);
                    const checkedInGroup = grp.items.filter(
                      (m) => selectedManifestIds[m.id]
                    ).length;
                    const allInGroupChecked =
                      grp.items.length > 0 && checkedInGroup === grp.items.length;

                    return (
                      <div
                        key={grp.key}
                        className="rounded-xl border border-slate-200 bg-white overflow-hidden shadow-2xs"
                      >
                        <div className="px-3 sm:px-3.5 py-2.5 bg-slate-100/90 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                          <button
                            type="button"
                            onClick={() =>
                              setCollapsedGroups((prev) => ({
                                ...prev,
                                [grp.key]: !prev[grp.key],
                              }))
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
                              {checkedInGroup > 0 && (
                                <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-600 text-white shrink-0">
                                  {checkedInGroup} sel
                                </span>
                              )}
                            </div>
                          </button>

                          <button
                            type="button"
                            onClick={() => toggleGroupCheckboxes(grp.items)}
                            className="px-2.5 py-1 rounded-lg bg-white border border-slate-300 text-[10.5px] sm:text-[11px] font-extrabold text-slate-700 hover:bg-emerald-50 hover:border-emerald-300 cursor-pointer shrink-0"
                          >
                            {allInGroupChecked ? 'Uncheck' : `Check (${grp.items.length})`}
                          </button>
                        </div>

                        {!isCollapsed && (
                          <div className="divide-y divide-slate-100">
                            {grp.items.map(renderManifestRow)}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* EXPLICIT EXTRACT CONFIRMATION POPUP */}
      {confirmExtractMode && (
        <div
          className="fixed inset-0 z-[130] flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-3 sm:p-4"
          onClick={() => !isTriggering && setConfirmExtractMode(null)}
        >
          <div
            className="bg-white w-full max-w-md rounded-2xl shadow-2xl border border-indigo-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className={`px-4 sm:px-5 py-3.5 sm:py-4 text-white flex items-center justify-between ${
                confirmExtractMode === 'FINAL'
                  ? 'bg-gradient-to-r from-slate-950 via-emerald-950 to-teal-950'
                  : 'bg-gradient-to-r from-slate-950 via-amber-950 to-orange-950'
              }`}
            >
              <span className="font-black text-sm inline-flex items-center gap-1.5">
                {confirmExtractMode === 'FINAL' ? (
                  <ShieldCheck size={16} className="text-emerald-300 shrink-0" />
                ) : (
                  <AlertTriangle size={16} className="text-amber-300 shrink-0" />
                )}
                Confirm {confirmExtractMode} Live Extraction
              </span>
              <button
                type="button"
                disabled={isTriggering}
                onClick={() => setConfirmExtractMode(null)}
                className="p-1 rounded-lg bg-white/15 hover:bg-white/25 cursor-pointer"
              >
                <X size={15} />
              </button>
            </div>
            <div className="p-4 sm:p-5 space-y-3 text-xs text-slate-700">
              <p className="leading-relaxed">
                Start live worker extraction for <strong>{queuedItemsCount}</strong> item(s) on{' '}
                <strong>{periodBadgeText}</strong>?
              </p>

              {plannedSiteBatches.length > 0 && (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                  <span className="text-[10px] font-black uppercase text-slate-500 block">
                    Automatic Portal Execution Sequence:
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5 font-bold text-slate-900">
                    {plannedSiteBatches.map((b, idx) => (
                      <React.Fragment key={b.site_id}>
                        <span className="px-2 py-0.5 rounded-lg bg-indigo-100 text-indigo-900 border border-indigo-200">
                          {idx + 1}. {b.site_name} ({b.items.length})
                        </span>
                        {idx < plannedSiteBatches.length - 1 && (
                          <span className="text-slate-400">→</span>
                        )}
                      </React.Fragment>
                    ))}
                  </div>
                </div>
              )}

              <p
                className={`p-3 rounded-xl border font-semibold ${
                  confirmExtractMode === 'FINAL'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-amber-50 border-amber-200 text-amber-900'
                }`}
              >
                {confirmExtractMode === 'FINAL'
                  ? 'FINAL mode automatically locks extracted results as FINAL in GDT V2 upon completion and alerts you with a summary popup.'
                  : 'TEST mode saves results as Draft (TEST) so you can inspect them safely and click Mark Final later.'}
              </p>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={isTriggering}
                  onClick={() => setConfirmExtractMode(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 bg-white font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isTriggering}
                  onClick={handleConfirmStartExtract}
                  className={`px-4 sm:px-5 py-2 rounded-xl text-white font-black inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer ${
                    confirmExtractMode === 'FINAL'
                      ? 'bg-emerald-600 hover:bg-emerald-700'
                      : 'bg-amber-600 hover:bg-amber-700'
                  }`}
                >
                  {isTriggering && <Loader2 size={14} className="animate-spin" />}
                  <span>{isTriggering ? 'Queuing...' : `Start ${confirmExtractMode}`}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}