'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  Database,
  KeyRound,
  Loader2,
  Lock,
  Package,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Users,
  Warehouse,
  X,
  XCircle,
} from 'lucide-react';

type CategoryKey = 'ALL' | 'Warehouse' | 'Distribution Point' | 'Catalog' | 'Admin Panel';

interface DatasetDefinition {
  key: string;
  category: 'Warehouse' | 'Distribution Point' | 'Catalog' | 'Admin Panel';
  label: string;
  description: string;
  supportsDateRange: boolean;
  dangerLevel: 'medium' | 'high' | 'critical';
  subSteps: string[];
}

interface PreviewTableCount {
  table: string;
  count: number;
  note?: string;
}

interface StepPlanItem {
  step_key: string;
  label: string;
  estimated_rows: number;
  tables: PreviewTableCount[];
}

interface PreviewResult {
  dataset: DatasetDefinition;
  use_range: boolean;
  start_date: string | null;
  end_date: string | null;
  steps: StepPlanItem[];
  total_estimated_rows: number;
}

interface ExecutionStepState {
  step_key: string;
  label: string;
  status: 'pending' | 'running' | 'done' | 'error';
  deleted_rows: number;
  breakdown: { table: string; deleted: number }[];
  error?: string;
}

interface WipeLogRecord {
  id: string;
  category: string;
  dataset_key: string;
  dataset_label: string;
  date_filter_mode: string;
  start_date: string | null;
  end_date: string | null;
  total_deleted_rows: number;
  table_breakdown: { table: string; deleted: number }[];
  status: string;
  error_message: string | null;
  executed_by_name: string;
  executed_by_email: string | null;
  ip_address: string | null;
  created_at: string;
}

function getTodayGmt6(): string {
  const nowGmt6 = new Date(Date.now() + 6 * 60 * 60 * 1000);
  const yyyy = nowGmt6.getUTCFullYear();
  const mm = String(nowGmt6.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(nowGmt6.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function getMonthStartGmt6(): string {
  const today = getTodayGmt6();
  return `${today.slice(0, 7)}-01`;
}

function formatGmt6DateTime(iso?: string | null): string {
  if (!iso) return '-';
  try {
    const dt = new Date(iso);
    if (isNaN(dt.getTime())) return String(iso);
    return (
      dt.toLocaleString('en-GB', {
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
    return String(iso);
  }
}

function getCategoryStyle(category: string): {
  badge: string;
  border: string;
  iconBg: string;
} {
  switch (category) {
    case 'Warehouse':
      return {
        badge: 'bg-indigo-100 text-indigo-800 border-indigo-200',
        border: 'border-l-indigo-600',
        iconBg: 'bg-indigo-50 text-indigo-700 border-indigo-200',
      };
    case 'Distribution Point':
      return {
        badge: 'bg-emerald-100 text-emerald-800 border-emerald-200',
        border: 'border-l-emerald-600',
        iconBg: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      };
    case 'Catalog':
      return {
        badge: 'bg-amber-100 text-amber-900 border-amber-200',
        border: 'border-l-amber-500',
        iconBg: 'bg-amber-50 text-amber-700 border-amber-200',
      };
    default:
      return {
        badge: 'bg-rose-100 text-rose-800 border-rose-200',
        border: 'border-l-rose-600',
        iconBg: 'bg-rose-50 text-rose-700 border-rose-200',
      };
  }
}

function renderCategoryIcon(category: string, size = 16) {
  switch (category) {
    case 'Warehouse':
      return <Warehouse size={size} />;
    case 'Distribution Point':
      return <Database size={size} />;
    case 'Catalog':
      return <Package size={size} />;
    case 'Admin Panel':
      return <Users size={size} />;
    default:
      return <ShieldAlert size={size} />;
  }
}

export default function DatabaseForceDeletePage() {
  const [loading, setLoading] = useState(true);
  const [accessDenied, setAccessDenied] = useState(false);
  const [datasets, setDatasets] = useState<DatasetDefinition[]>([]);
  const [recentLogs, setRecentLogs] = useState<WipeLogRecord[]>([]);
  const [pwdStatus, setPwdStatus] = useState<{
    configured: boolean;
    updated_at: string | null;
    updated_by_email: string | null;
  }>({ configured: true, updated_at: null, updated_by_email: null });

  // Selection & Date Filter State
  const [activeCategory, setActiveCategory] = useState<CategoryKey>('ALL');
  const [selectedDatasetKey, setSelectedDatasetKey] = useState<string>('');
  const [dateFilterMode, setDateFilterMode] = useState<'all' | 'range'>('all');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [logSearch, setLogSearch] = useState<string>('');

  // Toast Notification
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // 2-Step Double-Check & Live Progress Modal
  const [previewLoading, setPreviewLoading] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [modalPhase, setModalPhase] = useState<'preview' | 'auth' | 'running' | 'done'>('preview');
  const [previewData, setPreviewData] = useState<PreviewResult | null>(null);
  const [isIrreversibleChecked, setIsIrreversibleChecked] = useState(false);
  const [masterPwdInput, setMasterPwdInput] = useState('');
  const [confirmWordInput, setConfirmWordInput] = useState('');
  const [modalError, setModalError] = useState('');

  // Live Step-by-Step Progress State
  const [execSteps, setExecSteps] = useState<ExecutionStepState[]>([]);
  const [progressPct, setProgressPct] = useState<number>(0);
  const [finalSummary, setFinalSummary] = useState<{
    status: 'completed' | 'failed';
    totalDeleted: number;
    breakdown: { table: string; deleted: number }[];
    errorMsg?: string;
  } | null>(null);

  // Common Master Password Change Modal
  const [changePwdOpen, setChangePwdOpen] = useState(false);
  const [oldMasterPwd, setOldMasterPwd] = useState('');
  const [newMasterPwd, setNewMasterPwd] = useState('');
  const [confirmNewMasterPwd, setConfirmNewMasterPwd] = useState('');
  const [pwdModalError, setPwdModalError] = useState('');
  const [savingMasterPwd, setSavingMasterPwd] = useState(false);

  const showNotice = (type: 'ok' | 'err', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 5500);
  };

  const loadConsoleData = useCallback(async () => {
    setLoading(true);
    setAccessDenied(false);
    try {
      const res = await fetch('/api/admin/force-delete', { cache: 'no-store' });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      if (res.status === 403) {
        setAccessDenied(true);
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load force delete console.');

      setDatasets(data.datasets || []);
      setRecentLogs(data.recent_logs || []);
      if (data.master_password_status) setPwdStatus(data.master_password_status);
    } catch (err: any) {
      showNotice('err', err?.message || 'Unable to load force delete console.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setStartDate(getMonthStartGmt6());
    setEndDate(getTodayGmt6());
    loadConsoleData();
  }, [loadConsoleData]);

  const selectedDataset = useMemo(
    () => datasets.find((d) => d.key === selectedDatasetKey) || null,
    [datasets, selectedDatasetKey]
  );

  // If dataset doesn't support date range, automatically reset mode to 'all'
  useEffect(() => {
    if (selectedDataset && !selectedDataset.supportsDateRange && dateFilterMode === 'range') {
      setDateFilterMode('all');
    }
  }, [selectedDataset, dateFilterMode]);

  const filteredDatasets = useMemo(() => {
    if (activeCategory === 'ALL') return datasets;
    return datasets.filter((d) => d.category === activeCategory);
  }, [datasets, activeCategory]);

  const categoryCounts = useMemo(() => {
    const counts: Record<CategoryKey, number> = {
      ALL: datasets.length,
      Warehouse: 0,
      'Distribution Point': 0,
      Catalog: 0,
      'Admin Panel': 0,
    };
    datasets.forEach((d) => {
      counts[d.category] = (counts[d.category] || 0) + 1;
    });
    return counts;
  }, [datasets]);

  const filteredLogs = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    if (!q) return recentLogs;
    return recentLogs.filter(
      (log) =>
        log.dataset_label.toLowerCase().includes(q) ||
        log.category.toLowerCase().includes(q) ||
        (log.executed_by_name || '').toLowerCase().includes(q) ||
        (log.executed_by_email || '').toLowerCase().includes(q) ||
        (log.ip_address || '').toLowerCase().includes(q)
    );
  }, [recentLogs, logSearch]);

  // Step 1: Fetch Live Dry-Run Preview from Server
  const handleInitiatePreview = async () => {
    if (!selectedDataset) {
      showNotice('err', 'Please select a dataset card first.');
      return;
    }
    const useRange = selectedDataset.supportsDateRange && dateFilterMode === 'range';
    if (useRange && (!startDate || !endDate || endDate < startDate)) {
      showNotice('err', 'Please select a valid Start Date and End Date.');
      return;
    }

    setPreviewLoading(true);
    setModalError('');
    try {
      const res = await fetch('/api/admin/force-delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({
          action: 'preview',
          payload: {
            dataset_key: selectedDataset.key,
            date_filter_mode: useRange ? 'range' : 'all',
            start_date: useRange ? startDate : null,
            end_date: useRange ? endDate : null,
          },
        }),
      });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Preview failed.');

      setPreviewData(data);
      setIsIrreversibleChecked(false);
      setMasterPwdInput('');
      setConfirmWordInput('');
      setFinalSummary(null);
      setProgressPct(0);
      setExecSteps(
        (data.steps || []).map((st: StepPlanItem) => ({
          step_key: st.step_key,
          label: st.label,
          status: 'pending',
          deleted_rows: 0,
          breakdown: [],
        }))
      );
      setModalPhase('preview');
      setModalOpen(true);
    } catch (err: any) {
      showNotice('err', err?.message || 'Failed to calculate deletion preview.');
    } finally {
      setPreviewLoading(false);
    }
  };

  // Step 2 -> Live Step-by-Step Execution with Progress Bar & Audit Log Recording
  const handleExecuteWipe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!previewData) return;
    setModalError('');

    if (!masterPwdInput.trim()) {
      setModalError('Please enter the Common Master Password.');
      return;
    }
    if (confirmWordInput.trim().toUpperCase() !== 'DELETE') {
      setModalError('Please type DELETE in uppercase to confirm.');
      return;
    }

    const totalSteps = previewData.steps.length;
    const initialStates: ExecutionStepState[] = previewData.steps.map((st) => ({
      step_key: st.step_key,
      label: st.label,
      status: 'pending',
      deleted_rows: 0,
      breakdown: [],
    }));

    setExecSteps(initialStates);
    setProgressPct(5);
    setModalPhase('running');

    const aggregatedBreakdown: { table: string; deleted: number }[] = [];
    let totalDeleted = 0;
    let failedError: string | null = null;

    for (let i = 0; i < totalSteps; i++) {
      const stepPlan = previewData.steps[i];
      setExecSteps((prev) =>
        prev.map((s, idx) => (idx === i ? { ...s, status: 'running' } : s))
      );

      try {
        const res = await fetch('/api/admin/force-delete', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          cache: 'no-store',
          body: JSON.stringify({
            action: 'execute_step',
            masterPassword: masterPwdInput,
            payload: {
              dataset_key: previewData.dataset.key,
              step_key: stepPlan.step_key,
              confirm_text: confirmWordInput.trim().toUpperCase(),
              date_filter_mode: previewData.use_range ? 'range' : 'all',
              start_date: previewData.start_date,
              end_date: previewData.end_date,
            },
          }),
        });

        if (res.status === 401) {
          window.location.replace('/login');
          return;
        }

        const data = await res.json();

        // ভুল মাস্টার পাসওয়ার্ড হলে সরাসরি Auth ধাপে ফেরত পাঠানো (কোনো আংশিক লগ নয়)
        if (res.status === 403 && i === 0) {
          setModalPhase('auth');
          setModalError(data.error || 'Incorrect Common Master Password!');
          setProgressPct(0);
          return;
        }

        if (!res.ok) {
          throw new Error(data.error || `Step "${stepPlan.label}" failed.`);
        }

        const stepDeleted = Number(data.deleted_rows) || 0;
        const stepBreakdown: { table: string; deleted: number }[] = Array.isArray(data.breakdown)
          ? data.breakdown
          : [];

        totalDeleted += stepDeleted;
        aggregatedBreakdown.push(...stepBreakdown);

        setExecSteps((prev) =>
          prev.map((s, idx) =>
            idx === i
              ? {
                  ...s,
                  status: 'done',
                  deleted_rows: stepDeleted,
                  breakdown: stepBreakdown,
                }
              : s
          )
        );

        const nextPct = Math.round(((i + 1) / totalSteps) * 92);
        setProgressPct(nextPct);
      } catch (err: any) {
        failedError = err?.message || 'Unexpected error during deletion.';
        setExecSteps((prev) =>
          prev.map((s, idx) =>
            idx === i ? { ...s, status: 'error', error: failedError || undefined } : s
          )
        );
        break;
      }
    }

    // Record Audit Log in database_wipe_logs
    try {
      await fetch('/api/admin/force-delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({
          action: 'record_log',
          masterPassword: masterPwdInput,
          payload: {
            dataset_key: previewData.dataset.key,
            date_filter_mode: previewData.use_range ? 'range' : 'all',
            start_date: previewData.start_date,
            end_date: previewData.end_date,
            total_deleted_rows: totalDeleted,
            table_breakdown: aggregatedBreakdown,
            status: failedError ? 'failed' : 'completed',
            error_message: failedError,
          },
        }),
      });
    } catch {
      // লগিং ব্যর্থ হলেও ফলাফল দেখাবে
    }

    setProgressPct(100);
    setFinalSummary({
      status: failedError ? 'failed' : 'completed',
      totalDeleted,
      breakdown: aggregatedBreakdown,
      errorMsg: failedError || undefined,
    });
    setModalPhase('done');
    await loadConsoleData();
  };

  // Change Common Master Password
  const handleSaveMasterPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdModalError('');
    if (newMasterPwd.trim().length < 6) {
      setPwdModalError('New Master Password must be at least 6 characters.');
      return;
    }
    if (newMasterPwd !== confirmNewMasterPwd) {
      setPwdModalError('New Master Password and Confirmation do not match.');
      return;
    }

    setSavingMasterPwd(true);
    try {
      const res = await fetch('/api/admin/master-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({
          action: 'change',
          currentPassword: oldMasterPwd,
          newPassword: newMasterPwd.trim(),
        }),
      });
      if (res.status === 401) {
        window.location.replace('/login');
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update Master Password.');

      setChangePwdOpen(false);
      setOldMasterPwd('');
      setNewMasterPwd('');
      setConfirmNewMasterPwd('');
      showNotice('ok', data.message || 'Common Master Password updated successfully!');
      await loadConsoleData();
    } catch (err: any) {
      setPwdModalError(err?.message || 'Could not update Master Password.');
    } finally {
      setSavingMasterPwd(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100/80 text-slate-800 pb-14">
      {/* Top Sticky Sporty Header */}
      <header className="bg-gradient-to-r from-slate-950 via-slate-900 to-rose-950 text-white border-b border-rose-900/50 px-4 md:px-6 py-4 sticky top-0 z-30 shadow-md">
        <div className="max-w-[1580px] mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => window.history.back()}
              className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition shrink-0"
              title="Go Back"
            >
              <ArrowLeft size={18} />
            </button>
            <div className="w-10 h-10 rounded-xl bg-rose-600/30 border border-rose-500/50 flex items-center justify-center text-rose-300 shrink-0">
              <ShieldAlert size={22} />
            </div>
            <div className="min-w-0">
              <h1 className="text-lg md:text-xl font-black tracking-tight truncate">
                Database Force Delete Console
              </h1>
              <p className="text-[11px] text-rose-200/90 font-semibold truncate">
                FK-Safe server-side purge with Live Preview, 2-Step Common Master Password &amp; Audit Log
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/database-management/backup"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold shadow-sm transition"
            >
              <Archive size={14} />
              <span>Backup &amp; Restore Center</span>
            </Link>

            <button
              type="button"
              onClick={() => {
                setPwdModalError('');
                setOldMasterPwd('');
                setNewMasterPwd('');
                setConfirmNewMasterPwd('');
                setChangePwdOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white text-xs font-extrabold transition"
            >
              <KeyRound size={14} className="text-amber-300" />
              <span>Common Master Password</span>
            </button>
          </div>
        </div>
      </header>

      <div className="max-w-[1580px] mx-auto p-3.5 sm:p-5 md:p-6 space-y-6">
        {/* Notice Banner */}
        {notice && (
          <div
            className={`px-4 py-3 rounded-xl text-xs sm:text-sm font-bold border flex items-center justify-between gap-2 shadow-sm ${
              notice.type === 'ok'
                ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                : 'bg-rose-50 border-rose-300 text-rose-900'
            }`}
          >
            <div className="flex items-center gap-2">
              {notice.type === 'ok' ? <CheckCircle2 size={18} /> : <XCircle size={18} />}
              <span>{notice.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="text-xs font-black opacity-70 hover:opacity-100"
            >
              ✕
            </button>
          </div>
        )}

        {accessDenied ? (
          <div className="bg-white border-2 border-dashed border-rose-300 rounded-3xl p-12 text-center space-y-3 shadow-sm">
            <div className="w-16 h-16 rounded-2xl bg-rose-100 text-rose-600 mx-auto flex items-center justify-center">
              <Lock size={32} />
            </div>
            <h2 className="text-lg font-black text-slate-900">Super Admin Access Required</h2>
            <p className="text-xs sm:text-sm text-slate-600 max-w-md mx-auto">
              Database Force Delete operations are strictly restricted to Super Admin / Admin
              accounts.
            </p>
          </div>
        ) : loading ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-14 text-center text-sm font-bold text-slate-500 flex items-center justify-center gap-2.5">
            <Loader2 className="animate-spin text-rose-600" size={20} />
            <span>Loading Force Delete Console &amp; Audit History...</span>
          </div>
        ) : (
          <>
            {/* Safety Advisory Banner */}
            <div className="rounded-2xl bg-gradient-to-r from-rose-600 via-red-600 to-rose-700 text-white p-4 sm:p-5 shadow-md border border-rose-400/50 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-start gap-3.5">
                <div className="w-11 h-11 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
                  <AlertTriangle size={22} className="text-amber-300" />
                </div>
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-amber-300 text-slate-950">
                      Destructive Zone
                    </span>
                    <span className="text-xs font-bold text-rose-100">
                      Protected by Unified Common Master Password
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm font-semibold text-white/95 leading-relaxed">
                    Take a fresh snapshot in{' '}
                    <Link
                      href="/database-management/backup"
                      className="underline decoration-amber-300 font-black text-amber-200 hover:text-white"
                    >
                      Backup &amp; Restore Center
                    </Link>{' '}
                    before purging production data. Admin &amp; Super Admin accounts are always
                    protected automatically.
                  </p>
                </div>
              </div>

              <div className="text-[11px] font-bold bg-black/25 px-3.5 py-2.5 rounded-xl border border-white/15 shrink-0">
                <p className="text-rose-200 uppercase text-[9.5px] tracking-wider">
                  Master Password Status
                </p>
                <p className="text-emerald-300 font-black mt-0.5 flex items-center gap-1.5">
                  <ShieldCheck size={14} />
                  {pwdStatus.configured ? 'Configured & Encrypted' : 'Default Active'}
                </p>
                {pwdStatus.updated_at && (
                  <p className="text-[10px] text-rose-100/80 mt-0.5">
                    Updated: {formatGmt6DateTime(pwdStatus.updated_at)}
                  </p>
                )}
              </div>
            </div>

            {/* Main 2-Column Interactive Workspace */}
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
              {/* LEFT (8 cols): Categorized Dataset Selector */}
              <div className="xl:col-span-8 space-y-4">
                {/* Category Filter Pills */}
                <div className="bg-white border border-slate-200 rounded-2xl p-2.5 shadow-xs flex flex-wrap gap-1.5">
                  {(
                    [
                      'ALL',
                      'Warehouse',
                      'Distribution Point',
                      'Catalog',
                      'Admin Panel',
                    ] as CategoryKey[]
                  ).map((cat) => {
                    const isActive = activeCategory === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setActiveCategory(cat)}
                        className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                          isActive
                            ? 'bg-slate-900 text-white shadow-sm'
                            : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200/80'
                        }`}
                      >
                        {cat !== 'ALL' && renderCategoryIcon(cat, 14)}
                        <span>{cat === 'ALL' ? 'All Categories' : cat}</span>
                        <span
                          className={`text-[10px] font-black px-1.5 py-0.2 rounded-full ${
                            isActive ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-700'
                          }`}
                        >
                          {categoryCounts[cat]}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Dataset Cards Grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {filteredDatasets.map((ds) => {
                    const isSelected = ds.key === selectedDatasetKey;
                    const catStyle = getCategoryStyle(ds.category);
                    const isAllAtOnce = ds.subSteps.length > 1;

                    return (
                      <button
                        key={ds.key}
                        type="button"
                        onClick={() => setSelectedDatasetKey(ds.key)}
                        className={`text-left p-4 rounded-2xl border-2 border-l-4 transition-all cursor-pointer flex flex-col justify-between gap-3 ${
                          catStyle.border
                        } ${
                          isSelected
                            ? 'bg-rose-50/70 border-rose-500 ring-2 ring-rose-200 shadow-md scale-[1.01]'
                            : 'bg-white border-slate-200 hover:border-slate-400 hover:shadow-sm'
                        }`}
                      >
                        <div className="space-y-2 w-full">
                          <div className="flex items-start justify-between gap-2">
                            <span
                              className={`inline-flex items-center gap-1 text-[10px] font-black uppercase px-2 py-0.5 rounded-md border ${catStyle.badge}`}
                            >
                              {renderCategoryIcon(ds.category, 12)}
                              {ds.category}
                            </span>

                            <div className="flex items-center gap-1 shrink-0">
                              {isAllAtOnce && (
                                <span className="text-[9.5px] font-black uppercase px-2 py-0.5 rounded-full bg-slate-900 text-amber-300">
                                  {ds.subSteps.length} Steps
                                </span>
                              )}
                              <span
                                className={`text-[9.5px] font-black uppercase px-2 py-0.5 rounded-full ${
                                  ds.dangerLevel === 'critical'
                                    ? 'bg-rose-600 text-white'
                                    : ds.dangerLevel === 'high'
                                    ? 'bg-amber-100 text-amber-900 border border-amber-300'
                                    : 'bg-sky-100 text-sky-900 border border-sky-200'
                                }`}
                              >
                                {ds.dangerLevel}
                              </span>
                            </div>
                          </div>

                          <h3 className="text-sm font-black text-slate-900 leading-snug">
                            {ds.label}
                          </h3>
                          <p className="text-[11px] font-semibold text-slate-500 leading-relaxed">
                            {ds.description}
                          </p>
                        </div>

                        <div className="flex items-center justify-between pt-2 border-t border-slate-100 w-full text-[10.5px]">
                          <span
                            className={`font-bold ${
                              ds.supportsDateRange ? 'text-indigo-700' : 'text-slate-400'
                            }`}
                          >
                            {ds.supportsDateRange
                              ? '📅 Supports Date Range / Full Wipe'
                              : '🗂 Full Table Wipe Only'}
                          </span>
                          <span
                            className={`font-black ${
                              isSelected ? 'text-rose-700' : 'text-slate-400'
                            }`}
                          >
                            {isSelected ? '✓ Selected' : 'Select →'}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* RIGHT (4 cols): Execution Strategy & Initiate Card */}
              <div className="xl:col-span-4 bg-white border-2 border-slate-200 rounded-2xl shadow-sm overflow-hidden xl:sticky xl:top-24">
                <div className="px-5 py-4 bg-slate-950 text-white flex items-center justify-between gap-2">
                  <div>
                    <p className="text-[10px] font-black uppercase tracking-widest text-rose-400">
                      Purge Configuration
                    </p>
                    <h2 className="text-base font-black leading-tight mt-0.5">
                      Selected Target &amp; Scope
                    </h2>
                  </div>
                  <Trash2 size={20} className="text-rose-400 shrink-0" />
                </div>

                <div className="p-5 space-y-5">
                  {!selectedDataset ? (
                    <div className="py-10 px-4 text-center rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50/70 space-y-2">
                      <div className="w-12 h-12 rounded-2xl bg-white border border-slate-200 mx-auto flex items-center justify-center text-slate-400">
                        <Database size={22} />
                      </div>
                      <p className="text-sm font-black text-slate-700">No Dataset Selected</p>
                      <p className="text-xs text-slate-500">
                        Click any dataset card on the left to configure and preview its impact.
                      </p>
                    </div>
                  ) : (
                    <>
                      <div className="p-4 rounded-2xl bg-rose-50/70 border border-rose-200 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded bg-rose-600 text-white">
                            {selectedDataset.category}
                          </span>
                          <span className="text-[10px] font-mono font-bold text-rose-700">
                            {selectedDataset.subSteps.length} step
                            {selectedDataset.subSteps.length > 1 ? 's' : ''}
                          </span>
                        </div>
                        <h3 className="text-base font-black text-slate-900">
                          {selectedDataset.label}
                        </h3>
                        <p className="text-xs font-semibold text-slate-600 leading-relaxed">
                          {selectedDataset.description}
                        </p>
                      </div>

                      {/* Date Filter Strategy */}
                      <div className="space-y-2.5">
                        <label className="block text-[11px] font-black uppercase tracking-wider text-slate-600">
                          Date Filter Strategy (GMT+6)
                        </label>

                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => setDateFilterMode('all')}
                            className={`p-3 rounded-xl border-2 text-left transition ${
                              dateFilterMode === 'all'
                                ? 'border-rose-500 bg-rose-50 text-rose-950 shadow-2xs'
                                : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-white'
                            }`}
                          >
                            <span className="block text-xs font-black">All Data</span>
                            <span className="block text-[10px] font-semibold opacity-75 mt-0.5">
                              Complete purge
                            </span>
                          </button>

                          <button
                            type="button"
                            disabled={!selectedDataset.supportsDateRange}
                            onClick={() => setDateFilterMode('range')}
                            className={`p-3 rounded-xl border-2 text-left transition ${
                              dateFilterMode === 'range'
                                ? 'border-indigo-500 bg-indigo-50 text-indigo-950 shadow-2xs'
                                : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-white'
                            } disabled:opacity-40 disabled:cursor-not-allowed`}
                          >
                            <span className="block text-xs font-black">Date Range</span>
                            <span className="block text-[10px] font-semibold opacity-75 mt-0.5">
                              {selectedDataset.supportsDateRange ? 'Specific dates' : 'Not supported'}
                            </span>
                          </button>
                        </div>

                        {selectedDataset.supportsDateRange && dateFilterMode === 'range' && (
                          <div className="p-3.5 rounded-xl bg-indigo-50/70 border border-indigo-200 grid grid-cols-2 gap-2.5">
                            <div>
                              <label className="block text-[10px] font-extrabold uppercase text-indigo-900 mb-1">
                                From Date
                              </label>
                              <input
                                type="date"
                                value={startDate}
                                onChange={(e) => setStartDate(e.target.value)}
                                className="w-full px-2.5 py-2 rounded-lg bg-white border border-indigo-300 text-xs font-bold text-slate-900 outline-none focus:border-indigo-600"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-extrabold uppercase text-indigo-900 mb-1">
                                To Date
                              </label>
                              <input
                                type="date"
                                value={endDate}
                                onChange={(e) => setEndDate(e.target.value)}
                                className="w-full px-2.5 py-2 rounded-lg bg-white border border-indigo-300 text-xs font-bold text-slate-900 outline-none focus:border-indigo-600"
                              />
                            </div>
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={previewLoading}
                        onClick={handleInitiatePreview}
                        className="w-full py-3.5 px-5 rounded-xl bg-gradient-to-r from-rose-600 to-red-600 hover:from-rose-700 hover:to-red-700 text-white font-black text-sm shadow-lg shadow-rose-600/25 flex items-center justify-center gap-2 transition disabled:opacity-50 cursor-pointer"
                      >
                        {previewLoading ? (
                          <>
                            <Loader2 size={18} className="animate-spin" />
                            <span>Scanning Impacted Rows...</span>
                          </>
                        ) : (
                          <>
                            <Trash2 size={17} />
                            <span>Preview Impact &amp; Initiate Delete</span>
                          </>
                        )}
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* BOTTOM SECTION: Recent Deleted Database Audit Log */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm sm:text-base font-black text-slate-900 flex items-center gap-2">
                    <Clock size={17} className="text-rose-600" />
                    <span>Recent Deleted Database Audit Log ({filteredLogs.length})</span>
                  </h2>
                  <p className="text-[11px] font-semibold text-slate-500 mt-0.5">
                    Permanent server-side log of every purge operation with user identity, IP &amp;
                    timestamp
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={logSearch}
                    onChange={(e) => setLogSearch(e.target.value)}
                    placeholder="Search dataset, user, IP..."
                    className="px-3.5 py-2 bg-white border border-slate-300 rounded-xl text-xs font-bold text-slate-900 outline-none focus:border-indigo-500 sm:w-60"
                  />
                  <button
                    type="button"
                    onClick={loadConsoleData}
                    className="p-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 transition"
                    title="Refresh Logs"
                  >
                    <RefreshCw size={15} />
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[920px] text-xs">
                  <thead className="bg-slate-100 border-b border-slate-200 text-[10.5px] font-black uppercase text-slate-600">
                    <tr>
                      <th className="px-4 py-3">Date &amp; Time (GMT+6)</th>
                      <th className="px-4 py-3">Category &amp; Dataset</th>
                      <th className="px-4 py-3">Scope</th>
                      <th className="px-4 py-3">Deleted Rows &amp; Breakdown</th>
                      <th className="px-4 py-3">Executed By</th>
                      <th className="px-4 py-3 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredLogs.length === 0 ? (
                      <tr>
                        <td
                          colSpan={6}
                          className="px-4 py-10 text-center text-slate-400 font-bold"
                        >
                          No force delete operations recorded yet.
                        </td>
                      </tr>
                    ) : (
                      filteredLogs.map((log) => {
                        const catStyle = getCategoryStyle(log.category);
                        const breakdown = Array.isArray(log.table_breakdown)
                          ? log.table_breakdown.filter((b) => (b.deleted || 0) > 0)
                          : [];
                        return (
                          <tr key={log.id} className="hover:bg-slate-50/80 transition-colors">
                            <td className="px-4 py-3 whitespace-nowrap align-top">
                              <p className="font-extrabold text-slate-900">
                                {formatGmt6DateTime(log.created_at)}
                              </p>
                              <p className="text-[10px] font-mono text-slate-400 mt-0.5">
                                ID: {log.id.split('-')[0].toUpperCase()}
                              </p>
                            </td>

                            <td className="px-4 py-3 align-top">
                              <span
                                className={`inline-block text-[9.5px] font-black uppercase px-2 py-0.5 rounded border mb-1 ${catStyle.badge}`}
                              >
                                {log.category}
                              </span>
                              <p className="font-extrabold text-slate-900">{log.dataset_label}</p>
                            </td>

                            <td className="px-4 py-3 align-top whitespace-nowrap">
                              {log.date_filter_mode === 'range' && log.start_date ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-800 border border-indigo-200 font-bold text-[11px]">
                                  <Calendar size={12} />
                                  {log.start_date} → {log.end_date}
                                </span>
                              ) : (
                                <span className="inline-block px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 font-extrabold text-[11px]">
                                  ALL DATA
                                </span>
                              )}
                            </td>

                            <td className="px-4 py-3 align-top max-w-[300px]">
                              <p className="font-black text-rose-700 text-sm tabular-nums">
                                {Number(log.total_deleted_rows || 0).toLocaleString()} row(s)
                              </p>
                              {breakdown.length > 0 && (
                                <div className="flex flex-wrap gap-1 mt-1">
                                  {breakdown.slice(0, 4).map((b, i) => (
                                    <span
                                      key={i}
                                      className="text-[9.5px] font-mono font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200"
                                    >
                                      {b.table}: {b.deleted}
                                    </span>
                                  ))}
                                  {breakdown.length > 4 && (
                                    <span className="text-[9.5px] font-bold text-slate-500">
                                      +{breakdown.length - 4} more
                                    </span>
                                  )}
                                </div>
                              )}
                              {log.error_message && (
                                <p className="text-[10px] font-bold text-rose-600 mt-1">
                                  Error: {log.error_message}
                                </p>
                              )}
                            </td>

                            <td className="px-4 py-3 align-top">
                              <p className="font-extrabold text-slate-900">
                                {log.executed_by_name}
                              </p>
                              {log.executed_by_email && (
                                <p className="text-[10.5px] text-slate-500 font-medium">
                                  {log.executed_by_email}
                                </p>
                              )}
                              {log.ip_address && (
                                <p className="text-[10px] font-mono text-indigo-600 mt-0.5">
                                  IP: {log.ip_address}
                                </p>
                              )}
                            </td>

                            <td className="px-4 py-3 align-top text-center">
                              <span
                                className={`inline-block text-[10px] font-black uppercase px-2.5 py-1 rounded-full border ${
                                  log.status === 'completed'
                                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                    : 'bg-rose-50 text-rose-700 border-rose-200'
                                }`}
                              >
                                {log.status}
                              </span>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </div>

      {/* ================================================================= */}
      {/* 2-STEP DOUBLE-CHECK + LIVE PROGRESS BAR EXECUTION MODAL           */}
      {/* ================================================================= */}
      {modalOpen && previewData && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4"
          onClick={() => modalPhase !== 'running' && setModalOpen(false)}
        >
          <div
            className="bg-white w-full max-w-xl rounded-3xl shadow-2xl overflow-hidden border border-slate-200 flex flex-col max-h-[90vh] animate-in zoom-in-95"
            onClick={(e) => e.stopPropagation()}
          >
            {/* PHASE 1: LIVE DRY-RUN PREVIEW & DOUBLE CHECK */}
            {modalPhase === 'preview' && (
              <>
                <div className="px-6 py-4 bg-gradient-to-r from-amber-500 to-rose-600 text-white flex items-center justify-between">
                  <div>
                    <span className="text-[10px] font-black uppercase tracking-widest bg-black/25 px-2 py-0.5 rounded">
                      Step 1 of 2 • Live Impact Preview
                    </span>
                    <h3 className="text-lg font-black mt-1">{previewData.dataset.label}</h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25"
                  >
                    <X size={18} />
                  </button>
                </div>

                <div className="p-6 overflow-y-auto space-y-4 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2 p-3.5 rounded-2xl bg-slate-900 text-white">
                    <div>
                      <span className="text-[10px] uppercase font-bold text-slate-400 block">
                        Scope
                      </span>
                      <span className="font-black text-amber-300">
                        {previewData.use_range
                          ? `${previewData.start_date} → ${previewData.end_date}`
                          : 'ALL DATA IN SELECTED TABLES'}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="text-[10px] uppercase font-bold text-slate-400 block">
                        Estimated Impact
                      </span>
                      <span className="text-xl font-black text-rose-400 tabular-nums">
                        {previewData.total_estimated_rows.toLocaleString()} rows
                      </span>
                    </div>
                  </div>

                  {/* Table-by-Table Breakdown */}
                  <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1 custom-scrollbar">
                    {previewData.steps.map((st, idx) => (
                      <div
                        key={st.step_key}
                        className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-black text-slate-900">
                            {idx + 1}. {st.label}
                          </span>
                          <span className="font-mono font-black text-rose-700">
                            {st.estimated_rows.toLocaleString()} rows
                          </span>
                        </div>
                        <div className="space-y-1 pl-3 border-l-2 border-slate-300">
                          {st.tables.map((t, tIdx) => (
                            <div
                              key={tIdx}
                              className="flex items-center justify-between gap-2 text-[11px]"
                            >
                              <div className="min-w-0">
                                <span className="font-mono font-bold text-slate-700">
                                  {t.table}
                                </span>
                                {t.note && (
                                  <span className="block text-[10px] text-amber-700 font-semibold">
                                    {t.note}
                                  </span>
                                )}
                              </div>
                              <span className="font-mono font-extrabold text-slate-900 shrink-0">
                                {t.count.toLocaleString()}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>

                  <label className="flex items-start gap-3 p-4 rounded-2xl bg-amber-50 border-2 border-amber-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isIrreversibleChecked}
                      onChange={(e) => setIsIrreversibleChecked(e.target.checked)}
                      className="mt-0.5 w-5 h-5 accent-rose-600 rounded shrink-0"
                    />
                    <span className="text-xs font-extrabold text-amber-950 leading-snug">
                      I have reviewed the table counts above and understand that this hard delete is
                      permanent and cannot be undone without a backup.
                    </span>
                  </label>
                </div>

                <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex gap-3">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="flex-1 py-3 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 font-bold text-xs"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={!isIrreversibleChecked}
                    onClick={() => {
                      setModalError('');
                      setModalPhase('auth');
                    }}
                    className="flex-1 py-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-black text-xs shadow-md disabled:opacity-45"
                  >
                    Proceed to Step 2 →
                  </button>
                </div>
              </>
            )}

            {/* PHASE 2: COMMON MASTER PASSWORD + DELETE CONFIRMATION */}
            {modalPhase === 'auth' && (
              <form onSubmit={handleExecuteWipe} className="flex flex-col">
                <div className="px-6 py-4 bg-slate-950 text-white flex items-center justify-between">
                  <div>
                    <span className="text-[10px] font-black uppercase tracking-widest text-rose-400">
                      Step 2 of 2 • Final Security Verification
                    </span>
                    <h3 className="text-lg font-black mt-0.5">Authorize Permanent Purge</h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20"
                  >
                    <X size={18} />
                  </button>
                </div>

                <div className="p-6 space-y-4 text-xs">
                  <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-950">
                    Target: <strong>{previewData.dataset.label}</strong> (
                    <strong>{previewData.total_estimated_rows.toLocaleString()}</strong> estimated
                    rows)
                  </div>

                  {modalError && (
                    <div className="p-3.5 rounded-xl bg-rose-100 border border-rose-300 text-rose-800 font-bold flex items-center gap-2">
                      <XCircle size={16} className="shrink-0" />
                      <span>{modalError}</span>
                    </div>
                  )}

                  <div>
                    <label className="block text-[11px] font-black uppercase text-slate-600 mb-1.5">
                      Common Master Password *
                    </label>
                    <input
                      type="password"
                      autoFocus
                      required
                      value={masterPwdInput}
                      onChange={(e) => {
                        setMasterPwdInput(e.target.value);
                        setModalError('');
                      }}
                      placeholder="Enter Common Master Password"
                      className="w-full px-4 py-3 rounded-xl border-2 border-slate-300 focus:border-rose-500 text-sm font-black text-slate-900 outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-black uppercase text-slate-600 mb-1.5">
                      Type <span className="text-rose-600 font-mono">DELETE</span> to Confirm *
                    </label>
                    <input
                      type="text"
                      required
                      value={confirmWordInput}
                      onChange={(e) => {
                        setConfirmWordInput(e.target.value);
                        setModalError('');
                      }}
                      placeholder="DELETE"
                      className="w-full px-4 py-3 rounded-xl border-2 border-slate-300 focus:border-rose-500 text-sm font-black font-mono uppercase tracking-widest text-rose-700 outline-none"
                    />
                  </div>
                </div>

                <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex gap-3">
                  <button
                    type="button"
                    onClick={() => setModalPhase('preview')}
                    className="px-5 py-3 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 font-bold text-xs"
                  >
                    ← Back
                  </button>
                  <button
                    type="submit"
                    disabled={
                      !masterPwdInput.trim() ||
                      confirmWordInput.trim().toUpperCase() !== 'DELETE'
                    }
                    className="flex-1 py-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-black text-sm shadow-lg disabled:opacity-45"
                  >
                    EXECUTE HARD DELETE
                  </button>
                </div>
              </form>
            )}

            {/* PHASE 3: LIVE STEP-BY-STEP PROGRESS BAR */}
            {modalPhase === 'running' && (
              <div className="p-6 space-y-5">
                <div className="text-center space-y-2">
                  <div className="w-16 h-16 rounded-full bg-rose-100 text-rose-600 mx-auto flex items-center justify-center">
                    <Loader2 size={32} className="animate-spin" />
                  </div>
                  <h3 className="text-xl font-black text-slate-900">
                    Executing Database Purge...
                  </h3>
                  <p className="text-xs font-semibold text-slate-500">
                    Please do not close this tab while FK-safe deletion is in progress.
                  </p>
                </div>

                {/* Animated Progress Bar */}
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs font-black">
                    <span className="text-slate-600">Overall Progress</span>
                    <span className="text-rose-600 tabular-nums">{progressPct}%</span>
                  </div>
                  <div className="w-full h-3.5 rounded-full bg-slate-200 overflow-hidden shadow-inner">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-amber-500 via-rose-500 to-red-600 transition-all duration-500"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                </div>

                {/* Live Sub-Step Status List */}
                <div className="space-y-2 max-h-56 overflow-y-auto custom-scrollbar">
                  {execSteps.map((st) => (
                    <div
                      key={st.step_key}
                      className={`px-3.5 py-2.5 rounded-xl border text-xs flex items-center justify-between gap-2 ${
                        st.status === 'done'
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                          : st.status === 'running'
                          ? 'bg-amber-50 border-amber-300 text-amber-950'
                          : st.status === 'error'
                          ? 'bg-rose-50 border-rose-300 text-rose-900'
                          : 'bg-slate-50 border-slate-200 text-slate-500'
                      }`}
                    >
                      <span className="font-bold truncate">{st.label}</span>
                      <span className="font-black shrink-0 tabular-nums">
                        {st.status === 'done' && `✓ ${st.deleted_rows.toLocaleString()} deleted`}
                        {st.status === 'running' && 'Deleting...'}
                        {st.status === 'pending' && 'Queued'}
                        {st.status === 'error' && 'Failed'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* PHASE 4: COMPLETION SUMMARY WITH FULL DETAILS */}
            {modalPhase === 'done' && finalSummary && (
              <div className="flex flex-col">
                <div
                  className={`p-6 text-center space-y-2 ${
                    finalSummary.status === 'completed'
                      ? 'bg-gradient-to-b from-emerald-50 to-white'
                      : 'bg-gradient-to-b from-rose-50 to-white'
                  }`}
                >
                  <div
                    className={`w-18 h-18 rounded-full mx-auto flex items-center justify-center shadow-lg ${
                      finalSummary.status === 'completed'
                        ? 'bg-emerald-600 text-white ring-8 ring-emerald-100'
                        : 'bg-rose-600 text-white ring-8 ring-rose-100'
                    }`}
                  >
                    {finalSummary.status === 'completed' ? (
                      <CheckCircle2 size={36} />
                    ) : (
                      <XCircle size={36} />
                    )}
                  </div>
                  <h3 className="text-xl font-black text-slate-900 pt-2">
                    {finalSummary.status === 'completed'
                      ? 'Purge Completed Safely!'
                      : 'Purge Encountered an Error'}
                  </h3>
                  <p className="text-xs font-semibold text-slate-600">
                    {finalSummary.status === 'completed' ? (
                      <>
                        Permanently wiped{' '}
                        <strong className="text-rose-700">
                          {finalSummary.totalDeleted.toLocaleString()} row(s)
                        </strong>{' '}
                        from <strong>{previewData.dataset.label}</strong> and logged the action.
                      </>
                    ) : (
                      <span className="text-rose-700">{finalSummary.errorMsg}</span>
                    )}
                  </p>
                </div>

                {finalSummary.breakdown.length > 0 && (
                  <div className="px-6 pb-4">
                    <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 max-h-44 overflow-y-auto space-y-1.5 text-xs custom-scrollbar">
                      <p className="text-[10px] font-black uppercase text-slate-500">
                        Exact Table Breakdown
                      </p>
                      {finalSummary.breakdown.map((b, i) => (
                        <div key={i} className="flex justify-between font-mono">
                          <span className="text-slate-700 font-semibold">{b.table}</span>
                          <span className="font-black text-slate-900">
                            {b.deleted.toLocaleString()} deleted
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="px-6 py-4 bg-slate-50 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={() => {
                      setModalOpen(false);
                      setMasterPwdInput('');
                      setConfirmWordInput('');
                    }}
                    className="w-full py-3 rounded-xl bg-slate-900 hover:bg-black text-white font-black text-sm shadow-md"
                  >
                    Done &amp; View Audit Log
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* CHANGE COMMON MASTER PASSWORD MODAL                               */}
      {/* ================================================================= */}
      {changePwdOpen && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4"
          onClick={() => !savingMasterPwd && setChangePwdOpen(false)}
        >
          <div
            className="bg-white w-full max-w-md rounded-3xl shadow-2xl overflow-hidden border border-slate-200 animate-in zoom-in-95"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 bg-slate-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <KeyRound size={20} className="text-amber-300" />
                <div>
                  <h3 className="text-base font-black">Update Common Master Password</h3>
                  <p className="text-[11px] text-slate-400">
                    Stored with bcrypt encryption in Supabase
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={savingMasterPwd}
                onClick={() => setChangePwdOpen(false)}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSaveMasterPassword} className="p-6 space-y-4 text-xs">
              {pwdModalError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-bold">
                  ⚠️ {pwdModalError}
                </div>
              )}

              <div>
                <label className="block text-[11px] font-black uppercase text-slate-500 mb-1.5">
                  Current Common Master Password *
                </label>
                <input
                  type="password"
                  required
                  value={oldMasterPwd}
                  onChange={(e) => setOldMasterPwd(e.target.value)}
                  placeholder="Enter current master password"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:border-indigo-500 text-sm font-bold text-slate-900 outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-black uppercase text-slate-500 mb-1.5">
                  New Common Master Password (min 6 chars) *
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={newMasterPwd}
                  onChange={(e) => setNewMasterPwd(e.target.value)}
                  placeholder="Enter strong new password"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:border-indigo-500 text-sm font-bold text-slate-900 outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-black uppercase text-slate-500 mb-1.5">
                  Confirm New Master Password *
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={confirmNewMasterPwd}
                  onChange={(e) => setConfirmNewMasterPwd(e.target.value)}
                  placeholder="Re-enter new password"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:border-indigo-500 text-sm font-bold text-slate-900 outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={savingMasterPwd}
                className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-black text-sm shadow-md transition disabled:opacity-50"
              >
                {savingMasterPwd ? 'Encrypting & Saving...' : 'Save Common Master Password'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}