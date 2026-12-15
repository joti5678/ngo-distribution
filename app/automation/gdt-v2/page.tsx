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
  Menu,
  RefreshCw,
  Upload,
  X,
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
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);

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
    <div className="min-h-screen bg-slate-100/80 text-slate-800 pb-12 overflow-x-clip">
      {/* Clean Responsive Header */}
      <header className="bg-gradient-to-r from-slate-950 via-indigo-950 to-emerald-950 text-white border-b border-indigo-900/50 px-3 sm:px-5 py-3 md:sticky md:top-0 z-30 shadow-md">
        <div className="max-w-[1660px] mx-auto space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5">
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1 sm:min-w-[320px]">
              <button
                type="button"
                onClick={() => window.history.back()}
                className="p-1.5 sm:p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition shrink-0 cursor-pointer"
                title="Go Back"
              >
                <ArrowLeft size={16} />
              </button>
              <div className="hidden sm:flex w-9 h-9 rounded-xl bg-emerald-500/25 border border-emerald-400/50 items-center justify-center text-emerald-300 shrink-0">
                <Database size={18} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <h1 className="text-sm sm:text-lg font-black tracking-tight leading-snug">
                    GDT Live &amp; Report Engine V2
                  </h1>
                  <span className="text-[9px] sm:text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-cyan-500/20 text-cyan-200 border border-cyan-400/40 shrink-0">
                    Dynamic Beta
                  </span>
                </div>
                <p className="text-[11px] text-indigo-200/80 font-semibold hidden md:block leading-snug mt-0.5">
                  Separate TEST/FINAL extraction, Bulk Uploader, 3-Way Reconciliation &amp; Deleted
                  Archive (GMT+6)
                </p>
              </div>
            </div>

            {/* Mobile Compact Controls (< lg) */}
            <div className="flex lg:hidden items-center gap-1.5 shrink-0">
              <span
                className={`inline-flex items-center gap-1 text-[10px] font-black px-2 py-1 rounded-full border ${
                  onlineWorkerCount > 0
                    ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40'
                    : 'bg-rose-500/20 text-rose-200 border-rose-400/40'
                }`}
                title={`Workers: ${onlineWorkerCount} Online`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    onlineWorkerCount > 0 ? 'bg-emerald-400' : 'bg-rose-400'
                  }`}
                />
                <span>{onlineWorkerCount} PC</span>
              </span>

              <button
                type="button"
                onClick={fetchMeta}
                disabled={loadingMeta}
                className="p-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white disabled:opacity-50 cursor-pointer"
                title="Refresh"
              >
                <RefreshCw size={14} className={loadingMeta ? 'animate-spin' : ''} />
              </button>

              <button
                type="button"
                onClick={() => setMobileMenuOpen((v) => !v)}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-[11px] font-black transition cursor-pointer ${
                  mobileMenuOpen
                    ? 'bg-amber-400 text-slate-950 border-amber-300'
                    : 'bg-white/15 text-white border-white/20 hover:bg-white/25'
                }`}
                aria-expanded={mobileMenuOpen}
                aria-label="Toggle Menu"
              >
                {mobileMenuOpen ? <X size={14} /> : <Menu size={14} />}
                <span>Menu</span>
              </button>
            </div>

            {/* Desktop Action Bar (lg+) */}
            <div className="hidden lg:flex flex-wrap items-center gap-1.5 xl:gap-2">
              <span
                className={`inline-flex items-center gap-1.5 text-[11.5px] font-extrabold px-2.5 py-1.5 rounded-xl border whitespace-nowrap ${
                  onlineWorkerCount > 0
                    ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40'
                    : 'bg-rose-500/20 text-rose-200 border-rose-400/40'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    onlineWorkerCount > 0 ? 'bg-emerald-400' : 'bg-rose-400'
                  }`}
                />
                <span>Workers: {onlineWorkerCount} Online</span>
              </span>

              <button
                type="button"
                onClick={() => setArchiveOpen(true)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/40 text-rose-100 text-[11.5px] font-extrabold whitespace-nowrap cursor-pointer"
                title="View or restore deleted Daily & Summary records"
              >
                <Archive size={13} />
                <span>Archive ({meta?.counts.archive_total ?? 0})</span>
              </button>

              <button
                type="button"
                onClick={fetchMeta}
                disabled={loadingMeta}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white text-[11.5px] font-extrabold whitespace-nowrap disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw size={13} className={loadingMeta ? 'animate-spin' : ''} />
                <span>Refresh</span>
              </button>

              <Link
                href="/automation/gdt-studio"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-[11.5px] font-black shadow-xs whitespace-nowrap"
              >
                <Boxes size={13} />
                <span>Visual Cube Studio ({meta?.strategies.length || 0})</span>
              </Link>

              <Link
                href="/automation/dp-manifests"
                className="px-2.5 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-white text-[11.5px] font-bold whitespace-nowrap"
              >
                DP Manifests
              </Link>

              <Link
                href="/automation/gdt-live"
                className="px-2.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-[11.5px] font-bold whitespace-nowrap"
              >
                Legacy GDT Live
              </Link>
            </div>
          </div>

          {/* Mobile Collapsible Quick Links Drawer */}
          {mobileMenuOpen && (
            <div className="lg:hidden pt-2.5 border-t border-white/15 grid grid-cols-2 gap-2 text-xs">
              <Link
                href="/automation/gdt-studio"
                onClick={() => setMobileMenuOpen(false)}
                className="col-span-2 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black shadow-xs"
              >
                <Boxes size={14} />
                <span>Visual Cube Studio ({meta?.strategies.length || 0})</span>
              </Link>

              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setArchiveOpen(true);
                }}
                className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl bg-rose-500/25 border border-rose-400/40 text-rose-100 font-extrabold cursor-pointer"
              >
                <Archive size={13} />
                <span>Archive ({meta?.counts.archive_total ?? 0})</span>
              </button>

              <Link
                href="/automation/dp-manifests"
                onClick={() => setMobileMenuOpen(false)}
                className="inline-flex items-center justify-center px-2.5 py-2 rounded-xl bg-white/15 border border-white/20 text-white font-bold text-center"
              >
                DP Manifests
              </Link>

              <Link
                href="/automation/gdt-live"
                onClick={() => setMobileMenuOpen(false)}
                className="col-span-2 inline-flex items-center justify-center px-2.5 py-2 rounded-xl bg-indigo-600 text-white font-bold text-center"
              >
                Legacy GDT Live
              </Link>
            </div>
          )}
        </div>
      </header>

      <div className="max-w-[1660px] mx-auto px-2.5 py-3 sm:p-5 space-y-3.5 sm:space-y-4">
        {metaError && (
          <div className="px-3.5 py-3 rounded-2xl bg-rose-50 border border-rose-300 text-rose-900 text-xs font-bold flex flex-wrap items-center justify-between gap-2">
            <span className="break-words">⚠️ {metaError}</span>
            <button
              type="button"
              onClick={fetchMeta}
              className="px-3 py-1 rounded-lg bg-rose-600 text-white font-black cursor-pointer shrink-0"
            >
              Retry
            </button>
          </div>
        )}

        {/* 5 Clean Responsive Workspace Tabs */}
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-1.5 sm:gap-2 border-b border-slate-300 pb-2.5">
          <button
            type="button"
            onClick={() => handleOpenTab('live')}
            className={`px-2.5 sm:px-4 py-2 rounded-xl text-[11px] sm:text-sm font-black transition flex items-center justify-center sm:justify-start gap-1.5 text-center leading-tight cursor-pointer ${
              activeTab === 'live'
                ? 'bg-slate-900 text-white shadow-sm'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <CloudDownload size={14} className="shrink-0" />
            <span>1. Live Extract</span>
          </button>

          <button
            type="button"
            onClick={() => handleOpenTab('upload')}
            className={`px-2.5 sm:px-4 py-2 rounded-xl text-[11px] sm:text-sm font-black transition flex items-center justify-center sm:justify-start gap-1.5 text-center leading-tight cursor-pointer ${
              activeTab === 'upload'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Upload size={14} className="shrink-0" />
            <span>2. Bulk Uploader</span>
          </button>

          <button
            type="button"
            onClick={() => handleOpenTab('daily')}
            className={`px-2.5 sm:px-4 py-2 rounded-xl text-[11px] sm:text-sm font-black transition flex flex-wrap items-center justify-center sm:justify-start gap-1.5 text-center leading-tight cursor-pointer ${
              activeTab === 'daily'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Database size={14} className="shrink-0" />
            <span>3. Daily Store</span>
            <span
              className={`px-1.5 sm:px-2 py-0.5 rounded-full text-[10px] sm:text-[11px] ${
                activeTab === 'daily'
                  ? 'bg-white/20 text-white'
                  : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
              }`}
            >
              {meta?.counts.daily_today ?? 0}/{meta?.counts.daily_total ?? 0}
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleOpenTab('summary')}
            className={`px-2.5 sm:px-4 py-2 rounded-xl text-[11px] sm:text-sm font-black transition flex flex-wrap items-center justify-center sm:justify-start gap-1.5 text-center leading-tight cursor-pointer ${
              activeTab === 'summary'
                ? 'bg-violet-600 text-white shadow-sm'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <FileSpreadsheet size={14} className="shrink-0" />
            <span>4. Summary Store</span>
            <span
              className={`px-1.5 sm:px-2 py-0.5 rounded-full text-[10px] sm:text-[11px] ${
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
            className={`col-span-2 sm:col-span-1 px-2.5 sm:px-4 py-2 rounded-xl text-[11px] sm:text-sm font-black transition flex items-center justify-center sm:justify-start gap-1.5 text-center leading-tight cursor-pointer ${
              activeTab === 'reconcile'
                ? 'bg-cyan-700 text-white shadow-sm'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <GitCompare size={14} className="shrink-0" />
            <span>5. 3-Way Reconciliation</span>
          </button>
        </div>

        {/* Workspace Content */}
        {loadingMeta && !meta ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-10 sm:p-14 text-center flex flex-col items-center gap-2 text-slate-500">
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
                  todayGmt6={meta.today_gmt6}
                  yesterdayGmt6={meta.yesterday_gmt6}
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
                  yesterdayGmt6={meta.yesterday_gmt6}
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