'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import SportyDatePicker from '@/app/components/SportyDatePicker';
import { GdtOperationCompletePayload } from './GdtOperationCompleteModal';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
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
  portal_manifest_name: string | null;
  camp_id: string | null;
  distribution_point_id: string | null;
  manifest_type: string | null;
  is_active: boolean;
  valid_from: string | null;
  valid_to: string | null;
  source_daily_report_name: string | null;
}

interface JobLogLine {
  time: string;
  message: string;
}

interface ActiveJobState {
  id: string;
  siteName: string;
  recordStatus: 'TEST' | 'FINAL';
  forcedScope: 'AUTO' | 'DAILY' | 'SUMMARY';
  status: string;
  claimedByWorker: string | null;
  logs: JobLogLine[];
  errorMessage: string | null;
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
  const [selectedSiteId, setSelectedSiteId] = useState<string>(sites[0]?.id || '');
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
  const [catalogLoadedSiteId, setCatalogLoadedSiteId] = useState<string>('');
  const [loadingCatalog, setLoadingCatalog] = useState<boolean>(false);
  const [reports, setReports] = useState<CatalogReportItem[]>([]);
  const [manifests, setManifests] = useState<MasterManifestItem[]>([]);

  // Selection, Filters & Collapsible Group View
  const [selectedReportName, setSelectedReportName] = useState<string>('');
  const [dpFilter, setDpFilter] = useState<string>('ALL');
  const [typeFilter, setTypeFilter] = useState<string>('ALL');
  const [onlyActiveManifests, setOnlyActiveManifests] = useState<boolean>(true);
  const [searchManifest, setSearchManifest] = useState<string>('');
  const [groupViewMode, setGroupViewMode] = useState<GroupViewMode>('by_dp');
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [selectedManifestIds, setSelectedManifestIds] = useState<Record<string, boolean>>({});
  const [selectedDirectReportNames, setSelectedDirectReportNames] = useState<
    Record<string, boolean>
  >({});

  // Execution & Console State
  const [isTriggering, setIsTriggering] = useState<boolean>(false);
  const [isIngesting, setIsIngesting] = useState<boolean>(false);
  const [activeJob, setActiveJob] = useState<ActiveJobState | null>(null);
  const [inlineError, setInlineError] = useState<string>('');
  const [confirmExtractMode, setConfirmExtractMode] = useState<'TEST' | 'FINAL' | null>(null);

  const ingestedJobIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!selectedSiteId && sites.length > 0) {
      setSelectedSiteId(sites[0].id);
    }
  }, [sites, selectedSiteId]);

  const dpNameById = (id: string | null) =>
    id ? dps.find((d) => d.id === id)?.name || 'Unassigned DP' : 'Unassigned DP';

  const onlineWorkers = useMemo(
    () => workers.filter((w) => w.status === 'online' || w.status === 'busy'),
    [workers]
  );

  const loadPortalCatalog = async (siteIdToLoad?: string) => {
    const sid = siteIdToLoad || selectedSiteId;
    if (!sid) return;
    setLoadingCatalog(true);
    setInlineError('');
    try {
      const res = await fetch(
        `/api/automation/gdt-v2/records?mode=live_catalog&siteId=${encodeURIComponent(sid)}`,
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
      setCatalogLoadedSiteId(sid);
      setSelectedManifestIds({});
      setSelectedDirectReportNames({});
      setCollapsedGroups({});

      const firstDaily =
        loadedReports.find((r) => classifyReportCategory(r) === activeCategory) ||
        loadedReports[0];
      setSelectedReportName(firstDaily?.report_name || '');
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
    const match = reports.find((r) => classifyReportCategory(r) === cat);
    if (match) setSelectedReportName(match.report_name);
  };

  const categoryReports = useMemo(() => {
    const exact = reports.filter((r) => classifyReportCategory(r) === activeCategory);
    return exact.length > 0 ? exact : reports;
  }, [reports, activeCategory]);

  const availableManifestTypes = useMemo(() => {
    const set = new Set<string>();
    for (const m of manifests) {
      const t = (m.manifest_type || '').trim();
      if (t) set.add(t);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [manifests]);

  const filteredManifests = useMemo(() => {
    const q = searchManifest.trim().toLowerCase();
    return manifests.filter((m) => {
      if (onlyActiveManifests && !m.is_active) return false;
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
        dpNameById(m.distribution_point_id).toLowerCase().includes(q)
      );
    });
  }, [manifests, onlyActiveManifests, dpFilter, typeFilter, searchManifest, dps]);

  // Collapsible Groups (By DP or By Manifest Type)
  const manifestGroups = useMemo(() => {
    if (groupViewMode === 'flat') return [];
    const byKey = new Map<string, { key: string; label: string; items: MasterManifestItem[] }>();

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

    // by_type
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

  const selectedManifestList = useMemo(
    () => manifests.filter((m) => selectedManifestIds[m.id]),
    [manifests, selectedManifestIds]
  );

  const selectedDirectReportsList = useMemo(
    () => reports.filter((r) => selectedDirectReportNames[r.report_name]),
    [reports, selectedDirectReportNames]
  );

  const queuedItemsCount =
    activeCategory === 'direct_summary'
      ? selectedDirectReportsList.length
      : selectedManifestList.length;

  const allVisibleManifestsChecked =
    filteredManifests.length > 0 &&
    filteredManifests.every((m) => selectedManifestIds[m.id]);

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

  const toggleGroupCheckboxes = (items: MasterManifestItem[]) => {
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

  // Poll active worker job & auto-ingest when done -> show Completion Popup!
  useEffect(() => {
    if (!activeJob) return;
    if (activeJob.status === 'done' || activeJob.status === 'error') return;

    const timer = setInterval(async () => {
      try {
        const res = await fetch(
          `/api/automation/gdt-v2/live-extract?jobId=${encodeURIComponent(activeJob.id)}`,
          {
            headers: buildAuthHeaders(),
            cache: 'no-store',
          }
        );
        if (!res.ok) return;
        const data = await res.json();
        const job = data.job;
        if (!job) return;

        setActiveJob((prev) =>
          prev && prev.id === job.id
            ? {
                ...prev,
                status: job.status,
                claimedByWorker: job.claimed_by_worker || prev.claimedByWorker,
                logs: Array.isArray(job.logs) ? job.logs : prev.logs,
                errorMessage: job.error_message || null,
              }
            : prev
        );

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
                  record_status: activeJob.recordStatus,
                  forced_scope: activeJob.forcedScope,
                },
              }),
            });
            const ingData = await ingRes.json();
            if (!ingRes.ok) {
              throw new Error(ingData.error || 'Ingestion into GDT V2 store failed.');
            }

            await onCountsChanged();

            const savedDaily = Number(ingData.saved_daily_count || 0);
            const savedSummary = Number(ingData.saved_summary_count || 0);
            const warningsList: string[] = Array.isArray(ingData.warnings) ? ingData.warnings : [];
            const highlightsList: string[] = Array.isArray(ingData.highlights)
              ? ingData.highlights
              : [];

            onOperationComplete({
              status: warningsList.length > 0 ? 'warning' : 'success',
              title: `Live Extraction Completed (${activeJob.recordStatus})!`,
              subtitle: `Worker finished scanning ${activeJob.siteName} and automatically routed results through your Visual Cube strategies.`,
              workerOrSource: `PC: ${job.claimed_by_worker || 'Office Worker'} • ${activeJob.siteName}`,
              stats: [
                {
                  label: 'Raw Reports',
                  value: Number(ingData.raw_results_count || 0),
                  tone: 'slate',
                },
                { label: 'Daily Saved', value: savedDaily, tone: 'emerald' },
                { label: 'Summary Saved', value: savedSummary, tone: 'indigo' },
                {
                  label: 'Warnings',
                  value: warningsList.length,
                  tone: warningsList.length > 0 ? 'amber' : 'cyan',
                },
              ],
              highlights: highlightsList,
              warnings: warningsList,
              primaryActionLabel:
                savedSummary > 0 && savedDaily === 0
                  ? 'View Summary Saved Store'
                  : 'View Daily Saved Store',
              onPrimaryAction: () =>
                onNavigateTab(savedSummary > 0 && savedDaily === 0 ? 'summary' : 'daily'),
            });
          } catch (ingErr: any) {
            onOperationComplete({
              status: 'error',
              title: 'Extraction Finished, But Parsing Failed',
              subtitle: ingErr?.message || 'Could not ingest extracted results into GDT V2 store.',
              workerOrSource: `PC: ${job.claimed_by_worker || 'Office Worker'}`,
            });
          } finally {
            setIsIngesting(false);
          }
        } else if (job.status === 'error' && !ingestedJobIdsRef.current.has(job.id)) {
          ingestedJobIdsRef.current.add(job.id);
          onOperationComplete({
            status: 'error',
            title: `Live Extraction Failed (${activeJob.siteName})`,
            subtitle:
              job.error_message || 'Worker encountered an error while fetching GDT reports.',
            workerOrSource: `PC: ${job.claimed_by_worker || 'Office Worker'}`,
          });
        }
      } catch {
        // retry on next tick
      }
    }, 2500);

    return () => clearInterval(timer);
  }, [activeJob, onCountsChanged, onOperationComplete, onNavigateTab]);

  const handleConfirmStartExtract = async () => {
    if (!confirmExtractMode) return;
    const modeStatus = confirmExtractMode;

    if (!selectedSiteId) {
      setInlineError('Please select a portal first.');
      setConfirmExtractMode(null);
      return;
    }

    if (onlineWorkers.length === 0) {
      setInlineError(
        'No Online Daily Helper worker PC detected. Start Daily Helper on an office PC or use Bulk File Uploader.'
      );
      setConfirmExtractMode(null);
      return;
    }

    const itemsPayload: any[] = [];
    if (activeCategory === 'direct_summary') {
      for (const rep of selectedDirectReportsList) {
        itemsPayload.push({
          report_id: rep.id,
          report_name: rep.report_name,
          manifest_name: 'Summary Report (Direct)',
          date_mode: rep.date_mode || (dateMode === 'range' ? 'range' : 'single'),
          read_mode: rep.read_mode || 'html',
          is_summary: true,
        });
      }
    } else {
      for (const m of selectedManifestList) {
        const repName =
          activeCategory === 'daily_reporting' && m.source_daily_report_name
            ? m.source_daily_report_name
            : selectedReportName;
        if (!repName) continue;
        const repObj = reports.find((r) => r.report_name === repName);
        itemsPayload.push({
          report_id: repObj?.id,
          report_name: repName,
          manifest_name: (m.portal_manifest_name || m.title).trim(),
          camp_id: m.camp_id || null,
          date_mode: repObj?.date_mode || (dateMode === 'range' ? 'range' : 'single'),
          read_mode: repObj?.read_mode || 'html',
          is_summary: false,
        });
      }
    }

    if (itemsPayload.length === 0) {
      setInlineError(
        'Select at least one manifest/report (and choose a Report Template from the dropdown).'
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
            site_id: selectedSiteId,
            begin_date: beginDate || todayGmt6,
            end_date: dateMode === 'range' ? endDate || beginDate : null,
            target_worker_id: targetWorkerId,
            record_status: modeStatus,
            download_pdf: downloadPdf,
            download_word: downloadWord,
            download_excel: downloadExcel,
            include_status_hint: includeStatusHint,
            show_browser: showBrowser,
            items: itemsPayload,
          },
        }),
      });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to start extraction job.');

      const siteObj = sites.find((s) => s.id === selectedSiteId);
      setConfirmExtractMode(null);
      setActiveJob({
        id: data.job.id,
        siteName: siteObj?.site_name || 'GDT Portal',
        recordStatus: modeStatus,
        forcedScope,
        status: data.job.status || 'pending',
        claimedByWorker: null,
        logs: Array.isArray(data.job.logs) ? data.job.logs : [],
        errorMessage: null,
      });
    } catch (err: any) {
      setInlineError(err?.message || 'Could not queue extraction.');
      setConfirmExtractMode(null);
    } finally {
      setIsTriggering(false);
    }
  };

  const renderManifestRow = (m: MasterManifestItem) => {
    const checked = Boolean(selectedManifestIds[m.id]);
    const effReport =
      activeCategory === 'daily_reporting' && m.source_daily_report_name
        ? m.source_daily_report_name
        : selectedReportName || '(Select fallback report above)';

    return (
      <label
        key={m.id}
        className={`px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs cursor-pointer transition ${
          checked ? 'bg-emerald-50/75' : 'hover:bg-slate-50'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <input
            type="checkbox"
            checked={checked}
            onChange={() =>
              setSelectedManifestIds((prev) => ({
                ...prev,
                [m.id]: !prev[m.id],
              }))
            }
            className="w-4 h-4 accent-emerald-600 shrink-0"
          />
          <div className="min-w-0">
            <div className="font-bold text-slate-900 truncate">
              {m.portal_manifest_name || m.title}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[10.5px] text-slate-500">
              <span className="font-bold text-indigo-700">
                {dpNameById(m.distribution_point_id)}
              </span>
              {m.manifest_type ? (
                <span className="px-1.5 py-0.2 rounded bg-sky-50 text-sky-800 border border-sky-200 font-bold">
                  {m.manifest_type}
                </span>
              ) : (
                <span className="px-1.5 py-0.2 rounded bg-rose-50 text-rose-700 border border-rose-200 font-bold">
                  No Type
                </span>
              )}
              <span>• Report: {effReport}</span>
            </div>
          </div>
        </div>

        <span
          className={`text-[9.5px] font-black px-2 py-0.5 rounded-full uppercase shrink-0 ${
            m.is_active ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'
          }`}
        >
          {m.is_active ? 'Active' : 'Inactive'}
        </span>
      </label>
    );
  };

  const isJobRunning =
    Boolean(activeJob) && activeJob!.status !== 'done' && activeJob!.status !== 'error';

  return (
    <div className="space-y-4">
      {/* 1. SETUP CARD (SPACIOUS FULL-VISIBLE DATE PICKERS) */}
      <div className="relative z-20 bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm space-y-4">
        {/* Category Selector Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
          {CATEGORY_CARDS.map((cat) => {
            const active = activeCategory === cat.key;
            return (
              <button
                key={cat.key}
                type="button"
                onClick={() => handleSwitchCategory(cat.key)}
                className={`p-3 rounded-xl border-2 text-left transition cursor-pointer ${
                  active
                    ? cat.activeCls
                    : 'bg-slate-50/70 border-slate-200 text-slate-800 hover:bg-white hover:border-slate-300'
                }`}
              >
                <div className="text-xs font-black">{cat.label}</div>
                <div className={`text-[10.5px] mt-0.5 ${active ? 'text-white/85' : 'text-slate-500'}`}>
                  {cat.hint}
                </div>
              </button>
            );
          })}
        </div>

        {/* Row 1: Portal + Target Worker + Load Catalog */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end pt-2 border-t border-slate-100">
          <div className="md:col-span-4">
            <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
              GDT Portal *
            </label>
            <select
              value={selectedSiteId}
              onChange={(e) => {
                setSelectedSiteId(e.target.value);
                setCatalogLoadedSiteId('');
                setReports([]);
                setManifests([]);
                setSelectedManifestIds({});
                setSelectedDirectReportNames({});
              }}
              className="w-full px-3.5 py-2.5 rounded-2xl border-2 border-indigo-300 bg-indigo-50/30 font-black text-xs text-slate-900 cursor-pointer h-[46px]"
            >
              {sites.length === 0 && <option value="">No Portals Configured</option>}
              {sites.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.site_name} ({s.site_code})
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-5">
            <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
              Target Worker PC ({onlineWorkers.length} Online)
            </label>
            <select
              value={targetWorkerId}
              onChange={(e) => setTargetWorkerId(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-2xl border-2 border-slate-200 bg-white font-bold text-xs text-slate-900 cursor-pointer h-[46px]"
            >
              <option value="AUTO">Auto (Any Free Online PC)</option>
              {workers.map((w) => (
                <option key={w.worker_id} value={w.worker_id}>
                  {w.worker_name} ({String(w.status || 'offline').toUpperCase()})
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3">
            <button
              type="button"
              onClick={() => loadPortalCatalog()}
              disabled={loadingCatalog || !selectedSiteId}
              className="w-full py-2.5 px-4 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white font-black text-xs shadow-sm flex items-center justify-center gap-1.5 h-[46px] disabled:opacity-45 cursor-pointer"
            >
              {loadingCatalog ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <RefreshCw size={14} />
              )}
              <span>{catalogLoadedSiteId === selectedSiteId ? 'Reload List' : 'Load Catalog'}</span>
            </button>
          </div>
        </div>

        {/* Row 2: Wide Spacious Date Pickers (100% Full Date Visible) + Quick Shortcuts */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className={dateMode === 'range' ? 'md:col-span-4' : 'md:col-span-5'}>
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
            <div className="md:col-span-4">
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

          <div
            className={`${
              dateMode === 'range' ? 'md:col-span-4' : 'md:col-span-7'
            } flex flex-wrap items-center gap-1.5 pb-1`}
          >
            <button
              type="button"
              onClick={() => {
                setDateMode('single');
                setBeginDate(todayGmt6);
                setEndDate(todayGmt6);
              }}
              className="px-3 py-2 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200 font-extrabold text-xs hover:bg-emerald-100 cursor-pointer"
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
              className="px-3 py-2 rounded-xl bg-indigo-50 text-indigo-800 border border-indigo-200 font-extrabold text-xs hover:bg-indigo-100 cursor-pointer"
            >
              Yesterday
            </button>
            <button
              type="button"
              onClick={() => setDateMode((m) => (m === 'single' ? 'range' : 'single'))}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 text-slate-700 border border-slate-200 font-extrabold text-xs hover:bg-slate-200 cursor-pointer"
            >
              <Calendar size={12} />
              <span>{dateMode === 'single' ? 'Switch to Date Range' : 'Switch to Single Day'}</span>
            </button>
          </div>
        </div>

        {/* Options Row (Distribution Progress + Downloads) */}
        <div className="flex flex-wrap items-center justify-end gap-4 pt-2 border-t border-slate-100 text-xs font-bold text-slate-600">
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

      {inlineError && (
        <div className="px-4 py-3 rounded-xl bg-rose-50 border border-rose-300 text-rose-900 text-xs font-bold flex items-center justify-between">
          <span>⚠️ {inlineError}</span>
          <button
            type="button"
            onClick={() => setInlineError('')}
            className="font-black cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* 2. LIVE WORKER CONSOLE */}
      {activeJob && (
        <div className="bg-slate-950 text-slate-100 rounded-2xl border border-slate-800 p-4 shadow-lg space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2 font-mono font-bold">
              <Terminal size={15} className="text-emerald-400" />
              <span
                className={
                  activeJob.status === 'error'
                    ? 'text-rose-400'
                    : activeJob.status === 'done'
                    ? 'text-emerald-400'
                    : 'text-cyan-300'
                }
              >
                Live Worker Console ({activeJob.siteName} • Mode: {activeJob.recordStatus}
                {activeJob.claimedByWorker ? ` • PC: ${activeJob.claimedByWorker}` : ''})
              </span>
              {(isJobRunning || isIngesting) && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 text-[10px]">
                  <Loader2 size={11} className="animate-spin" />
                  <span>{isIngesting ? 'Parsing & Saving to V2...' : activeJob.status}</span>
                </span>
              )}
              {activeJob.status === 'done' && !isIngesting && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px]">
                  <CheckCircle2 size={11} /> Completed
                </span>
              )}
            </div>

            {!isJobRunning && !isIngesting && (
              <button
                type="button"
                onClick={() => setActiveJob(null)}
                className="text-xs text-slate-400 hover:text-white font-bold cursor-pointer"
              >
                Clear Console
              </button>
            )}
          </div>

          <div className="max-h-52 overflow-y-auto space-y-1 font-mono text-[11.5px] text-slate-200 custom-scrollbar">
            {activeJob.logs.map((l, idx) => (
              <div key={idx} className="[overflow-wrap:anywhere]">
                <span className="text-slate-500">[{l.time}]</span> {l.message}
              </div>
            ))}
            {activeJob.errorMessage && (
              <div className="text-rose-400 font-bold">ERROR: {activeJob.errorMessage}</div>
            )}
          </div>
        </div>
      )}

      {/* 3. MANIFEST / REPORT QUEUE PICKER (LAZY LOADED + DP/TYPE COLLAPSIBLE FOLDING) */}
      {catalogLoadedSiteId !== selectedSiteId ? (
        <div className="bg-white rounded-2xl border-2 border-dashed border-slate-300 p-10 text-center space-y-3 shadow-sm">
          <p className="text-3xl">🚀</p>
          <h3 className="text-sm font-black text-slate-900">
            Select Portal &amp; Click &ldquo;Load Catalog&rdquo; to Pick Manifests
          </h3>
          <p className="text-xs text-slate-500 max-w-lg mx-auto">
            Nothing is pre-loaded on startup to keep GDT V2 fast. Load the portal catalog only when
            you are ready to run a <strong>TEST</strong> or <strong>FINAL</strong> live extraction.
          </p>
          <button
            type="button"
            disabled={loadingCatalog || !selectedSiteId}
            onClick={() => loadPortalCatalog()}
            className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black shadow-sm disabled:opacity-45 cursor-pointer"
          >
            {loadingCatalog ? 'Loading Catalog...' : 'Load Portal Reports & Manifests'}
          </button>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          {/* Action Header with Separate TEST Extract vs FINAL Extract Buttons */}
          <div className="p-4 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-black uppercase tracking-wider text-cyan-300">
                Queued: {queuedItemsCount} Item(s)
              </span>
              {activeCategory !== 'direct_summary' && (
                <select
                  value={selectedReportName}
                  onChange={(e) => setSelectedReportName(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg bg-white text-slate-900 text-xs font-bold max-w-[320px] cursor-pointer"
                  title="Default GDT Report Template (used when manifest has no linked daily report)"
                >
                  <option value="">-- Fallback GDT Report Template --</option>
                  {categoryReports.map((r) => (
                    <option key={r.id} value={r.report_name}>
                      {r.report_name}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={queuedItemsCount === 0 || isTriggering || isJobRunning || isIngesting}
                onClick={() => setConfirmExtractMode('TEST')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black shadow-sm disabled:opacity-40 cursor-pointer"
              >
                <Play size={13} />
                <span>Run TEST Extract ({queuedItemsCount})</span>
              </button>
              <button
                type="button"
                disabled={queuedItemsCount === 0 || isTriggering || isJobRunning || isIngesting}
                onClick={() => setConfirmExtractMode('FINAL')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black shadow-sm disabled:opacity-40 cursor-pointer"
              >
                <ShieldCheck size={14} />
                <span>Run FINAL Extract ({queuedItemsCount})</span>
              </button>
            </div>
          </div>

          {activeCategory === 'direct_summary' ? (
            <div className="p-4 space-y-2">
              <p className="text-xs font-bold text-slate-500">
                Select one or more Direct Summary Reports (no manifest dropdown required):
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {reports.map((rep) => {
                  const checked = Boolean(selectedDirectReportNames[rep.report_name]);
                  return (
                    <label
                      key={rep.id}
                      className={`p-3 rounded-xl border-2 flex items-center gap-2.5 text-xs font-bold cursor-pointer transition ${
                        checked
                          ? 'bg-amber-50 border-amber-500 text-slate-900'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSelectedDirectReportNames((prev) => ({
                            ...prev,
                            [rep.report_name]: !prev[rep.report_name],
                          }))
                        }
                        className="w-4 h-4 accent-amber-600"
                      />
                      <div className="min-w-0">
                        <div className="truncate">{rep.report_name}</div>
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
              {/* Grouping Tabs (By DP / By Manifest Type / Flat) + Filters */}
              <div className="p-3 bg-slate-50 border-b border-slate-200 space-y-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex rounded-xl bg-white p-1 border border-slate-200 shadow-2xs">
                    <button
                      type="button"
                      onClick={() => {
                        setGroupViewMode('by_dp');
                        setCollapsedGroups({});
                      }}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-extrabold text-[11px] transition cursor-pointer ${
                        groupViewMode === 'by_dp'
                          ? 'bg-indigo-600 text-white'
                          : 'text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      <FolderTree size={12} />
                      <span>By DP (Collapsible)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setGroupViewMode('by_type');
                        setCollapsedGroups({});
                      }}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-extrabold text-[11px] transition cursor-pointer ${
                        groupViewMode === 'by_type'
                          ? 'bg-emerald-600 text-white'
                          : 'text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      <Layers size={12} />
                      <span>By Manifest Type (Collapsible)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setGroupViewMode('flat')}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-extrabold text-[11px] transition cursor-pointer ${
                        groupViewMode === 'flat'
                          ? 'bg-slate-900 text-white'
                          : 'text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      <List size={12} />
                      <span>Flat List</span>
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {groupViewMode !== 'flat' && manifestGroups.length > 0 && (
                      <button
                        type="button"
                        onClick={handleToggleCollapseAll}
                        className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 font-bold text-[11px] text-slate-700 hover:bg-slate-100 cursor-pointer"
                      >
                        {allGroupsCollapsed ? 'Expand All' : 'Collapse All'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={toggleAllVisibleManifests}
                      className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 font-bold text-[11px] text-slate-800 hover:bg-indigo-50 cursor-pointer"
                    >
                      {allVisibleManifestsChecked
                        ? `Unselect Visible (${filteredManifests.length})`
                        : `Select Visible (${filteredManifests.length})`}
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={dpFilter}
                      onChange={(e) => setDpFilter(e.target.value)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-bold cursor-pointer"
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
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-bold cursor-pointer"
                    >
                      <option value="ALL">All Manifest Types</option>
                      {availableManifestTypes.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                      <option value="UNASSIGNED">Uncategorized Only</option>
                    </select>

                    <label className="inline-flex items-center gap-1.5 font-bold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={onlyActiveManifests}
                        onChange={(e) => setOnlyActiveManifests(e.target.checked)}
                        className="accent-emerald-600"
                      />
                      <span>Active Only</span>
                    </label>
                  </div>

                  <div className="relative">
                    <Search
                      size={13}
                      className="text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    />
                    <input
                      type="text"
                      value={searchManifest}
                      onChange={(e) => setSearchManifest(e.target.value)}
                      placeholder="Filter manifest name, camp, type..."
                      className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 bg-white font-bold w-64"
                    />
                  </div>
                </div>
              </div>

              {filteredManifests.length === 0 ? (
                <div className="p-10 text-center text-xs font-bold text-slate-500">
                  No manifests found for this portal/filter. Uncheck &ldquo;Active Only&rdquo; to
                  see archived manifests.
                </div>
              ) : groupViewMode === 'flat' ? (
                <div className="divide-y divide-slate-100 max-h-[520px] overflow-y-auto custom-scrollbar">
                  {filteredManifests.map(renderManifestRow)}
                </div>
              ) : (
                <div className="p-3 space-y-2.5 max-h-[560px] overflow-y-auto custom-scrollbar bg-slate-50/40">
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
                        <div className="px-3.5 py-2.5 bg-slate-100/90 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                          <button
                            type="button"
                            onClick={() =>
                              setCollapsedGroups((prev) => ({
                                ...prev,
                                [grp.key]: !prev[grp.key],
                              }))
                            }
                            className="flex items-center gap-2 font-black text-slate-900 text-left flex-1 min-w-0 cursor-pointer"
                          >
                            {isCollapsed ? (
                              <ChevronRight size={15} className="text-slate-500 shrink-0" />
                            ) : (
                              <ChevronDown size={15} className="text-indigo-600 shrink-0" />
                            )}
                            <span className="truncate">{grp.label}</span>
                            <span className="text-[10.5px] font-bold px-2 py-0.5 rounded-full bg-white border border-slate-300 text-slate-700 shrink-0">
                              {grp.items.length} manifest{grp.items.length === 1 ? '' : 's'}
                            </span>
                            {checkedInGroup > 0 && (
                              <span className="text-[10.5px] font-black px-2 py-0.5 rounded-full bg-emerald-600 text-white shrink-0">
                                {checkedInGroup} selected
                              </span>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => toggleGroupCheckboxes(grp.items)}
                            className="px-2.5 py-1 rounded-lg bg-white border border-slate-300 text-[11px] font-extrabold text-slate-700 hover:bg-emerald-50 hover:border-emerald-300 cursor-pointer"
                          >
                            {allInGroupChecked
                              ? 'Uncheck Group'
                              : `Check Group (${grp.items.length})`}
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
          className="fixed inset-0 z-[130] flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-4"
          onClick={() => !isTriggering && setConfirmExtractMode(null)}
        >
          <div
            className="bg-white w-full max-w-md rounded-2xl shadow-2xl border border-indigo-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className={`px-5 py-4 text-white flex items-center justify-between ${
                confirmExtractMode === 'FINAL'
                  ? 'bg-gradient-to-r from-slate-950 via-emerald-950 to-teal-950'
                  : 'bg-gradient-to-r from-slate-950 via-amber-950 to-orange-950'
              }`}
            >
              <span className="font-black text-sm inline-flex items-center gap-1.5">
                {confirmExtractMode === 'FINAL' ? (
                  <ShieldCheck size={16} className="text-emerald-300" />
                ) : (
                  <AlertTriangle size={16} className="text-amber-300" />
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
            <div className="p-5 space-y-3 text-xs text-slate-700">
              <p className="leading-relaxed">
                Start live worker extraction for <strong>{queuedItemsCount}</strong> item(s) on{' '}
                <strong>
                  {beginDate}
                  {dateMode === 'range' && endDate !== beginDate ? ` → ${endDate}` : ''}
                </strong>
                ?
              </p>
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
                  className={`px-5 py-2 rounded-xl text-white font-black inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer ${
                    confirmExtractMode === 'FINAL'
                      ? 'bg-emerald-600 hover:bg-emerald-700'
                      : 'bg-amber-600 hover:bg-amber-700'
                  }`}
                >
                  {isTriggering && <Loader2 size={14} className="animate-spin" />}
                  <span>{isTriggering ? 'Queuing...' : `Start ${confirmExtractMode} Extract`}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}