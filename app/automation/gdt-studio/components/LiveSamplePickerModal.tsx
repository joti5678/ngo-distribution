'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import SportyDatePicker from '@/app/components/SportyDatePicker';
import {
  Calendar,
  CheckCircle2,
  Cloud,
  Database,
  Loader2,
  Play,
  RefreshCw,
  Search,
  Server,
  Terminal,
  X,
} from 'lucide-react';

export interface StudioSiteLite {
  id: string;
  site_name: string;
  site_code: string;
}

export interface StudioCatalogReportLite {
  id: string;
  site_id: string;
  report_name: string;
  date_mode: string;
  read_mode: string;
}

export interface StudioWorkerLite {
  worker_id: string;
  worker_name: string;
  status: string;
  last_heartbeat: string | null;
}

export interface StudioManifestLite {
  id: string;
  title: string;
  portal_site_id?: string | null;
  portal_manifest_name?: string | null;
  manifest_type?: string | null;
  is_active?: boolean;
  status?: string | null;
  status_override?: string | null;
  valid_from?: string | null;
  valid_to?: string | null;
  source_daily_report_name?: string | null;
}

export interface LoadedLiveGridSample {
  label: string;
  reportName: string;
  manifestName: string;
  grid: string[][];
}

interface SavedScanSampleItem {
  id: string;
  source: 'LIVE_SCAN' | 'DAILY_STORE' | 'SUMMARY_STORE';
  site_id: string | null;
  site_name: string;
  report_name: string;
  manifest_name: string;
  date_label: string;
  headers_preview: string[];
  row_count: number;
  updated_at: string;
  grid: string[][];
}

interface LiveSamplePickerModalProps {
  open: boolean;
  initialMode: 'saved' | 'live';
  todayGmt6: string;
  sites: StudioSiteLite[];
  catalogReports: StudioCatalogReportLite[];
  manifests: StudioManifestLite[];
  workers: StudioWorkerLite[];
  onClose: () => void;
  onSampleLoaded: (sample: LoadedLiveGridSample) => void;
}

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

function isManifestActiveForWindow(
  m: StudioManifestLite,
  dateMode: 'single' | 'range',
  beginDate: string,
  endDate: string
): boolean {
  if (m.status_override === 'force_active') return true;
  if (m.status_override === 'force_inactive') return false;
  if (String(m.status || '').trim().toLowerCase() === 'hold') return false;

  const vf = m.valid_from ? String(m.valid_from).split('T')[0] : null;
  const vt = m.valid_to ? String(m.valid_to).split('T')[0] : null;
  if (!vf && !vt) return m.is_active !== false;

  const rawStart = (beginDate || '').split('T')[0];
  const rawEnd = dateMode === 'range' ? (endDate || beginDate || '').split('T')[0] : rawStart;
  if (!rawStart) return m.is_active !== false;

  const s = rawStart <= rawEnd ? rawStart : rawEnd;
  const e = rawStart <= rawEnd ? rawEnd : rawStart;

  if (vf && vt) return vf <= e && vt >= s;
  if (vt) return vt >= s;
  if (vf) return vf <= e;
  return m.is_active !== false;
}

const SOURCE_BADGE: Record<SavedScanSampleItem['source'], { label: string; cls: string }> = {
  LIVE_SCAN: {
    label: 'Live Scan',
    cls: 'bg-cyan-100 text-cyan-900 border-cyan-200',
  },
  DAILY_STORE: {
    label: 'V2 Daily Store',
    cls: 'bg-emerald-100 text-emerald-900 border-emerald-200',
  },
  SUMMARY_STORE: {
    label: 'V2 Summary Store',
    cls: 'bg-indigo-100 text-indigo-900 border-indigo-200',
  },
};

export default function LiveSamplePickerModal({
  open,
  initialMode,
  todayGmt6,
  sites,
  catalogReports,
  manifests,
  workers,
  onClose,
  onSampleLoaded,
}: LiveSamplePickerModalProps) {
  const [mode, setMode] = useState<'saved' | 'live'>(initialMode);

  // Tab 1: Saved Scans Browser
  const [savedSiteFilter, setSavedSiteFilter] = useState<string>('ALL');
  const [savedSearch, setSavedSearch] = useState<string>('');
  const [loadingSaved, setLoadingSaved] = useState<boolean>(false);
  const [savedSamples, setSavedSamples] = useState<SavedScanSampleItem[]>([]);
  const [savedError, setSavedError] = useState<string>('');

  // Tab 2: On-Demand Live Fetch
  const [liveSiteId, setLiveSiteId] = useState<string>(sites[0]?.id || '');
  const [liveDateMode, setLiveDateMode] = useState<'single' | 'range'>('single');
  const [liveBeginDate, setLiveBeginDate] = useState<string>(todayGmt6);
  const [liveEndDate, setLiveEndDate] = useState<string>(todayGmt6);
  const [liveOnlyActive, setLiveOnlyActive] = useState<boolean>(true);
  const [liveManifestSearch, setLiveManifestSearch] = useState<string>('');
  const [liveManifestId, setLiveManifestId] = useState<string>('');
  const [liveReportName, setLiveReportName] = useState<string>('');
  const [liveWorkerId, setLiveWorkerId] = useState<string>('AUTO');
  const [liveShowBrowser, setLiveShowBrowser] = useState<boolean>(false);

  const [triggeringLive, setTriggeringLive] = useState<boolean>(false);
  const [liveJob, setLiveJob] = useState<{
    id: string;
    status: string;
    claimedBy: string | null;
    logs: { time: string; message: string }[];
    error: string | null;
  } | null>(null);
  const [liveError, setLiveError] = useState<string>('');

  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (open) {
      setMode(initialMode);
      setLiveError('');
      setSavedError('');
      if (!liveSiteId && sites.length > 0) setLiveSiteId(sites[0].id);
      if (!liveBeginDate && todayGmt6) {
        setLiveBeginDate(todayGmt6);
        setLiveEndDate(todayGmt6);
      }
    } else if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, [open, initialMode, sites, liveSiteId, liveBeginDate, todayGmt6]);

  useEffect(() => {
    return () => {
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
    };
  }, []);

  const loadSavedSamples = useCallback(async () => {
    setLoadingSaved(true);
    setSavedError('');
    try {
      const params = new URLSearchParams({
        mode: 'studio_samples',
        siteId: savedSiteFilter,
      });
      if (savedSearch.trim()) params.set('search', savedSearch.trim());

      const res = await fetch(`/api/automation/gdt-v2/live-extract?${params.toString()}`, {
        headers: buildAuthHeaders(),
        cache: 'no-store',
      });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load saved scans.');
      setSavedSamples(data.samples || []);
    } catch (err: any) {
      setSavedError(err?.message || 'Could not load saved server scans.');
    } finally {
      setLoadingSaved(false);
    }
  }, [savedSiteFilter, savedSearch]);

  useEffect(() => {
    if (open && mode === 'saved') {
      loadSavedSamples();
    }
  }, [open, mode, loadSavedSamples]);

  const onlineWorkers = useMemo(
    () => workers.filter((w) => w.status === 'online' || w.status === 'busy'),
    [workers]
  );

  const siteReports = useMemo(
    () => catalogReports.filter((r) => r.site_id === liveSiteId),
    [catalogReports, liveSiteId]
  );

  const siteManifests = useMemo(() => {
    const q = liveManifestSearch.trim().toLowerCase();
    return manifests.filter((m) => {
      if (m.portal_site_id !== liveSiteId) return false;
      if (
        liveOnlyActive &&
        !isManifestActiveForWindow(m, liveDateMode, liveBeginDate, liveEndDate)
      ) {
        return false;
      }
      if (!q) return true;
      return (
        String(m.portal_manifest_name || m.title || '').toLowerCase().includes(q) ||
        String(m.manifest_type || '').toLowerCase().includes(q)
      );
    });
  }, [
    manifests,
    liveSiteId,
    liveOnlyActive,
    liveDateMode,
    liveBeginDate,
    liveEndDate,
    liveManifestSearch,
  ]);

  useEffect(() => {
    if (siteReports.length > 0 && !siteReports.some((r) => r.report_name === liveReportName)) {
      const def =
        siteReports.find((r) => r.report_name.toLowerCase().includes('daily')) || siteReports[0];
      setLiveReportName(def.report_name);
    }
  }, [siteReports, liveReportName]);

  const handleSelectLiveManifest = (nextId: string) => {
    setLiveManifestId(nextId);
    if (nextId && nextId !== '__DIRECT__') {
      const found = manifests.find((m) => m.id === nextId);
      if (
        found?.source_daily_report_name &&
        siteReports.some((r) => r.report_name === found.source_daily_report_name)
      ) {
        setLiveReportName(found.source_daily_report_name);
      }
    }
  };

  const handleStartLiveSampleFetch = async () => {
    setLiveError('');
    if (!liveSiteId || !liveReportName) {
      setLiveError('পোর্টাল এবং GDT Report Template সিলেক্ট করুন।');
      return;
    }
    if (onlineWorkers.length === 0) {
      setLiveError(
        'কোনো Online Daily Helper PC পাওয়া যায়নি। অফিস PC-তে Daily Helper চালু করুন, অথবা "Browse Saved Scans" ট্যাব থেকে অফলাইনেই স্যাম্পল লোড করুন।'
      );
      return;
    }

    const isDirect = !liveManifestId || liveManifestId === '__DIRECT__';
    const chosenMan = isDirect ? null : manifests.find((m) => m.id === liveManifestId) || null;
    const manifestName = chosenMan
      ? (chosenMan.portal_manifest_name || chosenMan.title).trim()
      : 'Summary Report (Direct)';

    setTriggeringLive(true);
    try {
      const res = await fetch('/api/automation/gdt-v2/live-extract', {
        method: 'POST',
        headers: { ...buildAuthHeaders(), 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({
          action: 'trigger_studio_sample',
          payload: {
            site_id: liveSiteId,
            report_name: liveReportName,
            manifest_name: manifestName,
            begin_date: liveBeginDate || todayGmt6,
            end_date: liveDateMode === 'range' ? liveEndDate || liveBeginDate : null,
            is_summary: isDirect,
            target_worker_id: liveWorkerId,
            show_browser: liveShowBrowser,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.job?.id) {
        throw new Error(data.error || 'Could not start live sample fetch.');
      }

      const jobId = String(data.job.id);
      setLiveJob({
        id: jobId,
        status: data.job.status || 'pending',
        claimedBy: null,
        logs: Array.isArray(data.job.logs) ? data.job.logs : [],
        error: null,
      });

      if (pollTimerRef.current) clearInterval(pollTimerRef.current);

      pollTimerRef.current = setInterval(async () => {
        try {
          const pollRes = await fetch(
            `/api/automation/gdt-v2/live-extract?sampleJobId=${encodeURIComponent(jobId)}`,
            {
              headers: buildAuthHeaders(),
              cache: 'no-store',
            }
          );
          if (!pollRes.ok) return;
          const pollData = await pollRes.json();
          const j = pollData.job;
          if (!j) return;

          setLiveJob({
            id: jobId,
            status: j.status,
            claimedBy: j.claimed_by_worker || null,
            logs: Array.isArray(j.logs) ? j.logs : [],
            error: j.error_message || null,
          });

          if (j.status === 'done') {
            if (pollTimerRef.current) {
              clearInterval(pollTimerRef.current);
              pollTimerRef.current = null;
            }
            const sr = pollData.sample_result;
            if (sr && Array.isArray(sr.grid) && sr.grid.length > 0) {
              const siteLbl =
                sites.find((s) => s.id === liveSiteId)?.site_name || 'GDT Server';
              onSampleLoaded({
                label: `Live: ${siteLbl} — ${sr.report_name} (${sr.begin_date || liveBeginDate})`,
                reportName: sr.report_name || liveReportName,
                manifestName: sr.manifest_name || manifestName,
                grid: sr.grid,
              });
              onClose();
            } else {
              setLiveError(
                'রিপোর্ট ওপেন হয়েছে কিন্তু ওই তারিখে কোনো ডেটা টেবিল পাওয়া যায়নি (হয়তো ওই দিন কোনো ডিস্ট্রিবিউশন ছিল না)। অন্য তারিখ দিয়ে চেষ্টা করুন।'
              );
            }
          } else if (j.status === 'error') {
            if (pollTimerRef.current) {
              clearInterval(pollTimerRef.current);
              pollTimerRef.current = null;
            }
            setLiveError(j.error_message || 'Worker failed while fetching live sample.');
          }
        } catch {
          // retry next tick
        }
      }, 2000);
    } catch (err: any) {
      setLiveError(err?.message || 'Failed to queue live fetch.');
    } finally {
      setTriggeringLive(false);
    }
  };

  if (!open) return null;

  const isLiveRunning =
    Boolean(liveJob) && liveJob!.status !== 'done' && liveJob!.status !== 'error';

  return (
    <div
      className="fixed inset-0 z-[130] flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-3 sm:p-4"
      onClick={() => !isLiveRunning && onClose()}
    >
      <div
        className="bg-white w-full max-w-4xl rounded-3xl shadow-2xl border border-indigo-200 overflow-hidden flex flex-col max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-slate-950 via-indigo-950 to-cyan-950 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <Server size={19} className="text-cyan-300 shrink-0" />
            <div className="min-w-0">
              <h3 className="text-base font-black truncate">
                Load Sample From Server (No Excel Upload Needed)
              </h3>
              <p className="text-[11px] text-cyan-200/85 font-semibold truncate">
                Browse previously scanned GDT tables instantly, or fetch a fresh live sample from
                GDT Server
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isLiveRunning}
            onClick={onClose}
            className="p-1.5 rounded-xl bg-white/15 hover:bg-white/25 cursor-pointer disabled:opacity-40"
          >
            <X size={16} />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="px-5 py-3 bg-slate-100 border-b border-slate-200 flex flex-wrap gap-2 shrink-0 text-xs">
          <button
            type="button"
            disabled={isLiveRunning}
            onClick={() => setMode('saved')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl font-black transition cursor-pointer ${
              mode === 'saved'
                ? 'bg-slate-900 text-white shadow-xs'
                : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Database size={14} />
            <span>1. Browse Saved Server Scans (Instant • Works Offline)</span>
          </button>

          <button
            type="button"
            onClick={() => setMode('live')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl font-black transition cursor-pointer ${
              mode === 'live'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'bg-white border border-emerald-300 text-emerald-900 hover:bg-emerald-50'
            }`}
          >
            <Cloud size={14} />
            <span>2. Fetch Live From GDT Server ({onlineWorkers.length} PC Online)</span>
          </button>
        </div>

        {/* TAB 1: BROWSE SAVED SERVER SCANS */}
        {mode === 'saved' && (
          <div className="flex-1 overflow-hidden flex flex-col">
            <div className="px-5 py-3 bg-white border-b border-slate-200 flex flex-wrap items-center gap-2 text-xs shrink-0">
              <select
                value={savedSiteFilter}
                onChange={(e) => setSavedSiteFilter(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 bg-white font-bold cursor-pointer"
              >
                <option value="ALL">All Portals</option>
                {sites.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.site_name}
                  </option>
                ))}
              </select>

              <div className="relative flex-1 min-w-[200px]">
                <Search
                  size={13}
                  className="text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                />
                <input
                  type="text"
                  value={savedSearch}
                  onChange={(e) => setSavedSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') loadSavedSamples();
                  }}
                  placeholder="Search manifest name, report name, date..."
                  className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-300 bg-white font-bold outline-none focus:border-indigo-500"
                />
              </div>

              <button
                type="button"
                disabled={loadingSaved}
                onClick={loadSavedSamples}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-black cursor-pointer"
              >
                <RefreshCw size={12} className={loadingSaved ? 'animate-spin' : ''} />
                <span>Refresh</span>
              </button>
            </div>

            {savedError && (
              <div className="mx-5 mt-3 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold">
                ⚠️ {savedError}
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-4 custom-scrollbar space-y-2 text-xs">
              {loadingSaved ? (
                <div className="py-14 text-center text-slate-500 flex flex-col items-center gap-2">
                  <Loader2 size={24} className="animate-spin text-indigo-600" />
                  <span className="font-bold">Loading saved GDT server tables...</span>
                </div>
              ) : savedSamples.length === 0 ? (
                <div className="py-12 text-center text-slate-500 space-y-2">
                  <p className="text-2xl">📭</p>
                  <p className="font-bold text-slate-700">No saved live scan tables found yet.</p>
                  <p className="text-[11px]">
                    Switch to Tab 2 above to fetch a live table directly from the GDT Server.
                  </p>
                </div>
              ) : (
                savedSamples.map((item) => {
                  const badge = SOURCE_BADGE[item.source];
                  return (
                    <div
                      key={item.id}
                      className="p-3.5 rounded-2xl border border-slate-200 bg-white hover:border-indigo-400 hover:bg-indigo-50/30 transition flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1.5 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`text-[9.5px] font-black px-2 py-0.5 rounded-full border ${badge.cls}`}
                          >
                            {badge.label}
                          </span>
                          <span className="text-[9.5px] font-black px-2 py-0.5 rounded bg-slate-800 text-white uppercase">
                            {item.site_name}
                          </span>
                          <span className="text-[10.5px] font-mono font-bold text-slate-600">
                            📅 {item.date_label}
                          </span>
                          <span className="text-[10px] font-bold text-slate-500">
                            • {item.row_count} row(s)
                          </span>
                        </div>
                        <div className="font-black text-slate-900 text-xs sm:text-sm truncate">
                          {item.manifest_name}
                        </div>
                        <div className="text-[11px] font-semibold text-indigo-700 truncate">
                          Report: {item.report_name}
                        </div>
                        {item.headers_preview.length > 0 && (
                          <div className="flex flex-wrap gap-1 pt-0.5">
                            {item.headers_preview.map((h, i) => (
                              <span
                                key={i}
                                className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-700"
                              >
                                {h}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          onSampleLoaded({
                            label: `Server (${badge.label}): ${item.report_name} (${item.date_label})`,
                            reportName: item.report_name,
                            manifestName: item.manifest_name,
                            grid: item.grid,
                          });
                          onClose();
                        }}
                        className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-black text-xs shrink-0 shadow-xs cursor-pointer"
                      >
                        Load Into Studio →
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* TAB 2: ON-DEMAND LIVE FETCH FROM GDT SERVER */}
        {mode === 'live' && (
          <div className="flex-1 overflow-y-auto p-5 space-y-4 custom-scrollbar text-xs">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <div className="md:col-span-4">
                <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                  GDT Portal *
                </label>
                <select
                  value={liveSiteId}
                  onChange={(e) => {
                    setLiveSiteId(e.target.value);
                    setLiveManifestId('');
                  }}
                  className="w-full px-3 py-2.5 rounded-xl border-2 border-indigo-200 bg-white font-black cursor-pointer"
                >
                  {sites.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.site_name} ({s.site_code})
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-4">
                <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                  Target Worker PC ({onlineWorkers.length} Online)
                </label>
                <select
                  value={liveWorkerId}
                  onChange={(e) => setLiveWorkerId(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white font-bold cursor-pointer"
                >
                  <option value="AUTO">Auto (Any Free Online PC)</option>
                  {workers.map((w) => (
                    <option key={w.worker_id} value={w.worker_id}>
                      {w.worker_name} ({String(w.status || 'offline').toUpperCase()})
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-4 flex items-end gap-2">
                <button
                  type="button"
                  onClick={() => setLiveDateMode((m) => (m === 'single' ? 'range' : 'single'))}
                  className="flex-1 py-2.5 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300 font-extrabold text-slate-800 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Calendar size={13} />
                  <span>
                    {liveDateMode === 'single' ? 'Switch to Date Range' : 'Switch to Single Day'}
                  </span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <SportyDatePicker
                label={liveDateMode === 'range' ? 'Begin Date (GMT+6)' : 'Sample Date (GMT+6)'}
                value={liveBeginDate}
                onChange={(d) => {
                  setLiveBeginDate(d);
                  if (liveDateMode === 'single' || (liveEndDate && d > liveEndDate)) {
                    setLiveEndDate(d);
                  }
                }}
              />
              {liveDateMode === 'range' && (
                <SportyDatePicker
                  label="End Date (GMT+6)"
                  value={liveEndDate}
                  onChange={(d) => {
                    setLiveEndDate(d);
                    if (liveBeginDate && d < liveBeginDate) setLiveBeginDate(d);
                  }}
                  align="right"
                />
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[10px] font-black uppercase text-slate-500">
                    Manifest ({siteManifests.length})
                  </label>
                  <label className="inline-flex items-center gap-1 text-[10.5px] font-bold text-emerald-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={liveOnlyActive}
                      onChange={(e) => setLiveOnlyActive(e.target.checked)}
                      className="accent-emerald-600"
                    />
                    <span>Active for Date Only</span>
                  </label>
                </div>
                <input
                  type="text"
                  value={liveManifestSearch}
                  onChange={(e) => setLiveManifestSearch(e.target.value)}
                  placeholder="Filter manifests..."
                  className="w-full px-3 py-1.5 rounded-xl border border-slate-300 bg-white font-bold"
                />
                <select
                  value={liveManifestId}
                  onChange={(e) => handleSelectLiveManifest(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border-2 border-emerald-300 bg-white font-bold cursor-pointer"
                >
                  <option value="__DIRECT__">
                    -- Direct Summary Report (No Manifest Dropdown) --
                  </option>
                  {siteManifests.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.portal_manifest_name || m.title}
                      {m.valid_from ? ` [${m.valid_from}→${m.valid_to || '?'}]` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="block text-[10px] font-black uppercase text-slate-500">
                  GDT Report Template *
                </label>
                <select
                  value={liveReportName}
                  onChange={(e) => setLiveReportName(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border-2 border-indigo-200 bg-white font-bold cursor-pointer"
                >
                  <option value="">-- Select Report Template --</option>
                  {siteReports.map((r) => (
                    <option key={r.id} value={r.report_name}>
                      {r.report_name} ({r.date_mode})
                    </option>
                  ))}
                </select>

                <label className="inline-flex items-center gap-2 pt-2 font-bold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={liveShowBrowser}
                    onChange={(e) => setLiveShowBrowser(e.target.checked)}
                    className="accent-slate-900"
                  />
                  <span>Show Browser on Office PC while fetching sample</span>
                </label>
              </div>
            </div>

            {liveError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-300 text-rose-900 font-bold">
                ⚠️ {liveError}
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="button"
                disabled={triggeringLive || isLiveRunning || !liveSiteId || !liveReportName}
                onClick={handleStartLiveSampleFetch}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black shadow-sm disabled:opacity-45 cursor-pointer"
              >
                {triggeringLive || isLiveRunning ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <Play size={14} />
                )}
                <span>
                  {isLiveRunning
                    ? 'Fetching Live Table From GDT...'
                    : 'Fetch Live Sample & Load Into Studio'}
                </span>
              </button>
            </div>

            {/* Live Worker Log */}
            {liveJob && (
              <div className="bg-slate-950 text-slate-100 rounded-2xl p-4 font-mono text-[11px] space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-cyan-300 inline-flex items-center gap-1.5">
                    <Terminal size={13} />
                    Live Worker Status: {liveJob.status.toUpperCase()}
                    {liveJob.claimedBy ? ` (PC: ${liveJob.claimedBy})` : ''}
                  </span>
                  {liveJob.status === 'done' && (
                    <CheckCircle2 size={14} className="text-emerald-400" />
                  )}
                </div>
                <div className="max-h-40 overflow-y-auto space-y-1">
                  {liveJob.logs.map((l, idx) => (
                    <div key={idx}>
                      <span className="text-slate-500">[{l.time}]</span> {l.message}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}