'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import GdtOperationCompleteModal, {
  GdtOperationCompletePayload,
} from './components/GdtOperationCompleteModal';
import BulkFileUploaderTab from './components/BulkFileUploaderTab';
import DailySavedTab from './components/DailySavedTab';
import SummarySavedTab from './components/SummarySavedTab';
import LiveExtractTab from './components/LiveExtractTab';
import ReconciliationTab from './components/ReconciliationTab';
import DeletedArchiveModal from './components/DeletedArchiveModal';
import {
  Archive,
  ArrowLeft,
  Boxes,
  CloudDownload,
  Database,
  FileSpreadsheet,
  GitCompare,
  Loader2,
  RefreshCw,
  Upload,
} from 'lucide-react';

type V2TabKey = 'live' | 'upload' | 'daily' | 'summary' | 'reconcile';

interface MetaResponse {
  today_gmt6: string;
  yesterday_gmt6: string;
  sites: {
    id: string;
    site_name: string;
    site_code: string;
    last_catalog_synced_at: string | null;
  }[];
  distribution_points: {
    id: string;
    name: string;
    code: string | null;
  }[];
  strategies: {
    id: string;
    name: string;
    strategy_scope: 'DAILY' | 'SUMMARY';
    report_category: string;
    is_active: boolean;
  }[];
  workers: {
    worker_id: string;
    worker_name: string;
    status: string;
    last_heartbeat: string | null;
    current_job_id: string | null;
  }[];
  products: {
    id: string;
    name: string;
    code: string | null;
    unit_type: string | null;
    product_type: string | null;
  }[];
  counts: {
    daily_today: number;
    daily_total: number;
    summary_total: number;
    archive_total?: number;
  };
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

export default function GdtV2WorkspacePage() {
  const [activeTab, setActiveTab] = useState<V2TabKey>('live');
  const [mountedTabs, setMountedTabs] = useState<Record<V2TabKey, boolean>>({
    live: true,
    upload: false,
    daily: false,
    summary: false,
    reconcile: false,
  });

  const [meta, setMeta] = useState<MetaResponse | null>(null);
  const [loadingMeta, setLoadingMeta] = useState<boolean>(true);
  const [metaError, setMetaError] = useState<string>('');
  const [opComplete, setOpComplete] = useState<GdtOperationCompletePayload | null>(null);
  const [archiveOpen, setArchiveOpen] = useState<boolean>(false);

  const fetchMeta = useCallback(async () => {
    setLoadingMeta(true);
    setMetaError('');
    try {
      const res = await fetch('/api/automation/gdt-v2/records?mode=meta', {
        headers: buildAuthHeaders(),
        cache: 'no-store',
      });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load GDT V2 workspace metadata.');

      setMeta({
        today_gmt6: data.today_gmt6 || '',
        yesterday_gmt6: data.yesterday_gmt6 || '',
        sites: data.sites || [],
        distribution_points: data.distribution_points || [],
        strategies: data.strategies || [],
        workers: data.workers || [],
        products: data.products || [],
        counts: data.counts || {
          daily_today: 0,
          daily_total: 0,
          summary_total: 0,
          archive_total: 0,
        },
      });
    } catch (err: any) {
      setMetaError(err?.message || 'Unable to initialize GDT V2 workspace.');
    } finally {
      setLoadingMeta(false);
    }
  }, []);

  useEffect(() => {
    fetchMeta();
  }, [fetchMeta]);

  const handleOpenTab = (tab: V2TabKey) => {
    setActiveTab(tab);
    setMountedTabs((prev) => (prev[tab] ? prev : { ...prev, [tab]: true }));
  };

  const onlineWorkerCount = (meta?.workers || []).filter(
    (w) => w.status === 'online' || w.status === 'busy'
  ).length;

  return (
    <div className="min-h-screen bg-slate-100/80 text-slate-800 pb-12">
      {/* Sporty Dark Header */}
      <header className="bg-gradient-to-r from-slate-950 via-indigo-950 to-emerald-950 text-white border-b border-indigo-900/50 px-4 md:px-6 py-3.5 sticky top-0 z-30 shadow-md">
        <div className="max-w-[1660px] mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => window.history.back()}
              className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition shrink-0 cursor-pointer"
              title="Go Back"
            >
              <ArrowLeft size={18} />
            </button>
            <div className="w-9 h-9 rounded-xl bg-emerald-500/25 border border-emerald-400/50 flex items-center justify-center text-emerald-300 shrink-0">
              <Database size={20} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-base sm:text-xl font-black tracking-tight truncate">
                  GDT Live &amp; Report Engine V2
                </h1>
                <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-cyan-500/20 text-cyan-200 border border-cyan-400/40 shrink-0">
                  Dynamic Beta
                </span>
              </div>
              <p className="text-[11px] text-indigo-200/85 font-semibold hidden md:block truncate">
                Separate TEST/FINAL extraction, Bulk Uploader, 3-Way Reconciliation &amp; Deleted
                Archive (GMT+6)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`text-xs font-extrabold px-3 py-1.5 rounded-full border ${
                onlineWorkerCount > 0
                  ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40'
                  : 'bg-rose-500/20 text-rose-200 border-rose-400/40'
              }`}
            >
              Workers: {onlineWorkerCount} Online
            </span>
            <button
              type="button"
              onClick={() => setArchiveOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/40 text-rose-100 text-xs font-extrabold cursor-pointer"
              title="View or restore deleted Daily & Summary records"
            >
              <Archive size={13} />
              <span>Archive ({meta?.counts.archive_total ?? 0})</span>
            </button>
            <button
              type="button"
              onClick={fetchMeta}
              disabled={loadingMeta}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white text-xs font-extrabold disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw size={13} className={loadingMeta ? 'animate-spin' : ''} />
              <span>Refresh</span>
            </button>
            <Link
              href="/automation/gdt-studio"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black shadow-xs"
            >
              <Boxes size={14} />
              <span>Visual Cube Studio ({meta?.strategies.length || 0})</span>
            </Link>
            <Link
              href="/automation/dp-manifests"
              className="px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-white text-xs font-bold"
            >
              DP Manifests
            </Link>
            <Link
              href="/automation/gdt-live"
              className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold"
            >
              Legacy GDT Live
            </Link>
          </div>
        </div>
      </header>

      <div className="max-w-[1660px] mx-auto p-3.5 sm:p-5 space-y-4">
        {metaError && (
          <div className="px-4 py-3 rounded-2xl bg-rose-50 border border-rose-300 text-rose-900 text-xs font-bold flex items-center justify-between">
            <span>⚠️ {metaError}</span>
            <button
              type="button"
              onClick={fetchMeta}
              className="px-3 py-1 rounded-lg bg-rose-600 text-white font-black cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {/* 5 Clean Workspace Tabs */}
        <div className="flex flex-wrap gap-2 border-b border-slate-300 pb-2.5">
          <button
            type="button"
            onClick={() => handleOpenTab('live')}
            className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-black transition inline-flex items-center gap-2 cursor-pointer ${
              activeTab === 'live'
                ? 'bg-slate-900 text-white shadow-sm'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <CloudDownload size={15} />
            <span>1. Live Extract</span>
          </button>

          <button
            type="button"
            onClick={() => handleOpenTab('upload')}
            className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-black transition inline-flex items-center gap-2 cursor-pointer ${
              activeTab === 'upload'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Upload size={15} />
            <span>2. Bulk File Uploader</span>
          </button>

          <button
            type="button"
            onClick={() => handleOpenTab('daily')}
            className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-black transition inline-flex items-center gap-2 cursor-pointer ${
              activeTab === 'daily'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Database size={15} />
            <span>3. Daily Saved Store</span>
            <span
              className={`px-2 py-0.5 rounded-full text-[11px] ${
                activeTab === 'daily'
                  ? 'bg-white/20 text-white'
                  : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
              }`}
            >
              Today: {meta?.counts.daily_today ?? 0} • All: {meta?.counts.daily_total ?? 0}
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleOpenTab('summary')}
            className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-black transition inline-flex items-center gap-2 cursor-pointer ${
              activeTab === 'summary'
                ? 'bg-violet-600 text-white shadow-sm'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <FileSpreadsheet size={15} />
            <span>4. Summary Store</span>
            <span
              className={`px-2 py-0.5 rounded-full text-[11px] ${
                activeTab === 'summary'
                  ? 'bg-white/20 text-white'
                  : 'bg-violet-50 text-violet-800 border border-violet-200'
              }`}
            >
              {meta?.counts.summary_total ?? 0}
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleOpenTab('reconcile')}
            className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-black transition inline-flex items-center gap-2 cursor-pointer ${
              activeTab === 'reconcile'
                ? 'bg-cyan-700 text-white shadow-sm'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <GitCompare size={15} />
            <span>5. 3-Way Reconciliation</span>
          </button>
        </div>

        {/* Workspace Content */}
        {loadingMeta && !meta ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-14 text-center flex flex-col items-center gap-2 text-slate-500">
            <Loader2 size={26} className="animate-spin text-indigo-600" />
            <span className="text-xs font-black uppercase tracking-wider">
              Initializing lightweight GDT V2 workspace...
            </span>
          </div>
        ) : meta ? (
          <>
            {mountedTabs.live && (
              <div className={activeTab === 'live' ? 'block' : 'hidden'}>
                <LiveExtractTab
                  todayGmt6={meta.today_gmt6}
                  yesterdayGmt6={meta.yesterday_gmt6}
                  sites={meta.sites}
                  dps={meta.distribution_points}
                  workers={meta.workers}
                  onOperationComplete={setOpComplete}
                  onCountsChanged={fetchMeta}
                  onNavigateTab={(t) => handleOpenTab(t)}
                />
              </div>
            )}

            {mountedTabs.upload && (
              <div className={activeTab === 'upload' ? 'block' : 'hidden'}>
                <BulkFileUploaderTab
                  strategies={meta.strategies}
                  onOperationComplete={setOpComplete}
                  onDataSaved={fetchMeta}
                  onNavigateTab={(t) => handleOpenTab(t)}
                />
              </div>
            )}

            {mountedTabs.daily && (
              <div className={activeTab === 'daily' ? 'block' : 'hidden'}>
                <DailySavedTab
                  todayGmt6={meta.today_gmt6}
                  yesterdayGmt6={meta.yesterday_gmt6}
                  dps={meta.distribution_points}
                  products={meta.products}
                  workers={meta.workers}
                  onOperationComplete={setOpComplete}
                  onCountsChanged={fetchMeta}
                />
              </div>
            )}

            {mountedTabs.summary && (
              <div className={activeTab === 'summary' ? 'block' : 'hidden'}>
                <SummarySavedTab
                  dps={meta.distribution_points}
                  onOperationComplete={setOpComplete}
                  onCountsChanged={fetchMeta}
                  onNavigateDaily={() => handleOpenTab('daily')}
                />
              </div>
            )}

            {mountedTabs.reconcile && (
              <div className={activeTab === 'reconcile' ? 'block' : 'hidden'}>
                <ReconciliationTab
                  todayGmt6={meta.today_gmt6}
                  dps={meta.distribution_points}
                />
              </div>
            )}
          </>
        ) : null}
      </div>

      {/* DELETED ARCHIVE SAFETY VAULT MODAL */}
      <DeletedArchiveModal
        open={archiveOpen}
        onClose={() => setArchiveOpen(false)}
        onRestored={fetchMeta}
        onOperationComplete={setOpComplete}
      />

      {/* SHARED INTERACTIVE OPERATION COMPLETION POPUP */}
      <GdtOperationCompleteModal payload={opComplete} onClose={() => setOpComplete(null)} />
    </div>
  );
}