'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  GdtStrategyRecord,
  HhRuleMode,
  ManifestTypeRef,
  MasterManifestRef,
  ProductRef,
  ProductRouteRecord,
  ReportCategoryV2,
  StrategyColumnCube,
  StrategyScope,
  TypeDefaultProductRef,
} from '@/lib/gdtV2/types';
import VisualCubeBoard from './components/VisualCubeBoard';
import {
  StudioCatalogReportLite,
  StudioSiteLite,
  StudioWorkerLite,
} from './components/LiveSamplePickerModal';
import {
  AlertTriangle,
  ArrowLeft,
  Boxes,
  CheckCircle2,
  FileSpreadsheet,
  GitBranch,
  Link2,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Search,
  Sparkles,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';

const HH_RULE_OPTIONS: { value: HhRuleMode; label: string; desc: string }[] = [
  {
    value: 'from_manifest_rule',
    label: 'Auto Follow DP-Manifest HH Rule (Recommended — No HH Column)',
    desc: 'রিপোর্টে HH কলাম না থাকলে প্রতিটি আইটেমের Item HH হবে তার বেস Qty, আর দিনের Total HH অটোমেটিক DP Manifest Maker-এর রুল (MAX HH / SUM HH / Manual) অনুযায়ী বসবে।',
  },
  {
    value: 'match_qty_sum',
    label: 'Same as Quantity — SUM (No HH Column)',
    desc: 'রিপোর্টে HH কলাম না থাকলে প্রতিটি আইটেমের Item HH = Qty এবং Total HH = সব আইটেমের যোগফল (যেমন LPG Refill বা একক আইটেম)।',
  },
  {
    value: 'match_qty_max',
    label: 'Same as Max Quantity — MAX (No HH Column)',
    desc: 'রিপোর্টে HH কলাম না থাকলে প্রতিটি আইটেমের Item HH = Qty এবং Total HH = সর্বোচ্চ আইটেমের Qty (যেমন মাল্টি-আইটেম কিট)।',
  },
  {
    value: 'item_row_hh',
    label: 'Item Row HH (Multi-Row NFI / CRI)',
    desc: 'একই তারিখে একাধিক রো থাকলে প্রতিটি আইটেম তার নিজের রো-র HH নেবে, আর দিনের Total HH হবে সর্বোচ্চ রো-র HH (ডাবল কাউন্ট হবে না)।',
  },
  {
    value: 'shared_day_hh',
    label: 'Shared Day HH (Single-Item / Uniform Kit)',
    desc: 'ওই দিনের সব প্রোডাক্ট একই কমন HH সংখ্যা শেয়ার করবে।',
  },
  {
    value: 'sum_all_rows',
    label: 'Sum All Rows (Pressure Cooker / Multi-Status)',
    desc: 'প্রতিটি ডেটা রো-র HH যোগ করে মোট HH হিসাব করবে (1-to-1 ভ্যারিয়েন্ট রো হলে প্রতিটি সাইজের Item HH অটো তার নিজের Qty হবে)।',
  },
  {
    value: 'max_row_hh',
    label: 'Max Row HH Only',
    desc: 'সব রো-র মধ্যে সর্বোচ্চ HH সংখ্যাটিকেই Manifest ও Item HH হিসেবে ধরবে।',
  },
  {
    value: 'none',
    label: 'No HH — Keep 0 / Manual Only',
    desc: 'রিপোর্টে HH = 0 থাকবে — অফিসার ডেইলি রিপোর্টে নিজে ম্যানুয়ালি HH ইনপুট দেবেন।',
  },
];

const REPORT_CATEGORY_OPTIONS: {
  value: ReportCategoryV2;
  label: string;
  scope: StrategyScope;
}[] = [
  { value: 'daily_reporting', label: 'Daily Reporting Manifest', scope: 'DAILY' },
  { value: 'details_beneficiary', label: 'Details Beneficiary Manifest', scope: 'DAILY' },
  { value: 'summary_reporting', label: 'Summary Reporting Manifest (Monthly)', scope: 'SUMMARY' },
  { value: 'direct_summary', label: 'Direct Summary Report (Multi-Manifest)', scope: 'SUMMARY' },
];

interface StrategyFormDraft {
  id: string | null;
  name: string;
  strategy_scope: StrategyScope;
  report_category: ReportCategoryV2;
  priority: number;
  is_active: boolean;
  linked_manifest_types: string[];
  report_title_keywords: string;
  manifest_name_keywords: string;
  required_headers: string;
  hh_rule_mode: HhRuleMode;
  forward_fill_dates: boolean;
  prefer_data_rows_over_total: boolean;
  cross_check_total_row: boolean;
  multi_manifest_mode: boolean;
  column_cubes: StrategyColumnCube[];
  notes: string;
}

function makeEmptyDraft(scope: StrategyScope): StrategyFormDraft {
  return {
    id: null,
    name: '',
    strategy_scope: scope,
    report_category: scope === 'SUMMARY' ? 'summary_reporting' : 'daily_reporting',
    priority: 50,
    is_active: true,
    linked_manifest_types: [],
    report_title_keywords: '',
    manifest_name_keywords: '',
    required_headers: '',
    hh_rule_mode: 'from_manifest_rule',
    forward_fill_dates: true,
    prefer_data_rows_over_total: true,
    cross_check_total_row: true,
    multi_manifest_mode: false,
    column_cubes: [],
    notes: '',
  };
}

function strategyToDraft(s: GdtStrategyRecord): StrategyFormDraft {
  return {
    id: s.id,
    name: s.name || '',
    strategy_scope: s.strategy_scope === 'SUMMARY' ? 'SUMMARY' : 'DAILY',
    report_category: s.report_category || 'daily_reporting',
    priority: Number(s.priority) || 100,
    is_active: s.is_active !== false,
    linked_manifest_types: Array.isArray(s.linked_manifest_types) ? s.linked_manifest_types : [],
    report_title_keywords: (s.report_title_keywords || []).join(', '),
    manifest_name_keywords: (s.manifest_name_keywords || []).join(', '),
    required_headers: (s.required_headers || []).join(', '),
    hh_rule_mode: s.hh_rule_mode || 'item_row_hh',
    forward_fill_dates: s.forward_fill_dates !== false,
    prefer_data_rows_over_total: s.prefer_data_rows_over_total !== false,
    cross_check_total_row: s.cross_check_total_row !== false,
    multi_manifest_mode: Boolean(s.multi_manifest_mode),
    column_cubes: Array.isArray(s.column_cubes) ? s.column_cubes : [],
    notes: s.notes || '',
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
    // HttpOnly cookie handles auth automatically
  }
  return headers;
}

export default function GdtVisualCubeStudioPage() {
  const [activeTab, setActiveTab] = useState<'DAILY' | 'SUMMARY' | 'ROUTES'>('DAILY');
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  const [todayGmt6, setTodayGmt6] = useState<string>('');
  const [strategies, setStrategies] = useState<GdtStrategyRecord[]>([]);
  const [routes, setRoutes] = useState<ProductRouteRecord[]>([]);
  const [manifests, setManifests] = useState<MasterManifestRef[]>([]);
  const [manifestTypes, setManifestTypes] = useState<ManifestTypeRef[]>([]);
  const [typeDefaultProducts, setTypeDefaultProducts] = useState<TypeDefaultProductRef[]>([]);
  const [products, setProducts] = useState<ProductRef[]>([]);
  const [sites, setSites] = useState<StudioSiteLite[]>([]);
  const [catalogReports, setCatalogReports] = useState<StudioCatalogReportLite[]>([]);
  const [workers, setWorkers] = useState<StudioWorkerLite[]>([]);

  const [draft, setDraft] = useState<StrategyFormDraft>(makeEmptyDraft('DAILY'));
  const [detectedSampleHint, setDetectedSampleHint] = useState<{
    reportTitle: string;
    manifestName: string;
    detectedHeaders: string[];
    detectedScope: StrategyScope;
  } | null>(null);

  // Route table filters
  const [routeSearch, setRouteSearch] = useState<string>('');
  const [routeScopeFilter, setRouteScopeFilter] = useState<
    'ALL' | 'STRATEGY_DEFAULT' | 'MANIFEST_OVERRIDE'
  >('ALL');

  // Confirmation modal state
  const [deleteTarget, setDeleteTarget] = useState<{
    kind: 'strategy' | 'route';
    id: string;
    label: string;
  } | null>(null);
  const [isDeleting, setIsDeleting] = useState<boolean>(false);

  const [msg, setMsg] = useState<{ text: string; type: 'success' | 'error' | '' }>({
    text: '',
    type: '',
  });

  const showMessage = (text: string, type: 'success' | 'error' = 'success') => {
    setMsg({ text, type });
    setTimeout(() => setMsg({ text: '', type: '' }), 5000);
  };

  const fetchStudioData = useCallback(async (keepSelectedId?: string | null) => {
    setIsLoading(true);
    try {
      const res = await fetch('/api/automation/gdt-v2/strategies', {
        headers: buildAuthHeaders(),
        cache: 'no-store',
      });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load Studio data.');

      const loadedStrategies: GdtStrategyRecord[] = data.strategies || [];
      if (data.today_gmt6) setTodayGmt6(data.today_gmt6);
      setStrategies(loadedStrategies);
      setRoutes(data.routes || []);
      setManifests(data.manifests || []);
      setManifestTypes(data.manifest_types || []);
      setTypeDefaultProducts(data.type_default_products || []);
      setProducts(data.products || []);
      setSites(data.sites || []);
      setCatalogReports(data.catalog_reports || []);
      setWorkers(data.workers || []);

      if (keepSelectedId) {
        const refreshed = loadedStrategies.find((s) => s.id === keepSelectedId);
        if (refreshed) {
          setDraft(strategyToDraft(refreshed));
        }
      } else {
        setDraft((prev) => {
          if (prev.id) {
            const match = loadedStrategies.find((s) => s.id === prev.id);
            if (match) return strategyToDraft(match);
          }
          const firstForScope = loadedStrategies.find(
            (s) => s.strategy_scope === prev.strategy_scope
          );
          return firstForScope
            ? strategyToDraft(firstForScope)
            : makeEmptyDraft(prev.strategy_scope);
        });
      }
    } catch (err: any) {
      showMessage(err?.message || 'Error loading Studio.', 'error');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchStudioData();
  }, [fetchStudioData]);

  const onlineWorkerCount = useMemo(
    () => workers.filter((w) => w.status === 'online' || w.status === 'busy').length,
    [workers]
  );

  const dailyStrategies = useMemo(
    () => strategies.filter((s) => s.strategy_scope === 'DAILY'),
    [strategies]
  );
  const summaryStrategies = useMemo(
    () => strategies.filter((s) => s.strategy_scope === 'SUMMARY'),
    [strategies]
  );

  const visibleScopeStrategies = activeTab === 'SUMMARY' ? summaryStrategies : dailyStrategies;

  const selectedStrategyObj = useMemo(
    () => (draft.id ? strategies.find((s) => s.id === draft.id) || null : null),
    [draft.id, strategies]
  );

  const liveStrategyPreviewObj: GdtStrategyRecord = useMemo(
    () => ({
      id: draft.id || '__draft__',
      name: draft.name || 'Draft Strategy',
      strategy_scope: draft.strategy_scope,
      report_category: draft.report_category,
      priority: draft.priority,
      is_active: draft.is_active,
      linked_manifest_types: draft.linked_manifest_types,
      report_title_keywords: draft.report_title_keywords
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      manifest_name_keywords: draft.manifest_name_keywords
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      required_headers: draft.required_headers
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      hh_rule_mode: draft.hh_rule_mode,
      forward_fill_dates: draft.forward_fill_dates,
      prefer_data_rows_over_total: draft.prefer_data_rows_over_total,
      cross_check_total_row: draft.cross_check_total_row,
      multi_manifest_mode: draft.multi_manifest_mode,
      column_cubes: draft.column_cubes,
      notes: draft.notes,
    }),
    [draft]
  );

  const handleSwitchScopeTab = (nextTab: 'DAILY' | 'SUMMARY' | 'ROUTES') => {
    setActiveTab(nextTab);
    if (nextTab === 'DAILY' || nextTab === 'SUMMARY') {
      const list = nextTab === 'SUMMARY' ? summaryStrategies : dailyStrategies;
      if (list.length > 0) {
        setDraft(strategyToDraft(list[0]));
      } else {
        setDraft(makeEmptyDraft(nextTab));
      }
      setDetectedSampleHint(null);
    }
  };

  const handleNewStrategy = () => {
    const scope: StrategyScope = activeTab === 'SUMMARY' ? 'SUMMARY' : 'DAILY';
    setDraft(makeEmptyDraft(scope));
    setDetectedSampleHint(null);
  };

  const handleToggleLinkedManifestType = (typeRow: ManifestTypeRef) => {
    setDraft((prev) => {
      const exists = prev.linked_manifest_types.some(
        (t) => t.toLowerCase() === typeRow.name.toLowerCase()
      );
      const nextTypes = exists
        ? prev.linked_manifest_types.filter(
            (t) => t.toLowerCase() !== typeRow.name.toLowerCase()
          )
        : [...prev.linked_manifest_types, typeRow.name];

      let nextManifestKws = prev.manifest_name_keywords;
      if (!exists && Array.isArray(typeRow.match_keywords) && typeRow.match_keywords.length > 0) {
        const curArr = prev.manifest_name_keywords
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        for (const kw of typeRow.match_keywords) {
          const clean = String(kw || '').trim();
          if (clean && !curArr.some((x) => x.toLowerCase() === clean.toLowerCase())) {
            curArr.push(clean);
          }
        }
        nextManifestKws = curArr.join(', ');
      }

      return {
        ...prev,
        linked_manifest_types: nextTypes,
        manifest_name_keywords: nextManifestKws,
      };
    });
  };

  const handleApplyDetectedMetadata = () => {
    if (!detectedSampleHint) return;
    setDraft((prev) => {
      const existingTitles = prev.report_title_keywords
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      if (
        detectedSampleHint.reportTitle &&
        !existingTitles.some(
          (t) => t.toLowerCase() === detectedSampleHint.reportTitle.toLowerCase()
        )
      ) {
        existingTitles.push(detectedSampleHint.reportTitle);
      }

      const existingHeaders = prev.required_headers
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const suggestedHeaders =
        existingHeaders.length > 0
          ? existingHeaders
          : detectedSampleHint.detectedHeaders.slice(0, 4);

      return {
        ...prev,
        name: prev.name || `${prev.strategy_scope}: ${detectedSampleHint.reportTitle.slice(0, 40)}`,
        report_title_keywords: existingTitles.join(', '),
        required_headers: suggestedHeaders.join(', '),
      };
    });
    showMessage('Applied detected report title & header signatures to form.', 'success');
  };

  const handleSaveStrategy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.name.trim()) {
      showMessage('Please enter a Strategy Name.', 'error');
      return;
    }

    setIsSaving(true);
    try {
      const res = await fetch('/api/automation/gdt-v2/strategies', {
        method: 'POST',
        headers: { ...buildAuthHeaders(), 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({
          action: 'save_strategy',
          payload: draft,
        }),
      });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save strategy.');

      showMessage(data.message || 'Strategy saved successfully!', 'success');
      await fetchStudioData(data.strategy?.id || draft.id);
    } catch (err: any) {
      showMessage(err?.message || 'Could not save strategy.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleQuickSaveRoute = async (payload: {
    route_scope: 'STRATEGY_DEFAULT' | 'MANIFEST_OVERRIDE';
    strategy_id: string | null;
    manifest_id: string | null;
    raw_column_name: string;
    product_id: string;
    apply_to_previous_records: boolean;
    also_attach_dp_manifest: boolean;
  }) => {
    const res = await fetch('/api/automation/gdt-v2/strategies', {
      method: 'POST',
      headers: { ...buildAuthHeaders(), 'Content-Type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify({
        action: 'save_product_route',
        payload,
      }),
    });
    if (res.status === 401) {
      window.location.replace('/login');
      return;
    }
    const data = await res.json();
    if (!res.ok) {
      showMessage(data.error || 'Failed to save product route.', 'error');
      return;
    }
    showMessage(data.message || 'Product route saved!', 'success');
    await fetchStudioData(draft.id);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      const action =
        deleteTarget.kind === 'strategy' ? 'delete_strategy' : 'delete_product_route';
      const res = await fetch('/api/automation/gdt-v2/strategies', {
        method: 'POST',
        headers: { ...buildAuthHeaders(), 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({
          action,
          payload: { id: deleteTarget.id },
        }),
      });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Delete failed.');

      const deletedStrategyId = deleteTarget.kind === 'strategy' ? deleteTarget.id : null;
      setDeleteTarget(null);
      showMessage(data.message || 'Deleted successfully.', 'success');
      await fetchStudioData(deletedStrategyId && draft.id === deletedStrategyId ? null : draft.id);
    } catch (err: any) {
      showMessage(err?.message || 'Delete failed.', 'error');
    } finally {
      setIsDeleting(false);
    }
  };

  const productById = useMemo(() => {
    const map: Record<string, ProductRef> = {};
    for (const p of products) map[p.id] = p;
    return map;
  }, [products]);

  const strategyById = useMemo(() => {
    const map: Record<string, GdtStrategyRecord> = {};
    for (const s of strategies) map[s.id] = s;
    return map;
  }, [strategies]);

  const manifestById = useMemo(() => {
    const map: Record<string, MasterManifestRef> = {};
    for (const m of manifests) map[m.id] = m;
    return map;
  }, [manifests]);

  const defaultProdCountByTypeId = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const dp of typeDefaultProducts) {
      counts[dp.manifest_type_id] = (counts[dp.manifest_type_id] || 0) + 1;
    }
    return counts;
  }, [typeDefaultProducts]);

  const filteredRoutes = useMemo(() => {
    const q = routeSearch.trim().toLowerCase();
    return routes.filter((r) => {
      if (routeScopeFilter !== 'ALL' && r.route_scope !== routeScopeFilter) return false;
      if (!q) return true;
      const prod = productById[r.product_id];
      const strat = r.strategy_id ? strategyById[r.strategy_id] : null;
      const man = r.manifest_id ? manifestById[r.manifest_id] : null;
      return (
        r.raw_column_name.toLowerCase().includes(q) ||
        (prod?.name || '').toLowerCase().includes(q) ||
        (prod?.code || '').toLowerCase().includes(q) ||
        (strat?.name || '').toLowerCase().includes(q) ||
        (man?.title || '').toLowerCase().includes(q)
      );
    });
  }, [routes, routeSearch, routeScopeFilter, productById, strategyById, manifestById]);

  const activeHhDesc =
    HH_RULE_OPTIONS.find((o) => o.value === draft.hh_rule_mode)?.desc || '';

  return (
    <div className="min-h-screen bg-slate-100/80 text-slate-800 pb-12">
      {/* Floating Toast */}
      {msg.text && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-[130] w-[92%] max-w-lg animate-in slide-in-from-top-2">
          <div
            className={`px-4 py-3 rounded-2xl shadow-2xl border border-white/20 text-white text-xs sm:text-sm font-extrabold flex items-center justify-between gap-2 ${
              msg.type === 'error'
                ? 'bg-gradient-to-r from-rose-600 via-red-600 to-orange-500'
                : 'bg-gradient-to-r from-emerald-600 via-teal-500 to-cyan-500'
            }`}
          >
            <div className="flex items-center gap-2">
              {msg.type === 'error' ? <XCircle size={17} /> : <CheckCircle2 size={17} />}
              <span>{msg.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setMsg({ text: '', type: '' })}
              className="font-black text-white/80 hover:text-white cursor-pointer"
            >
              ✕
            </button>
          </div>
        </div>
      )}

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
            <div className="w-9 h-9 rounded-xl bg-cyan-500/25 border border-cyan-400/50 flex items-center justify-center text-cyan-300 shrink-0">
              <Boxes size={20} />
            </div>
            <div className="min-w-0">
              <h1 className="text-base sm:text-xl font-black tracking-tight truncate">
                GDT Visual Cube Strategy &amp; Product Routing Studio
              </h1>
              <p className="text-[11px] text-indigo-200/85 font-semibold hidden md:block truncate">
                Build strategies directly from Live GDT Server, Saved Scans, or Excel — with
                Combined DP-Manifest Links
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
              onClick={() => fetchStudioData(draft.id)}
              disabled={isLoading}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white text-xs font-extrabold disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw size={13} className={isLoading ? 'animate-spin' : ''} />
              <span>Refresh</span>
            </button>
            <Link
              href="/automation/gdt-v2"
              className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black"
            >
              GDT V2 Workspace
            </Link>
            <Link
              href="/automation/dp-manifests"
              className="px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-white text-xs font-bold"
            >
              DP Manifest Maker
            </Link>
          </div>
        </div>
      </header>

      <div className="max-w-[1660px] mx-auto p-3.5 sm:p-5 space-y-4">
        {/* Top 3-Tab Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-300 pb-2.5">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => handleSwitchScopeTab('DAILY')}
              className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-black transition inline-flex items-center gap-2 cursor-pointer ${
                activeTab === 'DAILY'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <span>1. Daily Report Strategies</span>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] ${
                  activeTab === 'DAILY'
                    ? 'bg-white/20 text-white'
                    : 'bg-emerald-50 text-emerald-800'
                }`}
              >
                {dailyStrategies.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleSwitchScopeTab('SUMMARY')}
              className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-black transition inline-flex items-center gap-2 cursor-pointer ${
                activeTab === 'SUMMARY'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <span>2. Summary / Monthly Strategies</span>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] ${
                  activeTab === 'SUMMARY'
                    ? 'bg-white/20 text-white'
                    : 'bg-indigo-50 text-indigo-800'
                }`}
              >
                {summaryStrategies.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleSwitchScopeTab('ROUTES')}
              className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-black transition inline-flex items-center gap-2 cursor-pointer ${
                activeTab === 'ROUTES'
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Link2 size={14} />
              <span>3. Saved Product Routes &amp; Overrides</span>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] ${
                  activeTab === 'ROUTES' ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-700'
                }`}
              >
                {routes.length}
              </span>
            </button>
          </div>

          {activeTab !== 'ROUTES' && (
            <button
              type="button"
              onClick={handleNewStrategy}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black shadow-xs cursor-pointer"
            >
              <Plus size={14} />
              <span>New {activeTab === 'SUMMARY' ? 'Summary' : 'Daily'} Strategy</span>
            </button>
          )}
        </div>

        {/* TAB 1 & 2: STRATEGY LIST + VISUAL CUBE EDITOR */}
        {activeTab !== 'ROUTES' ? (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
            {/* LEFT SIDEBAR (4 cols): Configured Strategies */}
            <div className="xl:col-span-4 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between">
                <div>
                  <h2 className="text-xs font-black uppercase tracking-wider">
                    {activeTab === 'SUMMARY'
                      ? `Summary Strategies (${summaryStrategies.length})`
                      : `Daily Strategies (${dailyStrategies.length})`}
                  </h2>
                  <p className="text-[10.5px] text-slate-300 mt-0.5">
                    Evaluated by Linked Manifest Type first, then Priority
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleNewStrategy}
                  className="px-2.5 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-[11px] cursor-pointer"
                >
                  + Add
                </button>
              </div>

              {isLoading ? (
                <div className="p-10 text-center text-slate-400 flex flex-col items-center gap-2">
                  <Loader2 size={22} className="animate-spin text-indigo-600" />
                  <span className="text-xs font-bold">Loading strategies...</span>
                </div>
              ) : visibleScopeStrategies.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500 space-y-2">
                  <p className="font-bold">No {activeTab.toLowerCase()} strategies configured yet.</p>
                  <button
                    type="button"
                    onClick={handleNewStrategy}
                    className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-bold cursor-pointer"
                  >
                    + Create First Strategy
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 max-h-[78vh] overflow-y-auto custom-scrollbar">
                  {visibleScopeStrategies.map((st) => {
                    const isSelected = draft.id === st.id;
                    const linkedRoutesCount = routes.filter(
                      (r) => r.route_scope === 'STRATEGY_DEFAULT' && r.strategy_id === st.id
                    ).length;
                    const combinedLinksCount = (st.column_cubes || []).filter(
                      (c) => c.role === 'PRODUCT_LINK'
                    ).length;

                    return (
                      <div
                        key={st.id}
                        onClick={() => {
                          setDraft(strategyToDraft(st));
                          setDetectedSampleHint(null);
                        }}
                        className={`p-3.5 cursor-pointer transition space-y-2 ${
                          isSelected
                            ? 'bg-indigo-50/80 border-l-4 border-l-indigo-600'
                            : 'hover:bg-slate-50 border-l-4 border-l-transparent'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5 mb-1">
                              <span className="text-[10px] font-mono font-black px-1.5 py-0.5 rounded bg-slate-900 text-amber-300">
                                P{st.priority}
                              </span>
                              <span
                                className={`text-[9.5px] font-black px-2 py-0.5 rounded-full uppercase ${
                                  st.is_active
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-slate-200 text-slate-600'
                                }`}
                              >
                                {st.is_active ? 'Active' : 'Paused'}
                              </span>
                              {st.multi_manifest_mode && (
                                <span className="text-[9.5px] font-black px-2 py-0.5 rounded-full bg-amber-100 text-amber-900">
                                  Multi-Manifest
                                </span>
                              )}
                            </div>
                            <h3 className="text-xs sm:text-sm font-black text-slate-900 leading-snug">
                              {st.name}
                            </h3>
                          </div>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setDeleteTarget({
                                kind: 'strategy',
                                id: st.id,
                                label: st.name,
                              });
                            }}
                            title="Delete strategy"
                            className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 shrink-0 cursor-pointer"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>

                        {Array.isArray(st.linked_manifest_types) &&
                          st.linked_manifest_types.length > 0 && (
                            <div className="flex flex-wrap gap-1">
                              {st.linked_manifest_types.map((mt, idx) => (
                                <span
                                  key={idx}
                                  className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-900 border border-indigo-200"
                                >
                                  🔗 Type: {mt}
                                </span>
                              ))}
                            </div>
                          )}

                        <div className="flex flex-wrap gap-1 text-[10px]">
                          <span className="px-2 py-0.5 rounded bg-violet-50 text-violet-800 border border-violet-200 font-bold">
                            HH: {st.hh_rule_mode}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold">
                            {linkedRoutesCount} Col Routed
                          </span>
                          {combinedLinksCount > 0 && (
                            <span className="px-2 py-0.5 rounded bg-cyan-50 text-cyan-800 border border-cyan-200 font-bold">
                              {combinedLinksCount} Combined Link(s)
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* RIGHT WORKSPACE (8 cols): Strategy Form + Visual Cube Board */}
            <div className="xl:col-span-8 space-y-4">
              <form
                onSubmit={handleSaveStrategy}
                className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden"
              >
                <div className="px-4 py-3 bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider">
                    <Sparkles size={14} className="text-amber-300" />
                    <span>
                      {draft.id
                        ? `Editing Strategy: ${draft.name}`
                        : `Create New ${draft.strategy_scope} Strategy`}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    {detectedSampleHint && (
                      <button
                        type="button"
                        onClick={handleApplyDetectedMetadata}
                        className="px-2.5 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-[11px] font-black cursor-pointer"
                      >
                        ⚡ Auto-Fill From Sample
                      </button>
                    )}
                    <button
                      type="submit"
                      disabled={isSaving}
                      className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black shadow-sm disabled:opacity-50 cursor-pointer"
                    >
                      {isSaving ? (
                        <Loader2 size={14} className="animate-spin" />
                      ) : (
                        <Save size={14} />
                      )}
                      <span>{isSaving ? 'Saving...' : 'Save Strategy'}</span>
                    </button>
                  </div>
                </div>

                <div className="p-4 space-y-4 text-xs">
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                    <div className="md:col-span-5">
                      <label className="block font-black text-slate-700 uppercase text-[10px] mb-1">
                        Strategy Name *
                      </label>
                      <input
                        type="text"
                        required
                        value={draft.name}
                        onChange={(e) => setDraft((p) => ({ ...p, name: e.target.value }))}
                        placeholder="e.g. Daily: Pressure Cooker Multi-Size"
                        className="w-full px-3 py-2 border-2 border-slate-200 rounded-xl font-bold text-slate-900 outline-none focus:border-indigo-500"
                      />
                    </div>

                    <div className="md:col-span-2">
                      <label className="block font-black text-slate-700 uppercase text-[10px] mb-1">
                        Scope
                      </label>
                      <select
                        value={draft.strategy_scope}
                        onChange={(e) => {
                          const nextScope = e.target.value as StrategyScope;
                          setDraft((p) => ({
                            ...p,
                            strategy_scope: nextScope,
                            report_category:
                              nextScope === 'SUMMARY' ? 'summary_reporting' : 'daily_reporting',
                          }));
                        }}
                        className="w-full px-2.5 py-2 border-2 border-slate-200 rounded-xl bg-white font-bold cursor-pointer"
                      >
                        <option value="DAILY">DAILY</option>
                        <option value="SUMMARY">SUMMARY</option>
                      </select>
                    </div>

                    <div className="md:col-span-3">
                      <label className="block font-black text-slate-700 uppercase text-[10px] mb-1">
                        Manifest Category
                      </label>
                      <select
                        value={draft.report_category}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            report_category: e.target.value as ReportCategoryV2,
                          }))
                        }
                        className="w-full px-2.5 py-2 border-2 border-slate-200 rounded-xl bg-white font-bold cursor-pointer"
                      >
                        {REPORT_CATEGORY_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="md:col-span-2">
                      <label className="block font-black text-slate-700 uppercase text-[10px] mb-1">
                        Priority
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={999}
                        value={draft.priority}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            priority: parseInt(e.target.value || '50', 10) || 50,
                          }))
                        }
                        className="w-full px-3 py-2 border-2 border-slate-200 rounded-xl font-mono font-bold text-center"
                      />
                    </div>
                  </div>

                  {/* COMBINED LINK TO DP-MANIFESTS MANIFEST TYPES */}
                  <div className="p-3.5 rounded-xl bg-indigo-50/70 border-2 border-indigo-200 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="font-black text-indigo-950 uppercase text-[10.5px] flex items-center gap-1.5">
                        <GitBranch size={13} className="text-indigo-600" />
                        <span>
                          Combined Link: Connect to DP-Manifest Types (Auto-syncs with Category
                          Board Drag-Drop)
                        </span>
                      </label>
                      <span className="text-[10px] font-bold text-indigo-700">
                        {draft.linked_manifest_types.length} linked
                      </span>
                    </div>

                    {manifestTypes.length === 0 ? (
                      <p className="text-[11px] text-slate-500 italic">
                        No Manifest Types found in DP Manifest Maker yet.
                      </p>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {manifestTypes.map((mt) => {
                          const isLinked = draft.linked_manifest_types.some(
                            (x) => x.toLowerCase() === mt.name.toLowerCase()
                          );
                          const prodCnt = defaultProdCountByTypeId[mt.id] || 0;
                          return (
                            <button
                              key={mt.id}
                              type="button"
                              onClick={() => handleToggleLinkedManifestType(mt)}
                              className={`px-3 py-1.5 rounded-xl border text-[11px] font-extrabold transition cursor-pointer inline-flex items-center gap-1.5 ${
                                isLinked
                                  ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                                  : 'bg-white text-slate-700 border-indigo-200 hover:bg-indigo-100/70'
                              }`}
                            >
                              <span>{isLinked ? '✓' : '+'}</span>
                              <span>{mt.name}</span>
                              <span
                                className={`text-[9.5px] px-1.5 py-0.5 rounded-full ${
                                  isLinked
                                    ? 'bg-white/20 text-white'
                                    : 'bg-slate-100 text-slate-600'
                                }`}
                              >
                                {prodCnt} item{prodCnt === 1 ? '' : 's'}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                    <p className="text-[10.5px] text-indigo-800 font-medium">
                      Whenever you drag a manifest into any linked category on{' '}
                      <strong>DP Manifest Maker</strong>, GDT V2 automatically uses this strategy
                      and prioritizes its default warehouse products in Smart Suggestions &amp; Step
                      2B.
                    </p>
                  </div>

                  {/* Recognition Signatures */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1">
                    <div>
                      <label className="block font-black text-slate-700 uppercase text-[10px] mb-1">
                        Report Title Keywords (comma-sep)
                      </label>
                      <input
                        type="text"
                        value={draft.report_title_keywords}
                        onChange={(e) =>
                          setDraft((p) => ({ ...p, report_title_keywords: e.target.value }))
                        }
                        placeholder="e.g. Pressure Cooker, Monthly Report"
                        className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono text-[11px]"
                      />
                    </div>

                    <div>
                      <label className="block font-black text-slate-700 uppercase text-[10px] mb-1">
                        Manifest Name Keywords (comma-sep)
                      </label>
                      <input
                        type="text"
                        value={draft.manifest_name_keywords}
                        onChange={(e) =>
                          setDraft((p) => ({ ...p, manifest_name_keywords: e.target.value }))
                        }
                        placeholder="e.g. NFI_BIE, LPGREP, SolarLamp"
                        className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono text-[11px]"
                      />
                    </div>

                    <div>
                      <label className="block font-black text-slate-700 uppercase text-[10px] mb-1">
                        Required Headers (comma-sep)
                      </label>
                      <input
                        type="text"
                        value={draft.required_headers}
                        onChange={(e) =>
                          setDraft((p) => ({ ...p, required_headers: e.target.value }))
                        }
                        placeholder="e.g. Distribution Date, # of HHs, 5L"
                        className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono text-[11px]"
                      />
                    </div>
                  </div>

                  {/* HH Rule + Behavior Toggles */}
                  <div className="p-3.5 rounded-xl bg-violet-50/60 border border-violet-200 space-y-2.5">
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                      <div className="md:col-span-6">
                        <label className="block font-black text-violet-950 uppercase text-[10px] mb-1">
                          HH Calculation Rule
                        </label>
                        <select
                          value={draft.hh_rule_mode}
                          onChange={(e) =>
                            setDraft((p) => ({ ...p, hh_rule_mode: e.target.value as HhRuleMode }))
                          }
                          className="w-full px-3 py-2 border-2 border-violet-300 rounded-xl bg-white font-bold text-slate-900 cursor-pointer"
                        >
                          {HH_RULE_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="md:col-span-6 flex flex-wrap gap-x-4 gap-y-2 pt-3 md:pt-4">
                        <label className="inline-flex items-center gap-1.5 font-bold text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={draft.forward_fill_dates}
                            onChange={(e) =>
                              setDraft((p) => ({ ...p, forward_fill_dates: e.target.checked }))
                            }
                            className="accent-indigo-600"
                          />
                          <span>Forward-fill Merged Dates</span>
                        </label>

                        <label className="inline-flex items-center gap-1.5 font-bold text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={draft.cross_check_total_row}
                            onChange={(e) =>
                              setDraft((p) => ({ ...p, cross_check_total_row: e.target.checked }))
                            }
                            className="accent-emerald-600"
                          />
                          <span>Cross-check Total Row</span>
                        </label>

                        <label className="inline-flex items-center gap-1.5 font-bold text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={draft.multi_manifest_mode}
                            onChange={(e) =>
                              setDraft((p) => ({ ...p, multi_manifest_mode: e.target.checked }))
                            }
                            className="accent-amber-600"
                          />
                          <span>Multi-Manifest Rows</span>
                        </label>

                        <label className="inline-flex items-center gap-1.5 font-bold text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={draft.is_active}
                            onChange={(e) =>
                              setDraft((p) => ({ ...p, is_active: e.target.checked }))
                            }
                            className="accent-emerald-600"
                          />
                          <span>Active</span>
                        </label>
                      </div>
                    </div>
                    <p className="text-[11px] font-semibold text-violet-900">{activeHhDesc}</p>
                  </div>

                  <div>
                    <label className="block font-black text-slate-700 uppercase text-[10px] mb-1">
                      Notes (Optional)
                    </label>
                    <input
                      type="text"
                      value={draft.notes}
                      onChange={(e) => setDraft((p) => ({ ...p, notes: e.target.value }))}
                      placeholder="Short note about this GDT report layout..."
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl font-medium"
                    />
                  </div>
                </div>
              </form>

              {/* VISUAL DRAG-AND-DROP CUBE BOARD + LIVE SERVER SAMPLE PICKER + COMBINED LINKS */}
              <VisualCubeBoard
                strategy={selectedStrategyObj || liveStrategyPreviewObj}
                cubes={draft.column_cubes}
                onChangeCubes={(nextCubes) =>
                  setDraft((prev) => ({ ...prev, column_cubes: nextCubes }))
                }
                routes={routes}
                manifests={manifests}
                products={products}
                linkedManifestTypes={draft.linked_manifest_types}
                manifestTypes={manifestTypes}
                typeDefaultProducts={typeDefaultProducts}
                todayGmt6={todayGmt6}
                sites={sites}
                catalogReports={catalogReports}
                workers={workers}
                onQuickSaveRoute={handleQuickSaveRoute}
                onSampleMetadataDetected={(meta) => setDetectedSampleHint(meta)}
              />
            </div>
          </div>
        ) : (
          /* TAB 3: ALL SAVED PRODUCT ROUTES & MANIFEST OVERRIDES */
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-4 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-black text-slate-900 uppercase tracking-wide flex items-center gap-2">
                  <FileSpreadsheet size={16} className="text-indigo-600" />
                  <span>2-Tier Product Routing Registry ({filteredRoutes.length})</span>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Manifest Overrides always take priority over Strategy Defaults whenever a product
                  model changes for a specific manifest.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={routeScopeFilter}
                  onChange={(e) => setRouteScopeFilter(e.target.value as any)}
                  className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold cursor-pointer"
                >
                  <option value="ALL">All Scopes ({routes.length})</option>
                  <option value="STRATEGY_DEFAULT">Strategy Default Only</option>
                  <option value="MANIFEST_OVERRIDE">Manifest Override Only</option>
                </select>

                <div className="relative">
                  <Search
                    size={13}
                    className="text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  />
                  <input
                    type="text"
                    value={routeSearch}
                    onChange={(e) => setRouteSearch(e.target.value)}
                    placeholder="Search column, product, manifest..."
                    className="pl-8 pr-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold w-60"
                  />
                </div>
              </div>
            </div>

            {filteredRoutes.length === 0 ? (
              <div className="p-12 text-center text-xs text-slate-500 space-y-1.5">
                <p className="text-2xl">🔗</p>
                <p className="font-bold text-slate-700">No product routes saved yet.</p>
                <p>
                  Open any Daily or Summary strategy, click a Product Cube, and connect it to a
                  Warehouse Product.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto custom-scrollbar">
                <table className="w-full text-left border-collapse text-xs min-w-[820px]">
                  <thead className="bg-slate-100 border-b border-slate-200 text-[10px] font-black text-slate-600 uppercase">
                    <tr>
                      <th className="py-3 px-4 w-36">Scope</th>
                      <th className="py-3 px-4">Strategy / Specific Manifest</th>
                      <th className="py-3 px-4">GDT Column Header</th>
                      <th className="py-3 px-4">Connected Warehouse Product</th>
                      <th className="py-3 px-4 text-right w-20">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredRoutes.map((r) => {
                      const prod = productById[r.product_id];
                      const strat = r.strategy_id ? strategyById[r.strategy_id] : null;
                      const man = r.manifest_id ? manifestById[r.manifest_id] : null;
                      const isOverride = r.route_scope === 'MANIFEST_OVERRIDE';

                      return (
                        <tr key={r.id} className="hover:bg-slate-50">
                          <td className="py-3 px-4">
                            <span
                              className={`text-[10px] font-black px-2 py-0.5 rounded-full border ${
                                isOverride
                                  ? 'bg-purple-50 text-purple-800 border-purple-300'
                                  : 'bg-emerald-50 text-emerald-800 border-emerald-300'
                              }`}
                            >
                              {isOverride ? 'Manifest Override' : 'Strategy Default'}
                            </span>
                          </td>
                          <td className="py-3 px-4 font-bold text-slate-800">
                            {isOverride
                              ? man?.title || r.manifest_id
                              : strat?.name || r.strategy_id}
                          </td>
                          <td className="py-3 px-4">
                            <span className="font-mono font-bold px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-800">
                              {r.raw_column_name}
                            </span>
                          </td>
                          <td className="py-3 px-4 font-extrabold text-emerald-800">
                            {prod ? `${prod.name}${prod.code ? ` [${prod.code}]` : ''}` : r.product_id}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <button
                              type="button"
                              onClick={() =>
                                setDeleteTarget({
                                  kind: 'route',
                                  id: r.id,
                                  label: `${r.raw_column_name} → ${prod?.name || 'Product'}`,
                                })
                              }
                              className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                              title="Remove route"
                            >
                              <Trash2 size={14} />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {/* EXPLICIT DELETE CONFIRMATION MODAL */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-[130] flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-4"
          onClick={() => !isDeleting && setDeleteTarget(null)}
        >
          <div
            className="bg-white w-full max-w-sm rounded-2xl shadow-2xl border border-rose-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-rose-50 border-b border-rose-200 flex items-center justify-between">
              <div className="flex items-center gap-2 text-rose-900 font-black text-sm">
                <AlertTriangle size={16} />
                <span>Confirm Delete</span>
              </div>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setDeleteTarget(null)}
                className="text-rose-700 font-bold cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs text-slate-700">
              <p>
                Are you sure you want to delete this{' '}
                <strong>{deleteTarget.kind === 'strategy' ? 'Strategy' : 'Product Route'}</strong>?
              </p>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 font-bold text-slate-900 break-words">
                {deleteTarget.label}
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => setDeleteTarget(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 bg-white font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={handleConfirmDelete}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-black disabled:opacity-50 cursor-pointer"
                >
                  {isDeleting ? 'Deleting...' : 'Yes, Delete'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}