'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  FilePlus2,
  FolderOpen,
  Layers,
  LayoutDashboard,
  Loader2,
  Lock,
  LogIn,
  Palette,
  Plus,
  Sparkles,
  Wand2,
  X,
  XCircle,
} from 'lucide-react';
import type {
  DashboardConfig,
  SavedDynamicPageRecord,
} from './components/DashboardBuilderPanel';

// True Lazy Loading — heavy studio panels only download & mount when selected!
const DashboardBuilderPanel = dynamic(
  () => import('./components/DashboardBuilderPanel'),
  {
    ssr: false,
    loading: () => (
      <div className="bg-white rounded-3xl border border-slate-200 p-16 text-center space-y-3 shadow-sm">
        <Loader2 size={30} className="animate-spin text-indigo-600 mx-auto" />
        <p className="text-xs font-black uppercase tracking-wider text-slate-500">
          Loading Power BI Dashboard &amp; Cube Studio...
        </p>
      </div>
    ),
  }
);

const LoginDesignerPanel = dynamic(
  () => import('./components/LoginDesignerPanel'),
  {
    ssr: false,
    loading: () => (
      <div className="bg-white rounded-3xl border border-slate-200 p-16 text-center space-y-3 shadow-sm">
        <Loader2 size={30} className="animate-spin text-indigo-600 mx-auto" />
        <p className="text-xs font-black uppercase tracking-wider text-slate-500">
          Loading Login &amp; Brand Designer...
        </p>
      </div>
    ),
  }
);

const FALLBACK_DASHBOARD_CONFIG: DashboardConfig = {
  heroTitle: 'Operations Command Dashboard',
  heroSubtitle:
    'Live DP submission tracking, holiday-aware alerts, manifest progress & team tasks (GMT+6)',
  heroGradient: 'from-slate-950 via-indigo-950 to-slate-900',
  weeklyOffDays: [],
  trackerLookbackDays: 14,
  cards: [
    {
      id: 'alert_center',
      title: 'Live Alerts & Notifications',
      enabled: true,
      visibleToRoles: ['ALL'],
      sortOrder: 1,
      width: '3',
    },
    {
      id: 'quick_counters',
      title: 'Operational Quick Counters',
      enabled: true,
      visibleToRoles: ['ALL'],
      sortOrder: 2,
      width: '3',
    },
    {
      id: 'distribution_tracker',
      title: 'Distribution Report Tracker (Last 5 & Pending Days)',
      enabled: true,
      visibleToRoles: ['ALL'],
      sortOrder: 3,
      width: '3',
    },
    {
      id: 'manifest_progress',
      title: 'Manifest Type Progress & DP Breakdown',
      enabled: true,
      visibleToRoles: ['ALL'],
      sortOrder: 4,
      width: '3',
    },
    {
      id: 'task_manager',
      title: 'Interactive Task Management',
      enabled: true,
      visibleToRoles: ['ALL'],
      sortOrder: 5,
      width: '3',
    },
  ],
  customCards: [],
};

function slugifyPageKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 42);
}

export default function PageDesignerStudioShell() {
  // Starts empty ('') so nothing heavy loads until user picks a page or template!
  const [selectedPageKey, setSelectedPageKey] = useState<string>('');
  const [pendingSelectKey, setPendingSelectKey] = useState<string>('dashboard');

  const [savedPages, setSavedPages] = useState<SavedDynamicPageRecord[]>([]);
  const [draftPages, setDraftPages] = useState<SavedDynamicPageRecord[]>([]);
  const [availableRoles, setAvailableRoles] = useState<string[]>([
    'Super Admin',
    'Admin',
    'Manager',
    'User',
  ]);
  const [allowedTables, setAllowedTables] = useState<string[]>([
    'distributions',
    'distribution_items',
    'manifests',
    'manifest_items',
    'inventory',
    'inventory_transactions',
    'stock_transfers',
    'products',
    'distribution_points',
    'warehouses',
    'dashboard_tasks',
    'lpg_refill_targets',
    'lpg_monthly_backlogs',
  ]);
  const [defaultDashboardConfig, setDefaultDashboardConfig] =
    useState<DashboardConfig>(FALLBACK_DASHBOARD_CONFIG);

  const [isLoadingMeta, setIsLoadingMeta] = useState<boolean>(true);
  const [accessDenied, setAccessDenied] = useState<boolean>(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Create New Dynamic Page Modal
  const [newPageModalOpen, setNewPageModalOpen] = useState<boolean>(false);
  const [newPageTitle, setNewPageTitle] = useState<string>('');
  const [newPageKey, setNewPageKey] = useState<string>('');
  const [newPageBase, setNewPageBase] = useState<string>('DEFAULT_DASHBOARD');

  const showNotice = useCallback((type: 'ok' | 'err', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 5000);
  }, []);

  const fetchDynamicPageConfigs = useCallback(async (selectKeyAfter?: string) => {
    try {
      const res = await fetch('/api/dashboard?mode=page_configs', { cache: 'no-store' });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      if (res.status === 403) {
        setAccessDenied(true);
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load page configurations.');

      const loadedPages: SavedDynamicPageRecord[] = data.pages || [];
      setSavedPages(loadedPages);
      setDraftPages((prev) =>
        prev.filter((dp) => !loadedPages.some((sp) => sp.page_key === dp.page_key))
      );

      if (Array.isArray(data.roles) && data.roles.length > 0) {
        setAvailableRoles(data.roles);
      }
      if (Array.isArray(data.allowed_tables) && data.allowed_tables.length > 0) {
        setAllowedTables(data.allowed_tables);
      }
      if (data.default_dashboard_config) {
        setDefaultDashboardConfig(data.default_dashboard_config);
      }
      if (selectKeyAfter !== undefined) {
        setSelectedPageKey(selectKeyAfter);
        if (selectKeyAfter) setPendingSelectKey(selectKeyAfter);
      }
    } catch (err: any) {
      showNotice('err', err?.message || 'Unable to load Page Studio metadata.');
    } finally {
      setIsLoadingMeta(false);
    }
  }, [showNotice]);

  useEffect(() => {
    try {
      const sp = new URLSearchParams(window.location.search);
      const qTarget = (sp.get('target') || sp.get('page') || '').trim();
      if (qTarget) {
        setSelectedPageKey(qTarget);
        setPendingSelectKey(qTarget);
      }
    } catch {
      // ignore
    }
    fetchDynamicPageConfigs();
  }, [fetchDynamicPageConfigs]);

  const allDynamicRecords = useMemo(() => {
    const merged: SavedDynamicPageRecord[] = [...savedPages];
    if (!merged.some((p) => p.page_key === 'dashboard')) {
      merged.unshift({
        page_key: 'dashboard',
        page_title: 'Main Dashboard',
        is_template: false,
        config: defaultDashboardConfig,
      });
    }
    for (const d of draftPages) {
      if (!merged.some((p) => p.page_key === d.page_key)) {
        merged.push(d);
      }
    }
    return merged;
  }, [savedPages, draftPages, defaultDashboardConfig]);

  const customLivePages = useMemo(
    () => allDynamicRecords.filter((p) => !p.is_template && p.page_key !== 'dashboard'),
    [allDynamicRecords]
  );

  const savedTemplates = useMemo(
    () => allDynamicRecords.filter((p) => p.is_template),
    [allDynamicRecords]
  );

  const activeDynamicRecord = useMemo(() => {
    if (!selectedPageKey || selectedPageKey === 'login') return null;
    return (
      allDynamicRecords.find((p) => p.page_key === selectedPageKey) ||
      allDynamicRecords.find((p) => p.page_key === 'dashboard') || {
        page_key: 'dashboard',
        page_title: 'Main Dashboard',
        is_template: false,
        config: defaultDashboardConfig,
      }
    );
  }, [selectedPageKey, allDynamicRecords, defaultDashboardConfig]);

  const handleLoadSelectedPage = (keyToLoad: string) => {
    if (!keyToLoad) return;
    setPendingSelectKey(keyToLoad);
    setSelectedPageKey(keyToLoad);
  };

  const handleCreateNewDynamicPage = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = newPageTitle.trim();
    const cleanKey = slugifyPageKey(newPageKey || cleanTitle);
    if (!cleanTitle || !cleanKey) {
      showNotice('err', 'Please provide a valid page title and URL key.');
      return;
    }
    if (cleanKey === 'login' || cleanKey === 'dashboard') {
      showNotice('err', `"${cleanKey}" is a reserved core page key. Choose another name.`);
      return;
    }
    if (allDynamicRecords.some((p) => p.page_key === cleanKey)) {
      showNotice('err', `A page with key "${cleanKey}" already exists.`);
      return;
    }

    let starterConfig: DashboardConfig = {
      ...defaultDashboardConfig,
      heroTitle: cleanTitle,
      heroSubtitle: `Custom dynamic workspace (${cleanKey})`,
    };

    if (newPageBase === 'BLANK') {
      starterConfig = {
        ...defaultDashboardConfig,
        heroTitle: cleanTitle,
        heroSubtitle: `Custom dynamic workspace (${cleanKey})`,
        cards: defaultDashboardConfig.cards.map((c) => ({ ...c, enabled: false })),
        customCards: [],
      };
    } else if (newPageBase !== 'DEFAULT_DASHBOARD') {
      const tpl = savedTemplates.find((t) => t.page_key === newPageBase);
      if (tpl?.config) {
        starterConfig = {
          ...defaultDashboardConfig,
          ...tpl.config,
          heroTitle: cleanTitle,
        };
      }
    }

    const newDraft: SavedDynamicPageRecord = {
      page_key: cleanKey,
      page_title: cleanTitle,
      is_template: false,
      config: starterConfig,
    };

    setDraftPages((prev) => [...prev, newDraft]);
    setPendingSelectKey(cleanKey);
    setSelectedPageKey(cleanKey);
    setNewPageModalOpen(false);
    setNewPageTitle('');
    setNewPageKey('');
    setNewPageBase('DEFAULT_DASHBOARD');
    showNotice(
      'ok',
      `Created draft page "${cleanTitle}"! Add cubes/visuals and click "Publish Live" to save.`
    );
  };

  return (
    <div className="min-h-screen bg-slate-100/85 text-slate-800 pb-10">
      <style
        dangerouslySetInnerHTML={{
          __html: `
            @keyframes sportyMeshShift {
              0% { background-position: 0% 50%; }
              50% { background-position: 100% 50%; }
              100% { background-position: 0% 50%; }
            }
            .animate-sporty-bg {
              animation: sportyMeshShift 12s ease infinite;
            }
          `,
        }}
      />

      {/* Lightweight Studio Top Header */}
      <header className="bg-gradient-to-r from-slate-950 via-indigo-950 to-purple-950 text-white border-b border-indigo-900/50 px-4 md:px-6 py-3 sticky top-0 z-30 shadow-md">
        <div className="max-w-[1640px] mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => (selectedPageKey ? setSelectedPageKey('') : window.history.back())}
              className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition shrink-0 cursor-pointer"
              title={selectedPageKey ? 'Back to Studio Hub' : 'Go Back'}
            >
              <ArrowLeft size={17} />
            </button>
            <div className="w-9 h-9 rounded-xl bg-indigo-500/25 border border-indigo-400/50 flex items-center justify-center text-cyan-300 shrink-0">
              <Palette size={19} />
            </div>
            <div className="min-w-0">
              <h1 className="text-base md:text-lg font-black tracking-tight truncate">
                Dynamic Page &amp; Power BI Studio
              </h1>
              <p className="text-[10.5px] font-semibold text-indigo-200/85 truncate">
                On-demand lazy-loaded builder • Select a page or template to load its workspace
              </p>
            </div>
          </div>

          {/* Page Selector Dropdown + Load Button + New Page */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 bg-white/10 border border-white/20 rounded-xl px-2.5 py-1.5">
              <Layers size={14} className="text-cyan-300 shrink-0" />
              <select
                value={pendingSelectKey}
                onChange={(e) => setPendingSelectKey(e.target.value)}
                disabled={isLoadingMeta || accessDenied}
                className="bg-transparent text-white text-xs font-black outline-none cursor-pointer max-w-[230px]"
              >
                <optgroup label="Core System Pages" className="text-slate-900">
                  <option value="dashboard" className="text-slate-900">
                    ⚡ Main Dashboard (/dashboard)
                  </option>
                  <option value="login" className="text-slate-900">
                    🔐 Login &amp; Global Branding (/login)
                  </option>
                </optgroup>

                {customLivePages.length > 0 && (
                  <optgroup label="Custom Dynamic Pages" className="text-slate-900">
                    {customLivePages.map((p) => (
                      <option key={p.page_key} value={p.page_key} className="text-slate-900">
                        📄 {p.page_title} (/dashboard?page={p.page_key})
                      </option>
                    ))}
                  </optgroup>
                )}

                {savedTemplates.length > 0 && (
                  <optgroup label="Saved Page Templates" className="text-slate-900">
                    {savedTemplates.map((t) => (
                      <option key={t.page_key} value={t.page_key} className="text-slate-900">
                        🧩 Template: {t.page_title}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </div>

            <button
              type="button"
              onClick={() => handleLoadSelectedPage(pendingSelectKey)}
              disabled={isLoadingMeta || accessDenied || !pendingSelectKey}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-black shadow-sm transition cursor-pointer disabled:opacity-40"
            >
              <FolderOpen size={14} />
              <span>{selectedPageKey === pendingSelectKey ? 'Loaded' : 'Load Studio'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setNewPageTitle('');
                setNewPageKey('');
                setNewPageBase('DEFAULT_DASHBOARD');
                setNewPageModalOpen(true);
              }}
              disabled={isLoadingMeta || accessDenied}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-black shadow-sm transition cursor-pointer disabled:opacity-40"
            >
              <FilePlus2 size={14} />
              <span>+ New Page</span>
            </button>
          </div>
        </div>
      </header>

      <div className="max-w-[1640px] mx-auto p-3.5 sm:p-5 space-y-4">
        {notice && (
          <div
            className={`px-4 py-3 rounded-xl text-xs sm:text-sm font-bold border flex items-center justify-between gap-2 shadow-sm ${
              notice.type === 'ok'
                ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                : 'bg-rose-50 border-rose-300 text-rose-900'
            }`}
          >
            <div className="flex items-center gap-2">
              {notice.type === 'ok' ? <CheckCircle2 size={17} /> : <XCircle size={17} />}
              <span>{notice.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="font-black cursor-pointer"
            >
              ✕
            </button>
          </div>
        )}

        {accessDenied ? (
          <div className="bg-white border-2 border-dashed border-rose-300 rounded-3xl p-12 text-center space-y-3 shadow-sm">
            <div className="w-16 h-16 rounded-2xl bg-rose-100 text-rose-600 mx-auto flex items-center justify-center">
              <Lock size={30} />
            </div>
            <h2 className="text-lg font-black text-slate-900">Admin / Super Admin Access Required</h2>
            <p className="text-xs sm:text-sm text-slate-600 max-w-md mx-auto">
              Only Admin / Super Admin accounts can design dashboards, dynamic pages, and login
              branding.
            </p>
          </div>
        ) : isLoadingMeta ? (
          <div className="bg-white rounded-3xl border border-slate-200 p-14 text-center space-y-3 shadow-sm">
            <Loader2 size={28} className="animate-spin text-indigo-600 mx-auto" />
            <p className="text-xs font-black uppercase tracking-wider text-slate-500">
              Loading page catalog...
            </p>
          </div>
        ) : !selectedPageKey ? (
          /* ================================================================= */
          /* FAST LANDING HUB — NOTHING HEAVY LOADS UNTIL A PAGE IS CHOSEN     */
          /* ================================================================= */
          <div className="space-y-5">
            <div className="bg-gradient-to-r from-slate-950 via-indigo-950 to-slate-900 text-white rounded-3xl p-5 sm:p-6 shadow-md flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1 max-w-2xl">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 text-[10px] font-black uppercase tracking-wider">
                  <Sparkles size={11} /> Lightweight On-Demand Studio
                </span>
                <h2 className="text-lg sm:text-xl font-black tracking-tight">
                  Choose a Page or Template to Open in the Builder
                </h2>
                <p className="text-xs text-indigo-200/85 font-semibold">
                  To keep loading instant, only the designer you select is loaded into memory. Pick
                  a core page, custom dynamic page, or reusable template below.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setNewPageTitle('');
                  setNewPageKey('');
                  setNewPageBase('DEFAULT_DASHBOARD');
                  setNewPageModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-2xl bg-gradient-to-r from-cyan-500 to-emerald-500 hover:brightness-110 text-slate-950 text-xs font-black shadow-lg cursor-pointer"
              >
                <Plus size={15} />
                <span>Create New Dynamic Page</span>
              </button>
            </div>

            {/* Core System Pages */}
            <div className="space-y-2.5">
              <h3 className="text-xs font-black uppercase tracking-wider text-slate-500 px-1">
                Core System Pages
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-white rounded-2xl border-2 border-emerald-200 hover:border-emerald-400 p-5 shadow-sm flex flex-col justify-between gap-4 transition">
                  <div className="flex items-start gap-3.5">
                    <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-500 text-white flex items-center justify-center shrink-0 shadow-sm">
                      <LayoutDashboard size={22} />
                    </div>
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <h4 className="font-black text-slate-900 text-base">Main Dashboard</h4>
                        <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200">
                          /dashboard
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 font-medium leading-relaxed">
                        Drag-and-drop Power BI KPI cards, Radial Gauges, Funnel &amp; Bar charts,
                        Clock/User/Role/DP cubes, and role-based core module visibility.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                    <a
                      href="/dashboard"
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-bold text-slate-500 hover:text-indigo-700"
                    >
                      <span>View Live</span>
                      <ExternalLink size={12} />
                    </a>
                    <button
                      type="button"
                      onClick={() => handleLoadSelectedPage('dashboard')}
                      className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-emerald-600 text-white text-xs font-black transition cursor-pointer"
                    >
                      Open Dashboard Studio →
                    </button>
                  </div>
                </div>

                <div className="bg-white rounded-2xl border-2 border-indigo-200 hover:border-indigo-400 p-5 shadow-sm flex flex-col justify-between gap-4 transition">
                  <div className="flex items-start gap-3.5">
                    <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white flex items-center justify-center shrink-0 shadow-sm">
                      <LogIn size={22} />
                    </div>
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <h4 className="font-black text-slate-900 text-base">
                          Login &amp; Global Branding
                        </h4>
                        <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200">
                          /login
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 font-medium leading-relaxed">
                        Customize Login &amp; Registration screens, global app title/logo, animated
                        backgrounds, card glassmorphism, and notification messages.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                    <span className="text-[11px] font-bold text-slate-400">
                      Separated Lazy Component
                    </span>
                    <button
                      type="button"
                      onClick={() => handleLoadSelectedPage('login')}
                      className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black transition cursor-pointer"
                    >
                      Open Login Designer →
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Custom Dynamic Pages */}
            {customLivePages.length > 0 && (
              <div className="space-y-2.5">
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-500 px-1">
                  Custom Dynamic Pages ({customLivePages.length})
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  {customLivePages.map((p) => (
                    <div
                      key={p.page_key}
                      className="bg-white rounded-2xl border border-slate-200 hover:border-indigo-400 p-4 shadow-sm flex flex-col justify-between gap-3 transition"
                    >
                      <div className="space-y-1">
                        <h4 className="font-black text-slate-900 text-sm truncate">
                          📄 {p.page_title}
                        </h4>
                        <p className="text-[11px] font-mono text-indigo-700 truncate">
                          /dashboard?page={p.page_key}
                        </p>
                        <p className="text-[11px] text-slate-500 font-semibold">
                          {(p.config?.cards || []).filter((c) => c.enabled).length} core modules •{' '}
                          {(p.config?.customCards || []).length} visual cards
                        </p>
                      </div>
                      <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                        <a
                          href={`/dashboard?page=${p.page_key}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-500 hover:text-indigo-700"
                        >
                          Open Live <ExternalLink size={11} />
                        </a>
                        <button
                          type="button"
                          onClick={() => handleLoadSelectedPage(p.page_key)}
                          className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-indigo-600 text-white text-[11px] font-black cursor-pointer"
                        >
                          Edit Page →
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Saved Reusable Templates */}
            {savedTemplates.length > 0 && (
              <div className="space-y-2.5">
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-500 px-1">
                  Saved Page Templates ({savedTemplates.length})
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  {savedTemplates.map((tpl) => (
                    <div
                      key={tpl.page_key}
                      className="bg-white rounded-2xl border border-violet-200 hover:border-violet-400 p-4 shadow-sm flex items-center justify-between gap-3 transition"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <Wand2 size={14} className="text-violet-600 shrink-0" />
                          <h4 className="font-black text-slate-900 text-sm truncate">
                            {tpl.page_title}
                          </h4>
                        </div>
                        <p className="text-[11px] text-slate-500 font-semibold mt-0.5">
                          {(tpl.config?.cards || []).filter((c) => c.enabled).length} modules •{' '}
                          {(tpl.config?.customCards || []).length} visual cubes
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleLoadSelectedPage(tpl.page_key)}
                        className="px-3 py-1.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-[11px] font-black shrink-0 cursor-pointer"
                      >
                        Load →
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : selectedPageKey === 'login' ? (
          <LoginDesignerPanel
            onNotify={showNotice}
            onAccessDenied={() => setAccessDenied(true)}
          />
        ) : activeDynamicRecord ? (
          <DashboardBuilderPanel
            pageKey={activeDynamicRecord.page_key}
            pageTitle={activeDynamicRecord.page_title}
            isTemplate={activeDynamicRecord.is_template}
            initialConfig={activeDynamicRecord.config}
            defaultConfig={defaultDashboardConfig}
            availableRoles={availableRoles}
            allowedTables={allowedTables}
            templates={savedTemplates}
            onRefreshPages={fetchDynamicPageConfigs}
            onNotify={showNotice}
          />
        ) : null}
      </div>

      {/* CREATE NEW DYNAMIC PAGE MODAL */}
      {newPageModalOpen && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4"
          onClick={() => setNewPageModalOpen(false)}
        >
          <div
            className="bg-white w-full max-w-md rounded-3xl shadow-2xl border border-slate-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-gradient-to-r from-slate-950 via-indigo-950 to-cyan-950 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FilePlus2 size={18} className="text-cyan-300" />
                <div>
                  <h3 className="text-sm font-black">Create New Dynamic Page</h3>
                  <p className="text-[11px] text-cyan-200">
                    Start blank or clone from any saved template
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setNewPageModalOpen(false)}
                className="p-1.5 rounded-xl bg-white/15 hover:bg-white/25 cursor-pointer"
              >
                <X size={15} />
              </button>
            </div>

            <form onSubmit={handleCreateNewDynamicPage} className="p-5 space-y-4 text-xs">
              <div>
                <label className="block text-[10.5px] font-black uppercase text-slate-600 mb-1">
                  New Page Title *
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={newPageTitle}
                  onChange={(e) => {
                    const val = e.target.value;
                    setNewPageTitle(val);
                    setNewPageKey(slugifyPageKey(val));
                  }}
                  placeholder="e.g. Executive Ops Overview"
                  className="w-full px-3.5 py-2.5 rounded-xl border-2 border-slate-300 focus:border-indigo-500 font-bold text-sm outline-none"
                />
              </div>

              <div>
                <label className="block text-[10.5px] font-black uppercase text-slate-600 mb-1">
                  URL Key (Route: /dashboard?page=...) *
                </label>
                <input
                  type="text"
                  required
                  value={newPageKey}
                  onChange={(e) => setNewPageKey(slugifyPageKey(e.target.value))}
                  placeholder="e.g. executive-ops"
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-300 font-mono font-bold text-xs outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-[10.5px] font-black uppercase text-slate-600 mb-1">
                  Starting Template
                </label>
                <select
                  value={newPageBase}
                  onChange={(e) => setNewPageBase(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-white border-2 border-slate-300 font-extrabold outline-none focus:border-indigo-500 cursor-pointer"
                >
                  <option value="DEFAULT_DASHBOARD">Default Operations Dashboard Layout</option>
                  <option value="BLANK">Blank Canvas (Custom Visuals Only)</option>
                  {savedTemplates.map((tpl) => (
                    <option key={tpl.page_key} value={tpl.page_key}>
                      Template: {tpl.page_title}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setNewPageModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 bg-white font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-black shadow-md cursor-pointer"
                >
                  <Plus size={14} />
                  <span>Create &amp; Load Studio</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}