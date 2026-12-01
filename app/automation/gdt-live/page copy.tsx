'use client';

import React, { useEffect, useState } from 'react';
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
}

interface PresetItem {
  id: string;
  site_id: string;
  preset_name: string;
  items: { report_id: string; manifest_id?: string; report_name: string; manifest_name: string }[];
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

export default function DpLiveDashboardPage() {
  const [loading, setLoading] = useState(true);
  const [workerStatus, setWorkerStatus] = useState<'online' | 'busy' | 'offline'>('offline');
  const [sites, setSites] = useState<PortalItem[]>([]);
  const [camps, setCamps] = useState<CampItem[]>([]);
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [manifests, setManifests] = useState<ManifestItem[]>([]);
  const [presets, setPresets] = useState<PresetItem[]>([]);
  const [results, setResults] = useState<LiveResultItem[]>([]);

  // Responsive layout width mode (balanced 50/50 vs wide left selector)
  const [wideSelector, setWideSelector] = useState<boolean>(false);

  // Active filters & navigation
  const [selectedSiteId, setSelectedSiteId] = useState<string>('');
  const [selectorMode, setSelectorMode] = useState<'all' | 'favorites' | 'recent' | 'presets'>('all');
  const [campFilter, setCampFilter] = useState<string>('ALL');
  const [searchText, setSearchText] = useState<string>('');
  const [expandedReports, setExpandedReports] = useState<Record<string, boolean>>({});

  // Multi-select queue (keyed by manifest.id)
  const [selectedManifestIds, setSelectedManifestIds] = useState<Record<string, boolean>>({});

  // Date & Execution options
  const [beginDate, setBeginDate] = useState<string>(getTodayDhaka());
  const [endDate, setEndDate] = useState<string>(getTodayDhaka());
  const [downloadPdf, setDownloadPdf] = useState<boolean>(false);
  const [showBrowser, setShowBrowser] = useState<boolean>(true);
  const [recordVideo, setRecordVideo] = useState<boolean>(false);

  // Preset save popup state
  const [showPresetModal, setShowPresetModal] = useState(false);
  const [presetNameInput, setPresetNameInput] = useState('');

  // Results workspace state
  const [resultsTab, setResultsTab] = useState<'live' | 'saved'>('live');
  const [resultSearchById, setResultSearchById] = useState<Record<string, string>>({});

  // Live job polling state
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [activeJobStatus, setActiveJobStatus] = useState<string>('');
  const [activeJobLogs, setActiveJobLogs] = useState<JobLog[]>([]);
  const [submittingJob, setSubmittingJob] = useState(false);

  // Drag-and-drop states
  const [dragReportId, setDragReportId] = useState<string | null>(null);
  const [dragManifest, setDragManifest] = useState<{ reportId: string; manifestId: string } | null>(
    null
  );

  // Notification banner
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Master-password protected delete state (same master password as DP Setup)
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
    setTimeout(() => setNotice(null), 5000);
  };

  const fetchDashboardData = async (jobIdOverride?: string | null) => {
    try {
      const targetJobId = jobIdOverride !== undefined ? jobIdOverride : activeJobId;
      const url = targetJobId
        ? `/api/gdt/live?jobId=${encodeURIComponent(targetJobId)}`
        : '/api/gdt/live';
      const res = await fetch(url, { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load dashboard');

      setSites(data.sites || []);
      setCamps(data.camps || []);
      setReports(data.reports || []);
      setManifests(data.manifests || []);
      setPresets(data.presets || []);
      setResults(data.results || []);
      if (data.worker?.status) setWorkerStatus(data.worker.status);

      if (!selectedSiteId && data.sites && data.sites.length > 0) {
        setSelectedSiteId(data.sites[0].id);
      }

      if (data.job) {
        setActiveJobStatus(data.job.status);
        setActiveJobLogs(Array.isArray(data.job.logs) ? data.job.logs : []);
        if (data.job.status === 'done' || data.job.status === 'error') {
          setActiveJobId(null);
          if (data.job.status === 'done') {
            showNotice('ok', 'Live report fetch completed.');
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

  const campNameById = (id: string | null) => {
    if (!id) return 'Unmapped';
    return camps.find((c) => c.id === id)?.camp_name || 'Unmapped';
  };

  const reportById = (id: string) => reports.find((r) => r.id === id);

  const portalReports = reports.filter((r) => r.site_id === selectedSiteId);
  const portalPresets = presets.filter((p) => p.site_id === selectedSiteId);

  const selectedQueue = manifests
    .filter((m) => selectedManifestIds[m.id])
    .map((m) => {
      const rep = reportById(m.report_id);
      return rep && rep.site_id === selectedSiteId ? { report: rep, manifest: m } : null;
    })
    .filter((x): x is { report: ReportItem; manifest: ManifestItem } => x !== null);

  const needsDateRange = selectedQueue.some((q) => q.report.date_mode === 'range');
  const needsAnyDate = selectedQueue.some((q) => q.report.date_mode !== 'none');

  const toggleManifestSelection = (manifestId: string) => {
    setSelectedManifestIds((prev) => ({ ...prev, [manifestId]: !prev[manifestId] }));
  };

  const selectAllInReport = (visibleManifests: ManifestItem[]) => {
    const allSelected =
      visibleManifests.length > 0 && visibleManifests.every((m) => selectedManifestIds[m.id]);
    setSelectedManifestIds((prev) => {
      const next = { ...prev };
      for (const m of visibleManifests) {
        next[m.id] = !allSelected;
      }
      return next;
    });
  };

  const clearSelection = () => setSelectedManifestIds({});

  const handleFetchSelected = async () => {
    if (workerStatus === 'offline') {
      showNotice(
        'err',
        'Local DP Automation Worker is Offline. Please run "npm run worker" on the office PC first.'
      );
      return;
    }
    if (selectedQueue.length === 0) {
      showNotice('err', 'Select at least one manifest from the left panel first.');
      return;
    }
    setSubmittingJob(true);
    try {
      setActiveJobLogs([]);
      setActiveJobStatus('pending');
      const items = selectedQueue.map(({ report, manifest }) => ({
        report_id: report.id,
        manifest_id: manifest.id,
        report_name: report.report_name,
        manifest_name: manifest.manifest_name,
        camp_id: manifest.camp_id,
        date_mode: report.date_mode,
        read_mode: report.read_mode,
      }));

      const res = await callLiveApi('fetch_reports', {
        site_id: selectedSiteId,
        items,
        begin_date: beginDate,
        end_date: needsDateRange ? endDate : beginDate,
        download_pdf: downloadPdf,
        show_browser: showBrowser,
        record_video: recordVideo,
      });

      setActiveJobId(res.job.id);
      setResultsTab('live');
      showNotice('ok', `Live fetch started for ${items.length} manifest(s).`);
    } catch (err: any) {
      showNotice('err', err.message);
    } finally {
      setSubmittingJob(false);
    }
  };

  const handleToggleFavoriteReport = async (rep: ReportItem) => {
    const nextVal = !rep.is_favorite;
    setReports((prev) =>
      prev.map((r) => (r.id === rep.id ? { ...r, is_favorite: nextVal } : r))
    );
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
    setReports((prev) =>
      prev.map((r) => (r.id === rep.id ? { ...r, read_mode: nextMode } : r))
    );
    try {
      await callLiveApi('update_report_read_mode', { report_id: rep.id, read_mode: nextMode });
      showNotice('ok', `"${rep.report_name}" read mode changed to ${nextMode.toUpperCase()}.`);
    } catch (err: any) {
      showNotice('err', err.message);
    }
  };

  const handleReportDrop = async (targetReportId: string) => {
    if (!dragReportId || dragReportId === targetReportId) return;
    const currentList = [...portalReports];
    const fromIdx = currentList.findIndex((r) => r.id === dragReportId);
    const toIdx = currentList.findIndex((r) => r.id === targetReportId);
    if (fromIdx < 0 || toIdx < 0) return;

    const [moved] = currentList.splice(fromIdx, 1);
    currentList.splice(toIdx, 0, moved);
    const orderedIds = currentList.map((r) => r.id);

    setReports((prev) => {
      const others = prev.filter((r) => r.site_id !== selectedSiteId);
      const reordered = currentList.map((r, idx) => ({ ...r, sort_order: idx + 1 }));
      return [...others, ...reordered];
    });
    setDragReportId(null);

    try {
      await callLiveApi('reorder_reports', { orderedIds });
      showNotice('ok', 'Report sequence saved globally.');
    } catch (err: any) {
      showNotice('err', err.message);
    }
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

  const handleSavePreset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!presetNameInput.trim() || selectedQueue.length === 0) return;
    try {
      const items = selectedQueue.map(({ report, manifest }) => ({
        report_id: report.id,
        manifest_id: manifest.id,
        report_name: report.report_name,
        manifest_name: manifest.manifest_name,
      }));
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
    const nextSel: Record<string, boolean> = {};
    const nextExp: Record<string, boolean> = { ...expandedReports };

    for (const item of preset.items || []) {
      const foundManifest =
        manifests.find((m) => item.manifest_id && m.id === item.manifest_id) ||
        manifests.find(
          (m) =>
            m.manifest_name === item.manifest_name &&
            reportById(m.report_id)?.report_name === item.report_name
        );
      if (foundManifest) {
        nextSel[foundManifest.id] = true;
        nextExp[foundManifest.report_id] = true;
      }
    }

    setSelectedManifestIds(nextSel);
    setExpandedReports(nextExp);
    setSelectorMode('all');
    showNotice('ok', `Preset "${preset.preset_name}" loaded (${Object.keys(nextSel).length} manifests).`);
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

  const filteredReportsWithManifests = (() => {
    const q = searchText.trim().toLowerCase();
    const list: { report: ReportItem; manifests: ManifestItem[] }[] = [];

    for (const rep of portalReports) {
      let repMans = manifests.filter((m) => m.report_id === rep.id);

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
        const matchingMans = repMans.filter((m) => m.manifest_name.toLowerCase().includes(q));
        if (!repMatch && matchingMans.length === 0) continue;
        if (!repMatch) repMans = matchingMans;
      }

      if (campFilter !== 'ALL' && repMans.length === 0) continue;

      list.push({ report: rep, manifests: repMans });
    }

    if (selectorMode === 'recent') {
      list.sort((a, b) => (b.report.usage_count || 0) - (a.report.usage_count || 0));
    }

    return list;
  })();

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

  const workerBadgeColor =
    workerStatus === 'online'
      ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
      : workerStatus === 'busy'
      ? 'bg-amber-100 text-amber-800 border-amber-300'
      : 'bg-rose-100 text-rose-800 border-rose-300';

  return (
    <div className="min-h-screen bg-slate-50 p-3 sm:p-4 md:p-5 text-slate-800">
      <div className="w-full max-w-[1680px] mx-auto space-y-4">
        {/* Top Bar */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 shadow-sm">
          <div>
            <h1 className="text-xl font-bold text-slate-900">
              DP Live Reports &amp; Distribution Status
            </h1>
            <p className="text-xs text-slate-500">
              Select single or multiple reports, drag to customize sequence, and view live HTML / Excel / PDF data
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className={`text-xs font-semibold px-3 py-1.5 rounded-full border ${workerBadgeColor}`}>
              Worker:{' '}
              {workerStatus === 'online'
                ? 'Online'
                : workerStatus === 'busy'
                ? 'Running...'
                : 'Offline'}
            </span>
            <button
              type="button"
              onClick={() => setWideSelector((prev) => !prev)}
              className="hidden lg:inline-flex items-center text-xs font-semibold px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700"
              title="Toggle between balanced 50/50 columns and wider manifest selector"
            >
              {wideSelector ? 'Layout: 50 / 50' : 'Layout: Wide Selector'}
            </button>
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
                🔓 Lock Delete Access
              </button>
            )}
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
            className={`px-4 py-2.5 rounded-lg text-sm font-medium border flex items-center justify-between gap-2 ${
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

        {/* Portal Switcher Bar */}
        <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3 shadow-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-slate-500 uppercase mr-1">Portal:</span>
            {sites.map((site) => (
              <button
                key={site.id}
                type="button"
                onClick={() => {
                  setSelectedSiteId(site.id);
                  setSelectedManifestIds({});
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
          </div>
          {selectedSiteId && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-slate-500">
                Catalog updated:{' '}
                <strong className="text-slate-700">
                  {formatDhakaTime(
                    sites.find((s) => s.id === selectedSiteId)?.last_catalog_synced_at || null
                  )}
                </strong>
              </span>
              <button
                type="button"
                onClick={() =>
                  openProtectedDelete({
                    title: `Clear All Manifests (${siteNameById(selectedSiteId)})`,
                    description:
                      'Remove all synced manifests for this portal. Master Password and typed confirmation required.',
                    confirmLabel: 'Clear Portal Manifests',
                    requireTypedDelete: true,
                    previewLines: portalReports.map(
                      (r) =>
                        `${r.report_name} (${manifests.filter((m) => m.report_id === r.id).length} manifests)`
                    ),
                    action: 'clear_site_manifests',
                    payload: { site_id: selectedSiteId },
                  })
                }
                className="px-2.5 py-1 rounded bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 font-semibold"
              >
                Clear Portal Manifests
              </button>
            </div>
          )}
        </div>

        {loading ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
            Loading DP Live Dashboard...
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {/* LEFT PANEL: Responsive Report & Manifest Selector */}
            <div
              className={`min-w-0 space-y-3 ${
                wideSelector ? 'lg:col-span-7' : 'lg:col-span-6'
              }`}
            >
              {/* Run Control Card */}
              <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-slate-900">
                    Query Parameters &amp; Execution
                  </h2>
                  <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700">
                    {selectedQueue.length} selected
                  </span>
                </div>

                {/* Smart Dates (GMT+6 YYYY-MM-DD) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      {needsDateRange ? 'Begin Date' : 'Report Date'}
                    </label>
                    <input
                      type="date"
                      value={beginDate}
                      onChange={(e) => setBeginDate(e.target.value)}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs"
                    />
                  </div>
                  {needsDateRange && (
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        End Date (Date Range)
                      </label>
                      <input
                        type="date"
                        value={endDate}
                        onChange={(e) => setEndDate(e.target.value)}
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs"
                      />
                    </div>
                  )}
                </div>

                {selectedQueue.length > 0 && !needsAnyDate && (
                  <p className="text-[11px] text-slate-500">
                    Selected report(s) do not require a portal date parameter; today&apos;s date will be used for folder naming.
                  </p>
                )}

                {/* Toggles */}
                <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs pt-1">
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

                {/* Action Buttons */}
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleFetchSelected}
                    disabled={submittingJob || Boolean(activeJobId) || selectedQueue.length === 0}
                    className="flex-1 min-w-[180px] py-2 px-3 rounded-lg bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 disabled:opacity-50"
                  >
                    {activeJobId
                      ? 'Fetching in Progress...'
                      : `Fetch Live Status (${selectedQueue.length})`}
                  </button>
                  {selectedQueue.length > 0 && (
                    <>
                      <button
                        type="button"
                        onClick={() => setShowPresetModal(true)}
                        className="py-2 px-3 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 text-xs font-semibold hover:bg-amber-100"
                      >
                        ★ Save Preset
                      </button>
                      <button
                        type="button"
                        onClick={clearSelection}
                        className="py-2 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold hover:bg-slate-100"
                      >
                        Clear
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Reports & Manifests Browser Card */}
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
                {/* Mode Tabs */}
                <div className="p-2 bg-slate-100 border-b border-slate-200 grid grid-cols-2 sm:grid-cols-4 gap-1 text-xs">
                  <button
                    type="button"
                    onClick={() => setSelectorMode('all')}
                    className={`py-1.5 rounded-lg font-semibold ${
                      selectorMode === 'all' ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-white'
                    }`}
                  >
                    All ({portalReports.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectorMode('favorites')}
                    className={`py-1.5 rounded-lg font-semibold ${
                      selectorMode === 'favorites'
                        ? 'bg-amber-500 text-white'
                        : 'text-slate-700 hover:bg-white'
                    }`}
                  >
                    ★ Favorites
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectorMode('recent')}
                    className={`py-1.5 rounded-lg font-semibold ${
                      selectorMode === 'recent'
                        ? 'bg-indigo-600 text-white'
                        : 'text-slate-700 hover:bg-white'
                    }`}
                  >
                    Recent
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectorMode('presets')}
                    className={`py-1.5 rounded-lg font-semibold ${
                      selectorMode === 'presets'
                        ? 'bg-emerald-600 text-white'
                        : 'text-slate-700 hover:bg-white'
                    }`}
                  >
                    Presets ({portalPresets.length})
                  </button>
                </div>

                {selectorMode === 'presets' ? (
                  <div className="divide-y divide-slate-100 max-h-[600px] overflow-y-auto">
                    {portalPresets.length === 0 ? (
                      <div className="p-6 text-center text-xs text-slate-500">
                        No saved presets for this portal yet. Select multiple manifests and click &ldquo;★ Save Preset&rdquo;.
                      </div>
                    ) : (
                      portalPresets.map((preset) => (
                        <div key={preset.id} className="p-3 space-y-2 hover:bg-slate-50">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <h4 className="text-sm font-bold text-slate-900 break-words">
                                {preset.preset_name}
                              </h4>
                              <p className="text-[11px] text-slate-500">
                                {preset.items?.length || 0} manifests • Used {preset.usage_count || 0} times
                              </p>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleApplyPreset(preset)}
                                className="text-xs font-semibold px-2.5 py-1 rounded bg-indigo-600 text-white hover:bg-indigo-700"
                              >
                                Load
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
                                      (i) => `${i.report_name} → ${i.manifest_name}`
                                    ),
                                    action: 'delete_preset',
                                    payload: { preset_id: preset.id },
                                  })
                                }
                                className="text-xs font-semibold px-2 py-1 rounded bg-rose-50 text-rose-700 hover:bg-rose-100"
                              >
                                Delete
                              </button>
                            </div>
                          </div>
                          <div className="flex flex-wrap gap-1">
                            {(preset.items || []).slice(0, 6).map((item, idx) => (
                              <span
                                key={idx}
                                className="text-[11px] px-2 py-0.5 rounded bg-slate-100 text-slate-700 [overflow-wrap:anywhere]"
                              >
                                {item.manifest_name}
                              </span>
                            ))}
                            {(preset.items || []).length > 6 && (
                              <span className="text-[11px] text-slate-400">
                                +{(preset.items || []).length - 6} more
                              </span>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                ) : (
                  <>
                    {/* Search & Dynamic Camp Filter */}
                    <div className="p-3 border-b border-slate-100 space-y-2">
                      <input
                        type="text"
                        value={searchText}
                        onChange={(e) => setSearchText(e.target.value)}
                        placeholder="Search report or manifest..."
                        className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-xs"
                      />
                      <div className="flex flex-wrap gap-1">
                        <button
                          type="button"
                          onClick={() => setCampFilter('ALL')}
                          className={`text-[11px] px-2 py-0.5 rounded-full font-semibold ${
                            campFilter === 'ALL'
                              ? 'bg-slate-900 text-white'
                              : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                          }`}
                        >
                          All Camps
                        </button>
                        {camps.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => setCampFilter(c.id)}
                            className={`text-[11px] px-2 py-0.5 rounded-full font-semibold ${
                              campFilter === c.id
                                ? 'bg-indigo-600 text-white'
                                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                            }`}
                          >
                            {c.camp_name}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => setCampFilter('UNMAPPED')}
                          className={`text-[11px] px-2 py-0.5 rounded-full font-semibold ${
                            campFilter === 'UNMAPPED'
                              ? 'bg-amber-600 text-white'
                              : 'bg-amber-50 text-amber-800 hover:bg-amber-100'
                          }`}
                        >
                          Unmapped
                        </button>
                      </div>
                      <p className="text-[10px] text-slate-400">
                        Tip: Drag reports or manifests up/down to save your preferred sequence globally.
                      </p>
                    </div>

                    {/* Reports & Manifests List */}
                    <div className="divide-y divide-slate-100 max-h-[620px] overflow-y-auto">
                      {filteredReportsWithManifests.length === 0 ? (
                        <div className="p-6 text-center text-xs text-slate-500">
                          No reports found. Go to DP Setup &amp; Vault to sync this portal&apos;s catalog.
                        </div>
                      ) : (
                        filteredReportsWithManifests.map(({ report, manifests: repMans }) => {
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
                              className="p-3 hover:bg-slate-50/70"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="flex items-start gap-1.5 min-w-0 flex-1">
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
                                    className="text-left min-w-0 flex-1"
                                  >
                                    <div className="flex items-start gap-1.5">
                                      <span className="text-[10px] text-slate-400 mt-0.5 shrink-0">
                                        {isOpen ? '▼' : '▶'}
                                      </span>
                                      <span className="text-xs font-bold text-slate-900 break-words leading-snug">
                                        {report.report_name}
                                      </span>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-1.5 mt-1 pl-3 text-[10px]">
                                      <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                                        {repMans.length} manifests
                                      </span>
                                      <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                                        Date: {report.date_mode}
                                      </span>
                                      {selectedCountInRep > 0 && (
                                        <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800 font-bold">
                                          {selectedCountInRep} checked
                                        </span>
                                      )}
                                      {(report.usage_count || 0) > 0 && (
                                        <span className="text-slate-400">
                                          Used {report.usage_count}x
                                        </span>
                                      )}
                                    </div>
                                  </button>
                                </div>

                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => handleToggleReadMode(report)}
                                    title="Switch between fast HTML table read and Excel export read"
                                    className={`text-[10px] font-bold px-1.5 py-0.5 rounded uppercase border ${
                                      report.read_mode === 'excel'
                                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                        : 'bg-slate-50 text-slate-600 border-slate-200'
                                    }`}
                                  >
                                    {report.read_mode}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      openProtectedDelete({
                                        title: `Delete Report: ${report.report_name}`,
                                        description:
                                          'This deletes the report and its linked manifests from the database. Master Password required.',
                                        confirmLabel: 'Delete Report',
                                        requireTypedDelete: false,
                                        previewLines: repMans.map(
                                          (m) => `${m.manifest_name} [${campNameById(m.camp_id)}]`
                                        ),
                                        action: 'delete_single_report',
                                        payload: { report_id: report.id },
                                      })
                                    }
                                    title="Delete this report (Master Password required)"
                                    className="text-[10px] px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 hover:bg-rose-100 font-semibold"
                                  >
                                    Del
                                  </button>
                                </div>
                              </div>

                              {/* Manifests inside report (Full name visible, zero truncation) */}
                              {isOpen && (
                                <div className="mt-2.5 ml-3 pl-2.5 border-l-2 border-indigo-100 space-y-1.5">
                                  {repMans.length > 1 && (
                                    <button
                                      type="button"
                                      onClick={() => selectAllInReport(repMans)}
                                      className="text-[11px] font-semibold text-indigo-600 hover:underline mb-0.5"
                                    >
                                      {repMans.every((m) => selectedManifestIds[m.id])
                                        ? 'Unselect all manifests'
                                        : `Select all (${repMans.length})`}
                                    </button>
                                  )}

                                  {repMans.length === 0 ? (
                                    <p className="text-[11px] text-slate-400 italic">
                                      No manifests available under this filter.
                                    </p>
                                  ) : (
                                    repMans.map((m) => (
                                      <div
                                        key={m.id}
                                        draggable={selectorMode === 'all'}
                                        onDragStart={(e) => {
                                          e.stopPropagation();
                                          setDragManifest({ reportId: report.id, manifestId: m.id });
                                        }}
                                        onDragOver={(e) => e.preventDefault()}
                                        onDrop={(e) => {
                                          e.stopPropagation();
                                          handleManifestDrop(report.id, m.id);
                                        }}
                                        className={`flex flex-col sm:flex-row sm:items-start justify-between gap-2 px-2.5 py-2 rounded-lg border text-xs transition ${
                                          selectedManifestIds[m.id]
                                            ? 'bg-indigo-50/80 border-indigo-300'
                                            : 'bg-white border-slate-200/80 hover:border-slate-300'
                                        }`}
                                      >
                                        <label className="flex items-start gap-2 cursor-pointer min-w-0 flex-1">
                                          <input
                                            type="checkbox"
                                            checked={Boolean(selectedManifestIds[m.id])}
                                            onChange={() => toggleManifestSelection(m.id)}
                                            className="mt-0.5 shrink-0"
                                          />
                                          <span className="font-medium text-slate-800 whitespace-normal [overflow-wrap:anywhere] leading-snug">
                                            {m.manifest_name}
                                          </span>
                                        </label>

                                        <div className="flex items-center justify-end gap-1.5 shrink-0 pl-6 sm:pl-0">
                                          <span
                                            className={`text-[10px] px-2 py-0.5 rounded font-semibold whitespace-nowrap ${
                                              m.camp_id
                                                ? 'bg-indigo-50 text-indigo-700 border border-indigo-100'
                                                : 'bg-amber-50 text-amber-700 border border-amber-100'
                                            }`}
                                          >
                                            {campNameById(m.camp_id)}
                                          </span>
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
                                                  `${report.report_name} → ${m.manifest_name} [${campNameById(m.camp_id)}]`,
                                                ],
                                                action: 'delete_single_manifest',
                                                payload: { manifest_id: m.id },
                                              })
                                            }
                                            title="Delete manifest (Master Password required)"
                                            className="text-[10px] px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 hover:bg-rose-100 font-semibold"
                                          >
                                            ✕
                                          </button>
                                        </div>
                                      </div>
                                    ))
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* RIGHT PANEL: Live Log Console & Extracted Report Data */}
            <div
              className={`min-w-0 space-y-4 ${
                wideSelector ? 'lg:col-span-5' : 'lg:col-span-6'
              }`}
            >
              {/* Live Worker Log Console */}
              {(activeJobLogs.length > 0 || activeJobStatus) && (
                <div className="bg-slate-900 text-slate-100 rounded-xl p-4 text-xs font-mono shadow-sm">
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-bold text-emerald-400">
                      Live Worker Console (Status: {activeJobStatus})
                    </span>
                    {!activeJobId && (
                      <button
                        type="button"
                        onClick={() => {
                          setActiveJobLogs([]);
                          setActiveJobStatus('');
                        }}
                        className="text-slate-400 hover:text-white"
                      >
                        Clear Log
                      </button>
                    )}
                  </div>
                  <div className="max-h-44 overflow-y-auto space-y-1">
                    {activeJobLogs.map((l, i) => (
                      <div key={i} className="[overflow-wrap:anywhere]">
                        <span className="text-slate-400">[{l.time}]</span> {l.message}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Results Header Bar */}
              <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 shadow-sm">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setResultsTab('live')}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-bold ${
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
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-bold ${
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
                    className="text-xs px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 font-semibold"
                  >
                    Refresh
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
                            (r) => `${r.report_name} → ${r.manifest_name} (${r.begin_date})`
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

              {/* Extracted Report Cards */}
              {visibleResults.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2 shadow-sm">
                  <p className="text-sm font-bold text-slate-700">
                    {resultsTab === 'live'
                      ? 'No live results fetched yet'
                      : 'No permanently saved reports yet'}
                  </p>
                  <p className="text-xs text-slate-500">
                    {resultsTab === 'live'
                      ? 'Select one or more manifests on the left panel and click "Fetch Live Status" to pull real-time numbers.'
                      : 'Click "Save" on any live result card to keep it permanently in this tab.'}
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
                        className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm"
                      >
                        {/* Card Header */}
                        <div className="p-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-start justify-between gap-3">
                          <div className="space-y-1 min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-800 text-white">
                                {siteNameById(resItem.site_id)}
                              </span>
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-indigo-100 text-indigo-800">
                                {campNameById(resItem.camp_id)}
                              </span>
                              <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-200 text-slate-700">
                                {resItem.begin_date}
                                {resItem.end_date && resItem.end_date !== resItem.begin_date
                                  ? ` → ${resItem.end_date}`
                                  : ''}
                              </span>
                            </div>
                            <h3 className="text-sm font-bold text-slate-900 break-words">
                              {resItem.report_name}
                            </h3>
                            <p className="text-xs text-indigo-700 font-medium [overflow-wrap:anywhere]">
                              {resItem.manifest_name}
                            </p>
                            <p className="text-[11px] text-slate-400">
                              Fetched: {formatDhakaTime(resItem.created_at)} • Rows:{' '}
                              {resItem.total_rows ?? resItem.rows?.length ?? 0}
                            </p>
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
                                    `${resItem.report_name} → ${resItem.manifest_name} (${resItem.begin_date})`,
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

                        {/* Status Summary Pills (for Beneficiary / Excel Reports) */}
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

                        {/* Saved PC File Paths (PDF / Excel) */}
                        {(resItem.pdf_saved_path || resItem.excel_saved_path) && (
                          <div className="px-4 py-2 bg-slate-50/70 border-b border-slate-100 text-[11px] font-mono text-slate-600 space-y-0.5">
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

                        {/* Search box for large multi-row beneficiary tables */}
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
                              className="text-xs px-2.5 py-1 border border-slate-300 rounded-lg w-full sm:w-56"
                            />
                          </div>
                        )}

                        {/* Data Table */}
                        <div className="overflow-x-auto max-h-96 overflow-y-auto">
                          {resItem.headers && resItem.headers.length > 0 ? (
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
                                      String(row[0] || '').toLowerCase() === 'total'
                                        ? 'bg-indigo-50/70 font-bold text-slate-900'
                                        : 'hover:bg-slate-50'
                                    }
                                  >
                                    {row.map((cell, ci) => (
                                      <td
                                        key={ci}
                                        className="px-3 py-2 whitespace-nowrap text-slate-800"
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
        )}
      </div>

      {/* Save Preset Interactive Modal */}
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
              <h3 className="text-sm font-bold text-slate-900">Save Multi-Manifest Query Preset</h3>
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
                Save your currently selected <strong>{selectedQueue.length}</strong> manifest(s) for 1-click loading later.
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

      {/* Master Password Protected Interactive Delete Modal */}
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
                  {deleteModalStep === 1 ? 'Step 1: Master Password Required' : 'Step 2: Final Confirmation'}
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
                    {deleteSubmitting ? 'Verifying...' : 'Verify & Continue →'}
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